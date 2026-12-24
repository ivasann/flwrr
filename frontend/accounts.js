'use strict';
const Cloud=(()=>{
 let user=null,features={},premium=false,identityKnown=false;
 async function api(path,method='GET',body,headers={}){
   const r=await fetch(path,{method,body,headers:{...(user?{'X-Flwr-Account':user.id}:{}),...headers},credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(method==='GET'?8000:20000)});
   if(!r.ok)throw Object.assign(Error(({401:'Sign in again.',403:'Account changed. Reload before syncing.',409:'Another device saved first. Sync again.',413:'Journal exceeds the encrypted sync limit of 1.5 MB.'})[r.status]||'Service unavailable. Retry later.'),{status:r.status});
   return r.json();
 }
 async function ready(){
   try{
     features=await api('/api/features');
     if(!features.google)return;
     const result=await api('/auth/me');
     if(result.user?.id)user={...result.user,name:result.user.display_name||result.user.email};
     identityKnown=!!user;
   }catch(e){identityKnown=e.status===401}
   if(user&&(features.billing||features.entitlement))try{premium=(await api('/api/billing/entitlement')).premium===true}catch{}
   const returned=new URLSearchParams(location.search);
   const paymentId=returned.get('payment_id');
   if(user&&returned.get('billing')==='success'&&returned.get('status')==='succeeded'&&paymentId){
     try{
       await api('/api/billing/dodo/confirm','POST',JSON.stringify({payment_id:paymentId}),{'Content-Type':'application/json'});
       premium=(await api('/api/billing/entitlement')).premium===true;
     }catch{}
   }
 }
 let razorpayLoader;
 async function loadRazorpay(){
   if(typeof window.Razorpay==='function')return;
   if(!razorpayLoader)razorpayLoader=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src='https://checkout.razorpay.com/v1/checkout.js';
     script.async=true;
     script.onload=()=>typeof window.Razorpay==='function'?resolve():reject(Error('Razorpay checkout is unavailable.'));
     script.onerror=()=>{razorpayLoader=null;reject(Error('Razorpay checkout could not load.'))};
     document.head.append(script);
   });
   await razorpayLoader;
 }
 async function checkout(){
   if(!user){sessionStorage.setItem('flwr-return-pricing','yes');location.assign('/auth/google');return}
   const quote=features.price;
   if(!quote||!['inr','usd'].includes(quote.currency)||!Number.isSafeInteger(quote.amount)||quote.amount<=0){
     throw Object.assign(Error('Pricing configuration is unavailable. Reload to refresh the price.'),{stage:'config'});
   }
   const {currency,amount}=quote;
   let checkout;
   try{
     checkout=await api('/api/billing/checkout','POST',undefined,{'X-Flwr-Price':currency+':'+amount});
   }catch(error){
     const detail=error.status?'HTTP '+error.status:
       (error instanceof TypeError?'network request failed':String(error?.message||'request failed').slice(0,100));
     throw Object.assign(Error('Flwr checkout API: '+detail),{status:error.status,stage:'api'});
   }
   if(checkout.provider==='razorpay'){
     await loadRazorpay();
     return await new Promise((resolve,reject)=>{
       let settled=false;
       const finish=(callback,value)=>{if(settled)return;settled=true;callback(value)};
       const instance=new window.Razorpay({
         key:checkout.keyId,order_id:checkout.orderId,amount:checkout.amount,currency:checkout.currency,
         name:'flwr.',description:'Lifetime access to flwr Premium',
         prefill:{email:checkout.email||'',name:checkout.name||''},
         theme:{color:'#D9A452'},
         handler:async response=>{
           try{
             await api('/api/billing/verify','POST',JSON.stringify(response),{'Content-Type':'application/json'});
             premium=true;
             finish(resolve,true);
             location.assign('/?billing=success');
           }catch(error){finish(reject,Object.assign(error,{stage:'verify'}))}
         },
         modal:{ondismiss:()=>finish(resolve,false)}
       });
       instance.on('payment.failed',event=>finish(reject,Object.assign(Error(event?.error?.description||'Payment failed. Please try again.'),{status:402})));
       try{document.getElementById('pricing')?.close();instance.open()}catch(error){finish(reject,error)}
     });
   }
   const target=new URL(checkout.url);
   if(target.protocol!=='https:'||!['checkout.dodopayments.com','test.checkout.dodopayments.com'].includes(target.hostname))throw Error('Invalid checkout address');
   location.assign(target.href);
 }
 let baseline=new Map();
 async function sync(pass,local,validate,apply,unlock=()=>{},active=()=>true,retry=true){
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
     if(typeof pass!=='string')throw Error('Cloud vault missing. Unlock again.');
     if(pass.length<12)throw Error('Choose at least 12 characters.');
     if(!confirm('Create an encrypted cloud copy of this account’s entries? Save this passphrase. FLWR cannot recover it.'))return 'Cancelled.';
     key=await Vault.create(pass);
   }
   if(!active())return;
   unlock(key);
   const stamp=e=>{
     const t=e.deleted===true?e.deletedAt:e.updatedAt;
     return typeof t==='number'?t:Date.parse(t)||0;
   };
   const rows=new Map(remote.map(e=>[e.id,e]));
   let conflicts=0;
   for(const entry of local){
     const old=rows.get(entry.id);
     if(!old){rows.set(entry.id,entry);continue}
     if(entry.deleted===true||old.deleted===true){
       const delta=stamp(entry)-stamp(old);
       if(delta>0||(delta===0&&entry.deleted===true))rows.set(entry.id,entry);
       continue;
     }
     const base=baseline.get(entry.id);
     if(base===JSON.stringify(old)){rows.set(entry.id,entry);continue}
     if(base===JSON.stringify(entry))continue;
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
   if(!revision||JSON.stringify(remote)!==JSON.stringify(merged)){
     const blob=await Vault.seal(key,merged,purpose);
     if(!active())return;
     try{await api(path,'PUT',blob,{'Content-Type':'application/json','If-Match':String(revision)})}
     catch(e){
       if(e.status===409&&retry)return sync(pass,local,validate,apply,unlock,active,false);
       throw e;
     }
   }
   if(!active())return;
   // A failed or skipped local commit is not a shared baseline.
   const synced=new Map(merged.map(e=>[e.id,JSON.stringify(e)]));
   const applied=await apply(merged);
   if(active()&&applied!==false)baseline=synced;
   return 'Synced '+merged.filter(e=>e.deleted!==true).length+' entries. '+conflicts+' alternate versions preserved.';
 }
 return {ready,checkout,sync,api,forget:()=>baseline.clear(),get identityKnown(){return identityKnown},get user(){return user},get google(){return !!features.google},get price(){return features.price},get provider(){return features.provider||null},get billing(){return !!features.billing&&!!features.google},get premium(){return premium}};
})();
function activeAccount(){return Cloud.user}
function watchAccount(lock){
 if(!Cloud.user)return;
 let checking=false,leaving=false;
 async function check(){
   if(checking||leaving)return;
   checking=true;
   try{
     const {user}=await Cloud.api('/auth/me');
     if(user?.id!==Cloud.user.id)invalidate();
   }catch(e){if(e.status===401||e.status===403)invalidate()}
   finally{checking=false}
 }
 function invalidate(){
   if(leaving)return;
   leaving=true;
   lock();
 }
 window.addEventListener('focus',check);
 window.addEventListener('online',check);
 window.addEventListener('pageshow',e=>{if(e.persisted)check()});
 window.addEventListener('storage',e=>{if(e.key==='flwr-session-change')check()});
 window.addEventListener('flwr-signed-out',invalidate);
 if(new URLSearchParams(location.search).get('auth')==='ok')notifyAccountChange();
}
function notifyAccountChange(){
 try{localStorage.setItem('flwr-session-change',crypto.randomUUID())}catch{}
}
function mountAccount(root){
 const get=id=>root.querySelector('#'+id),google=get('google'),status=get('account-status');
 google.hidden=!!Cloud.user||!Cloud.google;
 google.onclick=()=>location.assign('/auth/google');
 get('sign-out').hidden=!Cloud.user;
 get('sign-out').onclick=async()=>{
   try{
     await Cloud.api('/auth/logout','POST');
     notifyAccountChange();
     window.dispatchEvent(new Event('flwr-signed-out'));
   }
   catch(e){if(e.status===403)window.dispatchEvent(new Event('flwr-signed-out'));else alert('Could not sign out. Reconnect and retry.')}
 };
 if(!Cloud.identityKnown)status.textContent='Account unavailable. Continue as guest to use local storage only.';
 else if(new URLSearchParams(location.search).get('auth')==='error')status.textContent='Google sign-in failed. Try again or continue locally.';
}

// Per-tab queue. The key is a non-extractable CryptoKey plus its salt.
function vaultQueue(run,status,report){
 let key=null,timer,isSyncing=false,dirty=false,retries=0,epoch=0;
 const schedule=ms=>{clearTimeout(timer);timer=setTimeout(()=>trigger(),ms)};
 function edited(){
   if(isSyncing){dirty=true;return}
   if(key){retries=0;schedule(2500)}
 }
 function lock(){epoch++;key=null;dirty=false;clearTimeout(timer);Cloud.forget()}
 async function trigger(pass=''){
   if(isSyncing||!Cloud.user||(!key&&!pass))return;
   clearTimeout(timer);
   if(!navigator.onLine){status('Offline — will sync');return}
   const current=epoch;
   isSyncing=true;dirty=false;status('Syncing…');
   try{
     const result=await run(pass||key,k=>{if(epoch===current)key=k},()=>epoch===current);
     if(epoch!==current)return;
     retries=0;
     status(dirty||!key?'Saved locally':'Synced');
     report(result);
   }catch(e){
     if(epoch!==current)return;
     if(e.status===401||e.status===403){
       lock();
       window.dispatchEvent(new Event('flwr-signed-out'));
       return;
     }
     const network=e instanceof TypeError||['TimeoutError','AbortError'].includes(e.name)||e.status>=500;
     status(navigator.onLine?'Saved locally':'Offline — will sync');
     report(e.message);
     if(network&&key&&navigator.onLine&&retries<3)schedule(2000*2**retries++);
   }finally{
     isSyncing=false;
     if(dirty&&key&&current===epoch)schedule(0);
   }
 }
 window.addEventListener('focus',()=>trigger());
 window.addEventListener('online',()=>{retries=0;trigger()});
 window.addEventListener('offline',()=>{if(key)status('Offline — will sync')});
 window.addEventListener('pagehide',lock);
 return {edited,trigger,lock,get unlocked(){return !!key}};
}
