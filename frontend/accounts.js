'use strict';
const Cloud=(()=>{
 let user=null,features={},premium=false;
 async function api(path,method='GET',body,headers={}){
   const r=await fetch(path,{method,body,headers:{...(user?{'X-Flwr-Account':user.id}:{}),...headers},credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(method==='GET'?8000:20000)});
   if(!r.ok)throw Error(({401:'Sign in again.',403:'Account changed. Reload before syncing.',409:'Another device saved first. Sync again.',413:'Journal exceeds the encrypted sync limit of 1.5 MB.'})[r.status]||'Service unavailable. Retry later.');
   return r.json();
 }
 async function ready(){
   try{
     features=await api('/api/features');
     if(!features.google)return;
     const result=await api('/auth/me');
     if(result.user?.id)user={...result.user,name:result.user.display_name||result.user.email};
   }catch{}
   if(user&&features.billing)try{premium=(await api('/api/billing/entitlement')).premium===true}catch{}
 }
 async function checkout(){
   if(!user){location.assign('/auth/google');return}
   const target=new URL((await api('/api/billing/checkout','POST')).url);
   if(target.protocol!=='https:'||!['polar.sh','buy.polar.sh','checkout.polar.sh'].includes(target.hostname))throw Error('Invalid checkout address');
   location.assign(target.href);
 }
 async function sync(pass,local,validate,apply){
   if(!user||!pass)throw Error('Sign in and enter your cloud passphrase.');
   const path='/api/journal-vault', purpose='journal:'+user.id;
   const {revision,envelope}=await api(path);
   let key,remote=[];
   if(revision){
     try{
       const opened=await Vault.open(pass,envelope,purpose);
       if(!validate(opened.value))throw Error();
       key=opened.v;remote=opened.value;
     }catch{throw Error('Wrong passphrase or damaged cloud copy. No changes made.')}
   }else{
     if(pass.length<12)throw Error('Choose at least 12 characters.');
     if(!confirm('Create an encrypted cloud copy of this account’s entries? Save this passphrase. FLWR cannot recover it.'))return 'Cancelled.';
     key=await Vault.create(pass);
   }
   const rows=new Map(remote.map(e=>[e.id,e]));
   let conflicts=0;
   for(const entry of local){
     const old=rows.get(entry.id);
     if(!old){rows.set(entry.id,entry);continue}
     const newer=(entry.updatedAt||0)>(old.updatedAt||0);
     if(newer)rows.set(entry.id,entry);
     if(old.title!==entry.title||old.content!==entry.content){
       const copy=newer?old:entry;
       const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([entry.id,copy.title,copy.content])));
       const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
       if(!rows.has(id))rows.set(id,{...copy,id,title:'Other version · '+copy.title});
       conflicts++;
     }
   }
   const merged=[...rows.values()];
   if(!validate(merged))throw Error('Invalid journal. Sync cancelled.');
   const blob=await Vault.seal(key,merged,purpose);
   await api(path,'PUT',blob,{'Content-Type':'application/json','If-Match':String(revision)});
   await apply(merged);
   return 'Synced '+merged.length+' entries. '+conflicts+' alternate versions preserved.';
 }
 return {ready,checkout,sync,api,get user(){return user},get google(){return !!features.google},get billing(){return !!features.billing&&!!features.google},get premium(){return premium}};
})();
function activeAccount(){return Cloud.user}
function mountAccount(root){
 const get=id=>root.querySelector('#'+id),google=get('google'),status=get('account-status');
 google.hidden=!!Cloud.user||!Cloud.google;
 google.onclick=()=>location.assign('/auth/google');
 get('sign-out').hidden=!Cloud.user;
 get('sign-out').onclick=async()=>{
   try{await Cloud.api('/auth/logout','POST');sessionStorage.removeItem('flwr_local_session_v1');location.replace('/#login')}
   catch{alert('Could not sign out. Reconnect and retry.')}
 };
 if(new URLSearchParams(location.search).get('auth')==='error')status.textContent='Google sign-in failed. Try again or continue locally.';
}
