import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLaunch } from '../.build/shared/links.js';
import { defaultSettings } from '../.build/shared/model.js';
import { template } from '../.build/telegram/rich.js';
import { TelegramTransport } from '../.build/telegram/bot.js';

const origin = 'https://kirka.example';
const api = body => Response.json(body);

test('REL-07 ordinary and home launches open the home screen', () => {
    for (const search of ['', '?startapp=home', '?tgWebAppStartParam=home', '?view=home', '?startapp=unrecognized']) {
        assert.deepEqual(parseLaunch(search), { view: 'home' }, search);
    }
});

test('REL-07 explicit launch destinations survive the new home default', () => {
    for (const view of ['available', 'catalog']) {
        for (const field of ['view', 'startapp', 'tgWebAppStartParam']) {
            assert.deepEqual(parseLaunch(`?${field}=${view}`), { view }, `${field}=${view}`);
        }
    }
    assert.deepEqual(parseLaunch('?startapp=admin'), { admin: true });
    assert.deepEqual(parseLaunch('?tgWebAppStartParam=admin'), { admin: true });
    assert.deepEqual(parseLaunch('?startapp=p_vintage-dress&view=catalog'), { slug: 'vintage-dress' });
    assert.deepEqual(parseLaunch('?tgWebAppStartParam=p_vintage-dress&startapp=catalog'), { slug: 'vintage-dress' });
});

test('REL-12 start opens root; catalog buttons retain distinct list destinations', () => {
    for (const privateChat of [true, false]) {
        const target = button => privateChat ? button.web_app?.url : button.url;
        const start = template('start', defaultSettings, origin, privateChat);
        assert.equal(target(start.keyboard[0][0]), `${origin}/`);
        assert.deepEqual(parseLaunch(new URL(target(start.keyboard[0][0])).search), { view: 'home' });
        const catalog = template('catalog', defaultSettings, origin, privateChat);
        assert.deepEqual(catalog.keyboard.map(row => target(row[0])), [`${origin}/?view=available`, `${origin}/?view=catalog`]);
        const admin = template('admin', defaultSettings, origin, privateChat);
        assert.equal(target(admin.keyboard[0][0]), `${origin}/admin`);
    }
});

test('REL-12 actual rich request keeps blocks; one rejected-format fallback keeps actionable keyboard', async () => {
    const content = template('catalog', defaultSettings, origin, true);
    const calls = [];
    const transport = new TelegramTransport('mock-token-only', async (url, init) => {
        calls.push({ url: String(url), body: JSON.parse(init.body), init });
        return api(calls.length === 1 ? { ok: false, error_code: 400, description: 'Unsupported rich block' } : { ok: true });
    });
    await transport.send(123, content);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].url.endsWith('/sendRichMessage'));
    assert.deepEqual(calls[0].body, { chat_id: 123, rich_message: { blocks: content.blocks } });
    assert.equal(calls[0].init.redirect, 'error');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    assert.ok(calls[1].url.endsWith('/sendMessage'));
    assert.deepEqual(calls[1].body, {
        chat_id: 123,
        text: content.text,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: content.keyboard },
        link_preview_options: { is_disabled: true },
    });
});

test('REL-12 malformed response after a send is ambiguous and cannot trigger fallback', async () => {
    let calls = 0;
    const transport = new TelegramTransport('mock-token-only', async () => {
        calls++;
        return new Response('not JSON', { status: 502 });
    });
    await assert.rejects(transport.send(123, template('start', defaultSettings, origin, true)), error => error.code === 'TELEGRAM_AMBIGUOUS');
    assert.equal(calls, 1);
});

test('REL-12 a failed HTML fallback stops after one fallback instead of repeating', async () => {
    let calls = 0;
    const transport = new TelegramTransport('mock-token-only', async () => {
        calls++;
        if (calls === 1) return api({ ok: false, error_code: 400, description: 'Unsupported rich block' });
        throw new Error('connection lost after fallback submission');
    });
    await assert.rejects(transport.send(123, template('start', defaultSettings, origin, true)), error => error.code === 'TELEGRAM_AMBIGUOUS');
    assert.equal(calls, 2);
});
