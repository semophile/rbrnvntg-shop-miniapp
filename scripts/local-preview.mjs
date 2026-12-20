// LOCAL ONLY SQL/browser verification server. Never included in Worker deployment.
import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {SqliteDatabase} from '../tests/support/sqlite.mjs';
import {FakeMedia,environment,initData,product} from '../tests/support/fixtures.mjs';
import {Catalog} from '../.build/worker/catalog.js';
import {handle} from '../.build/worker/index.js';
const port=Number(process.env.PORT??4173),origin=`http://127.0.0.1:${port}`;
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
const root=path.resolve('.preview');const mime={'.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.html':'text/html'};
const server=createServer(async(req,res)=>{try{
 if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host)){res.writeHead(403);res.end();return;}
 const url=new URL(req.url,origin);
 if(url.pathname==='/__local/telegram.js'){
 const admin=new URL(req.headers.referer||origin).searchParams.get('localadmin')==='1';const raw=admin?await initData(101,Date.now()):'';
 res.setHeader('content-type','text/javascript');res.end(`window.__PREVIEW_ONLY__=true;${admin?`window.Telegram={WebApp:{initData:${JSON.stringify(raw)},version:'10.3',platform:'web',colorScheme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light',themeParams:{},isVersionAtLeast:()=>true,ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},onEvent(){},offEvent(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}},openTelegramLink(url){window.__lastTelegramLink=url}}};`:''}`);return;
 }
 if(url.pathname.startsWith('/__fixture_media/')){const name=decodeURIComponent(url.pathname.split('/').pop()),image=[...media.files.values()].find(x=>x.filePath.endsWith('/'+name));if(!image){res.writeHead(404);res.end();return;}res.setHeader('content-type',image.mime);res.end(image.bytes??readFileSync(path.join(fixturePath,image.fixture)));return;}
 if(url.pathname.startsWith('/api/')){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8500000){res.writeHead(413);res.end();return;}chunks.push(chunk);}const body=Buffer.concat(chunks);const request=new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{}),duplex:'half'});const response=await handle(request,env,{media});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;}
 let requested=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(!requested.startsWith(root+path.sep))requested=path.join(root,'index.html');if(!existsSync(requested)||!path.extname(requested))requested=path.join(root,'index.html');res.setHeader('content-type',mime[path.extname(requested)]??'application/octet-stream');res.end(readFileSync(requested));
 }catch(e){res.writeHead(500,{'content-type':'text/plain'});res.end(String(e));}});
server.listen(port,'127.0.0.1',()=>console.log(`LOCAL ONLY preview ${origin}; admin ${origin}/admin?localadmin=1; Node SQLite, not workerd.`));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
