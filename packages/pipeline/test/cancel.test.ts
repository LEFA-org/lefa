// 변환 취소를 워커가 지키는지 — 테스트 DB만 있으면 돈다. 변환기 대신 오래 걸리는 가짜 스크립트를 쓴다
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { connect, DEFAULT_PERMISSIONS, profiles, projects, revisions, users } from '@lefa/db';
import { CANCELLED_STEP, convertRevision, exists, put } from '../src';

describe.skipIf(!process.env.DATABASE_URL_TEST)('cancelling a conversion', () => {
  const { db, client } = connect(process.env.DATABASE_URL_TEST);
  const bin = process.env.LITOR_PACK_BIN;
  let projectId = '';
  let n = 0;

  beforeAll(async () => {
    const stamp = Date.now();
    const [u] = await db.insert(users).values({ email: `cancel-${stamp}@test.local`, passwordHash: 'x' }).returning();
    await db.insert(profiles).values({ userId: u!.id, displayName: 'Owner' });
    const [p] = await db.insert(projects).values({ ownerId: u!.id, slug: `cancel-${stamp}`, title: 'Cancel', permissions: DEFAULT_PERMISSIONS }).returning();
    projectId = p!.id;
    // 30초 동안 아무것도 하지 않는 "변환기"
    const dir = mkdtempSync(join(tmpdir(), 'lefa-slow-pack-'));
    const slow = join(dir, 'litor-pack');
    writeFileSync(slow, '#!/bin/sh\nsleep 30\n');
    chmodSync(slow, 0o755);
    process.env.LITOR_PACK_BIN = slow;
  });
  afterEach(() => undefined);
  afterAll(async () => {
    if (bin === undefined) delete process.env.LITOR_PACK_BIN; else process.env.LITOR_PACK_BIN = bin;
    await client.end();
  });

  async function revision() {
    n += 1;
    const key = `sources/cancel-test/${projectId}/${n}/model.ldr`;
    await put(key, new TextEncoder().encode('0 FILE model.ldr\n'));
    const [r] = await db.insert(revisions).values({ projectId, number: n, source: 'litor', sourceFileKey: key, sourceFileName: 'model.ldr' }).returning();
    return r!.id;
  }
  const cancel = (id: string) => db.update(revisions).set({ status: 'failed', failure: { step: CANCELLED_STEP, message: 'The conversion was cancelled.' } }).where(eq(revisions.id, id));

  it('stops the converter within a couple of seconds and keeps the cancellation', async () => {
    const id = await revision();
    const started = Date.now();
    const run = convertRevision(db, id, { sync: true });
    await new Promise((r) => setTimeout(r, 400));
    const [mid] = await db.select().from(revisions).where(eq(revisions.id, id));
    expect(mid!.status).toBe('converting');
    await cancel(id);
    const r = await run;
    expect(Date.now() - started).toBeLessThan(10_000); // 30초짜리 변환기를 기다리지 않았다
    expect(r).toMatchObject({ ok: false, failure: { step: CANCELLED_STEP } });
    const [row] = await db.select().from(revisions).where(eq(revisions.id, id));
    expect(row).toMatchObject({ status: 'failed', failure: { step: CANCELLED_STEP }, packageKey: null });
    expect(await exists(`packages/${projectId}/${id}`)).toBeNull();
  });

  it('does nothing for a version cancelled before the worker took it', async () => {
    const id = await revision();
    await cancel(id);
    const r = await convertRevision(db, id);
    expect(r).toMatchObject({ ok: false, failure: { step: CANCELLED_STEP } });
    const [row] = await db.select().from(revisions).where(eq(revisions.id, id));
    expect(row).toMatchObject({ status: 'failed', failure: { step: CANCELLED_STEP } });
  });
});
