const Vault=(()=>{
  const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
  function base(bytes){
    const a=new Uint8Array(bytes),parts=[];
    for(let i=0;i<a.length;i+=24576)parts.push(btoa(String.fromCharCode(...a.subarray(i,i+24576))));
    return parts.join('');
  }
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const random=n=>base(crypto.getRandomValues(new Uint8Array(n)));
  async function create(pass,salt=random(16)){
    if(!pass||bytes(salt).length!==16)throw Error('Invalid input');
    const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes(salt)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    return {salt,key};
  }
  const params=(iv,purpose)=>({name:'AES-GCM',iv:bytes(iv),additionalData:enc.encode('flwr:v1:'+purpose)});
  async function seal(v,value,purpose='entries'){
    const iv=random(12);
    const cipher=await crypto.subtle.encrypt(params(iv,purpose),v.key,enc.encode(JSON.stringify(value)));
    return JSON.stringify({vault:1,salt:v.salt,iv,cipher:base(cipher)});
  }
  async function open(pass,raw,purpose='entries'){
    const data=JSON.parse(raw);
    if(data.vault!==1||bytes(data.iv).length!==12)throw Error('Invalid encrypted file');
    const v=typeof pass==='string'?await create(pass,data.salt):pass;
    const plain=await crypto.subtle.decrypt(params(data.iv,purpose),v.key,bytes(data.cipher));
    return {v,value:JSON.parse(dec.decode(plain))};
  }
  async function read(key,text,purpose,pass){return (await open(JSON.parse(text).salt===key.salt?key:pass,text,purpose)).value}
  return {create,seal,open,read};
})();
