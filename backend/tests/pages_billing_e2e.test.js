import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

// Drive the generated Pages Worker (the artifact that is actually deployed) end to end.
const worker = (await import("data:text/javascript;base64," +
  fs.readFileSync(new URL("../../frontend/_worker.js", import.meta.url)).toString("base64"))).default;

const ORIGIN = "https://flwr.space";
const migrationsDir = new URL("../migrations/", import.meta.url);
const DODO_WEBHOOK_SECRET = "whsec_" + btoa("flwr-test-webhook-secret-32-bytes");

function createDB() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const file of [
    "0001_initial.sql", "0002_auth.sql", "0003_journal_sync.sql", "0004_e2ee_sync_billing.sql",
    "0005_deletion_and_sessions.sql", "0006_journal_vault.sql", "0007_razorpay_orders.sql",
    "0008_dodo_payments.sql"
  ]) sqlite.exec(fs.readFileSync(new URL(file, migrationsDir), "utf8"));
  return {
    sqlite,
    prepare(sql) {
      return { bind(...args) { return {
        async first() { return sqlite.prepare(sql).get(...args) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { const res = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(res.changes) } }; }
      }; } };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try { const out = []; for (const s of statements) out.push(await s.run()); sqlite.exec("COMMIT"); return out; }
      catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    }
  };
}

const sha256Hex = async value =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
    byte => byte.toString(16).padStart(2, "0")).join("");

async function seedSession(db, userId, email) {
  const now = Math.floor(Date.now() / 1000);
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES (?, ?, ?)").run(userId, "google:" + userId, email);
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(await sha256Hex(token), userId, now + 7 * 86400, now);
  return `__Host-flwr_session=${token}`;
}

async function signHex(secret, payload) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))),
    byte => byte.toString(16).padStart(2, "0")).join("");
}

async function signWebhook(id, timestamp, body) {
  const keyBytes = Uint8Array.from(atob(DODO_WEBHOOK_SECRET.slice(6)), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return "v1," + btoa(String.fromCharCode(...sig));
}

function billingEnv(db, extra = {}) {
  return {
    DB: db, GOOGLE_CLIENT_ID: "google-client", GOOGLE_CLIENT_SECRET: "google-secret",
    RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "razorpay_test_secret",
    RAZORPAY_WEBHOOK_SECRET: "razorpay_test_webhook",
    DODO_PAYMENTS_API_KEY: "dodo_test_mock", DODO_PRODUCT_ID: "prod_flwr",
    DODO_PAYMENTS_WEBHOOK_KEY: DODO_WEBHOOK_SECRET,
    ...extra
  };
}

function call(env, path, { method = "GET", cookie, account, country, price, body, headers = {} } = {}) {
  const request = new Request(ORIGIN + path, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(account ? { "X-Flwr-Account": account } : {}),
      ...(price ? { "X-Flwr-Price": price } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
  });
  Object.defineProperty(request, "cf", { value: { country } });
  return worker.fetch(request, env);
}

test("India: generated Worker sells ₹299 through Razorpay and revokes a refunded order", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  const env = billingEnv(db);
  let orderRequest;
  const transport = t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://api.razorpay.com/v1/orders") {
      orderRequest = JSON.parse(options.body);
      return Response.json({ id: "order_e2e", amount: 29900, currency: "INR", status: "created" });
    }
    if (url === "https://api.razorpay.com/v1/payments/pay_e2e") {
      return Response.json({ id: "pay_e2e", order_id: "order_e2e", amount: 29900, currency: "INR", status: "captured", amount_refunded: 29900 });
    }
    throw new Error("unexpected provider call: " + url);
  });

  const features = await (await call(env, "/api/features", { country: "IN" })).json();
  assert.equal(features.provider, "razorpay");
  assert.equal(features.billing, true);

  const checkout = await call(env, "/api/billing/checkout", { method: "POST", cookie, account: "buyer", country: "IN", price: "inr:29900" });
  assert.equal(checkout.status, 200);
  const order = await checkout.json();
  assert.equal(order.provider, "razorpay");
  assert.equal(order.amount, 29900);
  assert.equal(orderRequest.amount, 29900);
  assert.equal(orderRequest.notes.flwr_user_id, "buyer");

  const verify = await call(env, "/api/billing/verify", {
    method: "POST", cookie, account: "buyer", country: "IN",
    body: {
      razorpay_order_id: "order_e2e", razorpay_payment_id: "pay_e2e",
      razorpay_signature: await signHex(env.RAZORPAY_KEY_SECRET, "order_e2e|pay_e2e")
    }
  });
  assert.equal(verify.status, 200);
  assert.deepEqual(await verify.json(), { ok: true, premium: true });

  const entitlement = await (await call(env, "/api/billing/entitlement", { cookie, account: "buyer", country: "IN" })).json();
  assert.equal(entitlement.premium, true);
  assert.equal(entitlement.source, "razorpay");

  const refundBody = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { payment_id: "pay_e2e" } } } });
  const refund = await call(env, "/api/billing/webhooks/razorpay", {
    method: "POST", country: "IN", body: refundBody,
    headers: { "x-razorpay-signature": await signHex(env.RAZORPAY_WEBHOOK_SECRET, refundBody), "x-razorpay-event-id": "evt_refund_e2e" }
  });
  assert.equal(refund.status, 200);
  assert.equal((await refund.json()).action, "revoke");
  const after = await (await call(env, "/api/billing/entitlement", { cookie, account: "buyer", country: "IN" })).json();
  assert.equal(after.premium, false);
  assert.ok(transport.mock.callCount() >= 3);
});

test("International: generated Worker sells $12 through Dodo, confirms server-side and reconciles refunds", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  const env = billingEnv(db);
  const payment = {
    payment_id: "pay_dodo_e2e", status: "succeeded", refund_status: null,
    currency: "EUR", total_amount: 1100, tax: 100,
    metadata: {
      flwr_user_id: "buyer", flwr_product_id: "prod_flwr",
      flwr_checkout_version: "2", flwr_base_price_usd_cents: "1200"
    },
    product_cart: [{ product_id: "prod_flwr", quantity: 1 }]
  };
  let refunded = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://test.dodopayments.com/products/prod_flwr") {
      return Response.json({
        product_id: "prod_flwr", is_recurring: false,
        price: { currency: "USD", price: 1200, type: "one_time_price",
          discount: 0, discount_bps: 0, pay_what_you_want: false, purchasing_power_parity: false }
      });
    }
    if (url === "https://test.dodopayments.com/products/prod_flwr/localized-prices") {
      return Response.json({ items: [] });
    }
    if (url === "https://test.dodopayments.com/checkouts") {
      const payload = JSON.parse(options.body);
      assert.equal(payload.metadata.flwr_user_id, "buyer");
      assert.equal(payload.metadata.flwr_checkout_version, "2");
      assert.equal(payload.metadata.flwr_base_price_usd_cents, "1200");
      assert.equal("billing_currency" in payload, false);
      return Response.json({ session_id: "cks_e2e", checkout_url: "https://test.checkout.dodopayments.com/session/cks_e2e" });
    }
    if (url === "https://test.dodopayments.com/payments/pay_dodo_e2e") {
      return Response.json(refunded ? { ...payment, refund_status: "full" } : payment);
    }
    throw new Error("unexpected provider call: " + url);
  });

  const checkout = await call(env, "/api/billing/checkout", { method: "POST", cookie, account: "buyer", country: "US", price: "usd:1200" });
  assert.equal(checkout.status, 200);
  assert.equal((await checkout.json()).provider, "dodo");

  const confirm = await call(env, "/api/billing/dodo/confirm", {
    method: "POST", cookie, account: "buyer", country: "US", body: { payment_id: "pay_dodo_e2e" }
  });
  assert.equal(confirm.status, 200);
  assert.deepEqual(await confirm.json(), { ok: true, premium: true });

  const active = await (await call(env, "/api/billing/entitlement", { cookie, account: "buyer", country: "US" })).json();
  assert.equal(active.premium, true);
  assert.equal(active.source, "dodo");

  // Refund webhook: verified, re-reads the payment and revokes.
  refunded = true;
  const body = JSON.stringify({ type: "refund.succeeded", data: { payment_id: "pay_dodo_e2e" } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const webhook = await call(env, "/api/billing/webhooks/dodo", {
    method: "POST", country: "US", body,
    headers: {
      "webhook-id": "dodo_evt_e2e", "webhook-timestamp": timestamp,
      "webhook-signature": await signWebhook("dodo_evt_e2e", timestamp, body)
    }
  });
  assert.equal(webhook.status, 200);
  assert.equal((await webhook.json()).action, "revoke");

  const revoked = await (await call(env, "/api/billing/entitlement", { cookie, account: "buyer", country: "US" })).json();
  assert.equal(revoked.premium, false);
});

test("Entitlement checks stay available when the visitor's region has no configured provider", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  db.sqlite.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES ('e1', 'buyer', 'premium', 'razorpay', 'pay_old', 'active', CURRENT_TIMESTAMP, NULL)").run();
  // Only Dodo is configured, and the visitor is in India: no provider is offered, but premium still resolves.
  const env = billingEnv(db, { RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", RAZORPAY_WEBHOOK_SECRET: "" });
  const features = await (await call(env, "/api/features", { country: "IN" })).json();
  assert.equal(features.billing, false);
  assert.equal(features.entitlement, true);
  const entitlement = await call(env, "/api/billing/entitlement", { cookie, account: "buyer", country: "IN" });
  assert.equal(entitlement.status, 200);
  assert.equal((await entitlement.json()).premium, true);
  const checkout = await call(env, "/api/billing/checkout", { method: "POST", cookie, account: "buyer", country: "IN", price: "inr:29900" });
  assert.equal(checkout.status, 503);
});
