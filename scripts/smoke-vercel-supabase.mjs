import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHmac,randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {PostgresDatabase} from '../.build/server/postgres.js';
const s=JSON.parse(readFileSync('.env.deployment-secrets.json','utf8').replace(/^\uFEFF/,''));
const base=s.APP_URL, db=new PostgresDatabase(s.DATABASE_URL);
const results=[]; const paths=[]; const productId=randomUUID(),categoryId=randomUUID();
const slug='deployment-smoke-'+Date.now();
const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(s.ADMIN_TELEGRAM_IDS),first_name:'Deployment smoke'})});
const key=createHmac('sha256','WebAppData').update(s.BOT_TOKEN).digest();params.set('hash',createHmac('sha256',key).update([...params].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex'));
const auth='tma '+params; const client=createClient(s.SUPABASE_URL,s.SUPABASE_ANON_KEY,{auth:{persistSession:false}});
async function req(path,method='GET',body,expected=200,admin=true){const r=await fetch(base+path,{method,headers:{...(admin?{authorization:auth,origin:base}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(40000)});const j=await r.json();assert.equal(r.status,expected,`${method} ${path}: ${j.error?.code??''}`);return j;}
let product;
try{
 await req('/api/admin/me'); await req('/api/admin/me','GET',null,401,false); results.push('admin HMAC allow/anonymous reject');
 const store=await req('/api/store','GET',null,200,false);assert.equal(store.settings.managerUrl,'https://t.me/rebornvintage');
 await req('/api/admin/categories','POST',{id:categoryId,title:'Deployment smoke category',sortOrder:9999},201);
 const row={id:productId,slug,title:'Deployment smoke — временный товар',description:'Disposable deployment verification',priceMinor:123400,categoryId,size:'M',sizeOptions:['M','L'],brand:'SMOKE',condition:'Test',status:'IN_STOCK',publication:'DRAFT',sortOrder:9999,revision:0,images:[]};
 product=await req('/api/admin/products','POST',row,201); await req('/api/products/'+slug,'GET',null,404,false);results.push('category create, product create/DRAFT hidden');
 product=await req('/api/admin/products/'+productId,'PUT',{...product,title:'Deployment smoke edited',images:[]});
 await req('/api/admin/products/'+productId,'PUT',{...row,revision:0},409);results.push('edit and stale revision conflict');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=','base64');
 for(let i=0;i<2;i++){
  const prep=await req('/api/admin/uploads/prepare','POST',{productId,mime:'image/png',size:png.length},201);assert.equal(prep.mode,'direct');
  const fields=prep.authorization.fields;assert.equal(fields.bucket,'rbrnvntg-product-images');assert.ok(!JSON.stringify(prep).includes(s.SUPABASE_SERVICE_ROLE_KEY));paths.push(fields.path);
  const upload=await client.storage.from(fields.bucket).uploadToSignedUrl(fields.path,fields.token,png,{contentType:'image/png'});assert.ifError(upload.error);
  product=await req('/api/admin/uploads/complete','POST',{intentId:prep.intentId,fileId:fields.path});
 }
 assert.equal(product.images.length,2);results.push('2 photos: prepare -> anon signed upload -> complete -> asset attachment');
 product=await req('/api/admin/products/'+productId,'PUT',{...product,publication:'PUBLISHED',images:[...product.images].reverse().map((x,i)=>({id:x.id,alt:'Smoke '+i}))});
 const detail=await req('/api/products/'+slug,'GET',null,200,false);assert.equal(detail.images.length,2);
 for(const image of detail.images){const u=image.originalUrl??image.detailUrl??image.thumbnailUrl;const imageResult=await fetch(u);assert.equal(imageResult.status,200);assert.equal(imageResult.headers.get('content-type'),'image/png');}
 const privateResult=await fetch(s.SUPABASE_URL+'/storage/v1/object/public/rbrnvntg-product-images/'+paths[0]);assert.notEqual(privateResult.status,200);results.push('publish, reordered photos, private signed delivery/public denial');
 for(const query of [`view=available&q=Deployment&category=${categoryId}`,`view=available&sort=price-asc&minPrice=1000&maxPrice=1500&category=${categoryId}`,`view=available&size=M&category=${categoryId}`]){const list=await req('/api/products?'+query,'GET',null,200,false);assert.ok(list.products.some(p=>p.id===productId));}
 results.push('search, category, size, price and sort production filters');
 product=await req('/api/admin/products/'+productId+'/status','PUT',{status:'SOLD',revision:product.revision});
 const available=await req('/api/products?view=available&category='+categoryId,'GET',null,200,false);assert.equal(available.products.length,0);
 assert.equal((await req('/api/products/'+slug,'GET',null,200,false)).status,'SOLD');
 product=await req('/api/admin/products/'+productId+'/status','PUT',{status:'IN_STOCK',revision:product.revision});results.push('SOLD hidden from availability, readable detail, restored IN_STOCK');
 mkdirSync('artifacts/production',{recursive:true});writeFileSync('.env.smoke-product.json',JSON.stringify({productId,categoryId,slug,paths,auth}));
 writeFileSync('artifacts/production/api-smoke.json',JSON.stringify({ok:true,results,slug},null,2));
 console.log(JSON.stringify({ok:true,results,slug}));
}catch(error){console.log(JSON.stringify({ok:false,error:error.message,results,productId,categoryId,slug}));process.exitCode=1;}
