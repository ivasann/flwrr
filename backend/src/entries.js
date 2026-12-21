import { verifySession } from "./auth.js";
import { json } from "./json.js";

const MAX_BYTES = 256 * 1024;
const basic = "id, title, content, entry_date AS dateISO, starred";
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const conflict = () => json({error:"version_conflict"}, 412);
const missing = () => json({ error: "not_found" }, 404);
const invalid = () => json({ error: "invalid_request" }, 400);
const tooLarge = () => json({ error: "payload_too_large" }, 413);

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Check if the user has enabled client-side E2EE (requires migration 0004).
// Falls back cleanly to false on pre-0004 schemas so existing tests/data keep working.
async function hasE2eeEnabled(db, userId) {
  try {
    const row = await db.prepare("SELECT 1 AS ok FROM user_key_bundles WHERE user_id = ?").bind(userId).first();
    return Boolean(row);
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ""))) return false;
    throw err;
  }
}

async function isAccountDeleting(db, userId) {
  try {
    const row = await db.prepare(
      "SELECT status FROM account_deletions WHERE user_id = ? AND status != 'completed'"
    ).bind(userId).first();
    return Boolean(row);
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ""))) return false;
    throw err;
  }
}

async function readFields(request, creating) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ error: "expected_json" }, 415);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return tooLarge();
  if (!request.body) return invalid();

  // Also bound chunked bodies and reject malformed UTF-8 before writing.
  let data;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, text = "";
    for await (const chunk of request.body) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BYTES) return tooLarge();
      text += decoder.decode(chunk, { stream: true });
    }
    data = JSON.parse(text + decoder.decode());
  } catch {
    return invalid();
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Object.keys(data).length) return invalid();
  const validators = {
    title: value => typeof value === "string" && value.length <= 512,
    content: value => typeof value === "string" && value.length <= 200000,
    starred: value => typeof value === "boolean",
    pinned: value => typeof value === "boolean",
    position: Number.isSafeInteger,
    sourceEntryId: value => value === "" || validId(value),
    dateISO: validDate
  };
  if (creating) {
    validators.id = validId;
    if (!Object.hasOwn(data, "dateISO")) return invalid();
  }
  for (const [key, value] of Object.entries(data)) {
    if (!Object.hasOwn(validators, key) || !validators[key](value)) return invalid();
  }
  return data;
}

async function execute(request, db, userId, id, url) {
  // The header is a session precondition, never an identity source.
  const account = request.headers.get("X-Flwr-Account");
  if (account !== null && account !== userId) return json({error:"session_changed"}, 403);
  if (await isAccountDeleting(db, userId)) return json({ error: "account_deletion_in_progress" }, 423);

  // Block plaintext POST/PATCH through legacy /api/entries once E2EE is enabled.
  if ((request.method === "POST" || request.method === "PATCH") && await hasE2eeEnabled(db, userId)) {
    return json({ error: "e2ee_enabled_use_sync" }, 409);
  }

  const columns = account === null ? basic + ", version" :
    basic + ", version, position, pinned, source_entry_id AS sourceEntryId";
  // Preserve legacy response bodies. A single-resource ETag also lets
  // clients outside the sync protocol obtain a conditional write token.
  const serialize = ({version, ...row}) => ({...row, starred:Boolean(row.starred),
    ...(account === null ? {} : {version, pinned:Boolean(row.pinned)})});
  const resource = (row, status=200) => json({entry:serialize(row)},status,{ETag:'"'+row.version+'"'});
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  if (request.method === "GET" && !id) {
    const offset = url.searchParams.get("offset") ?? "0";
    if (!/^\d{1,9}$/.test(offset)) return invalid();
    const { results } = await query(
      `SELECT ${columns} FROM entries WHERE user_id = ? AND deleted = 0
       ORDER BY position, entry_date DESC, created_at DESC, id DESC LIMIT 21 OFFSET ?`,
      userId, Number(offset)
    ).all();
    return json({ entries: results.slice(0, 20).map(serialize),
      nextOffset: results.length > 20 ? Number(offset) + 20 : null });
  }
  if (request.method === "GET") {
    const row = await query(`SELECT ${columns} FROM entries WHERE user_id = ? AND id = ? AND deleted = 0`, userId, id).first();
    return row ? resource(row) : missing();
  }
  const match = request.headers.get("If-Match");
  const version = /^"[1-9]\d{0,14}"$/.test(match) ? Number(match.slice(1,-1)) : null;
  async function failedWrite() {
    const exists = await query("SELECT id FROM entries WHERE user_id = ? AND id = ? AND deleted = 0", userId, id).first();
    return exists ? conflict() : missing();
  }
  if (request.method === "DELETE") {
    if (Number(request.headers.get("content-length")) > 0) return invalid();

    if (request.body) {
      for await (const chunk of request.body) {
        if (chunk.byteLength > 0) return invalid();
      }
    }
    if (!version) return json({error:"version_required"}, 428);
    const row = await query(`UPDATE entries SET deleted=1,
      title='', content='', starred=0, pinned=0,
      source_entry_id='', position=0, version=version+1, updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND id=? AND version=? AND deleted=0 RETURNING id`, userId, id, version).first();
    return row ? json({ deleted: true }) : failedWrite();
  }

  const creating = request.method === "POST";
  const fields = await readFields(request, creating);
  if (fields instanceof Response) return fields;
  const { title, content, dateISO, starred } = fields;
  if (creating) {
    const row = await query(
      `INSERT INTO entries (user_id, id, title, content, entry_date, starred, pinned, position, source_entry_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING ${columns}`,
      userId, fields.id ?? crypto.randomUUID(), title ?? "", content ?? "", dateISO, Number(starred ?? false),
      Number(fields.pinned ?? false), fields.position ?? 0, fields.sourceEntryId ?? ""
    ).first();
    return row ? resource(row,201) : json({ error: "id_conflict" }, 409);
  }
  if (!version) return json({error:"version_required"}, 428);
  // Explicit nulls are invalid, so SQL NULL always means an omitted field.
  const row = await query(
    `UPDATE entries SET title = COALESCE(?, title), content = COALESCE(?, content),
     entry_date = COALESCE(?, entry_date), starred = COALESCE(?, starred),
     pinned=COALESCE(?, pinned), position=COALESCE(?, position), source_entry_id=COALESCE(?, source_entry_id),
     version=version+1, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND id = ? AND version = ? AND deleted = 0 RETURNING ${columns}`,
    title ?? null, content ?? null, dateISO ?? null, starred === undefined ? null : Number(starred),
    fields.pinned === undefined ? null : Number(fields.pinned), fields.position ?? null, fields.sourceEntryId ?? null, userId, id, version
  ).first();
  return row ? resource(row) : failedWrite();
}

export async function handleEntries(request, env) {
  const url = new URL(request.url);
  const match = /^\/api\/entries(?:\/([^/]+))?$/.exec(url.pathname);
  if (!match) return missing();
  const id = match[1];
  const methods = id ? ["GET", "PATCH", "DELETE"] : ["GET", "POST"];
  if (!methods.includes(request.method)) {
    return json({ error: "method_not_allowed" }, 405, { Allow: methods.join(", ") });
  }
  try {
    const { user } = await verifySession(request, env);
    if (!user) return json({ error: "unauthenticated" }, 401);
    if (request.method !== "GET" && request.headers.get("origin") !== url.origin) {
      return json({ error: "forbidden" }, 403);
    }
    if (id && !validId(id)) return invalid();
    return await execute(request, env.DB, user.id, id, url);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
