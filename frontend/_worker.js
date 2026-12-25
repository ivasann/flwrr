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
const {handleBilling,regionalPrice}=(()=>{



// Lifetime pricing: ₹299 in India and $12 USD internationally.
function regionalPrice(request) {
  return request.cf?.country === "IN"
    ? { currency: "inr", amount: 29900, scale: 100 }
    : { currency: "usd", amount: 1200, scale: 100 };
}

const MAX_WEBHOOK_BYTES = 256 * 1024;
const utf8 = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function razorpayHmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(value))));
}

async function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  if (![orderId, paymentId, signature, secret].every(value => typeof value === "string" && value.length > 0)) return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return constantTimeHexEqual(await razorpayHmac(secret, orderId + "|" + paymentId), signature.toLowerCase());
}

async function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (typeof rawBody !== "string" || typeof signature !== "string" || typeof secret !== "string" || !secret) return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return constantTimeHexEqual(await razorpayHmac(secret, rawBody), signature.toLowerCase());
}

function razorpayReady(env) {
  return Boolean(env.DB && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET);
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

// Test and live are always explicit: a key prefix, or DODO_PAYMENTS_ENVIRONMENT.
// An ambiguous configuration resolves to null and every Dodo route fails closed.
function dodoMode(env) {
  const key = typeof env.DODO_PAYMENTS_API_KEY === "string" ? env.DODO_PAYMENTS_API_KEY.trim() : "";
  if (key.startsWith("dodo_test_")) return "test_mode";
  if (key.startsWith("dodo_live_")) return "live_mode";
  const declared = typeof env.DODO_PAYMENTS_ENVIRONMENT === "string" ? env.DODO_PAYMENTS_ENVIRONMENT.trim() : "";
  return declared === "test_mode" || declared === "live_mode" ? declared : null;
}

function dodoBaseUrl(env) {
  return dodoMode(env) === "test_mode"
    ? "https://test.dodopayments.com"
    : "https://live.dodopayments.com";
}

function dodoReady(env) {
  return Boolean(env.DB && dodoMode(env) && typeof env.DODO_PAYMENTS_API_KEY === "string" &&
    env.DODO_PAYMENTS_API_KEY.trim() && typeof env.DODO_PRODUCT_ID === "string" &&
    env.DODO_PRODUCT_ID.trim());
}

function safeProviderErrorField(value) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(normalized) ? normalized : undefined;
}

async function logProviderCheckoutFailure(provider, response, reason) {
  let body = null;
  try { body = await response.clone().json(); } catch {}
  const error = body?.error && typeof body.error === "object"
    ? body.error
    : Array.isArray(body?.errors) ? body.errors[0]
    : body;
  const headers = response.headers;
  console.error(JSON.stringify({
    component: "flwr-billing",
    event: "checkout_upstream_rejected",
    provider,
    status: response.status,
    reason,
    code: safeProviderErrorField(error?.code),
    field: safeProviderErrorField(error?.field),
    step: safeProviderErrorField(error?.step),
    request_id: safeProviderErrorField(
      headers.get("x-request-id") || headers.get("request-id") ||
      headers.get("x-razorpay-request-id") || headers.get("x-dodo-request-id") || ""
    )
  }));
}

async function logProviderCheckoutException(provider, error) {
  console.error(JSON.stringify({
    component: "flwr-billing",
    event: "checkout_upstream_exception",
    provider,
    error_type: error instanceof Error ? error.name : "unknown"
  }));
}

async function fetchDodoPayment(fetcher, env, paymentId) {
  return fetcher(dodoBaseUrl(env) + "/payments/" + encodeURIComponent(paymentId), {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + env.DODO_PAYMENTS_API_KEY },
    signal: AbortSignal.timeout(10000)
  });
}

async function fetchDodoProduct(fetcher, env) {
  return fetcher(dodoBaseUrl(env) + "/products/" + encodeURIComponent(env.DODO_PRODUCT_ID), {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + env.DODO_PAYMENTS_API_KEY },
    signal: AbortSignal.timeout(10000)
  });
}

async function fetchDodoLocalizedPrices(fetcher, env) {
  return fetcher(dodoBaseUrl(env) + "/products/" + encodeURIComponent(env.DODO_PRODUCT_ID) + "/localized-prices", {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + env.DODO_PAYMENTS_API_KEY },
    signal: AbortSignal.timeout(10000)
  });
}

// Keep the server-side catalogue price authoritative. Adaptive Currency changes
// the customer's charge currency, not the USD base price configured on the product.
function verifyDodoProduct(product, productId) {
  if (!product || product.product_id !== productId || product.is_recurring !== false) return false;
  const price = product.price && typeof product.price === "object"
    ? product.price
    : product.price_detail;
  if (!price || price.type !== "one_time_price" || price.currency !== "USD" || price.price !== 1200) return false;
  if ((price.discount_bps != null && price.discount_bps !== 0) ||
      (price.discount != null && price.discount !== 0) ||
      price.pay_what_you_want === true ||
      price.purchasing_power_parity === true) return false;
  return true;
}

const DODO_WEBHOOK_TOLERANCE = 300;

async function verifyDodoWebhookSignature(rawBody, headers, secret, now = Math.floor(Date.now() / 1000)) {
  if (typeof rawBody !== "string" || typeof secret !== "string" || !secret.startsWith("whsec_")) return false;
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatureHeader = headers.get("webhook-signature");
  if (!id || !timestamp || !signatureHeader || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now - Number(timestamp)) > DODO_WEBHOOK_TOLERANCE) return false;
  let keyBytes;
  try { keyBytes = Uint8Array.from(atob(secret.slice(6)), c => c.charCodeAt(0)); } catch { return false; }
  if (!keyBytes.length) return false;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(id + "." + timestamp + "." + rawBody))));
  return signatureHeader.split(" ").some(part => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    let bytes;
    try { bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0)); } catch { return false; }
    return constantTimeHexEqual(hex(bytes), expected);
  });
}

// Dodo may charge in a customer's local currency when Adaptive Currency is
// enabled. The server verifies the fixed $12 USD catalogue product at checkout;
// the payment record must then carry this server-created metadata and exact cart.
function verifyDodoPayment(payment, userId, productId, paymentId) {
  if (!payment || payment.payment_id !== paymentId || payment.status !== "succeeded") return false;
  if (payment.refund_status === "full") return false;
  if (typeof payment.currency !== "string" || !/^[A-Z]{3}$/.test(payment.currency)) return false;
  if (!Number.isSafeInteger(payment.total_amount) || payment.total_amount <= 0) return false;
  const tax = payment.tax == null ? 0 : payment.tax;
  if (!Number.isSafeInteger(tax) || tax < 0 || tax > payment.total_amount) return false;
  if ((Array.isArray(payment.discounts) && payment.discounts.length > 0) ||
      (Array.isArray(payment.discount_ids) && payment.discount_ids.length > 0) ||
      (typeof payment.discount_id === "string" && payment.discount_id)) return false;
  const metadata = payment.metadata || {};
  if (metadata.flwr_user_id !== userId ||
      metadata.flwr_product_id !== productId ||
      metadata.flwr_checkout_version !== "2" ||
      metadata.flwr_base_price_usd_cents !== "1200") return false;
  const cart = payment.product_cart;
  if (!Array.isArray(cart) || cart.length !== 1) return false;
  const item = cart[0];
  if (item?.product_id !== productId || item?.quantity !== 1) return false;
  if (Array.isArray(item.addons) && item.addons.length > 0) return false;
  return true;
}

async function handleBilling(request, env, fetcher = (url, options) => globalThis.fetch(url, options)) {
  const url = new URL(request.url);

  if (url.pathname === "/api/billing/entitlement") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      let row = await env.DB.prepare(
        "SELECT status, source, payment_reference, granted_at, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
      ).bind(user.id).first();
      if (row?.status === "active" && row.source === "dodo" && row.payment_reference && dodoReady(env)) {
        try {
          const response = await fetchDodoPayment(fetcher, env, row.payment_reference);
          if (response.ok) {
            const payment = await response.json();
            if (payment.payment_id === row.payment_reference &&
                payment.metadata?.flwr_user_id === user.id &&
                payment.metadata?.flwr_product_id === env.DODO_PRODUCT_ID &&
                payment.refund_status === "full") {
              await env.DB.prepare(
                "UPDATE entitlements SET status = 'revoked' WHERE user_id = ? AND feature = 'premium' AND source = 'dodo' AND payment_reference = ?"
              ).bind(user.id, row.payment_reference).run();
              row = { ...row, status: "revoked" };
            }
          }
        } catch {
          // Keep a previously verified entitlement during a temporary provider outage.
        }
      }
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

  if (url.pathname === "/api/billing/webhooks/dodo") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    const secret = typeof env.DODO_PAYMENTS_WEBHOOK_KEY === "string" ? env.DODO_PAYMENTS_WEBHOOK_KEY.trim() : "";
    if (!env.DB || !secret || !dodoReady(env)) return json({ error: "billing_unavailable" }, 503);
    if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    let rawBody;
    try { rawBody = await request.text(); } catch { return json({ error: "invalid_request" }, 400); }
    if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
    if (!(await verifyDodoWebhookSignature(rawBody, request.headers, secret))) {
      return json({ error: "invalid_signature" }, 403);
    }
    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
    const eventType = String(event?.type || "unknown");
    if (!["payment.succeeded", "refund.succeeded"].includes(eventType)) return json({ ok: true, ignored: true });
    const paymentId = event?.data?.payment_id;
    if (typeof paymentId !== "string" || !/^[A-Za-z0-9_-]{5,128}$/.test(paymentId)) return json({ ok: true, ignored: true });
    const eventKey = "dodo:" + (request.headers.get("webhook-id") || await sha256Hex(rawBody));
    try {
      const duplicate = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
      if (duplicate) return json({ ok: true, duplicate: true });
      // The webhook is only a trigger: the payment is re-read from Dodo before any entitlement changes.
      const paymentResponse = await fetchDodoPayment(fetcher, env, paymentId);
      if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
      const payment = await paymentResponse.json();
      if (payment?.payment_id !== paymentId) return json({ ok: true, action: "ignored" });
      const now = Math.floor(Date.now() / 1000);
      const digest = await sha256Hex(rawBody);
      const statements = [
        env.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'dodo', ?, ?, ?)").bind(eventKey, eventType, digest, now)
      ];
      let action = "ignored";
      const userId = payment.metadata?.flwr_user_id;
      if (payment.refund_status === "full") {
        statements.push(env.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'dodo' AND payment_reference = ?").bind(paymentId));
        action = "revoke";
      } else if (payment.status === "succeeded" && typeof userId === "string" && userId) {
        const owner = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
        if (owner && verifyDodoPayment(payment, userId, env.DODO_PRODUCT_ID, paymentId)) {
          statements.push(env.DB.prepare(
            "INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'dodo', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'dodo', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)"
          ).bind(crypto.randomUUID(), userId, paymentId));
          action = "grant";
        }
      }
      await env.DB.batch(statements);
      return json({ ok: true, action });
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }

  if (url.pathname === "/api/billing/dodo/confirm") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    if (!dodoReady(env)) return json({ error: "billing_unavailable" }, 503);
    if (Number(request.headers.get("content-length")) > 4096) return json({ error: "payload_too_large" }, 413);
    let body;
    try {
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
        return json({ error: "unsupported_media_type" }, 415);
      }
      body = await request.json();
    } catch {
      return json({ error: "invalid_request" }, 400);
    }
    const paymentId = body?.payment_id;
    if (typeof paymentId !== "string" || !/^[A-Za-z0-9_-]{5,128}$/.test(paymentId)) {
      return json({ error: "invalid_payment_id" }, 400);
    }
    try {
      const { user } = await verifySession(request, env);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      const paymentResponse = await fetchDodoPayment(fetcher, env, paymentId);
      if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
      const payment = await paymentResponse.json();
      if (!verifyDodoPayment(payment, user.id, env.DODO_PRODUCT_ID, paymentId)) {
        return json({ error: "payment_not_verified" }, 409);
      }
      const current = await env.DB.prepare(
        "SELECT status, source, payment_reference, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
      ).bind(user.id).first();
      const isCurrentActive = current?.status === "active" &&
        (!current.expires_at || Date.parse(current.expires_at) > Date.now());
      if (isCurrentActive && current.source === "dodo" && current.payment_reference === paymentId) {
        return json({ ok: true, premium: true, duplicate: true });
      }
      const eventKey = "dodo:confirm:" + paymentId;
      const existing = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
      if (existing) {
        return isCurrentActive
          ? json({ ok: true, premium: true, alreadyActive: true })
          : json({ error: "payment_already_processed" }, 409);
      }
      const now = Math.floor(Date.now() / 1000);
      const digest = await sha256Hex(JSON.stringify({
        payment_id: paymentId, user_id: user.id, product_id: env.DODO_PRODUCT_ID,
        total_amount: payment.total_amount, currency: payment.currency
      }));
      try {
        await env.DB.batch([
          env.DB.prepare(
            "INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'dodo', 'payment.verified', ?, ?)"
          ).bind(eventKey, digest, now),
          env.DB.prepare(
            "INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'dodo', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'dodo', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)"
          ).bind(crypto.randomUUID(), user.id, paymentId)
        ]);
      } catch (error) {
        const duplicate = await env.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (duplicate) {
          const latest = await env.DB.prepare(
            "SELECT status, source, payment_reference, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
          ).bind(user.id).first();
          const active = latest?.status === "active" && (!latest.expires_at || Date.parse(latest.expires_at) > Date.now());
          if (active) return json({ ok: true, premium: true, duplicate: true });
          return json({ error: "payment_already_processed" }, 409);
        }
        throw error;
      }
      return json({ ok: true, premium: true });
    } catch {
      return json({ error: "payment_verification_unavailable" }, 503);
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
      const paymentResponse = await fetchRazorpayPayment(fetcher, env, paymentId);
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
          const paymentResponse = await fetchRazorpayPayment(fetcher, env, refundEntity.payment_id);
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
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
    const isIndia = request.cf?.country === "IN";
    if ((isIndia && !razorpayReady(env)) || (!isIndia && !dodoReady(env))) {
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
      const already = await env.DB.prepare(
        "SELECT status, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
      ).bind(user.id).first();
      if (already?.status === "active" && (!already.expires_at || Date.parse(already.expires_at) > Date.now())) {
        return json({ error: "already_premium" }, 409);
      }

      if (isIndia && currency === "inr" && amount === 29900) {
        const receipt = "flwr_" + crypto.randomUUID().replace(/-/g, "").slice(0, 28);
        let orderResponse;
        try {
          orderResponse = await fetcher("https://api.razorpay.com/v1/orders", {
          method: "POST",
          redirect: "error",
          headers: { Authorization: razorpayAuthorization(env), "Content-Type": "application/json" },
          body: JSON.stringify({
            amount, currency: "INR", receipt,
            notes: { flwr_user_id: user.id, product: "premium_lifetime" }
          }),
            signal: AbortSignal.timeout(10000)
          });
        } catch (error) {
          await logProviderCheckoutException("razorpay", error);
          throw error;
        }
        if (!orderResponse.ok) {
          await logProviderCheckoutFailure("razorpay", orderResponse, "order_creation_rejected");
          return json({ error: "checkout_unavailable" }, 502);
        }
        const created = await orderResponse.json();
        if (typeof created?.id !== "string" || created.amount !== amount ||
            created.currency !== "INR" || created.status !== "created") {
          console.error(JSON.stringify({
            component: "flwr-billing",
            event: "checkout_upstream_invalid_response",
            provider: "razorpay",
            reason: "invalid_order_response",
            has_order_id: typeof created?.id === "string",
            amount_matches: created?.amount === amount,
            currency_matches: created?.currency === "INR",
            status_matches: created?.status === "created"
          }));
          return json({ error: "checkout_unavailable" }, 502);
        }
        const now = Math.floor(Date.now() / 1000);
        await env.DB.prepare(
          "INSERT INTO razorpay_orders (order_id, user_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, 'INR', 'created', ?, ?)"
        ).bind(created.id, user.id, amount, now, now).run();
        return json({
          provider: "razorpay", keyId: env.RAZORPAY_KEY_ID, orderId: created.id,
          amount, currency: "INR", email: user.email, name: user.display_name || ""
        });
      }

      if (!dodoReady(env) || currency !== "usd" || amount !== 1200) {
        return json({ error: "billing_unavailable" }, 503);
      }
      const [productResponse, localizedResponse] = await Promise.all([
        fetchDodoProduct(fetcher, env),
        fetchDodoLocalizedPrices(fetcher, env)
      ]);
      if (!productResponse.ok || !localizedResponse.ok) {
        return json({ error: "billing_unavailable" }, 503);
      }
      const [product, localizedPrices] = await Promise.all([
        productResponse.json(),
        localizedResponse.json()
      ]);
      if (!verifyDodoProduct(product, env.DODO_PRODUCT_ID) ||
          !Array.isArray(localizedPrices?.items) || localizedPrices.items.length !== 0) {
        return json({ error: "billing_unavailable" }, 503);
      }

      const sessionPayload = {
        product_cart: [{ product_id: env.DODO_PRODUCT_ID, quantity: 1 }],
        // Deliberately omit billing_currency: Dodo derives the customer's
        // local currency from billing country when Adaptive Currency is enabled.
        customer: { email: user.email, name: user.display_name || "" },
        return_url: url.origin + "/?billing=success",
        cancel_url: url.origin + "/?billing=cancelled",
        metadata: {
          flwr_user_id: user.id,
          flwr_product_id: env.DODO_PRODUCT_ID,
          flwr_checkout_version: "2",
          flwr_base_price_usd_cents: "1200"
        }
      };
      let response;
      try {
        response = await fetcher(dodoBaseUrl(env) + "/checkouts", {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + env.DODO_PAYMENTS_API_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(sessionPayload),
          signal: AbortSignal.timeout(10000)
        });
      } catch (error) {
        await logProviderCheckoutException("dodo", error);
        throw error;
      }
      if (!response.ok) {
        await logProviderCheckoutFailure("dodo", response, "checkout_session_rejected");
        return json({ error: "checkout_unavailable" }, 502);
      }
      const checkout = await response.json();
      if (typeof checkout?.session_id !== "string" || typeof checkout?.checkout_url !== "string") {
        console.error(JSON.stringify({
          component: "flwr-billing",
          event: "checkout_upstream_invalid_response",
          provider: "dodo",
          reason: "missing_session_id_or_checkout_url",
          has_session_id: typeof checkout?.session_id === "string",
          has_checkout_url: typeof checkout?.checkout_url === "string"
        }));
        return json({ error: "checkout_unavailable" }, 502);
      }
      const parsed = new URL(checkout.checkout_url);
      const allowedHost = dodoMode(env) === "test_mode"
        ? "test.checkout.dodopayments.com" : "checkout.dodopayments.com";
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hostname !== allowedHost) {
        console.error(JSON.stringify({
          component: "flwr-billing",
          event: "checkout_upstream_invalid_response",
          provider: "dodo",
          reason: "untrusted_checkout_host",
          protocol_https: parsed.protocol === "https:",
          expected_host: allowedHost === parsed.hostname
        }));
        return json({ error: "checkout_unavailable" }, 502);
      }
      return json({ provider: "dodo", url: parsed.href });
    } catch {
      return json({ error: "checkout_unavailable" }, 503);
    }
  }

  return json({ error: "not_found" }, 404);
}

return {handleBilling,regionalPrice};})();
export default {
 async fetch(request,env){
  const {origin,pathname:path}=new URL(request.url);
  if(!/^\/(api|auth)\//.test(path)&&path!=='/health')return env.ASSETS.fetch(request);
  const prod=origin==='https://flwr.space';
  env={...env,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID?.trim(),GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET?.trim()};
  const google=!!(prod&&env.DB&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
  for(const k of ['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET','DODO_PAYMENTS_API_KEY','DODO_PRODUCT_ID','DODO_PAYMENTS_ENVIRONMENT'])
    env[k]=env[k]?.trim();
  const razorpayReady=!!(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET&&env.RAZORPAY_WEBHOOK_SECRET&&env.DB);
  const dodoEnv=!!env.DODO_PAYMENTS_API_KEY&&(env.DODO_PAYMENTS_API_KEY.startsWith('dodo_test_')||env.DODO_PAYMENTS_API_KEY.startsWith('dodo_live_')||env.DODO_PAYMENTS_ENVIRONMENT==='test_mode'||env.DODO_PAYMENTS_ENVIRONMENT==='live_mode');
  const dodoReady=!!(dodoEnv&&env.DODO_PRODUCT_ID&&env.DB)
  const price=regionalPrice(request);
  const provider=request.cf?.country==='IN'&&price.currency==='inr'&&razorpayReady?'razorpay':request.cf?.country!=='IN'&&dodoReady?'dodo':null;
  const billing=!!(google&&provider);
  if(path==='/api/features')return json({google,billing,entitlement:!!(google&&env.DB),razorpay:razorpayReady,dodo:dodoReady,polar:false,provider,price});
  if(path==='/health'||path==='/api/health'){
   if(!prod)return json({service:'flwr-pages',status:'isolated',release:27});
   try{
    const r=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events','razorpay_orders')").first();
    if(r.n!==8)throw new Error('base schema incomplete');
        return json({service:'flwr-pages',database:'connected',release:27});
   }catch{}
   return json({error:'database_unavailable'},503);
  }
  if(!google)return json({error:'unavailable'},503);
  if(path.startsWith('/auth/'))return handleAuth(request,{DB:env.DB,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:origin+'/auth/google/callback'});
  if(path==='/api/journal-vault')return journalVault(request,env);
  if(prod&&env.DB&&env.RAZORPAY_WEBHOOK_SECRET&&path==='/api/billing/webhooks/razorpay')
    return handleBilling(request,env);
  if(google&&env.DB&&path.startsWith('/api/billing/'))return handleBilling(request,env);
  return json({error:'not_found'},404);
 }
};
