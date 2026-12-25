import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  handleBilling,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
  verifyDodoPayment,
  verifyDodoProduct,
  verifyDodoWebhookSignature,
  regionalPrice
} from "../src/billing.js";

const ORIGIN = "https://flwr.space";
const migrationsDir = new URL("../migrations/", import.meta.url);

function createDB() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const file of [
    "0001_initial.sql",
    "0002_auth.sql",
    "0003_journal_sync.sql",
    "0004_e2ee_sync_billing.sql",
    "0005_deletion_and_sessions.sql",
    "0006_journal_vault.sql",
    "0007_razorpay_orders.sql",
    "0008_dodo_payments.sql"
  ]) {
    sqlite.exec(fs.readFileSync(new URL(file, migrationsDir), "utf8"));
  }
  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() { return sqlite.prepare(sql).get(...args) ?? null; },
            async all() { return { results: sqlite.prepare(sql).all(...args) }; },
            async run() {
              const res = sqlite.prepare(sql).run(...args);
              return { success: true, meta: { changes: Number(res.changes) } };
            }
          };
        }
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

const sha256Hex = async value =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
    byte => byte.toString(16).padStart(2, "0")).join("");

async function addSession(db, userId) {
  const now = Math.floor(Date.now() / 1000);
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(await sha256Hex(token), userId, now + 7 * 86400, now);
  return `__Host-flwr_session=${token}`;
}

async function seedSession(db, userId, email) {
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES (?, ?, ?)")
    .run(userId, "google:" + userId, email);
  return addSession(db, userId);
}

async function signHmac(secret, payload) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function checkoutRequest({ cookie, account = "buyer", country, price, body }) {
  const request = new Request(ORIGIN + "/api/billing/checkout", {
    method: "POST",
    headers: {
      Cookie: cookie, Origin: ORIGIN, "X-Flwr-Account": account,
      ...(price ? { "X-Flwr-Price": price } : {}),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  Object.defineProperty(request, "cf", { value: { country } });
  return request;
}

const RAZORPAY_ENV = {
  RAZORPAY_KEY_ID: "rzp_test_key",
  RAZORPAY_KEY_SECRET: "test_secret",
  RAZORPAY_WEBHOOK_SECRET: "test_webhook"
};
const DODO_ENV = { DODO_PAYMENTS_API_KEY: "dodo_test_mock", DODO_PRODUCT_ID: "prod_flwr" };

function dodoProduct(overrides = {}) {
  return {
    product_id: "prod_flwr",
    is_recurring: false,
    price: {
      currency: "USD", price: 1200, type: "one_time_price",
      discount: 0, discount_bps: 0,
      pay_what_you_want: false, purchasing_power_parity: false
    },
    ...overrides
  };
}

function dodoPayment(overrides = {}) {
  return {
    payment_id: "pay_dodo_1", status: "succeeded", refund_status: null,
    currency: "USD", total_amount: 1300, tax: 100,
    metadata: {
      flwr_user_id: "buyer", flwr_product_id: "prod_flwr",
      flwr_checkout_version: "2", flwr_base_price_usd_cents: "1200"
    },
    product_cart: [{ product_id: "prod_flwr", quantity: 1 }],
    ...overrides
  };
}

function dodoCheckoutFetcher({ checkout, product, localized } = {}) {
  return async (url, options) => {
    if (url.endsWith("/products/prod_flwr")) return Response.json(product ?? dodoProduct());
    if (url.endsWith("/products/prod_flwr/localized-prices")) return Response.json(localized ?? { items: [] });
    if (url.endsWith("/checkouts")) {
      if (checkout instanceof Error) throw checkout;
      return Response.json(checkout ?? {
        session_id: "cks_test_flwr",
        checkout_url: "https://test.checkout.dodopayments.com/session/cks_test_flwr"
      });
    }
    throw new Error("Unexpected Dodo endpoint: " + url);
  };
}


const DODO_WEBHOOK_SECRET = "whsec_" + btoa("flwr-test-webhook-secret-32-bytes");

async function signWebhook(id, timestamp, body, secret = DODO_WEBHOOK_SECRET) {
  const keyBytes = Uint8Array.from(atob(secret.slice(6)), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return "v1," + btoa(String.fromCharCode(...signature));
}

test("regional lifetime pricing keeps India at ₹299 and international base at $12", () => {
  assert.deepEqual(regionalPrice({ cf: { country: "IN" } }), { currency: "inr", amount: 29900, scale: 100 });
  assert.deepEqual(regionalPrice({ cf: { country: "US" } }), { currency: "usd", amount: 1200, scale: 100 });
});

test("Razorpay checkout signature checks the server order ID and payment ID", async () => {
  const secret = "razorpay_test_key_secret";
  const signature = await signHmac(secret, "order_test_123|pay_test_456");
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_test_456", signature, secret), true);
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_wrong", signature, secret), false);
  assert.equal(await verifyRazorpaySignature("order_wrong", "pay_test_456", signature, secret), false);
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_test_456", "invalid", secret), false);
});

test("Razorpay webhook signature verifies the exact raw body", async () => {
  const secret = "razorpay_test_webhook_secret";
  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_test_456" } } } });
  const signature = await signHmac(secret, body);
  assert.equal(await verifyRazorpayWebhookSignature(body, signature, secret), true);
  assert.equal(await verifyRazorpayWebhookSignature(body + " ", signature, secret), false);
  assert.equal(await verifyRazorpayWebhookSignature(body, signature, ""), false);
});

test("Razorpay checkout creates a server-priced ₹299 INR order and records its owner", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  let sent;
  const response = await handleBilling(
    checkoutRequest({ cookie, country: "IN", price: "inr:29900" }),
    { DB: db, ...RAZORPAY_ENV },
    async (url, options) => {
      assert.equal(url, "https://api.razorpay.com/v1/orders");
      assert.equal(options.headers.Authorization, "Basic " + btoa("rzp_test_key:test_secret"));
      sent = JSON.parse(options.body);
      return Response.json({ id: "order_test_flwr", amount: 29900, currency: "INR", status: "created" });
    }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.provider, "razorpay");
  assert.equal(result.keyId, "rzp_test_key");
  assert.equal(result.orderId, "order_test_flwr");
  assert.equal(result.amount, 29900);
  assert.equal(result.currency, "INR");
  assert.equal(sent.amount, 29900);
  assert.equal(sent.currency, "INR");
  assert.equal(sent.notes.flwr_user_id, "buyer");
  const row = db.sqlite.prepare("SELECT user_id, amount, currency, status FROM razorpay_orders WHERE order_id = 'order_test_flwr'").get();
  assert.deepEqual({ ...row }, { user_id: "buyer", amount: 29900, currency: "INR", status: "created" });

  const stale = await handleBilling(
    checkoutRequest({ cookie, country: "IN", price: "usd:1200" }),
    { DB: db, ...RAZORPAY_ENV },
    async () => { throw new Error("a stale quote must not reach Razorpay"); }
  );
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error, "price_changed");
});

test("Razorpay checkout is unavailable without complete credentials and refuses an existing premium", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");

  const disabled = await handleBilling(
    checkoutRequest({ cookie, country: "IN", price: "inr:29900" }),
    { DB: db, RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "test_secret" },
    async () => { throw new Error("disabled checkout must not call the provider"); }
  );
  assert.equal(disabled.status, 503);

  db.sqlite.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES ('e1', 'buyer', 'premium', 'dodo', 'pay_old', 'active', CURRENT_TIMESTAMP, NULL)").run();
  const already = await handleBilling(
    checkoutRequest({ cookie, country: "IN", price: "inr:29900" }),
    { DB: db, ...RAZORPAY_ENV },
    async () => { throw new Error("an active premium account must not reach Razorpay"); }
  );
  assert.equal(already.status, 409);
  assert.equal((await already.json()).error, "already_premium");
});

test("Razorpay verify activates premium only for a captured payment that matches the stored order", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  const insertOrder = (orderId, userId = "buyer", amount = 29900) =>
    db.sqlite.prepare("INSERT INTO razorpay_orders (order_id, user_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, 'INR', 'created', 1, 1)")
      .run(orderId, userId, amount);
  insertOrder("order_1");
  insertOrder("order_2");
  insertOrder("order_3");
  insertOrder("order_4");
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES ('other', 'google:other', 'other@example.com')").run();
  insertOrder("order_other", "other");

  const verify = async (orderId, paymentId, payment, { signature, account = "buyer" } = {}) => handleBilling(
    new Request(ORIGIN + "/api/billing/verify", {
      method: "POST",
      headers: {
        Cookie: cookie, Origin: ORIGIN, "X-Flwr-Account": account,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        razorpay_order_id: orderId, razorpay_payment_id: paymentId,
        razorpay_signature: signature ?? await signHmac(RAZORPAY_ENV.RAZORPAY_KEY_SECRET, orderId + "|" + paymentId)
      })
    }),
    { DB: db, ...RAZORPAY_ENV },
    async () => Response.json(payment)
  );

  const captured = { id: "pay_1", order_id: "order_1", amount: 29900, currency: "INR", status: "captured" };
  const first = await verify("order_1", "pay_1", captured);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, premium: true });
  const entitlement = db.sqlite.prepare("SELECT source, payment_reference, status FROM entitlements WHERE user_id = 'buyer'").get();
  assert.deepEqual({ ...entitlement }, { source: "razorpay", payment_reference: "pay_1", status: "active" });
  const order = db.sqlite.prepare("SELECT status, payment_id FROM razorpay_orders WHERE order_id = 'order_1'").get();
  assert.deepEqual({ ...order }, { status: "paid", payment_id: "pay_1" });

  const duplicate = await verify("order_1", "pay_1", captured);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), { ok: true, premium: true, duplicate: true });

  const mismatch = await verify("order_2", "pay_2", { id: "pay_2", order_id: "order_2", amount: 100, currency: "INR", status: "captured" });
  assert.equal(mismatch.status, 409);
  assert.equal((await mismatch.json()).error, "payment_mismatch");

  const uncaptured = await verify("order_3", "pay_3", { id: "pay_3", order_id: "order_3", amount: 29900, currency: "INR", status: "authorized" });
  assert.equal(uncaptured.status, 409);
  assert.equal((await uncaptured.json()).error, "payment_not_captured");

  const forged = await verify("order_4", "pay_4", captured, { signature: "0".repeat(64) });
  assert.equal(forged.status, 403);
  assert.equal((await forged.json()).error, "invalid_payment_signature");

  const foreign = await verify("order_other", "pay_other", { ...captured, id: "pay_other", order_id: "order_other" });
  assert.equal(foreign.status, 404);
  assert.equal((await foreign.json()).error, "order_not_found");
});

test("Razorpay webhook grants on payment.captured, deduplicates and revokes on refund.processed", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  assert.ok(cookie);
  db.sqlite.prepare("INSERT INTO razorpay_orders (order_id, user_id, amount, currency, status, created_at, updated_at) VALUES ('order_wh', 'buyer', 29900, 'INR', 'created', 1, 1)").run();

  const webhook = async (eventId, event, fetcher = async () => { throw new Error("no provider call expected"); }) => {
    const rawBody = JSON.stringify(event);
    return handleBilling(new Request(ORIGIN + "/api/billing/webhooks/razorpay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": await signHmac(RAZORPAY_ENV.RAZORPAY_WEBHOOK_SECRET, rawBody),
        "x-razorpay-event-id": eventId
      },
      body: rawBody
    }), { DB: db, ...RAZORPAY_ENV }, fetcher);
  };

  const captured = await webhook("evt_captured_1", {
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_wh_1", order_id: "order_wh", amount: 29900, currency: "INR", status: "captured" } } }
  });
  assert.equal(captured.status, 200);
  assert.deepEqual(await captured.json(), { ok: true, action: "grant" });
  assert.equal(db.sqlite.prepare("SELECT status FROM entitlements WHERE user_id = 'buyer'").get().status, "active");
  assert.equal(db.sqlite.prepare("SELECT payment_id FROM razorpay_orders WHERE order_id = 'order_wh'").get().payment_id, "pay_wh_1");

  const duplicate = await webhook("evt_captured_1", {
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_wh_1", order_id: "order_wh", amount: 29900, currency: "INR", status: "captured" } } }
  });
  assert.deepEqual(await duplicate.json(), { ok: true, duplicate: true });

  const wrongAmount = await webhook("evt_captured_wrong", {
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_wh_x", order_id: "order_wh", amount: 1, currency: "INR", status: "captured" } } }
  });
  assert.deepEqual(await wrongAmount.json(), { ok: true, action: "ignored" });

  const refund = await webhook("evt_refund_1", {
    event: "refund.processed",
    payload: { refund: { entity: { payment_id: "pay_wh_1", amount: 29900 } } }
  }, async () => Response.json({ id: "pay_wh_1", amount: 29900, amount_refunded: 29900, currency: "INR" }));
  assert.equal(refund.status, 200);
  assert.deepEqual(await refund.json(), { ok: true, action: "revoke" });
  assert.equal(db.sqlite.prepare("SELECT status FROM entitlements WHERE user_id = 'buyer'").get().status, "revoked");
  assert.equal(db.sqlite.prepare("SELECT status FROM razorpay_orders WHERE order_id = 'order_wh'").get().status, "refunded");
});

test("Razorpay webhook rejects an invalid signature (403) and a missing secret (503)", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const body = JSON.stringify({ event: "payment.captured", payload: {} });
  const request = () => new Request(ORIGIN + "/api/billing/webhooks/razorpay", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-razorpay-signature": "0".repeat(64) },
    body
  });
  assert.equal((await handleBilling(request(), { DB: db })).status, 503);
  assert.equal((await handleBilling(request(), { DB: db, ...RAZORPAY_ENV })).status, 403);
});

test("GET /api/billing/entitlement fails closed when unauthenticated", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const response = await handleBilling(new Request(ORIGIN + "/api/billing/entitlement", { method: "GET" }), { DB: db });
  assert.equal(response.status, 401);
});

test("verifyDodoProduct requires the configured one-time $12 USD product", () => {
  assert.equal(verifyDodoProduct(dodoProduct(), "prod_flwr"), true);
  for (const product of [
    dodoProduct({ product_id: "prod_other" }),
    dodoProduct({ is_recurring: true }),
    dodoProduct({ price: { ...dodoProduct().price, currency: "EUR" } }),
    dodoProduct({ price: { ...dodoProduct().price, price: 1201 } }),
    dodoProduct({ price: { ...dodoProduct().price, type: "recurring_price" } }),
    dodoProduct({ price: { ...dodoProduct().price, discount: 100 } }),
    dodoProduct({ price: { ...dodoProduct().price, discount_bps: 100 } }),
    dodoProduct({ price: { ...dodoProduct().price, pay_what_you_want: true } }),
    dodoProduct({ price: { ...dodoProduct().price, purchasing_power_parity: true } }),
    dodoProduct({ price: null })
  ]) assert.equal(verifyDodoProduct(product, "prod_flwr"), false);
});

test("verifyDodoPayment accepts supported adaptive currencies only for this account and exact product", () => {
  const productId = "prod_flwr";
  assert.equal(verifyDodoPayment(dodoPayment(), "buyer", productId, "pay_dodo_1"), true);
  assert.equal(verifyDodoPayment(dodoPayment({
    currency: "EUR", total_amount: 1100, tax: 100
  }), "buyer", productId, "pay_dodo_1"), true);
  assert.equal(verifyDodoPayment(dodoPayment({
    currency: "JPY", total_amount: 1200, tax: 0
  }), "buyer", productId, "pay_dodo_1"), true);

  const rejected = [
    dodoPayment({ payment_id: "pay_other" }),
    dodoPayment({ status: "failed" }),
    dodoPayment({ status: "processing" }),
    dodoPayment({ refund_status: "full" }),
    dodoPayment({ currency: "EURO" }),
    dodoPayment({ total_amount: 0 }),
    dodoPayment({ total_amount: 1300.5 }),
    dodoPayment({ tax: -1 }),
    dodoPayment({ tax: 2000 }),
    dodoPayment({ discounts: [{ code: "FREE" }] }),
    dodoPayment({ discount_ids: ["discount_1"] }),
    dodoPayment({ discount_id: "discount_1" }),
    dodoPayment({ metadata: { flwr_user_id: "someone_else", flwr_product_id: productId, flwr_checkout_version: "2", flwr_base_price_usd_cents: "1200" } }),
    dodoPayment({ metadata: { flwr_user_id: "buyer", flwr_product_id: "prod_other", flwr_checkout_version: "2", flwr_base_price_usd_cents: "1200" } }),
    dodoPayment({ metadata: {} }),
    dodoPayment({ metadata: { flwr_user_id: "buyer", flwr_product_id: productId, flwr_checkout_version: "1", flwr_base_price_usd_cents: "1200" } }),
    dodoPayment({ product_cart: [{ product_id: productId, quantity: 2 }] }),
    dodoPayment({ product_cart: [{ product_id: "prod_other", quantity: 1 }] }),
    dodoPayment({ product_cart: [{ product_id: productId, quantity: 1 }, { product_id: productId, quantity: 1 }] }),
    dodoPayment({ product_cart: [{ product_id: productId, quantity: 1, addons: [{ addon_id: "a", quantity: 1 }] }] }),
    null
  ];
  for (const payment of rejected) {
    assert.equal(verifyDodoPayment(payment, "buyer", productId, "pay_dodo_1"), false);
  }
});

test("Dodo checkout binds the authenticated account and rejects an untrusted checkout URL", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  let sent, target;
  const response = await handleBilling(
    checkoutRequest({ cookie, country: "US", price: "usd:1200", body: { userId: "attacker", external_customer_id: "attacker" } }),
    { DB: db, ...DODO_ENV },
    async (url, options) => {
      assert.equal(options.headers.Authorization, "Bearer dodo_test_mock");
      if (url.endsWith("/products/prod_flwr")) return Response.json(dodoProduct());
      if (url.endsWith("/products/prod_flwr/localized-prices")) return Response.json({ items: [] });
      if (url.endsWith("/checkouts")) {
        target = url;
        sent = JSON.parse(options.body);
        return Response.json({
          session_id: "cks_test_flwr",
          checkout_url: "https://test.checkout.dodopayments.com/session/cks_test_flwr"
        });
      }
      throw new Error("Unexpected Dodo endpoint: " + url);
    }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    provider: "dodo", url: "https://test.checkout.dodopayments.com/session/cks_test_flwr"
  });
  assert.equal(target, "https://test.dodopayments.com/checkouts");
  assert.deepEqual(sent.product_cart, [{ product_id: "prod_flwr", quantity: 1 }]);
  assert.equal("billing_currency" in sent, false);
  assert.equal(sent.metadata.flwr_user_id, "buyer");
  assert.equal(sent.metadata.flwr_product_id, "prod_flwr");
  assert.equal(sent.metadata.flwr_checkout_version, "2");
  assert.equal(sent.metadata.flwr_base_price_usd_cents, "1200");
  assert.equal(sent.customer.email, "buyer@example.com");
  assert.equal(sent.return_url, ORIGIN + "/?billing=success");

  const untrusted = await handleBilling(
    checkoutRequest({ cookie, country: "US", price: "usd:1200" }),
    { DB: db, ...DODO_ENV },
    async url => {
      if (url.endsWith("/products/prod_flwr")) return Response.json(dodoProduct());
      if (url.endsWith("/products/prod_flwr/localized-prices")) return Response.json({ items: [] });
      if (url.endsWith("/checkouts")) return Response.json({
        session_id: "cks_test_bad",
        checkout_url: "https://test.checkout.dodopayments.com.example.com/session/cks_test_bad"
      });
      throw new Error("Unexpected Dodo endpoint: " + url);
    }
  );
  assert.equal(untrusted.status, 502);
  assert.equal((await untrusted.json()).error, "checkout_unavailable");

  const unconfigured = await handleBilling(
    checkoutRequest({ cookie, country: "US", price: "usd:1200" }),
    { DB: db },
    async () => { throw new Error("unconfigured checkout must not call the provider"); }
  );
  assert.equal(unconfigured.status, 503);
});

test("Dodo confirm verifies the payment server-side and activates premium exactly once", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  const confirm = (paymentId, payment, { account = "buyer" } = {}) => handleBilling(
    new Request(ORIGIN + "/api/billing/dodo/confirm", {
      method: "POST",
      headers: {
        Cookie: cookie, Origin: ORIGIN, "X-Flwr-Account": account,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ payment_id: paymentId })
    }),
    { DB: db, ...DODO_ENV },
    async url => {
      assert.equal(url, "https://test.dodopayments.com/payments/" + encodeURIComponent(paymentId));
      return Response.json(payment);
    }
  );

  const first = await confirm("pay_dodo_1", dodoPayment());
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, premium: true });
  const entitlement = db.sqlite.prepare("SELECT source, payment_reference, status FROM entitlements WHERE user_id = 'buyer'").get();
  assert.deepEqual({ ...entitlement }, { source: "dodo", payment_reference: "pay_dodo_1", status: "active" });
  assert.ok(db.sqlite.prepare("SELECT event_id FROM webhook_events WHERE event_id = 'dodo:confirm:pay_dodo_1'").get());

  const duplicate = await confirm("pay_dodo_1", dodoPayment());
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), { ok: true, premium: true, duplicate: true });

  const foreign = await confirm("pay_dodo_2", dodoPayment({
    payment_id: "pay_dodo_2", metadata: { flwr_user_id: "other", flwr_product_id: "prod_flwr" }
  }));
  assert.equal(foreign.status, 409);
  assert.equal((await foreign.json()).error, "payment_not_verified");

  const unpaid = await confirm("pay_dodo_3", dodoPayment({ payment_id: "pay_dodo_3", status: "failed" }));
  assert.equal(unpaid.status, 409);

  const stale = await confirm("pay_dodo_4", dodoPayment({ payment_id: "pay_dodo_4" }), { account: "other" });
  assert.equal(stale.status, 403);
  assert.equal((await stale.json()).error, "session_changed");
});

test("Dodo confirm never replaces an already active entitlement from another provider", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  db.sqlite.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES ('e1', 'buyer', 'premium', 'polar', 'old_polar_order', 'active', CURRENT_TIMESTAMP, NULL)").run();
  const response = await handleBilling(
    new Request(ORIGIN + "/api/billing/dodo/confirm", {
      method: "POST",
      headers: { Cookie: cookie, Origin: ORIGIN, "X-Flwr-Account": "buyer", "Content-Type": "application/json" },
      body: JSON.stringify({ payment_id: "pay_dodo_1" })
    }),
    { DB: db, ...DODO_ENV },
    async () => Response.json(dodoPayment())
  );
  assert.equal(response.status, 200);
  const entitlement = db.sqlite.prepare("SELECT source, payment_reference, status FROM entitlements WHERE user_id = 'buyer'").get();
  assert.deepEqual({ ...entitlement }, { source: "polar", payment_reference: "old_polar_order", status: "active" });
});

test("Dodo entitlement re-check revokes premium after a full refund and survives a new session", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  db.sqlite.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES ('e1', 'buyer', 'premium', 'dodo', 'pay_dodo_1', 'active', CURRENT_TIMESTAMP, NULL)").run();
  const entitlement = (sessionCookie, payment) => handleBilling(
    new Request(ORIGIN + "/api/billing/entitlement", {
      method: "GET", headers: { Cookie: sessionCookie, "X-Flwr-Account": "buyer" }
    }),
    { DB: db, ...DODO_ENV },
    async () => Response.json(payment)
  );

  const active = await entitlement(cookie, dodoPayment({ refund_status: "partial" }));
  assert.equal(active.status, 200);
  assert.equal((await active.json()).premium, true);

  // A new sign-in session for the same account still sees the stored entitlement.
  const secondSession = await addSession(db, "buyer");
  const persisted = await entitlement(secondSession, dodoPayment());
  assert.equal((await persisted.json()).premium, true);

  const refunded = await entitlement(cookie, dodoPayment({ refund_status: "full" }));
  assert.equal(refunded.status, 200);
  const result = await refunded.json();
  assert.equal(result.premium, false);
  assert.equal(result.status, "revoked");
});

test("Dodo webhook signature verifies the Standard Webhooks signature over the original body", async () => {
  const now = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ type: "payment.succeeded", data: { payment_id: "pay_dodo_1" } });
  const headers = new Headers({
    "webhook-id": "dodo_evt_1",
    "webhook-timestamp": String(now),
    "webhook-signature": await signWebhook("dodo_evt_1", String(now), body)
  });
  assert.equal(await verifyDodoWebhookSignature(body, headers, DODO_WEBHOOK_SECRET, now), true);
  assert.equal(await verifyDodoWebhookSignature(body + " ", headers, DODO_WEBHOOK_SECRET, now), false);
  assert.equal(await verifyDodoWebhookSignature(body, headers, DODO_WEBHOOK_SECRET, now - 600), false);
  assert.equal(await verifyDodoWebhookSignature(body, headers, "whsec_" + btoa("another-secret"), now), false);
  assert.equal(await verifyDodoWebhookSignature(body, headers, "not-a-webhook-secret", now), false);
  assert.equal(await verifyDodoWebhookSignature(body, new Headers({
    "webhook-id": "dodo_evt_1", "webhook-timestamp": String(now), "webhook-signature": "v1,AAAA"
  }), DODO_WEBHOOK_SECRET, now), false);
});

test("Dodo webhook re-reads the payment, grants once and revokes a full refund", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES ('buyer', 'google:buyer', 'buyer@example.com')").run();
  const env = { DB: db, ...DODO_ENV, DODO_PAYMENTS_WEBHOOK_KEY: DODO_WEBHOOK_SECRET };
  const post = async (eventId, event, payment) => {
    const body = JSON.stringify(event);
    const timestamp = String(Math.floor(Date.now() / 1000));
    return handleBilling(new Request(ORIGIN + "/api/billing/webhooks/dodo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "webhook-id": eventId,
        "webhook-timestamp": timestamp,
        "webhook-signature": await signWebhook(eventId, timestamp, body)
      },
      body
    }), env, async url => {
      assert.equal(url, "https://test.dodopayments.com/payments/" + encodeURIComponent(payment.payment_id));
      return Response.json(payment);
    });
  };

  const granted = await post("dodo_evt_paid", { type: "payment.succeeded", data: { payment_id: "pay_dodo_1" } }, dodoPayment());
  assert.equal(granted.status, 200);
  assert.deepEqual(await granted.json(), { ok: true, action: "grant" });
  assert.equal(db.sqlite.prepare("SELECT status, source FROM entitlements WHERE user_id = 'buyer'").get().status, "active");

  const duplicate = await post("dodo_evt_paid", { type: "payment.succeeded", data: { payment_id: "pay_dodo_1" } }, dodoPayment());
  assert.deepEqual(await duplicate.json(), { ok: true, duplicate: true });

  const otherProduct = await post("dodo_evt_other", { type: "payment.succeeded", data: { payment_id: "pay_dodo_2" } },
    dodoPayment({ payment_id: "pay_dodo_2", product_cart: [{ product_id: "prod_other", quantity: 1 }] }));
  assert.deepEqual(await otherProduct.json(), { ok: true, action: "ignored" });

  const unknownUser = await post("dodo_evt_ghost", { type: "payment.succeeded", data: { payment_id: "pay_dodo_3" } },
    dodoPayment({ payment_id: "pay_dodo_3", metadata: { flwr_user_id: "ghost", flwr_product_id: "prod_flwr" } }));
  assert.deepEqual(await unknownUser.json(), { ok: true, action: "ignored" });

  const ignored = await post("dodo_evt_ignored", { type: "payment.failed", data: { payment_id: "pay_dodo_4" } }, dodoPayment());
  assert.deepEqual(await ignored.json(), { ok: true, ignored: true });

  const refunded = await post("dodo_evt_refund", { type: "refund.succeeded", data: { payment_id: "pay_dodo_1" } },
    dodoPayment({ refund_status: "full" }));
  assert.deepEqual(await refunded.json(), { ok: true, action: "revoke" });
  assert.equal(db.sqlite.prepare("SELECT status FROM entitlements WHERE user_id = 'buyer'").get().status, "revoked");
});

test("Dodo webhook fails closed on a bad signature or missing signing secret", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const body = JSON.stringify({ type: "payment.succeeded", data: { payment_id: "pay_dodo_1" } });
  const request = () => new Request(ORIGIN + "/api/billing/webhooks/dodo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "webhook-id": "dodo_evt_bad",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA"
    },
    body
  });
  assert.equal((await handleBilling(request(), { DB: db, ...DODO_ENV })).status, 503);
  assert.equal((await handleBilling(request(), { DB: db, ...DODO_ENV, DODO_PAYMENTS_WEBHOOK_KEY: DODO_WEBHOOK_SECRET })).status, 403);
});

test("Dodo test and live are explicit and an ambiguous environment fails closed", async t => {
  const db = createDB();
  t.after(() => db.sqlite.close());
  const cookie = await seedSession(db, "buyer", "buyer@example.com");
  let target;
  const checkout = env => handleBilling(
    checkoutRequest({ cookie, country: "US", price: "usd:1200" }),
    { DB: db, DODO_PRODUCT_ID: "prod_flwr", ...env },
    async url => {
      if (url.endsWith("/products/prod_flwr")) return Response.json(dodoProduct());
      if (url.endsWith("/products/prod_flwr/localized-prices")) return Response.json({ items: [] });
      if (url.endsWith("/checkouts")) {
        target = url;
        const host = url.startsWith("https://test.") ? "test.checkout.dodopayments.com" : "checkout.dodopayments.com";
        return Response.json({ session_id: "cks_test_flwr", checkout_url: "https://" + host + "/session/cks_test_flwr" });
      }
      throw new Error("Unexpected Dodo endpoint: " + url);
    }
  );

  const explicitTest = await checkout({ DODO_PAYMENTS_API_KEY: "unprefixed-key", DODO_PAYMENTS_ENVIRONMENT: "test_mode" });
  assert.equal(explicitTest.status, 200);
  assert.equal(target, "https://test.dodopayments.com/checkouts");

  const explicitLive = await checkout({ DODO_PAYMENTS_API_KEY: "unprefixed-key", DODO_PAYMENTS_ENVIRONMENT: "live_mode" });
  assert.equal(explicitLive.status, 200);
  assert.equal(target, "https://live.dodopayments.com/checkouts");

  target = null;
  const ambiguous = await checkout({ DODO_PAYMENTS_API_KEY: "unprefixed-key" });
  assert.equal(ambiguous.status, 503);
  assert.equal(target, null);

  const badDeclaration = await checkout({ DODO_PAYMENTS_API_KEY: "unprefixed-key", DODO_PAYMENTS_ENVIRONMENT: "production" });
  assert.equal(badDeclaration.status, 503);
});
