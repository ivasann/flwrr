import { verifySession } from "./auth.js";
import { json } from "./json.js";

const SESSION = "__Host-flwr_session";
const clearSessionCookie = () => `${SESSION}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

async function ensureDeletionRecord(db, userId, nowSec) {
  const existing = await db.prepare(
    "SELECT user_id, status, pending_r2_keys FROM account_deletions WHERE user_id = ?"
  ).bind(userId).first();
  if (existing && existing.status !== "completed") {
    let keys = [];
    try { keys = JSON.parse(existing.pending_r2_keys); } catch { keys = []; }
    if (!Array.isArray(keys)) keys = [];
    return { status: existing.status, pendingKeys: keys };
  }
  const [blobRows, backupRows] = await Promise.all([
    db.prepare("SELECT r2_key FROM encrypted_blobs WHERE user_id = ?").bind(userId).all(),
    db.prepare("SELECT r2_key FROM backup_snapshots WHERE user_id = ?").bind(userId).all()
  ]);
  const pendingKeys = [...new Set([...(blobRows.results || []), ...(backupRows.results || [])].map(r => r.r2_key))];
  await db.prepare(
    `INSERT INTO account_deletions (user_id, status, pending_r2_keys, requested_at, updated_at, completed_at)
     VALUES (?, 'purging_blobs', ?, ?, ?, NULL)
     ON CONFLICT(user_id) DO UPDATE SET
       status = 'purging_blobs',
       pending_r2_keys = excluded.pending_r2_keys,
       updated_at = excluded.updated_at,
       completed_at = NULL`
  ).bind(userId, JSON.stringify(pendingKeys), nowSec, nowSec).run();
  return { status: "purging_blobs", pendingKeys };
}

export async function handleAccount(request, env) {
  const url = new URL(request.url);
  if (!["/api/account/export", "/api/account"].includes(url.pathname)) {
    return json({ error: "not_found" }, 404);
  }

  try {
    const { user } = await verifySession(request, env);
    if (!user) return json({ error: "unauthenticated" }, 401);

    if (url.pathname === "/api/account/export") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      const [keyBundle, entries, revisions, blobs, backups, entitlement] = await Promise.all([
        env.DB.prepare(
          `SELECT kdf_algo AS kdfAlgo, kdf_iterations AS kdfIterations, kdf_salt AS kdfSalt,
                  wrapped_dek AS wrappedDek, wrapped_dek_iv AS wrappedDekIv,
                  recovery_wrapped_dek AS recoveryWrappedDek, recovery_wrapped_dek_iv AS recoveryWrappedDekIv,
                  key_version AS keyVersion, updated_at AS updatedAt
           FROM user_key_bundles WHERE user_id = ?`
        ).bind(user.id).first(),
        env.DB.prepare(
          `SELECT id, title, content, entry_date AS dateISO, starred, pinned, position,
                  source_entry_id AS sourceEntryId, version, deleted, encrypted, iv,
                  created_at AS createdAt, updated_at AS updatedAt
           FROM entries WHERE user_id = ? ORDER BY updated_at ASC`
        ).bind(user.id).all(),
        env.DB.prepare(
          `SELECT id, entry_id AS entryId, version, encrypted, payload, iv, reason, created_at AS createdAt
           FROM entry_revisions WHERE user_id = ? ORDER BY created_at ASC`
        ).bind(user.id).all(),
        env.DB.prepare(
          `SELECT id, size_bytes AS sizeBytes, sha256, iv, kind, deleted, created_at AS createdAt
           FROM encrypted_blobs WHERE user_id = ? ORDER BY created_at ASC`
        ).bind(user.id).all(),
        env.DB.prepare(
          `SELECT id, record_count AS recordCount, size_bytes AS sizeBytes, sha256, iv, created_at AS createdAt
           FROM backup_snapshots WHERE user_id = ? ORDER BY created_at ASC`
        ).bind(user.id).all(),
        env.DB.prepare(
          "SELECT feature, status, source, granted_at AS grantedAt, expires_at AS expiresAt FROM entitlements WHERE user_id = ?"
        ).bind(user.id).all()
      ]);

      return json({
        format: "flwr-account-export",
        version: 1,
        exportedAt: new Date().toISOString(),
        user,
        keyBundle: keyBundle || null,
        entries: entries.results || [],
        revisions: revisions.results || [],
        blobs: blobs.results || [],
        backups: backups.results || [],
        entitlements: entitlement.results || []
      });
    }

    // DELETE /api/account (resumable, idempotent R2 cleanup before cascading D1 delete)
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    if (request.headers.get("X-Flwr-Confirm-Delete") !== "DELETE-MY-ACCOUNT") {
      return json({ error: "confirmation_required" }, 400);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const state = await ensureDeletionRecord(env.DB, user.id, nowSec);
    const remaining = [...state.pendingKeys];

    if (env.BLOBS && remaining.length > 0) {
      while (remaining.length > 0) {
        const key = remaining[0];
        try {
          await env.BLOBS.delete(key);
          remaining.shift();
          await env.DB.prepare(
            "UPDATE account_deletions SET pending_r2_keys = ?, updated_at = ? WHERE user_id = ?"
          ).bind(JSON.stringify(remaining), Math.floor(Date.now() / 1000), user.id).run();
        } catch {
          return json({
            deleted: false,
            resumable: true,
            status: "purging_blobs",
            remainingBlobs: remaining.length
          }, 503);
        }
      }
    }

    // Final atomic step: cascade-delete user rows and mark deletion record completed.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
      env.DB.prepare(
        "UPDATE account_deletions SET status = 'completed', pending_r2_keys = '[]', updated_at = ?, completed_at = ? WHERE user_id = ?"
      ).bind(nowSec, nowSec, user.id)
    ]);

    return new Response(JSON.stringify({ deleted: true, status: "completed" }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Set-Cookie": clearSessionCookie()
      }
    });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
