const Folder=(()=>{
  function merge(local,remote){
    const rows=new Map(local.map(e=>[e.id,e])),conflicts=[];
    for(const incoming of remote){
      const old=rows.get(incoming.id);
      if(!old){rows.set(incoming.id,incoming);continue}
      const newer=(incoming.updatedAt||0)>(old.updatedAt||0);
      if(old.content!==incoming.content||old.title!==incoming.title)conflicts.push(newer?old:incoming);
      if(newer)rows.set(incoming.id,incoming);
    }
    return {entries:[...rows.values()],conflicts};
  }
  async function write(dir,name,data){
    const file=await dir.getFileHandle(name,{create:true});
    const stream=await file.createWritable();
    try{await stream.write(data);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
  }
  async function run(dir,key,local,validate,apply,pass){
    let remote=[];
    try{
      const handle=await dir.getFileHandle('flwr.json');
      const text=await (await handle.getFile()).text();
      const payload=await Vault.read(key,text,'folder',pass);
      if(!validate(payload.entries))throw Error('Invalid folder snapshot');
      remote=payload.entries;
    }catch(e){if(e.name!=='NotFoundError')throw e}
    const {entries,conflicts}=merge(local,remote);
    const changes=entries.filter(e=>!remote.some(r=>r.id===e.id&&r.updatedAt===e.updatedAt&&r.content===e.content&&r.title===e.title));
    if(changes.length||conflicts.length){
      const log=await dir.getDirectoryHandle('flwr-changes',{create:true});
      await write(log,Date.now()+'-'+crypto.randomUUID()+'.json',await Vault.seal(key,{changes,conflicts},'delta'));
    }
    await apply(entries);
    await write(dir,'flwr.json',await Vault.seal(key,{entries},'folder'));
    return conflicts.length;
  }
  return {merge,run};
})();
