import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseMediaStorage } from '../.build/server/supabase-media.js';
import { STORE_MEDIA_BUCKET } from '../.build/shared/deployment.js';
import { isStoreUploadTarget } from '../.build/shared/deployment.js';
import { createClient } from '@supabase/supabase-js';

test('real Supabase SDK HTTP contract handles signed browser upload and private delivery', async () => {
    const originalFetch = globalThis.fetch;
    const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64'));
    const path = `${crypto.randomUUID()}/${crypto.randomUUID()}.png`, requests = [];
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(String(input)), method = init.method ?? 'GET';
        requests.push({ url, method, headers: new Headers(init.headers), body: init.body });
        assert.ok(url.pathname.includes(STORE_MEDIA_BUCKET));
        if (url.pathname.includes('/object/upload/sign/') && method === 'POST')
            return Response.json({ url: `/object/upload/sign/${STORE_MEDIA_BUCKET}/${path}?token=SIGNED` });
        if (url.pathname.includes('/object/upload/sign/') && method === 'PUT')
            return Response.json({ Key: `${STORE_MEDIA_BUCKET}/${path}` });
        if (url.pathname.includes('/object/info/'))
            return Response.json({ content_type:'image/png', size: bytes.length });
        if (url.pathname.includes('/object/sign/'))
            return Response.json({ signedURL:`/object/sign/${STORE_MEDIA_BUCKET}/${path}?token=PRIVATE` });
        if (method === 'GET') return new Response(bytes, { headers: { 'content-type':'image/png' } });
        if (method === 'DELETE') return Response.json([]);
        throw new Error(`Unexpected storage request ${method} ${url.pathname}`);
    };
    try {
        const adapter = new SupabaseMediaStorage('https://projectref.supabase.co', 'SERVER_TEST_KEY', 'BROWSER_TEST_KEY');
        const spec = { id:crypto.randomUUID(), filePath:`/kirka/${path}`, mime:'image/png', size:bytes.length, expiresAt:Date.now()+600000 };
        const auth = await adapter.authorize(spec);
        assert.equal(isStoreUploadTarget(auth.fields.url, auth.fields.bucket), true);
        assert.ok(!JSON.stringify(auth).includes('SERVER_TEST_KEY'));
        const browser = createClient(auth.fields.url, auth.fields.anonKey, { auth: { persistSession:false, autoRefreshToken:false } });
        const result = await browser.storage.from(auth.fields.bucket).uploadToSignedUrl(auth.fields.path, auth.fields.token, bytes, { contentType:'image/png' });
        assert.equal(result.error, null);
        const browserRequest = requests.find(r => r.method === 'PUT');
        assert.equal(browserRequest.headers.get('authorization'), 'Bearer BROWSER_TEST_KEY');
        const inspected = await adapter.inspect(path);
        await adapter.verify(inspected, spec);
        assert.equal(inspected.width, 1); assert.equal(inspected.height, 1);
        assert.match(await adapter.delivery(inspected, 'detail'), /token=PRIVATE/);
        await adapter.delete(path);
        const count = requests.length;
        await assert.rejects(adapter.inspect('../other-store/image.png'), e => e.code === 'MEDIA_PATH');
        assert.equal(requests.length, count);
    } finally { globalThis.fetch = originalFetch; }
});

test('Supabase production adapter authorizes private uploads, checks bytes and signs/deletes only its own bucket', async () => {
    const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64'));
    const product = crypto.randomUUID(), asset = crypto.randomUUID(), path = `${product}/${asset}.png`;
    const spec = { id: asset, filePath: `/kirka/${path}`, mime: 'image/png', size: bytes.length, expiresAt: Date.now()+600000 };
    const calls = [];
    const adapter = new SupabaseMediaStorage('https://projectref.supabase.co', 'SERVER_ONLY_TEST_KEY', 'PUBLIC_TEST_KEY');
    // Replace only the provider transport, exercising the real adapter policy.
    adapter.service = { storage: { from(bucket) {
        assert.equal(bucket, STORE_MEDIA_BUCKET);
        return {
            async createSignedUploadUrl(p) { calls.push(['authorize', p]); return { data: { signedUrl: 'https://projectref.supabase.co/upload?token=SIGNED', token:'SIGNED' }, error:null }; },
            async upload(p, b, options) { calls.push(['upload', p, b.length, options]); return { error:null }; },
            async info(p) { calls.push(['info', p]); return { data: { contentType:'image/png', size:bytes.length }, error:null }; },
            async download(p) { calls.push(['download', p]); return { data: new Blob([bytes]), error:null }; },
            async createSignedUrl(p, ttl) { calls.push(['delivery', p, ttl]); return { data: { signedUrl:'https://projectref.supabase.co/signed-private' }, error:null }; },
            async remove(paths) { calls.push(['delete', paths]); return { error:null }; },
        };
    } } };
    const auth = await adapter.authorize(spec);
    assert.equal(auth.fields.bucket, STORE_MEDIA_BUCKET);
    assert.equal(auth.fields.anonKey, 'PUBLIC_TEST_KEY');
    assert.ok(!JSON.stringify(auth).includes('SERVER_ONLY_TEST_KEY'));
    const uploaded = await adapter.upload(spec, bytes);
    const inspected = await adapter.inspect(uploaded.providerFileId);
    await adapter.verify(inspected, spec);
    assert.equal(inspected.width, 1); assert.equal(inspected.height, 1);
    await adapter.delivery(inspected, 'thumb');
    await adapter.delete(inspected.providerFileId);
    assert.equal(calls.find(c => c[0] === 'upload')[3].upsert, false);
    assert.deepEqual(calls.find(c => c[0] === 'delivery'), ['delivery', path, 3600]);
    const prior = calls.length;
    await assert.rejects(adapter.upload({ ...spec, size: bytes.length+1 }, bytes), e => e.code === 'IMAGE_INVALID');
    await assert.rejects(adapter.delete('../other-store/file.png'), e => e.code === 'MEDIA_PATH');
    await assert.rejects(adapter.verify({ ...inspected, filePath: '/kirka/foreign' }, spec), e => e.code === 'IMAGE_INVALID');
    assert.equal(calls.length, prior, 'invalid operations never reach provider transport');
});
