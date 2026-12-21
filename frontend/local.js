function openDesk(){
  let id='default';
  try{id=sessionStorage.getItem('flwr-profile')||id}catch{}
  // A guest profile selector must never resolve to an account's storage key.
  if(id.startsWith('account-'))id='default';
  if(Cloud.user)id="account-"+Cloud.user.id;
  const suffix=id==='default'?'':':'+id;
  function tag(book){
    book.profileId=id;
    for(const m of book.marks||[])m.profileId=id;
    return book;
  }
  const db=new Promise((resolve,reject)=>{
    const r=indexedDB.open('flwr-desk',2);
    r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('meta'))r.result.createObjectStore('meta');
      r.result.createObjectStore('profiles',{keyPath:'id'}).put({id:'default',name:'Default'})};
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
  async function op(name,mode,fn){
    const d=await db;
    return new Promise((resolve,reject)=>{
      const t=d.transaction(name,mode),req=fn(t.objectStore(name));
      t.oncomplete=()=>resolve(req.result);
      t.onabort=()=>reject(t.error);
    });
  }
  const get=k=>op('meta','readonly',s=>s.get(id+':'+k));
  const put=(k,v)=>op('meta','readwrite',s=>s.put(v,id+':'+k));
  return {id,suffix,tag,get,put,op};
}
