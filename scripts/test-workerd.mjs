// Genuine local Wrangler/workerd integration. Fails instead of skipping when unavailable.
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {root,bin,runTool} from './tooling.mjs';
import {initData,TOKEN} from '../tests/support/fixtures.mjs';
const directory=path.join(root,'.workerd-test/integration');
let child;
try{
 bin('wrangler'); // Do not create a fake passing report when the runtime is absent.
 rmSync(directory,{recursive:true,force:true});mkdirSync(directory,{recursive:true});
 const config=path.join(directory,'wrangler.json'),persist=path.join(directory,'state');
 writeFileSync(config,JSON.stringify({name:'kirka-local-integration',main:'../../src/worker/index.ts',compatibility_date:'2026-09-14',d1_databases:[{binding:'DB',database_name:'kirka-test',database_id:'00000000-0000-0000-0000-000000000001',migrations_dir:'../../migrations'}],vars:{APP_URL:'http://127.0.0.1:8799',BOT_TOKEN:TOKEN,ADMIN_TELEGRAM_IDS:'101'}},null,2));
 runTool('wrangler',['d1','migrations','apply','kirka-test','--local','--config',config,'--persist-to',persist]);
 child=spawn(process.execPath,[bin('wrangler'),'dev','--local','--config',config,'--persist-to',persist,'--ip','127.0.0.1','--port','8799'],{cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 let output='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>output+=v);
 const base='http://127.0.0.1:8799';let ready=false;
 for(let i=0;i<100;i++){if(child.exitCode!==null)throw new Error('workerd stopped: '+output.slice(-2000));try{const r=await fetch(base+'/api/store');if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,200));}
 if(!ready)throw new Error('workerd readiness timeout: '+output.slice(-2000));
 const auth='tma '+await initData(101,Date.now());
 async function req(url,method='GET',body,admin=false){return fetch(base+url,{method,headers:{'content-type':'application/json',...(admin?{authorization:auth}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 const template={id:randomUUID(),slug:'workerd-item',title:'Workerd test',description:'',priceMinor:10000,size:'M',sizeOptions:[],categoryId:null,condition:'',brand:'',status:'IN_STOCK',publication:'PUBLISHED',sortOrder:0,revision:0,images:[]};
 let r=await req('/api/admin/products','POST',template,true);assert.equal(r.status,201,await r.clone().text());let p=await r.json();
 r=await req('/api/products');assert.equal((await r.json()).products.length,1);
 const results=await Promise.all([req('/api/admin/products/'+p.id,'PUT',{...template,revision:p.revision,title:'A'},true),req('/api/admin/products/'+p.id,'PUT',{...template,revision:p.revision,title:'B'},true)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 p=await(await req('/api/products/'+p.slug)).json();r=await req('/api/admin/products/'+p.id+'/status','PUT',{revision:p.revision,status:'SOLD'},true);assert.equal(r.status,200);p=await r.json();
 assert.equal((await(await req('/api/products')).json()).products.length,0);assert.equal((await(await req('/api/products?view=catalog')).json()).products.length,1);
 assert.equal((await req('/api/admin/products/'+p.id,'PUT',{...p,publication:'DRAFT'},true)).status,200);assert.equal((await req('/api/products/'+p.slug)).status,404);
 assert.equal((await req('/api/admin/products')).status,401);assert.equal((await req('/api/does-not-exist')).status,404);
 console.log('PASS: genuine local workerd/D1 migrations, CRUD, revision race, SOLD, hidden detail, auth and API errors.');
 writeFileSync(path.join(directory,'result.json'),JSON.stringify({passed:true,checks:8,runtime:'actual local wrangler/workerd',at:new Date().toISOString()},null,2));
}catch(e){console.error(e.message);process.exitCode=1;}finally{child?.kill('SIGTERM');}
