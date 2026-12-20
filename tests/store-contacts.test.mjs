import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '../.build/shared/model.js';
import { settingsInput, telegramContact } from '../.build/shared/validation.js';

test('new store defaults and admin settings support the supplied private review post', () => {
    assert.equal(defaultSettings.storeTitle, 'rbrnvntg');
    assert.equal(defaultSettings.channelUrl, 'https://t.me/rbrnvntg');
    assert.equal(defaultSettings.managerUrl, 'https://t.me/rebornvintage');
    assert.equal(settingsInput(defaultSettings).reviewsUrl, 'https://t.me/rbrnvntg/251');
    assert.equal(telegramContact('https://t.me/c/2049117438/535', 'reviewsUrl'), 'https://t.me/c/2049117438/535');
    for (const field of ['managerUrl', 'channelUrl', 'url'])
        assert.throws(() => telegramContact(defaultSettings.reviewsUrl, field));
    for (const url of ['https://t.me/c/2049117438/0','https://t.me/c/0/535','https://t.me/c/2049117438/535?x=1','https://user@t.me/c/2049117438/535','https://evil.test/c/2049117438/535'])
        assert.throws(() => telegramContact(url, 'reviewsUrl'));
});

