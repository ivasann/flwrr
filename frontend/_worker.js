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



// Fixed launch prices in Polar minor units. US$12 converted once using the
// 2026-12-21 ExchangeRate-API snapshot (https://www.exchangerate-api.com).
// India has a separate price. No IPs or visitor data go to a rates service.
const offers=new Map();
for(const [countries,currency,amount,scale] of [
  ["AE","aed",4407,100],
  ["AL","all",100387,100],
  ["AM","amd",429969,100],
  ["AO","aoa",1107106,100],
  ["AR","ars",1947532,100],
  ["AU CC CX HM KI NF NR TV","aud",1856,100],
  ["AW","awg",2148,100],
  ["AZ","azn",2043,100],
  ["BA","bam",2197,100],
  ["BB","bbd",2400,100],
  ["BD","bdt",150015,100],
  ["BI","bif",36145,1],
  ["BM","bmd",1200,100],
  ["BN","bnd",1562,100],
  ["BO","bob",14179,100],
  ["BR","brl",6812,100],
  ["BS","bsd",1200,100],
  ["BW","bwp",17328,100],
  ["BZ","bzd",2400,100],
  ["CA","cad",1730,100],
  ["CD","cdf",2765255,100],
  ["CH LI","chf",1042,100],
  ["CL","clp",12178,1],
  ["CN","cny",8050,100],
  ["CO","cop",4150706,100],
  ["CR","crc",531533,100],
  ["CV","cve",123859,100],
  ["CZ","czk",27522,100],
  ["DJ","djf",2133,1],
  ["DK FO GL","dkk",8388,100],
  ["DO","dop",73756,100],
  ["DZ","dzd",168356,100],
  ["EG","egp",64909,100],
  ["ET","etb",194270,100],
  ["AD AT AX BE BG BL CY DE EA EE ES EU FI FR GF GP GR HR IC IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT","eur",1123,100],
  ["FJ","fjd",2821,100],
  ["FK","fkp",939,100],
  ["GB GG GS IM JE TA","gbp",939,100],
  ["GE","gel",3107,100],
  ["GI","gip",939,100],
  ["GM","gmd",89761,100],
  ["GN","gnf",106528,1],
  ["GT","gtq",9201,100],
  ["GY","gyd",251635,100],
  ["HK","hkd",9402,100],
  ["HN","hnl",32310,100],
  ["HT","htg",157469,100],
  ["HU","huf",410928,100],
  ["ID","idr",22110658,100],
  ["IL PS","ils",3982,100],
  ["IN","inr",29900,100],
  ["JM","jmd",190874,100],
  ["JP","jpy",1940,1],
  ["KE","kes",156453,100],
  ["KG","kgs",104973,100],
  ["KH","khr",4896169,100],
  ["KM","kmf",5526,1],
  ["KR","krw",16107,1],
  ["KY","kyd",1000,100],
  ["KZ","kzt",557174,100],
  ["LA","lak",27006649,100],
  ["LK","lkr",399590,100],
  ["LR","lrd",194557,100],
  ["EH MA","mad",12421,100],
  ["MD","mdl",22426,100],
  ["MG","mga",55521,1],
  ["MK","mkd",68918,100],
  ["MN","mnt",4347722,100],
  ["MO","mop",9684,100],
  ["MU","mur",56592,100],
  ["MV","mvr",18538,100],
  ["MW","mwk",2082695,100],
  ["MX","mxn",24116,100],
  ["MY","myr",5023,100],
  ["MZ","mzn",76592,100],
  ["NG","ngn",1661111,100],
  ["NI","nio",44225,100],
  ["BV NO SJ","nok",11982,100],
  ["NP","npr",177792,100],
  ["CK NU NZ PN TK","nzd",2240,100],
  ["PA","pab",1200,100],
  ["PE","pen",4173,100],
  ["PG","pgk",5479,100],
  ["PH","php",76984,100],
  ["PK","pkr",332040,100],
  ["PL","pln",4981,100],
  ["PY","pyg",75077,1],
  ["QA","qar",4368,100],
  ["RO","ron",5996,100],
  ["RS","rsd",132071,100],
  ["RW","rwf",17750,1],
  ["SA","sar",4500,100],
  ["SB","sbd",9872,100],
  ["SC","scr",17535,100],
  ["SE","sek",12642,100],
  ["SG","sgd",1563,100],
  ["AC SH","shp",939,100],
  ["SO","sos",685508,100],
  ["SR","srd",45051,100],
  ["SZ","szl",21294,100],
  ["TH","thb",41087,100],
  ["TJ","tjs",11130,100],
  ["TO","top",2921,100],
  ["TR","try",61662,100],
  ["TT","ttd",8157,100],
  ["TW","twd",39735,100],
  ["TZ","tzs",3313969,100],
  ["UA","uah",54369,100],
  ["UY","uyu",50151,100],
  ["UZ","uzs",14788847,100],
  ["VN","vnd",312682,1],
  ["VU","vuv",1485,1],
  ["WS","wst",3402,100],
  ["CF CG CM GA GQ TD","xaf",7368,1],
  ["AG AI DM GD KN LC MS VC","xcd",3240,100],
  ["CW SX","xcg",2148,100],
  ["BF BJ CI GW ML NE SN TG","xof",7368,1],
  ["NC PF WF","xpf",1340,1],
  ["YE","yer",284285,100],
  ["LS NA ZA","zar",21295,100],
  ["ZM","zmw",26474,100],
 ])for(const country of countries.split(" "))offers.set(country,{currency,amount,scale});

function regionalPrice(request){
  return offers.get(request.cf?.country) || {currency:"usd",amount:1200,scale:100};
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

async function handleBilling(request, env, polarFetch = (url, options) => globalThis.fetch(url, options)) {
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
        env.DB.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'razorpay', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'razorpay', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL").bind(crypto.randomUUID(), user.id, paymentId)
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
        statements.push(env.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND payment_reference = ?").bind(refundEntity.payment_id));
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
    const razorpayReady = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET && env.DB);
    if ((!env.POLAR_ACCESS_TOKEN || !env.POLAR_PRODUCT_ID) && !razorpayReady) {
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
      if (!env.POLAR_ACCESS_TOKEN || !env.POLAR_PRODUCT_ID) return json({ error: "billing_unavailable" }, 503);
      const apiBase = env.POLAR_API_BASE || "https://api.polar.sh";
      // Polar requires the organization default even when charging a local price.
      const prices = [{amount_type:"fixed",price_currency:currency,price_amount:amount}];
      if (currency !== "usd") prices.push({amount_type:"fixed",price_currency:"usd",price_amount:1200});
      const payload = {
        currency,allow_discount_codes:false,
        prices:{[env.POLAR_PRODUCT_ID]:prices},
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
      if (!res.ok) {
        console.warn("Polar checkout rejected", res.status);
        return json({ error: "checkout_unavailable" }, 502);
      }
      const checkout = await res.json();
      if (typeof checkout?.url !== "string") return json({ error: "checkout_unavailable" }, 502);
      if(url.origin==="https://flwr.space"&&(checkout.currency!==currency||checkout.amount!==amount))
        return json({error:"price_mismatch"},502);
      const parsed = new URL(checkout.url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !["polar.sh", "buy.polar.sh", "checkout.polar.sh"].includes(parsed.host)) return json({ error: "checkout_unavailable" }, 502);
      return json({ provider: "polar", url: parsed.href });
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

return {handleBilling,regionalPrice};})();
export default {
 async fetch(request,env){
  const {origin,pathname:path}=new URL(request.url);
  if(!/^\/(api|auth)\//.test(path)&&path!=='/health')return env.ASSETS.fetch(request);
  const prod=origin==='https://flwr.space';
  env={...env,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID?.trim(),GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET?.trim()};
  const google=!!(prod&&env.DB&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
  for(const k of ['POLAR_PRODUCT_ID','POLAR_ORGANIZATION_ID','POLAR_BENEFIT_ID','POLAR_ACCESS_TOKEN','POLAR_WEBHOOK_SECRET','RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'])
    env[k]=env[k]?.trim();
  const polarReady=!!(env.BILLING_ENABLED==='true'&&env.POLAR_ORGANIZATION_ID&&env.POLAR_PRODUCT_ID&&env.POLAR_BENEFIT_ID&&env.POLAR_ACCESS_TOKEN&&env.POLAR_WEBHOOK_SECRET);
  const razorpayReady=!!(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET&&env.RAZORPAY_WEBHOOK_SECRET&&env.DB);
  const price=regionalPrice(request);
  const provider=request.cf?.country==='IN'&&price.currency==='inr'&&razorpayReady?'razorpay':polarReady?'polar':null;
  const billing=!!(google&&provider);
  if(path==='/api/features')return json({google,billing,razorpay:razorpayReady,polar:polarReady,provider,price});
  if(path==='/health'||path==='/api/health'){
   if(!prod)return json({service:'flwr-pages',status:'isolated',release:25});
   try{
    const r=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events','razorpay_orders')").first();
    if(r.n===8)return json({service:'flwr-pages',database:'connected',release:25});
   }catch{}
   return json({error:'database_unavailable'},503);
  }
  if(!google)return json({error:'unavailable'},503);
  if(path.startsWith('/auth/'))return handleAuth(request,{DB:env.DB,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:origin+'/auth/google/callback'});
  if(path==='/api/journal-vault')return journalVault(request,env);
  if(prod&&env.DB&&env.POLAR_PRODUCT_ID&&env.POLAR_WEBHOOK_SECRET&&path==='/api/billing/webhooks/polar')
    return handleBilling(request,env);
  if(prod&&env.DB&&env.RAZORPAY_WEBHOOK_SECRET&&path==='/api/billing/webhooks/razorpay')
    return handleBilling(request,env);
  if(billing&&path.startsWith('/api/billing/'))return handleBilling(request,env);
  return json({error:'not_found'},404);
 }
};
