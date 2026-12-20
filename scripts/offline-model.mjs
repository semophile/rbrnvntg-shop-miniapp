// LOCAL ONLY SQL/browser verification server. Never included in Worker deployment.
import {createInterface} from 'node:readline';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {SqliteDatabase} from '../tests/support/sqlite.mjs';
import {FakeMedia,environment,initData,product} from '../tests/support/fixtures.mjs';
import {Catalog} from '../.build/worker/catalog.js';
import {handle} from '../.build/worker/index.js';
const origin='https://kirka.preview';
const db=new SqliteDatabase(),media=new FakeMedia(),env={...environment(db),APP_URL:origin},c=new Catalog(db,media);
const fixturePath=path.resolve('tests/fixtures');
const category=crypto.randomUUID();await c.saveCategory(category,'\u041a\u0443\u0440\u0442\u043a\u0438',0,0,true);
const names=['\u041a\u0443\u0440\u0442\u043a\u0430 \u0438\u0437 \u043f\u043b\u043e\u0442\u043d\u043e\u0433\u043e \u0434\u0435\u043d\u0438\u043c\u0430','\u0424\u0430\u043a\u0442\u0443\u0440\u043d\u044b\u0439 \u0441\u0432\u0438\u0442\u0435\u0440','\u0412\u0438\u043d\u0442\u0430\u0436\u043d\u044b\u0439 \u0431\u043e\u043c\u0431\u0435\u0440','\u0420\u0443\u0431\u0430\u0448\u043a\u0430 \u0432 \u043a\u043b\u0435\u0442\u043a\u0443','\u0414\u0436\u0438\u043d\u0441\u044b \u043f\u0440\u044f\u043c\u043e\u0433\u043e \u043a\u0440\u043e\u044f','\u041a\u0443\u0440\u0442\u043a\u0430 \u0438\u0437 \u0437\u0430\u043c\u0448\u0438'];
for(let i=0;i<names.length;i++){
 const p=await c.create(product({slug:`demo-item-${i+1}`,title:names[i],brand:['ARCHIVE','KNITWEAR','VINTAGE','COTTON','DENIM','SUEDE'][i],priceMinor:[790000,450000,1290000,380000,650000,990000][i],categoryId:i%2===0?category:null,status:i===2||i===4?'SOLD':'IN_STOCK',description:'\u041b\u043e\u043a\u0430\u043b\u044c\u043d\u044b\u0439 \u0442\u0435\u0441\u0442\u043e\u0432\u044b\u0439 \u0442\u043e\u0432\u0430\u0440. \u041d\u0435 \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u043c\u0430\u0433\u0430\u0437\u0438\u043d\u0430.\n\u0420\u0430\u0437\u043c\u0435\u0440 \u0438 \u0434\u0435\u0442\u0430\u043b\u0438 \u043c\u043e\u0436\u043d\u043e \u0443\u0442\u043e\u0447\u043d\u0438\u0442\u044c \u0443 \u043f\u0440\u043e\u0434\u0430\u0432\u0446\u0430.',condition:'\u0425\u043e\u0440\u043e\u0448\u0435\u0435',sortOrder:i}));
 for(let n=0;n<2;n++){const id=crypto.randomUUID(),fileName=`garment-${i+1}.png`,filePath=`/kirka/${p.id}/${id}.png`;
 media.files.set(`seed${i}_${n}`,{provider:'fake',providerFileId:`seed${i}_${n}`,filePath,size:1000,mime:'image/png',width:600,height:800,isPrivate:true,fixture:fileName});
 db.raw.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,p.id,'fake',`seed${i}_${n}`,filePath,600,800,1000,'image/png',Date.now());db.raw.prepare('INSERT INTO product_images VALUES(?,?,?,?)').run(p.id,id,n,names[i]);}
}

media.delivery=async(image)=>{const stored=[...media.files.values()].find(v=>v.filePath===image.filePath);if(!stored)throw new Error('Missing fixture');const bytes=stored.bytes??readFileSync(path.join(fixturePath,stored.fixture));return `data:${stored.mime};base64,${Buffer.from(bytes).toString('base64')}`;};
console.log(JSON.stringify({ready:true,auth:await initData(101,Date.now())}));
const lines=createInterface({input:process.stdin});
for await(const line of lines){try{const p=JSON.parse(line);const response=await handle(new Request(origin+p.path,{method:p.method??'GET',headers:p.headers??{},...(p.body?{body:Buffer.from(p.body,'base64')}:{})}),env,{media});console.log(JSON.stringify({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()}));}catch(e){console.log(JSON.stringify({status:500,body:JSON.stringify({error:{message:String(e)}})}));}}
