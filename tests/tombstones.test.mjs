import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../frontend/'+name,import.meta.url),'utf8');
const html=read('index.html');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const entry={id:crypto.randomUUID(),dateISO:'2026-12-21',title:'Private',content:'Draft',updatedAt:1};
const pass='unit-test-only-passphrase';

// Exercise the production client and Web Crypto. Only HTTP and browser storage are simulated.
async function journal(seed=true){
  let revision=0,envelope=null;
  async function fetch(path,{method,body,headers}){
    if(path==='/api/features')return Response.json({google:true});
    if(path==='/auth/me')return Response.json({user:{id:'test'}});
    assert.equal(path,'/api/journal-vault');
    if(method==='PUT'){
      assert.equal(headers['If-Match'],String(revision));
      assert.ok(JSON.parse(body).cipher);
      envelope=body;revision++;
    }
    return Response.json({revision,envelope});
  }
  const {Cloud,Vault}=new Function('fetch','confirm','location',read('vault.js')+'\n'+read('accounts.js')+'\nreturn {Cloud,Vault}')(fetch,()=>true,{search:''});
  await Cloud.ready();
  const ui=new Function('state','localStorage',`
    let opened=null,lastSaved,prior; const STORAGE_KEY='journal';
    ${section('const isLive =','// Versioned library backup')}
    ${section('function loadEntries()', 'function warnConflict()')}
    return {tombstone,validEntries,visibleEntries,loadEntries,state};
  `);
  const refresh=rows=>{
    const raw=JSON.stringify(rows);
    const page=ui({}, {getItem:()=>raw});
    page.loadEntries();
    return page;
  };
  const {tombstone,validEntries}=refresh([entry]);
  async function sync(rows){
    let result;
    await Cloud.sync(pass,rows,validEntries,async merged=>{result=merged});
    return result;
  }
  if(seed)await sync([entry]);
  return {sync,refresh,deleted:tombstone(entry),remote:async()=>(await Vault.open(pass,envelope,'journal:test')).value};
}

test('A deletes, syncs, then stale B syncs without resurrection',async()=>{
  const {sync,deleted,remote}=await journal();
  assert.equal(deleted.deleted,true);
  assert.equal(new Date(deleted.deletedAt).toISOString(),deleted.deletedAt);
  assert.deepEqual(await sync([deleted]),[deleted]);
  assert.deepEqual(await sync([entry]),[deleted]);
  assert.deepEqual(await remote(),[deleted]);
});

test('offline delete wins older and equal edits; later edits win in either order',async()=>{
  for(const delta of [-1,0,1])for(const deleteFirst of [true,false]){
    const {sync,deleted}=await journal(false);
    const edit={...entry,content:'Edited',updatedAt:Date.parse(deleted.deletedAt)+delta};
    const first=deleteFirst?deleted:edit;
    await sync([first]);
    const result=await sync([deleteFirst?edit:deleted]);
    assert.deepEqual(result,[delta>0?edit:deleted]);
  }
});

test('refresh after sync keeps tombstone persisted and hidden',async()=>{
  const {sync,deleted,refresh}=await journal();
  await sync([deleted]);
  const page=refresh(await sync([entry]));
  assert.deepEqual(page.state.entries,[deleted]);
  assert.equal(page.state.activeId,null);
  assert.deepEqual(page.visibleEntries(),[]);
});

test('delete handler hides the row from search, date view and JSON export; undo restores its ID',async()=>{
  const state={entries:[entry],activeId:entry.id,searchQuery:'',filterMode:'date',selectedDate:entry.dateISO};
  const ui=new Function('state',`
    const pending=new Set(),undoItems=[],button={},undo={querySelector:()=>button};
    const find=id=>state.entries.find(e=>e.id===id),cardFor=()=>null;
    const change=(entries,activeId)=>{Object.assign(state,{entries,activeId});return true};
    const setTimeout=()=>0,libraryBackup={exportAll:async()=>[]},backupRunning=false,vault=null;
    let timer,payload;
    const downloadFile=(_,raw)=>payload=JSON.parse(raw),backupFeedback=()=>{};
    ${section('const isLive =','// Versioned library backup')}
    ${section('function getFilteredEntries()', 'function renderEntriesList()')}
    ${section('async function remove(id)', 'function rename(id,wrap)')}
    ${section('async function backup()', 'const runBackup=')}
    return {remove,getFilteredEntries,backup,undo:button.onclick,exported:()=>payload.entries};
  `)(state);
  await ui.remove(entry.id);
  assert.equal(state.entries[0].deleted,true);
  assert.deepEqual(ui.getFilteredEntries(),[]);
  state.filterMode='all';state.searchQuery='Private';
  assert.deepEqual(ui.getFilteredEntries(),[]);
  await ui.backup();
  assert.deepEqual(ui.exported(),[]);
  ui.undo();
  assert.equal(ui.getFilteredEntries()[0].id,entry.id);
  assert.equal(state.entries.length,1);
});
