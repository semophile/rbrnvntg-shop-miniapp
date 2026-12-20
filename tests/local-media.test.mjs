import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApplicationServer } from '../.build/server/index.js';
import { SqliteDatabase } from './support/sqlite.mjs';
import { TOKEN, initData, product } from './support/fixtures.mjs';

const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nkwAAAAASUVORK5CYII=', 'base64');

test('NODE local media persists an authenticated admin upload and serves it publicly', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kirka-local-media-'));
  const databasePath = path.join(directory, 'data', 'test.sqlite');
  const staticPath = path.join(directory, 'dist');
  const previous = { ...process.env };
  mkdirSync(path.dirname(databasePath), { recursive: true });
  mkdirSync(staticPath, { recursive: true });
  const fixture = new SqliteDatabase(databasePath);
  fixture.close();
  writeFileSync(path.join(staticPath, 'index.html'), '<div id="root"></div>');
  Object.assign(process.env, {
    APP_URL: 'https://kirka.example', BOT_TOKEN: TOKEN, ADMIN_TELEGRAM_IDS: '101',
    SOURCE_CHANNEL_ID: '', TELEGRAM_WEBHOOK_SECRET: 'local_test_webhook_secret',
    UPLOADS_PATH: path.join(directory, 'data', 'uploads'),
  });
  const server = createApplicationServer({ databasePath, staticDir: staticPath });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const authorization = `tma ${await initData(101, Date.now())}`;
    const json = async (route, method, body) => fetch(base + route, { method, headers: {
      authorization, origin: 'https://kirka.example', 'content-type': 'application/json',
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const input = product({ publication: 'PUBLISHED' });
    assert.equal((await json('/api/admin/products', 'POST', input)).status, 201);
    const preparedResponse = await json('/api/admin/uploads/prepare', 'POST', { productId: input.id, mime: 'image/png', size: image.length });
    assert.equal(preparedResponse.status, 201);
    const prepared = await preparedResponse.json();
    assert.equal(prepared.mode, 'server');
    const uploaded = await fetch(base + prepared.endpoint, { method: 'PUT', headers: {
      authorization, origin: 'https://kirka.example', 'content-type': 'image/png', 'content-length': String(image.length),
    }, body: image });
    assert.equal(uploaded.status, 200, await uploaded.text());
    const completed = await json('/api/admin/uploads/complete', 'POST', { intentId: prepared.intentId });
    assert.equal(completed.status, 200);
    const saved = await completed.json();
    assert.equal(saved.images.length, 1);
    assert.match(saved.images[0].url, /^\/media\/[0-9a-f-]+\.png$/);
    const delivered = await fetch(base + saved.images[0].url);
    assert.equal(delivered.status, 200);
    assert.equal(delivered.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await delivered.arrayBuffer()), image);
    const detail = await (await fetch(base + `/api/products/${input.slug}`)).json();
    assert.equal(detail.images[0].url, saved.images[0].url);
  } finally {
    await new Promise(resolve => server.close(resolve));
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
    rmSync(directory, { recursive: true, force: true });
  }
});
