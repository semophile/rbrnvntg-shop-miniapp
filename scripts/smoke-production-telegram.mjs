import assert from 'node:assert/strict';
import{readFileSync,writeFileSync}from'node:fs';
import{PostgresDatabase}from'../.build/server/postgres.js';
const s=JSON.parse(readFileSync('.env.deployment-secrets.json','utf8').replace(/^\uFEFF/,'')),db=new PostgresDatabase(s.DATABASE_URL),admin=Number(s.ADMIN_TELEGRAM_IDS);const ids=[],messages=[];
async function telegram(method,body){let r;try{r=await fetch('https://api.telegram.org/bot'+s.BOT_TOKEN+'/'+method,{method:'POST',...(body instanceof FormData?{body}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)}),signal:AbortSignal.timeout(40000)})}catch{throw new Error('Telegram transport failed')};const j=await r.json();if(!j.ok)throw new Error('Telegram '+method+' rejected '+j.error_code);return j.result;}
async function hook(update,secret=s.TELEGRAM_WEBHOOK_SECRET){const r=await fetch(s.APP_URL+'/api/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify(update),signal:AbortSignal.timeout(55000)});const j=await r.json();return{status:r.status,j};}
try{
 const native=(await db.prepare('SELECT update_id,state FROM telegram_updates WHERE update_id<4000000000000').all()).results;
 for(const [i,command]of['start','catalog','help','admin'].entries()){const update_id=4000000000000+Date.now()+i;ids.push(update_id);const u={update_id,message:{message_id:update_id,date:Math.floor(Date.now()/1000),chat:{id:admin,type:'private'},from:{id:admin},text:'/'+command}};assert.equal((await hook(u)).status,200);assert.equal((await hook(u)).status,200);assert.equal((await db.prepare('SELECT state FROM telegram_updates WHERE update_id=?').bind(update_id).first()).state,'SENT');}
 assert.equal((await hook({update_id:4000000000001},'invalid')).status,401);
 const form=new FormData();form.set('chat_id',String(admin));form.set('media',JSON.stringify([{type:'photo',media:'attach://photo1',caption:'DEPLOYMENT SMOKE IMPORT\nЦена: 1234 руб\nРазмер: M'},{type:'photo',media:'attach://photo2'}]));form.set('photo1',new Blob([readFileSync('public/brand/hero.png')],{type:'image/png'}),'hero.png');form.set('photo2',new Blob([readFileSync('public/brand/reviews.png')],{type:'image/png'}),'reviews.png');
 const album=await telegram('sendMediaGroup',form);messages.push(...album.map(m=>m.message_id));
 const forwards=album.map((m,i)=>({update_id:4000000000000+Date.now()+100+i,message:{...m,message_id:m.message_id+1000000000,from:{id:admin},chat:{id:admin,type:'private'},forward_origin:{type:'user',date:m.date,sender_user:{id:8867020497,is_bot:true,first_name:'rbrnvntg',username:'rbrnvntgbot'}}}}));
 ids.push(...forwards.map(u=>u.update_id));
 const responses=await Promise.all(forwards.map(u=>hook(u)));for(const r of responses){assert.equal(r.status,200,JSON.stringify(r.j));assert.ok(r.j.productId);}
 const productId=responses[0].j.productId;assert.equal(responses[1].j.productId,productId);
 const product=await db.prepare('SELECT * FROM products WHERE id=?').bind(productId).first();assert.equal(product.publication,'DRAFT');assert.equal((await db.prepare('SELECT count(*) AS count FROM product_images WHERE product_id=?').bind(productId).first()).count,2);
 await db.prepare("UPDATE products SET title='Smoke import manual edit',status='SOLD',revision=revision+1 WHERE id=?").bind(productId).run();
 for(const u of forwards){const r=await hook(u);assert.equal(r.status,200);assert.equal(r.j.productId,productId)}
 const after=await db.prepare('SELECT title,status,publication FROM products WHERE id=?').bind(productId).first();assert.equal(after.title,'Smoke import manual edit');assert.equal(after.status,'SOLD');assert.equal(after.publication,'DRAFT');assert.equal((await db.prepare('SELECT count(*) AS count FROM product_images WHERE product_id=?').bind(productId).first()).count,2);
 writeFileSync('.env.smoke-import.json',JSON.stringify({productId,ids,messages}));
 const result={ok:true,nativeTelegramUpdate:native,commandDelivery:'start/catalog/help/admin SENT, duplicate suppressed',webhookWrongSecret:401,import:'real Telegram photo album + synthetic forwarded envelopes: one DRAFT, 2 photos, duplicate/manual edits protected'};writeFileSync('artifacts/production/telegram-smoke.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(e){writeFileSync('.env.smoke-import-partial.json',JSON.stringify({ids,messages}));console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1}finally{setTimeout(()=>process.exit(process.exitCode??0),0)}
