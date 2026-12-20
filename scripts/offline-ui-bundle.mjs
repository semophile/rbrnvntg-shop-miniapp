// In-memory component QA when this environment disallows browser networking.
// Navigation is replaced by a memory adapter only in this test artifact.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const ts=createRequire(import.meta.url)('typescript');const vendor=process.env.PLAYWRIGHT_TRACE_ASSET;
if(!vendor)throw new Error('PLAYWRIGHT_TRACE_ASSET required');
let runtime=readFileSync(vendor,'utf8');const exported=runtime.match(/export\{([^}]+)\};?\s*$/);if(!exported)throw new Error('Unexpected Playwright runtime exports');
const mappings=Object.fromEntries(exported[1].split(',').map(s=>{const[a,b]=s.split(' as ');return[b,a];}));
runtime=runtime.slice(0,exported.index)+`;window.__qaReact=${mappings.r};window.__qaDOM=${mappings.e};`;
const modules=[];
function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.tsx?$/.test(p)){
 let source=readFileSync(p,'utf8');if(p.replaceAll('\\','/')==='src/client/core/navigation.tsx')source=`import React,{useEffect,useState} from 'react'; const evt='store:navigate'; window.__qaPath='/'; export function navigate(path,replace=false){window.__qaPath=path;window.dispatchEvent(new Event(evt));window.scrollTo(0,0);} export function useLocation(){const[p,s]=useState(window.__qaPath);useEffect(()=>{const fn=()=>s(window.__qaPath);window.addEventListener(evt,fn);return()=>window.removeEventListener(evt,fn)},[]);return new URL(p,'https://kirka.preview');} export function Link({href,children,className='',...rest}){return <a {...rest} href={href} className={className} onClick={e=>{e.preventDefault();navigate(href)}}>{children}</a>}`;
 const out=ts.transpileModule(source,{fileName:p,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,rewriteRelativeImportExtensions:true}}).outputText;
 modules.push(`${JSON.stringify('/'+p.replaceAll('\\','/').replace(/\.tsx?$/,'.js'))}:function(require,module,exports){${out}\n}`);
 }}}
walk('src/client');walk('src/shared');
const boot=`(()=>{const modules={${modules.join(',\n')}},cache={};function resolve(request,from){if(request==='react')return window.__qaReact;if(request==='react-dom/client')return window.__qaDOM;if(request.endsWith('.css'))return {};const id=new URL(request,'https://test'+from).pathname.replace(/\\.tsx?$/,'.js');if(cache[id])return cache[id].exports;if(!modules[id])throw new Error('Missing module '+id);const module={exports:{}};cache[id]=module;modules[id](r=>resolve(r,id),module,module.exports);return module.exports;}window.__qaNavigate=()=>resolve('./core/navigation.js','/src/client/main.js').navigate;window.__qaT=resolve('./core/i18n.js','/src/client/main.js').t;resolve('./main.js','/src/client/main.js');})();`;
mkdirSync('.preview',{recursive:true});writeFileSync('.preview/memory-bundle.js',runtime+'\n'+boot);console.log('Offline memory component bundle written; navigation port is test-only.');
