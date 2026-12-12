import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

const origin = "https://flwr.example";
const base = "/api/entries";
const entry = { id: "entry-1", title: "First", dateISO: "2024-02-29", content: "It's 🌸\nprivate", starred: true };

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["0001_initial.sql", "0002_auth.sql", "0003_journal_sync.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  for (const id of ["a", "b", "c"]) {
    db.prepare("INSERT INTO users(id,auth_subject,email) VALUES(?,?,?)").run(id, id, id+"@example.com");
    const hash = createHash("sha256").update(id.repeat(64)).digest("hex");
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash, id, Math.floor(Date.now()/1000) + (id === "c" ? -1 : 600));
  }
  const env = {
    ASSETS: { fetch: () => new Response("static") },
    DB: { prepare(sql) {
      const stmt = db.prepare(sql);
      return { bind: (...args) => ({
        first: () => stmt.get(...args) ?? null,
        all: () => ({ results: stmt.all(...args) })
      }) };
    } }
  };
  async function call(status, method, path, data, account = "a", source = origin, type = "application/json", extra = {}) {
    const headers = new Headers({ "Content-Type": type });
    if (["PATCH", "DELETE"].includes(method) && extra !== null) {
      const current = db.prepare("SELECT version FROM entries WHERE id=? AND user_id=?").get(path.split("/").pop(), account);
      headers.set("If-Match", '"'+(current?.version ?? 1)+'"');
    }
    for (const [key,value] of Object.entries(extra ?? {})) headers.set(key,value);
    if (account) headers.set("Cookie", "__Host-flwr_session=" + account.repeat(64));
    if (source) headers.set("Origin", source);
    const body = typeof data === "string" ? data : JSON.stringify(data);
    const response = await worker.fetch(new Request(origin + path, { method, headers, body }), env);
    assert.equal(response.status, status, method + " " + path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  }
  return { call, db };
}

test("create, list, read, partial edit and delete", async t => {
  const { call } = setup(t);
  assert.deepEqual(await call(201, "POST", base, entry), { entry });
  assert.deepEqual(await call(200, "GET", base), { entries: [entry], nextOffset: null });
  const path = base + "/" + entry.id;
  assert.deepEqual(await call(200, "GET", path), { entry });
  const patch = { title: "", starred: false, dateISO: "2026-12-12" };
  assert.deepEqual(await call(200, "PATCH", path, patch), { entry: { ...entry, ...patch } });
  await call(200, "PATCH", path, { content: "edited" });
  assert.equal((await call(200, "GET", path)).entry.content, "edited");
  await call(200, "DELETE", path);
  for (const method of ["GET", "PATCH", "DELETE"]) {
    await call(404, method, path, method === "PATCH" ? patch : undefined);
  }
  assert.deepEqual((await call(200, "GET", base)).entries, []);
});

test("generated IDs, defaults and ordered pagination", async t => {
  const { call } = setup(t);
  for (let day = 1; day <= 21; day++) {
    const dateISO = "2026-01-" + String(day).padStart(2, "0");
    const { entry } = await call(201, "POST", base, { dateISO });
    assert.match(entry.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(entry, { id: entry.id, dateISO, title: "", content: "", starred: false });
  }
  const page = await call(200, "GET", base);
  assert.equal(page.entries.length, 20);
  assert.equal(page.entries[0].dateISO, "2026-01-21");
  assert.equal(page.nextOffset, 20);
  const last = await call(200, "GET", base + "?offset=20");
  assert.deepEqual(last.entries.map(e => e.dateISO), ["2026-01-01"]);
  assert.equal(last.nextOffset, null);
});

test("duplicate IDs cannot overwrite and foreign entries appear missing", async t => {
  const { call } = setup(t);
  await call(201, "POST", base, entry);
  const path = base + "/" + entry.id;
  for (const account of ["a", "b"]) {
    await call(409, "POST", base, { ...entry, content: "overwrite" }, account);
  }
  assert.deepEqual((await call(200, "GET", base + "?user_id=a", undefined, "b")).entries, []);
  for (const method of ["GET", "PATCH", "DELETE"]) {
    const body = method === "PATCH" ? { content: "overwrite" } : undefined;
    const foreign = await call(404, method, path, body, "b");
    assert.deepEqual(foreign, await call(404, method, base + "/missing", body, "b"));
  }
  assert.deepEqual(await call(200, "GET", path), { entry });
});

test("missing, expired and unknown sessions fail on every route", async t => {
  const { call } = setup(t);
  for (const account of [null, "c", "d"]) {
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const path = ["GET", "POST"].includes(method) ? base : base + "/one";
      await call(401, method, path, undefined, account);
    }
    await call(401, "GET", base + "/one", undefined, account);
  }
});

test("all mutations require an exact Origin", async t => {
  const { call } = setup(t);
  await call(201, "POST", base, entry);
  const path = base + "/" + entry.id;
  for (const source of [null, "null", origin + ".evil.example", "http://flwr.example"]) {
    await call(403, "POST", base, { dateISO: entry.dateISO }, "a", source);
    await call(403, "PATCH", path, { starred: false }, "a", source);
    await call(403, "DELETE", path, undefined, "a", source);
  }
  assert.deepEqual((await call(200, "GET", base)).entries, [entry]);
});

test("invalid fields, dates, IDs, JSON and byte limits fail without writing", async t => {
  const { call } = setup(t);
  for (const value of ["{", null, [], {}, { title: "no date" }]) await call(400, "POST", base, value);
  for (const fields of [
    { user_id: "b" }, { userId: "b" }, { constructor: true }, { starred: 1 }, { content: null },
    { title: 1 }, { title: "a".repeat(513) }, { content: "a".repeat(200001) },
    { dateISO: "2025-02-29" }, { dateISO: "0000-01-01" }, { dateISO: "2024-13-01" },
    { dateISO: "2024-2-3" }, { id: "../a" }, { id: 3 }, { id: "a".repeat(129) }
  ]) {
    await call(400, "POST", base, { ...entry, ...fields });
    await call(400, "PATCH", base + "/one", fields);
  }
  await call(400, "PATCH", base + "/one", { id: "valid" });
  await call(400, "PATCH", base + "/one", {});
  await call(400, "GET", base + "/bad%20id");
  await call(400, "GET", base + "?offset=-1");
  await call(415, "POST", base, entry, "a", origin, "text/plain");
  await call(413, "POST", base, { ...entry, content: "花".repeat(90000) });
  assert.deepEqual((await call(200, "GET", base)).entries, []);
});

test("API avoids assets and hides database errors", async t => {
  const { call, db } = setup(t);
  await call(404, "GET", "/api/unknown");
  await call(405, "PUT", base);
  db.exec("PRAGMA query_only = ON");
  assert.deepEqual(await call(503, "POST", base, entry), { error: "unavailable" });
});

test("DELETE accepts empty body streams safely", async t => {
  const { call } = setup(t);
  await call(201, "POST", base, entry);

  const path = base + "/" + entry.id;

  await call(400, "DELETE", path, "unexpected");
  await call(404, "DELETE", path, "", "b");
  await call(200, "DELETE", path, "");
  await call(404, "GET", path);
});

test("conditional updates, deletes, session binding and tombstones", async t => {
  const {call} = setup(t);
  const path = base + "/" + entry.id;
  const send = (status, method, body, headers) => call(status, method, method === "POST" ? base : path,
    body, "a", origin, "application/json", headers);
  const account = {"X-Flwr-Account":"a"};
  const stale = {...account, "If-Match":'"1"'};
  await send(403,"POST",entry,{"X-Flwr-Account":"b"});
  const created = await send(201,"POST",{...entry,pinned:true,position:7},account);
  assert.equal(created.entry.version,1);
  assert.equal(created.entry.pinned,true);
  await send(428,"PATCH",{title:"blind"},null);
  await send(428,"DELETE",undefined,null);
  const winner = await send(200,"PATCH",{content:"winner"},stale);
  assert.equal(winner.entry.version,2);
  assert.equal(winner.entry.position,7);
  await send(412,"PATCH",{content:"loser"},stale);
  await send(412,"DELETE",undefined,stale);
  assert.equal((await send(200,"GET",undefined,account)).entry.content,"winner");
  await send(200,"DELETE",undefined,{...account,"If-Match":'"2"'});
  await send(404,"GET",undefined,account);
  await send(409,"POST",entry,account);
});

test("deleted entries retain no private journal text", async t => {
  const { call, db } = setup(t);

  await call(201, "POST", base, entry);
  await call(200, "DELETE", base + "/" + entry.id);

  const row = db.prepare(
    "SELECT title, content, deleted FROM entries WHERE id=?"
  ).get(entry.id);

  assert.equal(row.title, "");
  assert.equal(row.content, "");
  assert.equal(row.deleted, 1);

  await call(409, "POST", base, entry);
});
