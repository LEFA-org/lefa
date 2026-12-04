// 거절된 Sync (PT05 · docs/litor-api.md "Refused Syncs", lefa_test DB, 실제 Litor 경로 · 웹 경로): 오래된 base의 409는 작품에 마지막 하나만 남고(다음 거절이 바꾸고,
// 받아들여진 Sync · 창작자가 닫으면 지워진다), 남의 작품 · 없는 작품의 404는 작품이 아니라 보낸 계정에만 남는다. Litor 응답은 그대로이고,
// Idempotency-Key로 다시 보낸 요청은 기록을 늘리거나 시각을 바꾸지 않는다. 다른 계정은 볼 수도 닫을 수도 없다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('refused Syncs', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let lib: typeof import('../src/lib/refused-syncs');
  type Who = { id: string; cookie: string; token: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'other', Who>;
  let laptop = ''; // maker의 두 번째 토큰 (다른 기기)
  let project = ''; let otherProject = '';

  const litor = (path: string, init: RequestInit & { as: string }) => {
    const headers = new Headers(init.headers); headers.set('authorization', `Bearer ${init.as}`);
    return app.request(`http://lefa.local/api/litor/v1${path}`, { ...init, headers });
  };
  const upload = (projectId: string, as: string, fields: Record<string, string> = {}, headers: Record<string, string> = {}) => {
    const f = new FormData();
    f.set('file', new File([Buffer.from('0 FILE model.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n')], 'model.ldr'));
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return litor(`/projects/${projectId}/revisions`, { method: 'POST', body: f, as, headers });
  };
  /** 받아들여진 업로드는 변환을 기다리지 않게 바로 ready로 (계정당 변환 대기 5개) */
  const accepted = async (r: Response) => {
    expect(r.status).toBe(202);
    const id = (await r.json() as { revision: { id: string } }).revision.id;
    await db.update(t.revisions).set({ status: 'ready' }).where(o.eq(t.revisions.id, id));
  };
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who, params: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) =>
    (wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text())).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const editor = async (as: Who = who.maker) => load('studio-project', `/studio/projects/${project}`, as, { id: project });
  const connections = async (as: Who) => (await load('settings', '/settings/connections', as, { section: 'connections' })).data;
  const rows = (where: ReturnType<typeof o.eq>) => db.select().from(t.refusedSyncs).where(where);
  /** 기록은 응답 뒤에 남는다 — 생길 때까지 (또는 그대로일 때까지) 잠깐 기다린다 */
  const until = async <T,>(f: () => Promise<T>, ok: (v: T) => boolean) => {
    for (let i = 0; i < 40; i++) { const v = await f(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 25)); }
    return f();
  };
  const settle = () => new Promise((r) => setTimeout(r, 150));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-refused-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); lib = await import('../src/lib/refused-syncs');
    const { createToken } = await import('../src/lib/tokens');
    for (const name of ['maker', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `refused-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `refused-${name}-${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, token: await createToken(u!.id, `Litor on ${name}'s desk`) };
    }
    laptop = await createToken(who.maker.id, 'Litor on the laptop');
    const [p, q] = await db.insert(t.projects).values([
      { ownerId: who.maker.id, slug: `refused-${stamp}`, title: 'Two Macs', permissions: t.DEFAULT_PERMISSIONS },
      { ownerId: who.other.id, slug: `refused-other-${stamp}`, title: 'Someone else’s', permissions: t.DEFAULT_PERMISSIONS },
    ]).returning();
    project = p!.id; otherProject = q!.id;
    await accepted(await upload(project, who.maker.token)); await accepted(await upload(project, who.maker.token)); // v1, v2
    await accepted(await upload(otherProject, who.other.token)); // 남의 작품에도 v1
  });

  it('a stale base keeps one record on the work — the Litor answer is unchanged — and only the owner’s Parts tab shows it', async () => {
    const r = await upload(project, who.maker.token, { base: '1' });
    expect(r.status).toBe(409);
    const body = await r.json() as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(Object.keys(body).sort()).toEqual(['code', 'conflict', 'error']); // 응답에 더한 것이 없다
    expect(body).toMatchObject({ code: 'base_conflict', conflict: { latest: { number: 2 } } });
    const [row] = await until(() => rows(o.eq(t.refusedSyncs.projectId, project)), (x) => x.length === 1);
    expect(row).toMatchObject({ userId: who.maker.id, reason: 'base_conflict', base: 1, latest: 2, device: 'Litor on maker\'s desk' });
    const d = (await editor()).data;
    expect(d.refusedSync).toEqual({ at: row!.at.toISOString(), base: 1, latest: 2, device: 'Litor on maker\'s desk' });
    // 다른 계정: 작품 편집기는 없다, 자기 Connections에도 없다
    expect((await editor(who.other)).notFound).toBe(true);
    expect((await connections(who.other)).refusedSync).toBeNull();
    expect((await connections(who.maker)).refusedSync).toBeNull(); // base_conflict는 계정이 아니라 작품에
  });

  it('a second refusal replaces the first; a later accepted Sync clears it', async () => {
    const [before] = await rows(o.eq(t.refusedSyncs.projectId, project));
    await new Promise((r) => setTimeout(r, 10));
    expect((await upload(project, laptop, { base: '0' })).status).toBe(409);
    const after = await until(() => rows(o.eq(t.refusedSyncs.projectId, project)), (x) => x[0]?.device === 'Litor on the laptop');
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: before!.id, base: 0, latest: 2, device: 'Litor on the laptop' });
    expect(after[0]!.at.getTime()).toBeGreaterThan(before!.at.getTime());
    await accepted(await upload(project, who.maker.token, { base: '2' })); // v3 — 맞는 base
    expect(await until(() => rows(o.eq(t.refusedSyncs.projectId, project)), (x) => x.length === 0)).toHaveLength(0);
    expect((await editor()).data.refusedSync).toBeNull();
  });

  it('replaying a refused Sync with the same Idempotency-Key neither duplicates the record nor moves its time', async () => {
    const key = `refused-${stamp}-replay`;
    const first = await upload(project, who.maker.token, { base: '1' }, { 'idempotency-key': key });
    expect(first.status).toBe(409);
    const [row] = await until(() => rows(o.eq(t.refusedSyncs.projectId, project)), (x) => x.length === 1);
    const again = await upload(project, who.maker.token, { base: '1' }, { 'idempotency-key': key });
    expect(again.status).toBe(409);
    expect(again.headers.get('idempotent-replayed')).toBe('true');
    expect(await again.json()).toEqual(await first.json());
    await settle();
    const now = await rows(o.eq(t.refusedSyncs.projectId, project));
    expect(now).toHaveLength(1);
    expect(now[0]!.at.toISOString()).toBe(row!.at.toISOString());
    // 닫은 뒤에 다시 보내도 처음 응답만 돌아오고 기록은 되살아나지 않는다
    expect((await rpc('part-checks', 'dismissRefusedSync', [project], who.other)).error).toBeTruthy(); // 남은 닫을 수 없다
    expect(await rows(o.eq(t.refusedSyncs.projectId, project))).toHaveLength(1);
    expect((await rpc('part-checks', 'dismissRefusedSync', [project], who.maker)).ok).toBe(true);
    expect((await editor()).data.refusedSync).toBeNull();
    expect((await upload(project, who.maker.token, { base: '1' }, { 'idempotency-key': key })).headers.get('idempotent-replayed')).toBe('true');
    await settle();
    expect(await rows(o.eq(t.refusedSyncs.projectId, project))).toHaveLength(0);
  });

  it('another account’s work and a work that doesn’t exist answer the same 404 and leave one record on the sender’s account only', async () => {
    const theirs = await upload(project, who.other.token, { base: '1' });
    const missing = await upload('00000000-0000-4000-8000-000000000000', who.other.token, { base: '1' });
    expect(theirs.status).toBe(404); expect(missing.status).toBe(404);
    expect(await theirs.json()).toEqual(await missing.json()); // 있는지 없는지 같은 답
    await until(() => rows(o.eq(t.refusedSyncs.userId, who.other.id)), (x) => x.length === 1);
    await settle();
    const mine = await rows(o.eq(t.refusedSyncs.userId, who.other.id));
    expect(mine).toHaveLength(1); // 두 번 거절돼도 계정에 하나
    expect(mine[0]).toMatchObject({ reason: 'not_found', projectId: null, base: null, latest: null, device: 'Litor on other\'s desk' });
    // 진짜 주인에게는 아무것도 없다
    expect(await rows(o.eq(t.refusedSyncs.projectId, project))).toHaveLength(0);
    expect((await editor()).data.refusedSync).toBeNull();
    expect((await connections(who.maker)).refusedSync).toBeNull();
    // 보낸 쪽은 Settings › Connections에서만 본다 (작품 id 없이) — 그리고 닫을 수 있다
    expect((await connections(who.other)).refusedSync).toEqual({ at: mine[0]!.at.toISOString(), device: 'Litor on other\'s desk' });
    expect((await rpc('settings', 'dismissNotYourProject', [], who.maker)).ok).toBe(true); // maker가 닫아도 other의 것은 그대로
    expect(await rows(o.eq(t.refusedSyncs.userId, who.other.id))).toHaveLength(1);
    expect((await rpc('settings', 'dismissNotYourProject', [], who.other)).ok).toBe(true);
    expect((await connections(who.other)).refusedSync).toBeNull();
    // 남의 작품 id에 오래된 base를 보내도 그 작품에 base_conflict가 붙지 않는다 (404가 먼저)
    expect(await rows(o.eq(t.refusedSyncs.projectId, otherProject))).toHaveLength(0);
    expect((await upload(otherProject, who.maker.token, { base: '0' })).status).toBe(404);
    await settle();
    expect(await rows(o.eq(t.refusedSyncs.projectId, otherProject))).toHaveLength(0);
  });

  it('a record older than the keep window is hidden and swept; a stale write after a newer version is skipped; a failed write never throws', async () => {
    expect((await upload(project, who.maker.token, { base: '1' })).status).toBe(409);
    await until(() => rows(o.eq(t.refusedSyncs.projectId, project)), (x) => x.length === 1);
    const old = new Date(Date.now() - (lib.REFUSED_SYNC_KEEP_DAYS + 1) * 86_400_000);
    await db.update(t.refusedSyncs).set({ at: old }).where(o.eq(t.refusedSyncs.projectId, project));
    expect((await editor()).data.refusedSync).toBeNull();
    await lib.sweepRefusedSyncs();
    expect(await rows(o.eq(t.refusedSyncs.projectId, project))).toHaveLength(0);
    // 응답 뒤에 늦게 쓰는 사이 더 새 버전이 들어왔으면 (latest가 더는 최신이 아니면) 남기지 않는다
    lib.recordBaseConflict({ userId: who.maker.id, projectId: project, device: 'late', base: 0, latest: 1 });
    await settle();
    expect(await rows(o.eq(t.refusedSyncs.projectId, project))).toHaveLength(0);
    // 쓰기가 실패해도(없는 계정) 던지지 않고 로그만
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => lib.recordNotFound({ userId: '00000000-0000-4000-8000-000000000000', device: 'x' })).not.toThrow();
    await until(async () => err.mock.calls.length, (n) => n > 0);
    expect(String(err.mock.calls[0]?.[0])).toMatch(/refused-sync/);
    err.mockRestore();
  });
});
