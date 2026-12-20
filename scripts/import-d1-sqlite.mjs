import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const sourceArgument = process.argv.slice(2).filter(value => value !== '--')[0]?.trim();
const targetArgument = process.env.DATABASE_PATH?.trim();
if (!sourceArgument || !targetArgument)
    throw new Error('Usage: DATABASE_PATH=/path/kirka.sqlite pnpm db:import:d1 -- /path/d1-export.sqlite');
const source = path.resolve(sourceArgument);
const target = path.resolve(targetArgument);
if (source === target)
    throw new Error('Source and target databases must be different files');
if (!existsSync(source) || !existsSync(target))
    throw new Error('Source export and migrated target database must both exist');

const quote = value => `"${value.replaceAll('"', '""')}"`;
const database = new DatabaseSync(target);
try {
    database.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
    database.prepare('ATTACH DATABASE ? AS d1').run(source);
    const ignored = new Set(['d1_migrations', 'schema_migrations']);
    const tableNames = schema => database.prepare(`SELECT name FROM ${schema}.sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all().map(row => row.name);
    const sourceTables = tableNames('d1').filter(name => !ignored.has(name));
    const targetTables = new Set(tableNames('main'));
    const unsupported = sourceTables.filter(name => !targetTables.has(name));
    if (unsupported.length)
        throw new Error(`Target schema is missing D1 tables: ${unsupported.join(', ')}`);

    for (const table of targetTables) {
        if (ignored.has(table)) continue;
        const condition = table === 'categories' ? "id <> 'uncategorized'" : '1';
        const count = Number(database.prepare(`SELECT count(*) AS count FROM main.${quote(table)} WHERE ${condition}`).get().count);
        const total = Number(database.prepare(`SELECT count(*) AS count FROM main.${quote(table)}`).get().count);
        if (count || (table === 'categories' ? total > 1 : total > 0))
            throw new Error(`Target is not empty (${table}); import refused`);
    }

    database.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;');
    try {
        for (const table of sourceTables) {
            const sourceColumns = new Set(database.prepare(`PRAGMA d1.table_info(${quote(table)})`).all().map(row => row.name));
            const targetColumns = database.prepare(`PRAGMA main.table_info(${quote(table)})`).all().map(row => row.name);
            const missing = [...sourceColumns].filter(name => !targetColumns.includes(name));
            if (missing.length)
                throw new Error(`Target schema is missing columns in ${table}: ${missing.join(', ')}`);
            const columns = targetColumns.filter(name => sourceColumns.has(name));
            if (!columns.length)
                throw new Error(`No compatible columns for ${table}`);
            const list = columns.map(quote).join(', ');
            const sourceHasSeed = table === 'categories' && Number(database.prepare("SELECT count(*) AS count FROM d1.categories WHERE id='uncategorized'").get().count) === 1;
            if (sourceHasSeed)
                database.exec("DELETE FROM main.categories WHERE id='uncategorized'");
            database.exec(`INSERT INTO main.${quote(table)} (${list}) SELECT ${list} FROM d1.${quote(table)}`);
            const sourceCount = Number(database.prepare(`SELECT count(*) AS count FROM d1.${quote(table)}`).get().count);
            const targetCount = Number(database.prepare(`SELECT count(*) AS count FROM main.${quote(table)}`).get().count);
            const expected = sourceCount + (table === 'categories' && !sourceHasSeed ? 1 : 0);
            if (targetCount !== expected)
                throw new Error(`Row count validation failed for ${table}`);
        }
        const violations = database.prepare('PRAGMA foreign_key_check').all();
        if (violations.length)
            throw new Error(`Foreign key validation failed (${violations.length} violation(s))`);
        database.exec('COMMIT;');
    }
    catch (error) {
        database.exec('ROLLBACK;');
        throw error;
    }
    finally {
        database.exec('PRAGMA foreign_keys=ON;');
    }
    console.log(`Imported ${sourceTables.length} application tables from the offline D1 export.`);
}
finally {
    database.close();
}
