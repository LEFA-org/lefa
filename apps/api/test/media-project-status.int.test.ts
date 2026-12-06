// Media Lab v2 프로젝트 상태 · 진입 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc):
// 목록 카드의 보이는 상태(초안 · 준비 중 · 확인 필요 · 내보냄) · 보관하면 기본 목록에서 빠지고 ?status=archived에 · revision은 그대로 ·
// 남의 것은 보관할 수 없다 · 개요 · 편집기 로더의 상태 · 연결한 작품이 비공개면 workShared false · 작품에서 "Make a video"(?source=work&work=) · 플래그가 꺼지면 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab v2 project status', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const work: Record<'pub' | 'priv' | 'conv' | 'bad', string> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const create = async (as: Who, workId: string, title: string) =>
    (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, purpose: 'showcase', aspect: '9:16', duration: 20, title }], as)).data as { ok: true; id: string };
  const job = async (userId: string, mediaProjectId: string, status: 'rendering' | 'ready' | 'failed' | 'interrupted' | 'cancelled', ago = 0) =>
    db.insert(t.mediaJobs).values({ userId, mediaProjectId, kind: 'image', format: 'png', aspect: '9:16', status, tokenHash: randomBytes(16).toString('hex'),
      createdAt: new Date(Date.now() - ago), finishedAt: status === 'rendering' ? null : new Date() });
  const states = async (as: Who, sp: Record<string, string> = {}) => {
    const d = (await load('studio-media', '/studio/media', {}, as, sp)).data;
    return Object.fromEntries((d.projects as { title: string; state: { key: string; reason?: string } }[]).map((p) => [p.title, p.state.reason ? `${p.state.key}:${p.state.reason}` : p.state.key]));
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mps-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mps-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MPS ${name}`, handle: `mps_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (name: string, model: 'ready' | 'converting' | 'failed', visibility: 'public' | 'private' = 'public') => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MPS ${name} ${stamp}`, slug: `mps-${name}-${stamp}`, status: 'published', visibility, permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: model,
        packageKey: model === 'ready' ? `packages/${p!.id}/1` : null, partCount: model === 'ready' ? 61 : null,
        capabilities: model === 'ready' ? { view3d: true, partSelection: true, poses: false, steps: false } : null }).returning();
      await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      return p!.id;
    };
    work.pub = await mk('pub', 'ready'); work.priv = await mk('priv', 'ready', 'private'); work.conv = await mk('conv', 'converting'); work.bad = await mk('bad', 'failed');
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  describe('flag on', () => {
    beforeAll(() => { process.env.MEDIA_LAB_V2 = '1'; });

    it('cards show draft, preparing, needs attention and exported from files and the last export', async () => {
      const draft = await create(who.a, work.pub, 'S draft');
      await create(who.a, work.conv, 'S preparing');
      await create(who.a, work.bad, 'S model failed');
      const failed = await create(who.a, work.pub, 'S export failed');
      const done = await create(who.a, work.pub, 'S exported');
      await job(who.a.id, failed.id, 'ready', 60_000); await job(who.a.id, failed.id, 'failed'); // 마지막 것이 실패
      await job(who.a.id, done.id, 'failed', 60_000); await job(who.a.id, done.id, 'ready');
      await job(who.a.id, draft.id, 'interrupted'); // 탭을 닫아 멈춘 것은 실패가 아니다
      expect(await states(who.a)).toMatchObject({
        'S draft': 'draft', 'S preparing': 'preparing', 'S model failed': 'attention:model_failed', 'S export failed': 'attention:export_failed', 'S exported': 'exported',
      });
      // 거르기는 보이는 상태로 (초안에는 준비 중도)
      expect(Object.keys(await states(who.a, { status: 'attention' })).sort()).toEqual(['S export failed', 'S model failed']);
      expect(Object.keys(await states(who.a, { status: 'exported' }))).toEqual(['S exported']);
      expect(Object.keys(await states(who.a, { status: 'draft' })).sort()).toEqual(['S draft', 'S preparing']);
      // 개요 · 편집기도 같은 상태
      const ov = (await load('studio-media-project', `/studio/media/projects/${failed.id}`, { id: failed.id }, who.a)).data;
      expect(ov.state).toEqual({ key: 'attention', reason: 'export_failed' });
      const ed = (await load('studio-media-project-edit', `/studio/media/projects/${done.id}/edit`, { id: done.id }, who.a)).data;
      expect(ed.state).toEqual({ key: 'exported' });
    });

    it('a running export shows as rendering on the card', async () => {
      const r = await create(who.a, work.pub, 'S running');
      await job(who.a.id, r.id, 'rendering');
      expect((await states(who.a))['S running']).toBe('rendering');
    });

    it('archive hides a project from the default list without touching its revision; restore brings it back as a draft; others can’t', async () => {
      const r = await create(who.a, work.pub, 'S archive me');
      const before = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, r.id)))[0]!;
      expect((await rpc('media-project-status', 'archiveMediaProject', [r.id, true], who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
      expect((await rpc('media-project-status', 'archiveMediaProject', [r.id, 'yes'], who.a)).data).toMatchObject({ code: 'BAD_INPUT' });
      expect((await rpc('media-project-status', 'archiveMediaProject', [r.id, true], who.a)).data).toEqual({ ok: true });
      const after = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, r.id)))[0]!;
      expect(after).toMatchObject({ status: 'archived', revision: before.revision });
      expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
      const list = (await load('studio-media', '/studio/media', {}, who.a)).data;
      expect(list.projects.map((p: { id: string }) => p.id)).not.toContain(r.id);
      expect(list.archived).toBeGreaterThanOrEqual(1);
      expect(await states(who.a, { status: 'archived' })).toMatchObject({ 'S archive me': 'archived' });
      expect((await load('studio-media-project', `/studio/media/projects/${r.id}`, { id: r.id }, who.a)).data.state).toEqual({ key: 'archived' });
      expect((await rpc('media-project-status', 'archiveMediaProject', [r.id, false], who.a)).data).toEqual({ ok: true });
      expect((await states(who.a))['S archive me']).toBe('draft');
    });

    it('the overview says when the linked work isn’t shareable yet', async () => {
      const priv = await create(who.a, work.priv, 'S private work');
      const pub = await create(who.a, work.pub, 'S public work');
      expect((await load('studio-media-project', `/studio/media/projects/${priv.id}`, { id: priv.id }, who.a)).data.workShared).toBe(false);
      expect((await load('studio-media-project', `/studio/media/projects/${pub.id}`, { id: pub.id }, who.a)).data.workShared).toBe(true);
    });

    it('“Make a video” from a work opens the new-project steps and lists projects already linked to it', async () => {
      const d = (await load('studio-media-new', '/studio/media/new', {}, who.a, { source: 'work', work: work.priv })).data;
      expect(d.mode).toBe('wizard');
      expect(d.wizard.works.map((w: { id: string }) => w.id)).toContain(work.priv);
      expect(d.wizard.linked.map((p: { title: string }) => p.title)).toEqual(['S private work']);
      // ?work= 하나만은 그대로 이미지 · 회전 영상 편집 (옛 길 — Make an image or video · E2E가 쓴다)
      expect((await load('studio-media-new', '/studio/media/new', {}, who.a, { work: work.pub })).data.mode).toBe('edit');
      // 남의 계정에서는 아무것도 연결돼 있지 않다
      expect((await load('studio-media-new', '/studio/media/new', {}, who.b, { source: 'work', work: work.priv })).data.wizard.linked).toEqual([]);
    });
  });

  describe('flag off', () => {
    it('the archive action is not there and ?source=work stays on the old editor', async () => {
      vi.stubEnv('MEDIA_LAB_V2', '');
      const id = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id)))[0]!.id;
      const r = await rpc('media-project-status', 'archiveMediaProject', [id, true], who.a);
      expect(r.notFound).toBe(true); expect(r.status).toBe(404);
      expect((await load('studio-media-new', '/studio/media/new', {}, who.a, { source: 'work', work: work.pub })).data.mode).toBe('edit');
    });
  });
});
