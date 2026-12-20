import pg from 'pg';
import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import type { Database, SqlResult, SqlValue, Statement } from '../worker/types.ts';
import { STORE_NAMESPACE, STORE_DATABASE_ROLE } from '../shared/deployment.ts';

const tables = [
    'telegram_album_groups', 'forwarded_notifications', 'forwarded_photos',
    'forwarded_posts', 'telegram_updates', 'telegram_posts', 'upload_intents',
    'product_images', 'rate_limits', 'categories', 'products', 'settings', 'assets',
];
const tablePattern = new RegExp(`\\b(${tables.join('|')})\\b`, 'g');

// The shared catalog uses a small D1-shaped SQL port. Keep its queries and
// translate only the SQLite syntax and table names at the Postgres boundary.
export function postgresSql(source: string): string {
    let sql = source.replace(/INSERT OR IGNORE INTO/i, 'INSERT INTO');
    const ignoreConflict = sql !== source;
    sql = sql.replace(/json_each\(p\.size_options\)/g, 'jsonb_array_elements_text(p.size_options::jsonb) AS sizes(value)')
        .replace(/WHERE value=\?/g, 'WHERE sizes.value=?')
        .replace(/\bAS sortOrder\b/g, 'AS "sortOrder"')
        .replace(tablePattern, table => `${STORE_NAMESPACE}.${STORE_NAMESPACE}_${table}`);
    if (ignoreConflict)
        sql += ' ON CONFLICT DO NOTHING';
    let index = 0;
    return sql.replace(/\?/g, () => `$${++index}`);
}

pg.types.setTypeParser(20, (value: string) => Number(value));

export class PostgresDatabase implements Database {
    private readonly pool: pg.Pool;

    constructor(connectionString: string) {
        const connection = new URL(connectionString);
        const username = decodeURIComponent(connection.username);
        if (!['postgres:', 'postgresql:'].includes(connection.protocol) ||
            (username !== STORE_DATABASE_ROLE && !username.startsWith(`${STORE_DATABASE_ROLE}.`)))
            throw new Error('DATABASE_URL must use the dedicated store application role');
        this.pool = new pg.Pool({
            connectionString, max: 2, connectionTimeoutMillis: 8000,
            idleTimeoutMillis: 10000,
            ssl: { ca: readFileSync(new URL('./supabase-prod-ca-2021.crt', import.meta.url), 'utf8'), rejectUnauthorized: true },
        });
    }

    prepare(sql: string): Statement {
        return new PostgresStatement(this.pool, sql);
    }

    // Transaction-scoped advisory locks work with Supabase's transaction pooler.
    // Every import in this namespace shares the lock, including repeated albums
    // whose new Telegram delivery IDs differ from the original delivery.
    async runImportExclusive<T>(work: () => Promise<T>): Promise<T> {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL lock_timeout = '8s'");
            await client.query("SET LOCAL statement_timeout = '45s'");
            // A killed Vercel invocation must not leave an advisory lock behind.
            // This exceeds api/index.mjs maxDuration (60s).
            await client.query("SET LOCAL idle_in_transaction_session_timeout = '65s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${STORE_NAMESPACE}:forwarded-import`]);
            // Keep the lock transaction separate: uploaded photo receipts and
            // notification claims must survive a later transport failure.
            const result = await work();
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally { client.release(); }
    }

    async batch<T = Record<string, unknown>>(queries: Statement[]): Promise<SqlResult<T>[]> {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const result: SqlResult<T>[] = [];
            for (const query of queries) {
                if (!(query instanceof PostgresStatement))
                    throw new TypeError('Postgres batch received an incompatible statement');
                result.push(await query.execute<T>(client));
            }
            await client.query('COMMIT');
            return result;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    }
}

class PostgresStatement implements Statement {
    constructor(
        private readonly pool: pg.Pool,
        private readonly sql: string,
        private readonly values: SqlValue[] = [],
    ) { }

    bind(...values: SqlValue[]): Statement {
        return new PostgresStatement(this.pool, this.sql, values);
    }

    async execute<T = Record<string, unknown>>(client?: pg.Pool | PoolClient): Promise<SqlResult<T>> {
        const result = await (client ?? this.pool).query(postgresSql(this.sql), this.values);
        return {
            success: true,
            results: result.rows as T[],
            meta: { changes: /^\s*SELECT\b/i.test(this.sql) ? 0 : result.rowCount ?? 0 },
        };
    }

    async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
        const row = (await this.execute<Record<string, unknown>>()).results[0];
        return row ? (column ? row[column] : row) as T : null;
    }

    all<T = Record<string, unknown>>(): Promise<SqlResult<T>> {
        return this.execute<T>();
    }

    run<T = Record<string, unknown>>(): Promise<SqlResult<T>> {
        return this.execute<T>();
    }
}
