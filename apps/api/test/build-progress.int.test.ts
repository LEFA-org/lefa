// 조립 (10-02 ~ 10-05) 통합 테스트 (lefa_test DB, 웹 경로): 단계 부품 목록이 모델의 단계 데이터와 같다 ·
// 진행은 사람 × 버전마다 따로 저장되고 이어 열린다 · 이 기기의 진행은 계정에 있는 것을 덮지 않는다 · 단계 이미지는 만든 사람만 붙이고 공개된 버전에서만 보인다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe.skipIf(!url)('build: step parts, progress per revision, step images', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let project: typeof import('../src/lib/queries/project'); let access: typeof import('../src/lib/media-access'); let storage = '';
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers: h });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const person = async (name: string): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `build-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Build ${name}`, handle: `build-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };

  // 단계 1 · 2 · 5 (번호가 비어 있다). 색: 4 빨강 · 1 파랑 · 99는 색 목록에 없다. 부품 3001 · 3023
  const FIXTURE = {
    colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }, { code: 1, name: 'Blue', rgb: '#0055bf' }, { code: 47, name: 'Trans-Clear', rgb: '#fcfcfc', alpha: 0.5 }],
    parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3023', name: 'Plate 1 x 2' }],
    instances: [
      { id: '10', part: 0, color: 4, step: 1 }, { id: '11', part: 0, color: 4, step: 1 }, { id: '12', part: 0, color: 1, step: 1 },
      { id: '20', part: 1, color: 4, step: 2 }, { id: '21', part: 1, color: 47, step: 2 }, { id: '22', part: 1, color: 47, step: 2 },
      { id: '50', part: 1, color: 99, step: 5 }, { id: '51', part: 0, color: 4, step: 5 },
    ].map((i) => ({ ...i, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] })),
  };
  const who: Record<'owner' | 'fan' | 'other', Who> = {} as never;
  let proj = ''; let v1 = ''; let v2 = ''; let flat = ''; let draft = '';
  const revision = async (projectId: string, number: number, parts: unknown, published = true) => {
    const key = `packages/build-${stamp}-${projectId.slice(0, 8)}-${number}`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(parts));
    const [r] = await db.insert(t.revisions).values({ projectId, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.ldr', status: 'ready', packageKey: key, partCount: 8,
      capabilities: { view3d: true, partSelection: true, poses: false, steps: true }, publishedAt: published ? new Date() : null }).returning();
    return r!.id;
  };
  const makeProject = async (title: string, status: 'published' | 'draft') => {
    const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title, slug: `${title}-${stamp}`.toLowerCase().replace(/\W+/g, '-'), kind: 'buildable', status, publishedAt: status === 'published' ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }).returning();
    return p!.id;
  };
  const progress = async (user: string, rev: string) => (await db.select().from(t.buildProgress).where(o.and(o.eq(t.buildProgress.userId, user), o.eq(t.buildProgress.revisionId, rev))))[0];

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-build-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    project = await import('../src/lib/queries/project'); access = await import('../src/lib/media-access');
    for (const name of ['owner', 'fan', 'other'] as const) who[name] = await person(name);
    proj = await makeProject('Build Along', 'published');
    v1 = await revision(proj, 1, FIXTURE); v2 = await revision(proj, 2, FIXTURE);
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, proj));
    flat = await revision(await makeProject('Flat', 'published'), 1, { ...FIXTURE, instances: FIXTURE.instances.map(({ step: _s, ...i }) => i) });
    const d = await makeProject('Hidden Draft', 'draft'); draft = await revision(d, 1, FIXTURE, false);
    await db.update(t.projects).set({ currentRevisionId: draft }).where(o.eq(t.projects.id, d));
  });

  it('the "In this step" list is the model’s step data: parts, colours and quantities, with running totals', async () => {
    const b = await project.bom(v2);
    expect(b!.steps.map((s) => s.index)).toEqual([1, 2, 5]);
    const view = (i: number) => b!.steps[i]!.added.map((a) => [a.designation, a.color, a.colorCode, a.rgb, a.count, a.alpha, a.ids]);
    expect(view(0)).toEqual([['3001', 'Red', 4, '#c91a09', 2, null, ['10', '11']], ['3001', 'Blue', 1, '#0055bf', 1, null, ['12']]]);
    expect(view(1)).toEqual([['3023', 'Trans-Clear', 47, '#fcfcfc', 2, 0.5, ['21', '22']], ['3023', 'Red', 4, '#c91a09', 1, null, ['20']]]);
    // 색 목록에 없는 색은 코드로 (빈 이름이 아니다), 모양 이름은 그대로
    expect(view(2)).toEqual([['3001', 'Red', 4, '#c91a09', 1, null, ['51']], ['3023', 'Colour 99', 99, '#888888', 1, null, ['50']]]);
    expect(b!.steps.map((s) => s.total)).toEqual([3, 6, 8]);
    // 단계 목록의 합은 부품 목록의 합과 같고, 모든 인스턴스는 한 단계에만 있다
    expect(b!.steps.at(-1)!.total).toBe(b!.total);
    const ids = b!.steps.flatMap((s) => s.added.flatMap((a) => a.ids)); expect(new Set(ids).size).toBe(ids.length);
    // 단계가 없는 모델은 단계 목록이 비어 있다
    expect((await project.bom(flat))!.steps).toEqual([]);
  });

  it('progress is saved per person and per revision, restored on another session, and never applies to another version', async () => {
    const { owner, fan, other } = who;
    // 로그인하지 않으면 저장하지 않는다
    expect((await rpc('build', 'saveBuildProgress', [v1, 2], null)).data.error).toMatch(/Sign in/);
    expect((await rpc('build', 'saveBuildProgress', [v1, 2], fan)).data).toMatchObject({ ok: true, step: 2, total: 3 });
    // 범위를 벗어나면 가까운 단계로
    expect((await rpc('build', 'saveBuildProgress', [v1, 99], fan)).data.step).toBe(3);
    expect((await rpc('build', 'saveBuildProgress', [v1, -4], fan)).data.step).toBe(1);
    expect((await rpc('build', 'saveBuildProgress', [v1, 3], fan)).data.step).toBe(3);
    // 단계가 없는 버전 · 볼 수 없는 버전(공개된 적 없음)은 거절
    expect((await rpc('build', 'saveBuildProgress', [flat, 1], fan)).data.error).toMatch(/no build steps/);
    expect((await rpc('build', 'saveBuildProgress', [draft, 1], fan)).data.error).toMatch(/no build steps/);
    expect((await rpc('build', 'saveBuildProgress', ['not-an-id', 1], fan)).data.error).toMatch(/no build steps/);
    expect(await progress(fan.id, draft)).toBeUndefined();
    // 다른 사람의 진행과 섞이지 않는다
    expect(await progress(other.id, v1)).toBeUndefined();
    await rpc('build', 'saveBuildProgress', [v1, 2], other);
    expect((await progress(fan.id, v1))!.step).toBe(3); expect((await progress(other.id, v1))!.step).toBe(2);

    // 다른 기기(새 세션)에서: 단계 없이 열면 저장한 단계로 보낸다 — 이 버전(?v=1)의 것으로
    const fan2 = { id: fan.id, cookie: (await (async () => { const c = randomBytes(24).toString('base64url'); await db.insert(t.sessions).values({ id: createHash('sha256').update(c).digest('hex'), userId: fan.id, expiresAt: new Date(Date.now() + 3600_000) }); return c; })()) };
    const open = (v: string | null, as: Who | null, step?: string) => load('project', `/projects/${proj}`, { id: proj }, as, { tab: 'instructions', ...(v ? { v } : {}), ...(step ? { step } : {}) });
    expect((await open('1', fan2)).redirect).toBe(`/projects/${proj}?tab=instructions&v=1&step=3`);
    // 단계를 정하면 그대로 (링크로 들어왔다고 이어 하던 자리를 덮지 않는다)
    const r = await open('1', fan2, '2'); expect(r.data.step).toBe(2); expect((await progress(fan.id, v1))!.step).toBe(3);
    expect(r.data.build.progress.map((x: { number: number; step: number }) => [x.number, x.step])).toEqual([[1, 3]]);

    // v2(현재 버전): v1의 진행은 이어 쓰지 않는다 — 곧장 단계로 보내지 않고, 다른 버전의 진행으로 알려 준다
    const cur = await open(null, fan2);
    expect(cur.redirect).toBeUndefined();
    expect(cur.data.step).toBe(1);
    expect(cur.data.sel.id).toBe(v2);
    expect(cur.data.build.progress).toEqual([expect.objectContaining({ revisionId: v1, number: 1, isCurrent: false, step: 3, total: 3 })]);
    // v2에 저장하면 v2만 바뀐다
    await rpc('build', 'saveBuildProgress', [v2, 2], fan2);
    expect((await progress(fan.id, v2))!.step).toBe(2); expect((await progress(fan.id, v1))!.step).toBe(3);
    expect((await open(null, fan2)).redirect).toBe(`/projects/${proj}?tab=instructions&step=2`);
    // 로그인하지 않은 사람 · 진행 없는 사람은 그대로 1단계
    expect((await open(null, null)).data.step).toBe(1);
    expect((await open(null, owner)).redirect).toBeUndefined();

    // 조립 모드가 읽는 것: 저장한 단계에서 이어서 · ?step= 이 먼저 · 범위 밖은 끝 단계 · 단계 없는 프로젝트는 Instructions로
    const build = (v: string, as: Who | null, step?: string) => load('project-build', `/projects/${proj}/build`, { id: proj }, as, { v, ...(step ? { step } : {}) });
    expect((await build('1', fan2)).data).toMatchObject({ step: 3, saved: 3, sel: { id: v1, number: 1 } });
    expect((await build('2', fan2)).data).toMatchObject({ step: 2, saved: 2 });
    expect((await build('2', fan2, '1')).data.step).toBe(1);
    expect((await build('2', fan2, '40')).data.step).toBe(3);
    expect((await build('2', null)).data).toMatchObject({ step: 1, saved: null, viewerId: null });
    expect((await build('2', null)).data.steps.map((s: { index: number }) => s.index)).toEqual([1, 2, 5]);
    const flatProject = (await db.select().from(t.revisions).where(o.eq(t.revisions.id, flat)))[0]!.projectId;
    await db.update(t.projects).set({ currentRevisionId: flat }).where(o.eq(t.projects.id, flatProject));
    expect((await load('project-build', `/projects/${flatProject}/build`, { id: flatProject }, fan, {})).redirect).toBe(`/projects/${flatProject}?tab=instructions`);
  });

  it('device progress is added to the account only where the account has none, and only for versions you can build', async () => {
    const { fan, other } = who;
    const fresh = await person('fresh');
    // 계정에 없는 버전은 옮기고, 있는 버전은 덮어쓰지 않는다 · 볼 수 없는 버전 · 모르는 값은 건너뛴다
    await rpc('build', 'saveBuildProgress', [v2, 3], fresh);
    const r = await rpc('build', 'importBuildProgress', [[{ revisionId: v1, step: 2 }, { revisionId: v2, step: 1 }, { revisionId: draft, step: 1 }, { revisionId: 'nope', step: 1 }, { revisionId: flat, step: 1 }]], fresh);
    expect(r.data).toEqual({ ok: true, imported: 1 });
    expect((await progress(fresh.id, v1))!.step).toBe(2); expect((await progress(fresh.id, v2))!.step).toBe(3);
    expect((await rpc('build', 'importBuildProgress', [[{ revisionId: v1, step: 2 }]], null)).data.error).toMatch(/Sign in/);
    expect((await rpc('build', 'importBuildProgress', ['x'], fan)).data.error).toBeTruthy();
    void other;
  });

  it('only the creator attaches a picture to a step of their version; it shows on public versions and not on hidden ones', async () => {
    const { owner, fan } = who;
    const form = (name = 'step.png') => { const f = new FormData(); f.append('__2:image', new File([PNG], name, { type: 'image/png' })); f.set('__args', wire.encode([v2, 2, { __form: 2 }])); return f; };
    const post = (fn: string, body: BodyInit, as: Who) => Promise.resolve(web(`/api/rpc/build/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).then(async (res) => wire.decode<{ data?: any }>(await res.text())); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await post('setStepImage', form(), fan)).data.error).toMatch(/Version not found/);
    expect((await post('setStepImage', form(), owner)).data).toMatchObject({ ok: true });
    // 모델에 없는 단계는 거절 (단계 번호는 모델의 단계 — 1 · 2 · 5)
    const wrong = new FormData(); wrong.append('__2:image', new File([PNG], 'x.png', { type: 'image/png' })); wrong.set('__args', wire.encode([v2, 3, { __form: 2 }]));
    expect((await post('setStepImage', wrong, owner)).data.error).toMatch(/no such step/);
    const text = new FormData(); text.append('__2:image', new File(['not an image'], 'x.png', { type: 'image/png' })); text.set('__args', wire.encode([v2, 5, { __form: 2 }]));
    expect((await post('setStepImage', text, owner)).data.error).toBeTruthy();

    // 목록: 위치(?step=)와 모델 단계 번호가 함께
    const list = (await rpc('build', 'stepImageList', [v2], owner)).data;
    expect(list.steps.map((s: { index: number; position: number; parts: number; url: string | null }) => [s.index, s.position, s.parts, !!s.url])).toEqual([[1, 1, 3, false], [2, 2, 3, true], [5, 3, 2, false]]);
    expect((await rpc('build', 'stepImageList', [v2], fan)).data.error).toMatch(/not found/);
    // 보는 사람의 Instructions · 조립 모드: 이미지는 붙인 단계만 (그 밖에는 3D 단계가 그대로)
    const seen = (await load('project', `/projects/${proj}`, { id: proj }, fan, { tab: 'instructions', step: '1' })).data.build.images;
    expect(Object.keys(seen)).toEqual(['2']);
    expect((await load('project-build', `/projects/${proj}/build`, { id: proj }, null, { v: '2' })).data.images).toEqual(seen);
    expect((await load('project-build', `/projects/${proj}/build`, { id: proj }, null, { v: '1' })).data.images).toEqual({}); // v1에는 붙이지 않았다
    // 파일은 공개된 버전이면 누구나, 아니면 올린 사람만
    const key = String(seen[2]).replace(/^.*\/files\//, '');
    expect(await access.mediaAccess(null, key)).toBe('public');
    expect(await access.mediaAccess(fan.id, key)).toBe('public');
    await db.update(t.revisions).set({ publishedAt: null }).where(o.eq(t.revisions.id, v2));
    expect(await access.mediaAccess(fan.id, key)).toBeNull();
    expect(await access.mediaAccess(owner.id, key)).toBe('private');
    await db.update(t.revisions).set({ publishedAt: new Date() }).where(o.eq(t.revisions.id, v2));
    // 지우면 3D로 돌아간다
    expect((await rpc('build', 'removeStepImage', [v2, 2], fan)).data.error).toMatch(/not found/);
    expect((await rpc('build', 'removeStepImage', [v2, 2], owner)).data.ok).toBe(true);
    expect((await load('project', `/projects/${proj}`, { id: proj }, fan, { tab: 'instructions', step: '1' })).data.build.images).toEqual({});
  });

  it('the Instructions tab, the overview entry and build mode appear only when the model has two or more steps; a direct address falls back to Overview', async () => {
    const one = await makeProject('One Step', 'published');
    const oneRev = await revision(one, 1, { ...FIXTURE, instances: FIXTURE.instances.map((i) => ({ ...i, step: 1 })) });
    await db.update(t.projects).set({ currentRevisionId: oneRev }).where(o.eq(t.projects.id, one));
    const page = async (id: string, q: Record<string, string> = {}) => (await load('project', `/projects/${id}`, { id }, null, q)).data;
    const names = (d: { tabs: string[][] }) => d.tabs.map((x) => x[0]);
    // 단계 1개: 탭 없음 · "N steps" 요약 없음 · 직접 주소는 오류 없이 개요로 · 조립 모드는 돌려보낸다
    const single = await page(one, { tab: 'instructions' });
    expect(names(single)).not.toContain('instructions');
    expect(single.specs.steps).toBeNull();
    expect(single.tab).toBe('overview');
    expect((await load('project-build', `/projects/${one}/build`, { id: one }, null, {})).redirect).toBe(`/projects/${one}?tab=instructions`);
    // 단계 3개(1 · 2 · 5): 탭 있음
    const many = await page(proj, { tab: 'instructions' });
    expect(names(many)).toContain('instructions');
    expect(many.specs.steps).toBe(3);
    expect(many.tab).toBe('instructions');
  });

  it('the parts-tab Build Ready summary and the post page work card count steps only from two up', async () => {
    const one = await makeProject('One Step Ready', 'published');
    const oneRev = await revision(one, 1, { ...FIXTURE, instances: FIXTURE.instances.map((i) => ({ ...i, step: 1 })) });
    await db.update(t.projects).set({ currentRevisionId: oneRev }).where(o.eq(t.projects.id, one));
    const [onePost] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: 'one step', visibility: 'public', projectId: one, revisionId: oneRev }).returning();
    const [manyPost] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: 'three steps', visibility: 'public', projectId: proj, revisionId: v2 }).returning();
    const ready = async (id: string) => (await load('project', `/projects/${id}`, { id }, who.fan, { tab: 'parts' })).data.partsTab.ready.instructions.steps;
    expect(await ready(one)).toBe(0);
    expect(await ready(proj)).toBe(3);
    expect((await load('post', `/posts/${onePost!.id}`, { id: onePost!.id }, null)).data.steps).toBe(0);
    expect((await load('post', `/posts/${manyPost!.id}`, { id: manyPost!.id }, null)).data.steps).toBeGreaterThanOrEqual(2); // 이 모델의 단계 번호는 1 · 2 · 5 (post 쪽은 마지막 번호를 센다)
  });

  it('a person’s progress goes with their account', async () => {
    const gone = await person('gone');
    await rpc('build', 'saveBuildProgress', [v2, 2], gone);
    await db.delete(t.users).where(o.eq(t.users.id, gone.id));
    expect(await progress(gone.id, v2)).toBeUndefined();
  });
});
