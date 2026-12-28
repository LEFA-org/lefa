// Litor API 통합 테스트 — 테스트 DB: 변환 다시 · 취소, Publish 전 핀 영향, 피드백 ETag(304), 프로젝트 없는 Wanted List (docs/litor-api.md)
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('Litor API: conversions, pin impact, feedback ETag, Wanted without a project', () => {
  let app: typeof import('../src/server')['default'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let owner = ''; let token = ''; let otherToken = '';
  let projectId = ''; let otherProjectId = ''; let emptyProjectId = '';
  const rev: Record<number, string> = {};
  const pins: Record<string, string> = {};
  let storage = '';

  const call = (path: string, init: RequestInit & { as?: string | null } = {}) => {
    const { as = token, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (as) headers.set('authorization', `Bearer ${as}`);
    if (typeof rest.body === 'string') headers.set('content-type', 'application/json');
    return app.request(`/api/litor/v1${path}`, { ...rest, headers });
  };
  const post = (path: string, body?: unknown, as?: string | null) => call(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), as });
  const jsonOf = async (r: Response) => r.json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const revisionRow = async (id: string) => (await db.select().from(t.revisions).where(o.eq(t.revisions.id, id)))[0]!;
  const jobsOf = (id: string) => db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'convert_revision'), o.sql`${t.jobs.payload}->>'revisionId' = ${id}`));
  const writePackage = (key: string, files: Record<string, unknown>) => {
    mkdirSync(join(storage, key), { recursive: true });
    for (const [name, body] of Object.entries(files)) writeFileSync(join(storage, key, `${name}.json`), JSON.stringify(body));
  };
  const parts = (instances: { id: string; part: number; color: number; transform: number[] }[]) =>
    ({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3023', name: 'Plate 1 x 2' }], colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }], instances });

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-litor-'));
    process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    ({ default: app } = await import('../src/server'));
    const { createToken } = await import('../src/lib/tokens');
    const { put } = await import('../src/lib/storage');
    const stamp = Date.now();
    const [u1, u2, u3] = await db.insert(t.users).values([{ email: `lpt-owner-${stamp}@t.local`, passwordHash: 'x' }, { email: `lpt-fan-${stamp}@t.local`, passwordHash: 'x' }, { email: `lpt-other-${stamp}@t.local`, passwordHash: 'x' }]).returning();
    owner = u1!.id;
    await db.insert(t.profiles).values([{ userId: owner, displayName: 'Owner' }, { userId: u2!.id, displayName: 'Fan' }, { userId: u3!.id, displayName: 'Other' }]);
    token = await createToken(owner, 'Litor on test');
    otherToken = await createToken(u3!.id, 'Litor on other');
    const [p, q, e] = await db.insert(t.projects).values([
      { ownerId: owner, slug: `rover-${stamp}`, title: 'Rover', permissions: t.DEFAULT_PERMISSIONS, status: 'published' },
      { ownerId: u3!.id, slug: `other-${stamp}`, title: 'Other', permissions: t.DEFAULT_PERMISSIONS },
      { ownerId: owner, slug: `empty-${stamp}`, title: 'Empty', permissions: t.DEFAULT_PERMISSIONS },
    ]).returning();
    projectId = p!.id; otherProjectId = q!.id; emptyProjectId = e!.id;
    // v1 (현재): 부품 1 · 2 · 3 · 4. v2: 1 그대로, 2 움직임, 3 빠짐, 4 다른 부품. v3 실패, v4 변환 중, v5 기다림
    const v1 = `packages/${projectId}/v1`; const v2 = `packages/${projectId}/v2`;
    writePackage(v1, { parts: parts([{ id: '1', part: 0, color: 4, transform: I }, { id: '2', part: 0, color: 4, transform: I }, { id: '3', part: 1, color: 4, transform: I }, { id: '4', part: 0, color: 4, transform: I }]) });
    writePackage(v2, {
      parts: parts([{ id: '1', part: 0, color: 4, transform: I }, { id: '2', part: 0, color: 4, transform: at(8) }, { id: '4', part: 1, color: 4, transform: I }]),
      revision: { added: [], removed: ['3'], moved: ['2'], recolored: [], replaced: ['4'] },
    });
    for (const n of [3, 4, 5]) await put(`sources/${projectId}/s${n}/model.ldr`, new TextEncoder().encode('0 FILE model.ldr\n'));
    const rows = await db.insert(t.revisions).values([
      { projectId, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: v1 },
      { projectId, number: 2, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: v2 },
      { projectId, number: 3, source: 'litor', sourceFileKey: `sources/${projectId}/s3/model.ldr`, sourceFileName: 'model.ldr', status: 'failed', failure: { step: 'parse', message: 'bad line 3' } },
      { projectId, number: 4, source: 'litor', sourceFileKey: `sources/${projectId}/s4/model.ldr`, sourceFileName: 'model.ldr', status: 'converting' },
      { projectId, number: 5, source: 'litor', sourceFileKey: `sources/${projectId}/s5/model.ldr`, sourceFileName: 'model.ldr', status: 'uploaded' },
      { projectId: otherProjectId, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'b.litor', status: 'failed' },
    ]).returning();
    rows.slice(0, 5).forEach((r) => { rev[r.number] = r.id; });
    await db.update(t.projects).set({ currentRevisionId: rev[1] }).where(o.eq(t.projects.id, projectId));
    // v3의 처음 작업은 Sync, v4는 도는 중, v5는 기다리는 중
    await db.insert(t.jobs).values([
      { kind: 'convert_revision', payload: { revisionId: rev[3], makeCurrent: false, sync: true }, status: 'done' },
      { kind: 'convert_revision', payload: { revisionId: rev[4], makeCurrent: false, sync: true }, status: 'running', lockedAt: new Date() },
      { kind: 'convert_revision', payload: { revisionId: rev[5], makeCurrent: true }, status: 'queued' },
    ]);
    const cam = { position: [0, 0, 100] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40 };
    const cs = await db.insert(t.comments).values(['keeps', 'moves', 'gone', 'swapped', 'surface', 'done', 'deleted'].map((body) => ({ authorId: u2!.id, targetKind: 'project' as const, targetId: projectId, body, ...(body === 'deleted' ? { deletedAt: new Date() } : {}) }))).returning();
    cs.forEach((c) => { pins[c.body] = c.id; });
    const pin = (body: string, number: number, partId: bigint | null, status: 'open' | 'resolved' | 'needs_review' = 'open') =>
      ({ commentId: pins[body]!, revisionId: rev[1]!, number, anchorKind: partId === null ? 'surface' as const : 'part' as const, partId, localPoint: [0, 0, 0] as [number, number, number], camera: cam, status });
    await db.insert(t.annotations).values([pin('keeps', 1, 1n), pin('moves', 2, 2n), pin('gone', 3, 3n, 'needs_review'), pin('swapped', 4, 4n), pin('surface', 5, null), pin('done', 6, 3n, 'resolved'), pin('deleted', 7, 3n)]);
  });

  describe('conversion retry and cancel', () => {
    it('cancels a waiting conversion, keeps the version, and its queued job no longer runs', async () => {
      const r = await post(`/projects/${projectId}/revisions/5/cancel`);
      expect(r.status).toBe(200);
      const { revision } = await jsonOf(r);
      expect(revision).toMatchObject({ number: 5, status: 'failed', failure: { step: 'cancelled' } });
      expect(await jobsOf(rev[5]!)).toMatchObject([{ status: 'failed', error: 'cancelled' }]);
      // 두 번 보내도 그대로 200
      const again = await post(`/projects/${projectId}/revisions/5/cancel`);
      expect(again.status).toBe(200);
      expect((await jsonOf(again)).revision.failure.step).toBe('cancelled');
    });

    it('cancels a running one; the worker sees the status and stops (pipeline cancel.test)', async () => {
      const r = await post(`/projects/${projectId}/revisions/4/cancel`);
      expect(r.status).toBe(200);
      expect(await revisionRow(rev[4]!)).toMatchObject({ status: 'failed', failure: { step: 'cancelled' } });
    });

    it('refuses to cancel what is converted or failed on its own, and hides other people’s projects', async () => {
      const ready = await post(`/projects/${projectId}/revisions/1/cancel`);
      expect(ready.status).toBe(409);
      expect((await jsonOf(ready)).revision.status).toBe('ready');
      expect((await post(`/projects/${projectId}/revisions/3/cancel`)).status).toBe(409);
      expect((await post(`/projects/${projectId}/revisions/99/cancel`)).status).toBe(404);
      expect((await post(`/projects/${projectId}/revisions/abc/cancel`)).status).toBe(404);
      expect((await post(`/projects/${otherProjectId}/revisions/1/cancel`)).status).toBe(404);
      expect((await post(`/projects/${projectId}/revisions/5/cancel`, undefined, otherToken)).status).toBe(404);
      expect((await post(`/projects/${projectId}/revisions/5/cancel`, undefined, null)).status).toBe(401);
    });

    it('retries a failed conversion with its first job’s intent, once', async () => {
      const r = await post(`/projects/${projectId}/revisions/3/retry`);
      expect(r.status).toBe(202);
      expect((await jsonOf(r)).revision).toMatchObject({ number: 3, status: 'uploaded', failure: null });
      const queued = (await jobsOf(rev[3]!)).filter((j) => j.status === 'queued');
      expect(queued).toHaveLength(1);
      expect(queued[0]!.payload).toMatchObject({ revisionId: rev[3], makeCurrent: false, sync: true });
      // 이미 기다리는 중: 다시 넣지 않고 200
      const again = await post(`/projects/${projectId}/revisions/3/retry`);
      expect(again.status).toBe(200);
      expect((await jobsOf(rev[3]!)).filter((j) => j.status === 'queued')).toHaveLength(1);
    });

    it('retries a cancelled one with makeCurrent kept from its upload', async () => {
      const r = await post(`/projects/${projectId}/revisions/5/retry`);
      expect(r.status).toBe(202);
      const queued = (await jobsOf(rev[5]!)).filter((j) => j.status === 'queued');
      expect(queued).toHaveLength(1);
      expect(queued[0]!.payload).toMatchObject({ makeCurrent: true });
    });

    it('waits while a cancelled conversion is still stopping, and refuses a converted one', async () => {
      // v4의 작업은 아직 running (워커가 멈추는 중)
      const r = await post(`/projects/${projectId}/revisions/4/retry`);
      expect(r.status).toBe(409);
      expect((await jsonOf(r)).error).toMatch(/still stopping/);
      await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'revisionId' = ${rev[4]}`);
      expect((await post(`/projects/${projectId}/revisions/4/retry`)).status).toBe(202);
      expect((await post(`/projects/${projectId}/revisions/1/retry`)).status).toBe(409);
      expect((await post(`/projects/${otherProjectId}/revisions/1/retry`)).status).toBe(404);
    });

    it('replays a retry sent again with the same Idempotency-Key', async () => {
      await db.update(t.revisions).set({ status: 'failed', failure: { step: 'parse', message: 'x' } }).where(o.eq(t.revisions.id, rev[3]!));
      await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'revisionId' = ${rev[3]}`);
      const headers = { 'idempotency-key': `retry-${Date.now()}` };
      const a = await call(`/projects/${projectId}/revisions/3/retry`, { method: 'POST', headers });
      const b = await call(`/projects/${projectId}/revisions/3/retry`, { method: 'POST', headers });
      expect([a.status, b.status]).toEqual([202, 202]);
      expect(b.headers.get('idempotent-replayed')).toBe('true');
      expect((await jobsOf(rev[3]!)).filter((j) => j.status === 'queued')).toHaveLength(1);
    });

    it('holds a retry to the same limits as an upload: the hourly count and the queue for everyone', async () => {
      const limits = await import('../src/lib/limits');
      await db.update(t.revisions).set({ status: 'failed', failure: { step: 'parse', message: 'x' } }).where(o.inArray(t.revisions.id, [rev[3]!, rev[4]!, rev[5]!]));
      await db.update(t.jobs).set({ status: 'done' }).where(o.inArray(o.sql`${t.jobs.payload}->>'revisionId'`, [rev[3]!, rev[4]!, rev[5]!]));
      const refused = async (message: RegExp) => {
        const r = await post(`/projects/${projectId}/revisions/3/retry`);
        expect(r.status).toBe(429);
        expect(await jsonOf(r)).toMatchObject({ code: 'rate_limited', error: expect.stringMatching(message) });
        expect(await revisionRow(rev[3]!)).toMatchObject({ status: 'failed' });
        expect((await jobsOf(rev[3]!)).filter((j) => j.status === 'queued')).toHaveLength(0);
      };

      await limits.resetLimits(`upload:${owner}`);
      const [max, window] = limits.LIMITS.uploadsPerUser;
      for (let i = 0; i < max; i++) await limits.rateLimited(`upload:${owner}`, max, window);
      await refused(new RegExp(limits.SLOW_DOWN));
      await limits.resetLimits(`upload:${owner}`);

      const filler = await db.insert(t.jobs).values(Array.from({ length: limits.MAX_QUEUED_CONVERSIONS }, () => ({ kind: 'convert_revision', payload: { revisionId: '00000000-0000-0000-0000-000000000000', filler: true }, runAfter: new Date(Date.now() + 3600_000) }))).returning({ id: t.jobs.id });
      try { await refused(/converting a lot/); }
      finally { await db.delete(t.jobs).where(o.inArray(t.jobs.id, filler.map((j) => j.id))); }
      expect((await post(`/projects/${projectId}/revisions/3/retry`)).status).toBe(202);
    });
  });

  describe('pin impact before Publish', () => {
    it('says which open pins on the current version stay, move or are orphaned for a version', async () => {
      const r = await post(`/projects/${projectId}/pin-impact`, { revision: 2 });
      expect(r.status).toBe(200);
      const { impact } = await jsonOf(r);
      expect(impact).toMatchObject({ from: 1, to: 2, ready: true, total: 5, stay: 2, move: 2, orphaned: 1 });
      const by = Object.fromEntries(impact.pins.map((p: { body: string; outcome: string; reason: string }) => [p.body, [p.outcome, p.reason]]));
      expect(by).toEqual({ keeps: ['stay', 'carried'], moves: ['move', 'moved'], gone: ['orphaned', 'removed'], swapped: ['move', 'replaced'], surface: ['stay', 'carried'] });
      expect(impact.pins[0]).toMatchObject({ comment_id: pins.keeps, number: 1, part: '1', author: 'Fan' });
      // 미리 보기일 뿐 — 아무것도 옮기지 않았다
      const [a] = await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, pins.moves!));
      expect(a).toMatchObject({ revisionId: rev[1], status: 'open' });
    });

    it('works out the same for a model not uploaded yet, from its parts', async () => {
      const local = [
        { id: '1', part: '3001.dat', color: 4, transform: I.map((x, i) => (i === 12 ? x + 0.005 : x)) }, // 반올림만큼은 움직인 게 아니다
        { id: '2', part: '3001', color: 4, transform: I },
        { id: '3', part: '3023', color: 1, transform: I },
        { id: '9', part: '3001', color: 4, transform: I },
      ];
      const { impact } = await jsonOf(await post(`/projects/${projectId}/pin-impact`, { parts: local }));
      // Sync하면 litor-pack이 마지막으로 변환된 v2와 비교한다: 1 그대로, 2 움직임(v2에서는 x = 8), 3 다시 생김(added), 4 없음
      expect(impact).toMatchObject({ from: 1, to: null, ready: true, total: 5, stay: 3, move: 1, orphaned: 1 });
      const by = Object.fromEntries(impact.pins.map((p: { body: string; outcome: string; reason: string }) => [p.body, [p.outcome, p.reason]]));
      expect(by).toEqual({ keeps: ['stay', 'carried'], moves: ['move', 'moved'], gone: ['stay', 'carried'], swapped: ['orphaned', 'removed'], surface: ['stay', 'carried'] });
    });

    it('is empty for the current version itself and for a project never made current', async () => {
      expect((await jsonOf(await post(`/projects/${projectId}/pin-impact`, { revision: 1 }))).impact).toMatchObject({ from: 1, to: 1, stay: 5, move: 0, orphaned: 0 });
      expect((await jsonOf(await post(`/projects/${emptyProjectId}/pin-impact`, { parts: [] }))).impact).toMatchObject({ from: null, to: null, total: 0, pins: [] });
    });

    it('cannot tell for a version still converting', async () => {
      await db.update(t.revisions).set({ status: 'converting' }).where(o.eq(t.revisions.id, rev[5]!));
      expect((await jsonOf(await post(`/projects/${projectId}/pin-impact`, { revision: 5 }))).impact).toMatchObject({ from: 1, to: 5, ready: false, total: 5, pins: [] });
    });

    it('checks what it is sent and whose project it is', async () => {
      expect((await post(`/projects/${projectId}/pin-impact`, {})).status).toBe(400);
      expect((await post(`/projects/${projectId}/pin-impact`, { revision: 2, parts: [] })).status).toBe(400);
      expect((await post(`/projects/${projectId}/pin-impact`, { revision: 'two' })).status).toBe(400);
      expect((await post(`/projects/${projectId}/pin-impact`, { revision: 42 })).status).toBe(404);
      const bad = await post(`/projects/${projectId}/pin-impact`, { parts: [{ id: '1', part: '3001', color: 4, transform: I }, { id: 'x', part: '3001', color: 4, transform: I }] });
      expect(bad.status).toBe(400);
      expect((await jsonOf(bad)).error).toMatch(/^Part 2: id/);
      expect((await post(`/projects/${projectId}/pin-impact`, { parts: [{ id: '1', part: '3001', color: 4, transform: [1, 2] }] })).status).toBe(400);
      expect((await post(`/projects/${otherProjectId}/pin-impact`, { revision: 1 })).status).toBe(404);
      expect((await post(`/projects/${projectId}/pin-impact`, { revision: 2 }, otherToken)).status).toBe(404);
      expect((await post(`/projects/${projectId}/pin-impact`, { revision: 2 }, null)).status).toBe(401);
    });
  });

  describe('feedback ETag', () => {
    it('answers 304 with no body while nothing changed, and 200 once something did', async () => {
      const first = await call(`/projects/${projectId}/feedback`);
      expect(first.status).toBe(200);
      const etag = first.headers.get('etag')!;
      expect(etag).toMatch(/^"[\w-]+"$/);
      expect(first.headers.get('cache-control')).toBe('private, no-cache');
      const rows = (await jsonOf(first)).feedback;
      expect(rows.length).toBeGreaterThan(0);

      const same = await call(`/projects/${projectId}/feedback`, { headers: { 'if-none-match': etag } });
      expect(same.status).toBe(304);
      expect(same.headers.get('etag')).toBe(etag);
      expect(await same.text()).toBe('');
      expect((await call(`/projects/${projectId}/feedback`, { headers: { 'if-none-match': `"other", W/${etag}` } })).status).toBe(304);

      await db.update(t.annotations).set({ status: 'resolved' }).where(o.eq(t.annotations.commentId, pins.keeps!));
      const changed = await call(`/projects/${projectId}/feedback`, { headers: { 'if-none-match': etag } });
      expect(changed.status).toBe(200);
      expect(changed.headers.get('etag')).not.toBe(etag);
      // ?revision=N 은 그 목록의 ETag
      const one = await call(`/projects/${projectId}/feedback?revision=1`);
      expect(one.status).toBe(200);
      expect(one.headers.get('etag')).toBeTruthy();
    });

    it('still hides other people’s projects behind 404', async () => {
      expect((await call(`/projects/${projectId}/feedback`, { as: otherToken, headers: { 'if-none-match': '*' } })).status).toBe(404);
    });
  });

  describe('Wanted list without a project', () => {
    it('makes a list owned by the token’s user and on no project, summing lines', async () => {
      const r = await post('/wanted', { name: 'Moon base parts', lines: [{ part: '3001.DAT', color: 4, qty: 2 }, { part: '3001', color: 4, qty: 3 }, { part: '3023', color: 0, qty: 1 }] });
      expect(r.status).toBe(201);
      const { wanted } = await jsonOf(r);
      expect(wanted.url).toBe(`/library/wanted/${wanted.id}`);
      const [list] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, wanted.id));
      expect(list).toMatchObject({ ownerId: owner, name: 'Moon base parts', projectId: null, revisionId: null });
      const lines = await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, wanted.id));
      expect(lines.map((l) => [l.part, l.color, l.qty]).sort()).toEqual([['3001', 4, 5], ['3023', 0, 1]]);
    });

    it('names an unnamed list, and keeps the same limits as a project’s', async () => {
      const { wanted } = await jsonOf(await post('/wanted', { lines: [{ part: '3001', color: 4, qty: 1 }] }));
      const [list] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, wanted.id));
      expect(list!.name).toBe('Parts from Litor');
      expect((await post('/wanted', { lines: [] })).status).toBe(400);
      expect((await post('/wanted', { lines: Array.from({ length: 5001 }, (_, i) => ({ part: `p${i}`, color: 0, qty: 1 })) })).status).toBe(400);
      const bad = await post('/wanted', { lines: [{ part: '3001', color: 4, qty: 1 }, { part: '3001', color: 4, qty: 0 }] });
      expect(bad.status).toBe(400);
      expect((await jsonOf(bad)).error).toMatch(/^Line 2: qty/);
      expect((await post('/wanted', { revision: 2, lines: [{ part: '3001', color: 4, qty: 1 }] })).status).toBe(400);
      expect((await post('/wanted', { lines: [{ part: '3001', color: 4, qty: 1 }] }, null)).status).toBe(401);
    });

    it('leaves the project route as it was', async () => {
      const r = await post(`/projects/${projectId}/wanted`, { revision: 2, lines: [{ part: '3001', color: 4, qty: 1 }] });
      expect(r.status).toBe(201);
      const [list] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, (await jsonOf(r)).wanted.id));
      expect(list).toMatchObject({ name: 'Rover — parts (v2)', projectId, revisionId: rev[2] });
    });
  });
});
