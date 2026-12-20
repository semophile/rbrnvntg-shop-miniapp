import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { PostgresDatabase } from '../.build/server/postgres.js';

test('production lock uses a dedicated transaction while durable writes and batches survive transport failures', async () => {
    const original = pg.Pool;
    const clients = [], writes = [];
    pg.Pool = class {
        constructor(options) { assert.equal(options.max, 2); }
        async query(sql, values) { writes.push({ sql, values }); return { rows: [{ id: 'saved' }], rowCount: 1 }; }
        async connect() {
            const calls = [], client = {
                calls, released: false,
                async query(sql, values) {
                    calls.push({ sql, values });
                    if (sql.includes('FAIL')) throw new Error('SQL failure');
                    return { rows: [], rowCount: 1 };
                },
                release() { this.released = true; },
            };
            clients.push(client); return client;
        }
    };
    try {
        const db = new PostgresDatabase('postgresql://rbrnvntg_app.ref:unused@localhost:6543/postgres');
        await db.runImportExclusive(async () => {
            assert.deepEqual(await db.prepare('SELECT id FROM products WHERE id=?').bind('item').first(), { id: 'saved' });
            await db.batch([db.prepare('UPDATE products SET title=? WHERE id=?').bind('Title', 'item')]);
        });
        assert.equal(writes.length, 1);
        assert.equal(clients.length, 2);
        assert.equal(clients[0].calls[0].sql, 'BEGIN');
        assert.ok(clients[0].calls.some(c => c.sql === "SET LOCAL lock_timeout = '8s'"));
        assert.deepEqual(clients[0].calls.find(c => c.sql.includes('pg_advisory_xact_lock')).values, ['rbrnvntg:forwarded-import']);
        assert.equal(clients[0].calls.at(-1).sql, 'COMMIT');
        assert.deepEqual(clients[1].calls.map(c => c.sql), ['BEGIN', 'UPDATE rbrnvntg.rbrnvntg_products SET title=$1 WHERE id=$2', 'COMMIT']);
        await assert.rejects(db.runImportExclusive(async () => {
            await db.prepare('UPDATE forwarded_posts SET imported=1 WHERE receipt_key=?').bind('receipt').run();
            throw new Error('Telegram transport failure');
        }), /Telegram transport/);
        assert.equal(writes.length, 2, 'receipt was written outside coordination transaction');
        assert.equal(clients[2].calls.at(-1).sql, 'ROLLBACK');
        assert.ok(clients.every(c => c.released));
    } finally { pg.Pool = original; }
});