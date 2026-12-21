// 품질 점검 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 내보내기 로더가 주인에게만 점검 결과를 준다(남의 것 · 꺼짐은 404),
// 결과는 계산할 뿐 저장하지 않는다(스냅샷 · revision 그대로), 고친 스냅샷은 저장 규칙(검증 · revision)을 통과하고 항목이 사라진다,
// 점검 항목이 있어도 내보내기 시작은 예전처럼 된다 (새로 막는 것이 없다)
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab quality check', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let jobs: typeof import('../src/lib/media-jobs'); let q: typeof import('../src/lib/media-scene/quality');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let mp = ''; let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id: mp }), __path: `/studio/media/projects/${mp}/export`, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); jobs = await import('../src/lib/media-jobs'); q = await import('../src/lib/media-scene/quality');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mq-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MQ ${name}`, handle: `mq_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MQ car ${stamp}`, slug: `mq-car-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 61, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
    // 길이 · 장면 점검을 이 시험이 아는 Cinematic Showcase로 고정한다 — 새 기본(Cinematic Assembly)의 점검은 아래 따로
    mp = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: p!.id, aspect: '9:16', duration: 20, template: 'cinematic_reveal', title: `Quality ${stamp}` }], who.a)).data.id;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('the export page gets the quality report for the owner only; nothing about it is stored', async () => {
    const before = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp)))[0]!;
    const r = await load(who.a);
    expect(r.data.quality).toMatchObject({ score: { total: 100 }, checked: expect.arrayContaining(['text_size', 'ending', 'rhythm']), notChecked: expect.arrayContaining(['blank_frame']) });
    expect(r.data.quality.score.possible).toBeGreaterThan(0);
    expect(r.data.quality.items.every((x: { severity: string }) => x.severity !== 'rework')).toBe(true);
    // 다른 비율로 열면 그 비율로 본다
    expect((await load(who.a, { aspect: '16:9' })).data.quality.score.total).toBe(100);
    // 남의 것 · 로그인 안 함 · 꺼짐
    expect((await load(who.b)).notFound).toBe(true);
    expect((await load(null)).data?.quality).toBeUndefined();
    vi.stubEnv('MEDIA_LAB_V2', '0');
    expect((await load(who.a)).notFound).toBe(true);
    vi.unstubAllEnvs(); process.env.MEDIA_LAB_V2 = '1';
    const after = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp)))[0]!;
    expect(after.revision).toBe(before.revision);
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it('the default project for a 3D model (Cinematic Assembly) also scores 100 with nothing to rework; its rhythm check is skipped on purpose', async () => {
    const keep = mp;
    try {
      const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: `Quality default ${stamp}` }], who.a);
      mp = made.data.id;
      const q = (await load(who.a)).data;
      expect((q.snapshot as { templateSlug: string }).templateSlug).toBe('cinematic-assembly');
      expect(q.quality).toMatchObject({ score: { total: 100 }, items: [], checked: expect.arrayContaining(['text_size', 'ending']) });
      expect(q.quality.checked).not.toContain('rhythm'); // 길이가 모델 따라 정해지고 장면 리듬이 Hook · Assembly · Reveal로 정해진 템플릿 (checks.skip)
    } finally { mp = keep; }
  });

  it('a broken project lists the items, still starts an export as before, and the saved fixes clear them', async () => {
    const page = (await load(who.a)).data;
    const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    const title = s.tracks.find((x) => x.id === 'track-text-title')!.clips[0]!;
    // 제목을 작게 · 아주 짧게 (편집기에서 할 수 있는 것)
    const broken = { ...s, tracks: s.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === title.id ? { ...c, durationFrames: 6, outFrame: c.inFrame + 6, fadeInFrames: 0, textStyle: { ...c.textStyle!, size: 40 } } : c)) })) };
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, broken, page.revision], who.a);
    expect(saved.data).toMatchObject({ ok: true });
    const r = (await load(who.a)).data;
    expect(r.quality.items.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([`text_size:${title.id}`, `text_reading_time:${title.id}`]));
    expect(r.quality.score.points).toBeLessThan(page.quality.score.points);
    // 점검 항목이 있어도 시작은 된다 (예전에 막지 않던 것은 지금도 막지 않는다)
    const start = (await rpc('media-export', 'startExport', [{ mediaProjectId: mp, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], who.a)).data;
    expect(start).toMatchObject({ ok: true });
    await jobs.cancelJob(who.a.id, start.jobId);
    // 내보내기 화면의 "Fix all": 같은 순수 함수 → 저장(revision 규칙) → 다시 읽으면 항목이 없다
    const fixedSnap = q.fixAllQuality({ snapshot: r.snapshot, aspect: '9:16', bounds: r.modelBounds }).snapshot;
    const s2 = await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, fixedSnap, r.revision], who.a);
    expect(s2.data).toMatchObject({ ok: true, revision: r.revision + 1 });
    const r2 = (await load(who.a)).data;
    expect(r2.quality.items.map((x: { id: string }) => x.id)).not.toEqual(expect.arrayContaining([`text_size:${title.id}`]));
    expect(r2.quality.items.map((x: { id: string }) => x.id)).not.toContain(`text_reading_time:${title.id}`);
    // 남의 계정은 고친 것을 저장할 수 없다
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [mp, fixedSnap, r2.revision], who.b)).data).toMatchObject({ ok: false, code: 'not_found' });
  });
});
