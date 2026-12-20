import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { webhook } from '../.build/telegram/bot.js';
import { parseProductPost } from '../.build/telegram/importer.js';
import { Catalog } from '../.build/worker/catalog.js';
import { productInput } from '../.build/shared/validation.js';
import { LocalMediaStorage } from '../.build/server/local-media.js';
import { SqliteDatabase } from './support/sqlite.mjs';
import { environment, NOW } from './support/fixtures.mjs';

const title = 'винтажная велюровая кофта похожая на juicy couture';
const caption = `${title}\n\nразмер xs\n\nЦена 2000\n\nналичие кирка стора\n\nза покупкой @kirkaStr`;
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
function message(id = 1, extra = {}) {
  return { message_id: id, date: 1700000100, chat: { id: 101, type: 'private' }, from: { id: 101 },
    forward_origin: { type: 'channel', date: 1700000000, chat: { id: -10099 }, message_id: id },
    photo: [{ file_id: `photo_${id}`, file_unique_id: `unique_${id}` }], caption, ...extra };
}
function setup(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'kirka-forward-'));
  let db = new SqliteDatabase(path.join(root, 'test.sqlite'));
  const media = new LocalMediaStorage(path.join(root, 'uploads'));
  const env = { ...environment(db), SOURCE_CHANNEL_ID: '-10099' }, calls = [];
  const state = { failDownload: false, rejectSend: false };
  const request = async (url, options) => {
    const method = String(url).split('/').at(-1);
    const body = options?.body ? JSON.parse(options.body) : null;
    calls.push({ method, body });
    if (method === 'getFile') return Response.json({ ok: true, result: { file_path: 'photos/test.png' } });
    if (String(url).includes('/file/bot')) {
      if (state.failDownload) throw new Error('offline');
      return new Response(image);
    }
    if (method === 'sendMessage') return Response.json(state.rejectSend ? { ok: false, error_code: 429 } : { ok: true, result: { message_id: 900 } });
    if (method === 'answerCallbackQuery') return Response.json({ ok: true, result: true });
    throw new Error('Unexpected Telegram method');
  };
  const sendUpdate = update => webhook(new Request('https://kirka.example/api/telegram/webhook', {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': env.TELEGRAM_WEBHOOK_SECRET }, body: JSON.stringify(update),
  }), env, () => new Catalog(db, media, NOW).settings(), request, NOW, media);
  t.after(() => { db.close(); rmSync(root, { recursive: true, force: true }); });
  return { get db() { return db; }, env, media, root, calls, state,
    catalog: () => new Catalog(db, media, NOW),
    send: (m, updateId = m.message_id) => sendUpdate({ update_id: updateId, message: m }), sendUpdate,
    act: (action, id, adminId = 101) => sendUpdate({ update_id: 500, callback_query: { id: 'callback', data: `tp:${action}:${id}`, from: { id: adminId }, message: { chat: { id: adminId, type: 'private' } } } }),
    reopen() { db.close(); db = new SqliteDatabase(path.join(root, 'test.sqlite'), false); env.DB = db; },
    products: () => db.raw.prepare('SELECT * FROM products').all(),
  };
}

test('FORWARD parsing real title, clean description, all requested sizes/prices', () => {
  for (const size of ['размер xs', 'Размер: XS', 'size xs'])
    for (const price of ['Цена 2000', 'Цена: 2000', '2000₽', '2 000 ₽']) {
      const parsed = parseProductPost(message(1, { caption: `${title}\n${size}\n${price}\nналичие кирка стора\nза покупкой @kirkaStr` }));
      assert.equal(parsed.title, title); assert.equal(parsed.description, '');
      assert.equal(parsed.size, 'XS'); assert.equal(parsed.priceMinor, 200000);
    }
});

test('TRUEYPLUG forwarded caption keeps first line, description and integer-ruble dotted price', () => {
  const parsed = parseProductPost(message(1, { caption: 'True religion straight mega t\nMade in usa\n\nОригинал, любые проверки\n\nСостояние: идеал\n\nРазмер по бирке: 36(замеры в комментариях)\n\nЦена: 12.490\n\n@trueyplug\n#вналичии' }));
  assert.equal(parsed.title, 'True religion straight mega t');
  assert.equal(parsed.size, '36');
  assert.equal(parsed.priceMinor, 1249000);
  assert.equal(parsed.description, 'Made in usa\nОригинал, любые проверки\nСостояние: идеал');
  for (const value of ['12.490', '12 490', '12490', '12,490']) {
    assert.equal(parseProductPost(message(1, { caption: `Item\nЦена: ${value}` })).priceMinor, 1249000);
  }
});

test('FORWARD parser supports RU/EN rubles without interpreting dimensions as prices', () => {
  for (const price of ['price: 15200 rub', 'price 15200 rub', '15200 rub', '15200 RUB', '15 200 rub', 'price: 15 200 RUB', '15200 руб', '15200 руб.', '15 200 ₽', 'цена: 15200', 'цена: 15200 руб']) {
    const parsed = parseProductPost(message(1, { caption: `Bag\n40 x 30 cm\n${price}` }));
    assert.equal(parsed.priceMinor, 1520000, price);
    assert.equal(parsed.size, '40 × 30 cm');
    assert.deepEqual(parsed.sizeOptions, []);
  }
  for (const dimension of ['40 x 30 cm', '40x30 cm', '40 X 30 cm', '40 × 30 cm', '40 х 30 см', '40х30см', '40 на 30 см', 'size: 40 х 30 см']) {
    const parsed = parseProductPost(message(1, { caption: `Bag\n${dimension}` }));
    assert.equal(parsed.size, '40 × 30 cm', dimension);
    assert.deepEqual(parsed.sizeOptions, []);
    assert.equal(parsed.priceMinor, 0);
  }
});

test('FORWARD parser retains mixed-language description and uses only explicit clothing variants', () => {
  const parsed = parseProductPost(message(1, { caption: 'george gina & lucy bag\nmodel «wildybalda»\n40 x 30 cm\nprice: 15200 rub\n\nхаки хаки, идеально сидит на плече!!\nбесплатная доставка' }));
  assert.equal(parsed.title, 'george gina & lucy bag');
  assert.match(parsed.description, /model «wildybalda»/);
  assert.match(parsed.description, /хаки хаки, идеально сидит на плече!!/);
  assert.match(parsed.description, /бесплатная доставка/);
  for (const [line, size, variants] of [
    ['size: S', 'S', []], ['size M', 'M', []], ['размер: XS', 'XS', []], ['размер 42', '42', []],
    ['S/M', 'S/M', ['S', 'M']], ['M-L', 'M-L', ['M', 'L']], ['size: S/M/L', 'S/M/L', ['S', 'M', 'L']],
    ['размер: 40, 42, 44', '40, 42, 44', ['40', '42', '44']],
  ]) {
    const result = parseProductPost(message(1, { caption: `Clothing\n${line}\nprice 1000 rub` }));
    assert.equal(result.size, size, line);
    assert.deepEqual(result.sizeOptions, variants, line);
  }
  for (const line of ['40, 42, 44', '40 x 30', 'size: perhaps medium', 'price: unknown']) {
    const result = parseProductPost(message(1, { caption: `Item\n${line}` }));
    assert.equal(result.size, '', line);
    assert.equal(result.priceMinor, 0, line);
    assert.equal(result.description, line);
  }
});

test('FORWARD bag and clothing variants persist in DRAFT and duplicate import preserves manual edits', async t => {
  const s = setup(t);
  await s.send(message(701, { caption: 'george gina & lucy bag\nmodel «wildybalda»\n40 x 30 cm\nprice: 15200 rub\nбесплатная доставка' }));
  await s.send(message(702, { caption: 'Shirt\nsize: S/M/L\nprice: 2000 RUB' }));
  const rows = s.products();
  const bag = rows.find(row => row.title === 'george gina & lucy bag');
  const shirt = rows.find(row => row.title === 'Shirt');
  assert.equal(bag.publication, 'DRAFT');
  assert.equal(bag.size, '40 × 30 cm');
  assert.equal(bag.price_minor, 1520000);
  assert.deepEqual(JSON.parse(bag.size_options), []);
  assert.deepEqual(JSON.parse(shirt.size_options), ['S', 'M', 'L']);
  s.db.raw.prepare("UPDATE products SET title='Manual bag',size='Manual dimensions',price_minor=990000,status='SOLD' WHERE id=?").run(bag.id);
  await s.send(message(701, { caption: 'Changed source\n40 х 30 см\nprice 1 RUB' }), 703);
  const retained = s.products().find(row => row.id === bag.id);
  assert.equal(retained.title, 'Manual bag');
  assert.equal(retained.size, 'Manual dimensions');
  assert.equal(retained.price_minor, 990000);
  assert.equal(retained.status, 'SOLD');
  assert.equal(retained.publication, 'DRAFT');
  assert.equal(s.products().length, 2);
});

test('FORWARD draft requires admin confirmation before either public listing', async t => {
  const s = setup(t); await s.send(message());
  const [row] = s.products(), product = await s.catalog().detail(row.slug, true);
  assert.equal(product.title, title); assert.equal(product.size, 'XS'); assert.equal(product.priceMinor, 200000);
  assert.equal(product.description, ''); assert.equal(product.status, 'IN_STOCK'); assert.equal(product.publication, 'DRAFT');
  assert.equal(product.images.length, 1); assert.equal(product.images[0].provider, 'local');
  assert.match(product.images[0].url, /^\/media\//);
  assert.equal(readdirSync(path.join(s.root, 'uploads')).length, 2);
  for (const view of ['available', 'catalog']) assert.equal((await s.catalog().list(new URLSearchParams({ view }))).products.length, 0);
  assert.equal(s.calls.find(c => c.method === 'sendMessage').body.reply_markup.inline_keyboard[0][0].callback_data, `tp:add:${row.id}`);
  await s.act('add', row.id);
  for (const view of ['available', 'catalog']) assert.equal((await s.catalog().list(new URLSearchParams({ view }))).products.length, 1);
  const sent = s.calls.find(c => c.method === 'sendMessage').body;
  assert.match(sent.text, /Черновик товара/); assert.match(sent.text, /Размер: XS/); assert.match(sent.text, /2\s000\s₽/);
  assert.equal(new URL(sent.reply_markup.inline_keyboard[1][0].web_app.url).searchParams.get('edit'), row.id);
});

test('FORWARD only an admin may publish; cancel archives the draft', async t => {
  const s = setup(t); await s.send(message());
  const id = s.products()[0].id;
  await s.act('add', id, 999);
  assert.equal(s.products()[0].publication, 'DRAFT');
  await s.act('cancel', id);
  assert.equal(s.products()[0].publication, 'ARCHIVED');
  await s.act('add', id);
  assert.equal(s.products()[0].publication, 'ARCHIVED');
});

test('FORWARD title-only photo remains a draft until price is specified', async t => {
  const s = setup(t); await s.send(message(1, { caption: title }));
  const id = s.products()[0].id;
  await s.act('add', id);
  assert.equal(s.products()[0].publication, 'DRAFT');
  assert.match(s.calls.filter(c => c.method === 'answerCallbackQuery').at(-1).body.text, /цену/);
});

test('FORWARD gate blocks non-admin, groups, copies, edits and channel updates', async t => {
  const s = setup(t);
  for (const m of [message(1, { from: { id: 999 } }), message(2, { chat: { id: -50, type: 'group' } }), message(3, { forward_origin: undefined })]) await s.send(m);
  for (const key of ['channel_post', 'edited_channel_post', 'edited_message']) await s.sendUpdate({ update_id: 40, [key]: message(4) });
  assert.equal(s.products().length, 0); assert.equal(s.calls.length, 0);
  s.env.ADMIN_TELEGRAM_IDS = '101,202';
  await s.send(message(5, { from: { id: 202 }, chat: { id: 202, type: 'private' } }));
  assert.equal(s.products().length, 1);
});

test('FORWARD ten-photo album concurrent/out-of-order creates one editable product', async t => {
  const s = setup(t);
  const parts = Array.from({ length: 10 }, (_, i) => message(i + 10, { media_group_id: 'album', caption: i === 0 ? caption : undefined }));
  await Promise.all(parts.slice(1).reverse().map(m => s.send(m)));
  assert.equal(s.products().length, 0);
  s.reopen();
  await Promise.all([s.send(parts[0]), s.send(parts[0]), ...parts.slice(1).map(m => s.send(m))]);
  assert.equal(s.products().length, 1);
  const p = await s.catalog().detail(s.products()[0].slug, true);
  assert.equal(p.images.length, 10);
  assert.equal(s.calls.filter(c => c.method === 'sendMessage').length, 1);
  const updated = await s.catalog().update(p.id, productInput({ ...p, title: 'Ручная правка', images: p.images.map(x => ({ id: x.id, alt: '' })) }));
  assert.equal(updated.title, 'Ручная правка'); assert.equal(updated.images.length, 10);
});

test('FORWARD caption-first album appends late photos to same product', async t => {
  const s = setup(t);
  await s.send(message(1, { media_group_id: 'album' }));
  s.reopen();
  await s.send(message(2, { media_group_id: 'album', caption: undefined }));
  assert.equal(s.products().length, 1);
  assert.equal((await s.catalog().detail(s.products()[0].slug, true)).images.length, 2);
  assert.equal(s.calls.filter(c => c.method === 'sendMessage').length, 1);
});

test('FORWARD new delivery IDs and new media group IDs cannot reimport same source', async t => {
  const s = setup(t), a = message(1, { media_group_id: 'first' }), b = message(2, { media_group_id: 'first', caption: undefined });
  await s.send(a); await s.send(b); s.reopen();
  await s.send({ ...b, message_id: 102, media_group_id: 'again' });
  await s.send({ ...a, message_id: 101, media_group_id: 'again' });
  await s.send({ ...a, message_id: 201, media_group_id: undefined });
  assert.equal(s.products().length, 1);
  assert.equal((await s.catalog().detail(s.products()[0].slug, true)).images.length, 2);
  assert.equal(s.calls.filter(c => c.method === 'sendMessage').length, 1);
});

test('FORWARD hidden origin fallback and legacy origin are deduplicated', async t => {
  const s = setup(t);
  const m = message(1, { forward_origin: { type: 'hidden_user', date: 1700000000, sender_user_name: 'Seller' } });
  await s.send(m); await s.send({ ...m, message_id: 2, photo: [{ file_id: 'changed_file_id', file_unique_id: 'unique_1' }] });
  assert.equal(s.products().length, 1);
  const legacy = message(3, { forward_origin: undefined, forward_date: 1700000000, forward_from_chat: { id: -10099 }, forward_from_message_id: 300 });
  await s.send(legacy); await s.send({ ...legacy, message_id: 4 });
  assert.equal(s.products().length, 2);
});

test('FORWARD sold markers never set SOLD; duplicates preserve manual status and fields', async t => {
  const s = setup(t), m = message(1, { caption: `${caption}\n#продано\nпродано` });
  await s.send(m); assert.equal(s.products()[0].status, 'IN_STOCK');
  const row = s.products()[0];
  await s.catalog().setStatus(row.id, 'SOLD', row.revision);
  s.db.raw.prepare("UPDATE products SET title='Ручное название',publication='ARCHIVED' WHERE id=?").run(row.id);
  await s.send({ ...m, message_id: 2 });
  assert.equal(s.products()[0].status, 'SOLD'); assert.equal(s.products()[0].title, 'Ручное название');
  assert.equal(s.products()[0].publication, 'ARCHIVED');
});

test('FORWARD download failure retries after restart without product/photo duplication', async t => {
  const s = setup(t); s.state.failDownload = true;
  await assert.rejects(s.send(message()));
  assert.equal(s.products().length, 1); assert.equal(s.products()[0].publication, 'DRAFT');
  assert.equal(s.calls.filter(c => c.method === 'sendMessage').length, 0);
  s.reopen(); s.state.failDownload = false;
  await s.send(message()); await s.send(message());
  assert.equal(s.products().length, 1); assert.equal(s.products()[0].publication, 'DRAFT');
  assert.equal((await s.catalog().detail(s.products()[0].slug, true)).images.length, 1);
});

test('FORWARD explicit confirmation rejection retries without reimport', async t => {
  const s = setup(t); s.state.rejectSend = true;
  await assert.rejects(s.send(message())); s.state.rejectSend = false;
  await s.send(message());
  assert.equal(s.products().length, 1); assert.equal(s.calls.filter(c => c.method === 'getFile').length, 1);
});

test('FORWARD /admin command remains available', async t => {
  const s = setup(t); s.env.RICH_MESSAGES = 'plain';
  await s.send(message(1, { forward_origin: undefined, photo: undefined, caption: undefined, text: '/admin' }));
  assert.equal(s.products().length, 0); assert.equal(s.calls.filter(c => c.method === 'sendMessage').length, 1);
});

test('FORWARD hard-deleted product stays deleted across repeated source and new album delivery', async t => {
  const s=setup(t);await s.send(message(710));const p=s.products()[0];await s.catalog().deleteProduct(p.id,p.revision);
  assert.equal(s.products().length,0);s.reopen();await s.send(message(711,{forward_origin:message(710).forward_origin,photo:message(710).photo,media_group_id:'new-deleted-album'}),711);
  assert.equal(s.products().length,0);assert.equal(s.db.raw.prepare('SELECT count(*) n FROM assets').get().n,0);
  assert.equal(s.calls.filter(c=>c.method==='getFile').length,1);
});
