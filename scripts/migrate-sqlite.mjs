import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = process.env.DATABASE_PATH?.trim();
if (!databasePath)
    throw new Error('Missing DATABASE_PATH');
const filename = path.resolve(databasePath);
mkdirSync(path.dirname(filename), { recursive: true });
const database = new DatabaseSync(filename);

try {
    database.exec(`
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name TEXT PRIMARY KEY,
            checksum TEXT NOT NULL,
            applied_at INTEGER NOT NULL
        );
    `);
    const files = readdirSync(path.join(root, 'migrations'))
        .filter(name => /^\d+_[a-z0-9_]+\.sql$/i.test(name))
        .sort((a, b) => a.localeCompare(b));
    const find = database.prepare('SELECT checksum FROM schema_migrations WHERE name = ?');
    const record = database.prepare('INSERT INTO schema_migrations(name, checksum, applied_at) VALUES(?, ?, ?)');
    let applied = 0;
    for (const name of files) {
        const sql = readFileSync(path.join(root, 'migrations', name), 'utf8');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const previous = find.get(name);
        if (previous) {
            if (previous.checksum !== checksum)
                throw new Error(`Applied migration changed: ${name}`);
            continue;
        }
        database.exec('BEGIN IMMEDIATE');
        try {
            database.exec(sql);
            record.run(name, checksum, Date.now());
            database.exec('COMMIT');
            applied++;
        }
        catch (error) {
            database.exec('ROLLBACK');
            throw error;
        }
    }
    console.log(`SQLite migrations: ${applied} applied, ${files.length - applied} already present.`);
}
finally {
    database.close();
}
