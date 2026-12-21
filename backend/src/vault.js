import {verifySession} from './auth.js';
import {json} from './json.js';
export async function journalVault(request,env){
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
