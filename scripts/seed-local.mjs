// Local-only seed: never accepts --remote, never reads production secrets.
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {root,runTool} from './tooling.mjs';
if(process.argv.some(v=>/remote|prod/i.test(v)&&v!==process.argv[1]))throw new Error('This script is local only');
const dir=path.join(root,'.workerd-test');mkdirSync(dir,{recursive:true});
const rows=[['11111111-1111-4111-8111-111111111111','local-denim','LOCAL DEMO / DENIM','IN_STOCK','PUBLISHED'],['22222222-2222-4222-8222-222222222222','local-sold','LOCAL DEMO / SOLD','SOLD','PUBLISHED'],['33333333-3333-4333-8333-333333333333','local-draft','LOCAL DEMO / DRAFT','IN_STOCK','DRAFT']];
const sql=rows.map(([id,slug,title,status,publication],i)=>`INSERT INTO products(id,slug,title,description,price_minor,size,status,publication,sort_order,search_text,created_at,updated_at) VALUES('${id}','${slug}','${title}','Local test item, not shop content.',125050,'M','${status}','${publication}',${i},'${title.toLowerCase()}',0,0) ON CONFLICT(id) DO NOTHING;`).join('\n');
writeFileSync(path.join(dir,'seed.sql'),sql);
runTool('wrangler',['d1','execute','rbrnvntg-local','--local','--file',path.join(dir,'seed.sql')]);
console.log('Local demo data inserted; existing IDs were not overwritten. No remote database accessed.');
