const JournalMD=(()=>{
  function write(entries){
    return entries.map(({content,dateISO,...fields})=>'---\n'+YAML.stringify({...fields,date:dateISO,flwrBodyLength:content.length})+'---\n'+content).join('\n\n');
  }
  function parse(input){
    const rows=[];
    let s=input.replace(/^\uFEFF/,'');
    do{
      const m=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(s);
      const meta=m?YAML.parse(m[1],{maxAliasCount:0}):{};
      const {date,flwrBodyLength:n,...other}=meta;
      const body=s.slice(m?.[0].length||0);
      if(n!==undefined&&(!Number.isSafeInteger(n)||n<0||n>body.length))throw Error('Incomplete Markdown archive');
      const item={id:crypto.randomUUID(),starred:false,title:'',...other,dateISO:String(date??new Date().toISOString().slice(0,10)),content:body.slice(0,n)};
      if(item.tags!==undefined&&!Array.isArray(item.tags))item.tags=String(item.tags).split(',').map(t=>t.trim());
      rows.push(item);
      s=n===undefined?'':body.slice(n);
      if(s&&!s.startsWith('\n\n---\n'))throw Error('Invalid archive boundary');
      s=s.slice(2);
    }while(s);
    return rows;
  }
  return {parse,write};
})();
