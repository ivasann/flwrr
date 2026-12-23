import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleBilling, verifyPolarSignature, verifyRazorpaySignature, verifyRazorpayWebhookSignature } from "../src/billing.js";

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
              } else if (sql.includes("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND payment_reference = ?")) {
                for (const row of entitlements.values()) {
                  if (row.payment_reference === args[0]) row.status = "revoked";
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
