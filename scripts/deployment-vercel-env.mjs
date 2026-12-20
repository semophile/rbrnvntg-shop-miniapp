import{readFileSync}from'node:fs';
const credentials=JSON.parse(readFileSync('C:/Users/nozi/AppData/Roaming/com.vercel.cli/Data/auth.json','utf8'));
const project=JSON.parse(readFileSync('.vercel/project.json','utf8'));
const secrets=JSON.parse(readFileSync('.env.deployment-secrets.json','utf8').replace(/^\uFEFF/,''));
const base=`https://api.vercel.com/v10/projects/${project.projectId}`;
async function call(path,method,body){const r=await fetch(base+path+`?teamId=${project.orgId}`,{method,headers:{Authorization:'Bearer '+credentials.token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error('Vercel HTTP '+r.status);return r.json()}
await call('','PATCH',{framework:'vite',nodeVersion:'24.x',buildCommand:'pnpm build',installCommand:'pnpm install --frozen-lockfile',outputDirectory:'dist'});
const variables=Object.entries(secrets).map(([key,value])=>({key,value,type:'encrypted',target:['production','preview']}));
const result=await call('/env','POST',variables);
if(result.failed?.length)throw new Error('Vercel rejected some env variables');
console.log('Vercel project configured; env keys: '+variables.map(v=>v.key).join(', '));
