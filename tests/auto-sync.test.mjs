import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../frontend/'+file,import.meta.url),'utf8');
const src=read('accounts.js');

function setup(run,guest=false){
  const events={},status=[],net={onLine:true},timers=new Map();
  const factory=new Function('Cloud','window','navigator','setTimeout','clearTimeout',
    src.slice(src.indexOf('function vaultQueue('))+';return vaultQueue');
  const queue=factory({user:guest?null:{id:'a'},forget(){}},{addEventListener:(k,f)=>events[k]=f},net,
    (fn,ms)=>{timers.set(fn,ms);return fn},fn=>timers.delete(fn))(run,s=>status.push(s),()=>{});
  async function tick(ms){
    assert.deepEqual([...timers.values()],[ms]);
    const fn=timers.keys().next().value;timers.delete(fn);await fn();
  }
  return {queue,events,net,status,timers,tick};
}

test('guest and locked guard; debounce, focus, offline, reconnect, lock',async()=>{
  let calls=0;
  const run=async(_,unlock)=>{calls++;unlock({})};
  await setup(run,true).queue.trigger('pass');
  const {events,queue,tick,status,net}=setup(run);
  await events.focus();assert.equal(calls,0);
  await queue.trigger('pass');queue.edited();queue.edited();
  await tick(2500);await events.focus();assert.equal(calls,3);
  net.onLine=false;await events.focus();assert.equal(status.at(-1),'Offline — will sync');
  net.onLine=true;await events.online();assert.equal(status.at(-1),'Synced');
  queue.lock();await events.focus();assert.equal(calls,4);
});

test('edits during flight cause only one follow-up',async()=>{
  let calls=0,release;
  const {queue,tick,events,timers}=setup(async(_,unlock)=>{
    unlock({});if(++calls===1)await new Promise(resolve=>release=resolve);
  });
  const first=queue.trigger('pass');queue.edited();queue.edited();await events.focus();
  assert.equal(calls,1);release();await first;await tick(0);
  assert.equal(calls,2);assert.equal(timers.size,0);
});

test('network retries stop after 2/4/8 seconds',async()=>{
  const {queue,timers,tick}=setup(async(_,unlock)=>{unlock({});throw new TypeError('offline')});
  await queue.trigger('pass');
  for(const ms of [2000,4000,8000])await tick(ms);
  assert.equal(timers.size,0);
});

test('409 re-pulls encrypted tombstone, retries once and preserves sequential edits',async()=>{
  const pass='test-passphrase',purpose='journal:a';
  let envelope,revision=0,puts=0,conflicts=0,key,rows;
  const fetch=async(path,{method,headers,body})=>{
    if(path==='/api/features')return Response.json({google:true});
    if(path==='/auth/me')return Response.json({user:{id:'a'}});
    assert.equal(path,'/api/journal-vault');
    if(method==='PUT'){
      puts++;assert.equal(headers['If-Match'],String(revision));
      if(conflicts>0){
        conflicts--;revision++;
        envelope=await Vault.seal(key,[{id:'a',deleted:true,deletedAt:new Date(100).toISOString()}],purpose);
        return Response.json({},{status:409});
      }
      revision++;envelope=body;
    }
    return Response.json({revision,envelope});
  };
  const {Cloud,Vault}=new Function('fetch','confirm','location',read('vault.js')+'\n'+src+';return {Cloud,Vault}')(fetch,()=>true,{search:''});
  await Cloud.ready();
  const sync=local=>Cloud.sync(key||pass,local,Array.isArray,data=>rows=data,k=>key=k);
  await sync([{id:'a',content:'one',updatedAt:1}]);
  await sync([{id:'a',content:'two',updatedAt:2}]);assert.equal(rows.length,1);
  conflicts=1;await sync([...rows,{id:'b',content:'new',updatedAt:3}]);
  assert.equal(puts,4);assert.equal(rows[0].deleted,true);
  assert.deepEqual((await Vault.open(pass,envelope,purpose)).value,rows);
  await sync(rows);assert.equal(puts,4);
  conflicts=2;await assert.rejects(sync([...rows,{id:'c'}]),{status:409});
  assert.equal(puts,6);
});

test('unverified session cannot resume guest or select reserved account storage',async()=>{
  const Cloud=new Function('fetch','location',src+';return Cloud')(async()=>{throw new TypeError('offline')},{search:''});
  await Cloud.ready();
  assert.equal(Cloud.identityKnown,false);
  const desk=new Function('Cloud','sessionStorage','indexedDB',read('local.js')+';return openDesk()')(
    Cloud,{getItem:()=> 'account-other'},{open:()=>({})});
  assert.equal(desk.id,'default');
  assert.equal(desk.suffix,'');
});

test('other tabs recheck identity on logout and lock on mismatch, not transient outages',async()=>{
  const events={};
  const browser={addEventListener:(name,fn)=>events[name]=fn};
  let identity='alice',locked=0;
  const api=async path=>{
    if(path==='/api/features')return Response.json({google:true});
    if(!identity)throw new TypeError('offline');
    return Response.json({user:{id:identity}});
  };
  const {Cloud,watchAccount}=new Function('window','location','fetch',src+';return {Cloud,watchAccount}')(browser,{search:''},api);
  await Cloud.ready();
  watchAccount(()=>locked++);
  identity=null;
  await events.focus();
  assert.equal(locked,0);
  identity='bob';
  events.storage({key:'flwr-session-change'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(locked,1);
  await events.focus();
  assert.equal(locked,1);
});

test('applying a cloud edit preserves its exact revision history and timestamp',()=>{
  const html=read('index.html');
  const start=html.indexOf('for(const entry of state.entries){',html.indexOf('function commitEntries()'));
  const end=html.indexOf('prior=new Map',start);
  assert.ok(start>0&&end>start);
  const apply=new Function('state','Desk','prior','applyingCloud','isLive',html.slice(start,end));
  const previous={id:'a',title:'title',content:'first',updatedAt:1,profileId:'account-test'};
  const remote={...previous,content:'second',updatedAt:2,revisions:[{content:'first',updatedAt:1}]};
  const entries=[structuredClone(remote)];
  apply({entries},{id:'account-test'},new Map([['a',previous]]),true,()=>true);
  assert.deepEqual(entries,[remote]);
});
