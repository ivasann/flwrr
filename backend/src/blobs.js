import { verifySession } from "./auth.js";
import { json } from "./json.js";

const MAX_BLOB_BYTES = 64 * 1024 * 1024;
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const isHexSha256 = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const isBase64Iv = v => typeof v === "string" && v.length >= 12 && v.length <= 64 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

async function sha256Bytes(arrayBuffer) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", arrayBuffer)));
}

export async function handleBlobsAndBackups(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  try {
    const { user } = await verifySession(request, env);
    if (!user) return json({ error: "unauthenticated" }, 401);
    if (!env.BLOBS) return json({ error: "storage_unavailable" }, 503);

    // /api/blobs/:id (encrypted PDFs & attachments)
    const blobMatch = /^\/api\/blobs\/([^/]+)$/.exec(path);
    if (blobMatch) {
      const id = blobMatch[1];
      if (!validId(id)) return json({ error: "invalid_id" }, 400);

      if (request.method === "PUT") {
        if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
        const iv = request.headers.get("X-Flwr-IV");
        const expectedSha = request.headers.get("X-Flwr-SHA256")?.toLowerCase();
        const kind = request.headers.get("X-Flwr-Kind") === "attachment" ? "attachment" : "pdf";
        if (!isBase64Iv(iv) || !isHexSha256(expectedSha)) {
          return json({ error: "missing_encryption_headers" }, 400);
        }
        const buf = await request.arrayBuffer();
        if (buf.byteLength === 0 || buf.byteLength > MAX_BLOB_BYTES) {
          return json({ error: "payload_too_large" }, 413);
        }
        const actualSha = await sha256Bytes(buf);
        if (actualSha !== expectedSha) {
          return json({ error: "checksum_mismatch" }, 400);
        }
        const existing = await env.DB.prepare("SELECT user_id FROM encrypted_blobs WHERE id = ?").bind(id).first();
        if (existing && existing.user_id !== user.id) return json({ error: "not_found" }, 404);

        const r2Key = `${user.id}/blobs/${id}`;
        await env.BLOBS.put(r2Key, buf, {
          httpMetadata: { contentType: "application/octet-stream" },
          customMetadata: { userId: user.id, iv, sha256: actualSha, kind }
        });
        await env.DB.prepare(
          `INSERT INTO encrypted_blobs (id, user_id, r2_key, size_bytes, sha256, iv, kind, deleted, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, CURRENT_TIMESTAMP)
           ON CONFLICT(id) DO UPDATE SET
             size_bytes = excluded.size_bytes, sha256 = excluded.sha256, iv = excluded.iv,
             kind = excluded.kind, deleted = 0, updated_at = CURRENT_TIMESTAMP
           WHERE encrypted_blobs.user_id = excluded.user_id`
        ).bind(id, user.id, r2Key, buf.byteLength, actualSha, iv, kind).run();
        return json({ ok: true, id, sizeBytes: buf.byteLength, sha256: actualSha }, existing ? 200 : 201);
      }

      if (request.method === "GET") {
        const meta = await env.DB.prepare(
          "SELECT r2_key, size_bytes, sha256, iv, kind FROM encrypted_blobs WHERE id = ? AND user_id = ? AND deleted = 0"
        ).bind(id, user.id).first();
        if (!meta) return json({ error: "not_found" }, 404);
        const obj = await env.BLOBS.get(meta.r2_key);
        if (!obj) return json({ error: "not_found" }, 404);
        return new Response(obj.body, {
          status: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Flwr-IV": meta.iv,
            "X-Flwr-SHA256": meta.sha256,
            "X-Flwr-Kind": meta.kind
          }
        });
      }

      if (request.method === "DELETE") {
        if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
        const meta = await env.DB.prepare(
          "SELECT r2_key FROM encrypted_blobs WHERE id = ? AND user_id = ? AND deleted = 0"
        ).bind(id, user.id).first();
        if (!meta) return json({ error: "not_found" }, 404);
        await env.BLOBS.delete(meta.r2_key);
        await env.DB.prepare(
          "UPDATE encrypted_blobs SET deleted = 1, size_bytes = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?"
        ).bind(id, user.id).run();
        return json({ deleted: true, id });
      }

      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT, DELETE" });
    }

    // /api/backups (list & create encrypted versioned snapshots)
    if (path === "/api/backups") {
      if (request.method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT id, record_count AS recordCount, size_bytes AS sizeBytes, sha256, iv, created_at AS createdAt
           FROM backup_snapshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
        ).bind(user.id).all();
        return json({ backups: results });
      }

      if (request.method === "POST") {
        if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
        const iv = request.headers.get("X-Flwr-IV");
        const expectedSha = request.headers.get("X-Flwr-SHA256")?.toLowerCase();
        const recordCount = Number(request.headers.get("X-Flwr-Record-Count") || "0");
        if (!isBase64Iv(iv) || !isHexSha256(expectedSha) || !Number.isSafeInteger(recordCount) || recordCount < 0) {
          return json({ error: "missing_backup_headers" }, 400);
        }
        const buf = await request.arrayBuffer();
        if (buf.byteLength === 0 || buf.byteLength > MAX_BLOB_BYTES) {
          return json({ error: "payload_too_large" }, 413);
        }
        const actualSha = await sha256Bytes(buf);
        if (actualSha !== expectedSha) {
          return json({ error: "checksum_mismatch" }, 400);
        }
        const id = crypto.randomUUID();
        const r2Key = `${user.id}/backups/${id}`;
        await env.BLOBS.put(r2Key, buf, {
          httpMetadata: { contentType: "application/octet-stream" },
          customMetadata: { userId: user.id, iv, sha256: actualSha, recordCount: String(recordCount) }
        });
        await env.DB.prepare(
          `INSERT INTO backup_snapshots (id, user_id, r2_key, record_count, size_bytes, sha256, iv)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(id, user.id, r2Key, recordCount, buf.byteLength, actualSha, iv).run();
        return json({ ok: true, id, recordCount, sizeBytes: buf.byteLength, sha256: actualSha }, 201);
      }

      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
    }

    // /api/backups/:id/verify
    const verifyMatch = /^\/api\/backups\/([^/]+)\/verify$/.exec(path);
    if (verifyMatch) {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      const id = verifyMatch[1];
      if (!validId(id)) return json({ error: "invalid_id" }, 400);
      const meta = await env.DB.prepare(
        "SELECT r2_key, sha256, size_bytes FROM backup_snapshots WHERE id = ? AND user_id = ?"
      ).bind(id, user.id).first();
      if (!meta) return json({ error: "not_found" }, 404);
      const obj = await env.BLOBS.get(meta.r2_key);
      if (!obj) return json({ ok: false, reason: "blob_missing" }, 404);
      const actualSha = await sha256Bytes(await obj.arrayBuffer());
      const intact = actualSha === meta.sha256;
      return json({ ok: intact, id, expectedSha256: meta.sha256, actualSha256: actualSha }, intact ? 200 : 422);
    }

    // /api/backups/:id
    const backupMatch = /^\/api\/backups\/([^/]+)$/.exec(path);
    if (backupMatch) {
      const id = backupMatch[1];
      if (!validId(id)) return json({ error: "invalid_id" }, 400);
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      const meta = await env.DB.prepare(
        "SELECT r2_key, sha256, iv, record_count FROM backup_snapshots WHERE id = ? AND user_id = ?"
      ).bind(id, user.id).first();
      if (!meta) return json({ error: "not_found" }, 404);
      const obj = await env.BLOBS.get(meta.r2_key);
      if (!obj) return json({ error: "not_found" }, 404);
      return new Response(obj.body, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Flwr-IV": meta.iv,
          "X-Flwr-SHA256": meta.sha256,
          "X-Flwr-Record-Count": String(meta.record_count)
        }
      });
    }

    return json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
