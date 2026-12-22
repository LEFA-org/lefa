// Media Lab 템플릿 통합 B — 모델 투어 (장면 엔진 순수 함수 · 쿼리 없음. media-project-save를 불러와 열 때 DATABASE_URL(테스트 DB)은 있어야 한다): Hero Reveal + Detail Shorts + Gallery Walk = Model Tour (slug hero-reveal 그대로).
// Auto 배치(Compact · Walk) · 클로즈업 수 1~3 · 어디를 클로즈업할지(장면이 고른 서브모델을 본다) · "Start with a close-up" · 후보 0 · 1 · 여러 개 ·
// 별칭(옛 Detail Shorts · Gallery Walk 프로젝트가 저장된 그대로 열리고, 템플릿을 바꿔도 제목이 둘이 되지 않는다) · 실제 시드 샘플(Sample Car · Gingerbread House · Voltron)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { TOUR_CONFIG } from '../src/lib/media-direction-config';
import { cleanCreate, currentTemplate, isTemplateSlug, startMode, templateOf } from '../src/lib/media-project-config';
import { projectTemplateSlug } from '../src/lib/media-project-save';
import { setMusic } from '../src/lib/media-quick';
import {
  MEDIA_TEMPLATES, RECIPES, TEMPLATE_ALIASES, applyTemplate, autoTourLayout, buildProjectFromTemplate, detailSlots, findTemplate, groupKey, modelFacts, modelInfoOf,
  pickViewDetail, planTourOf, resolveTemplateSlug, retiredTemplateOf, setCameraView, setFrontYaw, sortedScenes, sourceTemplate, steerTrack, tourBeats, tourCloseUpsFit, tourSpots, validateSnapshot,
  type ModelInfo, type OpResult, type PastTemplateSlug, type MediaTemplateSlug, type ProjectSnapshot, type TourOptions,
} from '../src/lib/media-scene';
import { applyStyle, styleOf } from '../src/lib/media-scene/style';
import { autoCloseUp, closeUpProbe, isTour, pickCloseUp, resetTour, setCloseFirst, setCloseUps, setTourLayout, tourState } from '../src/lib/media-scene/tour';

type Sample = { title: string; bounds: ModelInfo['bounds']; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'ginger' | 'voltron'): ModelInfo => modelInfoOf(FX[n].bounds,
  FX[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: FX[n].submodels });
const M = { car: sample('car'), ginger: sample('ginger'), voltron: sample('voltron') };
const PARTS = { car: 61, ginger: 1461, voltron: 2317 } as const;
const facts = (k: keyof typeof M) => modelFacts(M[k], { partCount: PARTS[k] })!;
const must = (r: OpResult) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const build = (slug: MediaTemplateSlug | PastTemplateSlug, k: keyof typeof M, o: { tour?: TourOptions; durationS?: number } = {}) => buildProjectFromTemplate(slug, {
  aspect: '9:16', durationS: o.durationS ?? 20, hasModel: true, modelAssetId: 'm', title: FX[k].title, creator: 'Orion', partCount: PARTS[k], hasBuildSteps: true, model: M[k], ...(o.tour ? { tour: o.tour } : {}),
}).snapshot;
const names = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((x) => x.name);
const focusOf = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((x) => x.cameraTrack.preset === 'focus').map((x) => x.cameraTrack.options.focus!.targetIds.join(','));
const titles = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === 'title').length;
const ctx = (k: keyof typeof M) => ({ model: M[k], hasBuildSteps: true });

describe('Model Tour: one template, two layouts (template merge B)', () => {
  it('is the fifth card (after the three assembly templates and Cinematic Showcase), named Model Tour, still the hero-reveal slug; Detail Shorts and Gallery Walk are gone from the list', () => {
    expect(MEDIA_TEMPLATES.filter((t) => !t.photoFirst).map((t) => t.slug)).toEqual(['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly', 'cinematic-reveal', 'hero-reveal', 'assembly-preview', 'exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit']); // Cinematic Assembly가 첫 자리 (설명서 홍보 둘을 대신한다) · exploded-view부터는 템플릿 개편의 새 3D (S3 · S4) 템플릿 (플래그 뒤)
    const t = findTemplate('hero-reveal')!;
    expect([t.name, t.durationS, t.scenes.length, t.director]).toEqual(['Model Tour', 18, 6, true]);
    expect(t.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(t.durationS);
  });

  it('Auto picks Walk for a wide, detailed model (Gingerbread House) and Compact for small or tall ones (Sample Car, Voltron)', () => {
    expect(autoTourLayout(facts('ginger'))).toBe('walk');
    expect(autoTourLayout(facts('car'))).toBe('compact');
    expect(autoTourLayout(facts('voltron'))).toBe('compact'); // 높이가 발자국보다 크다
    expect(autoTourLayout(null)).toBe('compact');
    // 부품이 적으면 넓어도 Compact (TOUR_CONFIG.walk.minParts)
    expect(autoTourLayout({ ...facts('ginger'), partCount: TOUR_CONFIG.walk.minParts - 1 })).toBe('compact');
    expect(names(build('hero-reveal', 'ginger')).filter((n) => ['Front and size', 'Far side', 'Wide view'].includes(n))).toEqual(['Front and size', 'Far side', 'Wide view']);
    expect(names(build('hero-reveal', 'car')).slice(0, 2)).toEqual(['Hero', 'Silhouette']);
    // 고른 배치가 Auto를 이긴다
    expect(names(build('hero-reveal', 'ginger', { tour: { layout: 'compact' } }))[0]).toBe('Hero');
    expect(names(build('hero-reveal', 'car', { tour: { layout: 'walk' } }))[0]).toBe('Silhouette');
  });

  it('Compact with two close-ups is exactly the old Hero Reveal, Walk with two is exactly the old Gallery Walk', () => {
    expect(tourBeats('compact', 2, false)).toEqual(RECIPES['hero-reveal'].beats);
    expect(tourBeats('walk', 2, false)).toEqual(RECIPES['gallery-walk'].beats);
    const intents = (l: 'compact' | 'walk', n: number, first = false) => tourBeats(l, n, first).map((b) => (b.spot !== undefined ? `d${b.spot}` : b.intent));
    expect(intents('compact', 1)).toEqual(['hero_hook', 'silhouette', 'd0', 'return', 'ending']);
    expect(intents('compact', 3)).toEqual(['hero_hook', 'silhouette', 'd0', 'd1', 'd2', 'return', 'ending']);
    expect(intents('walk', 1)).toEqual(['silhouette', 'elevation', 'd0', 'opposite', 'wide', 'ending']);
    expect(intents('walk', 3)).toEqual(['silhouette', 'elevation', 'd0', 'opposite', 'd1', 'd2', 'wide', 'ending']);
    // "Start with a close-up" = 클로즈업 1을 맨 앞으로 (예전 Detail Shorts의 훅)
    expect(intents('compact', 3, true)).toEqual(['d0', 'hero_hook', 'silhouette', 'd1', 'd2', 'return', 'ending']);
    expect(intents('walk', 2, true)).toEqual(['d0', 'silhouette', 'elevation', 'opposite', 'd1', 'wide', 'ending']);
    // 범위 밖은 1~3으로
    expect(intents('compact', 0)).toEqual(intents('compact', 1));
    expect(intents('compact', 9)).toEqual(intents('compact', 3));
  });

  it('close-ups 1–3 keep the video length; each close-up scene looks at a picked submodel and carries no text', () => {
    for (const k of ['car', 'ginger', 'voltron'] as const) for (const layout of ['compact', 'walk'] as const) for (const n of [1, 2, 3]) {
      const s = build('hero-reveal', k, { tour: { layout, closeUps: n } });
      const want = Math.min(n, facts(k).groups.length);
      expect(validateSnapshot(s).ok, `${k} ${layout} ${n}`).toBe(true);
      expect(s.durationFrames, `${k} ${layout} ${n}`).toBe(600);
      expect(focusOf(s), `${k} ${layout} ${n}`).toHaveLength(want);
      expect(detailSlots(s).filter((x) => x.on)).toHaveLength(want);
      const keys = new Set(facts(k).groups.map((g) => g.key));
      expect(focusOf(s).every((x) => keys.has(x))).toBe(true);
      for (const sc of s.scenes.filter((x) => x.cameraTrack.preset === 'focus'))
        expect(s.tracks.flatMap((t) => t.clips).some((c) => c.type === 'text' && c.startFrame < sc.startFrame + sc.durationFrames && c.startFrame + c.durationFrames > sc.startFrame && c.text?.binding !== 'work-link'), `${k} text on ${sc.name}`).toBe(false);
      expect(planTourOf(s)).toEqual({ layout, closeUps: n, closeFirst: false });
    }
  });

  it('a 10 s video fits fewer close-ups so text cuts stay readable; the stepper says the same', () => {
    expect(tourCloseUpsFit('compact', true, 10, 30)).toBe(2);
    expect(tourCloseUpsFit('compact', false, 20, 30)).toBe(3);
    const s = build('hero-reveal', 'ginger', { durationS: 10, tour: { layout: 'compact', closeUps: 3, closeFirst: true } });
    expect(focusOf(s)).toHaveLength(2);
    const st = tourState(s, facts('ginger'));
    expect([st.closeUps, st.max, st.shortVideo]).toEqual([2, 2, true]);
  });

  it('0, 1 and many candidates: no groups means the whole-model tour, one group caps the stepper at one', () => {
    const none = modelInfoOf({ min: [0, 0, 0], max: [100, 50, 100] }, [{ id: 'a', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 10, 50, 1] }]);
    const s0 = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Block', model: none, tour: { closeUps: 3 } });
    expect(names(s0.snapshot)).toEqual(['Hero', 'Silhouette', 'Other side', 'Ending']);
    expect(s0.notes).toContain('no-detail-spots');
    const f0 = modelFacts(none)!; const st0 = tourState(s0.snapshot, f0);
    expect([st0.max, st0.closeUps, st0.slots.length]).toEqual([0, 0, 0]);
    expect(setCloseUps(s0.snapshot, 2, f0, { model: none })).toEqual({ ok: true, snapshot: s0.snapshot }); // 고를 것이 없으면 그대로
    // 묶음이 하나뿐인 모델: 끝이 1
    const one = facts('ginger'); const single = { ...one, groups: one.groups.slice(0, 1) };
    const s1 = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'One', model: M.ginger, spots: tourSpots(single, 1), tour: { closeUps: 1 } }).snapshot;
    const st1 = tourState(s1, single);
    expect([st1.max, st1.closeUps, st1.slots[0]!.auto]).toEqual([1, 1, true]);
    // 여럿: 끝은 TOUR_CONFIG 끝, 처음엔 Auto 고르기 둘
    const sm = build('hero-reveal', 'voltron'); const stm = tourState(sm, facts('voltron'));
    expect([stm.max, stm.closeUps, stm.isAuto, stm.setByYou, stm.layoutSet]).toEqual([TOUR_CONFIG.closeUps.max, 2, true, 0, false]);
  });
});

describe('a model with nothing to look at closely still follows its layout (review #171)', () => {
  // 넓고 납작한 판 600개 — 서브모델 · 단계 없음 (후보 0), Auto는 Walk
  const flat = modelInfoOf({ min: [0, 0, 0], max: [400, 40, 400] }, Array.from({ length: 600 }, (_, i) => ({ id: String(i), transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 25) * 16, 8, Math.floor(i / 25) * 16, 1] })));
  const ff = modelFacts(flat, { partCount: 600 })!;
  const mk = (tour?: TourOptions) => buildProjectFromTemplate('hero-reveal', { aspect: '9:16', durationS: 20, hasModel: true, modelAssetId: 'm', title: 'Flat town', partCount: 600, model: flat, ...(tour ? { tour } : {}) });

  it('Walk without candidates is the walk without close-ups; Compact without candidates is the old whole-model rhythm', () => {
    expect([ff.groups.length, autoTourLayout(ff)]).toEqual([0, 'walk']);
    const auto = mk();
    expect(names(auto.snapshot)).toEqual(['Silhouette', 'Front and size', 'Far side', 'Wide view', 'Ending']);
    expect(auto.notes).toContain('no-detail-spots');
    expect(names(mk({ layout: 'walk', closeUps: 3, closeFirst: true }).snapshot)).toEqual(['Silhouette', 'Front and size', 'Far side', 'Wide view', 'Ending']);
    expect(names(mk({ layout: 'compact' }).snapshot)).toEqual(['Hero', 'Silhouette', 'Other side', 'Ending']);
    // Auto 캡션은 실제 배치를 말한다 (계획 = Auto = Walk)
    const st = tourState(auto.snapshot, ff);
    expect([st.layout, st.autoLayout, st.layoutStale, st.max, st.closeUps]).toEqual(['walk', 'walk', false, 0, 0]);
    expect(planTourOf(auto.snapshot)?.layout).toBe('walk');
    // Compact로 바꾸면 전체 모델 컷만, 다시 Auto면 Walk
    const c = must(setTourLayout(auto.snapshot, 'compact', ff, { model: flat }));
    expect(names(c)[0]).toBe('Hero');
    expect(names(must(setTourLayout(c, null, ff, { model: flat })))).toEqual(names(auto.snapshot));
    expect(validateSnapshot(c).ok).toBe(true);
  });
});

describe('Where to look closely: the picker targets the chosen submodels', () => {
  const s = build('hero-reveal', 'car');
  const f = facts('car');

  it('picking a candidate re-aims only that close-up scene; picking one used by another close-up swaps the two', () => {
    const st = tourState(s, f); const [a, b] = st.slots;
    const other = f.groups.find((g) => !st.slots.some((x) => groupKey(x.chosen.targetIds) === g.key))!;
    const x = must(pickCloseUp(s, b!.spot, other.key, f));
    expect(x.scenes.find((sc) => sc.id === b!.sceneId)!.cameraTrack.options.focus!.targetIds).toEqual(other.targetIds);
    expect(x.direction!.poi![b!.spot]).toEqual({ targetIds: other.targetIds, name: other.name });
    expect(x.scenes.filter((sc) => sc.id !== b!.sceneId)).toEqual(s.scenes.filter((sc) => sc.id !== b!.sceneId)); // 다른 장면은 그대로
    const xs = tourState(x, f);
    expect(xs.slots.map((y) => y.auto)).toEqual([true, false]); expect(xs.setByYou).toBe(1); expect(xs.isAuto).toBe(false);
    // 첫 칸이 쓰던 묶음을 둘째 칸에 고르면 맞바꾼다 (같은 묶음이 두 번 나오지 않는다)
    const sw = must(pickCloseUp(s, b!.spot, groupKey(a!.chosen.targetIds), f));
    expect(focusOf(sw)).toEqual([...focusOf(s)].reverse());
    // Use the auto pick: 돌아온다
    expect(focusOf(must(autoCloseUp(x, b!.spot, f)))).toEqual(focusOf(s));
    expect(tourState(must(autoCloseUp(x, b!.spot, f)), f).isAuto).toBe(true);
  });

  it('fewer close-ups turn the last scene off (others untouched); more bring it back, and past the plan the tour is rebuilt keeping the picks in front', () => {
    const st = tourState(s, f);
    const one = must(setCloseUps(s, 1, f, ctx('car')));
    expect(tourState(one, f).closeUps).toBe(1);
    expect(one.scenes.some((sc) => sc.id === st.slots[1]!.sceneId)).toBe(false);
    expect(one.durationFrames).toBe(s.durationFrames);
    expect(must(setCloseUps(one, 2, f, ctx('car'))).scenes.map((x) => x.id).sort()).toEqual(s.scenes.map((x) => x.id).sort());
    // 계획보다 많이: 다시 만든다 — 고른 칸(바꾼 둘째 칸 포함)은 앞에 그대로, 셋째는 Auto
    const other = f.groups.find((g) => !st.slots.some((x) => groupKey(x.chosen.targetIds) === g.key))!;
    const picked = must(pickCloseUp(s, st.slots[1]!.spot, other.key, f));
    const three = must(setCloseUps(picked, 3, f, ctx('car')));
    expect(focusOf(three)).toHaveLength(Math.min(3, f.groups.length));
    expect(focusOf(three).slice(0, 2)).toEqual(focusOf(picked));
    expect(titles(three)).toBe(titles(s)); // 다시 만들어도 제목은 하나
    expect(three.durationFrames).toBe(s.durationFrames);
    expect(validateSnapshot(three).ok).toBe(true);
  });

  it('Start with a close-up opens on close-up 1; Layout set by you is stored, Auto clears it; Reset to auto brings everything back', () => {
    const first = must(setCloseFirst(s, true, f, ctx('car')));
    const sc0 = sortedScenes(first.scenes)[0]!;
    expect(sc0.cameraTrack.preset).toBe('focus');
    expect(sc0.cameraTrack.options.focus!.targetIds.join(',')).toBe(focusOf(s)[0]);
    expect(tourState(first, f).closeFirst).toBe(true);
    expect(titles(first)).toBe(titles(s));
    const walk = must(setTourLayout(first, 'walk', f, ctx('car')));
    expect(walk.direction!.tourLayout).toBe('walk');
    expect(names(walk)).toContain('Front and size');
    expect(tourState(walk, f)).toMatchObject({ layout: 'walk', layoutSet: true, closeFirst: true, closeUps: 2 });
    expect(focusOf(walk)).toEqual(focusOf(first)); // 고른 칸은 그대로
    const auto = must(setTourLayout(walk, null, f, ctx('car')));
    expect(auto.direction!.tourLayout).toBeUndefined();
    expect(tourState(auto, f).layout).toBe('compact');
    const reset = must(resetTour(walk, f, ctx('car')));
    expect(tourState(reset, f).isAuto).toBe(true);
    expect(names(reset)).toEqual(names(s));
    expect(focusOf(reset)).toEqual(focusOf(s));
    expect(titles(reset)).toBe(titles(s));
  });

  it('a rebuild that changes the cuts says your camera views went back to Auto; one that keeps them does not', () => {
    const scene0 = sortedScenes(s.scenes)[0]!;
    const set = must(setCameraView(s, scene0.id, 'start', { angleDeg: 40, heightDeg: 20, size: 0.7 }, M.car.bounds));
    expect(set.scenes.find((x) => x.id === scene0.id)!.cameraTrack.options.path).toBeTruthy();
    const r = setCloseFirst(set, true, f, ctx('car'));
    expect(r.ok && r.cameraReset).toBe(true);
    expect(must(r).scenes.every((x) => !x.cameraTrack.options.path)).toBe(true);
    const plain = setCloseFirst(s, true, f, ctx('car'));
    expect(plain.ok && plain.cameraReset).toBeFalsy();
    // 줄이기는 장면만 끈다 — 시점은 남고 알릴 것도 없다
    const fewer = setCloseUps(set, 1, f, ctx('car'));
    expect(fewer.ok && fewer.cameraReset).toBeFalsy();
    expect(must(fewer).scenes.find((x) => x.id === scene0.id)!.cameraTrack.options.path).toBeTruthy();
  });

  it('swapping close-ups (or Use the auto pick) turns a camera view that looked at the moved detail into Needs a look', () => {
    const st = tourState(s, f); const [a, b] = st.slots;
    const keyA = groupKey(a!.chosen.targetIds);
    const viewed = must(pickViewDetail(s, a!.sceneId, 'end', keyA, f, M.car.bounds));
    const scA = (x: ProjectSnapshot) => x.scenes.find((y) => y.id === a!.sceneId)!;
    expect(steerTrack(viewed, scA(viewed)).problem).toBeNull();
    const swapped = must(pickCloseUp(viewed, b!.spot, keyA, f)); // 둘째 칸에 첫 칸의 묶음 → 맞바꿈
    expect(focusOf(swapped)).toEqual([...focusOf(s)].reverse());
    expect(scA(swapped).cameraTrack.options.path?.end?.detail?.gone).toBe(true);
    expect(steerTrack(swapped, scA(swapped)).problem).toBe('spot-gone'); // 그 컷은 Auto — 같은 디테일이 두 번 나오지 않는다
    // 다른 칸으로 옮기지 않은 바꾸기는 손대지 않는다
    const other = f.groups.find((g) => !st.slots.some((x) => groupKey(x.chosen.targetIds) === g.key));
    if (other) expect(scA(must(pickCloseUp(viewed, b!.spot, other.key, f))).cameraTrack.options.path?.end?.detail?.gone).toBeUndefined();
  });

  it('a rebuild keeps the style, the front, the music and the length', () => {
    const styled = must(applyStyle(must(setFrontYaw(must(setMusic({ ...s, assets: [...s.assets, { id: 'song', kind: 'audio' }] }, 'song')), 90)), 'premium-product'));
    const x = must(setTourLayout(styled, 'walk', f, ctx('car')));
    expect(styleOf(x)).toBe('premium-product');
    expect(x.direction!.frontYawDeg).toBe(90);
    expect(x.tracks.some((t) => t.type === 'audio' && t.clips[0]?.assetId === 'song')).toBe(true);
    expect(x.durationFrames).toBe(styled.durationFrames);
  });

  it('candidate thumbnails: one close-up scene per candidate, aimed at it, no text', () => {
    const p = closeUpProbe(s, f)!;
    expect(p.scenes).toHaveLength(f.groups.length);
    expect(p.scenes.map((x) => x.cameraTrack.options.focus!.targetIds.join(','))).toEqual(f.groups.map((g) => g.key));
    expect([p.aspect, p.tracks.length]).toEqual(['1:1', 0]);
    expect(validateSnapshot(p).ok).toBe(true);
  });
});

describe('old Detail Shorts and Gallery Walk projects (aliases)', () => {
  it('resolve to Model Tour everywhere: slug, project column, creating, the one-time note', () => {
    expect(TEMPLATE_ALIASES).toMatchObject({ 'detail-shorts': 'hero-reveal', 'gallery-walk': 'hero-reveal' });
    for (const [old, name] of [['detail-shorts', 'Detail Shorts'], ['gallery-walk', 'Gallery Walk']] as const) {
      expect(resolveTemplateSlug(old)).toBe('hero-reveal');
      expect(findTemplate(old)?.name).toBe('Model Tour');
      expect(isTour({ templateSlug: old })).toBe(true);
      expect(retiredTemplateOf(old)).toEqual({ slug: old, name, to: 'hero-reveal', removed: false });
      expect(sourceTemplate(old)?.slug).toBe(old);
      const col = old.replace(/-/g, '_');
      expect(currentTemplate(col)).toBe('hero_reveal');
      expect(templateOf(col)).toMatchObject({ slug: 'hero_reveal', name: 'Model Tour', purpose: 'showcase' });
      expect(startMode(col)).toBe('quick');
      expect(isTemplateSlug(col)).toBe(false);
      expect(projectTemplateSlug(old)).toBe('hero_reveal');
      expect(cleanCreate({ source: 'work', workId: '00000000-0000-4000-8000-000000000001', aspect: '9:16', duration: 20, title: 'Reel', template: old })).toMatchObject({ ok: true, input: { template: 'hero_reveal' } });
    }
  });

  for (const [old, k] of [['detail-shorts', 'car'], ['gallery-walk', 'ginger'], ['detail-shorts', 'ginger']] as const) {
    it(`${old} (${k}): opens as saved, reads as a tour, and switching templates (and back) never adds a second title`, () => {
      const saved = build(old, k);
      expect(saved.templateSlug).toBe(old);
      expect(validateSnapshot(saved).ok).toBe(true);
      const st = tourState(saved, facts(k));
      if (old === 'detail-shorts') expect([st.layout, st.closeFirst, st.closeUps]).toEqual(['compact', true, 3]);
      else expect([st.layout, st.closeFirst, st.closeUps]).toEqual(['walk', false, 2]);
      expect(st.layoutSet).toBe(false);
      for (const to of ['cinematic-reveal', 'cinematic-assembly', 'hero-reveal'] as const) {
        const r = applyTemplate(saved, to, 'keep-content', { hasBuildSteps: true, model: M[k] });
        expect(validateSnapshot(r.snapshot).ok, to).toBe(true);
        expect(titles(r.snapshot), `${old} → ${to}`).toBe(titles(build(to, k)));
        expect(r.kept, `${old} → ${to}`).not.toContain('text');
        const back = applyTemplate(r.snapshot, 'hero-reveal', 'keep-content', { hasBuildSteps: true, model: M[k] }).snapshot;
        expect(titles(back), `${old} → ${to} → tour`).toBe(titles(build('hero-reveal', k)));
        expect(back.templateSlug).toBe('hero-reveal');
      }
      // Tour 묶음에서 바꾸면 투어로 다시 만든다 — 저장하면 열도 hero_reveal로 (projectTemplateSlug)
      const x = must(setCloseFirst(saved, old !== 'detail-shorts', facts(k), ctx(k)));
      expect(x.templateSlug).toBe('hero-reveal');
      expect(titles(x)).toBe(titles(build('hero-reveal', k)));
      // 줄이기는 그 장면만 끈다 (예전 장면 그대로 — 템플릿 slug도 그대로)
      const fewer = must(setCloseUps(saved, 1, facts(k), ctx(k)));
      expect(fewer.templateSlug).toBe(old);
      expect(fewer.scenes.length).toBe(saved.scenes.length - st.closeUps + 1);
    });
  }

  it('an old Hero Reveal project is a Model Tour as it was (Compact, two close-ups) and its titles are recognised on rebuild', () => {
    const saved = build('hero-reveal', 'ginger', { tour: { layout: 'compact' } }); // 통합 전 Hero Reveal은 언제나 이 모양 (Gingerbread의 Auto는 이제 Walk)
    const st = tourState(saved, facts('ginger'));
    expect([st.layout, st.layoutSet, st.closeUps, st.closeFirst]).toEqual(['compact', false, 2, false]);
    // 고르지 않았는데 지금 Auto와 다르다 → "Made as Compact. Auto now picks Walk." · Reset to auto가 켜진다
    expect([st.autoLayout, st.layoutStale, st.isAuto]).toEqual(['walk', true, false]);
    expect(tourState(must(resetTour(saved, facts('ginger'), ctx('ginger'))), facts('ginger'))).toMatchObject({ layout: 'walk', layoutStale: false, isAuto: true });
    // 모델 버전을 바꿔 Auto가 달라진 것도 (Walk로 만든 Gingerbread 투어 → 작은 차 모델)
    expect(tourState(build('hero-reveal', 'ginger'), facts('car'))).toMatchObject({ layout: 'walk', autoLayout: 'compact', layoutStale: true, isAuto: false });
    const x = must(setCloseUps(saved, 3, facts('ginger'), ctx('ginger')));
    expect(names(x)[0]).toBe('Hero'); // 지금 배치(Compact)를 지킨다 — Auto(Walk)로 바꾸지 않는다
    expect(titles(x)).toBe(titles(saved));
  });

  it('an old Gallery Walk keeps its light background through Tour edits (it was that template’s look, now kept like a chosen one)', () => {
    const saved = build('gallery-walk', 'ginger');
    expect(saved.scenes.every((x) => x.environment.background === 'studio_light')).toBe(true);
    for (const x of [must(setTourLayout(saved, 'compact', facts('ginger'), ctx('ginger'))), must(setCloseFirst(saved, true, facts('ginger'), ctx('ginger')))])
      expect(x.scenes.every((sc) => sc.environment.background === 'studio_light')).toBe(true);
    // 다른 템플릿으로 바꾸면 그 템플릿의 배경 (옮겨 간 템플릿만 이어받는다)
    expect(applyTemplate(saved, 'cinematic-reveal', 'keep-content', { model: M.ginger }).snapshot.scenes.every((sc) => sc.environment.background === 'studio_dark')).toBe(true);
  });

  it('the names read in Korean and Japanese (Model Tour, the old names for the note)', () => {
    expect([CATALOGS.ko['Model Tour'], CATALOGS.ja['Model Tour']]).toEqual(['모델 투어', 'モデルツアー']);
    for (const lang of ['ko', 'ja'] as const) for (const key of ['Detail Shorts', 'Gallery Walk', 'Tour', 'Where to look closely', 'Start with a close-up', 'Use the auto pick', 'Reset to auto', 'Close-ups', 'Made as Compact. Auto now picks Walk.', 'Made as Walk. Auto now picks Compact.', 'Your camera views went back to Auto.'])
      expect(CATALOGS[lang][key], `${lang} ${key}`).toBeTruthy();
    expect(CATALOGS.ko['Template changed to {name}']!.replace('{name}', CATALOGS.ko['Model Tour']!)).toBe('모델 투어 템플릿으로 바꿨어요');
  });
});
