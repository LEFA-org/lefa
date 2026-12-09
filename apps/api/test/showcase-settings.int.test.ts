// 3D 전시 설정 (S1 · SHW-07 · D1 WE02 빠르기 · 배경, lefa_test DB, 실제 웹 경로): 천천히 돌기는 처음에 켜져 있고, 편집기 폼(updateProject)의 autoRotate on · off로 저장된다.
// 그 칸이 없는 폼은 설정을 건드리지 않는다. 주인의 편집 화면과 공개 페이지(로그인 안 한 사람 · 남) 로더가 같은 값을 준다. 남은 바꿀 수 없다.
// 방문자용 테두리 (Edges · VE05): 없으면 얇게, 끔 · 얇게 · 또렷하게만 받고 다른 값은 아무것도 저장하지 않고 거절한다. 게시물의 3D도 같은 기본값을 받는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('showcase settings: auto-rotate', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who: Record<'owner' | 'stranger', Who> = {} as never;
  let project = '';
  const D = { autoRotate: true, speed: 'medium', background: 'studio_light', edges: 'thin' };

  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers: h }); };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  // 편집기의 저장: 폼 칸 그대로 (autoRotate를 주지 않으면 그 칸이 없는 폼)
  const save = async (as: Who, fields: Record<string, string>) => {
    const body = new FormData(); body.set('__args', wire.encode([project, null, { __form: 0 }]));
    for (const [k, v] of Object.entries({ title: `Showcase ${stamp}`, viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', license: 'All rights reserved', allowComments: 'on', allow3dComments: 'on', ...fields })) body.set(`__0:${k}`, v);
    return wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/updateProject', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const stored = async () => (await db.select({ s: t.projects.showcase }).from(t.projects).where(o.eq(t.projects.id, project)))[0]!.s;
  const shown = async (as: Who | null) => (await load('project', `/projects/${project}`, { id: project }, as)).data?.p?.showcase;
  const editor = async () => (await load('studio-project', `/studio/projects/${project}`, { id: project }, who.owner)).data?.p?.showcase;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-showcase-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'stranger'] as const) {
      const [u] = await db.insert(t.users).values({ email: `shw-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Shw ${name}`, handle: `shw-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Showcase ${stamp}`, slug: `shw-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = p!.id;
  });

  it('is on by default, for the owner and for visitors', async () => {
    expect(await stored()).toEqual({});
    expect(await editor()).toEqual(D);
    expect(await shown(null)).toEqual(D);
    expect(await shown(who.stranger)).toEqual(D);
  });

  it('the editor form turns it off and on, and every loader follows', async () => {
    expect((await save(who.owner, { autoRotate: 'off' }))?.ok).toBe(true);
    expect(await stored()).toEqual({ autoRotate: false });
    expect(await editor()).toEqual({ ...D, autoRotate: false });
    expect(await shown(null)).toEqual({ ...D, autoRotate: false });
    expect(await shown(who.stranger)).toEqual({ ...D, autoRotate: false });
    expect((await save(who.owner, { autoRotate: 'on' }))?.ok).toBe(true);
    expect(await shown(null)).toEqual(D);
  });

  it('saves the speed and background, and ignores values it does not know', async () => {
    expect((await save(who.owner, { autoRotate: 'on', rotateSpeed: 'fast', background: 'studio_dark' }))?.ok).toBe(true);
    expect(await shown(null)).toEqual({ autoRotate: true, speed: 'fast', background: 'studio_dark', edges: 'thin' });
    await save(who.owner, { rotateSpeed: 'warp', background: '#ff00ff' });
    expect(await shown(who.stranger)).toEqual({ autoRotate: true, speed: 'fast', background: 'studio_dark', edges: 'thin' });
    await save(who.owner, { rotateSpeed: 'medium', background: 'studio_light' });
  });

  it('a form without the field leaves it alone', async () => {
    await save(who.owner, { autoRotate: 'off' });
    expect((await save(who.owner, { description: 'No showcase field here' }))?.ok).toBe(true);
    expect(await stored()).toEqual({ autoRotate: false, speed: 'medium', background: 'studio_light' });
    const [row] = await db.select({ d: t.projects.description }).from(t.projects).where(o.eq(t.projects.id, project));
    expect(row!.d).toBe('No showcase field here');
  });

  it('someone else cannot change it', async () => {
    const r = await save(who.stranger, { autoRotate: 'on' });
    expect(r?.error).toBe('Project not found.');
    expect(await stored()).toEqual({ autoRotate: false, speed: 'medium', background: 'studio_light' });
  });

  describe('edges for visitors', () => {
    let post = '';
    const postEdges = async (as: Who | null) => (await load('post', `/posts/${post}`, { id: post }, as)).data?.p?.project?.edges;
    beforeAll(async () => {
      const [x] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: 'Edges post', projectId: project }).returning();
      post = x!.id;
    });

    it('is Thin when the owner never chose, on the work page, in the editor and on its posts', async () => {
      expect((await stored()).edges).toBeUndefined();
      expect((await editor()).edges).toBe('thin');
      expect((await shown(null)).edges).toBe('thin');
      expect(await postEdges(null)).toBe('thin');
      expect(await postEdges(who.stranger)).toBe('thin');
    });

    it('saves Off, Thin and Bold, and every loader follows', async () => {
      for (const v of ['bold', 'off', 'thin'] as const) {
        expect((await save(who.owner, { edges: v }))?.ok).toBe(true);
        expect((await stored()).edges).toBe(v);
        expect((await editor()).edges).toBe(v);
        expect((await shown(null)).edges).toBe(v);
        expect((await shown(who.stranger)).edges).toBe(v);
        expect(await postEdges(null)).toBe(v);
      }
    });

    it('rejects anything else and saves nothing from that form', async () => {
      await save(who.owner, { edges: 'bold' });
      for (const bad of ['loud', 'Bold', '', 'on', '{"x":1}']) {
        const r = await save(who.owner, { edges: bad, description: `should not save ${bad}` });
        expect(r?.ok).toBeFalsy();
        expect(r?.error).toBe('Choose Off, Thin or Bold for edges.');
        expect((await stored()).edges).toBe('bold');
        const [row] = await db.select({ d: t.projects.description }).from(t.projects).where(o.eq(t.projects.id, project));
        expect(row!.d).not.toBe(`should not save ${bad}`);
      }
    });

    it('a form without the field keeps the owner’s choice', async () => {
      expect((await save(who.owner, { description: 'No edges field here' }))?.ok).toBe(true);
      expect((await stored()).edges).toBe('bold');
    });

    it('someone else cannot change it, and a value stored by hand that is not a level reads as Thin', async () => {
      const r = await save(who.stranger, { edges: 'off' });
      expect(r?.error).toBe('Project not found.');
      expect((await stored()).edges).toBe('bold');
      await db.update(t.projects).set({ showcase: { edges: 'neon' as never } }).where(o.eq(t.projects.id, project));
      expect((await shown(null)).edges).toBe('thin');
      expect(await postEdges(null)).toBe('thin');
    });
  });
});
