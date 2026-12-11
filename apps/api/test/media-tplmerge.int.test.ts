// Media Lab 템플릿 통합 A 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 지운 템플릿(Satisfying Build · Technical Showcase Light)으로
// 저장한 옛 프로젝트가 장면 · 글자 그대로 열리고(쇼케이스로), 안내는 한 번만, 저장하면 템플릿 열이 저절로 옮겨 가고(template_applied는 남기지 않는다), 내보내기도 같은 스냅샷으로
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab template merge A: old projects', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let scene: typeof import('../src/lib/media-scene');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}`, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const applied = async (u: Who) => (await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.ownerId, u.id), o.eq(t.analyticsEvents.kind, 'template_applied' as never))));

  /** 옛 클라이언트가 지운 템플릿으로 저장해 둔 프로젝트: 스냅샷(옛 템플릿 그대로) + 열(밑줄형) */
  const oldProject = async (slug: 'satisfying-build' | 'technical-showcase-light', title: string) => {
    const { id } = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title }], who.a) as { id: string };
    const fresh = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    const model = fresh.assets.find((a) => a.kind === 'model')!.id;
    const old = scene.buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: model, title: fresh.work.title, creator: fresh.work.creator, partCount: fresh.work.partCount, hasBuildSteps: false }).snapshot;
    await db.update(t.mediaProjects).set({ snapshot: old as never, template: slug.replace(/-/g, '_'), revision: 5 }).where(o.eq(t.mediaProjects.id, id));
    return { id, old };
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1'; process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-tplm-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); scene = await import('../src/lib/media-scene');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `tplm-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `TM ${name}`, handle: `tm_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `TM work ${stamp}`, slug: `tm-work-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  it('an old Satisfying Build project opens with every scene and word as saved, under Cinematic Showcase, with the note once', async () => {
    const { id, old } = await oldProject('satisfying-build', 'Old build');
    const ed = (await load('studio-media-project-edit', id, who.a)).data;
    const s = ed.snapshot as ProjectSnapshot;
    // 데이터 그대로 (읽을 때 넣는 작품 주소와 그 줄 높이만 다르다 — 공개 작품이라 주소가 두 줄이 된다)
    expect(s.scenes).toEqual(old.scenes);
    const { CTA_TRACK } = await import('../src/lib/media-scene/ending');
    const noBox = (x: ProjectSnapshot) => x.tracks.map((tr) => (tr.id === CTA_TRACK ? { ...tr, clips: tr.clips.map(({ box: _b, ...c }) => c) } : tr));
    expect(noBox(s)).toEqual(noBox(old));
    expect(s.templateSlug).toBe('satisfying-build');
    expect(scene.findTemplate(s.templateSlug!)?.slug).toBe('cinematic-reveal');
    expect(ed.project.template).toBe('satisfying_build');
    expect(ed.moved).toEqual({ from: 'Satisfying Build', to: 'Cinematic Showcase', removed: false });
    // 남의 프로젝트는 404 그대로
    expect((await load('studio-media-project-edit', id, who.b)).notFound).toBe(true);
    // Got it → 다시 열어도 없다 (어느 프로젝트에서도 — 한 번만)
    expect(await rpc('settings', 'dismissHint', ['media_template_moved'], who.a)).toEqual({ ok: true });
    expect((await load('studio-media-project-edit', id, who.a)).data.moved).toBeNull();
    const other = await oldProject('technical-showcase-light', 'Old tech');
    expect((await load('studio-media-project-edit', other.id, who.a)).data.moved).toBeNull();
  });

  it('a removed Technical Showcase Light project says the template was removed, and a current project has no note', async () => {
    const { id, old } = await oldProject('technical-showcase-light', 'Tech for b');
    // b의 작품이 아니어도 프로젝트는 a 것 — 안내는 그 사람 기준이라 b를 따로 만든다
    await db.update(t.mediaProjects).set({ ownerId: who.b.id }).where(o.eq(t.mediaProjects.id, id));
    const ed = (await load('studio-media-project-edit', id, who.b)).data;
    expect(ed.snapshot.scenes).toEqual(old.scenes);
    expect(ed.moved).toEqual({ from: 'Technical Showcase Light', to: 'Cinematic Showcase', removed: true });
    const { id: now } = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'Now' }], who.a) as { id: string };
    await db.update(t.users).set({ dismissedHints: [] }).where(o.eq(t.users.id, who.a.id));
    expect((await load('studio-media-project-edit', now, who.a)).data.moved).toBeNull();
  });

  it('saving moves the template column to the merged template without a template_applied event; the snapshot keeps what it was', async () => {
    const { id } = await oldProject('satisfying-build', 'Old build save');
    const ed = (await load('studio-media-project-edit', id, who.a)).data;
    const before = (await applied(who.a)).length;
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, ed.snapshot, ed.revision], who.a)).toEqual({ ok: true, revision: 6 });
    expect((await row(id)).template).toBe('cinematic_reveal');
    expect(await applied(who.a)).toHaveLength(before); // 고른 것이 아니라 이사 — 기록하지 않는다
    const again = (await load('studio-media-project-edit', id, who.a)).data;
    expect(again.snapshot.scenes).toEqual(ed.snapshot.scenes);
    expect(again.snapshot.templateSlug).toBe('satisfying-build');
    // 갤러리에서 다른 템플릿으로 바꾸면 그때는 기록한다 — 옛 제목이 둘이 되지 않는다
    const switched = scene.applyTemplate(again.snapshot, 'instructions-promo-light', 'keep-content').snapshot;
    const titles = (x: ProjectSnapshot) => x.tracks.flatMap((tr) => tr.clips).filter((c) => c.text?.binding === 'title').length;
    expect(titles(switched)).toBe(titles(scene.buildProjectFromTemplate('instructions-promo-light', { aspect: '9:16', hasModel: true, title: 'x', partCount: 61 }).snapshot));
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, switched, 6], who.a)).toEqual({ ok: true, revision: 7 });
    expect((await applied(who.a)).length).toBe(before + 1);
  });

  it('the export screen and export start run on the saved old snapshot', async () => {
    const { id, old } = await oldProject('satisfying-build', 'Old build export');
    const e = (await load('studio-media-project-export', id, who.a, { kind: 'image', frame: '30' })).data;
    expect(e.snapshot.templateSlug).toBe('satisfying-build');
    expect(e.snapshot.scenes).toEqual(old.scenes);
    const job = await rpc('media-export', 'startExport', [{ mediaProjectId: id, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], who.a);
    expect(job).toMatchObject({ jobId: expect.any(String) });
    expect((await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.id, job.jobId)))[0]).toMatchObject({ mediaProjectId: id });
  });

  it('an old row without a saved snapshot is built as Cinematic Showcase (never a blank project) and opens in Quick', async () => {
    const { id } = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'No snapshot', template: 'technical-showcase-light' }], who.a) as { id: string };
    expect((await row(id)).template).toBe('cinematic_reveal');
    await db.update(t.mediaProjects).set({ template: 'technical_showcase_light', snapshot: null, mode: null }).where(o.eq(t.mediaProjects.id, id));
    const ed = (await load('studio-media-project-edit', id, who.a)).data;
    expect(ed.snapshot.templateSlug).toBe('cinematic-reveal');
    expect(ed.snapshot.scenes.map((x: { name: string }) => x.name)).toEqual(['Opening', 'Exterior', 'Exterior', 'Exterior', 'Reveal']); // 단계 없는 모델은 짧은 컷
    expect(scene.validateSnapshot(ed.snapshot).ok).toBe(true);
    const { editorHref } = await import('../src/lib/media-project-config');
    expect(editorHref({ id, mode: null, template: 'technical_showcase_light' })).toBe(`/studio/media/projects/${id}/quick`);
  });
});
