import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
    testDir: './e2e', testMatch: 'storefront-independence.spec.ts', workers: 1, fullyParallel: false, timeout: 45000,
    use: { baseURL: 'http://127.0.0.1:5180', trace: 'retain-on-failure' },
    projects: [{ name: 'mobile', use: { ...devices['Pixel 7'] } }, { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } } }],
    webServer: [
        { command: 'node scripts/test-release-server.mjs', url: 'http://127.0.0.1:8807/api/store', reuseExistingServer: false, timeout: 120000 },
        { command: 'pnpm exec vite --mode proof --port 5180 --strictPort', url: 'http://127.0.0.1:5180', reuseExistingServer: false, timeout: 120000 },
    ],
    outputDir: 'artifacts/base-refactor/proof', reporter: [['list']],
});
