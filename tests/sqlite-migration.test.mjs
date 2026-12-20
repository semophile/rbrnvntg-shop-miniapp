import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SqliteDatabase } from './support/sqlite.mjs';
import { TelegramImporter } from '../.build/telegram/importer.js';
import { FakeMedia, environment, NOW, png } from './support/fixtures.mjs';

function run(script, target, args = []) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, DATABASE_PATH: target } });
}

test('SQLITE clean migrations, repeat migrations, WAL and foreign keys', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kirka-migration-'));
  try {
    const target = path.join(directory, 'nested', 'test.sqlite');
    const first = run('scripts/migrate-sqlite.mjs', target);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /4 applied, 0 already/);
    const second = run('scripts/migrate-sqlite.mjs', target);
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /0 applied, 4 already/);
    const db = new SqliteDatabase(target, false);
    try {
      assert.equal(db.raw.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
      assert.equal(db.raw.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      assert.equal(db.raw.prepare('PRAGMA busy_timeout').get().timeout, 5000);
      db.raw.exec("UPDATE schema_migrations SET checksum='changed' WHERE name='0003_telegram_sync_state.sql'");
    } finally { db.close(); }
    assert.notEqual(run('scripts/migrate-sqlite.mjs', target).status, 0);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('D1 offline import preserves legacy data and metadata; rejects lossy/nonempty imports atomically', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kirka-import-'));
  const source = path.join(directory, 'source.sqlite');
  const target = path.join(directory, 'target.sqlite');
  const badTarget = path.join(directory, 'bad.sqlite');
  const db = new SqliteDatabase(source);
  try {
    const media = new FakeMedia();
    const importer = new TelegramImporter(db, media, { ...environment(db), SOURCE_CHANNEL_ID: '-100123' }, async url =>
      String(url).endsWith('/getFile') ? Response.json({ ok: true, result: { file_path: 'test.png' } }) : new Response(png), NOW);
    await importer.process({ message_id: 5, date: 1700000000, media_group_id: 'album', chat: { id: -100123, type: 'channel' }, caption: 'Test\n1800 руб', photo: [{ file_id: 'test-file' }] });
    db.raw.exec(`INSERT INTO settings VALUES(1,'{"storeTitle":"Preserved"}',3);
      INSERT INTO telegram_updates VALUES(7,'SENT',0,1);
      CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY, name TEXT);
      INSERT INTO d1_migrations VALUES(1,'0001_catalog.sql');
      ALTER TABLE products DROP COLUMN telegram_sync_state;`);
    const tables = db.raw.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name <> 'd1_migrations' ORDER BY name").all().map(row => row.name);
    const sourceBytes = readFileSync(source);
    assert.equal(run('scripts/migrate-sqlite.mjs', target).status, 0);
    const imported = run('scripts/import-d1-sqlite.mjs', target, ['--', source]);
    assert.equal(imported.status, 0, imported.stderr);
    assert.deepEqual(readFileSync(source), sourceBytes);
    const copy = new SqliteDatabase(target, false);
    try {
      for (const table of tables) {
        const columns = db.raw.prepare(`PRAGMA table_info("${table}")`).all().map(row => `"${row.name}"`).join(',');
        assert.deepEqual(copy.raw.prepare(`SELECT ${columns} FROM "${table}" ORDER BY rowid`).all(), db.raw.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all(), table);
      }
      assert.equal(copy.raw.prepare('SELECT telegram_sync_state FROM products').get().telegram_sync_state, '{}');
      assert.deepEqual(copy.raw.prepare('PRAGMA foreign_key_check').all(), []);
    } finally { copy.close(); }
    assert.notEqual(run('scripts/import-d1-sqlite.mjs', target, [source]).status, 0);
    db.raw.exec("ALTER TABLE telegram_posts ADD COLUMN future_metadata TEXT DEFAULT 'must not lose'");
    assert.equal(run('scripts/migrate-sqlite.mjs', badTarget).status, 0);
    const rejected = run('scripts/import-d1-sqlite.mjs', badTarget, [source]);
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /missing columns/);
    const empty = new SqliteDatabase(badTarget, false);
    try {
      assert.equal(empty.raw.prepare('SELECT count(*) n FROM products').get().n, 0);
      assert.equal(empty.raw.prepare('SELECT count(*) n FROM assets').get().n, 0);
    } finally { empty.close(); }
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }); }
});
