// Cloudflare Pages Function. Static previews ship a free-only JSON fallback.
const COOKIE='__Host-flwr-premium';
const DAY=86400000;
const utf8=new TextEncoder();

function respond(status,premium=false,checkout=null,cookie){
  const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Cookie'});
  if(cookie!==undefined){
    headers.append('Set-Cookie',COOKIE+'='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(cookie?31536000:0));
  }
  return Response.json({premium,checkout},{status,headers});
}

function configured(env){
  try{
    const url=new URL(env.POLAR_CHECKOUT_URL);
    if(url.origin!=='https://polar.sh'||url.username||url.password||!url.pathname.startsWith('/buy/'))return false;
    return Boolean(env.POLAR_ORGANIZATION_ID && env.POLAR_BENEFIT_ID && env.POLAR_ACCESS_TOKEN &&
      atob(env.FLWR_COOKIE_KEY).length===32);
  }catch{return false}
}

// Keep the license out of browser storage APIs, logs, journal backups and client responses.
// Bind this browser's encrypted license to the configured organization and benefit.
async function cookieTools(env){
  const secret=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.FLWR_COOKIE_KEY),c=>c.charCodeAt(0)),
    'AES-GCM',false,['encrypt','decrypt']);
  const additionalData=utf8.encode([COOKIE,env.POLAR_ORGANIZATION_ID,env.POLAR_BENEFIT_ID].join(':'));
  return {
    async seal(session){
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},secret,utf8.encode(JSON.stringify(session)));
      return btoa(String.fromCharCode(...iv,...new Uint8Array(data)));
    },
    async open(request){
      const cookie=(request.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(COOKIE+'='));
      if(!cookie||cookie.length>2500)return null;
      try{
        const data=Uint8Array.from(atob(cookie.slice(COOKIE.length+1)),c=>c.charCodeAt(0));
        const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData},secret,data.slice(12));
        return JSON.parse(new TextDecoder().decode(raw));
      }catch{return null}
    }
  };
}

export async function onRequest({request,env}){
  const method=request.method;
  if(!['GET','POST','DELETE'].includes(method))return respond(405);
  if(method!=='GET' && request.headers.get('Origin')!==new URL(request.url).origin)return respond(403);
  if(!configured(env))return respond(method==='GET'?200:503);
  const checkout=env.POLAR_CHECKOUT_URL;
  if(method==='DELETE')return respond(200,false,checkout,'');
  const tools=await cookieTools(env);
  let key;
  if(method==='GET'){
    const session=await tools.open(request);
    if(!session)return respond(200,false,checkout);
    if(Date.now()<session.refreshAt)return respond(200,true,checkout);
    key=session.key;
  }else{
    if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return respond(415);
    if(Number(request.headers.get('Content-Length'))>2048)return respond(413);
    try{key=(await request.json()).key}catch{return respond(400)}
  }
  if(typeof key!=='string'||!key.trim()||key.length>256)return respond(400);
  const denied=()=>method==='GET'?respond(200,false,checkout,''):respond(403);
  try{
    const response=await fetch('https://api.polar.sh/v1/license-keys/validate',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8500),
      headers:{Authorization:'Bearer '+env.POLAR_ACCESS_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify({key:key.trim(),organization_id:env.POLAR_ORGANIZATION_ID,benefit_id:env.POLAR_BENEFIT_ID})
    });
    if([400,404,422].includes(response.status))return denied();
    if(!response.ok)return respond(503);
    const license=await response.json();
    const until=license.expires_at===null?Infinity:Date.parse(license.expires_at);
    if(license.organization_id!==env.POLAR_ORGANIZATION_ID || license.benefit_id!==env.POLAR_BENEFIT_ID ||
       license.status!=='granted' || !(until>Date.now()))return denied();
    const value=await tools.seal({key:key.trim(),refreshAt:Math.min(until,Date.now()+DAY)});
    return respond(200,true,checkout,value);
  }catch{return respond(503)}
}
