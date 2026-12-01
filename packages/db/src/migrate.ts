import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { connect } from './index';

const url = process.argv[2] ?? process.env.DATABASE_URL;
const { db, client } = connect(url);
await client`create extension if not exists pgcrypto`;
// 검색 오타 교정 (03-03): 낱말 비슷함(similarity)
await client`create extension if not exists pg_trgm`;
await migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
await client.end();
console.log('migrated', url?.replace(/\/\/[^@]*@/, '//'));
