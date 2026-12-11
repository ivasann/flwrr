import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function envWith(result) {
  return { DB: { prepare(sql) {
    assert.equal(sql, "SELECT 1 AS ok");
    return { async first() { if (result instanceof Error) throw result; return result; } };
  } } };
}
const request = (path = "/health", method = "GET") => new Request("https://example.invalid" + path, { method });

test("health reports connected database", async () => {
  const response = await worker.fetch(request(), envWith({ ok: 1 }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { service: "flwr-api", status: "ok", database: "connected" });
  assert.equal(response.headers.get("cache-control"), "no-store");
});
test("database exceptions do not leak details", async () => {
  const response = await worker.fetch(request(), envWith(new Error("private database detail")));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { service: "flwr-api", status: "unavailable", database: "unavailable" });
});
test("missing D1 binding fails closed", async () => {
  assert.equal((await worker.fetch(request(), {})).status, 503);
});
test("unexpected query result fails closed", async () => {
  assert.equal((await worker.fetch(request(), envWith(null))).status, 503);
});
test("private paths not implemented", async () => {
  for (const path of ["/", "/entries", "/documents", "/users", "/entitlements"]) {
    assert.equal((await worker.fetch(request(path), {})).status, 404);
  }
});
test("unsupported methods rejected before database access", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"]) {
    const response = await worker.fetch(request("/health", method), {});
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET");
  }
});
