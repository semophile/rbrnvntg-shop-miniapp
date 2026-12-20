import {readFileSync,writeFileSync} from 'node:fs';
const local='.env.deployment-secrets.json';
export const secrets=JSON.parse(readFileSync(local,'utf8').replace(/^\uFEFF/,''));
const managementSecrets=JSON.parse(readFileSync('.env.management.json','utf8').replace(/^\uFEFF/,''));
function setting(name){return process.env[name]??managementSecrets[name];}
export const ref=managementSecrets.SUPABASE_PROJECT_REF;
export async function management(path,body){const r=await fetch('https://api.supabase.com/v1/projects/'+ref+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+setting('SUPABASE_ACCESS_TOKEN'),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(45000)});const data=await r.json();if(!r.ok)throw new Error('Supabase management HTTP '+r.status+' '+JSON.stringify(data).slice(0,220));return data;}
export async function sql(query,readOnly=true){return management('/database/query',{query,read_only:readOnly});}
export function save(){writeFileSync(local,JSON.stringify(secrets,null,2));}
export function sharedProjectKeys(){return {SUPABASE_URL:secrets.SUPABASE_URL,SUPABASE_ANON_KEY:secrets.SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:secrets.SUPABASE_SERVICE_ROLE_KEY};}
