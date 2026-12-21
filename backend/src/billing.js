import { verifySession } from "./auth.js";
import { json } from "./json.js";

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

// Polar webhook secrets created on/after 2026-09-08 use Standard Webhooks:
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

export async function handleBilling(request, env, polarFetch = fetch) {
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

  // Server-side checkout session creation: ALWAYS binds authenticated user.id,
  // ignoring any client-supplied userId / customer_id / external_customer_id.
  if (url.pathname === "/api/billing/checkout") {
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    }
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    if (!env.POLAR_ACCESS_TOKEN || !env.POLAR_PRODUCT_ID) {
      return json({ error: "billing_unavailable" }, 503);
    }
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      const apiBase = env.POLAR_API_BASE || "https://api.polar.sh";
      const payload = {
        products: [env.POLAR_PRODUCT_ID],
        external_customer_id: user.id,
        customer_email: user.email,
        metadata: { flwr_user_id: user.id },
        success_url: `${url.origin}/?billing=success&checkout_id={CHECKOUT_ID}`
      };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await polarFetch(`${apiBase}/v1/checkouts/`, {
        method: "POST",
        redirect: "manual",
        headers: {
          Authorization: `Bearer ${env.POLAR_ACCESS_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      }).finally(() => clearTimeout(timer));
      if (!res.ok) return json({ error: "checkout_unavailable" }, 502);
      const checkout = await res.json();
      if (typeof checkout?.url !== "string") return json({ error: "checkout_unavailable" }, 502);
      const parsed = new URL(checkout.url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !["polar.sh", "buy.polar.sh", "checkout.polar.sh"].includes(parsed.host)) return json({ error: "checkout_unavailable" }, 502);
      return json({ url: parsed.href });
    } catch {
      return json({ error: "checkout_unavailable" }, 503);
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
                   expires_at = NULL`
              ).bind(crypto.randomUUID(), mapped.userId, mapped.paymentRef)
            );
          }
        }
      } else if (mapped.action === "revoke") {
        if (mapped.paymentRef) {
          statements.push(
            env.DB.prepare(
              "UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND payment_reference = ?"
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
