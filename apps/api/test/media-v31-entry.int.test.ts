// Media Lab v3.1 · 내 작업의 형식 거르기 · 샘플 표시 · 마법사 작품의 조립 단계 (lefa_test DB, 실제 웹 경로 /api/load)
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('media v3.1 entry', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const load = async (name: string, path: string, as: Who, sp: Record<string, string> = {}) => {
    const res = await app.request(`http://lefa.local/api/load/${name}?${new URLSearchParams({ __p: '{}', __path: path, ...sp })}`, { headers: { cookie: `lefa_session=${as.cookie}`, 'x-forwarded-for': `198.51.100.${stamp % 200}` } });
    return wire.decode<{ data?: any }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const titles = (d: { projects: { title: string }[] }) => d.projects.map((p) => p.title).sort();
  let work = '';

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `v31-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `V31 ${name}`, handle: `v3_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const project = (ownerId: string, title: string, kind: 'image' | 'video', template: string, sourceKind = 'photos') =>
      db.insert(t.mediaProjects).values({ ownerId, title, aspect: '4:5', durationS: 20, template, sourceKind: sourceKind as 'photos', kind });
    await project(who.a.id, 'Reel', 'video', 'cinematic_reveal', 'sample');
    await project(who.a.id, 'Still', 'image', 'blank');
    await project(who.a.id, 'Cards', 'video', 'photo_carousel');
    await project(who.b.id, 'Theirs', 'video', 'photo_carousel');
    const [w] = await db.insert(t.projects).values({ ownerId: who.a.id, title: 'Model only', slug: `v31-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS }).returning();
    work = w!.id;
    await db.insert(t.revisions).values({ projectId: work, number: 1, source: 'web_upload', sourceFileKey: `sources/${work}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${work}/1`, partCount: 3, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } });
    process.env.MEDIA_LAB_V2 = '1';
  });
  afterEach(() => { vi.unstubAllEnvs(); process.env.MEDIA_LAB_V2 = '1'; });

  it('filters my jobs by format and ignores unknown values; nobody else’s jobs show up', async () => {
    const all = await load('studio-media', '/studio/media', who.a);
    expect(titles(all)).toEqual(['Cards', 'Reel', 'Still']);
    expect(titles(await load('studio-media', '/studio/media', who.a, { format: 'carousel' }))).toEqual(['Cards']);
    expect(titles(await load('studio-media', '/studio/media', who.a, { format: 'photo' }))).toEqual(['Still']);
    expect(titles(await load('studio-media', '/studio/media', who.a, { format: 'video' }))).toEqual(['Reel']);
    expect(titles(await load('studio-media', '/studio/media', who.a, { format: 'tour' }))).toEqual(['Cards', 'Reel', 'Still']);
    expect(titles(await load('studio-media', '/studio/media', who.b, { format: 'carousel' }))).toEqual(['Theirs']);
    expect(all.projects.filter((p: { sample: boolean }) => p.sample).map((p: { title: string }) => p.title)).toEqual(['Reel']);
  });

  it('a job from before the silent default keeps its template’s sound when never saved; a new one starts silent, and a duplicate follows its original', async () => {
    const save = await import('../src/lib/media-project-save'); const { sfxSettingOf } = await import('../src/lib/media-scene/audio-events'); const projects = await import('../src/lib/media-projects');
    const make = async (extra: { quietStart?: boolean }) => (await db.insert(t.mediaProjects).values({ ownerId: who.b.id, title: 'Sound', aspect: '9:16', durationS: 20, template: 'cinematic', sourceKind: 'photos', kind: 'video', ...extra }).returning())[0]!.id;
    const on = async (id: string) => sfxSettingOf((await save.loadProjectSnapshot(who.b.id, id))!.snapshot).on;
    const [old, fresh] = [await make({ quietStart: false }), await make({})];
    expect([await on(old), await on(fresh)]).toEqual([true, false]);
    const copy = await projects.duplicateProject(who.b.id, old);
    expect(copy).toMatchObject({ ok: true });
    expect(await on((copy as { id: string }).id)).toBe(true);
  });

  it('the wizard knows whether a work’s model has build steps', async () => {
    const d = await load('studio-media-new', '/studio/media/new', who.a);
    expect(d.wizard.works.find((w: { id: string }) => w.id === work)).toMatchObject({ model: 'ready', steps: false });
  });
});
