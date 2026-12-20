import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {randomUUID,createHmac} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {createClient} from '@supabase/supabase-js';
const s=JSON.parse(readFileSync('.env.deployment-secrets.json','utf8').replace(/^\uFEFF/,'')),base=s.APP_URL,id=randomUUID(),slug='quick-delete-smoke-'+Date.now();
const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(s.ADMIN_TELEGRAM_IDS),first_name:'Smoke'})});const key=createHmac('sha256','WebAppData').update(s.BOT_TOKEN).digest();params.set('hash',createHmac('sha256',key).update([...params].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex'));const auth='tma '+params;
async function api(path,method='GET',body,status=200){const r=await fetch(base+path,{method,headers:{authorization:auth,origin:base,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const j=await r.json();assert.equal(r.status,status,j.error?.code);return j;}
const browser=await chromium.launch();let created=false,path;
try{
 let p=await api('/api/admin/products','POST',{id,slug,title:slug,description:'Disposable quick action test',priceMinor:1520000,categoryId:null,size:'40 × 30 cm',sizeOptions:[],brand:'',condition:'',status:'IN_STOCK',publication:'DRAFT',sortOrder:0,revision:0,images:[]},201);created=true;
 writeFileSync('.env.quick-delete-smoke.json',JSON.stringify({id,slug}));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=','base64');
 const prep=await api('/api/admin/uploads/prepare','POST',{productId:id,mime:'image/png',size:png.length},201),f=prep.authorization.fields;path=f.path;
 const client=createClient(s.SUPABASE_URL,s.SUPABASE_ANON_KEY,{auth:{persistSession:false}});const uploaded=await client.storage.from(f.bucket).uploadToSignedUrl(f.path,f.token,png,{contentType:'image/png'});assert.ifError(uploaded.error);
 p=await api('/api/admin/uploads/complete','POST',{intentId:prep.intentId,fileId:path});
p=await api('/api/admin/products/'+id,'PUT',{...p,publication:'PUBLISHED',images:p.images.map(i=>({id:i.id,alt:i.alt}))});
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.route('https://telegram.org/js/telegram-web-app.js',r=>r.fulfill({body:''}));
 await page.addInitScript(initData=>{const noop=()=>{};window.Telegram={WebApp:{initData,version:'9.0',platform:'tdesktop',colorScheme:'dark',themeParams:{},ready:noop,expand:noop,isVersionAtLeast:()=>true,setHeaderColor:noop,setBackgroundColor:noop,setBottomBarColor:noop,onEvent:noop,offEvent:noop,BackButton:{show:noop,hide:noop,onClick:noop,offClick:noop}}}},auth.slice(4));
 await page.goto(base+'/admin');
 const card=page.locator('.admin-product').filter({has:page.getByRole('heading',{name:slug,exact:true})});await expect(card).toBeVisible();await card.getByRole('button',{name:'Продано',exact:true}).click();await expect(card.locator('.badge.sold')).toBeVisible();
 mkdirSync('artifacts/production/screenshots',{recursive:true});await page.screenshot({path:'artifacts/production/screenshots/admin-quick-actions.png',fullPage:true});
 await card.getByRole('button',{name:'Удалить',exact:true}).click();await expect(card).toHaveCount(0);await api('/api/admin/products/'+id,'GET',null,404);await api('/api/products/'+slug,'GET',null,404);
 const service=createClient(s.SUPABASE_URL,s.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}}),download=await service.storage.from('rbrnvntg-product-images').download(path);assert.ok(download.error);
 const result={ok:true,checks:['synthetic signed admin session','quick SOLD directly from list','quick hard delete with real uploaded photo','admin/public detail404','Supabase object removed']};writeFileSync('artifacts/production/quick-actions-smoke.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{
 await browser.close();
 if(created){try{const check=await fetch(base+'/api/admin/products/'+id,{headers:{authorization:auth}});if(check.status!==404){assert.equal(check.status,200);const p=await check.json();await api('/api/admin/products/'+id+'?revision='+p.revision,'DELETE');}}catch{console.log('Smoke cleanup may need retry; exact ID stored locally');}}
}


