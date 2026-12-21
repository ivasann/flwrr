import { verifySession } from "./auth.js";
import { json } from "./json.js";

const MAX_BYTES = 512 * 1024;
const MAX_PULL_LIMIT = 100;
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const isBase64 = (v, min = 1, max = 450000) =>
  typeof v === "string" && v.length >= min && v.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(v);

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

async function readJson(request) {
  const ct = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (ct !== "application/json") return json({ error: "expected_json" }, 415);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return json({ error: "payload_too_large" }, 413);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BYTES) return json({ error: "payload_too_large" }, 413);
    return JSON.parse(raw);
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
}

export async function handleSync(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  try {
    const { user } = await verifySession(request, env);
    if (!user) return json({ error: "unauthenticated" }, 401);
    const account = request.headers.get("X-Flwr-Account");
    if (account !== null && account !== user.id) return json({ error: "session_changed" }, 403);

    // GET /api/sync/pull?cursor=<updated_at>&limit=50
    if (path === "/api/sync/pull") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      const cursor = url.searchParams.get("cursor") || "1970-01-01 00:00:00";
      const limitParam = Number(url.searchParams.get("limit") || "50");
      const limit = Number.isSafeInteger(limitParam) ? Math.min(Math.max(1, limitParam), MAX_PULL_LIMIT) : 50;
      const { results } = await env.DB.prepare(
        `SELECT id, title, content, entry_date AS dateISO, starred, pinned, position,
                source_entry_id AS sourceEntryId, version, deleted, encrypted, iv,
                created_at AS createdAt, updated_at AS updatedAt
         FROM entries
         WHERE user_id = ? AND updated_at > ?
         ORDER BY updated_at ASC, id ASC
         LIMIT ?`
      ).bind(user.id, cursor, limit + 1).all();
      const hasMore = results.length > limit;
      const items = results.slice(0, limit).map(r => ({
        ...r,
        starred: Boolean(r.starred),
        pinned: Boolean(r.pinned),
        deleted: Boolean(r.deleted),
        encrypted: Boolean(r.encrypted)
      }));
      const nextCursor = items.length ? items[items.length - 1].updatedAt : cursor;
      return json({ items, nextCursor, hasMore });
    }

    // GET /api/sync/revisions/:id
    const revMatch = /^\/api\/sync\/revisions\/([^/]+)$/.exec(path);
    if (revMatch) {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      const entryId = revMatch[1];
      if (!validId(entryId)) return json({ error: "invalid_request" }, 400);
      const { results } = await env.DB.prepare(
        `SELECT id, entry_id AS entryId, version, encrypted, payload, iv, reason, created_at AS createdAt
         FROM entry_revisions
         WHERE user_id = ? AND entry_id = ?
         ORDER BY version DESC, created_at DESC
         LIMIT 50`
      ).bind(user.id, entryId).all();
      return json({
        revisions: results.map(r => ({ ...r, encrypted: Boolean(r.encrypted) }))
      });
    }

    // POST /api/sync/push
    if (path === "/api/sync/push") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
      const body = await readJson(request);
      if (body instanceof Response) return body;

      const {
        idempotencyKey,
        entryId,
        op = "upsert",
        baseVersion = 0,
        dateISO,
        encrypted = false,
        payload,
        iv,
        title = "",
        content = "",
        starred = false,
        pinned = false,
        position = 0,
        sourceEntryId = ""
      } = body || {};

      if (!validId(idempotencyKey) || !validId(entryId)) return json({ error: "invalid_request" }, 400);
      if (!["upsert", "delete"].includes(op)) return json({ error: "invalid_request" }, 400);
      if (!Number.isSafeInteger(baseVersion) || baseVersion < 0) return json({ error: "invalid_request" }, 400);

      // Idempotency check: exact duplicate retry returns prior applied version without mutating.
      const prevMut = await env.DB.prepare(
        "SELECT entry_id AS entryId, applied_version AS appliedVersion FROM sync_mutations WHERE idempotency_key = ? AND user_id = ?"
      ).bind(idempotencyKey, user.id).first();
      if (prevMut) {
        return json({ ok: true, duplicate: true, entryId: prevMut.entryId, version: prevMut.appliedVersion });
      }

      const existing = await env.DB.prepare(
        `SELECT id, user_id, title, content, entry_date AS dateISO, starred, pinned, position,
                source_entry_id AS sourceEntryId, version, deleted, encrypted, iv, updated_at AS updatedAt
         FROM entries WHERE id = ?`
      ).bind(entryId).first();

      // Account isolation: never reveal or overwrite another user's entry.
      if (existing && existing.user_id !== user.id) {
        return json({ error: "not_found" }, 404);
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);

      if (op === "delete") {
        if (!existing || existing.deleted) {
          return json({ ok: true, entryId, deleted: true, version: existing?.version ?? 0 });
        }
        if (baseVersion !== existing.version) {
          return json({
            error: "conflict",
            serverEntry: {
              id: existing.id,
              version: existing.version,
              deleted: Boolean(existing.deleted),
              encrypted: Boolean(existing.encrypted),
              title: existing.title,
              content: existing.content,
              iv: existing.iv,
              dateISO: existing.dateISO,
              updatedAt: existing.updatedAt
            }
          }, 409);
        }
        const nextVersion = existing.version + 1;
        await env.DB.batch([
          env.DB.prepare(
            `UPDATE entries SET deleted = 1, title = '', content = '', starred = 0, pinned = 0,
                                source_entry_id = '', position = 0, encrypted = 0, iv = NULL,
                                version = ?, updated_at = ?
             WHERE id = ? AND user_id = ? AND version = ?`
          ).bind(nextVersion, nowIso, entryId, user.id, existing.version),
          env.DB.prepare(
            "INSERT INTO sync_mutations (idempotency_key, user_id, entry_id, applied_version, created_at) VALUES (?, ?, ?, ?, ?)"
          ).bind(idempotencyKey, user.id, entryId, nextVersion, nowSec)
        ]);
        return json({ ok: true, entryId, deleted: true, version: nextVersion, updatedAt: nowIso });
      }

      // Validate upsert payload
      if (!validDate(dateISO)) return json({ error: "invalid_date" }, 400);
      if (encrypted) {
        if (!isBase64(payload, 4, 400000) || !isBase64(iv, 12, 64)) {
          return json({ error: "invalid_encrypted_payload" }, 400);
        }
      } else {
        if (typeof title !== "string" || title.length > 512 || typeof content !== "string" || content.length > 200000) {
          return json({ error: "invalid_request" }, 400);
        }
      }

      const storedTitle = encrypted ? "" : title;
      const storedContent = encrypted ? payload : content;
      const storedIv = encrypted ? iv : null;

      // New entry creation
      if (!existing) {
        const version = 1;
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO entries (id, user_id, title, content, entry_date, starred, pinned, position, source_entry_id, version, deleted, encrypted, iv, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
          ).bind(entryId, user.id, storedTitle, storedContent, dateISO, Number(Boolean(starred)), Number(Boolean(pinned)), Number.isSafeInteger(position) ? position : 0, validId(sourceEntryId) ? sourceEntryId : "", version, Number(Boolean(encrypted)), storedIv, nowIso),
          env.DB.prepare(
            `INSERT INTO entry_revisions (id, entry_id, user_id, version, encrypted, payload, iv, reason)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'edit')`
          ).bind(crypto.randomUUID(), entryId, user.id, version, Number(Boolean(encrypted)), encrypted ? payload : JSON.stringify({ title, content, dateISO }), storedIv),
          env.DB.prepare(
            "INSERT INTO sync_mutations (idempotency_key, user_id, entry_id, applied_version, created_at) VALUES (?, ?, ?, ?, ?)"
          ).bind(idempotencyKey, user.id, entryId, version, nowSec)
        ]);
        return json({ ok: true, entryId, version, updatedAt: nowIso }, 201);
      }

      // Conflict: preserve client edit as a conflict revision, never overwrite newer server state.
      if (baseVersion !== existing.version) {
        const conflictRevId = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO entry_revisions (id, entry_id, user_id, version, encrypted, payload, iv, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'conflict')`
        ).bind(
          conflictRevId,
          entryId,
          user.id,
          existing.version,
          Number(Boolean(encrypted)),
          encrypted ? payload : JSON.stringify({ title, content, dateISO }),
          storedIv
        ).run();
        return json({
          error: "conflict",
          conflictRevisionId: conflictRevId,
          serverEntry: {
            id: existing.id,
            version: existing.version,
            deleted: Boolean(existing.deleted),
            encrypted: Boolean(existing.encrypted),
            title: existing.title,
            content: existing.content,
            iv: existing.iv,
            dateISO: existing.dateISO,
            starred: Boolean(existing.starred),
            pinned: Boolean(existing.pinned),
            position: existing.position,
            sourceEntryId: existing.sourceEntryId,
            updatedAt: existing.updatedAt
          }
        }, 409);
      }

      // Clean sequential update
      const nextVersion = existing.version + 1;
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE entries SET title = ?, content = ?, entry_date = ?, starred = ?, pinned = ?,
                              position = ?, source_entry_id = ?, version = ?, deleted = 0,
                              encrypted = ?, iv = ?, updated_at = ?
           WHERE id = ? AND user_id = ? AND version = ?`
        ).bind(
          storedTitle, storedContent, dateISO, Number(Boolean(starred)), Number(Boolean(pinned)),
          Number.isSafeInteger(position) ? position : 0, validId(sourceEntryId) ? sourceEntryId : "",
          nextVersion, Number(Boolean(encrypted)), storedIv, nowIso,
          entryId, user.id, existing.version
        ),
        env.DB.prepare(
          `INSERT INTO entry_revisions (id, entry_id, user_id, version, encrypted, payload, iv, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'edit')`
        ).bind(
          crypto.randomUUID(), entryId, user.id, nextVersion, Number(Boolean(encrypted)),
          encrypted ? payload : JSON.stringify({ title, content, dateISO }), storedIv
        ),
        env.DB.prepare(
          "INSERT INTO sync_mutations (idempotency_key, user_id, entry_id, applied_version, created_at) VALUES (?, ?, ?, ?, ?)"
        ).bind(idempotencyKey, user.id, entryId, nextVersion, nowSec)
      ]);
      return json({ ok: true, entryId, version: nextVersion, updatedAt: nowIso });
    }

    return json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
