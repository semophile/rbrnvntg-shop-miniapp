import{sql}from'./deployment-context.mjs';
for(const q of ["SELECT nspname FROM pg_namespace WHERE nspname='rbrnvntg'","SELECT rolname,rolsuper,rolinherit,rolbypassrls FROM pg_roles WHERE rolname='rbrnvntg_app'","SELECT id,public FROM storage.buckets WHERE id='rbrnvntg-product-images'"]){console.log(JSON.stringify(await sql(q)));}
