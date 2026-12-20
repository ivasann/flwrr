import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/premium.json.js';

const site='https://flwrr.pages.dev';
const env={
  POLAR_CHECKOUT_URL:'https://polar.sh/buy/test-only',POLAR_ACCESS_TOKEN:'test-token',
  POLAR_ORGANIZATION_ID:'org',POLAR_BENEFIT_ID:'premium',FLWR_COOKIE_KEY:btoa('x'.repeat(32))
};
const license={organization_id:'org',benefit_id:'premium',status:'granted',expires_at:null};
function request(method='GET',cookie='',options={}){
  const headers={Cookie:cookie,Origin:site,'Content-Type':'application/json',...options.headers};
  const body=method==='POST'?JSON.stringify({key:'test-license'}):undefined;
  return onRequest({request:new Request(site+'/api/premium.json',{method,headers,body}),env:options.env??env});
}
test('unconfigured, external checkout hosts and clear text checkout stay free',async()=>{
  for(const config of [{},{...env,POLAR_CHECKOUT_URL:'https://example.org/buy/abc'},{...env,POLAR_CHECKOUT_URL:'http://polar.sh/buy/test'}]){
    assert.deepEqual(await (await request('GET','',{env:config})).json(),{premium:false,checkout:null});
    assert.equal((await request('POST','',{env:config})).status,503);
  }
});
test('only same origin writes with JSON are accepted',async()=>{
  for(const method of ['POST','DELETE'])assert.equal((await request(method,'',{headers:{Origin:'https://example.org'}})).status,403);
  assert.equal((await request('POST','',{headers:{'Content-Type':'text/plain'}})).status,415);
});
test('only a valid matching key is accepted and the browser receives no raw key or customer',async t=>{
  let received;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    received={url,options};return Response.json({...license,customer:{email:'test@example.org'},key:'test-license'});
  });
  const r=await request('POST');
  assert.equal(received.url,'https://api.polar.sh/v1/license-keys/validate');
  assert.equal(received.options.headers.Authorization,'Bearer test-token');
  assert.deepEqual(JSON.parse(received.options.body),{organization_id:'org',key:'test-license',benefit_id:'premium'});
  const value=await r.text();
  assert.equal(JSON.parse(value).premium,true);
  assert.doesNotMatch(value,/test-license|test-token|test@example/);
  const setCookie=r.headers.get('Set-Cookie');
  assert.match(setCookie,/Secure; HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(setCookie,/test-license/);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
  const cookie=setCookie.split(';')[0];
  assert.equal((await (await request('GET',cookie)).json()).premium,true);
  assert.equal((await (await request('GET',cookie.slice(0,-6))).json()).premium,false);
  assert.equal((await (await request('GET',cookie,{env:{...env,POLAR_BENEFIT_ID:'different'}})).json()).premium,false);
  assert.match((await request('DELETE',cookie)).headers.get('Set-Cookie'),/Max-Age=0/);
});
test('expired, malformed, revoked or unrelated benefits fail closed',async t=>{
  for(const override of [{status:'revoked'},{expires_at:'2020-01-01T00:00:00Z'},{expires_at:'bad'},{benefit_id:'other'},{organization_id:'other'}]){
    const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({...license,...override}));
    const r=await request('POST');
    assert.equal(r.status,403);assert.equal(r.headers.has('Set-Cookie'),false);
    mock.mock.restore();
  }
});
test('provider failure never unlocks premium',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('network')});
  const r=await request('POST');assert.equal(r.status,503);assert.equal((await r.json()).premium,false);
});
test('cached access is rechecked at expiry',async t=>{
  const now=Date.now();
  let revoked=false;
  t.mock.method(globalThis,'fetch',async()=>revoked?new Response(null,{status:404}):Response.json({...license,expires_at:new Date(now+10000).toISOString()}));
  const cookie=(await request('POST')).headers.get('Set-Cookie').split(';')[0];
  t.mock.method(Date,'now',()=>now+12000);
  revoked=true;
  const r=await request('GET',cookie);
  assert.equal((await r.json()).premium,false);assert.match(r.headers.get('Set-Cookie'),/Max-Age=0/);
});
