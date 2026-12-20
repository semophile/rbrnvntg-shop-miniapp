import {defineConfig,devices} from '@playwright/test';
// Intentionally cannot target a production host.
const baseURL='http://127.0.0.1:8807';
export default defineConfig({
 testDir:'./e2e',testMatch:['catalog.spec.ts','rbrnvntg.spec.ts'],fullyParallel:false,workers:1,timeout:30000,
 use:{baseURL,trace:'retain-on-failure'},
 projects:[{name:'mobile-chromium',use:{...devices['Pixel 7']}},{name:'desktop-chromium',use:{browserName:'chromium',viewport:{width:1280,height:900}}}],
 webServer:{command:'node scripts/test-release-server.mjs',url:baseURL+'/api/store',reuseExistingServer:false,timeout:120000},
 reporter:[['list'],['html',{open:'never'}]],
});
