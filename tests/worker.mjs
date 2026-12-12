// Playwright transport: exercise the actual Worker and all migrations in memory.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {createInterface} from 'node:readline';
import worker from '../backend/src/index.js';

const db=new DatabaseSync(':memory:');
const migrations=new URL('../backend/migrations/',import.meta.url);
for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())
  db.exec(readFileSync(new URL(name,migrations),'utf8'));
const token=id=>id[0].repeat(64);
for(const id of ['alpha','beta']){
  db.prepare('INSERT INTO users(id,auth_subject,email) VALUES(?,?,?)').run(id,id,id+'@example.com');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
    createHash('sha256').update(token(id)).digest('hex'),id,Math.floor(Date.now()/1000)+600);
}
const env={DB:{prepare(sql){
  const stmt=db.prepare(sql);
  return {bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})})};
}}};
console.info=()=>{};
for await(const line of createInterface({input:process.stdin})){
  const {path,user,method,headers,body}=JSON.parse(line);
  const req=new Request('http://localhost/api/entries'+path,{method,body,
    headers:{...headers,origin:'http://localhost',cookie:user?'__Host-flwr_session='+token(user):''}});
  const response=await worker.fetch(req,env);
  console.log(JSON.stringify({status:response.status,json:await response.json()}));
}
