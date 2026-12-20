import type { Database } from './types.ts';

const locks = new WeakMap<Database, Promise<unknown>>();
export async function runImportExclusive<T>(db: Database, work: () => Promise<T>): Promise<T> {
    const previous = locks.get(db) ?? Promise.resolve();
    const production = db as Database & { runImportExclusive?: <R>(work: () => Promise<R>) => Promise<R> };
    const pending = previous.catch(() => undefined).then(() => production.runImportExclusive ? production.runImportExclusive(work) : work());
    locks.set(db, pending);
    try { return await pending; }
    finally { if (locks.get(db) === pending) locks.delete(db); }
}
