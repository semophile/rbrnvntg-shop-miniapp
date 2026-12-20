import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {root} from './tooling.mjs';
const input=readFileSync(path.join(root,'spec/REQUIREMENTS.txt'),'utf8');
const ids=[...new Set([...input.matchAll(/^([A-Z]+-\d{3})\./gm)].map(m=>m[1]))];
const table=readFileSync(path.join(root,'spec/TRACEABILITY.md'),'utf8');
const statuses=new Set(['VERIFIED_EXTERNAL','VERIFIED_LOCAL','IMPLEMENTED_PENDING_EXTERNAL','PARTIAL_EXTERNAL','MANUAL_PENDING']);
const rows=new Map(table.split('\n').filter(l=>/^\| [A-Z]+-\d{3} /.test(l)).map(l=>{const p=l.split('|').map(v=>v.trim());return [p[1],p];}));
let failed=false;
for(const id of ids){const r=rows.get(id);if(!r||!r[2]||!statuses.has(r[3])){console.error('Missing evidence/status:',id);failed=true;}else if(process.argv.includes('--release')&&!['VERIFIED_LOCAL','VERIFIED_EXTERNAL'].includes(r[3])){console.error('Not release-verified:',id,r[3]);failed=true;}}
for(const file of ['spec/PRODUCT.md','spec/CONTRACTS.md','spec/TELEGRAM.md','spec/STATUS.md','design-system/kirka-store/MASTER.md'])if(!existsSync(path.join(root,file))){failed=true;console.error('Missing',file);}
console.log(`${ids.length} requirement IDs checked. This checks traceability presence, not the truth of test results.`);
process.exitCode=failed?1:0;
