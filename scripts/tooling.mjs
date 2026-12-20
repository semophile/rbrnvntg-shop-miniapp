import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function bin(name){
 const dir=path.join(root,'node_modules',name),manifest=path.join(dir,'package.json');
 if(!existsSync(manifest))throw new Error(`BLOCKED: ${name} is not installed. Run npm install in a network-enabled development environment.`);
 const p=JSON.parse(readFileSync(manifest,'utf8')),entry=typeof p.bin==='string'?p.bin:p.bin?.[name==='typescript'?'tsc':name];
 if(!entry)throw new Error(`Missing executable in ${name}`);
 return path.resolve(dir,entry);
}
export function runTool(name,args,extra={}){
 const r=spawnSync(process.execPath,[bin(name),...args],{cwd:root,stdio:'inherit',...extra});
 if(r.error)throw r.error;if(r.status!==0)throw new Error(`${name} exited ${r.status}`);
}
export function requireConfirmation(){if(!process.argv.includes('--confirm-remote'))throw new Error('External changes require an explicit --confirm-remote flag. No external request was made.');}
export function required(name){const value=process.env[name]?.trim();if(!value)throw new Error(`Missing ${name}`);return value;}
