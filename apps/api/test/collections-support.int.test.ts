// 03-10 컬렉션 · 13-11 고객지원 · 13-06 권리와 이용 허락 통합 테스트 (lefa_test DB, 웹 경로)
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('collections, support and rights', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage = '';
  type Who = { id: string; cookie: string };
  const who: Record<'me' | 'maker' | 'other' | 'staff', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers: h }); };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const projectsOf = async (n: number, published = true) => (await db.insert(t.projects).values(Array.from({ length: n }, (_, i) => ({ ownerId: who.maker.id, title: `Castle ${i} ${stamp}`, slug: `castle-${i}-${stamp}-${Math.random().toString(36).slice(2, 6)}`, status: published ? 'published' as const : 'draft' as const, publishedAt: published ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }))).returning()).map((p) => p.id);

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-col-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['me', 'maker', 'other', 'staff'] as const) {
      const [u] = await db.insert(t.users).values({ email: `col-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Col ${name}`, handle: `col-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  describe('collections', () => {
    it('putting a project in a collection saves it; unsaving takes it out of every collection; deleting a collection keeps the saves', async () => {
      const [a, b] = await projectsOf(2);
      expect((await rpc('collections', 'createCollection', [{ name: '  ' }], who.me)).data).toMatchObject({ error: expect.stringMatching(/name/) });
      const c1 = (await rpc('collections', 'createCollection', [{ name: 'Castles to build', visibility: 'public' }, a], who.me)).data.id as string;
      const c2 = (await rpc('collections', 'createCollection', [{ name: 'Later' }], who.me)).data.id as string;
      const saved = () => db.select().from(t.saves).where(o.and(o.eq(t.saves.userId, who.me.id), o.eq(t.saves.targetKind, 'project')));
      expect((await saved()).map((s) => s.targetId)).toEqual([a]);
      expect((await rpc('collections', 'setProjectCollections', [b, [c1, c2]], who.me)).data).toEqual({ ok: true });
      const pop = (await rpc('collections', 'projectCollections', [b], who.me)).data.list as { id: string; has: boolean; count: number }[];
      expect(pop.filter((x) => x.has).map((x) => x.id).sort()).toEqual([c1, c2].sort());
      // 남의 컬렉션에는 못 넣는다
      await rpc('collections', 'setProjectCollections', [a, [c1]], who.other);
      expect((await db.select().from(t.collectionItems).where(o.eq(t.collectionItems.collectionId, c1))).map((x) => x.projectId).sort()).toEqual([a, b].sort());
      // 저장을 풀면 모든 컬렉션에서 빠진다
      await rpc('social', 'toggleSave', ['project', b], who.me);
      expect(await db.select().from(t.collectionItems).where(o.eq(t.collectionItems.projectId, b!))).toEqual([]);
      // 컬렉션을 지워도 저장은 남는다
      expect((await rpc('collections', 'deleteCollection', [c1], who.me)).data).toEqual({ ok: true });
      expect((await saved()).map((s) => s.targetId)).toEqual([a]);
      expect((await rpc('collections', 'deleteCollection', [c2], who.other)).data).toMatchObject({ error: expect.any(String) });
    });

    it('a private collection is only its owner’s; a public one shows only what the visitor may see, and on the profile', async () => {
      const [a, b] = await projectsOf(2);
      const pub = (await rpc('collections', 'createCollection', [{ name: 'Public picks', visibility: 'public' }, a], who.me)).data.id as string;
      await rpc('collections', 'setProjectCollections', [b, [pub]], who.me);
      const priv = (await rpc('collections', 'createCollection', [{ name: 'Secret' }, a], who.me)).data.id as string;
      expect(await load('collection', `/collections/${priv}`, { id: priv }, who.other)).toMatchObject({ notFound: true });
      expect((await load('collection', `/collections/${priv}`, { id: priv }, who.me)).data.c.mine).toBe(true);
      await db.update(t.projects).set({ hiddenAt: new Date() }).where(o.eq(t.projects.id, b!)); // 숨긴 프로젝트는 빠진다
      const seen = (await load('collection', `/collections/${pub}`, { id: pub }, who.other)).data.c;
      expect(seen.items.map((p: { id: string }) => p.id)).toEqual([a]);
      const prof = (await load('profile', `/@col-me-${stamp}`, { handle: `col-me-${stamp}` }, who.other)).data;
      expect(prof.collections.map((c: { name: string }) => c.name)).toEqual(['Public picks']);
      const mine = (await load('library', '/library', {}, who.me)).data;
      expect(mine.collections.map((c: { name: string }) => c.name)).toEqual(expect.arrayContaining(['Public picks', 'Secret']));
    });
  });

  describe('support', () => {
    it('a request goes to staff, who reply by name; the email shows only when asked, and that is logged', async () => {
      expect((await rpc('support', 'contactLefa', ['account', 'help'], who.me)).data).toMatchObject({ error: expect.stringMatching(/more/) });
      expect((await rpc('support', 'contactLefa', ['account', 'my password: hunter2hunter2 does not work'], who.me)).data).toMatchObject({ error: expect.stringMatching(/passwords/) });
      const id = (await rpc('support', 'contactLefa', ['content', 'My project was hidden but I think it was a mistake.', 'https://lefa.pics/projects/x'], who.me)).data.id as string;
      expect(await load('support-request', `/settings/help/${id}`, { id }, who.other)).toMatchObject({ notFound: true });
      expect(await load('ops-support', '/ops/support', {}, who.me)).toMatchObject({ notFound: true });
      const list = (await load('ops-support', '/ops/support', {}, who.staff)).data;
      expect(list.rows.find((r: { id: string }) => r.id === id)).toMatchObject({ from: `@col-me-${stamp}`, status: 'open' });
      const thread = (await load('ops-support-request', `/ops/support/${id}`, { id }, who.staff)).data.t;
      expect(JSON.stringify(thread)).not.toContain('@t.local'); // 메일은 가려져 있다
      expect((await rpc('support', 'replySupport', [id, 'Please send an appeal from the project page.'], who.staff)).data).toEqual({ ok: true });
      const [n] = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, who.me.id), o.sql`${t.notifications.kind}::text = 'support'`));
      expect(n!.data).toMatchObject({ supportId: id });
      expect((await db.select().from(t.supportRequests).where(o.eq(t.supportRequests.id, id)))[0]!.status).toBe('waiting');
      expect((await rpc('support', 'replySupport', [id, 'Thanks, done.'], who.me)).data).toEqual({ ok: true });
      expect((await db.select().from(t.supportRequests).where(o.eq(t.supportRequests.id, id)))[0]!.status).toBe('open');
      expect((await rpc('support', 'showMemberEmail', [id], who.other)).notFound).toBe(true);
      expect((await rpc('support', 'showMemberEmail', [id], who.staff)).data).toEqual({ ok: true, email: `col-me-${stamp}@t.local` });
      const log = await db.select().from(t.auditLog).where(o.eq(t.auditLog.targetId, who.me.id));
      expect(log.map((l) => l.action)).toContain('support.reveal_email');
      expect(JSON.stringify(log)).not.toContain('@t.local');
      expect((await rpc('support', 'replySupport', [id, '', true], who.staff)).data).toEqual({ ok: true });
      expect((await db.select().from(t.supportRequests).where(o.eq(t.supportRequests.id, id)))[0]!.status).toBe('closed');
    });
  });

  describe('rights and permissions', () => {
    it('first publish needs the maker’s rights confirmation; the model file downloads only when the maker allows it', async () => {
      const [p] = await projectsOf(1, false);
      const [m] = await db.insert(t.media).values({ ownerId: who.maker.id, kind: 'image', storageKey: `media/${p}.png`, mime: 'image/png', bytes: 1 }).returning();
      await db.update(t.projects).set({ coverMediaId: m!.id }).where(o.eq(t.projects.id, p!));
      expect((await rpc('studio', 'setProjectStatus', [p, 'published'], who.maker)).data).toMatchObject({ error: expect.stringMatching(/right to share/) });
      const form = (extra: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ title: 'Castle', viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', license: 'CC BY 4.0', allowBuilds: 'on', ...extra })) f.set(k, v); return f; };
      const save = async (extra: Record<string, string>) => {
        const body = new FormData(); body.set('__args', wire.encode([p, null, { __form: 0 }])); for (const [k, v] of form(extra)) body.set(`__0:${k}`, v as string);
        return wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/updateProject', who.maker, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
      };
      expect(await save({ rightsConfirmed: 'on' })).toMatchObject({ ok: true });
      const [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, p!));
      expect(row!.rights).toMatchObject({ by: who.maker.id, via: 'studio' });
      expect(row!.permissions).toMatchObject({ allowBuilds: true, sourceFile: 'not_shared' });
      expect((await rpc('studio', 'setProjectStatus', [p, 'published'], who.maker)).data).toMatchObject({ ok: true });
      // 원본 파일: 지금 버전이 있고 허락했을 때만
      const key = `sources/${p}/1/castle.io`; mkdirSync(join(storage, `sources/${p}/1`), { recursive: true }); writeFileSync(join(storage, key), 'io-bytes');
      const pkg = `packages/${p}/1`; mkdirSync(join(storage, pkg), { recursive: true });
      writeFileSync(join(storage, pkg, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }], colors: [], instances: [{ id: '1', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] }));
      const [rv] = await db.insert(t.revisions).values({ projectId: p!, number: 1, source: 'web_upload', sourceFileKey: key, sourceFileName: 'castle.io', status: 'ready', packageKey: pkg, publishedAt: new Date() }).returning();
      await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, p!));
      expect((await web(`/api/projects/${p}/model-file`, who.other)).status).toBe(404);
      expect((await web(`/api/projects/${p}/model-file`, who.maker)).status).toBe(200);
      expect((await load('project', `/projects/${p}`, { id: p! }, who.other)).data.p).toMatchObject({ sourceDownload: false, rights: { via: 'studio' } });
      await save({ rightsConfirmed: 'on', sourceFile: 'everyone' });
      const r = await web(`/api/projects/${p}/model-file`, who.other);
      expect([r.status, await r.text(), r.headers.get('content-disposition')]).toEqual([200, 'io-bytes', 'attachment; filename="castle.io"']);
      // 공개한 뒤에는 확인을 풀 수 없다
      await save({});
      expect((await db.select().from(t.projects).where(o.eq(t.projects.id, p!)))[0]!.rights).toMatchObject({ via: 'studio' });
    });
  });
});
