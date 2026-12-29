// 관람 포인트 "다른 형식 만들기" · 원본에서 다시 가져오기 (Media Lab v3.1 R02 — 실제 웹 경로 /api/rpc/media-viewpoints): 주인만, 검증, 두 번 눌러도 하나, 한도
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));

describe.skipIf(!url)('media lab · viewing points', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  let scene: typeof import('../src/lib/media-scene'); let save: typeof import('../src/lib/media-project-save');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 37) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) =>
    (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }))).data;
  /** 폼과 함께 (웹의 rpc와 같은 모양 — 'FORM' 자리에 폼) */
  const form = async (mod: string, fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    return (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const load = async (name: string, as: Who, params: Record<string, string> = {}, path = '/studio/media/brands') =>
    (await decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as))).data;
  const png = (name = 'logo.png') => new File([PNG], name, { type: 'image/png' });
  const data = (o: Record<string, unknown> = {}) => ({ colors: ['#f2c94c', '#7cc4f2'], font: 'wanted-sans', titleWeight: 700, bodyWeight: 500, align: 'left', handle: '@maker', outro: 'Instructions on Lefa', ...o });
  const create = (as: Who, name: string, logo?: File, d = data()) =>
    logo ? form('media-brands', 'createMediaBrand', [{ name, data: d }, 'FORM'], [['logo', logo]], as) : rpc('media-brands', 'createMediaBrand', [{ name, data: d }], as);
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const snapshotOf = async (id: string, as: Who) => (await save.loadProjectSnapshot(as.id, id))!;
  const point = (id: string, fileId: string, title: string) => ({ id, title, description: `${title}!`, source: { kind: 'photo' as const, fileId, cx: 0.25, cy: 0.75, zoom: 2 } });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-points-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); scene = await import('../src/lib/media-scene'); save = await import('../src/lib/media-project-save');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `points-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Points ${name}`, handle: `pts_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('copies checked points once, keeps the two projects apart and re-imports only what is checked — owner only', async () => {
    const made = await form('media-projects', 'createMediaProject', [{ source: 'photos', kind: 'image', aspect: '4:5', title: 'Lighthouse' }, 'FORM'], [["files", png("photo.png")]], who.a);
    expect(made).toMatchObject({ ok: true });
    const src = made.id as string;
    const loaded = await snapshotOf(src, who.a);
    const photo = loaded.snapshot.assets.find((a) => a.kind === 'image')!.id;
    const from = Number((await db.select({ id: o.max(t.analyticsEvents.id) }).from(t.analyticsEvents))[0]?.id ?? 0);
    const flow = async () => (await db.select().from(t.analyticsEvents).where(o.and(o.gt(t.analyticsEvents.id, from), o.inArray(t.analyticsEvents.kind, ['point_added', 'format_copied']))).orderBy(t.analyticsEvents.id)).map((e) => [e.kind, e.material, e.format, e.ownerId, e.detail]);
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [src, { ...loaded.snapshot, photoEdits: { [photo]: { brightness: 0.2 } }, viewpoints: [point('lamp', photo, 'Lamp'), point('window', photo, 'Window'), point('door', photo, 'Door')] }, loaded.revision], who.a);
    expect(saved).toMatchObject({ ok: true });

    const input = { format: 'video', pointIds: ['window', 'lamp'], requestId: `req-${stamp}-1`, title: 'Lighthouse · Video' };
    // 남의 것은 없는 것과 같다
    expect(await rpc('media-viewpoints', 'copyMediaViewpoints', [src, input], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-viewpoints', 'compareMediaViewpointSource', [src], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    // 검증
    expect(await rpc('media-viewpoints', 'copyMediaViewpoints', [src, { ...input, pointIds: [] }], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await rpc('media-viewpoints', 'copyMediaViewpoints', [src, { ...input, requestId: 'x' }], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await rpc('media-viewpoints', 'copyMediaViewpoints', [src, { ...input, pointIds: ['nope'] }], who.a)).toMatchObject({ code: 'BAD_INPUT' });

    const [one, again] = await Promise.all([rpc('media-viewpoints', 'copyMediaViewpoints', [src, input], who.a), rpc('media-viewpoints', 'copyMediaViewpoints', [src, input], who.a)]);
    expect(one).toMatchObject({ ok: true }); expect(again).toMatchObject({ ok: true, id: one.id });
    // 0074: 새 포인트마다 한 번, 복사는 처음 만든 때만. 복사본으로 옮겨 온 포인트는 새 포인트가 아니다 — 계정 · 제목 · 설명 없이
    expect(await flow()).toEqual([...Array(3).fill(['point_added', 'photos', 'photo', null, null]), ['format_copied', 'photos', 'video', null, null]]);
    const copy = one.id as string;
    expect(await row(copy)).toMatchObject({ kind: 'video', sourceProjectId: src, sourceRevision: saved.revision });
    const v = await snapshotOf(copy, who.a);
    // 사진 편집도 새 파일 id로 따라온다
    expect(v.snapshot.photoEdits).toEqual({ [v.snapshot.assets.find((a) => a.kind === 'image')!.id]: { brightness: 0.2 } });
    expect(v.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // 순서는 원본 목록의 순서, 파일은 새 작업의 것
    expect(v.snapshot.viewpoints!.map((p) => p.title)).toEqual(['Lamp', 'Window']);
    expect((v.snapshot.viewpoints![0]!.source as { fileId: string }).fileId).not.toBe(photo);

    // 카드뉴스로도 — 비율 4:5 이미지 작업
    const cards = await rpc('media-viewpoints', 'copyMediaViewpoints', [src, { ...input, format: 'card-news', requestId: `req-${stamp}-2` }], who.a);
    expect(await row(cards.id)).toMatchObject({ kind: 'image', aspect: '4:5' });
    expect(scene.cardPages((await snapshotOf(cards.id, who.a)).snapshot)).toHaveLength(3);

    // 원본을 고치면 비교에 나오고, 고른 것만 가져온다
    const now = await snapshotOf(src, who.a);
    const edited = scene.updateViewpoint(now.snapshot, 'lamp', { title: 'Lamp at night' });
    if (!edited.ok) throw new Error(edited.reason);
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [src, edited.snapshot, now.revision], who.a)).toMatchObject({ ok: true });
    const info = await rpc('media-viewpoints', 'compareMediaViewpointSource', [copy], who.a);
    expect(info.source).toMatchObject({ id: src, changed: true });
    expect(info.source.changes.map((c: { id: string; status: string }) => `${c.id}:${c.status}`)).toEqual(['lamp:changed', 'door:new']);
    expect(await rpc('media-viewpoints', 'reimportMediaViewpoints', [copy, ['lamp'], v.revision], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-viewpoints', 'reimportMediaViewpoints', [copy, ['lamp'], v.revision + 5], who.a)).toMatchObject({ code: 'REVISION_CONFLICT' });
    expect(await rpc('media-viewpoints', 'reimportMediaViewpoints', [copy, ['lamp'], v.revision], who.a)).toMatchObject({ ok: true });
    const after = await snapshotOf(copy, who.a);
    expect(after.snapshot.viewpoints!.map((p) => p.title)).toEqual(['Lamp at night', 'Window']);
    // 원본을 지우면 연결만 풀린다
    expect(await rpc('media-projects', 'deleteMediaProject', [src], who.a)).toEqual({ ok: true });
    expect((await row(copy)).sourceProjectId).toBeNull();
    expect((await rpc('media-viewpoints', 'compareMediaViewpointSource', [copy], who.a)).source).toBeNull();
    expect((await snapshotOf(copy, who.a)).snapshot.viewpoints).toHaveLength(2);
  });

  it('stops at the project limit', async () => {
    const made = await form('media-projects', 'createMediaProject', [{ source: 'photos', kind: 'image', aspect: '4:5', title: 'Full' }, 'FORM'], [["files", png("photo.png")]], who.b);
    const loaded = await snapshotOf(made.id, who.b);
    const photo = loaded.snapshot.assets.find((a) => a.kind === 'image')!.id;
    await rpc('media-project-save', 'saveMediaProjectSnapshot', [made.id, { ...loaded.snapshot, viewpoints: [point('lamp', photo, 'Lamp')] }, loaded.revision], who.b);
    const { PROJECTS_MAX } = await import('../src/lib/media-project-config');
    await db.insert(t.mediaProjects).values(Array.from({ length: PROJECTS_MAX - 1 }, (_, i) => ({ ownerId: who.b.id, title: `p${i}`, sourceKind: 'photos' as const })));
    expect(await rpc('media-viewpoints', 'copyMediaViewpoints', [made.id, { format: 'video', pointIds: ['lamp'], requestId: `req-${stamp}-full` }], who.b)).toMatchObject({ code: 'LIMIT' });
  });
});
