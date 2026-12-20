import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
export default defineConfig(({ mode }) => ({
    plugins: [react(), tailwindcss()],
    resolve: { alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        ...(mode === 'proof' ? [{ find: './storefront/App.tsx', replacement: fileURLToPath(new URL('./e2e/proof-storefront/App.tsx', import.meta.url)) }] : []),
    ] },
    build: { outDir: mode === 'proof' ? 'dist-proof' : 'dist' },
    // The proof dev server and its isolated test API use different loopback ports.
    server: { host: '127.0.0.1', ...(mode === 'proof' ? { proxy: {
        '/api': { target: 'http://127.0.0.1:8807', headers: { origin: 'http://127.0.0.1:8807' } },
        '/media': 'http://127.0.0.1:8807',
    } } : {}) },
}));
