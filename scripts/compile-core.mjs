import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
const bin=existsSync('node_modules/typescript/bin/tsc')?'node_modules/typescript/bin/tsc':null;
const result=spawnSync(bin?process.execPath:'tsc', [...(bin?[bin]:[]),'-p','tsconfig.core.json'],{stdio:'inherit',shell:false});
if(result.error)throw result.error;
if(result.status===0)copyFileSync('certs/supabase-prod-ca-2021.crt','.build/server/supabase-prod-ca-2021.crt');
process.exit(result.status??1);
