// Media Lab 템플릿 통합 B 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc): 지운 템플릿(Detail Shorts · Gallery Walk)으로 저장한 옛 프로젝트가
// 장면 · 글자 · 고른 칸 그대로 모델 투어로 열리고(안내는 옛 이름으로 한 번), 저장하면 열이 hero_reveal로 옮겨 가고, 내보내기도 같은 스냅샷으로.
// 새 모델 투어는 모델 패키지에서 클로즈업을 고르고, Tour 묶음의 편집(배치 · 클로즈업 수 · 고르기)이 저장 · 다시 열기를 지난다. 남의 것은 not_found
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModelFacts, ModelInfo, OpResult, ProjectSnapshot } from '../src/lib/media-scene';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const must = (r: OpResult) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };

/** 작은 탐사차 패키지 (media-director.int와 같은 모양): 몸통 · 안테나 · 앞바퀴 · 손잡이 서브모델, 단계 1~4 */
function rover() {
  const instances: { id: string; part: number; color: number; transform: number[]; step: number; submodel: number }[] = [];
  const vis: Record<string, number> = {};
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number], v: number) => {
    for (let i = 0; i < n; i++) { const id = String(instances.length); instances.push({ id, part: 0, color, step, submodel: sub, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...p(i), 1] }); vis[id] = v; }
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20], 0.5);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0], 0.95);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3], 0.85);
  add(4, 4, 71, 4, (i) => [90, 70, -55 + i * 3], 0.8);
  const bounds = { min: [-100, 0, -60], max: [100, 180, 70] };
  return {
    bounds, instances, vis,
    parts: { colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }],
      instances, parts: [{ designation: '3001', name: 'Brick 2 x 4', category: 'Brick' }], steps: [1, 2, 3, 4].map((n) => ({ id: n, index: n })),
      submodels: [{ id: 0, name: 'Rover.ldr' }, { id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 4, name: 'Rover - handle' }] },
    analysis: { center_of_mass: [0, 60, 0], estimate: true, weight_g: 50, visibility: { directions: 64, instances: vis, method: 'rays-v1', ray_spacing_mm: 1.6 } },
  };
}

describe.skipIf(!url)('media lab template merge B: Model Tour', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let scene: typeof import('../src/lib/media-scene'); let tour: typeof import('../src/lib/media-scene/tour');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const pkg = rover();
  let model: ModelInfo; let facts: ModelFacts;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 47) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}`, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const create = async (template: string, title: string) =>
    (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title, template }], who.a)) as { id: string };
  const titles = (s: ProjectSnapshot) => s.tracks.filter((x) => x.type === 'text').flatMap((x) => x.clips).filter((c) => c.text?.binding === 'title').length;

  /** 옛 클라이언트가 지운 템플릿으로 저장해 둔 프로젝트: 그때의 레시피로 만든 스냅샷 + 열(밑줄형) */
  const oldProject = async (slug: 'detail-shorts' | 'gallery-walk', title: string) => {
    const { id } = await create('hero_reveal', title);
    const fresh = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    const m = fresh.assets.find((a) => a.kind === 'model')!.id;
    const old = scene.buildProjectFromTemplate(slug, { aspect: '9:16', durationS: 20, hasModel: true, modelAssetId: m, title: fresh.work.title, creator: fresh.work.creator, partCount: fresh.work.partCount, model }).snapshot;
    await db.update(t.mediaProjects).set({ snapshot: old as never, template: slug.replace(/-/g, '_'), revision: 5 }).where(o.eq(t.mediaProjects.id, id));
    return { id, old };
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1'; process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-tour2-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); scene = await import('../src/lib/media-scene'); tour = await import('../src/lib/media-scene/tour');
    model = scene.modelInfoOf(pkg.bounds as never, pkg.instances, { colors: pkg.parts.colors, parts: pkg.parts.parts, submodels: pkg.parts.submodels, visibility: pkg.vis });
    facts = scene.modelFacts(model, { partCount: pkg.instances.length })!;
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `tour2-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Tour ${name}`, handle: `tour2_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Tour rover ${stamp}`, slug: `tour-rover-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const key = `packages/${p!.id}/1`;
    const dir = storage.storagePath(key); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'parts.json'), JSON.stringify(pkg.parts));
    writeFileSync(join(dir, 'analysis.json'), JSON.stringify(pkg.analysis));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ model: { bounds: pkg.bounds } }));
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: key, partCount: pkg.instances.length, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  it('old Detail Shorts and Gallery Walk projects open as saved, under Model Tour, with the note once (old name)', async () => {
    for (const [slug, name] of [['detail-shorts', 'Detail Shorts'], ['gallery-walk', 'Gallery Walk']] as const) {
      await db.update(t.users).set({ dismissedHints: [] }).where(o.eq(t.users.id, who.a.id));
      const { id, old } = await oldProject(slug, `Old ${slug}`);
      const ed = (await load('studio-media-project-edit', id, who.a)).data;
      const s = ed.snapshot as ProjectSnapshot;
      expect(s.scenes).toEqual(old.scenes); // 장면 그대로 (데이터 손실 없음)
      expect(s.direction).toEqual(old.direction); // 계획 · 고른 칸 그대로
      expect(s.templateSlug).toBe(slug);
      expect(scene.findTemplate(s.templateSlug!)?.name).toBe('Model Tour');
      expect(ed.project.template).toBe(slug.replace(/-/g, '_'));
      expect(ed.moved).toEqual({ from: name, to: 'Model Tour', removed: false });
      // Tour 묶음이 그때의 모양을 읽는다
      expect(tour.tourState(s, facts)).toMatchObject(slug === 'detail-shorts' ? { closeFirst: true, layout: 'compact' } : { closeFirst: false, layout: 'walk' });
      expect((await load('studio-media-project-edit', id, who.b)).notFound).toBe(true);
      expect(await rpc('settings', 'dismissHint', ['media_template_moved'], who.a)).toEqual({ ok: true });
      expect((await load('studio-media-project-edit', id, who.a)).data.moved).toBeNull();
    }
  });

  it('saving moves the column to hero_reveal; a Tour edit rebuilds as Model Tour without a second title; the export path reads the saved snapshot', async () => {
    const { id, old } = await oldProject('detail-shorts', 'Old shorts save');
    const ed = (await load('studio-media-project-edit', id, who.a)).data;
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, ed.snapshot, ed.revision], who.a)).toEqual({ ok: true, revision: 6 });
    expect((await row(id)).template).toBe('hero_reveal');
    const e = (await load('studio-media-project-export', id, who.a, { kind: 'image', frame: '30' })).data;
    expect(e.snapshot.scenes).toEqual(old.scenes);
    const job = await rpc('media-export', 'startExport', [{ mediaProjectId: id, kind: 'image', format: 'png', aspect: '9:16', quality: '1080p', fps: 30 }], who.a);
    expect(job).toMatchObject({ jobId: expect.any(String) });
    // Tour 묶음: 영웅 컷부터 (Start with a close-up 끔) → 모델 투어로 다시 만든다 — 제목은 하나
    const next = must(tour.setCloseFirst(ed.snapshot, false, facts, { model, hasBuildSteps: true }));
    expect(next.templateSlug).toBe('hero-reveal');
    expect(titles(next)).toBe(1 + 1); // 실루엣 컷 + 엔딩
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, next, 6], who.a)).toEqual({ ok: true, revision: 7 });
    const back = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(back.scenes).toEqual(next.scenes);
    expect(tour.tourState(back, facts).closeFirst).toBe(false);
  });

  it('a new Model Tour picks close-ups from the package; layout, count and picks round-trip through save and load; others get not_found', async () => {
    const { id } = await create('hero_reveal', 'Fresh tour');
    const s = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    const st = tour.tourState(s, facts);
    expect([st.layout, st.layoutSet, st.closeUps, st.isAuto]).toEqual(['compact', false, 2, true]);
    let x = must(tour.setTourLayout(s, 'walk', facts, { model, hasBuildSteps: true }));
    x = must(tour.setCloseUps(x, 3, facts, { model, hasBuildSteps: true }));
    // 탐사차의 후보는 셋 (몸통은 모델의 40%가 넘어 빠진다) — 셋째 칸에 첫 칸의 것을 고르면 두 칸이 맞바꾼다
    const [first, , third] = tour.tourState(x, facts).slots;
    const other = { key: scene.groupKey(first!.chosen.targetIds), targetIds: first!.chosen.targetIds };
    x = must(tour.pickCloseUp(x, third!.spot, other.key, facts));
    expect(scene.validateSnapshot(x).ok).toBe(true);
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, x, 1], who.a)).toEqual({ ok: true, revision: 2 });
    const back = (await load('studio-media-project-edit', id, who.a)).data.snapshot as ProjectSnapshot;
    expect(back.direction).toEqual(x.direction);
    expect(back.direction!.tourLayout).toBe('walk');
    const bt = tour.tourState(back, facts);
    expect([bt.layout, bt.layoutSet, bt.closeUps, bt.setByYou]).toEqual(['walk', true, 3, 2]);
    expect(back.scenes.find((y) => y.id === third!.sceneId)!.cameraTrack.options.focus!.targetIds).toEqual(other.targetIds);
    // 잘못된 배치 값은 받지 않는다
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, { ...x, direction: { ...x.direction!, tourLayout: 'spiral' } }, 2], who.a)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, x, 2], who.b)).toMatchObject({ ok: false, code: 'not_found' });
  });
});
