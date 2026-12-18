import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const scope='https://flwr.example/';
const events={};
const deleted=[];
const self={registration:{scope},clients:{claim(){}},
  addEventListener:(name,listener)=>events[name]=listener};
const caches={keys:async()=>['flwr-shell-v1','flwr-shell-v2','flwr-shell-v3','flwr-shell-v4','other'],
  delete:key=>deleted.push(key),open:async()=>({match:()=>new Response('shell')})};
runInNewContext(readFileSync(new URL('../frontend/sw.js',import.meta.url),'utf8'),
  {self,URL,Request,Response,caches,fetch:async()=>{throw Error('offline')}});
function route(path){
  let result;
  events.fetch({request:{url:scope+path,method:'GET',headers:new Headers(),mode:'navigate'},
    respondWith:r=>result=r});
  return result;
}
test('private routes and sign-in returns bypass the worker',()=>{
  for(const path of ['auth','auth/me','auth/google/callback?code=test','health','api','api/entries?offset=20',
    '?auth=ok','?auth=error','index.html?state=x','?code=x']){
    assert.equal(route(path),undefined,path);
  }
});
test('offline shell still works; activation removes only stale shell caches',async()=>{
  assert.equal(await (await route('')).text(),'shell');
  let done;
  events.activate({waitUntil:p=>done=p});
  await done;
  assert.deepEqual(deleted,['flwr-shell-v1','flwr-shell-v2','flwr-shell-v3']);
});

test('only public shell responses enter the cache',async()=>{
  const writes=[];
  const handlers={};
  let response;
  runInNewContext(readFileSync(new URL('../frontend/sw.js',import.meta.url),'utf8'),{
    self:{registration:{scope},addEventListener:(key,fn)=>handlers[key]=fn},
    URL,Request,Response,fetch:async()=>response,
    caches:{open:async()=>({match:async()=>undefined,put:key=>writes.push(key)})}
  });
  async function visit(path,mode='navigate',headers={}){
    let pending;
    handlers.fetch({request:{url:scope+path,method:'GET',mode,headers:new Headers(headers)},
      respondWith:p=>pending=p});
    return await pending;
  }
  response=new Response('public',{headers:{'content-type':'text/html'}});
  assert.equal(await visit('','navigate',{authorization:'Bearer example'}),undefined);
  assert.equal(await visit('?entry=secret'),undefined);
  await visit('pricing.html');
  for(const policy of ['private','no-store']){
    response=new Response('sensitive',{headers:{'cache-control':policy,'content-type':'text/html'}});
    await visit('');
    await visit('index.html','cors');
    let install;
    handlers.install({waitUntil:p=>install=p});
    await assert.rejects(install,/Unavailable public shell asset/);
  }
  response=Response.json({entries:[]});
  await visit('');
  assert.deepEqual(writes,[scope+'pricing.html']);
});

test('install uses canonical Worker routes without following redirects',async()=>{
  const handlers={},writes=[];
  runInNewContext(readFileSync(new URL('../frontend/sw.js',import.meta.url),'utf8'),{
    self:{registration:{scope},skipWaiting(){},addEventListener:(key,fn)=>handlers[key]=fn},
    URL,Request,Response,fetch:async(url,options)=>{
      if(typeof url!=='string')throw Error('offline CDN');
      assert.equal(options.credentials,'omit');
      assert.equal(options.redirect,'error');
      assert.ok(['','pricing','manifest.webmanifest','icons/initial.svg'].includes(url.slice(scope.length)));
      return new Response('public');
    },
    caches:{open:async()=>({put:key=>writes.push(key)})}
  });
  let install;
  handlers.install({waitUntil:p=>install=p});
  await install;
  assert.equal(writes.length,4);
  assert.equal(await (await route('pricing')).text(),'shell');
});
