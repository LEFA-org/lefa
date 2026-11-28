import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { connect } from './index';

const url = process.argv[2] ?? process.env.DATABASE_URL;
const { db, client } = connect(url);
await client`create extension if not exists pgcrypto`;
await migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
await client.end();
console.log('migrated', url?.replace(/\/\/[^@]*@/, '//'));
