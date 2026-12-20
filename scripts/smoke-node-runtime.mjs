import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(path.join(tmpdir(), 'kirka-node-smoke-'));
const databasePath = path.join(temporary, 'kirka.sqlite');

async function freePort() {
    const probe = createServer();
    await new Promise((resolve, reject) => probe.listen(0, '127.0.0.1', resolve).once('error', reject));
    const address = probe.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    await new Promise(resolve => probe.close(resolve));
    return port;
}

try {
    const migration = spawnSync(process.execPath, ['scripts/migrate-sqlite.mjs'], {
        cwd: root,
        env: { ...process.env, DATABASE_PATH: databasePath },
        encoding: 'utf8',
    });
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);
    assert.match(migration.stdout, /4 applied/);
    const repeat = spawnSync(process.execPath, ['scripts/migrate-sqlite.mjs'], {
        cwd: root, env: { ...process.env, DATABASE_PATH: databasePath }, encoding: 'utf8',
    });
    assert.equal(repeat.status, 0, repeat.stderr || repeat.stdout);
    assert.match(repeat.stdout, /0 applied, 4 already present/);

    const port = await freePort();
    const server = spawn(process.execPath, ['.build/server/index.js'], { cwd: root, env: {
        ...process.env, APP_URL: 'https://kirka.example/', BOT_TOKEN: 'test-token',
        ADMIN_TELEGRAM_IDS: '101,202', SOURCE_CHANNEL_ID: '',
        HOST: '127.0.0.1', PORT: String(port), DATABASE_PATH: databasePath,
        STATIC_DIR: path.join(root, 'dist'), NODE_ENV: 'production',
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    const stopped = new Promise(resolve => server.once('exit', resolve));
    const base = `http://127.0.0.1:${port}`;
    try {
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Node startup timeout')), 10000);
            server.once('error', error => { clearTimeout(timeout); reject(error); });
            server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Node exited: ${code}`)); });
            server.stdout.on('data', bytes => {
                if (String(bytes).includes('rbrnvntg listening on')) { clearTimeout(timeout); resolve(); }
            });
        });
        const home = await fetch(base + '/');
        assert.equal(home.status, 200);
        assert.match(home.headers.get('content-type') ?? '', /text\/html/);
        const html = await home.text();
        const script = html.match(/<script[^>]+src="(\/assets\/[^"]+)"/);
        assert.ok(script, 'Built frontend must reference a script');
        assert.equal((await fetch(base + script[1])).status, 200);
        const adminPage = await fetch(base + '/admin');
        assert.equal(adminPage.status, 200);
        assert.match(await adminPage.text(), /<div id="root">/);
        const store = await fetch(base + '/api/store');
        assert.equal(store.status, 200);
        assert.equal(typeof (await store.json()).settings.storeTitle, 'string');
        const available = await fetch(base + '/api/products?view=available');
        assert.equal(available.status, 200);
        const catalog = await fetch(base + '/api/products?view=catalog');
        assert.equal(catalog.status, 200);
        const admin = await fetch(base + '/api/admin/me');
        assert.equal(admin.status, 401);
    }
    finally {
        server.kill();
        await stopped;
    }
    console.log('Node runtime smoke: frontend, SPA, catalog API and admin auth passed.');
}
finally {
    rmSync(temporary, { recursive: true, force: true });
}
