import { json } from "./json.js";
import { checkRateLimit } from "./ratelimit.js";

const SESSION = "__Host-flwr_session";
const OTP_TTL_SEC = 600;
const SESSION_TTL_SEC = 7 * 86400;
const MAX_OTP_ATTEMPTS = 5;
const utf8 = new TextEncoder();

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const randomHex = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256Hex = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
const setSessionCookie = (value, age) => `${SESSION}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function generateSixDigitOtp() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1000000).padStart(6, "0");
}

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// Pluggable email OTP handler: never logs OTP codes or raw email addresses.
export async function handleOtp(request, env, sendEmail = env.EMAIL_SENDER) {
  const url = new URL(request.url);
  if (!["/auth/otp/request", "/auth/otp/verify"].includes(url.pathname)) {
    return json({ error: "not_found" }, 404);
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
  if (!env.DB) return json({ error: "auth_unavailable" }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const email = normalizeEmail(body?.email);
  if (!email) return json({ error: "invalid_email" }, 400);

  const nowSec = Math.floor(Date.now() / 1000);
  const emailHash = await sha256Hex(email);
  const pepper = env.OTP_PEPPER || "";

  if (url.pathname === "/auth/otp/request") {
    const rl = await checkRateLimit(env.DB, `otp_req:${emailHash}`, 5, 900, nowSec);
    if (!rl.allowed) {
      return json({ error: "rate_limited" }, 429, { "Retry-After": String(rl.retryAfter) });
    }
    if (typeof sendEmail !== "function") {
      return json({ error: "email_provider_unconfigured" }, 503);
    }
    const code = generateSixDigitOtp();
    const codeHash = await sha256Hex(`${emailHash}:${code}:${pepper}`);
    await env.DB.prepare("DELETE FROM email_otps WHERE expires_at <= ?").bind(nowSec).run();
    await env.DB.prepare(
      "INSERT INTO email_otps (id, email_hash, code_hash, attempts, expires_at, consumed_at) VALUES (?, ?, ?, 0, ?, NULL)"
    ).bind(crypto.randomUUID(), emailHash, codeHash, nowSec + OTP_TTL_SEC).run();
    await sendEmail({ to: email, code, expiresInSeconds: OTP_TTL_SEC });
    // Always return the same generic shape to avoid leaking account existence.
    return json({ ok: true, expiresInSeconds: OTP_TTL_SEC });
  }

  // /auth/otp/verify
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!/^\d{6}$/.test(code)) return json({ error: "invalid_code" }, 400);

  const rl = await checkRateLimit(env.DB, `otp_ver:${emailHash}`, 10, 900, nowSec);
  if (!rl.allowed) {
    return json({ error: "rate_limited" }, 429, { "Retry-After": String(rl.retryAfter) });
  }

  const record = await env.DB.prepare(
    `SELECT id, code_hash, attempts, expires_at, consumed_at
     FROM email_otps WHERE email_hash = ? AND consumed_at IS NULL AND expires_at > ?
     ORDER BY expires_at DESC LIMIT 1`
  ).bind(emailHash, nowSec).first();

  if (!record || record.attempts >= MAX_OTP_ATTEMPTS) {
    return json({ error: "invalid_or_expired_code" }, 401);
  }

  const expectedHash = await sha256Hex(`${emailHash}:${code}:${pepper}`);
  if (!constantTimeEqual(expectedHash, record.code_hash)) {
    await env.DB.prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?").bind(record.id).run();
    return json({ error: "invalid_or_expired_code" }, 401);
  }

  // Consume atomically so concurrent requests cannot reuse the same OTP.
  const consumed = await env.DB.prepare(
    "UPDATE email_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND attempts < ? RETURNING id"
  ).bind(nowSec, record.id, MAX_OTP_ATTEMPTS).first();
  if (!consumed) return json({ error: "invalid_or_expired_code" }, 401);

  try {
    // Separate auth_subject prevents silent account linking across Google & Email OTP.
    const user = await env.DB.prepare(
      `INSERT INTO users (id, auth_subject, email, display_name)
       VALUES (?, ?, ?, NULL)
       ON CONFLICT(auth_subject) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
       RETURNING id, email, display_name`
    ).bind(crypto.randomUUID(), `email:${emailHash}`, email).first();
    if (!user?.id) return json({ error: "auth_unavailable" }, 503);

    const sessionToken = randomHex(32);
    const tokenHash = await sha256Hex(sessionToken);
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowSec).run();
    await env.DB.prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
    ).bind(tokenHash, user.id, nowSec + SESSION_TTL_SEC).run();

    return new Response(JSON.stringify({ ok: true, user }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Set-Cookie": setSessionCookie(sessionToken, SESSION_TTL_SEC)
      }
    });
  } catch {
    return json({ error: "email_already_registered_with_other_provider" }, 409);
  }
}
