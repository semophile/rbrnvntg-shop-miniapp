// Verification aid, NOT a Vite production build. Requires locally installed tooling.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,copyFileSync} from 'node:fs';
import path from 'node:path';
const ts=createRequire(import.meta.url)('typescript');
const vendor=process.env.PLAYWRIGHT_TRACE_ASSET;
if(!vendor||!existsSync(vendor))throw new Error('Set PLAYWRIGHT_TRACE_ASSET to the existing Playwright trace viewer React bundle.');
const root=path.resolve('.preview');mkdirSync(path.join(root,'__offline'),{recursive:true});
copyFileSync(vendor,path.join(root,'__offline/react-runtime.js'));
writeFileSync(path.join(root,'__offline/react.js'),"import {r as React} from './react-runtime.js'; export default React; export const {useState,useEffect,useRef,useMemo,useCallback,useId,createContext,useContext,Component,StrictMode}=React;\n");
writeFileSync(path.join(root,'__offline/react-dom.js'),"import {e as DOM} from './react-runtime.js'; export const {createRoot}=DOM;\n");
let count=0;
function walk(folder){for(const e of readdirSync(folder,{withFileTypes:true})){const file=path.join(folder,e.name);if(e.isDirectory())walk(file);else if(/\.tsx?$/.test(file)){
 const output=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React,rewriteRelativeImportExtensions:true}});
 const errors=(output.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);if(errors.length)throw new Error(ts.formatDiagnosticsWithColorAndContext(errors,{getCurrentDirectory:()=>process.cwd(),getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));
 const source=output.outputText.replace(/from ['"]react['"]/g,"from '/__offline/react.js'").replace(/from ['"]react-dom\/client['"]/g,"from '/__offline/react-dom.js'").replace(/import ['"][^'"]+\.css['"];?/g,'');
 const dest=path.join(root,file.replace(/\.tsx?$/,'.js'));mkdirSync(path.dirname(dest),{recursive:true});writeFileSync(dest,source);count++;
 }}}
walk('src/client');walk('src/shared');
writeFileSync(path.join(root,'styles.css'),['src/client/styles/reset.css', 'src/client/styles/accessibility.css', 'src/client/admin/admin.css', 'src/client/storefront/styles.css'].map(file=>readFileSync(file,'utf8')).join('\n'));
const html=readFileSync('index.html','utf8').replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>','<script src="/__local/telegram.js"></script>').replace('/src/client/main.tsx','/src/client/main.js').replace('</head>','<link rel="stylesheet" href="/styles.css"/></head>');
writeFileSync(path.join(root,'index.html'),html);
console.log(`Offline preview transpiled ${count} modules with TypeScript ${ts.version}; production Vite build still required.`);
