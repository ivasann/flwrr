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
export async function handleAuth(request,env,googleFetch=(url,options)=>globalThis.fetch(url,options.body ? {...options,body:options.body.toString()} : options)) {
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

export async function verifySession(request,env) {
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
