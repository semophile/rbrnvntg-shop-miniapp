// The production VPS adapter, with isolated fixture databases.
import { readFileSync, readdirSync } from 'node:fs';
import { SqliteDatabase as RuntimeDatabase } from '../../.build/server/sqlite.js';
export class SqliteDatabase extends RuntimeDatabase {
  constructor(filename = ':memory:', migrate = true) {
    super(filename);
    if (migrate) {
      const directory = new URL('../../migrations/', import.meta.url);
      for (const name of readdirSync(directory).filter(name => /^\d+_.*\.sql$/.test(name)).sort())
        this.raw.exec(readFileSync(new URL(name, directory), 'utf8'));
    }
  }
}
