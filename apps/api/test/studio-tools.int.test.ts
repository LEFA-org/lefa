// 04-08 버전 비교 · 04-09 피드백 일괄 처리 · 04-10 창작자 통계 통합 테스트 (lefa_test DB, 웹 경로)
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio tools: compare, bulk feedback, stats', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage = '';
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'fan' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const UA = 'Mozilla/5.0 (Macintosh) Test';
  const web = (path: string, as: Who | null, init: RequestInit & { ua?: string; ip?: string } = {}) => {
    const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); h.set('user-agent', init.ua ?? UA); if (init.ip) h.set('x-forwarded-for', init.ip);
    return app.request(`http://lefa.local${path}`, { ...init, headers: h });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}, o2: { ua?: string; ip?: string } = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as, o2)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  let project = ''; let r1 = ''; let r2 = '';
  const cam = { position: [0, 0, 100] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40 };
  const pkg = (n: number, inst: { id: string; part: number; color: number; x?: number }[]) => {
    const key = `packages/${project}/v${n}`; mkdirSync(join(storage, key), { recursive: true });
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3023', name: 'Plate 1 x 2' }], colors: [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }],
      instances: inst.map((i) => ({ id: i.id, part: i.part, color: i.color, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i.x ?? 0, 0, 0, 1] })) }));
    writeFileSync(join(storage, key, 'revision.json'), JSON.stringify({ added: [], removed: [], moved: [], recolored: [], replaced: [] }));
    return key;
  };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-tools-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'fan', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `tools-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Tools ${name}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Tools ${stamp}`, slug: `tools-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning(); project = p!.id;
    // v1: 1 빨강 벽돌, 2 파랑 벽돌, 3 빨강 판 / v2: 1 그대로, 2 움직임, 3 빠짐, 4 새 판, 5(=1과 같은 자리?) — 1의 색을 바꾼 6
    const k1 = pkg(1, [{ id: '1', part: 0, color: 4 }, { id: '2', part: 0, color: 1 }, { id: '3', part: 1, color: 4 }, { id: '6', part: 0, color: 4 }]);
    const k2 = pkg(2, [{ id: '1', part: 0, color: 4 }, { id: '2', part: 0, color: 1, x: 40 }, { id: '4', part: 1, color: 1 }, { id: '6', part: 0, color: 1 }]);
    // litor-pack이 v2에 쓰는 바뀐 목록 (Publish · 핀 영향이 읽는 것)
    writeFileSync(join(storage, k2, 'revision.json'), JSON.stringify({ added: ['4'], removed: ['3'], moved: ['2'], recolored: ['6'], replaced: [] }));
    const [a, b] = await db.insert(t.revisions).values([
      { projectId: project, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: k1, publishedAt: new Date() },
      { projectId: project, number: 2, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: k2 },
    ]).returning(); r1 = a!.id; r2 = b!.id;
    await db.update(t.projects).set({ currentRevisionId: r1 }).where(o.eq(t.projects.id, project));
  });

  it('compares two versions by stable part id and says what the pins would do', async () => {
    const [c1, c2, c3] = await db.insert(t.comments).values([1, 2, 3].map((n) => ({ authorId: who.fan.id, targetKind: 'project' as const, targetId: project, body: `pin ${n}` }))).returning();
    await db.insert(t.annotations).values([[c1!, 1n, 1], [c2!, 2n, 2], [c3!, 3n, 3]].map(([c, part, n]) => ({ commentId: (c as { id: string }).id, revisionId: r1, number: n as number, anchorKind: 'part' as const, partId: part as bigint, localPoint: [0, 0, 0] as [number, number, number], camera: cam })));
    expect(await load('studio-compare', `/studio/projects/${project}/versions/compare`, { id: project }, who.fan)).toMatchObject({ notFound: true });
    const d = (await load('studio-compare', `/studio/projects/${project}/versions/compare`, { id: project }, who.owner, { a: '1', b: '2' })).data;
    expect(d.result.summary).toEqual({ added: 1, removed: 1, changed: 2, parts: 4 });
    const rows = d.result.changes.map((c: { kind: string; change: string | null; name: string; color: string; count: number; idsA: string[]; idsB: string[] }) => [c.kind, c.change, c.name, c.color, c.count, c.idsA, c.idsB]);
    expect(rows).toEqual(expect.arrayContaining([
      ['added', null, 'Plate 1 x 2', 'Blue', 1, [], ['4']],
      ['removed', null, 'Plate 1 x 2', 'Red', 1, ['3'], []],
      ['changed', 'moved', 'Brick 2 x 4', 'Blue', 1, ['2'], ['2']],
      ['changed', 'recolored', 'Brick 2 x 4', 'Blue', 1, ['6'], ['6']],
    ]));
    expect(d.result.pins).toMatchObject({ from: 1, ready: true, total: 3, stay: 1, move: 1, orphaned: 1 });
    // 같은 버전 두 개는 비교하지 않는다
    expect((await load('studio-compare', `/studio/projects/${project}/versions/compare`, { id: project }, who.owner, { a: '2', b: '2' })).data.error).toMatch(/different/);
  });

  it('resolves several pins at once, checking each, and reports the ones it could not change', async () => {
    const pins = await db.select({ id: t.annotations.commentId }).from(t.annotations).where(o.eq(t.annotations.revisionId, r1));
    // 남의 프로젝트 버전에 달린 남의 핀 — 주인도 쓴 사람도 아니니 바꿀 수 없다
    const [op] = await db.insert(t.projects).values({ ownerId: who.other.id, title: 'Theirs', slug: `theirs-${stamp}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [orv] = await db.insert(t.revisions).values({ projectId: op!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'b.litor', status: 'ready' }).returning();
    const [oc] = await db.insert(t.comments).values({ authorId: who.other.id, targetKind: 'project', targetId: op!.id, body: 'their pin' }).returning();
    await db.insert(t.annotations).values({ commentId: oc!.id, revisionId: orv!.id, number: 7, anchorKind: 'surface', partId: null, localPoint: [0, 0, 0], camera: cam });
    const r = await rpc('annotations', 'bulkAnnotationStatus', [[...pins.map((p) => p.id), oc!.id, 'nope'], 'resolved'], who.owner);
    expect(r.done).toBe(3);
    expect(r.failed.map((f: { number: number | null }) => f.number).sort()).toEqual([7, null]);
    expect((await db.select().from(t.annotations).where(o.eq(t.annotations.revisionId, r1))).filter((a) => a.status === 'resolved')).toHaveLength(3);
    expect(await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, oc!.id)).then((x) => x[0]!.status)).toBe('open');
    const back = await rpc('annotations', 'bulkAnnotationStatus', [pins.map((p) => p.id), 'open'], who.owner);
    expect([back.ok, back.done]).toEqual([true, 3]);
  });

  it('counts one view per person per day, not the owner or bots, and stats compare with the period before', async () => {
    for (const [as, ip] of [[who.fan, null], [who.fan, null], [null, '10.0.0.1'], [null, '10.0.0.1'], [null, '10.0.0.2'], [who.owner, null]] as const) await load('project', `/projects/${project}`, { id: project }, as, {}, { ip: ip ?? undefined });
    await load('project', `/projects/${project}`, { id: project }, null, {}, { ua: 'Googlebot/2.1', ip: '10.0.0.9' });
    const views = await db.select().from(t.pageViews).where(o.eq(t.pageViews.targetId, project));
    expect(views).toHaveLength(3); // 팬 1 + 익명 2 (주인 · 봇 빼고, 같은 날 같은 사람은 한 번)
    expect(views.every((v) => !v.visitor.includes('10.0.0') && v.visitor.length === 22)).toBe(true); // IP는 남기지 않는다
    const [post] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'general', body: 'wip', visibility: 'public', projectId: project }).returning();
    await db.insert(t.likes).values([{ userId: who.fan.id, postId: post!.id }, { userId: who.owner.id, postId: post!.id }]);
    await db.insert(t.saves).values({ userId: who.fan.id, targetKind: 'project', targetId: project });
    await db.insert(t.follows).values({ followerId: who.fan.id, followeeId: who.owner.id });
    // 앞 기간: 40일 전의 조회 하나
    await db.insert(t.pageViews).values({ targetKind: 'project', targetId: project, ownerId: who.owner.id, day: new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10), visitor: 'old-visitor-000000000' });
    expect((await load('studio-stats', '/studio/stats', {}, null)).redirect).toBeTruthy();
    // 예전 Stats의 집계(page_views)는 그대로 — Studio › Analytics(S3)는 새 이벤트를 읽고, 이 수는 견줌 메모에만 쓴다 (analytics.int.test)
    const s = await (await import('../src/lib/stats')).creatorStats(who.owner.id, 30);
    expect(s.totals).toMatchObject({ views: 3, likes: 1, saves: 1, followers: 1 });
    expect(s.change.views).toBe(200); // 1 → 3
    expect(s.series).toHaveLength(30);
    expect(s.series.at(-1)!.views).toBe(3);
    expect(s.items[0]).toMatchObject({ kind: 'project', id: project, views: 3, saves: 1, likes: 1 });
  });
});
