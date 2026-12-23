import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleBilling, verifyPolarSignature, verifyRazorpaySignature, verifyRazorpayWebhookSignature, verifyDodoWebhookSignature, regionalPrice } from "../src/billing.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const SECRET_RAW = "flwr-test-secret-bytes-32-chars!";
const SECRET = "whsec_" + btoa(SECRET_RAW);
const PRODUCT_ID = "prod_flwr_premium";
const BENEFIT_ID = "ben_flwr_premium";
const ORG_ID = "org_flwr";

async function sign(id, ts, body, secret = SECRET) {
  const keyBytes = Uint8Array.from(atob(secret.slice(6)), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return "v1," + btoa(String.fromCharCode(...sig));
}

function createMockDB() {
  const events = new Map();
  const entitlements = new Map();
  const users = new Set(["user_abc"]);
  const sessions = new Map();
  return {
    events,
    entitlements,
    sessions,
    async batch(statements) {
      for (const stmt of statements) await stmt.run();
    },
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("FROM sessions JOIN users")) return sessions.get(args[0]) || null;
              if (sql.includes("FROM entitlements WHERE user_id = ?")) return entitlements.get(args[0]) || null;
              if (sql.includes("SELECT event_id FROM webhook_events")) return events.has(args[0]) ? { event_id: args[0] } : null;
              if (sql.includes("SELECT id FROM users WHERE id = ?")) return users.has(args[0]) ? { id: args[0] } : null;
              return null;
            },
            async run() {
              if (sql.includes("INSERT INTO webhook_events")) {
                const [eventId, eventType, hash, processedAt] = args;
                if (events.has(eventId)) throw new Error("UNIQUE constraint failed");
                events.set(eventId, { event_id: eventId, event_type: eventType, hash, processedAt });
              } else if (sql.includes("INSERT INTO entitlements")) {
                const [, userId, paymentRef] = args;
                entitlements.set(userId, {
                  user_id: userId,
                  status: "active",
                  source: "polar",
                  payment_reference: paymentRef,
                  granted_at: new Date().toISOString(),
                  expires_at: null
                });
              } else if (sql.includes("UPDATE entitlements SET status = 'revoked'")) {
                for (const row of entitlements.values()) {
                  if (row.payment_reference === args[0] && (!sql.includes("source = 'polar'") || row.source === "polar")) row.status = "revoked";
                }
              } else if (sql.includes("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND user_id = ?")) {
                const row = entitlements.get(args[0]);
                if (row) row.status = "revoked";
              }
              return { success: true };
            }
          };
        }
      };
    }
  };
}

test("regional lifetime pricing keeps India at ₹299 and international base at $12", () => {
  assert.deepEqual(regionalPrice({ cf: { country: "IN" } }), { currency: "inr", amount: 29900, scale: 100 });
  assert.deepEqual(regionalPrice({ cf: { country: "US" } }), { currency: "usd", amount: 1200, scale: 100 });
});

test("verifyPolarSignature accepts valid signature and rejects tampering or stale timestamps", async () => {
  const now = 1766230000;
  const body = JSON.stringify({ type: "order.paid", data: { id: "ord_1" } });
  const sig = await sign("evt_1", String(now), body);
  assert.equal((await verifyPolarSignature(body, new Headers({
    "webhook-id": "evt_1",
    "webhook-timestamp": String(now),
    "webhook-signature": sig
  }), SECRET, now)).ok, true);

  assert.equal((await verifyPolarSignature(body + " ", new Headers({
    "webhook-id": "evt_1",
    "webhook-timestamp": String(now),
    "webhook-signature": sig
  }), SECRET, now)).ok, false);

  assert.equal((await verifyPolarSignature(body, new Headers({
    "webhook-id": "evt_1",
    "webhook-timestamp": String(now - 600),
    "webhook-signature": await sign("evt_1", String(now - 600), body)
  }), SECRET, now)).ok, false);
});


async function signRazorpay(secret, payload) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

test("Razorpay checkout signature checks the server order ID and payment ID", async () => {
  const secret = "razorpay_test_key_secret";
  const signature = await signRazorpay(secret, "order_test_123|pay_test_456");
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_test_456", signature, secret), true);
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_wrong", signature, secret), false);
  assert.equal(await verifyRazorpaySignature("order_wrong", "pay_test_456", signature, secret), false);
  assert.equal(await verifyRazorpaySignature("order_test_123", "pay_test_456", "invalid", secret), false);
});

test("Razorpay webhook signature verifies the exact raw body", async () => {
  const secret = "razorpay_test_webhook_secret";
  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_test_456" } } } });
  const signature = await signRazorpay(secret, body);
  assert.equal(await verifyRazorpayWebhookSignature(body, signature, secret), true);
  assert.equal(await verifyRazorpayWebhookSignature(body + " ", signature, secret), false);
  assert.equal(await verifyRazorpayWebhookSignature(body, signature, ""), false);
});

test("Polar webhook grants FLWR product once via external_customer_id, rejects other products, ignores duplicates, and revokes on refund", async () => {
  const db = createMockDB();
  const env = {
    DB: db,
    POLAR_WEBHOOK_SECRET: SECRET,
    POLAR_PRODUCT_ID: PRODUCT_ID,
    POLAR_BENEFIT_ID: BENEFIT_ID,
    POLAR_ORGANIZATION_ID: ORG_ID
  };
  const ts = String(Math.floor(Date.now() / 1000));

  // Unrelated product must NOT grant premium.
  const otherBody = JSON.stringify({
    type: "order.paid",
    data: { id: "ord_other", organization_id: ORG_ID, product_id: "prod_unrelated", customer: { external_id: "user_abc" } }
  });
  const rOther = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": "evt_other_1",
      "webhook-timestamp": ts,
      "webhook-signature": await sign("evt_other_1", ts, otherBody)
    },
    body: otherBody
  }), env);
  assert.equal(rOther.status, 200);
  assert.equal((await rOther.json()).reason, "product_mismatch");
  assert.equal(db.entitlements.has("user_abc"), false);

  // Valid FLWR Premium order grants access.
  const paidBody = JSON.stringify({
    type: "order.paid",
    data: { id: "ord_123", organization_id: ORG_ID, product_id: PRODUCT_ID, customer: { external_id: "user_abc" } }
  });
  const paidHeaders = {
    "Content-Type": "application/json",
    "webhook-id": "evt_paid_1",
    "webhook-timestamp": ts,
    "webhook-signature": await sign("evt_paid_1", ts, paidBody)
  };
  const r1 = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: paidHeaders,
    body: paidBody
  }), env);
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { ok: true, action: "grant" });
  assert.equal(db.entitlements.get("user_abc").status, "active");

  // Duplicate webhook-id ignored idempotently.
  const rDup = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: paidHeaders,
    body: paidBody
  }), env);
  assert.equal(rDup.status, 200);
  assert.deepEqual(await rDup.json(), { ok: true, duplicate: true });

  // Refund revokes by payment_reference.
  const refundBody = JSON.stringify({
    type: "order.refunded",
    data: { id: "ord_123", organization_id: ORG_ID, product_id: PRODUCT_ID }
  });
  const rRef = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": "evt_refund_1",
      "webhook-timestamp": ts,
      "webhook-signature": await sign("evt_refund_1", ts, refundBody)
    },
    body: refundBody
  }), env);
  assert.equal(rRef.status, 200);
  assert.equal(db.entitlements.get("user_abc").status, "revoked");
});

test("Polar webhook rejects invalid signatures (403) and missing secret (503)", async () => {
  const db = createMockDB();
  const body = JSON.stringify({ type: "order.paid", data: { id: "ord_bad" } });
  const rUnconf = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body
  }), { DB: db });
  assert.equal(rUnconf.status, 503);

  const rBad = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/webhooks/polar", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": "evt_bad",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,invalid"
    },
    body
  }), { DB: db, POLAR_WEBHOOK_SECRET: SECRET });
  assert.equal(rBad.status, 403);
});

test("GET /api/billing/entitlement fails closed when unauthenticated", async () => {
  const db = createMockDB();
  const r = await handleBilling(new Request("https://flwr-api-dev.example/api/billing/entitlement", {
    method: "GET"
  }), { DB: db });
  assert.equal(r.status, 401);
});

test("Dodo Standard Webhooks signature is verified over the original body and timestamp", async () => {
  const now = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ type: "payment.succeeded", data: { payment_id: "pay_test_123" } });
  const sig = await sign("dodo_evt_1", String(now), body);
  const headers = new Headers({
    "webhook-id": "dodo_evt_1",
    "webhook-timestamp": String(now),
    "webhook-signature": sig
  });
  assert.equal(await verifyDodoWebhookSignature(body, headers, SECRET, now), true);
  assert.equal(await verifyDodoWebhookSignature(body + " ", headers, SECRET, now), false);
  assert.equal(await verifyDodoWebhookSignature(body, headers, SECRET, now - 600), false);
});

test("Dodo webhook fails closed when its dedicated signing secret is absent", async () => {
  const r = await handleBilling(new Request("https://flwr.space/api/billing/webhooks/dodo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "payment.succeeded", data: {} })
  }), { DB: createMockDB(), DODO_PAYMENTS_API_KEY: "dodo_test_fake", DODO_PRODUCT_ID: PRODUCT_ID });
  assert.equal(r.status, 503);
});

function createDodoMockDB({ entitlement = null } = {}) {
  const events = new Map();
  const rows = new Map([["order_abc", {
    order_id: "order_abc", user_id: "user_abc", product_id: PRODUCT_ID,
    checkout_session_id: "cks_test_abc", payment_id: null, amount: 1200,
    currency: "USD", status: "created"
  }]]);
  const entitlements = new Map(entitlement ? [["user_abc", { ...entitlement }]] : []);
  return {
    events, rows, entitlements,
    async batch(statements) { for (const stmt of statements) await stmt.run(); },
    prepare(sql) {
      return { bind(...args) {
        return {
          async first() {
            if (sql.includes("SELECT event_id FROM webhook_events")) return events.has(args[0]) ? { event_id: args[0] } : null;
            if (sql.includes("FROM dodo_payments WHERE order_id = ? AND user_id = ? AND product_id = ?")) {
              const row = rows.get(args[0]);
              return row && row.user_id === args[1] && row.product_id === args[2] ? { ...row } : null;
            }
            if (sql.includes("FROM dodo_payments WHERE payment_id = ? AND product_id = ?")) {
              const row = [...rows.values()].find(item => item.payment_id === args[0] && item.product_id === args[1]);
              return row ? { ...row } : null;
            }
            return null;
          },
          async run() {
            if (sql.includes("INSERT INTO webhook_events")) {
              if (events.has(args[0])) throw new Error("duplicate");
              events.set(args[0], { event_id: args[0] });
            } else if (sql.includes("UPDATE dodo_payments SET status = 'paid'")) {
              const row = rows.get(args[4]);
              if (row && row.user_id === args[5] && ["created", "paid"].includes(row.status)) {
                row.status = "paid"; row.payment_id = args[0]; row.amount = args[1]; row.currency = args[2];
              }
            } else if (sql.includes("UPDATE dodo_payments SET status = 'refunded'")) {
              const row = rows.get(args[1]);
              if (row && row.payment_id === args[2]) row.status = "refunded";
            } else if (sql.includes("UPDATE entitlements SET status = 'revoked'")) {
              const row = entitlements.get("user_abc");
              if (row && row.source === "dodo" && row.payment_reference === args[0]) row.status = "revoked";
            } else if (sql.includes("INSERT INTO entitlements")) {
              const [, userId, paymentRef] = args;
              const old = entitlements.get(userId);
              const active = old?.status === "active" && (!old.expires_at || Date.parse(old.expires_at) > Date.now());
              if (!active) entitlements.set(userId, {
                user_id: userId, source: "dodo", payment_reference: paymentRef,
                status: "active", expires_at: null
              });
            }
            return { success: true };
          }
        };
      }};
    }
  };
}

async function postDodoWebhook(db, eventId, event, secret = SECRET) {
  const body = JSON.stringify(event);
  const ts = String(Math.floor(Date.now() / 1000));
  return handleBilling(new Request("https://flwr.space/api/billing/webhooks/dodo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": eventId,
      "webhook-timestamp": ts,
      "webhook-signature": await sign(eventId, ts, body, secret)
    },
    body
  }), {
    DB: db, DODO_PAYMENTS_API_KEY: "dodo_test_example", DODO_PRODUCT_ID: PRODUCT_ID,
    DODO_PAYMENTS_WEBHOOK_KEY: secret, DODO_PAYMENTS_ENVIRONMENT: "test_mode"
  });
}

test("Dodo payment.succeeded grants only the matching order and deduplicates the signed webhook", async () => {
  const db = createDodoMockDB();
  const event = { type: "payment.succeeded", data: {
    payment_id: "pay_dodo_abc", checkout_session_id: "cks_test_abc",
    status: "succeeded", total_amount: 1200, currency: "USD",
    product_cart: [{ product_id: PRODUCT_ID, quantity: 1 }],
    metadata: { flwr_order_id: "order_abc", flwr_user_id: "user_abc" }
  }};
  const first = await postDodoWebhook(db, "dodo_evt_paid", event);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, action: "grant" });
  assert.equal(db.rows.get("order_abc").status, "paid");
  assert.equal(db.entitlements.get("user_abc").source, "dodo");
  const duplicate = await postDodoWebhook(db, "dodo_evt_paid", event);
  assert.deepEqual(await duplicate.json(), { ok: true, duplicate: true });
});

test("Dodo full refund revokes only its matching Dodo entitlement; partial refund is ignored", async () => {
  const db = createDodoMockDB();
  const paid = { type: "payment.succeeded", data: {
    payment_id: "pay_dodo_abc", status: "succeeded", total_amount: 1200, currency: "USD",
    product_cart: [{ product_id: PRODUCT_ID, quantity: 1 }],
    metadata: { flwr_order_id: "order_abc", flwr_user_id: "user_abc" }
  }};
  assert.equal((await postDodoWebhook(db, "dodo_evt_paid2", paid)).status, 200);
  const partial = await postDodoWebhook(db, "dodo_evt_refund_partial", { type: "refund.succeeded", data: {
    payment_id: "pay_dodo_abc", refund_id: "ref_partial", status: "succeeded", is_partial: true
  }});
  assert.deepEqual(await partial.json(), { ok: true, action: "partial_refund_ignored" });
  assert.equal(db.entitlements.get("user_abc").status, "active");
  const full = await postDodoWebhook(db, "dodo_evt_refund_full", { type: "refund.succeeded", data: {
    payment_id: "pay_dodo_abc", refund_id: "ref_full", status: "succeeded", is_partial: false
  }});
  assert.deepEqual(await full.json(), { ok: true, action: "revoke" });
  assert.equal(db.rows.get("order_abc").status, "refunded");
  assert.equal(db.entitlements.get("user_abc").status, "revoked");
});

test("Dodo grant never replaces an already active premium entitlement from another provider", async () => {
  const db = createDodoMockDB({ entitlement: {
    user_id: "user_abc", source: "polar", payment_reference: "old_polar_order",
    status: "active", expires_at: null
  }});
  const event = { type: "payment.succeeded", data: {
    payment_id: "pay_dodo_preserve", status: "succeeded", total_amount: 1200, currency: "USD",
    product_cart: [{ product_id: PRODUCT_ID, quantity: 1 }],
    metadata: { flwr_order_id: "order_abc", flwr_user_id: "user_abc" }
  }};
  assert.equal((await postDodoWebhook(db, "dodo_evt_preserve", event)).status, 200);
  assert.equal(db.entitlements.get("user_abc").source, "polar");
  assert.equal(db.entitlements.get("user_abc").payment_reference, "old_polar_order");
});

function createCheckoutMockDB() {
  const user = {
    id: "user_abc", email: "user@example.com", display_name: "FLWR Test",
    expires_at: Math.floor(Date.now() / 1000) + 7 * 86400,
    created_at: Math.floor(Date.now() / 1000)
  };
  const orders = [];
  return {
    orders,
    prepare(sql) {
      return { bind(...args) {
        return {
          async first() {
            if (sql.includes("FROM sessions JOIN users")) return { ...user };
            if (sql.includes("FROM entitlements WHERE user_id = ?")) return null;
            return null;
          },
          async run() {
            if (sql.includes("INSERT INTO dodo_payments")) orders.push({ provider: "dodo", args });
            if (sql.includes("INSERT INTO razorpay_orders")) orders.push({ provider: "razorpay", args });
            return { success: true, meta: { changes: 1 } };
          }
        };
      }};
    }
  };
}

async function checkoutRequest(country, price) {
  const token = "a".repeat(64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  const request = new Request("https://flwr.space/api/billing/checkout", {
    method: "POST",
    headers: {
      Origin: "https://flwr.space",
      Cookie: "__Host-flwr_session=" + token,
      "X-Flwr-Account": "user_abc",
      "X-Flwr-Price": price
    }
  });
  Object.defineProperty(request, "cf", { value: { country } });
  return request;
}

test("Razorpay test-mode checkout creates a ₹299 INR order and remains separately gated", async () => {
  const db = createCheckoutMockDB();
  let sent;
  const response = await handleBilling(
    await checkoutRequest("IN", "inr:29900"),
    { DB: db, RAZORPAY_PAYMENTS_ENABLED: "true", RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "test_secret", RAZORPAY_WEBHOOK_SECRET: "test_webhook" },
    async (url, options) => {
      assert.equal(url, "https://api.razorpay.com/v1/orders");
      sent = JSON.parse(options.body);
      return new Response(JSON.stringify({ id: "order_test_flwr", amount: 29900, currency: "INR", status: "created" }), { status: 200 });
    }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.provider, "razorpay");
  assert.equal(result.amount, 29900);
  assert.equal(result.currency, "INR");
  assert.equal(sent.amount, 29900);
  assert.equal(db.orders[0].provider, "razorpay");

  const disabled = await handleBilling(
    await checkoutRequest("IN", "inr:29900"),
    { DB: db, RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "test_secret", RAZORPAY_WEBHOOK_SECRET: "test_webhook" },
    async () => { throw new Error("disabled checkout must not call provider"); }
  );
  assert.equal(disabled.status, 503);
});

test("Dodo test-mode checkout creates a product-cart session without pinning Adaptive Currency", async () => {
  const db = createCheckoutMockDB();
  let target, payload;
  const response = await handleBilling(
    await checkoutRequest("US", "usd:1200"),
    {
      DB: db, DODO_PAYMENTS_API_KEY: "dodo_test_mock", DODO_PRODUCT_ID: PRODUCT_ID,
      DODO_PAYMENTS_WEBHOOK_KEY: SECRET, DODO_PAYMENTS_ENABLED: "true"
    },
    async (url, options) => {
      target = url;
      payload = JSON.parse(options.body);
      assert.equal(options.headers.Authorization, "Bearer dodo_test_mock");
      return new Response(JSON.stringify({
        session_id: "cks_test_flwr",
        checkout_url: "https://test.checkout.dodopayments.com/session/cks_test_flwr"
      }), { status: 200 });
    }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.provider, "dodo");
  assert.equal(target, "https://test.dodopayments.com/checkouts");
  assert.deepEqual(payload.product_cart, [{ product_id: PRODUCT_ID, quantity: 1 }]);
  assert.equal(payload.metadata.flwr_user_id, "user_abc");
  assert.equal(payload.billing_currency, undefined);
  assert.equal(db.orders[0].provider, "dodo");
});
