// LEGACY VPS/SQLite smoke. This is not the Vercel/Supabase readiness check.
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hmac, hex } from '../.build/worker/security.js';

if (!process.argv.includes('--confirm-production-smoke'))
    throw new Error('Pass --confirm-production-smoke to create and remove isolated test records.');

const required = name => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error('Missing ' + name);
    return value;
};
const appUrl = new URL(required('APP_URL')).origin;
const databasePath = required('DATABASE_PATH');
const uploadRoot = path.resolve(process.env.UPLOADS_PATH?.trim() || path.join(path.dirname(databasePath), 'uploads'));
const botToken = required('BOT_TOKEN');
const adminId = required('ADMIN_TELEGRAM_IDS').split(',').map(value => value.trim()).find(value => /^\d+$/.test(value));
if (!adminId) throw new Error('No valid admin ID configured');

const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: Number(adminId), first_name: 'Production smoke' }) });
const check = [...params].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => key + '=' + value).join('\n');
params.set('hash', hex(await hmac(await hmac('WebAppData', botToken), check)));
const authorization = 'tma ' + params;
const productIds = [];
const mediaFiles = [];

async function request(route, options = {}, expected = 200) {
    const response = await fetch(appUrl + route, { ...options, headers: { origin: appUrl, ...options.headers } });
    if (response.status !== expected) throw new Error((options.method ?? 'GET') + ' ' + route + ': HTTP ' + response.status);
    return response;
}
async function api(route, method, body, expected = 200) {
    return (await request(route, { method, headers: { authorization, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, expected)).json();
}
function input(id, slug) {
    return { id, slug, title: 'Production smoke', description: 'Temporary test record', priceMinor: 12300, categoryId: null, size: 'M', sizeOptions: [], brand: '', condition: '', status: 'IN_STOCK', publication: 'DRAFT', sortOrder: 99999, revision: 0, images: [] };
}

try {
    for (const route of ['/', '/admin', '/brand/hero-asset.png', '/brand/penguin-cutout.png', '/brand/penguin-original.jpg'])
        await request(route);
    await request('/api/store');
    await request('/api/products?view=available');
    await request('/api/products?view=catalog');
    await request('/api/admin/me', {}, 401);
    await request('/api/admin/me', { headers: { authorization } });

    const deletableId = crypto.randomUUID();
    productIds.push(deletableId);
    const deletable = await api('/api/admin/products', 'POST', input(deletableId, 'smoke-delete-' + Date.now()), 201);
    await api('/api/admin/products/' + deletableId + '?revision=' + deletable.revision, 'DELETE');
    productIds.splice(productIds.indexOf(deletableId), 1);

    const productId = crypto.randomUUID();
    productIds.push(productId);
    let product = await api('/api/admin/products', 'POST', input(productId, 'production-smoke-' + Date.now()), 201);
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nkwAAAAASUVORK5CYII=', 'base64');
    const prepared = await api('/api/admin/uploads/prepare', 'POST', { productId, mime: 'image/png', size: image.length }, 201);
    assert.equal(prepared.mode, 'server');
    await request(prepared.endpoint, { method: 'PUT', headers: { authorization, 'content-type': 'image/png', 'content-length': String(image.length) }, body: image });
    product = await api('/api/admin/uploads/complete', 'POST', { intentId: prepared.intentId });
    assert.equal(product.images.length, 1);
    mediaFiles.push(product.images[0].providerFileId);
    await request(product.images[0].url);
    product = await api('/api/admin/products/' + productId, 'PUT', { ...product, title: 'Production smoke updated', publication: 'PUBLISHED' });
    product = await api('/api/admin/products/' + productId + '/status', 'PUT', { status: 'SOLD', revision: product.revision });
    product = await api('/api/admin/products/' + productId + '/status', 'PUT', { status: 'IN_STOCK', revision: product.revision });
    const available = await (await request('/api/products?view=available')).json();
    const catalog = await (await request('/api/products?view=catalog')).json();
    assert.ok(available.products.some(item => item.id === productId));
    assert.ok(catalog.products.some(item => item.id === productId));
    console.log('Production smoke passed: frontend, assets, admin auth/CRUD, local image, catalog and availability.');
}
finally {
    const database = new DatabaseSync(databasePath);
    try {
        database.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
        const assets = database.prepare('SELECT provider_file_id FROM assets WHERE product_id=?');
        for (const id of productIds) {
            for (const row of assets.all(id)) mediaFiles.push(String(row.provider_file_id));
            database.prepare('DELETE FROM product_images WHERE product_id=?').run(id);
            database.prepare('DELETE FROM upload_intents WHERE product_id=?').run(id);
            database.prepare('DELETE FROM assets WHERE product_id=?').run(id);
            database.prepare('DELETE FROM products WHERE id=?').run(id);
        }
        database.exec('COMMIT');
    }
    catch (error) { database.exec('ROLLBACK'); throw error; }
    finally { database.close(); }
    for (const id of new Set(mediaFiles.filter(value => /^[0-9a-f-]+$/i.test(value)))) {
        await rm(path.join(uploadRoot, id + '.json'), { force: true });
        for (const extension of ['jpg', 'png', 'webp', 'avif']) await rm(path.join(uploadRoot, id + '.' + extension), { force: true });
    }
}
