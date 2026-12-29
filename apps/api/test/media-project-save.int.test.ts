// Media Lab v2 편집기 저장 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-project-save · /api/load/studio-media-project-edit):
// 처음 열면 템플릿으로 만든 스냅샷(저장 전) · 저장하면 revision + 1 · 같은 revision으로 두 번 저장하면 충돌(지금 것을 돌려준다, 덮어쓰지 않음) ·
// 규칙에 어긋난 스냅샷 · 남의 파일 id는 invalid · 남의 프로젝트는 not_found(로더 404) · 이름 바꾸기와 revision을 같이 쓴다 · 복제가 스냅샷을 새 파일 id로 옮긴다 ·
// "Keep mine as a copy" · 플래그가 꺼지면 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addScene, mergeConflict, needsReapplyAfterConversion, presetRetouch, setRetouchAmount, setRetouchPreset, setSceneDuration, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { withWorkLink } from '../src/lib/media-scene/ending';
import { initialSnapshot, sceneTemplateSlug } from '../src/lib/media-project-save';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe('initial snapshot (pure)', () => {
  const project = (o: Partial<Parameters<typeof initialSnapshot>[0]['project']> = {}) => ({
    aspect: '9:16' as const, durationS: 20, template: 'cinematic_reveal', title: 'Reel',
    model: { revisionId: 'r', version: 1, title: 'Elephant', state: 'ready' as const, pct: null, parts: 61, unmatched: null, steps: false, failure: null, sample: false, credit: null, uploaded: false, stage: null, since: null, fileName: null, failureStep: null },
    assets: [], ...o,
  });
  it('maps the stored slug to the scene template and builds a valid project', () => {
    // 지운 템플릿(템플릿 통합 A · Cinematic Assembly · 설명서 홍보 둘)은 옮겨 간 쇼케이스로 열린다 — 빈 프로젝트가 되지 않는다 (저장된 장면은 그대로)
    expect(sceneTemplateSlug('cinematic_assembly')).toBe('cinematic-reveal');
    expect(sceneTemplateSlug('instructions_promo_light')).toBe('cinematic-reveal');
    expect(sceneTemplateSlug('instructions_promo')).toBe('cinematic-reveal');
    expect(sceneTemplateSlug('satisfying_build')).toBe('cinematic-reveal');
    expect(sceneTemplateSlug('technical_showcase_light')).toBe('cinematic-reveal');
    for (const odd of ['constructor', '__proto__', 'cinematic_reveal_v1']) expect(sceneTemplateSlug(odd)).toBeNull();
    expect(sceneTemplateSlug('blank')).toBeNull();
    const s = initialSnapshot({ project: project(), modelAssetId: '00000000-0000-4000-8000-000000000001', creator: 'Mira' });
    expect(validateSnapshot(s).ok).toBe(true);
    expect(s.templateSlug).toBe('cinematic-reveal');
    // 단계 없는 모델: 조립 장면 대신 외관 몽타주 (영상 연출 3.5 · 템플릿 통합 S2 — "Build the model first"는 단계가 있을 때만 기본 켬. 10초를 4초 이하 세 컷으로)
    expect(s.scenes.map((x) => x.name)).toEqual(['Opening', 'Exterior', 'Exterior', 'Exterior', 'Reveal']);
    expect(s.work).toMatchObject({ title: 'Elephant', creator: 'Mira', partCount: 61 });
    expect(s.durationFrames).toBe(20 * s.fps);
  });
  it('blank or photo-only projects still get one valid scene', () => {
    const blank = initialSnapshot({ project: project({ template: 'blank', durationS: 10 }), modelAssetId: '00000000-0000-4000-8000-000000000001', creator: null });
    expect(validateSnapshot(blank).ok).toBe(true);
    expect(blank.scenes).toHaveLength(1); expect(blank.scenes[0]).toMatchObject({ kind: 'model', assetRefs: ['00000000-0000-4000-8000-000000000001'] });
    const photo = { id: '00000000-0000-4000-8000-000000000002', kind: 'image' as const, name: '', bytes: 1, status: 'ready' as const, url: null, durationS: null, error: null, fromWork: false };
    const photos = initialSnapshot({ project: project({ template: 'blank', model: null, assets: [photo] }), modelAssetId: null, creator: null });
    expect(validateSnapshot(photos).ok).toBe(true);
    expect(photos.scenes[0]).toMatchObject({ kind: 'media', assetRefs: [photo.id] });
    // 60 s 한도보다 긴 프로젝트도 한도 안에서 시작한다
    expect(validateSnapshot(initialSnapshot({ project: project({ durationS: 300 }), modelAssetId: null, creator: null })).ok).toBe(true);
  });
  it('a template built while the model still converts keeps its 3D scenes (they show the model once it is ready); a failed model falls back to photos', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const photo = { id: '00000000-0000-4000-8000-000000000002', kind: 'image' as const, name: '', bytes: 1, status: 'ready' as const, url: null, durationS: null, error: null, fromWork: false };
    const converting = { revisionId: 'r', version: 1, title: 'Elephant', state: 'converting' as const, pct: 40, parts: null, unmatched: null, steps: null, failure: null, sample: false, credit: null, uploaded: false, stage: null, since: null, fileName: null, failureStep: null };
    for (const template of ['cinematic_reveal', 'hero_reveal', 'technical_showcase_light']) {
      const s = initialSnapshot({ project: project({ template, model: converting, assets: [photo] }), modelAssetId: id, creator: null });
      expect(validateSnapshot(s).ok, template).toBe(true);
      expect(s.assets.find((a) => a.id === id)?.kind, template).toBe('model');
      expect(s.scenes.filter((x) => x.kind === 'model').every((x) => x.assetRefs[0] === id), template).toBe(true);
      expect(s.scenes.some((x) => x.kind === 'model'), template).toBe(true);
    }
    const failed = initialSnapshot({ project: project({ model: { ...converting, state: 'failed' as const }, assets: [photo] }), modelAssetId: id, creator: null });
    expect(failed.scenes.every((x) => x.kind === 'media' && x.assetRefs[0] === photo.id)).toBe(true);
  });
  it('a template built while converting is marked so the editor can offer to apply it again, and uses the steps counted at upload (editor D5)', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const converting = { revisionId: 'r', version: 1, title: 'Elephant', state: 'converting' as const, pct: 40, parts: null, unmatched: null, steps: null, failure: null, sample: false, credit: null, uploaded: false, stage: null, since: null, fileName: null, failureStep: null };
    const s = initialSnapshot({ project: project({ model: converting }), modelAssetId: id, creator: null });
    expect(s.direction?.builtWhileConverting).toBe(true);
    expect(validateSnapshot(s).ok).toBe(true);
    expect(needsReapplyAfterConversion(s, 'converting')).toBe(false);
    expect(needsReapplyAfterConversion(s, 'ready')).toBe(true);
    // 단계는 아직 모른다 → 외관 몽타주 (진행률 글자 없음). 올릴 때 센 단계가 있으면 처음부터 실제 단계로 조립한다
    expect(s.scenes.map((x) => x.name)).toEqual(['Opening', 'Exterior', 'Exterior', 'Exterior', 'Reveal']);
    expect(s.tracks.some((t) => t.clips.some((c) => c.text?.binding === 'build-progress'))).toBe(false);
    const early = initialSnapshot({ project: project({ model: { ...converting, stepsEarly: true } }), modelAssetId: id, creator: null });
    expect(early.scenes.map((x) => x.name)).toEqual(['Opening', 'Build', 'Reveal']);
    expect(early.scenes[1]!.animationTracks[0]!.order).toBe('build-step');
    expect(early.tracks.some((t) => t.clips.some((c) => c.text?.binding === 'build-progress'))).toBe(true);
    // 준비된 모델 · 빈 프로젝트는 표시하지 않는다
    expect(initialSnapshot({ project: project(), modelAssetId: id, creator: null }).direction?.builtWhileConverting).toBeUndefined();
    expect(initialSnapshot({ project: project({ template: 'blank', model: converting }), modelAssetId: id, creator: null }).direction).toBeUndefined();
  });
});

describe.skipIf(!url)('media lab v2 editor save', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/studio-media-project-edit?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/edit` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const save = (id: string, s: unknown, base: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, base], as);
  // 저장 · 복원 · 한도를 보는 파일이라 템플릿을 Cinematic Showcase로 고정한다
  const create = async (as: Who, template = 'cinematic_reveal') => (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: 'Reel', template }], as)).data as { id: string };
  const row = async (id: string) => (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id)))[0]!;
  const ok = <T>(r: { ok: true; snapshot: T } | { ok: false }) => { if (!r.ok) throw new Error('op failed'); return r.snapshot; };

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
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `MPS ${stamp}`, slug: `mps-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${p!.id}/1`, partCount: 42, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  describe('flag on', () => {
    beforeAll(() => { process.env.MEDIA_LAB_V2 = '1'; });

    it('credits the owner of the linked work (a sample work, not the person using it)', async () => {
      const { id } = await create(who.a); // a owns the work; hand the project to b, who is only using the work (like a sample)
      await db.update(t.mediaProjects).set({ ownerId: who.b.id }).where(o.eq(t.mediaProjects.id, id));
      const first = await load(id, who.b);
      expect((first.data.snapshot as ProjectSnapshot).work).toMatchObject({ creator: 'MPS a' }); // b is the viewer, a owns the work
    });

    it('opens with a template snapshot, saves with revision + 1, and loads what was saved', async () => {
      const { id } = await create(who.a);
      const first = await load(id, who.a);
      expect(first.data).toMatchObject({ revision: 1, stored: false, issues: [] });
      const snap = first.data.snapshot as ProjectSnapshot;
      expect(validateSnapshot(snap).ok).toBe(true);
      const model = snap.assets.find((a) => a.kind === 'model')!;
      const assetRow = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).find((a) => a.kind === 'model')!;
      expect(model.id).toBe(assetRow.id); // 자산 id = 프로젝트 파일 행 id
      expect(snap.work).toMatchObject({ creator: 'MPS a', partCount: 42 });

      const edited = ok(addScene(snap));
      const r = await save(id, edited, 1);
      expect(r.data).toEqual({ ok: true, revision: 2 });
      const back = await load(id, who.a);
      expect(back.data).toMatchObject({ revision: 2, stored: true });
      expect(back.data.snapshot.scenes).toHaveLength(4);
      // 목록 카드가 같은 값을 보이게 길이 열도 맞춘다 (20 s + 3 s)
      expect((await row(id)).durationS).toBe(23);
    });

    it('a second save with the old revision is a conflict and returns the current one (nothing overwritten)', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const tabA = ok(addScene(snap));
      const tabB = ok(setSceneDuration(snap, snap.scenes[0]!.id, snap.scenes[0]!.durationFrames + 30));
      expect((await save(id, tabA, 1)).data).toEqual({ ok: true, revision: 2 });
      const c = (await save(id, tabB, 1)).data;
      expect(c).toMatchObject({ ok: false, code: 'conflict', current: { revision: 2 } });
      expect(c.current.snapshot.scenes).toHaveLength(4);
      expect((await row(id)).snapshot).toEqual(withWorkLink(tabA, null)); // 작품 페이지 주소는 저장하지 않는다 (불러올 때 넣는다)
      // 편집기의 판단: 내용이 다르면 충돌(최신 받기 / 복제로)
      expect(mergeConflict({ baseRevision: 1, snapshot: tabB, dirty: true }, c.current)).toMatchObject({ kind: 'conflict', choices: ['use-latest', 'save-as-copy'] });
    });

    it('autosave is rate-limited per person: past the limit it says rate_limited and keeps what was saved; the edit saves once it clears', async () => {
      const { LIMITS, resetLimits } = await import('../src/lib/limits');
      const [per, windowMs] = LIMITS.mediaSavesPerUser;
      // 편집기는 1.5 s, Quick Create는 0.8 s마다 — 쉬지 않아도 1분에 각각 40 · 75번이라 한도 안이다
      expect(per).toBeGreaterThanOrEqual(Math.ceil(60_000 / 800) + Math.ceil(60_000 / 1_500));
      expect(windowMs).toBe(60_000);
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      await resetLimits(`media-save:${who.a.id}`);
      await db.insert(t.rateHits).values(Array.from({ length: per }, () => ({ key: `media-save:${who.a.id}` })));
      expect((await save(id, ok(addScene(snap)), 1)).data).toEqual({ ok: false, code: 'rate_limited' });
      expect(await row(id)).toMatchObject({ revision: 1, snapshot: null });
      // 다른 사람은 따로 센다 (b에게는 a의 프로젝트가 없는 것과 같다 — 횟수가 아니라 not_found)
      expect((await save(id, ok(addScene(snap)), 1, who.b)).data).toEqual({ ok: false, code: 'not_found' });
      await resetLimits(`media-save:${who.a.id}`);
      expect((await save(id, ok(addScene(snap)), 1)).data).toEqual({ ok: true, revision: 2 });
    });

    it('rename shares the revision: the editor then saves on the new revision without losing anything', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await rpc('media-projects', 'renameMediaProject', [id, 'New name', 1], who.a)).data).toEqual({ ok: true, revision: 2 });
      const c = (await save(id, ok(addScene(snap)), 1)).data;
      expect(c).toMatchObject({ code: 'conflict', current: { revision: 2 } });
      // 서버 쪽 장면은 그대로라 "최신 받기"가 아니라 내 편집을 새 revision에 다시 저장하면 된다
      expect(mergeConflict({ baseRevision: 1, snapshot: snap, dirty: false }, c.current)).toMatchObject({ kind: 'clean', action: 'take-remote' });
      expect((await save(id, ok(addScene(snap)), 2)).data).toEqual({ ok: true, revision: 3 });
      expect((await row(id)).title).toBe('New name');
    });

    it('refuses invalid snapshots and files from another project', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const tooShort = { ...snap, scenes: snap.scenes.map((s, i) => (i === 0 ? { ...s, durationFrames: 5 } : s)) };
      const r1 = (await save(id, tooShort, 1)).data;
      expect(r1).toMatchObject({ ok: false, code: 'invalid' });
      expect(r1.issues.map((i: { code: string }) => i.code)).toContain('scene-too-short');
      expect((await save(id, { nope: true }, 1)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await save(id, snap, 'x' as unknown as number)).data).toMatchObject({ ok: false, code: 'invalid' });
      // 다른 프로젝트의 파일 id로 바꿔 끼운 스냅샷
      const other = await create(who.a);
      const theirs = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, other.id)))[0]!;
      const mine = snap.assets.find((a) => a.kind === 'model')!.id;
      const swapped = JSON.parse(JSON.stringify(snap).replaceAll(mine, theirs.id));
      expect((await save(id, swapped, 1)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await row(id))).toMatchObject({ revision: 1, snapshot: null });
    });

    it('only the owner: someone else gets not_found and a 404 page', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot;
      expect((await load(id, who.b)).notFound).toBe(true);
      expect((await save(id, snap, 1, who.b)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await rpc('media-project-save', 'saveMediaProjectAsCopy', [id, snap], who.b)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await save('not-a-uuid', snap, 1)).data).toEqual({ ok: false, code: 'not_found' });
      expect((await row(id))).toMatchObject({ revision: 1, snapshot: null });
      // 로그인하지 않으면 로그인으로 (404가 아님)
      expect((await load(id, null)).notFound).toBeUndefined();
    });

    it('the size cap counts UTF-8 bytes and also holds for "keep mine as a copy"', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const big = { ...snap, work: { ...snap.work, title: '가'.repeat(400_000) } }; // 40만 자 = UTF-8 1.2 MB
      expect((await save(id, big, 1)).data).toMatchObject({ ok: false, code: 'invalid' });
      const projects = (await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id))).length;
      expect((await rpc('media-project-save', 'saveMediaProjectAsCopy', [id, big], who.a)).data).toEqual({ ok: false, code: 'invalid' });
      expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.ownerId, who.a.id))).toHaveLength(projects);
      expect((await row(id))).toMatchObject({ revision: 1, snapshot: null });
    });

    it('duplicate carries the snapshot over to the new file ids; "keep mine as a copy" saves my edits to a new project', async () => {
      const { id } = await create(who.a);
      const snap = ok(addScene((await load(id, who.a)).data.snapshot as ProjectSnapshot));
      expect((await save(id, snap, 1)).data).toMatchObject({ ok: true });
      const dup = (await rpc('media-projects', 'duplicateMediaProject', [id], who.a)).data;
      const copy = await load(dup.id, who.a);
      expect(copy.data).toMatchObject({ stored: true, revision: 1 });
      const copyModel = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, dup.id))).find((a) => a.kind === 'model')!;
      expect(copy.data.snapshot.assets.find((a: { kind: string }) => a.kind === 'model').id).toBe(copyModel.id);
      expect(copy.data.snapshot.scenes[0].assetRefs).toEqual([copyModel.id]);
      expect(validateSnapshot(copy.data.snapshot).ok).toBe(true);

      const mine = ok(addScene(snap));
      const kept = (await rpc('media-project-save', 'saveMediaProjectAsCopy', [id, mine], who.a)).data;
      expect(kept).toMatchObject({ ok: true });
      const k = await load(kept.id, who.a);
      expect(k.data.snapshot.scenes).toHaveLength(mine.scenes.length);
      expect((await row(id)).snapshot).toEqual(withWorkLink(snap, null)); // 원래 프로젝트는 그대로 (작품 페이지 주소는 저장하지 않는다)
    });

    it('remembers which editor opens the project without touching the revision; copies keep it', async () => {
      const { id } = await create(who.a);
      expect(await row(id)).toMatchObject({ mode: 'quick', revision: 1 }); // 템플릿으로 시작 → Quick
      const blank = (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'blank', aspect: '1:1', duration: 10, title: 'Blank' }], who.a)).data as { id: string };
      expect((await row(blank.id)).mode).toBe('advanced');
      const before = (await row(id)).updatedAt;
      expect((await rpc('media-projects', 'setMediaProjectMode', [id, 'advanced'], who.a)).data).toEqual({ ok: true });
      expect(await row(id)).toMatchObject({ mode: 'advanced', revision: 1, updatedAt: before });
      // 그 사이 열린 편집기의 저장은 충돌하지 않는다
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await save(id, ok(addScene(snap)), 1)).data).toEqual({ ok: true, revision: 2 });
      expect((await rpc('media-projects', 'setMediaProjectMode', [id, 'sideways'], who.a)).data).toMatchObject({ code: 'NOT_FOUND' });
      expect((await rpc('media-projects', 'setMediaProjectMode', [id, 'quick'], who.b)).data).toMatchObject({ code: 'NOT_FOUND' });
      expect((await row(id)).mode).toBe('advanced');
      const dup = (await rpc('media-projects', 'duplicateMediaProject', [id], who.a)).data;
      expect((await row(dup.id)).mode).toBe('advanced');
      // 개요 로더 · 목록 카드에도 실린다
      const card = (await load(id, who.a)).data.project;
      expect(card.mode).toBe('advanced');
    });

    it('a template switch in the snapshot moves the project’s template column (cards and overview follow)', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const switched = (await import('../src/lib/media-scene')).applyTemplate(snap, 'hero-reveal', 'keep-content').snapshot;
      expect((await save(id, { ...switched, aspect: '16:9' }, 1)).data).toEqual({ ok: true, revision: 2 });
      expect(await row(id)).toMatchObject({ template: 'hero_reveal', aspect: '16:9' });
      // 템플릿이 없는 스냅샷은 열을 그대로 둔다
      expect((await save(id, { ...switched, templateSlug: null }, 2)).data).toEqual({ ok: true, revision: 3 });
      expect((await row(id)).template).toBe('hero_reveal');
    });

    it('a new Cinematic Showcase (also from an old Satisfying Build row) reads the model: two or more sub-models build by sub-model from outside, one or none part by part from above', async () => {
      // 작품 버전 패키지(실제 seedOf → directorModelOf 경로가 읽는 parts.json · manifest.json): 4 × 4 브릭 두 층, subs = 부품마다의 서브모델
      const { put } = await import('../src/lib/storage');
      const [rev] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, workId));
      const pack = async (subs: (number | null)[]) => {
        const instances = subs.map((sub, i) => ({ id: String(i + 1), part: 0, color: 4, step: Math.floor(i / 8), submodel: sub,
          transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 4) * 16 - 24, Math.floor(i / 16) * 9.6, (Math.floor(i / 4) % 4) * 16 - 24, 1] }));
        const parts = { parts: [{ designation: '3001', name: 'Brick 2 x 4', category: 'Brick' }], colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }], instances,
          submodels: [{ id: 0, name: 'main.ldr' }, { id: 1, name: 'Left wing' }, { id: 2, name: 'Right wing' }] };
        await put(`${rev!.packageKey}/parts.json`, new TextEncoder().encode(JSON.stringify(parts)));
        await put(`${rev!.packageKey}/manifest.json`, new TextEncoder().encode(JSON.stringify({ model: { bounds: { min: [-32, 0, -32], max: [32, 28.8, 32] } } })));
      };
      const first = async (template: string) => {
        const { id } = await create(who.a);
        await db.update(t.mediaProjects).set({ template }).where(o.eq(t.mediaProjects.id, id));
        const s = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
        expect(s.templateSlug).toBe('cinematic-reveal'); // 옛 satisfying_build 열(저장된 장면 없음)도 쇼케이스로 만든다
        return s.scenes.flatMap((sc) => sc.animationTracks).find((a) => a.kind === 'assemble')!;
      };
      await pack(Array.from({ length: 32 }, (_, i) => (i % 4 < 2 ? 1 : 2)));
      for (const template of ['satisfying_build', 'cinematic_reveal']) expect(await first(template)).toMatchObject({ order: 'build-step', unit: 'submodel', direction: 'outward' });
      await pack(Array.from({ length: 32 }, () => 0));
      for (const template of ['satisfying_build', 'cinematic_reveal']) expect(await first(template)).toMatchObject({ unit: 'part', direction: 'above' });
      await pack(Array.from({ length: 32 }, () => null));
      expect(await first('satisfying_build')).toMatchObject({ unit: 'part', direction: 'above' });
      // 패키지를 읽지 못하면(파일 없음) 예전처럼
      await put(`${rev!.packageKey}/manifest.json`, new TextEncoder().encode('{}'));
      expect(await first('satisfying_build')).toMatchObject({ unit: 'part', direction: 'above' });
    });

    it('rename from the editor: flush, rename on the saved revision, then the next save goes on the new one (no conflict)', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const first = ok(addScene(snap));
      expect((await save(id, first, 1)).data).toEqual({ ok: true, revision: 2 }); // flush
      const r = (await rpc('media-projects', 'renameMediaProject', [id, 'Renamed in the editor', 2], who.a)).data;
      expect(r).toEqual({ ok: true, revision: 3 });
      expect((await save(id, ok(addScene(first)), r.revision)).data).toEqual({ ok: true, revision: 4 }); // rebase
      expect(await row(id)).toMatchObject({ title: 'Renamed in the editor', revision: 4 });
    });
  });

  describe('image project (kind image)', () => {
    beforeAll(() => { process.env.MEDIA_LAB_V2 = '1'; });
    // 영상으로 만든 프로젝트를 이미지로 바꿔서 쓴다 (사진 올리기는 media-projects.int가 본다)
    const imageProject = async () => {
      const { id } = await create(who.a);
      await db.update(t.mediaProjects).set({ kind: 'image', durationS: 3, template: 'blank', aspect: '4:5' }).where(o.eq(t.mediaProjects.id, id));
      return id;
    };
    it('opens as one still scene, and saving keeps the length at 3 s', async () => {
      const id = await imageProject();
      const first = await load(id, who.a);
      const snap = first.data.snapshot as ProjectSnapshot;
      expect(first.data.project.kind).toBe('image');
      expect(snap.scenes).toHaveLength(1);
      expect(snap.durationFrames).toBe(3 * snap.fps);
      expect(snap.tracks).toEqual([]);
      expect((await save(id, snap, 1)).data).toEqual({ ok: true, revision: 2 });
      expect(await row(id)).toMatchObject({ durationS: 3, kind: 'image', aspect: '4:5' });
    });
    it('refuses a second scene or a longer length, and the stored project stays as it was', async () => {
      const id = await imageProject();
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const two = await save(id, ok(addScene(snap)), 1);
      expect(two.data).toMatchObject({ ok: false, code: 'invalid' });
      const longer = await save(id, ok(setSceneDuration(snap, snap.scenes[0]!.id, snap.scenes[0]!.durationFrames + 30)), 1);
      expect(longer.data).toMatchObject({ ok: false, code: 'invalid' });
      expect(await row(id)).toMatchObject({ revision: 1, snapshot: null });
    });
    it('text saved without a start at frame 0 is stored covering the whole still', async () => {
      const id = await imageProject();
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const { setShown } = await import('../src/lib/media-quick');
      const withText = ok(setShown(snap, 'title', true));
      expect((await save(id, withText, 1)).data).toEqual({ ok: true, revision: 2 });
      const stored = (await row(id)).snapshot as ProjectSnapshot;
      const clip = stored.tracks.flatMap((x) => x.clips)[0]!;
      expect(clip).toMatchObject({ startFrame: 0, durationFrames: stored.durationFrames, fadeInFrames: 0 });
    });
    it('retouch: saves and reloads as is, out-of-range values are refused, a copy and the frozen export keep it', async () => {
      const id = await imageProject();
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      const warm = setRetouchAmount(setRetouchPreset(snap, 'warm'), 0.6);
      expect((await save(id, warm, 1)).data).toEqual({ ok: true, revision: 2 });
      expect(((await row(id)).snapshot as ProjectSnapshot).retouch).toEqual(warm.retouch);
      expect((await load(id, who.a)).data.snapshot.retouch).toEqual(warm.retouch);
      // 범위 밖 · 모르는 모양은 거절하고 저장된 것은 그대로
      const bad = await save(id, { ...warm, retouch: { ...warm.retouch, amount: 2 } }, 2);
      expect(bad.data).toMatchObject({ ok: false, code: 'invalid' });
      expect(await row(id)).toMatchObject({ revision: 2 });
      // 복제: 파일 id를 바꿔 끼워도 보정 값은 그대로
      const dup = (await rpc('media-projects', 'duplicateMediaProject', [id], who.a)).data;
      expect((await load(dup.id, who.a)).data.snapshot.retouch).toEqual(warm.retouch);
      // 내보내기에 얼린 스냅샷도 (검증을 거쳐도 값이 그대로)
      const { freezeSnapshot } = await import('../src/lib/media-export-jobs');
      const fz = freezeSnapshot((await load(id, who.a)).data.snapshot);
      expect(fz.ok && fz.snapshot.retouch).toEqual(warm.retouch);
      // Original = 필드를 지운다 (다시 불러와도 키가 없다)
      expect((await save(id, setRetouchPreset(warm, 'original'), 2)).data).toEqual({ ok: true, revision: 3 });
      expect('retouch' in ((await row(id)).snapshot as object)).toBe(false);
    });
    it('retouch is for images only: a video project drops the field on save, and a video without it is stored exactly as before', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await save(id, snap, 1)).data).toEqual({ ok: true, revision: 2 });
      const plain = (await row(id)).snapshot;
      expect('retouch' in (plain as object)).toBe(false);
      expect((await save(id, { ...snap, retouch: presetRetouch('mono')! }, 2)).data).toEqual({ ok: true, revision: 3 });
      expect('retouch' in ((await row(id)).snapshot as object)).toBe(false);
      expect((await row(id)).snapshot).toEqual(plain);
    });
    it('photo edits (crop · brightness): kept on a video project, out-of-range refused, a copy and the frozen export keep them, others get not_found', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await save(id, snap, 1)).data).toEqual({ ok: true, revision: 2 });
      const plain = (await row(id)).snapshot as object;
      expect('photoEdits' in plain).toBe(false);
      const key = snap.assets[0]?.id ?? '00000000-0000-4000-8000-000000000000';
      const photoEdits = { [key]: { crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.6 }, brightness: 0.2 } };
      expect((await save(id, { ...snap, photoEdits }, 2)).data).toEqual({ ok: true, revision: 3 });
      expect((await load(id, who.a)).data.snapshot.photoEdits).toEqual(photoEdits);
      expect((await save(id, { ...snap, photoEdits: { [key]: { brightness: 2 } } }, 3)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await save(id, { ...snap, photoEdits: { [key]: { crop: { x: 0.8, y: 0, w: 0.5, h: 1 } } } }, 3)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect((await save(id, snap, 3, who.b)).data).toMatchObject({ ok: false, code: 'not_found' });
      expect(await row(id)).toMatchObject({ revision: 3 });
      const dup = (await rpc('media-projects', 'duplicateMediaProject', [id], who.a)).data;
      expect(Object.values((await load(dup.id, who.a)).data.snapshot.photoEdits)).toEqual(Object.values(photoEdits));
      const { freezeSnapshot } = await import('../src/lib/media-export-jobs');
      const fz = freezeSnapshot((await load(id, who.a)).data.snapshot);
      expect(fz.ok && fz.snapshot.photoEdits).toEqual(photoEdits);
      // 전체 초기화 = 필드를 지운다
      expect((await save(id, snap, 3)).data).toEqual({ ok: true, revision: 4 });
      expect((await row(id)).snapshot).toEqual(plain);
    });
    it('post (S6): a video project saves and reloads the frame-effects field as is (jsonb, no migration), out-of-range is refused, a copy and the frozen export keep it, and without it nothing is stored', async () => {
      const { id } = await create(who.a);
      const snap = (await load(id, who.a)).data.snapshot as ProjectSnapshot;
      expect((await save(id, snap, 1)).data).toEqual({ ok: true, revision: 2 });
      expect('post' in ((await row(id)).snapshot as object)).toBe(false);
      const on = { ...snap, post: { vignette: 0.6, grain: 0.35, flash: 0.8 } };
      expect((await save(id, on, 2)).data).toEqual({ ok: true, revision: 3 });
      expect(((await row(id)).snapshot as ProjectSnapshot).post).toEqual(on.post);
      expect((await load(id, who.a)).data.snapshot.post).toEqual(on.post);
      expect((await save(id, { ...on, post: { grain: 2 } }, 3)).data).toMatchObject({ ok: false, code: 'invalid' });
      expect(await row(id)).toMatchObject({ revision: 3 });
      const dup = (await rpc('media-projects', 'duplicateMediaProject', [id], who.a)).data;
      expect((await load(dup.id, who.a)).data.snapshot.post).toEqual(on.post);
      const { freezeSnapshot } = await import('../src/lib/media-export-jobs');
      const fz = freezeSnapshot((await load(id, who.a)).data.snapshot);
      expect(fz.ok && fz.snapshot.post).toEqual(on.post);
    });
    it('someone else gets 404 for the editor', async () => {
      const id = await imageProject();
      expect((await load(id, who.b)).notFound).toBe(true);
    });
  });

  it('flag off: the editor page and the save action are 404', async () => {
    vi.stubEnv('MEDIA_LAB_V2', '1');
    const { id } = await create(who.a);
    vi.stubEnv('MEDIA_LAB_V2', '');
    expect((await load(id, who.a)).notFound).toBe(true);
    const r = await save(id, {}, 1);
    expect(r.status).toBe(404);
  });
});
