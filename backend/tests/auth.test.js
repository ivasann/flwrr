import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { handleAuth } from "../src/auth.js";
import worker from "../src/index.js";
const origin="https://flwr.example";
function setup(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("PRAGMA foreign_keys=ON");
 for(const file of ["0001_initial.sql","0002_auth.sql"])sqlite.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const env={GOOGLE_CLIENT_ID:"test-client",GOOGLE_CLIENT_SECRET:"test-secret",GOOGLE_REDIRECT_URI:origin+"/auth/google/callback",DB:{prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {async first(){return stmt.get(...args)||null},async run(){return stmt.run(...args)}}}}}}};
 const req=(path,headers={},method="GET")=>new Request(origin+path,{method,headers});
 const cookie=(r,name)=>r.headers.getSetCookie().find(s=>s.startsWith(name+"="))?.split(";")[0];
 const start=async()=>{const r=await handleAuth(req("/auth/google"),env);assert.equal(r.status,303);const target=new URL(r.headers.get("location"));assert.equal(target.origin,"https://accounts.google.com");assert.equal(target.searchParams.get("code_challenge_method"),"S256");assert.match(r.headers.getSetCookie()[0],/HttpOnly; Secure; SameSite=Lax/);return {state:target.searchParams.get("state"),challenge:target.searchParams.get("code_challenge"),cookie:cookie(r,"__Host-flwr_oauth")}};
 let calls=0;
 const google=async(url,opts)=>{calls++;if(url==="https://oauth2.googleapis.com/token"){assert.equal(opts.body.get("client_secret"),"test-secret");assert.match(opts.body.get("code_verifier"),/^[a-f0-9]{64}$/);return Response.json({access_token:"provider-token",token_type:"Bearer"})}assert.equal(url,"https://openidconnect.googleapis.com/v1/userinfo");assert.equal(opts.headers.Authorization,"Bearer provider-token");return Response.json({sub:"stable-sub",email:"test@example.com",email_verified:true,name:"Test User"})};
 const callback=(s,g=google)=>handleAuth(req("/auth/google/callback?code=abc&state="+s.state,{Cookie:s.cookie}),env,g);
 return {sqlite,env,req,cookie,start,callback,google,calls:()=>calls};
}
test("OAuth, hashed session, logout and replay prevention",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());
 const a=await x.start(),r=await x.callback(a);assert.equal(r.headers.get("location"),"/?auth=ok");assert.equal(x.calls(),2);
 const c=x.cookie(r,"__Host-flwr_session");assert.ok(c);assert.match(r.headers.getSetCookie()[1],/HttpOnly; Secure; SameSite=Lax/);
 assert.notEqual(x.sqlite.prepare("SELECT token_hash FROM sessions").get().token_hash,c.split("=")[1]);
 const me=await handleAuth(x.req("/auth/me",{Cookie:c}),x.env);assert.equal(me.status,200);assert.equal((await me.json()).user.email,"test@example.com");
 assert.equal((await x.callback(a)).headers.get("location"),"/?auth=error");assert.equal(x.calls(),2);
 assert.equal((await handleAuth(x.req("/auth/logout",{Cookie:c,Origin:"https://evil.example"},"POST"),x.env)).status,403);
 assert.equal((await handleAuth(x.req("/auth/logout",{Cookie:c,Origin:origin},"POST"),x.env)).status,200);
 assert.equal((await handleAuth(x.req("/auth/me",{Cookie:c}),x.env)).status,401);
});
test("mismatched and expired OAuth state",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());const a=await x.start();
 assert.equal((await x.callback({...a,cookie:"__Host-flwr_oauth="+"f".repeat(64)})).headers.get("location"),"/?auth=error");
 x.sqlite.exec("UPDATE oauth_attempts SET expires_at=0");
 assert.equal((await x.callback(a)).headers.get("location"),"/?auth=error");assert.equal(x.calls(),0);
});
test("unverified identity and email collision",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());const bad=async(u,o)=>u.includes("/token")?x.google(u,o):Response.json({sub:"bad",email:"test@example.com",email_verified:false});
 assert.equal((await x.callback(await x.start(),bad)).headers.get("location"),"/?auth=error");
 x.sqlite.prepare("INSERT INTO users(id,auth_subject,email) VALUES(?,?,?)").run("existing","google:other","test@example.com");
 assert.equal((await x.callback(await x.start())).headers.get("location"),"/?auth=error");
 assert.equal(x.sqlite.prepare("SELECT count(*) AS n FROM sessions").get().n,0);
});
test("invalid config, wrong host, wrong method, unknown route and unauthenticated request",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());
 assert.equal((await worker.fetch(x.req("/auth/me"),{})).status,503);
 assert.equal((await handleAuth(new Request("https://other.example/auth/me"),x.env)).status,503);
 assert.equal((await handleAuth(x.req("/auth/google",{},"POST"),x.env)).status,405);
 assert.equal((await handleAuth(x.req("/auth/me"),x.env)).status,401);
 assert.equal((await handleAuth(x.req("/auth/unknown"),x.env)).status,404);
});
test("expired session rejected",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());const r=await x.callback(await x.start());const c=x.cookie(r,"__Host-flwr_session");
 x.sqlite.exec("UPDATE sessions SET expires_at=0");assert.equal((await handleAuth(x.req("/auth/me",{Cookie:c}),x.env)).status,401);
});

test("a stale session lookup cannot expire a newer browser cookie",async t=>{
 const x=setup();t.after(()=>x.sqlite.close());
 const first=await x.callback(await x.start());
 const stale=x.cookie(first,"__Host-flwr_session");
 const attempt=await x.start();
 const second=await handleAuth(x.req("/auth/google/callback?code=abc&state="+attempt.state,
   {Cookie:attempt.cookie+"; "+stale}),x.env,x.google);
 const current=x.cookie(second,"__Host-flwr_session");
 const response=await handleAuth(x.req("/auth/me",{Cookie:stale}),x.env);
 assert.equal(response.status,401);
 assert.equal(response.headers.has("set-cookie"),false);
 assert.equal((await handleAuth(x.req("/auth/me",{Cookie:current}),x.env)).status,200);
});
