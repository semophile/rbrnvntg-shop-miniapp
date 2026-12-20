import {readFileSync} from 'node:fs';
import {PostgresDatabase} from '../.build/server/postgres.js';
const s=JSON.parse(readFileSync('.env.deployment-secrets.json','utf8').replace(/^\uFEFF/,''));const db=new PostgresDatabase(s.DATABASE_URL);
console.log(JSON.stringify((await db.prepare('SELECT update_id,state FROM telegram_updates ORDER BY created_at DESC LIMIT 10').all()).results));
console.log(JSON.stringify((await db.prepare('SELECT publication,count(*) AS count FROM products GROUP BY publication').all()).results));process.exit(0);
