import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const scope='https://flwr.example/';
const events={};
const deleted=[];
const self={registration:{scope},clients:{claim(){}},
  addEventListener:(name,listener)=>events[name]=listener};
const caches={keys:async()=>['flwr-shell-v1','flwr-shell-v2','flwr-shell-v3','other'],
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
  assert.deepEqual(deleted,['flwr-shell-v1','flwr-shell-v2']);
});
