// 01-02: 빈 DB에 처음부터, 예전 DB에 이어서 — 둘 다 끝까지 되고, 이어서 해도 있던 데이터가 남는다 (DATABASE_URL_TEST의 서버에 임시 DB를 만든다)
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, runMigrations } from '../src/migrate';

const base = process.env.DATABASE_URL_TEST;
describe.skipIf(!base)('migrations', () => {
  const admin = postgres(base!.replace(/\/[^/?]+(\?|$)/, '/postgres$1'), { max: 1, onnotice: () => {} });
  const made: string[] = [];
  const fresh = async () => {
    const name = `lefa_migrate_${Date.now()}_${made.length}`;
    await admin.unsafe(`create database ${name}`); made.push(name);
    return base!.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
  };
  const journal = JSON.parse(readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  afterAll(async () => { for (const n of made) await admin.unsafe(`drop database if exists ${n} with (force)`); await admin.end(); });

  it('runs every migration on an empty database, and again without changes', async () => {
    const url = await fresh();
    await runMigrations(url);
    await runMigrations(url); // 두 번째는 할 것이 없다
    const db = postgres(url, { max: 1 });
    const [{ n }] = await db`select count(*)::int as n from drizzle.__drizzle_migrations`;
    expect(n).toBe(journal.entries.length);
    const tables = (await db`select table_name from information_schema.tables where table_schema = 'public'`).map((r) => r.table_name);
    expect(tables).toEqual(expect.arrayContaining(['users', 'projects', 'revisions', 'rate_hits', 'api_tokens']));
    await db.end();
  });

  it('upgrades a database made by an older version and keeps its data', async () => {
    const url = await fresh();
    // 앞의 절반만 있는 마이그레이션 폴더 = 예전 버전
    const half = Math.floor(journal.entries.length / 2);
    const old = mkdtempSync(join(tmpdir(), 'lefa-migrations-'));
    cpSync(MIGRATIONS, old, { recursive: true });
    writeFileSync(join(old, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, half) }));
    await runMigrations(url, old);
    const db = postgres(url, { max: 1 });
    const [u] = await db`insert into users (email, password_hash) values ('old@t.local', 'x') returning id`;
    await db`insert into profiles (user_id, display_name, handle) values (${u!.id}, 'Old timer', 'oldtimer')`;
    const [p] = await db`insert into projects (owner_id, title, slug, permissions) values (${u!.id}, 'Old castle', 'old-castle', ${db.json({ viewModel: 'everyone' })}) returning id`;
    await runMigrations(url); // 나머지
    const [{ n }] = await db`select count(*)::int as n from drizzle.__drizzle_migrations`;
    expect(n).toBe(journal.entries.length);
    const [kept] = await db`select pr.title, pr.kind, pr.permissions is not null as has_permissions, pf.handle from projects pr join profiles pf on pf.user_id = pr.owner_id where pr.id = ${p!.id}`;
    expect(kept).toMatchObject({ title: 'Old castle', handle: 'oldtimer' });
    // 나중에 생긴 열은 기본값으로 채워진다 (예: 0031 토큰 범위)
    const [tok] = await db`insert into api_tokens (id, user_id, name, prefix) values ('h', ${u!.id}, 'Litor', 'lefa_xxxx') returning scope`;
    expect(tok!.scope).toBe('full');
    await db.end();
  });
});
