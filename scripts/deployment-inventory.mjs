import {sql,management} from './deployment-context.mjs';
console.log(JSON.stringify(await sql(`SELECT nspname FROM pg_namespace WHERE nspname IN ('rbrnvntg','trueyplug','meowshop'); SELECT rolname FROM pg_roles WHERE rolname='rbrnvntg_app'; SELECT id,public FROM storage.buckets ORDER BY id;`)));
console.log(JSON.stringify(await sql(`SELECT n.nspname, count(*)::int AS tables FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname IN ('public','trueyplug','meowshop') GROUP BY n.nspname;`)));
try {const p=await management('/config/database/pooler'); console.log(JSON.stringify(p));}catch(e){console.log(e.message)}
