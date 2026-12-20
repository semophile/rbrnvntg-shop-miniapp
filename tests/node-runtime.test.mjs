import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApplicationServer } from '../.build/server/index.js';
import { SqliteDatabase } from './support/sqlite.mjs';
import { FakeMedia, TOKEN, NOW, initData, product, png } from './support/fixtures.mjs';

test('NODE HTTP frontend, SPA, admin CRUD/auth, filtering and Telegram webhook', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kirka-http-'));
  const databasePath = path.join(directory, 'test.sqlite');
  const db = new SqliteDatabase(databasePath);
  const media = new FakeMedia();
  let sent = 0;
  const previous = { ...process.env };
  Object.assign(process.env, {
    APP_URL: 'https://kirka.example', BOT_TOKEN: TOKEN, ADMIN_TELEGRAM_IDS: '101, 202',
    SOURCE_CHANNEL_ID: '-100123', TELEGRAM_WEBHOOK_SECRET: 'local_test_webhook_secret',
  });
  writeFileSync(path.join(directory, 'index.html'), '<html><div id="root">fixture</div></html>');
  const server = createApplicationServer({ databasePath, staticDir: directory, dependencies: {
    media, now: NOW, request: async url => {
      if (String(url).endsWith('/getFile')) return Response.json({ ok: true, result: { file_path: 'photos/test.png' } });
      if (String(url).includes('/file/bot')) return new Response(png);
      if (/\/send(RichMessage|Message)$/.test(String(url))) { sent++; return Response.json({ ok: true }); }
      throw new Error('Unexpected network request');
    },
  } });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (route, method = 'GET', body, user = 101) => fetch(base + route, {
      method, headers: { authorization: `tma ${await initData(user)}`, origin: 'https://kirka.example', 'content-type': 'application/json' },
      ...(method === 'GET' || body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const route of ['/', '/admin', '/product/unknown']) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /id="root"/);
    }
    assert.equal((await fetch(base + '/missing.js')).status, 404);
    for (const route of ['/api', '/api/missing']) {
      const response = await fetch(base + route);
      assert.equal(response.status, 404);
      assert.match(response.headers.get('content-type'), /json/);
    }
    assert.equal((await fetch(base + '/api/admin/me')).status, 401);
    assert.equal((await call('/api/admin/me', 'GET', undefined, 999)).status, 403);
    for (const id of [101, 202]) assert.equal((await (await call('/api/admin/me', 'GET', undefined, id)).json()).id, String(id));
    const input = product({ publication: 'DRAFT' });
    const created = await call('/api/admin/products', 'POST', input);
    assert.equal(created.status, 201);
    assert.equal((await (await call(`/api/admin/products/${input.id}`)).json()).title, input.title);
    assert.equal((await call(`/api/admin/products/${input.id}`, 'PUT', { ...input, title: 'Updated' })).status, 200);
    assert.equal((await call(`/api/admin/products/${input.id}?revision=1`, 'DELETE')).status, 200);
    assert.equal((await call(`/api/admin/products/${input.id}`)).status, 404);
    for (const status of ['IN_STOCK', 'SOLD']) assert.equal((await call('/api/admin/products', 'POST', product({ status }))).status, 201);
    assert.equal((await (await fetch(base + '/api/products?view=available')).json()).products.length, 1);
    assert.equal((await (await fetch(base + '/api/products?view=catalog')).json()).products.length, 2);
    const hook = update => fetch(base + '/api/telegram/webhook', { method: 'POST', headers: {
      'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'local_test_webhook_secret',
    }, body: JSON.stringify(update) });
    const message = { update_id: 1, message: { chat: { id: 101, type: 'private' }, from: { id: 101 }, text: '/start' } };
    assert.equal((await hook(message)).status, 200);
    assert.equal((await hook(message)).status, 200);
    assert.equal(sent, 1);
    const post = { message_id: 2, chat: { id: -100123, type: 'channel' }, caption: 'Test\n1 800 ₽', photo: [{ file_id: 'photo-2' }] };
    assert.equal((await hook({ update_id: 2, channel_post: post })).status, 200);
    assert.equal((await hook({ update_id: 2, channel_post: post })).status, 200);
    assert.equal(db.raw.prepare('SELECT count(*) n FROM assets').get().n, 0);
    assert.equal((await hook({ update_id: 3, edited_channel_post: { ...post, caption: 'Test\n1800₽\n#продано' } })).status, 200);
    assert.equal((await hook({ update_id: 4, channel_post: { ...post, chat: { id: -100999, type: 'channel' } } })).status, 200);
    assert.equal(db.raw.prepare('SELECT count(*) n FROM telegram_posts').get().n, 0);
    const forwarded = { ...post, from: { id: 101 }, chat: { id: 101, type: 'private' },
      forward_origin: { type: 'channel', date: 1700000000, chat: post.chat, message_id: post.message_id } };
    assert.equal((await hook({ update_id: 5, message: forwarded })).status, 200);
    assert.equal((await hook({ update_id: 5, message: forwarded })).status, 200);
    assert.equal(db.raw.prepare('SELECT count(*) n FROM assets').get().n, 1);
    assert.equal(db.raw.prepare('SELECT status FROM products WHERE id=(SELECT product_id FROM forwarded_posts LIMIT 1)').get().status, 'IN_STOCK');
    assert.equal(sent, 2);
    assert.equal((await fetch(base + '/api/telegram/webhook', { method: 'POST', body: '{}' })).status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
    rmSync(directory, { recursive: true, force: true });
  }
});
