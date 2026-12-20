import test from 'node:test';
import assert from 'node:assert/strict';
import { postgresSql } from '../.build/server/postgres.js';

test('Postgres adapter keeps catalog queries inside the RBRNVNTG schema', () => {
    assert.equal(
        postgresSql('SELECT id,title,sort_order AS sortOrder FROM categories WHERE id=?'),
        'SELECT id,title,sort_order AS "sortOrder" FROM rbrnvntg.rbrnvntg_categories WHERE id=$1',
    );
    assert.equal(
        postgresSql('SELECT p.id FROM products p LEFT JOIN product_images pi ON pi.product_id=p.id WHERE p.size=? OR EXISTS(SELECT 1 FROM json_each(p.size_options) WHERE value=?)'),
        'SELECT p.id FROM rbrnvntg.rbrnvntg_products p LEFT JOIN rbrnvntg.rbrnvntg_product_images pi ON pi.product_id=p.id WHERE p.size=$1 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.size_options::jsonb) AS sizes(value) WHERE sizes.value=$2)',
    );
    assert.equal(
        postgresSql('INSERT OR IGNORE INTO forwarded_posts(receipt_key,source_key) VALUES(?,?)'),
        'INSERT INTO rbrnvntg.rbrnvntg_forwarded_posts(receipt_key,source_key) VALUES($1,$2) ON CONFLICT DO NOTHING',
    );
});
