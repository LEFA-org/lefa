// 템플릿 매트릭스 (템플릿 점검 tp1 — scripts/media-template-audit.mts의 줄인 판): 합성 모델 종류 × 템플릿 8종 × 비율 4종 × 길이로 만들고
// 엔진이 지켜야 할 것을 본다 — 검증(오류 · 경고 없음) · 장면 길이 합 · 최소 길이 · 요청한 길이 · evaluate 값이 유한 · 전체 컷의 모델이 화면 안 ·
// 디테일 묶음이 화면 안 · 카메라가 모델 밖 · 글자가 모델을 덮지 않음 · 글자 장면은 읽을 만큼(2초) · 사진만인 프로젝트는 사진을 쓴다.
// 그리고 찾은 고장마다 하나씩: 템플릿 바꾸기의 글자, 긴 모델 끝에서 본 맞춤, 스타일의 디테일 고도, 빈 모습, 작은 모델의 분해, 아주 짧은 디렉터 영상. 순수, 브라우저 · DB 없음
import { describe, expect, it } from 'vitest';
import { CHECK_CONFIG, DIRECTION_CONFIG, STYLE_SLUGS } from '../src/lib/media-direction-config';
import { BUILD_CONFIG, BUILD_SLUG } from '../src/lib/media-build-config';
import { STORY_CONFIG, STORY_SLUG } from '../src/lib/media-story-config';
import { EXA_SLUG } from '../src/lib/media-exploded-assembly-config';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { assemblyLengths } from '../src/lib/media-scene/assembly';
import { DYA_SLUG } from '../src/lib/media-dynamic-assembly-config';
import { explodedLengths } from '../src/lib/media-scene/exploded-assembly';
import { dynamicLengths } from '../src/lib/media-scene/dynamic-assembly';
import { DETAIL_CONFIG, DETAIL_SLUG } from '../src/lib/media-detail-config';
import { templateOwnLengthS } from '../src/lib/media-cinematic-config';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { previewTemplateSwitch, setLength, setMusic, setShown } from '../src/lib/media-quick';
import { applyStyle, previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { updateAnimation } from '../src/lib/media-scene/motion-edit';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, findTemplate, templateMetaOf, boxInView, buildProjectFromTemplate, cameraPresetKeyframes, createClip, createTrack, evaluate, fitToBox, modelInfoOf, projectBox,
  safeZoneRect, sceneCameraKeys, sceneTextBoxes, secondsToFrames, sortedScenes, textModelOverlaps, travelMm, validateSnapshot, viewDir,
  type Bounds, type MediaAspect, type MediaTemplateSlug, type ModelInfo, type ModelInstanceInfo, type PastTemplateSlug, type ProjectSnapshot, type TourOptions, type Vec3,
} from '../src/lib/media-scene';
import { gridModel, placedHull } from './media-scene-fixture';
import { showcaseShotsOf } from '../src/lib/media-scene/evaluate';
import { followsAssembly } from '../src/lib/media-scene/showcase-follow';

const FPS = 30;
const MEDIA_SIZE = MEDIA_CONFIG.image.size;
// 사진 템플릿(실물 창작자 P1 — photoFirst)은 3D 모델 매트릭스가 아니라 test/media-physical-p1에서
const SLUGS = MEDIA_TEMPLATES.filter((t) => !t.photoFirst && !t.loop).map((t) => t.slug);
/** 모델 투어 (템플릿 통합 B): 예전 Gallery Walk(Walk) · Detail Shorts(클로즈업으로 시작 · 셋) 자리 + 클로즈업 하나 */
const TOURS: TourOptions[] = [{ layout: 'walk' }, { layout: 'compact', closeUps: 3, closeFirst: true }, { layout: 'compact', closeUps: 1 }, { layout: 'walk', closeUps: 3, closeFirst: true }];
const VARIANTS: [MediaTemplateSlug, TourOptions | undefined][] = [...SLUGS.map((x): [MediaTemplateSlug, undefined] => [x, undefined]), ...TOURS.map((x): [MediaTemplateSlug, TourOptions] => ['hero-reveal', x])];
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 몸통 + 위 · 앞 · 옆 묶음 (서브모델마다), 층마다 단계. 크기 · 원점 · 두께를 바꿔 쓴다 */
function shaped(o: { size: Vec3; off?: Vec3; steps?: boolean; flat?: boolean; perPart?: number }): ModelInfo {
  const [sx, sy, sz] = o.size; const [ox, oy, oz] = o.off ?? [0, 0, 0]; const list: ModelInstanceInfo[] = [];
  const put = (sub: number, color: number, p: Vec3) => { const k = list.length; list.push({ id: String(k), submodel: sub, color, step: o.steps === false ? null : o.perPart ? k + 1 : 1 + Math.floor(((p[1] - oy) / Math.max(1e-6, sy)) * 4), transform: at(p[0], o.flat ? oy : p[1], p[2]) }); };
  const n = o.perPart ?? 27; const g = Math.ceil(Math.cbrt(n));
  for (let i = 0; i < n; i++) put(1, 71, [ox - sx * 0.35 + ((i % g) / Math.max(1, g - 1)) * sx * 0.7, oy + (Math.floor(i / (g * g)) / Math.max(1, g - 1)) * sy * 0.7, oz - sz * 0.35 + ((Math.floor(i / g) % g) / Math.max(1, g - 1)) * sz * 0.7]);
  for (let i = 0; i < 5; i++) put(2, 4, [ox, oy + sy * (0.85 + i * 0.03), oz]);
  for (let i = 0; i < 5; i++) put(3, 1, [ox - sx * 0.45, oy + sy * 0.05, oz + sz * (0.3 + i * 0.03)]);
  for (let i = 0; i < 4; i++) put(4, 14, [ox + sx * 0.45, oy + sy * 0.4, oz - sz * 0.4]);
  return modelInfoOf({ min: [ox - sx / 2, oy, oz - sz / 2], max: [ox + sx / 2, o.flat ? oy : oy + sy, oz + sz / 2] }, list, {
    colors: [{ code: 71, name: 'Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }],
    submodels: [{ id: 1, name: 'Body' }, { id: 2, name: 'Antenna' }, { id: 3, name: 'Wheel' }, { id: 4, name: 'Door' }],
  });
}
type Kind = { id: string; model: ModelInfo | null; hasModel: boolean; photos?: number; videos?: number };
const KINDS: Kind[] = [
  { id: 'steps', model: shaped({ size: [200, 180, 130] }), hasModel: true },
  { id: 'no-steps', model: shaped({ size: [200, 180, 130], steps: false }), hasModel: true },
  { id: 'many-steps', model: shaped({ size: [400, 300, 400], perPart: 300 }), hasModel: true },
  { id: 'tiny', model: shaped({ size: [8, 29, 8] }), hasModel: true },
  { id: 'long', model: shaped({ size: [1600, 90, 120] }), hasModel: true },
  { id: 'tall', model: shaped({ size: [80, 1100, 80] }), hasModel: true },
  { id: 'off-origin', model: shaped({ size: [200, 180, 130], off: [4000, 700, -5200] }), hasModel: true },
  { id: 'flat', model: shaped({ size: [320, 0, 320], flat: true }), hasModel: true },
  { id: 'unread', model: null, hasModel: true }, // 모델 파일은 있지만 정보를 읽지 못함 — 기본 상자
  { id: 'photos-1', model: null, hasModel: false, photos: 1 },
  { id: 'photos-10', model: null, hasModel: false, photos: 10 },
  { id: 'mixed', model: null, hasModel: false, photos: 2, videos: 2 },
];
const stepsOf = (m: ModelInfo | null) => !!m && new Set(m.instances.map((i) => i.step).filter((s) => s != null)).size >= 2;
// 옛 템플릿(PastTemplateSlug)도 만든다 — 지운 템플릿은 옛 프로젝트의 글자를 알아볼 때 그대로 다시 만든다 (템플릿 통합 A)
const build = (slug: MediaTemplateSlug | PastTemplateSlug, k: Kind, aspect: MediaAspect, seconds: number, more: { title?: string | null; creator?: string | null; partCount?: number | null; tour?: TourOptions } = {}) =>
  buildProjectFromTemplate(slug, {
    aspect, durationS: seconds, fps: FPS, hasModel: k.hasModel, ...(k.hasModel ? { modelAssetId: 'model' } : {}),
    photos: Array.from({ length: k.photos ?? 0 }, (_, i) => `photo-${i + 1}`), videos: Array.from({ length: k.videos ?? 0 }, (_, i) => `video-${i + 1}`),
    title: 'Winter Cabin', creator: 'Mira Kim', partCount: k.hasModel ? 412 : null, hasBuildSteps: stepsOf(k.model), model: k.model, ...more,
  });
const inside = (p: Vec3, b: Bounds) => p.every((v, i) => v > b.min[i]! + 1e-6 && v < b.max[i]! - 1e-6);
const finite = (x: unknown): boolean => (typeof x === 'number' ? Number.isFinite(x) : Array.isArray(x) ? x.every(finite) : x && typeof x === 'object' ? Object.values(x).every(finite) : true);

/** 길이를 프로젝트 길이가 아니라 템플릿(또는 모델)이 정하는 템플릿의 길이(초) — 아니면 null. 사진만 프로젝트는 사진 장면 계획이라 해당 없다 */
const fixedSeconds = (slug: string | null | undefined, k: Kind): number | null => !k.hasModel ? null
  : slug === BUILD_SLUG ? BUILD_CONFIG.seconds.total : slug === STORY_SLUG ? STORY_CONFIG.seconds.total : slug === DETAIL_SLUG ? DETAIL_CONFIG.seconds.total
  : slug === EXA_SLUG ? explodedLengths({ fps: FPS, model: k.model }).totalFrames / FPS : slug === DYA_SLUG ? dynamicLengths({ fps: FPS, model: k.model }).totalFrames / FPS : slug === ASM_SLUG ? assemblyLengths({ fps: FPS, model: k.model }).totalFrames / FPS : null;
/** 엔진의 불변식 — 하나라도 어기면 무엇이 어디서인지 돌려준다 */
function problems(s: ProjectSnapshot, k: Kind, seconds: number | null): string[] {
  const out: string[] = [];
  const v = validateSnapshot(JSON.parse(JSON.stringify(s)));
  if (!v.ok) return [`invalid: ${v.issues.filter((i) => i.severity === 'error').map((i) => `${i.code} ${i.path}`).slice(0, 3).join('; ')}`];
  for (const w of v.warnings) out.push(`warning ${w.code} ${w.path}`);
  const scenes = sortedScenes(s.scenes);
  if (scenes.reduce((n, sc) => n + sc.durationFrames, 0) !== s.durationFrames) out.push('scene lengths do not add up');
  // Satisfying Build는 길이가 12초로 정해져 있다 (Infinite Loop처럼 — 프로젝트의 길이를 따르지 않는다)
  // Build Story (S14)는 25초, Detail Edit(S12)는 9초로 정해져 있다 (같은 이유)
  const want = fixedSeconds(s.templateSlug, k) ?? seconds; // 사진만 있는 프로젝트는 사진 장면 계획이라 길이를 따른다
  if (want !== null && s.durationFrames !== secondsToFrames(want, s.fps)) out.push(`length ${s.durationFrames} instead of ${secondsToFrames(want, s.fps)}`);
  const b = k.model?.bounds ?? { min: [-128, 0, -128], max: [128, 320, 128] } as Bounds;
  const ctx = k.model ? { models: { model: k.model } } : {};
  if (!k.hasModel && scenes.some((sc) => sc.kind === 'model')) out.push('a photo-only project has a 3D scene');
  const media = s.assets.some((a) => a.kind === 'image' || a.kind === 'video');
  const infoMin = secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, s.fps);
  for (const sc of scenes) {
    const tag = `${sc.name}@${sc.startFrame}`;
    if (sc.kind === 'media' && media && !sc.assetRefs.length) out.push(`${tag}: empty photo scene`);
    // 글자가 보이는 장면은 2초 이상 (영상이 그만큼 길 때)
    // Cinematic의 First glimpse(1.5초)는 어둠에서 빛이 스치는 컷이라 글자 · 읽기 시간 점검을 끈다 (checks.skip rhythm) — 사람이 쓴 글자가 겹칠 수 있다
    if (!templateMetaOf(findTemplate(s.templateSlug ?? '')).skipChecks.includes('rhythm') && s.durationFrames >= secondsToFrames(10, s.fps) && sc.durationFrames < infoMin && sceneTextBoxes(s, sc, null).length) out.push(`${tag}: ${sc.durationFrames} frames with text`);
    const focus = sc.kind === 'model' && sc.cameraTrack.preset === 'focus' ? sc.cameraTrack.options.focus ?? null : null;
    const grow = Math.max(0, ...sc.animationTracks.filter((a) => a.kind === 'explode').map((a) => travelMm(a, b)));
    // 굳힌 카메라(Exploded View의 분해 장면 — keyframes가 있고 부품이 움직인다)는 프리셋처럼 "움직일 수 있는 가장 먼 곳"이 아니라 그 프레임에 실제로 나간 만큼에 맞춘다.
    // 가운데 프레임은 부품 사이로 들어가는 검사 구간이라 모델 전체가 화면에 있지 않다 (test/media-tpl-exploded가 따로 잰다) — 처음 · 끝 프레임만 본다
    const baked = grow > 0 && sc.cameraTrack.keyframes.length > 0;
    const target0: Bounds = focus?.box ?? { min: b.min.map((x) => x - grow) as Vec3, max: b.max.map((x) => x + grow) as Vec3 };
    for (let i = 0; i < 6; i++) {
      const fs = evaluate(s, sc.startFrame + Math.round((i / 5) * (sc.durationFrames - 1)), ctx)!;
      let target = target0;
      if (baked) {
        if (i > 0 && i < 5) { if (fs.camera && inside(fs.camera.position, b)) out.push(`${tag}: camera inside the model`); continue; }
        const now = [0, 1, 2].map((a) => Math.max(0, ...Object.values(fs.model?.instances ?? {}).map((x) => Math.abs(x.offset[a]!))));
        target = { min: b.min.map((x, a) => x - now[a]!) as Vec3, max: b.max.map((x, a) => x + now[a]!) as Vec3 };
      }
      if (!finite({ c: fs.camera, m: fs.media, i: fs.model?.instances, o: fs.overlays.map((o) => o.box) })) { out.push(`${tag}: not a number`); break; }
      if (!fs.camera) continue;
      if (inside(fs.camera.position, b)) { out.push(`${tag}: camera inside the model`); break; }
      // 조립 컷(턴테이블 · build-step)은 지금까지 놓인 부품에 맞춘다 (build-follow) — 모델 전체가 아니라 그 부품이 화면 안이다
      const placed = k.model ? placedHull(s, sc, Math.round((i / 5) * (sc.durationFrames - 1)), k.model) : null;
      if (placed === 'nothing') continue;
      // 쇼케이스의 조립(Build) 컷은 지금 놓이는 부품에 다가간다 (showcase-follow) — 모델 전체가 아니라 놓이는 부품이 화면 안인 것을 test/media-showcase-follow가 지킨다
      if (k.model && followsAssembly(s.templateSlug, sc) && showcaseShotsOf(s, sc, b)) continue;
      if (!boxInView(fs.camera, placed ?? target, s.aspect, fs.camera.near).inView) { out.push(`${tag}: ${focus ? 'detail' : 'model'} cut off at ${i}`); break; }
    }
  }
  if (k.hasModel) for (const o of textModelOverlaps(s, b)) out.push(`text ${o.clipId} over the model in ${o.sceneId}`);
  return out;
}

describe('template matrix', () => {
  it('every template × aspect × length × model kind keeps the engine invariants', () => {
    const bad: string[] = [];
    let n = 0;
    for (const k of KINDS) for (const [slug, tour] of VARIANTS) for (const aspect of MEDIA_ASPECTS) for (const seconds of [10, 20, 30]) {
      n++;
      const snap = build(slug, k, aspect, seconds, { tour }).snapshot;
      for (const p of problems(snap, k, seconds)) bad.push(`${k.id} ${slug} ${JSON.stringify(tour)} ${aspect} ${seconds}s: ${p}`);
      // Walk는 디테일 후보가 없어도 Walk 장면 구성 (정면과 크기 · 넓게 — 리뷰 #171)
      const sc = snap.scenes.map((x) => x.name);
      if (k.model && tour?.layout === 'walk' && !(sc.includes('Front and size') && sc.includes('Wide view'))) bad.push(`${k.id} walk ${aspect} ${seconds}s: scenes ${sc.join(', ')}`);
    }
    expect(n).toBe(KINDS.length * (10 + 5) * 4 * 3); // 템플릿 10개 (템플릿 통합 B + Exploded View + Satisfying Build + Cinematic + Detail Edit + Exploded Assembly + Dynamic Assembly + 조립) + Build Story (S14) + 모델 투어의 다른 배치 · 클로즈업 수 · 첫 컷 4가지
    expect(bad.slice(0, 20)).toEqual([]);
  }, 30_000); // 4 모델 × 3 길이 × 템플릿 × 비율 — 바쁜 기계에서 5초를 넘는다

  it('long ko · ja · en titles (two-line title box, decision 7) keep the invariants for every model kind, template, aspect and length', () => {
    const LONG = ['눈 내리는 겨울 숲속의 작은 통나무집과 증기기관차 정거장', '雪の降る冬の森の小さなログハウスと蒸気機関車の駅舎', 'The Little Log Cabin and Steam Train Station in a Snowy Winter Forest'];
    const bad: string[] = [];
    for (const title of LONG) for (const k of [KINDS[0]!, KINDS[1]!, KINDS[4]!, KINDS[5]!, KINDS[3]!, KINDS[10]!]) for (const slug of SLUGS) for (const aspect of MEDIA_ASPECTS) for (const seconds of [10, 20, 30]) {
      const s = build(slug, k, aspect, seconds, { title }).snapshot;
      for (const p of problems(s, k, seconds)) bad.push(`${title.slice(0, 6)} ${k.id} ${slug} ${aspect} ${seconds}s: ${p}`);
      // 제목 상자는 한 줄 또는 두 줄 (글자 크기 그대로)
      for (const c of s.tracks.flatMap((t) => t.clips)) if (c.text?.binding === 'title' && ![1, 2].includes(Math.round(c.box!.h / ((72 * 1.3 * Math.min(...MEDIA_SIZE[aspect])) / 1080 / MEDIA_SIZE[aspect][1])))) bad.push(`${slug} ${aspect}: title box ${c.box!.h}`);
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 30_000); // 3 제목 × 6 모델 × 6 템플릿 × 4 비율 × 길이 — 바쁜 기계에서 5초를 넘는다

  it('switching between any two templates keeps the invariants, the person’s own text and music, and moves untouched template text', () => {
    const bad: string[] = [];
    for (const k of [KINDS[0]!, KINDS[1]!, KINDS[4]!, KINDS[10]!]) for (const aspect of MEDIA_ASPECTS) for (const from of SLUGS) {
      let s = build(from, k, aspect, 20).snapshot;
      s = (setMusic(s, 'song') as { snapshot: ProjectSnapshot }).snapshot;
      const own = createClip({ id: 'my-note', type: 'text', startFrame: 6, durationFrames: 45, box: { ...safeZoneRect(aspect), h: 0.05 }, text: { binding: 'custom', content: 'My own words' }, textStyle: { size: 40, weight: 500, color: '#ff8800', align: 'left' } });
      s = { ...s, tracks: [...s.tracks, createTrack({ id: 'track-mine', type: 'text', name: 'Mine', zIndex: 20, clips: [own] })] };
      for (const to of SLUGS) {
        const r = previewTemplateSwitchStyled(s, to, { hasBuildSteps: stepsOf(k.model), model: k.model });
        const tag = `${k.id} ${aspect} ${from}→${to}`;
        const was = fixedSeconds(from, k) ?? 20; // 12초로 정해진 템플릿에서 바꾸면 그 길이가 이어진다
        // Cinematic은 길이를 사람이 정하지 않았으면(20초 · 옛 템플릿의 기본 길이) 자기 길이 18초를 따른다 (S9 후속)
        // Instructions Promo도 같다 — 자기 길이 15초 (S13)
        const ownS = from !== to ? templateOwnLengthS(to) : null; const ownLen = ownS !== null;
        for (const p of problems(r.snapshot, k, ownLen ? ownS : to === BUILD_SLUG || to === EXA_SLUG || to === DYA_SLUG || to === ASM_SLUG ? 20 : was)) if (!p.includes('my-note') && !((from === BUILD_SLUG || from === EXA_SLUG || from === ASM_SLUG) && p.includes('frames with text'))) bad.push(`${tag}: ${p}`); // 12초 영상(Exploded Assembly는 16.2초)의 짧은 장면에 사람이 놓은 글자(첫 1~2초)는 이 시험이 20초 기준으로 놓은 것
        const mine = r.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === 'my-note');
        if (JSON.stringify(mine) !== JSON.stringify(own)) bad.push(`${tag}: own text changed`);
        if (!r.kept.includes('text') || !r.kept.includes('music')) bad.push(`${tag}: kept ${r.kept.join(',')}`);
        // 고치지 않은 템플릿 글자는 새 템플릿의 때로 (사람 글자 · 음원만 빼고 새로 만든 것과 같다)
        const fresh = build(to, k, aspect, ownLen ? ownS : was).snapshot;
        const texts = (x: ProjectSnapshot) => x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.id !== 'my-note').map((c) => `${c.text?.binding}:${c.startFrame}+${c.durationFrames}`).sort();
        if (JSON.stringify(texts(r.snapshot)) !== JSON.stringify(texts(fresh))) bad.push(`${tag}: template text not moved to the new template`);
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 30_000); // 4 모델 × 4 비율 × 6 × 6 템플릿 바꾸기 — 바쁜 기계에서 5초를 넘는다

  it('switching keeps information the person turned off turned off, and keeps text the person moved', () => {
    const k = KINDS[0]!;
    const s = build('cinematic-reveal', k, '9:16', 20).snapshot;
    const off = (setShown(s, 'creator', false) as { snapshot: ProjectSnapshot }).snapshot;
    const r = applyTemplate(off, 'hero-reveal', 'keep-content', { model: k.model });
    expect(r.snapshot.tracks.flatMap((t) => t.clips).some((c) => c.text?.binding === 'creator')).toBe(false);
    expect(r.reset).toContain('text');
    // 사람이 옮긴 제목은 그 자리 · 그 때 그대로
    const moved: ProjectSnapshot = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'text-title-1' ? { ...c, box: { ...c.box!, y: c.box!.y - 0.05 } } : c)) })) };
    const m = applyTemplate(moved, 'hero-reveal', 'keep-content', { model: k.model });
    expect(m.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === 'text-title-1')).toEqual(moved.tracks.flatMap((t) => t.clips).find((c) => c.id === 'text-title-1'));
    expect(m.kept).toContain('text');
  });

  it('a long model seen from its end stays in frame — the centring step no longer runs away', () => {
    // 고장 때 장면: 긴 모델 16:9, 아래쪽 글자를 피한 자리, 반대쪽 3/4에서 끝 쪽으로 도는 orbit의 마지막 자세 (target이 10¹⁰mm 밖으로 갔다)
    const long = KINDS[4]!.model!.bounds;
    const region = { x: 0.0333, y: 0.0593, w: 0.9333, h: 0.6661 };
    for (const az of [-66, -70, -75, -80, -85, -90]) {
      const r = fitToBox(long, viewDir(az, 18), 35, '16:9', { fill: 0.8, region, reference: safeZoneRect('16:9') });
      expect(finite(r.pose), `az ${az}`).toBe(true);
      expect(boxInView(r.pose, long, '16:9').inView, `az ${az}`).toBe(true);
    }
    const s = build('cinematic-reveal', KINDS[4]!, '16:9', 20).snapshot;
    const r = previewTemplateSwitch(s, 'hero-reveal', { model: KINDS[4]!.model });
    for (const sc of r.snapshot.scenes.filter((x) => x.kind === 'model')) for (const k of sceneCameraKeys(r.snapshot, sc, long)) expect(finite(k.value), sc.name).toBe(true);
  });

  it('a style never lowers a detail camera into the model', () => {
    const long = KINDS[4]!;
    for (const tour of [undefined, ...TOURS]) for (const aspect of MEDIA_ASPECTS) {
      const slug = `hero-reveal ${JSON.stringify(tour)}`;
      const s = build('hero-reveal', long, aspect, 20, { tour }).snapshot;
      expect(s.scenes.some((sc) => sc.cameraTrack.preset === 'focus'), `${slug} has details`).toBe(true);
      for (const style of STYLE_SLUGS) {
        const r = applyStyle(s, style); if (!r.ok) throw new Error(r.reason);
        expect(problems(r.snapshot, long, 20).filter((p) => p.includes('camera inside')), `${slug} ${aspect} ${style}`).toEqual([]);
        for (const sc of r.snapshot.scenes) if (sc.cameraTrack.preset === 'focus') expect(sc.cameraTrack.options.elevationDeg).toBe(s.scenes.find((x) => x.id === sc.id)!.cameraTrack.options.elevationDeg);
      }
    }
  });

  it('Blank frames the model by its box, shows a video when there is no photo, skips a logo and drops the detail plan', () => {
    const k = KINDS[4]!;
    const hero = build('hero-reveal', k, '9:16', 20).snapshot;
    const b = previewTemplateSwitch(hero, 'blank').snapshot;
    expect(b.scenes[0]!.cameraTrack.options.fill).toBe(DIRECTION_CONFIG.fill.target);
    expect(b.direction?.shots).toBeUndefined(); expect(b.direction?.poi).toBeUndefined();
    expect(textModelOverlaps(b, k.model!.bounds)).toEqual([]);
    const videos = build('cinematic-reveal', { id: 'v', model: null, hasModel: false, videos: 2 }, '9:16', 20).snapshot;
    const bv = previewTemplateSwitch(videos, 'blank').snapshot;
    expect(bv.scenes[0]!.kind).toBe('media'); expect(bv.scenes[0]!.assetRefs).toEqual(['video-1']); expect(bv.scenes[0]!.mediaMotion).toBeNull();
    const logo = buildProjectFromTemplate('cinematic-reveal', { aspect: '1:1', hasModel: false, photos: [], videos: ['video-1'], logoAssetId: 'logo' }).snapshot;
    expect(previewTemplateSwitch(logo, 'blank').snapshot.scenes[0]!.assetRefs).toEqual(['video-1']);
  });

  it('a small model explodes by its own size (old Technical Showcase projects rebuild the same); a distance the person types wins; old explode tracks keep 24 studs', () => {
    for (const k of [KINDS[0]!, KINDS[3]!, KINDS[5]!]) {
      const s = build('technical-showcase-light', k, '16:9', 20).snapshot;
      const sc = s.scenes.find((x) => x.animationTracks.some((a) => a.kind === 'explode'))!; const a = sc.animationTracks.find((x) => x.kind === 'explode')!;
      const b = k.model!.bounds; const diag = Math.hypot(...b.max.map((v, i) => v - b.min[i]!));
      expect(travelMm(a, b)).toBeCloseTo(Math.min(24 * 8, DIRECTION_CONFIG.explodeFit * diag), 6);
      // 사람이 정한 거리
      const r = updateAnimation(s, sc.id, a.id, { distanceStuds: 10 }); if (!r.ok) throw new Error(r.reason);
      const typed = r.value.find((x) => x.id === a.id)!;
      expect(typed.distanceFit).toBeUndefined(); expect(travelMm(typed, b)).toBe(80);
      // 예전 트랙(distanceFit 없음)은 그대로 24스터드
      const { distanceFit: _f, ...old } = a; void _f;
      expect(travelMm(old, b)).toBe(192);
    }
    // 작은 모델: 나간 부품까지 담은 상자가 모델의 몇 배가 아니다 — 예전에는 8mm 모델이 392mm 상자 안의 점이었다
    const tiny = KINDS[3]!.model!.bounds;
    const s = build('technical-showcase-light', KINDS[3]!, '16:9', 20).snapshot;
    const sc = s.scenes.find((x) => x.animationTracks.some((a) => a.kind === 'explode'))!;
    const fs = evaluate(s, sc.startFrame, { models: { model: KINDS[3]!.model! } })!;
    const box = projectBox(fs.camera!, tiny, '16:9', fs.camera!.near)!;
    expect(Math.max(box.w / safeZoneRect('16:9').w, box.h / safeZoneRect('16:9').h)).toBeGreaterThan(0.25);
  });

  it('text scenes get two seconds at 10 s and after shortening, and 20 s videos keep the template rhythm', () => {
    const infoMin = secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, FPS);
    for (const slug of SLUGS) for (const aspect of MEDIA_ASPECTS) {
      const s10 = build(slug, KINDS[0]!, aspect, 10).snapshot;
      for (const sc of sortedScenes(s10.scenes)) if (sceneTextBoxes(s10, sc, null).length) expect(sc.durationFrames, `${slug} ${aspect} ${sc.name}`).toBeGreaterThanOrEqual(infoMin);
      const short = setLength(build(slug, KINDS[0]!, aspect, 20).snapshot, 10); if (!short.ok) throw new Error(short.reason);
      for (const sc of sortedScenes(short.snapshot.scenes)) if (sceneTextBoxes(short.snapshot, sc, null).length) expect(sc.durationFrames, `${slug} ${aspect} 20→10 ${sc.name}`).toBeGreaterThanOrEqual(infoMin);
    }
    // 기본 길이의 템플릿은 템플릿 비율 그대로 (모든 글자 장면이 이미 2초 이상 — 쇼케이스 2 / 7 / 5초 = 14초)
    expect(sortedScenes(build('cinematic-reveal', KINDS[0]!, '9:16', 14).snapshot.scenes).map((sc) => sc.durationFrames)).toEqual([60, 210, 150]);
  });

  it('director cuts without text stay at four seconds or less on long videos; the extra time goes to cuts with text', () => {
    const max = secondsToFrames(CHECK_CONFIG.rhythm.moodMaxSeconds, FPS);
    for (const [slug, tour] of [...TOURS.map((x) => ['hero-reveal', x] as const), ['hero-reveal', undefined] as const, ['assembly-preview', undefined] as const]) for (const k of [KINDS[0]!, KINDS[2]!]) {
      const s = build(slug, k, '9:16', 30, { tour }).snapshot;
      const scenes = sortedScenes(s.scenes);
      scenes.slice(0, -1).forEach((sc) => { if (!sceneTextBoxes(s, sc, null).length) expect(sc.durationFrames, `${slug} ${k.id} ${sc.name}`).toBeLessThanOrEqual(max); });
      expect(s.durationFrames).toBe(secondsToFrames(30, FPS));
    }
  });

  it('photo-only projects cut long scenes into more of the photos and never show one photo twice in a row', () => {
    for (const slug of SLUGS.filter((x) => !MEDIA_TEMPLATES.find((t) => t.slug === x)!.director)) for (const k of [KINDS[10]!, KINDS[11]!]) {
      const s = build(slug, k, '9:16', 20).snapshot;
      const refs = sortedScenes(s.scenes).map((sc) => sc.assetRefs[0]);
      expect(refs.every((r, i) => !i || r !== refs[i - 1]), `${slug} ${k.id} ${refs.join(' ')}`).toBe(true);
      sortedScenes(s.scenes).slice(0, -1).forEach((sc) => { if (!sceneTextBoxes(s, sc, null).length) expect(sc.durationFrames, `${slug} ${k.id} ${sc.name}`).toBeLessThanOrEqual(4 * FPS); });
    }
    expect(new Set(build('cinematic-reveal', KINDS[10]!, '9:16', 20).snapshot.scenes.map((sc) => sc.assetRefs[0])).size).toBeGreaterThanOrEqual(5);
    // 사진 한 장이면 나누지 않는다 (같은 사진을 잘라 붙이지 않는다)
    expect(build('cinematic-reveal', KINDS[9]!, '9:16', 20).snapshot.scenes).toHaveLength(3);
  });

  it('old Technical Showcase projects rebuild with a real part group highlighted when the model is known, and ask for one when it is not', () => {
    const k = KINDS[0]!;
    const r = build('technical-showcase-light', k, '16:9', 20);
    const sc = sortedScenes(r.snapshot.scenes).at(-1)!; const a = sc.animationTracks.find((x) => x.kind === 'highlight')!;
    expect(a.targetIds.length).toBeGreaterThan(0);
    expect(r.notes).not.toContain('pick-highlight-part');
    const mid = evaluate(r.snapshot, sc.startFrame + Math.floor(sc.durationFrames / 2), { models: { model: k.model! } })!;
    expect(mid.model!.highlight!.ids.length).toBeGreaterThan(0);
    const blind = build('technical-showcase-light', { ...k, model: null }, '16:9', 20);
    expect(blind.notes).toContain('pick-highlight-part');
  });

  it('small detail groups pad by their own size, so the detail fills the frame', () => {
    // 원점이 한 곳에 모인 작은 묶음 (Gingerbread의 Lorry: 7개, 원점 11mm 안) — 예전 12mm 여백은 상자를 세 배로 키웠다
    const s = build('hero-reveal', KINDS[0]!, '16:9', 20).snapshot;
    for (const sc of s.scenes.filter((x) => x.cameraTrack.preset === 'focus')) {
      const b = sc.cameraTrack.options.focus!.box; const ids = new Set(sc.cameraTrack.options.focus!.targetIds);
      const ps = KINDS[0]!.model!.instances.filter((i) => ids.has(`submodel:${i.submodel}`)).map((i) => i.transform!.slice(12, 15));
      const span = Math.hypot(...[0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!)) - Math.min(...ps.map((p) => p[a]!))));
      const pad = b.max[0] - Math.max(...ps.map((p) => p[0]!));
      expect(pad, sc.name).toBeLessThanOrEqual(Math.max(4, span * 0.25) + 1e-6);
    }
  });

  it('a director recipe shorter than its cuts still gives every cut one second', () => {
    for (const [slug, tour] of [...TOURS.map((x) => ['hero-reveal', x] as const), ['hero-reveal', undefined] as const, ['assembly-preview', undefined] as const]) {
      const s = build(slug, KINDS[0]!, '9:16', 3, { tour }).snapshot;
      const v = validateSnapshot(s);
      expect(v.ok, slug).toBe(true);
      expect(s.scenes.every((sc) => sc.durationFrames >= FPS), slug).toBe(true);
    }
  });

  it('switching to a director template on a very short project stays valid', () => {
    const s = build('cinematic-reveal', KINDS[0]!, '1:1', 3).snapshot;
    for (const to of SLUGS) expect(validateSnapshot(applyTemplate(s, to, 'keep-content', { model: KINDS[0]!.model }).snapshot).ok, to).toBe(true);
  });

  it('the fixtures are what they say (sanity)', () => {
    expect(stepsOf(gridModel())).toBe(true);
    expect(cameraPresetKeyframes('orbit', KINDS[7]!.model!.bounds, '9:16', 30, { fill: 0.8 }).every((k) => finite(k.value))).toBe(true);
  });
});
