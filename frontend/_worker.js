const {json}=(()=>{
function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

return {json};})();
const {handleAuth,verifySession}=(()=>{
// Server-side Google OAuth. Never persist Google access tokens or accept client-supplied identity.
const SESSION = "__Host-flwr_session", ATTEMPT = "__Host-flwr_oauth";
const ATTEMPT_TTL = 600;
const SESSION_TTL = 7 * 86400; // 7-day sliding idle window
const SESSION_RENEW_THRESHOLD = Math.floor(SESSION_TTL / 2); // Renew when < 3.5 days remain
const SESSION_ABSOLUTE_MAX = 30 * 86400; // 30-day hard cap from creation
const now = () => Math.floor(Date.now()/1000);
const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
const hash = async value => hex(await digest(value));
const challenge = async value => btoa(String.fromCharCode(...await digest(value))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const valid = value => typeof value==="string" && /^[a-f0-9]{64}$/.test(value);
function cookie(request,name) {
 const values=(request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(name+"="));
 const value=values.length===1?values[0].slice(name.length+1):"";
 return valid(value)?value:null;
}
const setCookie=(name,value,age)=>name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age;
function response(body,status,headers={},cookies=[]) {
 const h=new Headers({"Cache-Control":"no-store","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",...headers});
 for(const value of cookies)h.append("Set-Cookie",value);
 return new Response(body===null?null:JSON.stringify(body),{status,headers:h});
}
const redirect=(location,cookies=[])=>response(null,303,{Location:location},cookies);
function config(request,env) {
 if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.GOOGLE_REDIRECT_URI)return null;
 try {
  const callback=new URL(env.GOOGLE_REDIRECT_URI),origin=new URL(request.url).origin;
  const local=callback.protocol==="http:"&&["localhost","127.0.0.1"].includes(callback.hostname);
  if((!local&&callback.protocol!=="https:")||callback.origin!==origin||callback.pathname!=="/auth/google/callback"||callback.search||callback.hash||callback.username||callback.password)return null;
  return {origin,callback:callback.href};
 }catch{return null}
}
const q=(env,sql,...params)=>env.DB.prepare(sql).bind(...params);
// Fixed diagnostic labels only: never log URLs, cookies, OAuth payloads, errors or identities.
function diagnostic(event,status) {
 console.info(JSON.stringify(status===undefined?{component:"flwr-auth",event}:{component:"flwr-auth",event,status}));
}
const fail=(event,status)=>{diagnostic(event,status);return redirect("/?auth=error",[setCookie(ATTEMPT,"",0)])};
async function handleAuth(request,env,googleFetch=(url,options)=>globalThis.fetch(url,options.body ? {...options,body:options.body.toString()} : options)) {
 const url=new URL(request.url);
 const methods={"/auth/google":"GET","/auth/google/callback":"GET","/auth/me":"GET","/auth/logout":"POST"};
 if(!Object.hasOwn(methods,url.pathname))return response({error:"not_found"},404);
 if(request.method!==methods[url.pathname])return response({error:"method_not_allowed"},405,{Allow:methods[url.pathname]});
 const cfg=config(request,env);
 if(!cfg||!env.DB){diagnostic("configuration_unavailable",503);return response({error:"auth_unavailable"},503)}
 const timedFetch=async(url,options)=>{
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  try{return await googleFetch(url,{...options,signal:controller.signal})}
  finally{clearTimeout(timer)}
 };
 let stage="request";
 try {
  if(url.pathname==="/auth/google"){
   stage="initiate";
   const state=random(),verifier=random(),expiry=now()+ATTEMPT_TTL,previous=cookie(request,ATTEMPT);
   await q(env,"DELETE FROM oauth_attempts WHERE expires_at <= ?",now()).run();
   if(previous)await q(env,"DELETE FROM oauth_attempts WHERE state_hash = ?",await hash(previous)).run();
   await q(env,"INSERT INTO oauth_attempts (state_hash,verifier,expires_at) VALUES (?,?,?)",await hash(state),verifier,expiry).run();
   const target=new URL("https://accounts.google.com/o/oauth2/v2/auth");
   target.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:cfg.callback,response_type:"code",scope:"openid email profile",state,code_challenge:await challenge(verifier),code_challenge_method:"S256",access_type:"online",prompt:"select_account"}).toString();
   diagnostic("attempt_created");
   return redirect(target.href,[setCookie(ATTEMPT,state,ATTEMPT_TTL)]);
  }
  if(url.pathname==="/auth/google/callback"){
   stage="callback_state";
   diagnostic("callback_received");
   const state=url.searchParams.get("state");
   if(!valid(state))return fail("state_invalid");
   const browserState=cookie(request,ATTEMPT);
   if(!browserState)return fail("state_cookie_missing_or_invalid");
   if(state!==browserState)return fail("state_mismatch");
   diagnostic("state_verified");
   stage="consume_attempt";
   // Consume exactly once, even when two callbacks race.
   const attempt=await q(env,"DELETE FROM oauth_attempts WHERE state_hash = ? AND expires_at > ? RETURNING verifier",await hash(state),now()).first();
   if(!attempt)return fail("attempt_missing_or_expired");
   diagnostic("attempt_consumed");
   if(url.searchParams.has("error"))return fail("google_authorization_denied");
   const code=url.searchParams.get("code");
   if(!code||code.length>4096)return fail("authorization_code_missing_or_invalid");
   stage="token_exchange";
   const tr=await timedFetch("https://oauth2.googleapis.com/token",{method:"POST",redirect:"manual",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:cfg.callback,grant_type:"authorization_code",code_verifier:attempt.verifier})});
   if(!tr.ok)return fail("token_exchange_failed",tr.status);
   const token=await tr.json();
   if(typeof token.access_token!=="string"||!token.access_token||String(token.token_type).toLowerCase()!=="bearer")return fail("token_response_invalid");
   diagnostic("token_exchange_succeeded");
   stage="userinfo";
   // Identity comes directly from Google's authenticated UserInfo endpoint, not an unverified JWT.
   const ur=await timedFetch("https://openidconnect.googleapis.com/v1/userinfo",{redirect:"manual",headers:{Authorization:"Bearer "+token.access_token}});
   if(!ur.ok)return fail("userinfo_failed",ur.status);
   const identity=await ur.json();
   if(typeof identity.sub!=="string"||!identity.sub||identity.sub.length>255||identity.email_verified!==true||typeof identity.email!=="string"||!identity.email.includes("@")||identity.email.length>320)return fail("identity_invalid_or_unverified");
   diagnostic("identity_verified");
   stage="user_upsert";
   const name=typeof identity.name==="string"?identity.name.slice(0,120):null;
   // Never link users by email; a conflicting unique email fails closed.
   const user=await q(env,"INSERT INTO users (id,auth_subject,email,display_name) VALUES (?,?,?,?) ON CONFLICT(auth_subject) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,updated_at=CURRENT_TIMESTAMP RETURNING id",crypto.randomUUID(),"google:"+identity.sub,identity.email,name).first();
   if(!user?.id)return fail("user_upsert_no_result");
   diagnostic("user_upserted");
   stage="session_create";
   const tsNow=now(),session=random(),expiry=tsNow+SESSION_TTL,previous=cookie(request,SESSION);
   await q(env,"DELETE FROM sessions WHERE expires_at <= ?",tsNow).run();
   if(previous)await q(env,"DELETE FROM sessions WHERE token_hash = ?",await hash(previous)).run();
   try {
    await q(env,"INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)",await hash(session),user.id,expiry,tsNow).run();
   } catch (err) {
    if(!/no such column|no column named/i.test(String(err?.message||"")))throw err;
    await q(env,"INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",await hash(session),user.id,expiry).run();
   }
   diagnostic("session_created");
   return redirect("/?auth=ok",[setCookie(ATTEMPT,"",0),setCookie(SESSION,session,SESSION_TTL)]);
  }
  if(url.pathname==="/auth/logout"){
   stage="logout";
   if(request.headers.get("Origin")!==cfg.origin)return response({error:"forbidden"},403);
   const session=cookie(request,SESSION);
   const account=request.headers.get("X-Flwr-Account");
   if(session&&account!==null){
    const result=await q(env,"DELETE FROM sessions WHERE token_hash = ? AND user_id = ?",await hash(session),account).run();
    if(result.meta.changes!==1)return response({error:"session_changed"},403);
   }else if(session)await q(env,"DELETE FROM sessions WHERE token_hash = ?",await hash(session)).run();
   return response({ok:true},200,{},[setCookie(SESSION,"",0)]);
  }
  stage="session_lookup";
  // A stale lookup from another tab can finish after OAuth replaces the
  // cookie. Only explicit logout or a new sign-in should change that cookie.
  const {user,renewedCookie}=await verifySession(request,env);
  if(!user)return response({error:"unauthenticated"},401);
  return response({user},200,{},renewedCookie?[renewedCookie]:[]);
 }catch{
  const event=stage+"_exception";
  if(url.pathname==="/auth/google/callback")return fail(event);
  diagnostic(event,503);return response({error:"auth_unavailable"},503)
 }
}

async function verifySession(request,env) {
  const session=cookie(request,SESSION);
  if(!session){diagnostic("session_cookie_missing_or_invalid",401);return {user:null,renewedCookie:null}}
  const tsNow=now();
  const tokenHash=await hash(session);
  let row=null;
  let supportsCreatedAt=true;
  try {
    row=await q(
      env,
      "SELECT users.id,users.email,users.display_name,sessions.expires_at,sessions.created_at FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?",
      tokenHash,tsNow
    ).first();
  } catch (err) {
    if(!/no such column|no column named/i.test(String(err?.message||"")))throw err;
    supportsCreatedAt=false;
    row=await q(
      env,
      "SELECT users.id,users.email,users.display_name,sessions.expires_at FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?",
      tokenHash,tsNow
    ).first();
  }
  if(!row){diagnostic("session_not_found_or_expired",401);return {user:null,renewedCookie:null}}

  // Enforce absolute session lifetime (30 days from creation).
  const createdAt=supportsCreatedAt&&Number.isFinite(row.created_at)?row.created_at:null;
  if(createdAt!==null && tsNow-createdAt>=SESSION_ABSOLUTE_MAX){
    await q(env,"DELETE FROM sessions WHERE token_hash = ?",tokenHash).run();
    diagnostic("session_absolute_expired",401);
    return {user:null,renewedCookie:null};
  }

  let renewedCookie=null;
  const remaining=Number(row.expires_at)-tsNow;
  if(supportsCreatedAt && remaining<SESSION_RENEW_THRESHOLD){
    const absCap=createdAt!==null?createdAt+SESSION_ABSOLUTE_MAX:tsNow+SESSION_TTL;
    const nextExpiry=Math.min(tsNow+SESSION_TTL,absCap);
    if(nextExpiry>Number(row.expires_at)){
      await q(env,"UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at = ?",nextExpiry,tokenHash,row.expires_at).run();
      renewedCookie=setCookie(SESSION,session,Math.max(1,nextExpiry-tsNow));
      diagnostic("session_renewed",200);
    }
  }
  diagnostic("session_verified",200);
  const user={id:row.id,email:row.email,display_name:row.display_name};
  return {user,renewedCookie};
}

return {handleAuth,verifySession};})();
const {journalVault}=(()=>{


async function journalVault(request,env){
 try{
  const {user}=await verifySession(request,env);
  if(!user)return json({error:'unauthenticated'},401);
  if(request.headers.get('X-Flwr-Account')!==user.id)return json({error:'session_changed'},403);
  if(await env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_id=?').bind(user.id).first())return json({error:'deleting'},423);
  if(request.method==='GET'){
   const row=await env.DB.prepare('SELECT revision,envelope FROM journal_vaults WHERE user_id=?').bind(user.id).first();
   return json(row||{revision:0,envelope:null});
  }
  if(request.method!=='PUT')return json({error:'method'},405);
  if(request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'origin'},403);
  const revision=Number(request.headers.get('If-Match'));
  if(!request.headers.has('If-Match')||!Number.isSafeInteger(revision)||revision<0)return json({error:'precondition'},428);
  if(Number(request.headers.get('Content-Length'))>1500000)return json({error:'size'},413);
  const raw=await request.text();
  if(raw.length>1500000)return json({error:'size'},413);
  let data;
  try{data=JSON.parse(raw)}catch{return json({error:'invalid'},400)}
  const b64=s=>typeof s==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)&&s.length%4===0;
  if(data?.vault!==1||!b64(data.iv)||data.iv.length!==16||!b64(data.salt)||data.salt.length!==24||!b64(data.cipher)||data.cipher.length<24)return json({error:'invalid'},400);
  const envelope=JSON.stringify({vault:1,salt:data.salt,iv:data.iv,cipher:data.cipher});
  const r=revision===0?
   await env.DB.prepare('INSERT OR IGNORE INTO journal_vaults(user_id,revision,envelope) VALUES(?,1,?)').bind(user.id,envelope).run():
   await env.DB.prepare('UPDATE journal_vaults SET revision=revision+1,envelope=? WHERE user_id=? AND revision=?').bind(envelope,user.id,revision).run();
  return r.meta.changes===1?json({revision:revision+1}):json({error:'conflict'},409);
 }catch{return json({error:'unavailable'},503)}
}

return {journalVault};})();
const {handleBilling}=(()=>{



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

async function verifyPolarSignature(rawBody, headers, secret, nowSec = Math.floor(Date.now() / 1000), options = {}) {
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

async function handleBilling(request, env, polarFetch = fetch) {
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

return {handleBilling};})();
export default {
 async fetch(request,env){
  const {origin,pathname:path}=new URL(request.url);
  if(!/^\/(api|auth)\//.test(path)&&path!=='/health')return env.ASSETS.fetch(request);
  const prod=origin==='https://flwr.space';
  env={...env,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID?.trim(),GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET?.trim()};
  const google=!!(prod&&env.DB&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
  const billing=!!(google&&env.BILLING_ENABLED==='true'&&env.POLAR_ORGANIZATION_ID&&env.POLAR_PRODUCT_ID&&env.POLAR_BENEFIT_ID&&env.POLAR_ACCESS_TOKEN&&env.POLAR_WEBHOOK_SECRET);
  if(path==='/api/features')return json({google,billing});
  if(path==='/health'||path==='/api/health'){
   if(!prod)return json({service:'flwr-pages',status:'isolated',release:25});
   try{
    const r=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events')").first();
    if(r.n===7)return json({service:'flwr-pages',database:'connected',release:25});
   }catch{}
   return json({error:'database_unavailable'},503);
  }
  if(!google)return json({error:'unavailable'},503);
  if(path.startsWith('/auth/'))return handleAuth(request,{DB:env.DB,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:origin+'/auth/google/callback'});
  if(path==='/api/journal-vault')return journalVault(request,env);
  if(billing&&path.startsWith('/api/billing/'))return handleBilling(request,env);
  return json({error:'not_found'},404);
 }
};
