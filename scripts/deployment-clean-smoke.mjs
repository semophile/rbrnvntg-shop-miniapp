import assert from 'node:assert/strict';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {PostgresDatabase} from '../.build/server/postgres.js';
import {secrets as s,sql} from './deployment-context.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const db=new PostgresDatabase(s.DATABASE_URL),client=createClient(s.SUPABASE_URL,s.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const main=read('.env.smoke-product.json'),imported=read('.env.smoke-import.json');
const result={productsDeleted:0,objectsDeleted:0,syntheticUpdatesDeleted:0};
try {
 for(const id of [main.productId,imported.productId]) {
  const product=await db.prepare('SELECT title,slug FROM products WHERE id=?').bind(id).first();
  if(!product)continue;
  assert.ok(product.slug?.startsWith('deployment-smoke-') || product.title==='Smoke import manual edit','Unexpected disposable product');
  const assets=(await db.prepare('SELECT provider,provider_file_id FROM assets WHERE product_id=?').bind(id).all()).results;
  for(const asset of assets){assert.equal(asset.provider,'supabase');const {error}=await client.storage.from('rbrnvntg-product-images').remove([asset.provider_file_id]);if(error)throw new Error('Exact smoke object removal failed');result.objectsDeleted++;}
  for(const table of ['product_images','forwarded_photos','upload_intents','forwarded_posts','forwarded_notifications','telegram_album_groups','assets','products']) {
   const column=table==='products'?'id':'product_id';await db.prepare(`DELETE FROM ${table} WHERE ${column}=?`).bind(id).run();
  }
  result.productsDeleted++;
 }
 await db.prepare('DELETE FROM categories WHERE id=?').bind(main.categoryId).run();
 const ids=new Set(imported.ids);
 if(existsSync('.env.smoke-import-partial.json'))for(const id of read('.env.smoke-import-partial.json').ids)ids.add(id);
 for(const id of ids){assert.ok(id>=4000000000000);await db.prepare('DELETE FROM telegram_updates WHERE update_id=?').bind(id).run();result.syntheticUpdatesDeleted++;}
 const grants=(await db.prepare("SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ($$public$$,$$meowshop$$,$$trueyplug$$) AND c.relkind IN ($$r$$,$$p$$) AND (has_table_privilege(c.oid,$$SELECT$$) OR has_table_privilege(c.oid,$$INSERT$$) OR has_table_privilege(c.oid,$$UPDATE$$) OR has_table_privilege(c.oid,$$DELETE$$))").all()).results;assert.equal(grants.length,0);result.foreignTableGrants=0;
 const tg=async method=>{const r=await fetch('https://api.telegram.org/bot'+s.BOT_TOKEN+'/'+method);const j=await r.json();assert.ok(j.ok);return j.result};
 const me=await tg('getMe'),webhook=await tg('getWebhookInfo');assert.equal(me.has_main_web_app,true);assert.equal(webhook.pending_update_count,0);assert.equal(webhook.url,s.APP_URL+'/api/telegram/webhook');
 result.mainMiniApp=true;result.webhookPending=webhook.pending_update_count;result.webhookDeliveryError=Boolean(webhook.last_error_message);result.remainingProducts=(await db.prepare('SELECT count(*) AS count FROM products').first()).count;
 result.nativeUpdates=(await db.prepare('SELECT update_id,state FROM telegram_updates WHERE update_id<4000000000000').all()).results;
 writeFileSync('artifacts/production/cleanup.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(e){console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1}finally{setTimeout(()=>process.exit(process.exitCode??0),0)}
