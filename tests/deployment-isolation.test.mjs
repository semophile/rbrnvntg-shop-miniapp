import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { STORE_NAMESPACE, STORE_MEDIA_BUCKET, isStoreUploadTarget } from '../.build/shared/deployment.js';
import { PostgresDatabase, postgresSql } from '../.build/server/postgres.js';
import { RBRNVNTG_BUCKET } from '../.build/server/supabase-media.js';

test('production SQL and browser uploads share the isolated namespace', () => {
    assert.equal(STORE_NAMESPACE, 'rbrnvntg');
    assert.equal(RBRNVNTG_BUCKET, STORE_MEDIA_BUCKET);
    assert.equal(isStoreUploadTarget('https://projectref.supabase.co', STORE_MEDIA_BUCKET), true);
    for (const bucket of ['meowshop-product-images', 'trueyplug-product-images', 'product-images'])
        assert.equal(isStoreUploadTarget('https://projectref.supabase.co', bucket), false);
    for (const url of ['http://projectref.supabase.co', 'https://projectref.supabase.co.evil.test', 'https://user@projectref.supabase.co', 'https://projectref.supabase.co/path'])
        assert.equal(isStoreUploadTarget(url, STORE_MEDIA_BUCKET), false);
    for (const table of ['products','assets','categories','settings','product_images','upload_intents','rate_limits','telegram_updates','telegram_posts','telegram_album_groups','forwarded_posts','forwarded_photos','forwarded_notifications'])
        assert.match(postgresSql(`SELECT * FROM ${table} WHERE id=?`), new RegExp(`rbrnvntg\\.rbrnvntg_${table}`));
});

test('production database refuses privileged or another store login', () => {
    for (const role of ['postgres', 'postgres.ref', 'trueyplug_app.ref', 'meowshop_app.ref'])
        assert.throws(() => new PostgresDatabase(`postgresql://${role}:unused@localhost:6543/postgres`), /dedicated store/);
});

test('only the new additive production migration and local D1 placeholder ship', () => {
    const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url));
    assert.deepEqual(migrations, ['20260930000000_rbrnvntg.sql']);
    const sql = readFileSync(new URL('../supabase/migrations/20260930000000_rbrnvntg.sql', import.meta.url), 'utf8');
    assert.match(sql, /CREATE ROLE rbrnvntg_app NOLOGIN NOINHERIT/);
    assert.match(sql, /pg_namespace WHERE nspname='rbrnvntg'/);
    assert.match(sql, /pg_roles WHERE rolname='rbrnvntg_app'/);
    assert.match(sql, /storage\.buckets WHERE id='rbrnvntg-product-images'/);
    assert.match(sql, /'rbrnvntg-product-images',false/);
    assert.doesNotMatch(sql, /trueyplug|meowshop|ALTER TABLE public\./);
    const wrangler = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
    assert.deepEqual(wrangler.routes, []);
    assert.match(wrangler.d1_databases[0].database_id, /^00000000-/);
});
