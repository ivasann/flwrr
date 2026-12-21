import { verifySession } from "./auth.js";
import { json } from "./json.js";

const MAX_BYTES = 16 * 1024;
const MIN_ITERATIONS = 600000;
const isBase64 = (v, min = 16, max = 4096) =>
  typeof v === "string" && v.length >= min && v.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(v);

export async function handleKeys(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/keys/bundle") return json({ error: "not_found" }, 404);
  if (!["GET", "PUT"].includes(request.method)) {
    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT" });
  }
  try {
    const { user } = await verifySession(request, env);
    if (!user) return json({ error: "unauthenticated" }, 401);

    if (request.method === "GET") {
      const row = await env.DB.prepare(
        `SELECT kdf_algo AS kdfAlgo, kdf_iterations AS kdfIterations, kdf_salt AS kdfSalt,
                wrapped_dek AS wrappedDek, wrapped_dek_iv AS wrappedDekIv,
                recovery_wrapped_dek AS recoveryWrappedDek, recovery_wrapped_dek_iv AS recoveryWrappedDekIv,
                key_version AS keyVersion, updated_at AS updatedAt
         FROM user_key_bundles WHERE user_id = ?`
      ).bind(user.id).first();
      return row ? json({ bundle: row }) : json({ bundle: null }, 200);
    }

    if (request.headers.get("origin") !== url.origin) {
      return json({ error: "forbidden" }, 403);
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return json({ error: "expected_json" }, 415);
    }
    if (Number(request.headers.get("content-length")) > MAX_BYTES) {
      return json({ error: "payload_too_large" }, 413);
    }
    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BYTES) return json({ error: "payload_too_large" }, 413);
      body = JSON.parse(raw);
    } catch {
      return json({ error: "invalid_request" }, 400);
    }

    const { kdfAlgo, kdfIterations, kdfSalt, wrappedDek, wrappedDekIv, recoveryWrappedDek, recoveryWrappedDekIv, baseKeyVersion } = body || {};
    if (
      kdfAlgo !== "PBKDF2-SHA256" ||
      !Number.isSafeInteger(kdfIterations) ||
      kdfIterations < MIN_ITERATIONS ||
      !isBase64(kdfSalt, 16, 256) ||
      !isBase64(wrappedDek, 16, 1024) ||
      !isBase64(wrappedDekIv, 12, 64)
    ) {
      return json({ error: "invalid_key_bundle" }, 400);
    }
    if ((recoveryWrappedDek !== undefined && recoveryWrappedDek !== null) !== (recoveryWrappedDekIv !== undefined && recoveryWrappedDekIv !== null)) {
      return json({ error: "invalid_recovery_bundle" }, 400);
    }
    if (recoveryWrappedDek && (!isBase64(recoveryWrappedDek, 16, 1024) || !isBase64(recoveryWrappedDekIv, 12, 64))) {
      return json({ error: "invalid_recovery_bundle" }, 400);
    }

    const existing = await env.DB.prepare("SELECT key_version FROM user_key_bundles WHERE user_id = ?").bind(user.id).first();
    if (!existing) {
      const row = await env.DB.prepare(
        `INSERT INTO user_key_bundles
           (user_id, kdf_algo, kdf_iterations, kdf_salt, wrapped_dek, wrapped_dek_iv, recovery_wrapped_dek, recovery_wrapped_dek_iv, key_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
         RETURNING kdf_algo AS kdfAlgo, kdf_iterations AS kdfIterations, kdf_salt AS kdfSalt,
                   wrapped_dek AS wrappedDek, wrapped_dek_iv AS wrappedDekIv,
                   recovery_wrapped_dek AS recoveryWrappedDek, recovery_wrapped_dek_iv AS recoveryWrappedDekIv,
                   key_version AS keyVersion, updated_at AS updatedAt`
      ).bind(
        user.id, kdfAlgo, kdfIterations, kdfSalt, wrappedDek, wrappedDekIv,
        recoveryWrappedDek ?? null, recoveryWrappedDekIv ?? null
      ).first();
      return json({ bundle: row }, 201);
    }

    if (!Number.isSafeInteger(baseKeyVersion) || baseKeyVersion !== existing.key_version) {
      return json({ error: "version_conflict", currentKeyVersion: existing.key_version }, 412);
    }
    const row = await env.DB.prepare(
      `UPDATE user_key_bundles SET
         kdf_algo = ?, kdf_iterations = ?, kdf_salt = ?,
         wrapped_dek = ?, wrapped_dek_iv = ?,
         recovery_wrapped_dek = ?, recovery_wrapped_dek_iv = ?,
         key_version = key_version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND key_version = ?
       RETURNING kdf_algo AS kdfAlgo, kdf_iterations AS kdfIterations, kdf_salt AS kdfSalt,
                 wrapped_dek AS wrappedDek, wrapped_dek_iv AS wrappedDekIv,
                 recovery_wrapped_dek AS recoveryWrappedDek, recovery_wrapped_dek_iv AS recoveryWrappedDekIv,
                 key_version AS keyVersion, updated_at AS updatedAt`
    ).bind(
      kdfAlgo, kdfIterations, kdfSalt, wrappedDek, wrappedDekIv,
      recoveryWrappedDek ?? null, recoveryWrappedDekIv ?? null, user.id, baseKeyVersion
    ).first();
    return row ? json({ bundle: row }) : json({ error: "version_conflict" }, 412);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
