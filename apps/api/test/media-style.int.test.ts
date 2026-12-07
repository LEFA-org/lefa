// 스타일 (영상 연출 3.3) 통합 (lefa_test DB, 실제 웹 경로): direction.style 저장 · 다시 열기 · 잘못된 slug는 invalid · 남의 것은 not_found ·
// Quick Create가 작품 분류 · 태그를 제안용으로 받는다 · 데이터 내려받기에 들어 있다 · 계정 삭제가 지운다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectSnapshot } from '../src/lib/media-scene';
import { applyStyle, styleOf, suggestStyle } from '../src/lib/media-scene/style';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('style is saved with the project', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 29) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/${name.endsWith('quick') ? 'quick' : 'edit'}` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const save = (id: string, s: unknown, base: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, base], as);
  const create = async (as: Who) => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, purpose: 'showcase', aspect: '9:16', duration: 10, title: 'Style' }], as)) as { id: string };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-style-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `style-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Style ${name}`, handle: `style_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Style ${stamp}`, slug: `style-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date(),
      category: 'Vehicles', tags: ['car', 'red'] }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  it('the owner saves a style; Quick Create and the editor load it; an unknown style and other people are refused', async () => {
    const { id } = await create(who.a);
    const quick = (await load('studio-media-project-quick', id, who.a)).data;
    const first = quick.snapshot as ProjectSnapshot;
    expect(styleOf(first)).toBeNull();
    // 제안: 작품 분류 · 태그 (내 작품)
    expect(quick.styleHints).toEqual({ category: 'Vehicles', tags: ['car', 'red'] });
    expect(suggestStyle({ ...quick.styleHints, partCount: quick.project.model?.parts ?? null })?.style).toBe('premium-product');
    const styled = must(applyStyle(first, 'cinematic-diorama'));
    expect(await save(id, styled, 1)).toEqual({ ok: true, revision: 2 });
    expect((await load('studio-media-project-quick', id, who.a)).data.snapshot.direction).toEqual({ frontYawDeg: null, style: 'cinematic-diorama' });
    const edit = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(styleOf(edit)).toBe('cinematic-diorama');
    expect(edit.scenes.every((sc) => sc.environment.background === 'studio_dark' && sc.environment.lighting.preset === 'dramatic')).toBe(true);
    for (const bad of [{ frontYawDeg: null, style: 'disco' }, { frontYawDeg: null, style: 3 }]) expect(await save(id, { ...styled, direction: bad }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await save(id, must(applyStyle(styled, 'playful-build')), 2, who.b)).toMatchObject({ ok: false, code: 'not_found' });
    expect((await load('studio-media-project-quick', id, who.b)).notFound).toBe(true);
    expect((await load('studio-media-project-edit', id, who.b)).notFound).toBe(true);
    // None로 되돌린 것도 저장된다
    expect(await save(id, must(applyStyle(styled, null)), 2)).toEqual({ ok: true, revision: 3 });
    expect((await load('studio-media-project-quick', id, who.a)).data.snapshot.direction).toBeUndefined();
  });

  it('the data download carries the style inside the project snapshot; account deletion removes the project', async () => {
    const { id } = await create(who.a);
    const snap = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(await save(id, must(applyStyle(snap, 'architectural-gallery')), 1)).toEqual({ ok: true, revision: 2 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects.find((x: { id: string }) => x.id === id).snapshot.direction).toEqual({ frontYawDeg: null, style: 'architectural-gallery' });
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id))).toHaveLength(0);
  });
});
