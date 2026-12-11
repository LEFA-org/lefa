// Media Lab 만들기 둘러보기 통합 테스트 (lefa_test DB, 실제 웹 경로): 편집기 로더가 "처음이면 저절로 열기"(tour)를 돌려주고,
// 건너뛰기 · Esc · Done이 남기는 안내(media_tour)는 계정별로 서버에 저장되며 다른 둘러보기와 따로다 · 모르는 안내 이름은 거절 · WORK_TOUR_AUTO=0이면 저절로는 안 열린다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab create tour', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let hints: typeof import('../src/lib/hints');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const projects: Record<'a' | 'b', string> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const loadEdit = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const seen = async (id: string) => ((await db.select({ h: t.users.dismissedHints }).from(t.users).where(o.eq(t.users.id, id)))[0]?.h ?? []) as string[];

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mt-')); process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); hints = await import('../src/lib/hints');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mt-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MT ${name}`, handle: `mt_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
      // 각자 3D 모델이 있는 작품 하나와 그 작품으로 만든 프로젝트 하나
      const [p] = await db.insert(t.projects).values({ ownerId: u!.id, title: `Tour car ${name} ${stamp}`, slug: `mt-${name}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS }).returning();
      const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
        packageKey: `packages/${p!.id}/1`, partCount: 100, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
      await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
      const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, purpose: 'showcase', aspect: '9:16', duration: 20, title: `Tour reel ${name}` }], who[name]);
      projects[name] = made.data.id;
    }
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('the editor loader says "open the tour" for someone who has not seen it, and the answer is per account', async () => {
    expect((await loadEdit(projects.a, who.a)).data.tour).toBe(true);
    expect((await loadEdit(projects.b, who.b)).data.tour).toBe(true);
  });

  it('skip, Esc and Done all record media_tour on the server, and then it does not open again — for that account only', async () => {
    expect((await rpc('settings', 'dismissHint', ['media_tour'], who.a)).data).toEqual({ ok: true });
    expect(await seen(who.a.id)).toContain('media_tour');
    expect((await loadEdit(projects.a, who.a)).data.tour).toBe(false);
    expect((await loadEdit(projects.b, who.b)).data.tour).toBe(true); // 남의 계정은 그대로
    expect(await seen(who.b.id)).not.toContain('media_tour');
    // 다시 기록해도 한 번만 남는다 (?로 다시 보고 닫을 때)
    await rpc('settings', 'dismissHint', ['media_tour'], who.a);
    expect((await seen(who.a.id)).filter((h) => h === 'media_tour')).toHaveLength(1);
  });

  it('only known hint names are accepted, and a logged-out caller records nothing', async () => {
    expect((await rpc('settings', 'dismissHint', ['media_tour_x'], who.b)).data).toEqual({ error: 'Unknown hint.' });
    expect((await rpc('settings', 'dismissHint', ['media_tour'], null)).data).toEqual({ error: 'Log in first.' });
    expect(await seen(who.b.id)).toEqual([]);
  });

  it('is separate from the Studio tour and the work editor tour: seeing those does not close this one, and this one does not close them', async () => {
    await rpc('settings', 'dismissHint', ['studio_tour'], who.b); await rpc('settings', 'dismissHint', ['work_tour'], who.b);
    expect((await loadEdit(projects.b, who.b)).data.tour).toBe(true);
    expect(await seen(who.b.id)).toEqual(['studio_tour', 'work_tour']);
    await rpc('settings', 'dismissHint', ['media_tour'], who.b);
    expect((await loadEdit(projects.b, who.b)).data.tour).toBe(false);
    expect(await seen(who.b.id)).toEqual(['studio_tour', 'work_tour', 'media_tour']);
    // 아래 시험을 위해 이 계정의 기록을 비운다
    await db.update(t.users).set({ dismissedHints: [] }).where(o.eq(t.users.id, who.b.id));
  });

  it('WORK_TOUR_AUTO=0 switches the automatic opening off (the ? button still replays)', async () => {
    vi.stubEnv('WORK_TOUR_AUTO', '0');
    expect(await hints.showMediaTour(who.b.id)).toBe(false);
    vi.unstubAllEnvs();
    expect(await hints.showMediaTour(who.b.id)).toBe(true);
  });

  it('New project has its own record (media_wizard_tour): the loader opens it once, per account, separate from the editor part', async () => {
    const loadNew = async (as: Who) => wire.decode<{ data?: any }>(await (await web(`/api/load/studio-media-new?${new URLSearchParams({ __p: JSON.stringify({}), __path: '/studio/media/new' })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await loadNew(who.a)).data.wizard.tour).toBe(true); // 편집기 몫(media_tour)을 봤어도 새 프로젝트는 따로
    expect((await rpc('settings', 'dismissHint', ['media_wizard_tour'], who.a)).data).toEqual({ ok: true });
    expect((await loadNew(who.a)).data.wizard.tour).toBe(false);
    expect((await loadNew(who.b)).data.wizard.tour).toBe(true); // 남의 계정은 그대로
    expect(await seen(who.a.id)).toEqual(expect.arrayContaining(['media_tour', 'media_wizard_tour']));
    // 건너뛰기는 두 몫을 다 남긴다 (화면이 두 번 기록한다): 편집기 몫도 다시 안 열린다
    await rpc('settings', 'dismissHint', ['media_wizard_tour'], who.b); await rpc('settings', 'dismissHint', ['media_tour'], who.b);
    expect((await loadEdit(projects.b, who.b)).data.tour).toBe(false);
    vi.stubEnv('WORK_TOUR_AUTO', '0');
    expect(await hints.showMediaTour(who.a.id, 'media_wizard_tour')).toBe(false);
    await db.update(t.users).set({ dismissedHints: [] }).where(o.eq(t.users.id, who.a.id));
    expect(await hints.showMediaTour(who.a.id, 'media_wizard_tour')).toBe(false); // 꺼짐은 기록과 무관
  });

  it('someone else’s project is still a 404, tour or not', async () => {
    expect((await loadEdit(projects.a, who.b)).notFound).toBe(true);
  });
});
