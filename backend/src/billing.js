import { verifySession } from "./auth.js";
import { json } from "./json.js";

// FLWR lifetime pricing: Razorpay is fixed at INR 299 for India.
// International product price is USD 12; Dodo Adaptive Currency converts at checkout.
export function regionalPrice(request) {
  return request.cf?.country === "IN"
    ? { currency: "inr", amount: 29900, scale: 100 }
    : { currency: "usd", amount: 1200, scale: 100 };
}

const MAX_WEBHOOK_BYTES = 256 * 1024;
const MAX_TIMESTAMP_SKEW_SEC = 300;
const utf8 = new TextEncoder();

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
}

function base64ToBytes(value) {
  const raw = atob(value);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Dodo and current Polar webhooks use Standard Webhooks:
// `whsec_<base64>` where the HMAC key is the base64-decoded bytes.
// Legacy secrets (pre-2026-09-08) used the raw UTF-8 bytes of the full string.
function decodeWebhookSecret(secret, legacyRaw = false) {
  if (typeof secret !== "string" || !secret.trim()) return null;
  const trimmed = secret.trim();
  if (!legacyRaw && trimmed.startsWith("whsec_")) {
    try {
      return base64ToBytes(trimmed.slice(6));
    } catch {
      return null;
    }
  }
  return utf8.encode(trimmed);
}

export async function verifyPolarSignature(rawBody, headers, secret, nowSec = Math.floor(Date.now() / 1000), options = {}) {
  const keyBytes = decodeWebhookSecret(secret, Boolean(options.legacyRaw));
  if (!keyBytes) return { ok: false, reason: "missing_secret" };
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const sigHeader = headers.get("webhook-signature");
  if (!id || !timestamp || !sigHeader || !/^\d+$/.test(timestamp)) {
    return { ok: false, reason: "missing_headers" };
  }
  const ts = Number(timestamp);
  if (!Number.isSafeInteger(ts) || Math.abs(nowSec - ts) > MAX_TIMESTAMP_SKEW_SEC) {
    return { ok: false, reason: "timestamp_out_of_range" };
  }
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedPayload = utf8.encode(`${id}.${timestamp}.${rawBody}`);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, signedPayload));
  const expected = btoa(String.fromCharCode(...mac));
  const candidates = sigHeader
    .split(/\s+/)
    .map(part => part.trim())
    .filter(part => part.startsWith("v1,"))
    .map(part => part.slice(3));
  const matched = candidates.some(candidate => constantTimeEqual(candidate, expected));
  return matched ? { ok: true, eventId: id } : { ok: false, reason: "signature_mismatch" };
}


async function razorpayHmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(value))));
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export async function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  if (![orderId, paymentId, signature, secret].every(value => typeof value === "string" && value.length > 0)) return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return constantTimeHexEqual(await razorpayHmac(secret, orderId + "|" + paymentId), signature.toLowerCase());
}

export async function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (typeof rawBody !== "string" || typeof signature !== "string" || typeof secret !== "string" || !secret) return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return constantTimeHexEqual(await razorpayHmac(secret, rawBody), signature.toLowerCase());
}


function dodoMode(env) {
  const key = typeof env.DODO_PAYMENTS_API_KEY === "string" ? env.DODO_PAYMENTS_API_KEY.trim() : "";
  if (key.startsWith("dodo_test_")) return "test_mode";
  if (key.startsWith("dodo_live_")) return "live_mode";
  return ["test_mode", "live_mode"].includes(env.DODO_PAYMENTS_ENVIRONMENT)
    ? env.DODO_PAYMENTS_ENVIRONMENT : null;
}

function dodoBaseUrl(env) {
  const mode = dodoMode(env);
  return mode === "test_mode" ? "https://test.dodopayments.com"
    : mode === "live_mode" ? "https://live.dodopayments.com" : null;
}

function dodoReady(env) {
  return Boolean(
    env.DODO_PAYMENTS_ENABLED === "true" &&
    env.DB &&
    env.DODO_PAYMENTS_API_KEY &&
    env.DODO_PRODUCT_ID &&
    env.DODO_PAYMENTS_WEBHOOK_KEY &&
    dodoBaseUrl(env)
  );
}

export async function verifyDodoWebhookSignature(rawBody, headers, secret, nowSec = Math.floor(Date.now() / 1000)) {
  return (await verifyPolarSignature(rawBody, headers, secret, nowSec)).ok;
}

function razorpayAuthorization(env) {
  return "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
}

async function fetchRazorpayPayment(fetcher, env, paymentId) {
  return fetcher("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
    method: "GET",
    redirect: "error",
    headers: { Authorization: razorpayAuthorization(env) },
    signal: AbortSignal.timeout(10000)
  });
}

function matchesConfiguredProduct(event, env) {
  const data = event?.data || {};
  const type = String(event?.type || "");
  if (env.POLAR_ORGANIZATION_ID && data.organization_id && data.organization_id !== env.POLAR_ORGANIZATION_ID) {
    return false;
  }
  if (type.startsWith("order.")) {
    if (!env.POLAR_PRODUCT_ID) return false;
    return data.product_id === env.POLAR_PRODUCT_ID;
  }
  if (type.startsWith("benefit_grant.")) {
    if (!env.POLAR_BENEFIT_ID) return false;
    return data.benefit_id === env.POLAR_BENEFIT_ID;
  }
  return false;
}

function mapPolarEvent(event, env) {
  const type = event?.type;
  const data = event?.data || {};
  const metadata = data.metadata || {};
  const externalId = typeof data.customer?.external_id === "string" && data.customer.external_id.trim()
    ? data.customer.external_id.trim()
    : null;
  const metaUserId = typeof metadata.flwr_user_id === "string" && metadata.flwr_user_id.trim()
    ? metadata.flwr_user_id.trim()
    : null;

  // Fail closed if both account identifiers are supplied and disagree.
  if (externalId && metaUserId && externalId !== metaUserId) {
    return { action: "ignore", userId: null, paymentRef: null, type, reason: "account_id_mismatch" };
  }

  const userId = externalId || metaUserId;
  const paymentRef = typeof data.id === "string" ? data.id : null;
  const activateTypes = new Set(["order.paid", "benefit_grant.created", "benefit_grant.updated"]);
  const revokeTypes = new Set(["order.refunded", "benefit_grant.revoked"]);

  if (!activateTypes.has(type) && !revokeTypes.has(type)) {
    return { action: "ignore", userId, paymentRef, type, reason: "unhandled_event" };
  }
  if (!matchesConfiguredProduct(event, env)) {
    return { action: "ignore", userId, paymentRef, type, reason: "product_mismatch" };
  }
  if (activateTypes.has(type)) return { action: "grant", userId, paymentRef, type };
  return { action: "revoke", userId, paymentRef, type };
}

export async function handleBilling(request, env, polarFetch = (url, options) => globalThis.fetch(url, options)) {
  const url = new URL(request.url);

  if (url.pathname === "/api/billing/entitlement") {
    if (request.method !== "GET") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    }
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      const row = await env.DB.prepare(
        "SELECT status, source, granted_at, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
      ).bind(user.id).first();
      const notExpired = !row?.expires_at || Date.parse(row.expires_at) > Date.now();
      const active = Boolean(row && row.status === "active" && notExpired);
      return json({
        premium: active,
        status: row ? row.status : "none",
        source: row ? row.source : null,
        grantedAt: row ? row.granted_at : null,
        expiresAt: row ? row.expires_at : null
      });
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }


  if (url.pathname === "/api/billing/verify") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    if (!env.DB || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: "billing_unavailable" }, 503);
    if (Number(request.headers.get("content-length")) > 4096) return json({ error: "payload_too_large" }, 413);
    let data;
    try {
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "unsupported_media_type" }, 415);
      data = await request.json();
    } catch { return json({ error: "invalid_request" }, 400); }
    const orderId = data?.razorpay_order_id;
    const paymentId = data?.razorpay_payment_id;
    const signature = data?.razorpay_signature;
    if (![orderId, paymentId, signature].every(value => typeof value === "string" && value.length > 0 && value.length <= 128)) {
      return json({ error: "invalid_payment_details" }, 400);
    }
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      const order = await env.DB.prepare(
        "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE order_id = ? AND user_id = ?"
      ).bind(orderId, user.id).first();
      if (!order) return json({ error: "order_not_found" }, 404);
      if (order.status === "refunded") return json({ error: "order_refunded" }, 409);
      if (!(await verifyRazorpaySignature(order.order_id, paymentId, signature, env.RAZORPAY_KEY_SECRET))) {
        return json({ error: "invalid_payment_signature" }, 403);
      }
      if (order.status === "paid") {
        return order.payment_id === paymentId
          ? json({ ok: true, premium: true, duplicate: true })
          : json({ error: "order_already_paid" }, 409);
      }
      const paymentResponse = await fetchRazorpayPayment(polarFetch, env, paymentId);
      if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
      const payment = await paymentResponse.json();
      if (payment.order_id !== order.order_id || payment.amount !== order.amount || payment.currency !== order.currency) {
        return json({ error: "payment_mismatch" }, 409);
      }
      if (payment.status !== "captured") return json({ error: "payment_not_captured" }, 409);
      const eventKey = "razorpay:verify:" + paymentId;
      const existing = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
      if (existing) return json({ error: "payment_already_processed" }, 409);
      const now = Math.floor(Date.now() / 1000);
      const digest = await sha256Hex(JSON.stringify(data));
      await env.DB.batch([
        env.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'razorpay', 'payment.verified', ?, ?)").bind(eventKey, digest, now),
        env.DB.prepare("UPDATE razorpay_orders SET status = 'paid', payment_id = ?, updated_at = ? WHERE order_id = ? AND user_id = ? AND status = 'created'").bind(paymentId, now, order.order_id, user.id),
        env.DB.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'razorpay', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'razorpay', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)").bind(crypto.randomUUID(), user.id, paymentId)
      ]);
      return json({ ok: true, premium: true });
    } catch {
      return json({ error: "payment_verification_unavailable" }, 503);
    }
  }

  if (url.pathname === "/api/billing/webhooks/razorpay") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (!env.DB || !env.RAZORPAY_WEBHOOK_SECRET || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      return json({ error: "billing_unavailable" }, 503);
    }
    if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    let rawBody;
    try { rawBody = await request.text(); } catch { return json({ error: "invalid_request" }, 400); }
    if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    if (!(await verifyRazorpayWebhookSignature(rawBody, request.headers.get("x-razorpay-signature"), env.RAZORPAY_WEBHOOK_SECRET))) {
      return json({ error: "invalid_signature" }, 403);
    }
    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
    const eventType = String(event?.event || "unknown");
    if (!["payment.captured", "refund.processed"].includes(eventType)) return json({ ok: true, ignored: true });
    const eventId = request.headers.get("x-razorpay-event-id") || await sha256Hex(rawBody);
    const eventKey = "razorpay:" + eventId;
    try {
      const duplicate = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
      if (duplicate) return json({ ok: true, duplicate: true });
      const paymentEntity = eventType === "payment.captured" ? event?.payload?.payment?.entity : null;
      const refundEntity = eventType === "refund.processed" ? event?.payload?.refund?.entity : null;
      let order = null, action = "ignored";
      if (paymentEntity?.order_id && paymentEntity?.id) {
        order = await env.DB.prepare(
          "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE order_id = ?"
        ).bind(paymentEntity.order_id).first();
        if (order && order.status !== "refunded" && (!order.payment_id || order.payment_id === paymentEntity.id) &&
            paymentEntity.status === "captured" && paymentEntity.amount === order.amount && paymentEntity.currency === order.currency) {
          action = "grant";
        }
      } else if (refundEntity?.payment_id) {
        order = await env.DB.prepare(
          "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE payment_id = ?"
        ).bind(refundEntity.payment_id).first();
        if (order) {
          const paymentResponse = await fetchRazorpayPayment(polarFetch, env, refundEntity.payment_id);
          if (!paymentResponse.ok) return json({ error: "refund_verification_unavailable" }, 502);
          const payment = await paymentResponse.json();
          if (payment.id === refundEntity.payment_id && payment.amount === order.amount && payment.amount_refunded >= order.amount) action = "revoke";
        }
      }
      const now = Math.floor(Date.now() / 1000);
      const digest = await sha256Hex(rawBody);
      const statements = [
        env.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'razorpay', ?, ?, ?)").bind(eventKey, eventType, digest, now)
      ];
      if (action === "grant" && order) {
        statements.push(env.DB.prepare("UPDATE razorpay_orders SET status = 'paid', payment_id = ?, updated_at = ? WHERE order_id = ? AND status != 'refunded'").bind(paymentEntity.id, now, order.order_id));
        statements.push(env.DB.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'razorpay', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'razorpay', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL").bind(crypto.randomUUID(), order.user_id, paymentEntity.id));
      } else if (action === "revoke" && order) {
        statements.push(env.DB.prepare("UPDATE razorpay_orders SET status = 'refunded', updated_at = ? WHERE order_id = ?").bind(now, order.order_id));
        statements.push(env.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'razorpay' AND payment_reference = ?").bind(refundEntity.payment_id));
      }
      await env.DB.batch(statements);
      return json({ ok: true, action });
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }

  // Server-side checkout session creation: ALWAYS binds authenticated user.id,
  // ignoring any client-supplied userId / customer_id / external_customer_id.
  if (url.pathname === "/api/billing/checkout") {
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    }
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    const razorpayReady = Boolean(env.RAZORPAY_PAYMENTS_ENABLED === "true" && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET && env.DB);
    const dodoIsReady = dodoReady(env);
    if ((request.cf?.country === "IN" && !razorpayReady) || (request.cf?.country !== "IN" && !dodoIsReady)) {
      return json({ error: "billing_unavailable" }, 503);
    }
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      const quote = regionalPrice(request);
      const { currency, amount } = quote;
      const shown = request.headers.get("X-Flwr-Price");
      if ((url.origin === "https://flwr.space" || shown !== null) && shown !== currency + ":" + amount) {
        return json({ error: "price_changed" }, 409);
      }
      if (request.cf?.country === "IN" && currency === "inr" && razorpayReady) {
        const already = await env.DB.prepare("SELECT status, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'").bind(user.id).first();
        if (already?.status === "active" && (!already.expires_at || Date.parse(already.expires_at) > Date.now())) {
          return json({ error: "already_premium" }, 409);
        }
        const receipt = "flwr_" + crypto.randomUUID().replace(/-/g, "").slice(0, 28);
        const orderResponse = await polarFetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          redirect: "error",
          headers: { Authorization: razorpayAuthorization(env), "Content-Type": "application/json" },
          body: JSON.stringify({ amount, currency: "INR", receipt, notes: { flwr_user_id: user.id, product: "premium_lifetime" } }),
          signal: AbortSignal.timeout(10000)
        });
        if (!orderResponse.ok) return json({ error: "checkout_unavailable" }, 502);
        const created = await orderResponse.json();
        if (typeof created?.id !== "string" || created.amount !== amount || created.currency !== "INR" || created.status !== "created") {
          return json({ error: "checkout_unavailable" }, 502);
        }
        const now = Math.floor(Date.now() / 1000);
        await env.DB.prepare(
          "INSERT INTO razorpay_orders (order_id, user_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, 'INR', 'created', ?, ?)"
        ).bind(created.id, user.id, amount, now, now).run();
        return json({ provider: "razorpay", keyId: env.RAZORPAY_KEY_ID, orderId: created.id, amount, currency: "INR", email: user.email, name: user.display_name || user.name || "" });
      }
      if (!dodoIsReady || currency !== "usd" || amount !== 1200) return json({ error: "billing_unavailable" }, 503);
      const already = await env.DB.prepare("SELECT status, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'").bind(user.id).first();
      if (already?.status === "active" && (!already.expires_at || Date.parse(already.expires_at) > Date.now())) {
        return json({ error: "already_premium" }, 409);
      }
      const orderId = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare(
        "INSERT INTO dodo_payments (order_id, user_id, product_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, 1200, 'USD', 'created', ?, ?)"
      ).bind(orderId, user.id, env.DODO_PRODUCT_ID, now, now).run();

      const payload = {
        product_cart: [{ product_id: env.DODO_PRODUCT_ID, quantity: 1 }],
        customer: { email: user.email, name: user.display_name || user.name || "" },
        return_url: `${url.origin}/?billing=success`,
        metadata: { flwr_order_id: orderId, flwr_user_id: user.id, flwr_product_id: env.DODO_PRODUCT_ID }
        // Intentionally omit billing_currency: Dodo Adaptive Currency selects local currency.
      };
      const base = dodoBaseUrl(env);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let response;
      try {
        response = await polarFetch(base + "/checkouts", {
          method: "POST",
          redirect: "error",
          headers: { Authorization: "Bearer " + env.DODO_PAYMENTS_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
      } finally { clearTimeout(timer); }
      if (!response.ok) {
        await env.DB.prepare("UPDATE dodo_payments SET status = 'failed', updated_at = ? WHERE order_id = ? AND status = 'created'").bind(Math.floor(Date.now() / 1000), orderId).run();
        return json({ error: "checkout_unavailable" }, 502);
      }
      const checkout = await response.json();
      if (typeof checkout?.session_id !== "string" || typeof checkout?.checkout_url !== "string") {
        return json({ error: "checkout_unavailable" }, 502);
      }
      const parsed = new URL(checkout.checkout_url);
      const allowedHosts = dodoMode(env) === "test_mode"
        ? ["test.checkout.dodopayments.com"]
        : ["checkout.dodopayments.com"];
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !allowedHosts.includes(parsed.hostname)) {
        return json({ error: "checkout_unavailable" }, 502);
      }
      await env.DB.prepare("UPDATE dodo_payments SET checkout_session_id = ?, updated_at = ? WHERE order_id = ? AND status = 'created'")
        .bind(checkout.session_id, Math.floor(Date.now() / 1000), orderId).run();
      return json({ provider: "dodo", url: parsed.href });
    } catch {
      return json({ error: "checkout_unavailable" }, 503);
    }
  }

  if (url.pathname === "/api/billing/webhooks/dodo") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (!env.DB || !env.DODO_PAYMENTS_API_KEY || !env.DODO_PRODUCT_ID || !env.DODO_PAYMENTS_WEBHOOK_KEY || !dodoBaseUrl(env)) {
      return json({ error: "billing_unavailable" }, 503);
    }
    if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    let rawBody;
    try { rawBody = await request.text(); } catch { return json({ error: "invalid_request" }, 400); }
    if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    const signature = await verifyPolarSignature(rawBody, request.headers, env.DODO_PAYMENTS_WEBHOOK_KEY);
    if (!signature.ok) return json({ error: "invalid_signature" }, 403);
    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }

    const eventType = String(event?.type || "unknown");
    const data = event?.data || {};
    if (!["payment.succeeded", "payment.failed", "payment.cancelled", "refund.succeeded"].includes(eventType)) {
      return json({ ok: true, ignored: true });
    }
    const eventKey = "dodo:" + signature.eventId;
    try {
      const seen = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
      if (seen) return json({ ok: true, duplicate: true });

      let order = null, action = "ignored", paymentId = null;
      if (eventType === "payment.succeeded") {
        paymentId = typeof data.payment_id === "string" ? data.payment_id : null;
        const metadata = data.metadata || {};
        const orderId = typeof metadata.flwr_order_id === "string" ? metadata.flwr_order_id : null;
        const userId = typeof metadata.flwr_user_id === "string" ? metadata.flwr_user_id : null;
        const cart = Array.isArray(data.product_cart) ? data.product_cart : [];
        const productMatches = cart.some(item => item?.product_id === env.DODO_PRODUCT_ID && item?.quantity === 1);
        const amount = data.total_amount;
        const currencyCode = typeof data.currency === "string" ? data.currency.toUpperCase() : "";
        if (!paymentId || !orderId || !userId || !productMatches ||
            data.status !== "succeeded" || !Number.isSafeInteger(amount) || amount <= 0 ||
            !/^[A-Z]{3}$/.test(currencyCode)) {
          return json({ error: "invalid_payment_event" }, 400);
        }
        order = await env.DB.prepare(
          "SELECT order_id, user_id, product_id, checkout_session_id, status, payment_id FROM dodo_payments WHERE order_id = ? AND user_id = ? AND product_id = ?"
        ).bind(orderId, userId, env.DODO_PRODUCT_ID).first();
        if (!order) return json({ error: "order_not_found" }, 404);
        if (order.status === "refunded") return json({ error: "order_refunded" }, 409);
        if (order.payment_id && order.payment_id !== paymentId) return json({ error: "order_already_paid" }, 409);
        if (data.checkout_session_id && order.checkout_session_id &&
            data.checkout_session_id !== order.checkout_session_id) return json({ error: "checkout_session_mismatch" }, 409);
        action = "grant";
      } else if (eventType === "refund.succeeded") {
        paymentId = typeof data.payment_id === "string" ? data.payment_id : null;
        if (!paymentId || data.status !== "succeeded") return json({ error: "invalid_refund_event" }, 400);
        if (data.is_partial !== false) return json({ ok: true, action: "partial_refund_ignored" });
        order = await env.DB.prepare(
          "SELECT order_id, user_id, product_id, status, payment_id FROM dodo_payments WHERE payment_id = ? AND product_id = ?"
        ).bind(paymentId, env.DODO_PRODUCT_ID).first();
        if (!order) return json({ error: "order_not_found" }, 404);
        action = "revoke";
      } else {
        const metadata = data.metadata || {};
        const orderId = typeof metadata.flwr_order_id === "string" ? metadata.flwr_order_id : null;
        const userId = typeof metadata.flwr_user_id === "string" ? metadata.flwr_user_id : null;
        if (orderId && userId) {
          order = await env.DB.prepare(
            "SELECT order_id, user_id, product_id, status, payment_id FROM dodo_payments WHERE order_id = ? AND user_id = ? AND product_id = ?"
          ).bind(orderId, userId, env.DODO_PRODUCT_ID).first();
          if (order && order.status === "created") action = eventType === "payment.failed" ? "failed" : "cancelled";
        }
      }

      const now = Math.floor(Date.now() / 1000);
      const digest = await sha256Hex(rawBody);
      const statements = [
        env.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'dodo', ?, ?, ?)")
          .bind(eventKey, eventType, digest, now)
      ];
      if (action === "grant" && order) {
        statements.push(env.DB.prepare(
          "UPDATE dodo_payments SET status = 'paid', payment_id = ?, amount = ?, currency = ?, updated_at = ? WHERE order_id = ? AND user_id = ? AND status IN ('created','paid')"
        ).bind(paymentId, data.total_amount, data.currency.toUpperCase(), now, order.order_id, order.user_id));
        statements.push(env.DB.prepare(
          `INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at)
           VALUES (?, ?, 'premium', 'dodo', ?, 'active', CURRENT_TIMESTAMP, NULL)
           ON CONFLICT(user_id, feature) DO UPDATE SET
             source = 'dodo', payment_reference = excluded.payment_reference,
             status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL
           WHERE entitlements.status != 'active'
              OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)`
        ).bind(crypto.randomUUID(), order.user_id, paymentId));
      } else if (action === "revoke" && order) {
        statements.push(env.DB.prepare("UPDATE dodo_payments SET status = 'refunded', updated_at = ? WHERE order_id = ? AND payment_id = ?")
          .bind(now, order.order_id, paymentId));
        statements.push(env.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'dodo' AND payment_reference = ?")
          .bind(paymentId));
      } else if ((action === "failed" || action === "cancelled") && order) {
        statements.push(env.DB.prepare("UPDATE dodo_payments SET status = ?, updated_at = ? WHERE order_id = ? AND status = 'created'")
          .bind(action, now, order.order_id));
      }
      try {
        await env.DB.batch(statements);
      } catch (error) {
        const duplicate = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (duplicate) return json({ ok: true, duplicate: true });
        throw error;
      }
      return json({ ok: true, action });
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }

  if (url.pathname === "/api/billing/webhooks/polar") {
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    }
    if (!env.POLAR_WEBHOOK_SECRET || !env.DB) {
      return json({ error: "billing_unavailable" }, 503);
    }
    if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) {
      return json({ error: "payload_too_large" }, 413);
    }
    let rawBody;
    try {
      rawBody = await request.text();
    } catch {
      return json({ error: "invalid_request" }, 400);
    }
    if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) {
      return json({ error: "payload_too_large" }, 413);
    }
    const sig = await verifyPolarSignature(
      rawBody,
      request.headers,
      env.POLAR_WEBHOOK_SECRET,
      undefined,
      { legacyRaw: env.POLAR_WEBHOOK_LEGACY_HMAC === "1" }
    );
    if (!sig.ok) return json({ error: "invalid_signature" }, 403);

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const mapped = mapPolarEvent(event, env);
    const nowSec = Math.floor(Date.now() / 1000);
    const payloadHash = await sha256Hex(rawBody);
    try {
      const existing = await env.DB.prepare(
        "SELECT event_id FROM webhook_events WHERE event_id = ?"
      ).bind(sig.eventId).first();
      if (existing) return json({ ok: true, duplicate: true });

      const statements = [
        env.DB.prepare(
          "INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'polar', ?, ?, ?)"
        ).bind(sig.eventId, String(mapped.type || "unknown"), payloadHash, nowSec)
      ];

      let appliedAction = mapped.action;
      if (mapped.action === "grant") {
        if (!mapped.userId) {
          appliedAction = "ignored_unmapped_user";
        } else {
          const user = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(mapped.userId).first();
          if (!user) {
            appliedAction = "ignored_unknown_user";
          } else {
            statements.push(
              env.DB.prepare(
                `INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at)
                 VALUES (?, ?, 'premium', 'polar', ?, 'active', CURRENT_TIMESTAMP, NULL)
                 ON CONFLICT(user_id, feature) DO UPDATE SET
                   source = 'polar',
                   payment_reference = COALESCE(excluded.payment_reference, entitlements.payment_reference),
                   status = 'active',
                   granted_at = CURRENT_TIMESTAMP,
                   expires_at = NULL
                 WHERE entitlements.status != 'active'
                    OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)`
              ).bind(crypto.randomUUID(), mapped.userId, mapped.paymentRef)
            );
          }
        }
      } else if (mapped.action === "revoke") {
        if (mapped.paymentRef) {
          statements.push(
            env.DB.prepare(
              "UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'polar' AND payment_reference = ?"
            ).bind(mapped.paymentRef)
          );
        } else if (mapped.userId) {
          statements.push(
            env.DB.prepare(
              "UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND user_id = ?"
            ).bind(mapped.userId)
          );
        }
      }

      // Atomic batch write: webhook_events and entitlements commit or roll back together.
      await env.DB.batch(statements);
      return json({ ok: true, action: appliedAction, ...(mapped.reason ? { reason: mapped.reason } : {}) });
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }

  return json({ error: "not_found" }, 404);
}
