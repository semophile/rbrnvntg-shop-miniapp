import { DatabaseSync } from 'node:sqlite';
import type { Database, SqlResult, SqlValue, Statement } from '../worker/types.ts';

/** SQLite implementation of the small D1-shaped database port used by the app. */
export class SqliteDatabase implements Database {
    readonly raw: DatabaseSync;

    constructor(filename: string) {
        this.raw = new DatabaseSync(filename);
        this.raw.exec(`
            PRAGMA foreign_keys = ON;
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA busy_timeout = 5000;
        `);
    }

    prepare(sql: string): Statement {
        return new SqliteStatement(this.raw, sql);
    }

    async batch<T = Record<string, unknown>>(queries: Statement[]): Promise<SqlResult<T>[]> {
        this.raw.exec('BEGIN IMMEDIATE');
        try {
            const results = queries.map(query => {
                if (!(query instanceof SqliteStatement))
                    throw new TypeError('SQLite batch received an incompatible statement');
                return query.execute<T>();
            });
            this.raw.exec('COMMIT');
            return results;
        }
        catch (error) {
            this.raw.exec('ROLLBACK');
            throw error;
        }
    }

    close(): void {
        this.raw.close();
    }
}

class SqliteStatement implements Statement {
    constructor(
        private readonly database: DatabaseSync,
        private readonly sql: string,
        private readonly values: SqlValue[] = [],
    ) { }

    bind(...values: SqlValue[]): Statement {
        return new SqliteStatement(this.database, this.sql, values);
    }

    execute<T = Record<string, unknown>>(): SqlResult<T> {
        const statement = this.database.prepare(this.sql);
        const hasRows = statement.columns().length > 0;
        const results = hasRows ? statement.all(...this.values) as T[] : [];
        const changes = hasRows
            ? /^\s*(SELECT|PRAGMA)/i.test(this.sql) ? 0 : Number(this.database.prepare('SELECT changes() AS count').get()?.count ?? 0)
            : Number(statement.run(...this.values).changes);
        return { success: true, results, meta: { changes } };
    }

    async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
        const row = this.execute<Record<string, unknown>>().results[0];
        if (!row)
            return null;
        return (column ? row[column] : row) as T;
    }

    async all<T = Record<string, unknown>>(): Promise<SqlResult<T>> {
        return this.execute<T>();
    }

    async run<T = Record<string, unknown>>(): Promise<SqlResult<T>> {
        return this.execute<T>();
    }
}
