import{readFileSync,writeFileSync}from'node:fs';
import{randomBytes}from'node:crypto';
import{sql,secrets,save,sharedProjectKeys,ref}from'./deployment-context.mjs';
const conflicts=await sql("SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='rbrnvntg') AS schema, EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rbrnvntg_app') AS role, EXISTS(SELECT 1 FROM storage.buckets WHERE id='rbrnvntg-product-images') AS bucket");
if(Object.values(conflicts[0]).some(Boolean))throw new Error('Namespace conflict; no migration applied');
const pass=randomBytes(32).toString('hex');
const migration=readFileSync('supabase/migrations/20260930000000_rbrnvntg.sql','utf8').replace(/COMMIT;\s*$/,`ALTER ROLE rbrnvntg_app LOGIN PASSWORD '${pass}';\nCOMMIT;`);
await sql(migration,false);
Object.assign(secrets,sharedProjectKeys(),{DATABASE_URL:`postgresql://rbrnvntg_app.${ref}:${pass}@aws-1-eu-west-1.pooler.supabase.com:6543/postgres`,APP_URL:'https://vntgshop.vercel.app',RICH_MESSAGES:'auto'});save();
console.log('Migration committed; dedicated runtime credentials saved locally (ignored).');
console.log(JSON.stringify(await sql("SELECT rolname,rolsuper,rolinherit,rolbypassrls,rolcanlogin FROM pg_roles WHERE rolname='rbrnvntg_app'")));
console.log(JSON.stringify(await sql("SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname IN ('public','meowshop','trueyplug') AND (has_table_privilege('rbrnvntg_app',c.oid,'SELECT') OR has_table_privilege('rbrnvntg_app',c.oid,'INSERT') OR has_table_privilege('rbrnvntg_app',c.oid,'UPDATE') OR has_table_privilege('rbrnvntg_app',c.oid,'DELETE'))")));
console.log(JSON.stringify(await sql("SELECT id,public FROM storage.buckets WHERE id='rbrnvntg-product-images';")));

