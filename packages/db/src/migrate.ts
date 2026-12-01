import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { connect } from './index';

export const MIGRATIONS = fileURLToPath(new URL('../migrations', import.meta.url));

/** 확장을 켜고 마이그레이션을 끝까지 (이미 한 것은 건너뛴다). folder는 테스트가 일부만 돌릴 때 */
export async function runMigrations(url: string | undefined, folder = MIGRATIONS): Promise<void> {
  const { db, client } = connect(url);
  try {
    await client`create extension if not exists pgcrypto`;
    // 검색 오타 교정 (03-03): 낱말 비슷함(similarity)
    await client`create extension if not exists pg_trgm`;
    await migrate(db, { migrationsFolder: folder });
  } finally { await client.end(); }
}

// pnpm db:migrate [url]
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.argv[2] ?? process.env.DATABASE_URL;
  await runMigrations(url);
  console.log('migrated', url?.replace(/\/\/[^@]*@/, '//'));
}
