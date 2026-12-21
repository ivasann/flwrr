import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

const ORIGIN = "https://flwr-api-dev.example";
const migrationsDir = new URL("../migrations/", import.meta.url);

// Minimal D1 adapter over Node 22 built-in SQLite (disposable in-memory DB).
function createD1(applyAll = true) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const files = ["0001_initial.sql", "0002_auth.sql", "0003_journal_sync.sql"];
  for (const f of files) {
    sqlite.exec(fs.readFileSync(new URL(f, migrationsDir), "utf8"));
  }
  if (applyAll) {
    sqlite.exec(fs.readFileSync(new URL("0004_e2ee_sync_billing.sql", migrationsDir), "utf8"));
    sqlite.exec(fs.readFileSync(new URL("0005_deletion_and_sessions.sql", migrationsDir), "utf8"));
  }
  const db = {
    sqlite,
    prepare(sql) {
      return {
        sql,
        params: [],
        bind(...args) {
          const bound = this;
          return {
            sql: bound.sql,
            params: args,
            async first() {
              const row = sqlite.prepare(sql).get(...args);
              return row ?? null;
            },
            async all() {
              return { results: sqlite.prepare(sql).all(...args) };
            },
            async run() {
              const res = sqlite.prepare(sql).run(...args);
              return { success: true, meta: { changes: Number(res.changes) } };
            }
          };
        }
      };
    },
    async batch(stmts) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    }
  };
  return db;
}

function createMockR2() {
  const map = new Map();
  return {
    map,
    async put(key, value, opts = {}) {
      const bytes = value instanceof ArrayBuffer ? new Uint8Array(value.slice(0)) : new Uint8Array(value);
      map.set(key, { bytes, opts });
    },
    async get(key) {
      const hit = map.get(key);
      if (!hit) return null;
      return {
        body: hit.bytes,
        async arrayBuffer() { return hit.bytes.slice().buffer; }
      };
    },
    async delete(key) {
      map.delete(key);
    }
  };
}

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const sha256Hex = async buf =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), b => b.toString(16).padStart(2, "0")).join("");

async function seedSession(db, userId, email) {
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES (?, ?, ?)").run(userId, "google:" + userId, email);
  const rawToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
  const tokenHash = await sha256Hex(new TextEncoder().encode(rawToken));
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    tokenHash, userId, Math.floor(Date.now() / 1000) + 3600
  );
  return `__Host-flwr_session=${rawToken}`;
}

test("migration 0004 cleanly upgrades existing 0001-0003 database without losing data", () => {
  const db = createD1(false);
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES ('u1', 'google:u1', 'u1@example.com')").run();
  db.sqlite.prepare("INSERT INTO entries (id, user_id, title, content, entry_date, version) VALUES ('e1', 'u1', 'Existing', 'Keep me', '2026-12-20', 2)").run();
  db.sqlite.exec(fs.readFileSync(new URL("0004_e2ee_sync_billing.sql", migrationsDir), "utf8"));
  const row = db.sqlite.prepare("SELECT id, title, content, version, encrypted, iv FROM entries WHERE id = 'e1'").get();
  assert.equal(row.title, "Existing");
  assert.equal(row.content, "Keep me");
  assert.equal(row.version, 2);
  assert.equal(row.encrypted, 0);
  assert.equal(row.iv, null);
});

test("E2EE key bundle, PBKDF2-SHA256 600k wrap, recovery key unlock, and wrong passphrase rejection", async () => {
  const db = createD1(true);
  const cookie = await seedSession(db, "u_e2ee", "e2ee@example.com");
  const env = { DB: db };

  // Real client-side key hierarchy
  const dekRaw = crypto.getRandomValues(new Uint8Array(32));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));
  const recIv = crypto.getRandomValues(new Uint8Array(12));

  async function deriveKek(passphrase, s, iter = 600000) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: s, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  const kek = await deriveKek("correct-horse-battery-staple", salt);
  const recKek = await deriveKek("recovery-key-9999-xxxx", salt);
  const wrappedDek = await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrapIv }, kek, dekRaw);
  const recWrappedDek = await crypto.subtle.encrypt({ name: "AES-GCM", iv: recIv }, recKek, dekRaw);

  // Weak iterations (< 600,000) rejected
  const weak = await worker.fetch(new Request(ORIGIN + "/api/keys/bundle", {
    method: "PUT",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      kdfAlgo: "PBKDF2-SHA256",
      kdfIterations: 100000,
      kdfSalt: b64(salt),
      wrappedDek: b64(wrappedDek),
      wrappedDekIv: b64(wrapIv)
    })
  }), env);
  assert.equal(weak.status, 400);

  // Valid bundle stored
  const putRes = await worker.fetch(new Request(ORIGIN + "/api/keys/bundle", {
    method: "PUT",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      kdfAlgo: "PBKDF2-SHA256",
      kdfIterations: 600000,
      kdfSalt: b64(salt),
      wrappedDek: b64(wrappedDek),
      wrappedDekIv: b64(wrapIv),
      recoveryWrappedDek: b64(recWrappedDek),
      recoveryWrappedDekIv: b64(recIv)
    })
  }), env);
  assert.equal(putRes.status, 201);

  // Fetch on second device, fail wrong passphrase, succeed with recovery key
  const { bundle } = await (await worker.fetch(new Request(ORIGIN + "/api/keys/bundle", {
    method: "GET",
    headers: { Cookie: cookie }
  }), env)).json();

  const wrongKek = await deriveKek("wrong-passphrase", unb64(bundle.kdfSalt), bundle.kdfIterations);
  await assert.rejects(() => crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(bundle.wrappedDekIv) }, wrongKek, unb64(bundle.wrappedDek)));

  const recKek2 = await deriveKek("recovery-key-9999-xxxx", unb64(bundle.kdfSalt), bundle.kdfIterations);
  const recovered = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(bundle.recoveryWrappedDekIv) }, recKek2, unb64(bundle.recoveryWrappedDek)));
  assert.deepEqual(recovered, dekRaw);
});

test("encrypted sync push/pull, idempotency, conflict preservation, tombstones, and account isolation", async () => {
  const db = createD1(true);
  const cookieA = await seedSession(db, "user_A", "a@example.com");
  const cookieB = await seedSession(db, "user_B", "b@example.com");
  const env = { DB: db };

  const dek = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv1 = crypto.getRandomValues(new Uint8Array(12));
  const secretText = "Very private journal reflection 12345";
  const ct1 = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv1 }, dek, new TextEncoder().encode(secretText));

  // Push encrypted entry
  const p1 = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_1",
      entryId: "entry_1",
      op: "upsert",
      baseVersion: 0,
      dateISO: "2026-12-20",
      encrypted: true,
      payload: b64(ct1),
      iv: b64(iv1)
    })
  }), env);
  assert.equal(p1.status, 201);
  assert.equal((await p1.json()).version, 1);

  // Confirm zero plaintext stored in D1
  const dbRow = db.sqlite.prepare("SELECT title, content, encrypted FROM entries WHERE id = 'entry_1'").get();
  assert.equal(dbRow.encrypted, 1);
  assert.doesNotMatch(dbRow.content, /private journal/i);

  // Duplicate retry returns duplicate: true, does not bump version
  const pDup = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_1",
      entryId: "entry_1",
      op: "upsert",
      baseVersion: 0,
      dateISO: "2026-12-20",
      encrypted: true,
      payload: b64(ct1),
      iv: b64(iv1)
    })
  }), env);
  assert.equal(pDup.status, 200);
  assert.equal((await pDup.json()).duplicate, true);

  // Device 2 updates cleanly to version 2
  const iv2 = crypto.getRandomValues(new Uint8Array(12));
  const ct2 = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv2 }, dek, new TextEncoder().encode("Device 2 update"));
  const p2 = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_2",
      entryId: "entry_1",
      op: "upsert",
      baseVersion: 1,
      dateISO: "2026-12-20",
      encrypted: true,
      payload: b64(ct2),
      iv: b64(iv2)
    })
  }), env);
  assert.equal(p2.status, 200);
  assert.equal((await p2.json()).version, 2);

  // Offline Device 1 pushes stale baseVersion=1 -> 409 Conflict, preserves conflict revision
  const pConflict = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_3_stale",
      entryId: "entry_1",
      op: "upsert",
      baseVersion: 1,
      dateISO: "2026-12-20",
      encrypted: true,
      payload: b64(ct1),
      iv: b64(iv1)
    })
  }), env);
  assert.equal(pConflict.status, 409);
  const conflictJson = await pConflict.json();
  assert.ok(conflictJson.conflictRevisionId);

  const revs = await (await worker.fetch(new Request(ORIGIN + "/api/sync/revisions/entry_1", {
    headers: { Cookie: cookieA }
  }), env)).json();
  assert.equal(revs.revisions.some(r => r.reason === "conflict"), true);

  // User B cannot see or mutate User A's entry
  const pullB = await (await worker.fetch(new Request(ORIGIN + "/api/sync/pull", {
    headers: { Cookie: cookieB }
  }), env)).json();
  assert.equal(pullB.items.length, 0);

  const pushB = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieB, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_b_evil",
      entryId: "entry_1",
      op: "delete",
      baseVersion: 2
    })
  }), env);
  assert.equal(pushB.status, 404);

  // Tombstone delete propagates and wipes ciphertext
  const delA = await worker.fetch(new Request(ORIGIN + "/api/sync/push", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: "mut_del",
      entryId: "entry_1",
      op: "delete",
      baseVersion: 2
    })
  }), env);
  assert.equal(delA.status, 200);
  const pullAfterDel = await (await worker.fetch(new Request(ORIGIN + "/api/sync/pull", {
    headers: { Cookie: cookieA }
  }), env)).json();
  assert.equal(pullAfterDel.items[0].deleted, true);
  assert.equal(pullAfterDel.items[0].content, "");
});

test("R2 encrypted blobs, backup verification, corruption detection, and account export/delete", async () => {
  const db = createD1(true);
  const blobs = createMockR2();
  const cookieA = await seedSession(db, "user_r2_a", "r2a@example.com");
  const cookieB = await seedSession(db, "user_r2_b", "r2b@example.com");
  const env = { DB: db, BLOBS: blobs };

  const bytes = crypto.getRandomValues(new Uint8Array(64));
  const sha = await sha256Hex(bytes);
  const iv = b64(crypto.getRandomValues(new Uint8Array(12)));

  // Upload encrypted PDF blob
  const up = await worker.fetch(new Request(ORIGIN + "/api/blobs/pdf_1", {
    method: "PUT",
    headers: { Cookie: cookieA, Origin: ORIGIN, "X-Flwr-IV": iv, "X-Flwr-SHA256": sha, "X-Flwr-Kind": "pdf" },
    body: bytes
  }), env);
  assert.equal(up.status, 201);

  // User B blocked from reading User A's blob
  const readB = await worker.fetch(new Request(ORIGIN + "/api/blobs/pdf_1", {
    headers: { Cookie: cookieB }
  }), env);
  assert.equal(readB.status, 404);

  // Create encrypted backup snapshot and verify intact
  const bk = await worker.fetch(new Request(ORIGIN + "/api/backups", {
    method: "POST",
    headers: { Cookie: cookieA, Origin: ORIGIN, "X-Flwr-IV": iv, "X-Flwr-SHA256": sha, "X-Flwr-Record-Count": "3" },
    body: bytes
  }), env);
  assert.equal(bk.status, 201);
  const { id: bkId } = await bk.json();

  const verOk = await worker.fetch(new Request(ORIGIN + `/api/backups/${bkId}/verify`, {
    method: "POST",
    headers: { Cookie: cookieA }
  }), env);
  assert.equal(verOk.status, 200);

  // Corrupt R2 object and verify integrity check detects it (422)
  const bkRow = db.sqlite.prepare("SELECT r2_key FROM backup_snapshots WHERE id = ?").get(bkId);
  blobs.map.get(bkRow.r2_key).bytes[0] ^= 0xff;
  const verBad = await worker.fetch(new Request(ORIGIN + `/api/backups/${bkId}/verify`, {
    method: "POST",
    headers: { Cookie: cookieA }
  }), env);
  assert.equal(verBad.status, 422);

  // Export account data
  const exp = await (await worker.fetch(new Request(ORIGIN + "/api/account/export", {
    headers: { Cookie: cookieA }
  }), env)).json();
  assert.equal(exp.format, "flwr-account-export");
  assert.equal(exp.blobs.length, 1);
  assert.equal(exp.backups.length, 1);

  // Delete account purges D1 rows & R2 objects
  const del = await worker.fetch(new Request(ORIGIN + "/api/account", {
    method: "DELETE",
    headers: { Cookie: cookieA, Origin: ORIGIN, "X-Flwr-Confirm-Delete": "DELETE-MY-ACCOUNT" }
  }), env);
  assert.equal(del.status, 200);
  assert.equal(blobs.map.size, 0);
  assert.equal(db.sqlite.prepare("SELECT id FROM users WHERE id = 'user_r2_a'").get(), undefined);
});

test("Email OTP enforces single-use, rate limiting, and creates an isolated session", async () => {
  const db = createD1(true);
  let sentCode = null;
  const env = {
    DB: db,
    OTP_PEPPER: "test-pepper",
    EMAIL_SENDER: async ({ code }) => { sentCode = code; }
  };

  // Request OTP
  const req = await worker.fetch(new Request(ORIGIN + "/auth/otp/request", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "otpuser@example.com" })
  }), env);
  assert.equal(req.status, 200);
  assert.match(sentCode, /^\d{6}$/);

  // Wrong code rejected
  const bad = await worker.fetch(new Request(ORIGIN + "/auth/otp/verify", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "otpuser@example.com", code: sentCode === "000000" ? "111111" : "000000" })
  }), env);
  assert.equal(bad.status, 401);

  // Valid code succeeds once and sets HttpOnly Secure cookie
  const ok = await worker.fetch(new Request(ORIGIN + "/auth/otp/verify", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "otpuser@example.com", code: sentCode })
  }), env);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("Set-Cookie"), /__Host-flwr_session=/);

  // Replay rejected
  const replay = await worker.fetch(new Request(ORIGIN + "/auth/otp/verify", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "otpuser@example.com", code: sentCode })
  }), env);
  assert.equal(replay.status, 401);

  // Rate limit kicks in after 5 OTP requests in window
  let lastStatus = 200;
  for (let i = 0; i < 6; i++) {
    const r = await worker.fetch(new Request(ORIGIN + "/auth/otp/request", {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otpuser@example.com" })
    }), env);
    lastStatus = r.status;
  }
  assert.equal(lastStatus, 429);
});
