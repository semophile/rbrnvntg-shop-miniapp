// Explicit owner-operated remote operations. This script is never called by tests or builds.
import {readFileSync} from 'node:fs';
import {requireConfirmation,root,runTool} from './tooling.mjs';
import path from 'node:path';
try{
 requireConfirmation();
 const action=process.argv[2],config=JSON.parse(readFileSync(path.join(root,'wrangler.jsonc'),'utf8'));
 if(!config.d1_databases[0]?.database_id||config.d1_databases[0].database_id.startsWith('00000000'))throw new Error('Replace the D1 placeholder with the actual owner-created database ID first.');
 if(!config.vars.APP_URL?.startsWith('https://')||config.vars.APP_URL.includes('replace-with'))throw new Error('Set the actual HTTPS APP_URL first.');
 if(action==='migrate')runTool('wrangler',['d1','migrations','apply',config.d1_databases[0].database_name,'--remote']);
 else if(action==='deploy'){runTool('typescript',['--noEmit']);runTool('vite',['build']);runTool('wrangler',['deploy']);}
 else throw new Error('Expected migrate or deploy');
}catch(e){console.error(e.message);process.exitCode=1;}
