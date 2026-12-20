import test from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '../.build/worker/catalog.js';
import {TelegramImporter,parseProductPost} from '../.build/telegram/importer.js';
import {webhook} from '../.build/telegram/bot.js';
import {SqliteDatabase} from './support/sqlite.mjs';
import {FakeMedia,environment,png,NOW} from './support/fixtures.mjs';

const channel='-100123';
function post(id,overrides={}){return {message_id:id,date:1700000000,chat:{id:Number(channel),type:'channel'},photo:[{file_id:`telegram-file-${id}`,width:600,height:800}],caption:'майка christian dior\n❝ не оригинал ❞\nразмер xs\nцена 1800\nналичие кирка стора\nза покупкой @kirkaStr\n#майки #винтаж',...overrides};}
function request(url){
  const value=String(url);
  if(value.includes('/bot') && value.endsWith('/getFile')) return Promise.resolve(new Response(JSON.stringify({ok:true,result:{file_path:'photos/original.png'}}),{headers:{'content-type':'application/json'}}));
  if(value.includes('/file/bot')) return Promise.resolve(new Response(png,{status:200,headers:{'content-length':String(png.length)}}));
  throw new Error(`Unexpected request ${value}`);
}
function setup(){const db=new SqliteDatabase(),media=new FakeMedia(),env={...environment(db),SOURCE_CHANNEL_ID:channel};return {db,media,env,importer:new TelegramImporter(db,media,env,request,NOW),catalog:new Catalog(db,media,NOW)};}
function editable(product,overrides={}){return {id:product.id,slug:product.slug,title:product.title,description:product.description,priceMinor:product.priceMinor,categoryId:product.categoryId,size:product.size,sizeOptions:product.sizeOptions,brand:product.brand,condition:product.condition,status:product.status,publication:product.publication,sortOrder:product.sortOrder,revision:product.revision,...overrides};}

test('IMPORT parser handles tolerant Russian fields, hashtags and service lines',()=>{
  const parsed=parseProductPost(post(1));
  assert.equal(parsed.title,'майка christian dior');
  assert.equal(parsed.size,'XS');
  assert.equal(parsed.priceMinor,180000);
  assert.equal(parsed.description,'не оригинал');
  assert.deepEqual(parsed.hashtags,['майки','винтаж']);
  assert.equal(parsed.isProduct,true);
  assert.equal(parseProductPost(post(2,{caption:'Редкая вещь #dior #винтаж'})).title,'Редкая вещь');
});

test('IMPORT parser accepts labelled and bare ruble price formats',()=>{
  for(const [caption,minor] of [['1800₽',180000],['1 800 ₽',180000],['1800 руб',180000],['1800 рублей',180000],['цена 1800',180000],['цена: 1800',180000],['цена 1 800₽',180000]]){
    const parsed=parseProductPost(post(3,{caption}));
    assert.equal(parsed.priceMinor,minor,caption);
    assert.equal(parsed.isProduct,true,caption);
  }
});

test('IMPORT creates one available product, maps known category and retains unknown hashtags',async t=>{
  const {db,media,env,importer,catalog}=setup();t.after(()=>db.close());
  await db.prepare("INSERT INTO categories(id,title,sort_order) VALUES('tops','Топы',0)").run();
  const result=await importer.process(post(1));
  assert.equal(result.imported,true);
  const product=await catalog.detail('majka-christian-dior-1');
  assert.equal(product.status,'IN_STOCK');
  assert.equal(product.categoryId,'tops');
  assert.equal(product.images.length,1);
  assert.equal(db.raw.prepare('SELECT telegram_hashtags FROM products WHERE id=?').get(product.id).telegram_hashtags,'["майки","винтаж"]');
  assert.equal(media.files.size,1);
  const stored=db.raw.prepare('SELECT provider_file_id,file_path FROM assets').get();
  assert.match(stored.file_path,/^\/kirka\//);
  assert.doesNotMatch(stored.file_path,/api\.telegram\.org|\/file\/bot/);
  assert.ok(stored.provider_file_id);
  assert.equal((await catalog.list(new URLSearchParams())).products.length,1);
  assert.equal((await catalog.list(new URLSearchParams('view=catalog'))).products.length,1);
  assert.equal(env.SOURCE_CHANNEL_ID,channel);
});

test('IMPORT ignores posts when source whitelist is empty',async t=>{
  const db=new SqliteDatabase(),media=new FakeMedia(),env={...environment(db),SOURCE_CHANNEL_ID:''};t.after(()=>db.close());
  const importer=new TelegramImporter(db,media,env,()=>{throw new Error('network must not be called');},NOW);
  assert.deepEqual(await importer.process(post(29)),{imported:false,ignored:true});
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM products').get().n,0);
});

test('IMPORT album, duplicate delivery and duplicate photo stay idempotent',async t=>{
  const {db,media,importer,catalog}=setup();t.after(()=>db.close());
  const first=post(10,{media_group_id:'album-1'}), second=post(11,{media_group_id:'album-1',caption:undefined,photo:[{file_id:'telegram-file-11',width:600,height:800}]});
  await importer.process(first);
  await importer.process(second);
  await importer.process(first);
  await importer.process(second);
  const product=await catalog.detail('majka-christian-dior-10');
  assert.equal(product.images.length,2);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM products').get().n,1);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM assets').get().n,2);
  assert.equal(media.files.size,2);
});

test('IMPORT out-of-order album waits for a qualifying caption and then attaches pending photos',async t=>{
  const {db,importer,catalog}=setup();t.after(()=>db.close());
  await importer.process(post(20,{media_group_id:'album-2',caption:undefined,photo:[{file_id:'telegram-file-20',width:600,height:800}]}));
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM products').get().n,0);
  await importer.process(post(21,{media_group_id:'album-2'}));
  const product=await catalog.detail('majka-christian-dior-21');
  assert.equal(product.images.length,2);
});

test('IMPORT edited sold marker changes status once and ignores another channel',async t=>{
  const {db,importer,catalog}=setup();t.after(()=>db.close());
  await importer.process(post(30));
  await importer.process(post(30,{caption:'майка christian dior\nразмер xs\nцена 1800\n#продано'}),true);
  const sold=await catalog.detail('majka-christian-dior-30');
  assert.equal(sold.status,'SOLD');
  assert.equal((await catalog.list(new URLSearchParams())).products.length,0);
  assert.equal((await catalog.list(new URLSearchParams('view=catalog'))).products.length,1);
  await importer.process(post(30,{chat:{id:-100999,type:'channel'}}));
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM products').get().n,1);
  await importer.process(post(30,{caption:'майка christian dior\nразмер xs\nцена 1800'}),true);
  assert.equal((await catalog.detail('majka-christian-dior-30')).status,'SOLD');
  const sticky=await catalog.detail('majka-christian-dior-30');
  await catalog.setStatus(sticky.id,'IN_STOCK',sticky.revision);
  await importer.process(post(30,{caption:'майка christian dior\nразмер xs\nцена 1800\nобновлено'}),true);
  assert.equal((await catalog.detail('majka-christian-dior-30')).status,'IN_STOCK');
});

test('IMPORT preserves admin fields while syncing untouched fields independently',async t=>{
  const {db,importer,catalog}=setup();t.after(()=>db.close());
  await db.prepare("INSERT INTO categories(id,title,sort_order) VALUES('tops','Топы',0),('tshirts','Футболки',1)").run();
  await importer.process(post(31));
  await db.prepare("UPDATE products SET telegram_sync_state='{}'").run();
  const original=await catalog.detail('majka-christian-dior-31',true);
  await catalog.update(original.id,editable(original,{title:'Название администратора',priceMinor:990000}));
  await importer.process(post(31,{caption:'Новое название из Telegram\nновое описание\nразмер m\nцена 2 400 ₽\n#футболки'}),true);
  const updated=await catalog.detail(original.id,true,true);
  assert.equal(updated.title,'Название администратора');
  assert.equal(updated.priceMinor,990000);
  assert.equal(updated.description,'новое описание');
  assert.equal(updated.size,'M');
  assert.equal(updated.categoryId,'tshirts');
});

test('IMPORT edited photo replaces stale Telegram asset and preserves admin images',async t=>{
  const {db,media,importer,catalog}=setup();t.after(()=>db.close());
  await importer.process(post(32));
  const product=await catalog.detail('majka-christian-dior-32',true);
  await db.prepare('INSERT INTO assets(id,product_id,provider,provider_file_id,file_path,width,height,size,mime,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind('manual-asset',product.id,'fake','manual-provider',`/kirka/${product.id}/manual.png`,600,800,png.length,'image/png',NOW).run();
  await db.prepare('INSERT INTO product_images(product_id,asset_id,sort_order,alt) VALUES(?,?,?,?)').bind(product.id,'manual-asset',1,'manual').run();
  await importer.process(post(32,{photo:[{file_id:'telegram-file-32-replacement',width:600,height:800}]}),true);
  const images=db.raw.prepare('SELECT a.id,a.telegram_file_id FROM product_images pi JOIN assets a ON a.id=pi.asset_id WHERE pi.product_id=? ORDER BY pi.sort_order,a.id').all(product.id);
  assert.equal(images.length,2);
  assert.ok(images.some(image=>image.id==='manual-asset'&&image.telegram_file_id===null));
  assert.ok(images.some(image=>image.telegram_file_id==='telegram-file-32-replacement'));
  assert.equal(images[0].telegram_file_id,'telegram-file-32-replacement');
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM assets WHERE telegram_file_id='telegram-file-32'").get().n,0);
  assert.deepEqual(media.deleted,['file1']);
});

test('IMPORT webhook ignores channel updates even with configured source',async t=>{
  const {db,media,env,catalog}=setup();t.after(()=>db.close());
  const makeRequest=(update)=>new Request('https://kirka.example/api/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)});
  const first=post(40);
  const response=await webhook(makeRequest({update_id:40,channel_post:first}),env,async()=>({}),request,NOW,media);
  assert.equal(response.ok,true);
  assert.equal((await catalog.list(new URLSearchParams())).products.length,0);
  await webhook(makeRequest({update_id:41,edited_channel_post:post(40,{caption:'майка christian dior\nразмер xs\nцена 1800\n#продано'})}),env,async()=>({}),request,NOW,media);
  assert.equal((await catalog.list(new URLSearchParams('view=catalog'))).products.length,0);
});
