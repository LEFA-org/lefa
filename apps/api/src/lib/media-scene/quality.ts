// 영상 품질 점검과 자동 고침 (계획 3.4 · 문서 8장): 규칙마다 항목(고칠 것 rework · 권고 advice), 점수(판단할 수 있는 규칙만), 되돌릴 수 있는 고침.
// 순수 — 내보내기 화면 · 편집기 · 로더가 같이 쓴다. 아무것도 저장하지 않는다 (그때그때 계산). 점수와 항목은 내보내기를 막지 않는다 (막는 것은 media-export/checks 그대로).
// 화면 문구는 영어 키 + params (media-export/copy와 같은 규칙) — 웹은 t(item.title, item.params). 숫자는 media-direction-config CHECK_CONFIG (TBD)
import { CHECK_CONFIG } from '../media-direction-config';
import { MEDIA_CONFIG, type MediaBackground } from '../media-config';
import { safeText, type CopyParams } from '../media-export/copy';
import { outsideEdges } from '../media-export/checks';
import { boxInView } from './camera';
import { P3_CONFIG } from '../media-physical-p3-config';
import { captionLines, partsChips, techniqueOf } from './photo-p3';
import { aimsAtDetail } from './camera-path';
import { BRAND_HANDLE_TRACK, CTA_TRACK, isCallToAction, staleLinkIn, yieldedLinks } from './ending';
import { sampleFrames, textModelOverlaps, type TextModelOverlap } from './composition';
import { lightingAt } from './light-keys';
import { evaluate, modelInfoOf, showcaseShotsOf, steeredScene, type EvalContext, type ModelInfo } from './evaluate';
import { followsAssembly } from './showcase-follow';
import { loopSeamIn } from './loop';
import { isLoopTemplate, skippedChecksOf } from './templates';
import { setSceneDuration, trimClip, updateClip, updateScene, type OpResult } from './ops';
import { reflowSnapshot, setAspectBox } from './reflow';
import { SCENE_LIMITS, maxTotalFrames, sortedScenes, type Bounds, type Box, type Clip, type MediaAspect, type ProjectSnapshot, type Scene, type TextStyle, type Track } from './schema';
import { TEXT_STYLE_CONFIG } from '../media-text-style-config';
import { defaultFormat, resolveText, safeZoneEdges, safeZoneRect, sizedWork, type SafeEdge, type TextFormatter } from './text';
import { boxLines, clampToSafe, resizeTextBox } from './text-edit';
import { estimateTextWidth } from './text-measure';
import { wrapText } from '../media-export/render-plan';
import { photoWarnings, showWholePhoto, zoomOutPhoto, type PhotoDims } from './photo-edit';

export const QUALITY_RULES = [
  'model_clipped', 'blank_frame', 'text_safe_zone', 'text_size', 'text_reading_time', 'text_contrast',
  'ending', 'rhythm', 'lighting_jump', 'unverified_claim', 'music_rights',
  /** 제목이 제목 상자보다 길어 끝이 …로 잘린다 (편집기 D5 결정 7 — 제목 자리는 두 줄까지) */
  'title_long',
  /** 루프(Infinite Loop)의 끝 프레임이 첫 프레임으로 이어지지 않는다 — 루프 템플릿에서만 점검한다 (템플릿 개편 S4) */
  'loop_seam',
  /** 사진 편집 (PRD v3.1 R03): 고른 영역이 잘린다 · 저해상도 사진을 크게 늘린다 — 크기를 아는 사진 장면이 있을 때만. 점수에는 넣지 않는다 */
  'photo_cut', 'photo_blurry',
] as const;
export type QualityRule = (typeof QUALITY_RULES)[number];
export const QUALITY_CATEGORIES = ['visibility', 'delivery', 'composition', 'editing', 'mobile', 'cta'] as const;
export type QualityCategory = (typeof QUALITY_CATEGORIES)[number];
/** 문서 8장 배점표의 칸 (화면 이름) */
export const CATEGORY_LABEL: Record<QualityCategory, string> = {
  visibility: 'Model visibility', delivery: 'Clear message', composition: 'Composition and light', editing: 'Editing and motion', mobile: 'Small-screen legibility', cta: 'Call to action and ending',
};
/** 규칙 → 배점 칸. 음악 권리는 문서의 "즉시 재작업" 목록이지만 배점표에는 없다 — 점수에 넣지 않는다 */
export const RULE_CATEGORY: Record<QualityRule, QualityCategory | null> = {
  model_clipped: 'visibility', blank_frame: 'visibility',
  unverified_claim: 'delivery', text_reading_time: 'delivery',
  text_contrast: 'composition', lighting_jump: 'composition',
  rhythm: 'editing',
  text_safe_zone: 'mobile', text_size: 'mobile', title_long: 'mobile',
  ending: 'cta',
  loop_seam: 'editing',
  music_rights: null,
  photo_cut: null, photo_blurry: null,
};

/** 되돌릴 수 있는 고침 (applyQualityFix). 편집기는 결과를 replace 한 번으로 넣는다 — 되돌리기 한 단계 */
export type QualityFix =
  | { kind: 'clamp_text'; clipId: string }
  | { kind: 'fit_model'; sceneId: string }
  | { kind: 'lengthen_text'; clipId: string; endFrame: number }
  | { kind: 'raise_text_size'; clipId: string; size: number }
  | { kind: 'lengthen_scene'; sceneId: string; durationFrames: number }
  | { kind: 'photo_show_all'; sceneId: string }
  | { kind: 'photo_zoom_out'; sceneId: string; assetId: string };
export type QualitySeverity = 'rework' | 'advice';
export type QualityItem = {
  /** '<rule>:<대상 id>' — 같은 스냅샷이면 늘 같다 */
  id: string; rule: QualityRule; severity: QualitySeverity;
  title: string; detail: string; params: CopyParams;
  fix?: QualityFix;
  /** 고치러 갈 곳 (클립 · 장면 id) · 문제가 보이는 프레임 (전역) */
  targetId?: string; frame?: number;
};
/** 브라우저가 실제로 그린 저해상도 프레임 하나의 결과 (lib/media/frame-check). edges = 모델 픽셀이 닿은 가장자리 (모델이 없는 프레임이면 null) */
export type FrameSample = { frame: number; sceneId: string; blank: boolean; edges: Edge[] | null };
export type Edge = 'top' | 'right' | 'bottom' | 'left';
export type QualityInput = {
  /** 프로젝트 스냅샷 (그대로 — 비율은 aspect로 다시 놓아 본다) */
  snapshot: ProjectSnapshot;
  aspect: MediaAspect;
  /** 프로젝트 모델 상자. 모르면 null — 잘림 · 겹침은 "확인 못 함" */
  bounds: Bounds | null;
  /** 내보내기 화면의 음악 확인 상자 (저장하지 않는다) */
  rightsConfirmed?: boolean;
  /** 표본 프레임 결과. 없으면(아직 · 이 브라우저에서 못 함) 빈 프레임은 "확인 못 함" */
  samples?: FrameSample[] | null;
  format?: TextFormatter;
  /** 글 넓이 (px) — 브라우저는 캔버스 measureText를 넘길 수 있다. 없으면 글꼴 표로 어림한다 (./text-measure, 템플릿이 제목 줄 수를 정할 때와 같다) */
  measure?: (text: string, px: number, weight: number) => number;
  /** 모델 자산 id → 모델 정보 (루프 이음새가 움직이는 부품까지 잴 때). 없으면 bounds로 카메라만 잰다 */
  models?: Record<string, ModelInfo>;
  /** 사진 자산 id → 원본 크기. 있으면 잘림 · 흐려짐을 본다 */
  photos?: PhotoDims;
};
export type CategoryScore = { id: QualityCategory; weight: number; points: number; checked: boolean };
export type QualityScore = { points: number; possible: number; total: number; categories: CategoryScore[] };
export type QualityReport = { items: QualityItem[]; checked: QualityRule[]; notChecked: QualityRule[]; score: QualityScore };

const C = CHECK_CONFIG;
const r1 = (n: number) => Math.round(n * 10) / 10;
const sec = (frames: number, fps: number) => r1(frames / fps);
const labelOf = (t: Track) => safeText(t.name ?? '', 40);
const withLabel = (label: string, withIt: string, without: string) => (label ? withIt : without);
const sceneEnd = (sc: Scene) => sc.startFrame + sc.durationFrames;
const overlapsScene = (c: Pick<Clip, 'startFrame' | 'durationFrames'>, sc: Scene) => c.startFrame < sceneEnd(sc) && c.startFrame + c.durationFrames > sc.startFrame;
/** 안전영역 밖인지 — "Before you export"와 같은 함수 (media-export/checks outsideEdges) */
const outside = (b: Box, aspect: MediaAspect) => outsideEdges({ x: b.x, y: b.y, width: b.w, height: b.h }, aspect).length > 0;

/** 보이는 글자 클립 (숨긴 트랙 · 상자 없는 것 · 데이터가 없어 숨는 것 · 라벨은 빼고) — 비율로 다시 놓은 view에서 */
function visibleTexts(view: ProjectSnapshot, bounds: Bounds | null, format: TextFormatter) {
  const work = sizedWork(view.work, bounds); const yielded = yieldedLinks(view);
  return view.tracks.flatMap((t) => (t.type !== 'text' || t.hidden ? [] : t.clips.flatMap((c) => {
    if (!c.box || !c.text || c.targetIds.length || c.text.binding === 'build-progress' || yielded.has(c.id)) return [];
    const text = resolveText(c.text, work, { assembled: null }, format);
    return text === null ? [] : [{ track: t, clip: c, box: c.box, text }];
  })));
}

// ── 색 ──
/** 배경 프리셋의 색 (web lib/media/labels BACKGROUNDS와 같은 값 — 테스트가 맞춰 본다). 투명은 영상에서 studio_light로 그린다 */
export const BACKGROUND_STOPS: Record<MediaBackground, string[]> = {
  studio_light: ['#fbfaf7', '#e2ded6'], studio_dark: ['#34343a', '#0c0c0e'], warm_paper: ['#f1e8d6'],
  brick_red: ['#cf3a2c', '#8e1d16'], sky: ['#eef4fb', '#b8cbe4'], sunny: ['#ffd45c', '#fff1cc'], transparent: ['#fbfaf7', '#e2ded6'],
};
export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return null;
  const h = m[1]!.length === 3 ? m[1]!.split('').map((x) => x + x).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
/** WCAG 상대 휘도 (0..1) */
export function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 명암비 (1..21) */
export function contrastRatio(a: string, b: string): number | null {
  const x = parseHex(a), y = parseHex(b); if (!x || !y) return null;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
const backgroundLuminance = (bg: MediaBackground) => { const s = BACKGROUND_STOPS[bg]; return s.reduce((n, h) => n + luminance(parseHex(h)!), 0) / s.length; };

// ── 읽는 시간 · 확인되지 않은 수치 ──
const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯ｦ-ﾟ]/g;
/** 읽는 데 드는 초: baseSeconds + 낱말 / wordsPerSecond + 한중일 글자 / cjkCharsPerSecond */
export function readingSeconds(text: string): number {
  const cjk = (text.match(CJK) ?? []).length;
  const words = text.replace(CJK, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return C.reading.baseSeconds + words / C.reading.wordsPerSecond + cjk / C.reading.cjkCharsPerSecond;
}
const PARTS_WORDS = /^(parts?|pieces?|pcs|bricks?|elements?|부품|피스|개|パーツ|ピース|個)$/i;
const SIZE_WORDS = /^(cm|mm|m|in|inch(es)?|studs?|스터드|センチ)$/i;
/** 숫자 + 단위 · 주장 낱말 (문서 3장: 부품 수 · 크기 · 판매량 · 수상 · 리뷰). 숫자 뒤 한 낱말 */
const CLAIM = /(\d[\d,.]*)\s*(%|k\b|parts?|pieces?|pcs|bricks?|elements?|cm|mm|m\b|in\b|inch(?:es)?|studs?|sold|copies|units|awards?|reviews?|stars?|ratings?|likes|views|downloads|부품|피스|개|판매|리뷰|수상|별점|パーツ|ピース|個|販売|レビュー|受賞)/giu;
/** 맞춤 글자 속의 확인되지 않은 수치: 작품 정보(부품 수 · 크기)와 같은 수가 아니면 그 조각들 */
export function unverifiedClaims(text: string, work: ProjectSnapshot['work']): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CLAIM)) {
    const n = Number(m[1]!.replace(/,/g, '')); const word = m[2]!.toLowerCase();
    if (PARTS_WORDS.test(word) && work.partCount != null && n === work.partCount) continue;
    if (SIZE_WORDS.test(word) && work.dimensions && [work.dimensions.length, work.dimensions.width, work.dimensions.height].some((v) => Math.abs(v - n) < 0.05)) continue;
    out.push(m[0].trim());
  }
  return out;
}
/** 행동을 부르는 글자 (엔딩의 CTA 개수) — 주소 줄이 물러날지와 같은 판단이라 ./ending에 있다 */
export { isCallToAction };

/**
 * 작품 정보와 어긋나는 수치 (계획 3.5 "검증된 값만"): 사람이 쓴 글(제목 · 맞춤 글)이 부품 수 · 크기를 말하는데 작품 정보의 값과 다르면 그 조각과 실제 값.
 * 부품 수는 알 때만, 크기는 같은 단위일 때만 (작품 정보에 없는 수치는 unverifiedClaims가 본다)
 */
export function claimConflicts(text: string, work: ProjectSnapshot['work']): { claim: string; kind: 'parts' | 'size'; value: string }[] {
  const out: { claim: string; kind: 'parts' | 'size'; value: string }[] = [];
  for (const m of text.matchAll(CLAIM)) {
    const n = Number(m[1]!.replace(/,/g, '')); const word = m[2]!.toLowerCase();
    if (!Number.isFinite(n)) continue;
    if (PARTS_WORDS.test(word) && work.partCount != null && work.partCount > 0 && n !== work.partCount) out.push({ claim: m[0].trim(), kind: 'parts', value: work.partCount.toLocaleString('en-US') });
    const d = work.dimensions;
    if (SIZE_WORDS.test(word) && d && d.length > 0 && sameUnit(word, d.unit) && ![d.length, d.width, d.height].some((v) => Math.abs(v - n) < 0.05)) {
      out.push({ claim: m[0].trim(), kind: 'size', value: `${d.length} × ${d.width} × ${d.height} ${d.unit}` });
    }
  }
  return out;
}
const UNIT_WORDS: Record<string, RegExp> = { cm: /^(cm|センチ)$/i, mm: /^mm$/i, in: /^(in|inch(es)?)$/i, studs: /^(studs?|스터드)$/i };
const sameUnit = (word: string, unit: string) => !!UNIT_WORDS[unit]?.test(word);

// ── 표본 프레임 (브라우저) ──
/**
 * 브라우저가 그릴 표본 프레임: 장면마다 가운데 하나, 가장 짧은 장면은 처음 · 가운데 · 끝. 최대 max장 (넘으면 고르게 덜어 낸다). skip = 그리지 않을 장면 (영상 장면)
 */
export function sampleFramePlan(s: ProjectSnapshot, max: number = C.sample.maxFrames, skip: (sc: Scene) => boolean = () => false): { frame: number; sceneId: string }[] {
  const scenes = sortedScenes(s.scenes).filter((sc) => !skip(sc));
  if (!scenes.length || max < 1) return [];
  const shortest = scenes.reduce((a, b) => (b.durationFrames < a.durationFrames ? b : a));
  const mid = (sc: Scene) => sc.startFrame + Math.floor((sc.durationFrames - 1) / 2);
  const want = new Map<number, string>();
  for (const sc of scenes) want.set(mid(sc), sc.id);
  for (const f of [shortest.startFrame, sceneEnd(shortest) - 1]) want.set(f, shortest.id);
  let list = [...want].sort((a, b) => a[0] - b[0]).map(([frame, sceneId]) => ({ frame, sceneId }));
  if (list.length > max) list = Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / Math.max(1, max - 1))]!);
  return [...new Map(list.map((x) => [x.frame, x])).values()];
}
/** RGBA 픽셀이 모두 같은 색인지 (차이 tolerance 이하 — 투명도 포함) */
export function isBlankPixels(rgba: ArrayLike<number>, tolerance: number = C.sample.blankTolerance): boolean {
  if (rgba.length < 4) return true;
  const r = rgba[0]!, g = rgba[1]!, b = rgba[2]!, a = rgba[3]!;
  for (let i = 4; i < rgba.length; i += 4) {
    // 완전히 투명한 픽셀끼리는 색이 달라도 같다
    if (a === 0 && rgba[i + 3] === 0) continue;
    if (Math.abs(rgba[i]! - r) > tolerance || Math.abs(rgba[i + 1]! - g) > tolerance || Math.abs(rgba[i + 2]! - b) > tolerance || Math.abs(rgba[i + 3]! - a) > tolerance) return false;
  }
  return true;
}
/** 3D 캔버스(배경 없이 그린 모델)의 알파에서 모델이 닿은 가장자리. 모델 픽셀이 하나도 없으면 null */
export function modelEdges(rgba: ArrayLike<number>, width: number, height: number, alphaMin: number = C.sample.alphaMin): Edge[] | null {
  const on = (x: number, y: number) => rgba[(y * width + x) * 4 + 3]! >= alphaMin;
  let any = false;
  for (let i = 3; i < rgba.length && !any; i += 4) if (rgba[i]! >= alphaMin) any = true;
  if (!any) return null;
  const out: Edge[] = [];
  const row = (y: number) => { for (let x = 0; x < width; x++) if (on(x, y)) return true; return false; };
  const col = (x: number) => { for (let y = 0; y < height; y++) if (on(x, y)) return true; return false; };
  if (row(0)) out.push('top');
  if (col(width - 1)) out.push('right');
  if (row(height - 1)) out.push('bottom');
  if (col(0)) out.push('left');
  return out;
}

// ── 규칙 ──
type Ctx = { s: ProjectSnapshot; view: ProjectSnapshot; aspect: MediaAspect; bounds: Bounds | null; format: TextFormatter; scenes: Scene[]; overlaps: TextModelOverlap[] | null; texts: ReturnType<typeof visibleTexts> };
const sceneNo = (c: Ctx, sceneId: string) => c.scenes.findIndex((x) => x.id === sceneId) + 1;
const modelScenes = (c: Ctx) => c.scenes.filter((sc) => sc.kind === 'model' && sc.assetRefs[0]);
/** 전체 모델 컷인지 — 지금의 프리셋 · 키프레임 장면은 모두 전체 모델을 본다 (디테일 컷 프리셋이 생기면 여기서 뺀다) */
/** 디테일 컷(focus)은 일부러 부품 묶음에 다가가므로 모델 전체가 화면 안일 필요가 없다 */
/**
 * 모델 전체를 담는 컷 (디테일 focus가 아닌 모델 장면). 카메라 경로(Quick "Camera path")가 있으면 실제로 도는 카메라로 —
 * 스냅샷 · 모델 상자를 주면 평가와 같은 판정(evaluate steeredScene: 끝 칸이 꺼졌거나 · 없거나 · 모델 안 · 화면 밖이면 Auto), 스냅샷만이면 칸 상태까지 (camera-path aimsAtDetail)
 */
export const isFullModelShot = (sc: Scene, s?: ProjectSnapshot, bounds?: Bounds | null) => {
  if (sc.kind !== 'model') return false;
  // Build Story · Diorama의 Build 장면은 서브어셈블리에 일부러 다가가는 컷이다 (디테일 focus처럼 모델 전체가 늘 화면 안일 필요는 없다 — 놓인 부품이 잘리지 않는 것은 build-follow가 지킨다)
  if ((sc.cameraTrack.options.stepZoom ?? 0) > 0) return false;
  // 쇼케이스의 Build 장면도 지금 조립되는 부품에 다가가는 컷이다 (showcase-follow) — 아직 놓이지 않은 부품은 보이지 않으니 모델 전체가 늘 화면 안일 필요가 없다. 조립되는 부품이 구도 안인 것은 테스트(media-showcase-follow)가 지킨다
  if (s && bounds && followsAssembly(s.templateSlug, sc) && showcaseShotsOf(s, sc, bounds)) return false;
  // Quick "Camera" 시점(D10)이 도는 컷: 어느 쪽이든 디테일을 고르면 디테일 컷
  const path = sc.cameraTrack.options.path;
  if (s && bounds && path && (path.start || path.end) && !sc.cameraTrack.keyframes.length && !steeredScene(s, sc, bounds).problem) return !path.start?.detail && !path.end?.detail;
  return s && bounds && path ? steeredScene(s, sc, bounds).scene.cameraTrack.preset !== 'focus' : !aimsAtDetail(sc, s);
};

/** 장면의 표본 프레임에서 모델 상자 전체가 화면 안인지. 처음으로 나간 프레임 (전역), 없으면 null */
function firstClippedFrame(view: ProjectSnapshot, sc: Scene, bounds: Bounds): number | null {
  const ctx: EvalContext = { models: { [sc.assetRefs[0]!]: modelInfoOf(bounds, []) } };
  for (const lf of sampleFrames(sc.durationFrames, C.clipSamplesPerScene)) {
    const fs = evaluate(view, sc.startFrame + lf, ctx);
    if (fs?.camera && !boxInView(fs.camera, bounds, view.aspect, fs.camera.near).inView) return fs.frame;
  }
  return null;
}

function clippedItems(c: Ctx, samples: FrameSample[] | null | undefined): QualityItem[] {
  const out = new Map<string, QualityItem>();
  const item = (sc: Scene, frame: number): QualityItem => ({
    id: `model_clipped:${sc.id}`, rule: 'model_clipped', severity: 'rework', targetId: sc.id, frame,
    title: 'The model is cut off in scene {n}', detail: 'Part of the model leaves the frame in a full-model shot. Move the camera back so all of it shows.',
    params: { n: sceneNo(c, sc.id) }, fix: { kind: 'fit_model', sceneId: sc.id },
  });
  if (c.bounds) for (const sc of modelScenes(c)) {
    if (!isFullModelShot(sc, c.view, c.bounds)) continue;
    const f = firstClippedFrame(c.view, sc, c.bounds);
    if (f !== null) out.set(sc.id, item(sc, f));
  }
  // 진짜 픽셀: 부품이 움직이는 동안(조립은 밖에서 들어오고 분해는 밖으로 나간다)의 프레임은 연출이라 보지 않는다
  const moving = (sc: Scene, frame: number) => sc.animationTracks.some((a) => a.kind !== 'highlight' && frame - sc.startFrame >= a.startFrame && frame - sc.startFrame < a.startFrame + a.durationFrames);
  for (const x of samples ?? []) {
    const sc = c.scenes.find((y) => y.id === x.sceneId);
    if (sc && isFullModelShot(sc, c.view, c.bounds) && x.edges?.length && !out.has(sc.id) && !moving(sc, x.frame)) out.set(sc.id, item(sc, x.frame));
  }
  return [...out.values()];
}

function blankItems(c: Ctx, samples: FrameSample[]): QualityItem[] {
  const seen = new Set<string>();
  return samples.filter((x) => x.blank && !seen.has(x.sceneId) && seen.add(x.sceneId)).map((x) => ({
    id: `blank_frame:${x.sceneId}`, rule: 'blank_frame' as const, severity: 'rework' as const, targetId: x.sceneId, frame: x.frame,
    title: 'A frame in scene {n} is empty', detail: 'At {time} s the picture is a single colour. Add the model, a photo or text, or shorten the scene.',
    params: { n: sceneNo(c, x.sceneId), time: sec(x.frame, c.s.fps) },
  }));
}

function safeZoneItems(c: Pick<Ctx, 'texts' | 'aspect'>): QualityItem[] {
  return c.texts.filter((x) => outside(x.box, c.aspect)).map((x): QualityItem => {
    const label = labelOf(x.track);
    // 안전영역은 안내일 뿐 (슬라이스 TM — 사람이 일부러 밖에 둘 수 있다): 고칠 것(rework)이 아니라 권하는 것. 고침(Move up · Move in)은 그대로
    return { id: `text_safe_zone:${x.clip.id}`, rule: 'text_safe_zone' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: withLabel(label, '{label} is outside the safe zone', 'Text is outside the safe zone'), detail: 'Some apps crop the edges of the picture.',
      params: label ? { label } : {}, fix: { kind: 'clamp_text' as const, clipId: x.clip.id } };
  });
}

/** 안전영역 밖인 글자 하나: 점검 항목(고침 포함) · 글자의 종류(제목 · 엔딩 문구 …) · 넘는 쪽 */
export type SafeZoneHit = { item: QualityItem; what: 'title' | 'closing' | 'other'; edges: SafeEdge[] };
/**
 * 이 프레임에서 보이는데 안전영역 밖인 글자 (Quick 미리보기의 "Move up" 띠). 품질 점검의 text_safe_zone과 같은 판단 · 같은 고침(clamp_text)이다 —
 * 점검 전체(모델 겹침 · 빈 프레임 …)를 돌리지 않으려고 이 한 규칙만 구한다
 */
export function safeZoneHitsAt(snapshot: ProjectSnapshot, aspect: MediaAspect, frame: number, format: TextFormatter = defaultFormat): SafeZoneHit[] {
  const texts = visibleTexts(reflowSnapshot(snapshot, aspect), null, format).filter((x) => x.clip.startFrame <= frame && frame < x.clip.startFrame + x.clip.durationFrames);
  const items = safeZoneItems({ texts, aspect });
  return items.flatMap((item) => {
    const x = texts.find((t) => t.clip.id === item.targetId); if (!x) return [];
    return [{ item, edges: safeZoneEdges(aspect, x.box), what: x.clip.text?.binding === 'title' ? 'title' as const : x.track.id === CTA_TRACK ? 'closing' as const : 'other' as const }];
  });
}

function sizeItems(c: Ctx): QualityItem[] {
  const safe = safeZoneRect(c.aspect);
  return c.texts.flatMap((x) => {
    const size = x.clip.textStyle?.size; if (!size) return [];
    const headline = x.clip.text?.binding === 'title';
    const min = headline ? C.textSize.headline : C.textSize.secondary;
    if (size >= min) return [];
    const label = labelOf(x.track); const params: CopyParams = { min, size, ...(label ? { label } : {}) };
    // 고침: 최소 크기로 — 줄 수는 그대로 두고 커진 상자가 안전영역에 들어갈 때만
    const grown = resizeTextBox(c.aspect, x.box, size, min);
    const fits = grown.h <= safe.h + 1e-9 && !outside(grown, c.aspect);
    return [{ id: `text_size:${x.clip.id}`, rule: 'text_size' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: withLabel(label, '{label} is too small to read on a small screen', 'Text is too small to read on a small screen'),
      detail: headline ? 'Headlines need at least {min} px at 1080 px. This one is {size} px.' : 'Text needs at least {min} px at 1080 px. This one is {size} px.',
      params, ...(fits ? { fix: { kind: 'raise_text_size' as const, clipId: x.clip.id, size: min } } : {}) }];
  });
}

/**
 * 긴 제목 (결정 7): 작품 이름이 제목 상자에 다 들어가지 않으면 그리는 쪽(wrapText)이 마지막 줄 끝을 …로 자른다. 템플릿 제목 자리는 두 줄이라
 * 세 줄 이상이 필요할 때 나온다. 글자를 줄이는 고침은 없다 (결정 7 — 같은 크기) — 이름을 줄이라고 권한다
 */
function titleLongItems(c: Ctx, measure: (text: string, px: number, weight: number) => number): QualityItem[] {
  const [w, h] = MEDIA_CONFIG.image.size[c.aspect];
  return c.texts.flatMap((x) => {
    const st = x.clip.textStyle;
    if (x.clip.text?.binding !== 'title' || !st) return [];
    const px = (st.size * Math.min(w, h)) / 1080;
    const inner = x.box.w * w - (st.background ? 2 * TEXT_STYLE_CONFIG.background.padX * px : 0); // 배경 상자가 있으면 글자는 양옆 안쪽에 놓인다 (text-look layoutText)
    const need = wrapText(x.text, inner, (t) => measure(t, px, st.weight), Number.MAX_SAFE_INTEGER).length;
    const have = boxLines(c.aspect, x.box, st.size);
    if (need <= have) return [];
    return [{ id: `title_long:${x.clip.id}`, rule: 'title_long' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: 'Your title is long and will be cut', detail: 'It needs {need} lines and the title has room for {have}, so the end is replaced with “…”. Use a shorter work name to show all of it.',
      params: { need, have } }];
  });
}

/**
 * Technique Tutorial · Photo carousel (실물 창작자 P3): 단계 설명이 그림에서 2줄을 넘어 …로 잘리거나, 부품이 칩 4개를 넘어 그림에서 빠진다. 권고 (막지 않는다 · 고치기는 편집으로 이동만).
 * 글자 수만이 아니라 글꼴 넓이로 잰 줄 수 — 호출한 비율의 상자 폭으로 (보이는 비율을 따른다)
 */
function techniqueItems(c: Ctx): QualityItem[] {
  const t = techniqueOf(c.s); if (!t) return [];
  const out: QualityItem[] = [];
  t.steps.forEach((st, i) => {
    const n = i + 1; const sc = t.stepScenes[i]!;
    if (st.caption.trim() && captionLines(c.aspect, st.caption) > P3_CONFIG.caption.lines) {
      out.push({ id: `title_long:step-${n}-cap`, rule: 'title_long', severity: 'advice', targetId: `${st.id}-cap`, frame: sc.startFrame,
        title: 'The caption in step {n} is cut', detail: 'The picture shows two lines. Shorten it to {max} characters or fewer.', params: { n, max: P3_CONFIG.caption.maxChars } });
    }
    if (partsChips(st.parts).over > 0) {
      out.push({ id: `title_long:step-${n}-parts`, rule: 'title_long', severity: 'advice', targetId: `${st.id}-src`, frame: sc.startFrame,
        title: 'Step {n} lists more parts than fit', detail: 'Only the first {max} appear in the picture.', params: { n, max: P3_CONFIG.parts.maxChips } });
    }
  });
  return out;
}

/** 글자가 늘어날 수 있는 끝: 그 글자가 시작하는 장면의 끝, 같은 트랙의 다음 클립, 영상 끝 중 가까운 것 */
function roomEnd(c: Ctx, track: Track, clip: Clip): number {
  const sc = c.scenes.find((x) => clip.startFrame >= x.startFrame && clip.startFrame < sceneEnd(x));
  const next = track.clips.filter((y) => y.id !== clip.id && y.startFrame >= clip.startFrame + clip.durationFrames).reduce((m, y) => Math.min(m, y.startFrame), Infinity);
  return Math.min(sc ? sceneEnd(sc) : c.s.durationFrames, next, c.s.durationFrames);
}

function readingItems(c: Ctx): QualityItem[] {
  // 시간은 프로젝트 스냅샷의 클립 (비율과 상관없다)
  const own = new Map(c.s.tracks.flatMap((t) => t.clips.map((cl) => [cl.id, t] as const)));
  return c.texts.flatMap((x) => {
    const need = readingSeconds(x.text); const have = x.clip.durationFrames / c.s.fps;
    if (have + 1e-9 >= need) return [];
    const label = labelOf(x.track); const params: CopyParams = { need: r1(need), have: r1(have), ...(label ? { label } : {}) };
    const track = own.get(x.clip.id)!; const clip = track.clips.find((y) => y.id === x.clip.id)!;
    const endFrame = clip.startFrame + Math.ceil(need * c.s.fps - 1e-9);
    const fix = !track.locked && !clip.locked && endFrame <= roomEnd(c, track, clip) ? { fix: { kind: 'lengthen_text' as const, clipId: clip.id, endFrame } } : {};
    return [{ id: `text_reading_time:${x.clip.id}`, rule: 'text_reading_time' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: withLabel(label, '{label} is on screen too briefly', 'Text is on screen too briefly'), detail: 'It needs about {need} s to read and shows for {have} s.', params, ...fix }];
  });
}

/** 글자 뒤에 깔리는 색 (장면 배경 말고): 거의 불투명한 배경 상자 → 그 색, 아니면 충분히 굵은 외곽선 → 그 색, 없으면 null */
export function textBackdrop(st: TextStyle): string | null {
  if (st.background && st.background.opacity >= TEXT_STYLE_CONFIG.backdropOpacityMin) return st.background.color;
  if (st.stroke && st.stroke.width >= TEXT_STYLE_CONFIG.strokeContrastMin) return st.stroke.color;
  return null;
}

function contrastItems(c: Ctx): QualityItem[] {
  const covered = new Set((c.overlaps ?? []).map((o) => o.clipId));
  return c.texts.flatMap((x) => {
    const color = x.clip.textStyle?.color; if (!color) return [];
    // 글자 뒤가 장면 배경이 아닐 때 (슬라이스 C): 거의 불투명한 배경 상자가 있으면 그 상자 색과, 없고 외곽선이 충분히 굵으면 외곽선 색과 견준다
    const back = textBackdrop(x.clip.textStyle!);
    let worst: number | null = null;
    if (back) worst = contrastRatio(color, back);
    else {
      if (covered.has(x.clip.id)) return []; // 모델 위의 글자는 배경을 모른다
      for (const sc of c.scenes) {
        if (!overlapsScene(x.clip, sc) || sc.kind === 'media' || sc.environment.background === 'transparent') continue; // 사진 · 투명 배경은 모른다
        for (const stop of BACKGROUND_STOPS[sc.environment.background]) { const r = contrastRatio(color, stop); if (r !== null && (worst === null || r < worst)) worst = r; }
      }
    }
    const size = x.clip.textStyle?.size ?? 0; const min = size >= C.contrast.largeSize ? C.contrast.large : C.contrast.normal;
    if (worst === null || worst >= min) return [];
    const label = labelOf(x.track);
    return [{ id: `text_contrast:${x.clip.id}`, rule: 'text_contrast' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: withLabel(label, '{label} is hard to read on this background', 'Text is hard to read on this background'),
      detail: 'The contrast is {ratio}:1. Aim for at least {min}:1, or pick another text colour.', params: { ratio: r1(worst), min, ...(label ? { label } : {}) } }];
  });
}

function endingItems(c: Ctx): QualityItem[] {
  const last = c.scenes[c.scenes.length - 1]; if (!last) return [];
  const out: QualityItem[] = [];
  const min = Math.round(C.ending.minSeconds * c.s.fps);
  if (last.durationFrames < min) {
    const room = c.s.durationFrames - last.durationFrames + min <= maxTotalFrames(c.s.fps, c.s.templateSlug);
    out.push({ id: `ending:length`, rule: 'ending', severity: 'advice', targetId: last.id, frame: last.startFrame,
      title: 'The ending is too short', detail: 'The last scene lasts {have} s. Give it at least {min} s so people have time to act.', params: { have: sec(last.durationFrames, c.s.fps), min: C.ending.minSeconds },
      ...(room ? { fix: { kind: 'lengthen_scene' as const, sceneId: last.id, durationFrames: min } } : {}) });
  }
  // 작품 페이지 주소 줄(work-link)은 늘 행동 유도다. 사람이 쓴 행동 유도가 같은 때 있으면 주소 줄은 물러나 있다 (visibleTexts가 뺀다)
  const ctas = c.texts.filter((x) => overlapsScene(x.clip, last) && (x.clip.text?.binding === 'work-link' || (x.clip.text?.binding === 'custom' && x.track.id !== BRAND_HANDLE_TRACK && (isCallToAction(x.text) || x.track.id === CTA_TRACK))));
  if (ctas.length > C.ending.maxCta) {
    out.push({ id: 'ending:cta', rule: 'ending', severity: 'advice', targetId: last.id, frame: last.startFrame,
      title: 'The ending asks for too many things', detail: 'The last scene has {n} calls to action. Keep one.', params: { n: ctas.length } });
  }
  // 끝 글의 Lefa 작품 주소가 더는 공개 작품을 열지 않는다 (공개를 내림 · 작품을 지움 — 템플릿 통합 C 리뷰): 영상에 "Page not found" 링크가 박히지 않게 알린다. 막지 않는다
  const stale = c.texts.find((x) => x.track.id === CTA_TRACK && x.clip.text?.binding === 'custom' && overlapsScene(x.clip, last) && staleLinkIn(x.text, c.s.work.link));
  if (stale) {
    out.push({ id: 'ending:stale-link', rule: 'ending', severity: 'advice', targetId: stale.clip.id, frame: stale.clip.startFrame,
      title: 'The closing line links to a page that doesn’t open', detail: 'The link in your closing line no longer opens a public page. Remove it, or publish the work again.', params: {} });
  }
  return out;
}

function rhythmItems(c: Ctx): QualityItem[] {
  return c.scenes.flatMap((sc, i): QualityItem[] => {
    // 정보 컷 = 글자가 있는 장면 (조립 진행률처럼 그때그때 바뀌는 글자도 정보다)
    const s = sc.durationFrames / c.s.fps;
    const info = c.texts.some((x) => overlapsScene(x.clip, sc)) || c.view.tracks.some((t) => t.type === 'text' && !t.hidden && t.clips.some((cl) => cl.text?.binding === 'build-progress' && overlapsScene(cl, sc)));
    const n = i + 1;
    if (info && s < C.rhythm.infoMinSeconds - 1e-9) return [{ id: `rhythm:${sc.id}`, rule: 'rhythm' as const, severity: 'advice' as const, targetId: sc.id, frame: sc.startFrame,
      title: 'Scene {n} is short for its text', detail: 'Scenes with text read best at {min} s or longer. This one is {have} s.', params: { n, min: C.rhythm.infoMinSeconds, have: r1(s) } }];
    // 조립하는 장면은 쌓이는 모습이 볼거리라 길어도 권하지 않는다 (쇼케이스의 보여주기용 조립 — 순서를 말하지 않으려고 진행률 글자가 없다. 템플릿 통합 S2)
    const building = sc.animationTracks.some((a) => a.kind === 'assemble');
    if (!info && !building && i < c.scenes.length - 1 && s > C.rhythm.moodMaxSeconds + 1e-9) return [{ id: `rhythm:${sc.id}`, rule: 'rhythm' as const, severity: 'advice' as const, targetId: sc.id, frame: sc.startFrame,
      title: 'Scene {n} runs long without text', detail: 'Scenes without text work best at {max} s or shorter. This one is {have} s.', params: { n, max: C.rhythm.moodMaxSeconds, have: r1(s) } }];
    return [];
  });
}

function lightingItems(c: Ctx): QualityItem[] {
  const out: QualityItem[] = [];
  for (let i = 1; i < c.scenes.length; i++) {
    const a = c.scenes[i - 1]!, b = c.scenes[i]!;
    if (a.kind !== 'model' || b.kind !== 'model') continue; // 사진 · 영상 장면은 그 그림이 빛이다
    const bg = Math.abs(backgroundLuminance(a.environment.background) - backgroundLuminance(b.environment.background));
    // 컷 경계의 빛: 앞 장면이 끝나는 프레임의 빛 vs 이 장면이 시작하는 프레임의 빛. 장면 안에서 조명 키프레임으로 연속해 바뀌는 빛은 점프가 아니다 (키가 없으면 장면의 정적 빛 그대로)
    const ia = Math.max(0.05, lightingAt(a, a.durationFrames - 1).intensity), ib = Math.max(0.05, lightingAt(b, 0).intensity);
    if (bg <= C.lighting.maxBackgroundJump && Math.max(ia, ib) / Math.min(ia, ib) <= C.lighting.maxIntensityRatio) continue;
    out.push({ id: `lighting_jump:${b.id}`, rule: 'lighting_jump', severity: 'advice', targetId: b.id, frame: b.startFrame,
      title: 'The light changes sharply into scene {n}', detail: 'The background or light jumps between scene {from} and scene {n}. If it isn’t on purpose, match them.', params: { n: i + 1, from: i } });
  }
  return out;
}

/** 루프 이음새 (Infinite Loop): 끝 프레임 → 첫 프레임의 변화가 평소 한 프레임의 변화와 비슷한가 (media-scene/loop loopSeam). 권고만 — 막지 않는다 */
function loopItems(c: Ctx, models: Record<string, ModelInfo> | undefined): QualityItem[] {
  const r = loopSeamIn(c.view, { bounds: c.bounds, ...(models ? { models } : {}) });
  if (!r || r.ok) return [];
  return [{ id: 'loop_seam:seam', rule: 'loop_seam', severity: 'advice', frame: Math.max(0, c.s.durationFrames - 1),
    title: 'The loop shows a hitch at the seam', detail: 'The last frame jumps to the first, so the loop shows a hitch. Try Orbit, or make the move shorter.',
    params: { ratio: Number.isFinite(r.ratio) ? r1(r.ratio) : r1(r.seam / Math.max(r.step, 1e-6)), max: r.max } }];
}

function claimItems(c: Ctx): QualityItem[] {
  const work = sizedWork(c.s.work, c.bounds);
  return c.texts.flatMap((x) => {
    const binding = x.clip.text?.binding;
    // 사람이 쓴 글(맞춤 글 · 작품 이름)이 작품 정보와 다른 수치를 말하면 — 권고만 (계획 3.5)
    if (binding === 'custom' || binding === 'title') {
      const bad = claimConflicts(x.text, work)[0];
      if (bad) {
        const label = labelOf(x.track);
        return [{ id: `unverified_claim:${x.clip.id}`, rule: 'unverified_claim' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
          title: withLabel(label, '{label} doesn’t match the work’s details', 'Text doesn’t match the work’s details'),
          detail: bad.kind === 'parts' ? '“{claim}” differs from the part count in the work’s details ({value}). Use the real number, or show the part count instead.'
            : '“{claim}” differs from the size in the work’s details ({value}). Use the real size, or show the size instead.',
          params: { claim: safeText(bad.claim, 40), value: bad.value, ...(label ? { label } : {}) } }];
      }
    }
    if (binding !== 'custom') return []; // 작품 정보에 묶인 글자는 검증된 값이다
    const claims = unverifiedClaims(x.text, c.s.work); if (!claims.length) return [];
    const label = labelOf(x.track);
    return [{ id: `unverified_claim:${x.clip.id}`, rule: 'unverified_claim' as const, severity: 'advice' as const, targetId: x.clip.id, frame: x.clip.startFrame,
      title: withLabel(label, '{label} has a number we can’t check', 'Text has a number we can’t check'),
      detail: '“{claim}” isn’t in the work’s details. Only use numbers you can back up.', params: { claim: safeText(claims[0], 40), ...(label ? { label } : {}) } }];
  });
}

function musicItems(c: Ctx, confirmed: boolean): QualityItem[] {
  const present = c.s.tracks.some((t) => t.type === 'audio' && !t.hidden && t.clips.some((cl) => cl.assetId && !cl.muted && cl.audioGain > 0));
  if (!present || confirmed) return [];
  return [{ id: 'music_rights', rule: 'music_rights', severity: 'advice', title: 'Confirm the music rights',
    detail: 'Only use music you own or have permission to use. Tick the music box before you export.', params: {} }];
}

/** 사진의 잘림 · 흐려짐 (./photo-edit): 어느 장(캐러셀) · 장면인지와 고치는 방법을 함께 */
function photoItems(view: ProjectSnapshot, photos: PhotoDims): QualityItem[] {
  const slides = view.templateSlug === 'photo-carousel';
  return photoWarnings(view, photos).map((w): QualityItem => {
    const rule = w.kind === 'blurry' ? 'photo_blurry' : 'photo_cut';
    const title = w.kind === 'blurry' ? (slides ? 'Slide {n}: this photo will look blurry' : 'Scene {n}: this photo will look blurry')
      : (slides ? 'Slide {n}: part of the area you picked is cut off' : 'Scene {n}: part of the area you picked is cut off');
    const detail = w.kind === 'point' ? 'The close-up point is outside your crop. Widen the crop with “Edit photo”, or move the point.'
      : w.kind === 'cut' ? 'At {ratio}, the frame cuts into your crop. Fix shows the whole area, or crop again with “Edit photo”.'
      : w.fixable ? 'The photo is stretched to {pct}% of its real size. Fix zooms out so it stays sharper.'
      : 'The photo is stretched to {pct}% of its real size. Use a larger photo.';
    const fix: QualityFix | undefined = !w.fixable ? undefined : w.kind === 'cut' ? { kind: 'photo_show_all', sceneId: w.sceneId } : { kind: 'photo_zoom_out', sceneId: w.sceneId, assetId: w.assetId };
    const sc = view.scenes.find((x) => x.id === w.sceneId)!;
    return { id: `${rule}:${w.sceneId}:${w.assetId}`, rule, severity: 'advice', title, detail, params: { n: w.index + 1, ratio: view.aspect, pct: Math.round((w.scale ?? 1) * 100) }, ...(fix ? { fix } : {}), targetId: w.sceneId, frame: sc.startFrame };
  });
}

/** 점검 전체. 같은 입력이면 같은 결과 */
export function runQualityCheck(i: QualityInput): QualityReport {
  const s = i.snapshot; const view = reflowSnapshot(s, i.aspect); const format = i.format ?? defaultFormat;
  const scenes = sortedScenes(view.scenes);
  const hasModelScenes = scenes.some((sc) => sc.kind === 'model' && sc.assetRefs[0]);
  const overlaps = i.bounds ? textModelOverlaps(view, i.bounds, { format }) : null;
  const c: Ctx = { s, view, aspect: i.aspect, bounds: i.bounds, format, scenes, overlaps, texts: visibleTexts(view, i.bounds, format) };
  const samples = i.samples ?? null;
  // 템플릿이 끄는 규칙 (글자 · 엔딩이 없는 루프의 ending · rhythm — 템플릿 메타 checks.skip). 끄면 항목도 "점검함"도 없다 → 그 칸은 점수에서 빠진다
  const skip = new Set<QualityRule>(skippedChecksOf(s.templateSlug));
  const loop = isLoopTemplate(s.templateSlug);
  const checked = new Set<QualityRule>(['text_safe_zone', 'text_size', 'text_reading_time', 'text_contrast', 'ending', 'rhythm', 'lighting_jump', 'unverified_claim', 'music_rights', 'title_long']);
  for (const r of skip) checked.delete(r);
  if (loop && !skip.has('loop_seam')) checked.add('loop_seam');
  // 모델이 없는 프로젝트는 잘림 · 겹침이 없다 (판단할 수 있다). 모델은 있는데 상자를 모르면 확인 못 함
  if (!hasModelScenes || i.bounds) checked.add('model_clipped');
  else if (samples?.some((x) => x.edges !== null)) checked.add('model_clipped');
  if (samples) checked.add('blank_frame');
  const items: QualityItem[] = [
    ...(checked.has('model_clipped') ? clippedItems(c, samples) : []),
    ...(samples ? blankItems(c, samples) : []),
    ...safeZoneItems(c),
    ...sizeItems(c),
    ...titleLongItems(c, i.measure ?? estimateTextWidth),
    ...techniqueItems(c),
    ...readingItems(c),
    ...contrastItems(c),
    ...(skip.has('ending') ? [] : endingItems(c)),
    ...(skip.has('rhythm') ? [] : rhythmItems(c)),
    ...(checked.has('loop_seam') ? loopItems(c, i.models) : []),
    ...lightingItems(c),
    ...claimItems(c),
    ...musicItems(c, !!i.rightsConfirmed),
  ];
  const photoScenes = !!i.photos && view.scenes.some((sc) => sc.kind === 'media' && sc.assetRefs.some((id) => i.photos![id]));
  if (photoScenes) { checked.add('photo_cut'); checked.add('photo_blurry'); items.push(...photoItems(view, i.photos!)); }
  const checkedList = QUALITY_RULES.filter((r) => checked.has(r));
  // 루프 이음새는 루프 템플릿에서만 점검한다 — 다른 템플릿의 "점검 못 함" 목록에 끼지 않는다
  const notChecked = QUALITY_RULES.filter((r) => !checked.has(r) && !skip.has(r) && (r !== 'loop_seam' || loop) && r !== 'photo_cut' && r !== 'photo_blurry');
  return { items, checked: checkedList, notChecked, score: qualityScore(items, checkedList) };
}

/**
 * 점수 (문서 8장 배점): 판단한 규칙이 하나도 없는 칸은 빼고(possible에서도), 칸 안에서는 판단한 규칙이 배점을 똑같이 나눈다.
 * 규칙 몫: 문제가 없으면 전부, 권고만 있으면 adviceShare, 고칠 것이 있으면 0. 칸 점수는 반올림하지 않고 합친 뒤 정수로
 */
export function qualityScore(items: Pick<QualityItem, 'rule' | 'severity'>[], checked: readonly QualityRule[]): QualityScore {
  const categories = QUALITY_CATEGORIES.map((id): CategoryScore => {
    const weight = C.weights[id];
    const rules = checked.filter((r) => RULE_CATEGORY[r] === id);
    if (!rules.length) return { id, weight, points: 0, checked: false };
    const share = weight / rules.length;
    const points = rules.reduce((sum, r) => {
      const mine = items.filter((x) => x.rule === r);
      return sum + (mine.some((x) => x.severity === 'rework') ? 0 : mine.length ? share * C.adviceShare : share);
    }, 0);
    return { id, weight, points, checked: true };
  });
  const on = categories.filter((x) => x.checked);
  return { points: Math.round(on.reduce((n, x) => n + x.points, 0)), possible: on.reduce((n, x) => n + x.weight, 0), total: 100, categories };
}

// ── 고침 ──
export type FixContext = { aspect: MediaAspect; bounds: Bounds | null; format?: TextFormatter; photos?: PhotoDims };
const findClip = (s: ProjectSnapshot, id: string) => { for (const t of s.tracks) for (const c of t.clips) if (c.id === id) return { track: t, clip: c }; return null; };
/** 그 비율에서 보이는 글자 상자 */
const boxIn = (s: ProjectSnapshot, aspect: MediaAspect, id: string): Box | null => findClip(reflowSnapshot(s, aspect), id)?.clip.box ?? null;
/** 그 비율의 자리 고치기 (프로젝트 비율이면 box, 아니면 그 비율에 따로 둔 자리) */
const setBoxIn = (s: ProjectSnapshot, aspect: MediaAspect, id: string, box: Box): OpResult => setAspectBox(s, id, aspect, box);
const clippedIn = (s: ProjectSnapshot, ctx: FixContext, sceneId: string) => {
  const view = reflowSnapshot(s, ctx.aspect); const sc = view.scenes.find((x) => x.id === sceneId);
  return !!sc && firstClippedFrame(view, sc, ctx.bounds!) !== null;
};

/**
 * 글자를 안전영역 안으로 밀어 넣되 같은 때 보이는 다른 글자 위에 얹지 않는다. 같은 때 안전영역 밖에 있는 글자들(제목 · 둘째 줄 · 주소 줄처럼 같은 아래쪽 끝에 같이 있던 것)은
 * 한꺼번에, 원래 아래에 있던 것부터 안전영역 아래 끝에서 위로 쌓아 올린다 — 이미 안에 있는 글자는 그 자리에 두고 그 위로 올린다. 위쪽 끝을 넘으면 겹침 없이는 못 하니
 * 글자 하나만 안으로 민 예전 결과 그대로 (점검이 겹침을 따로 알린다)
 */
function clampWithoutStacking(s: ProjectSnapshot, ctx: FixContext, clipId: string, box: Box): OpResult {
  const plain = setBoxIn(s, ctx.aspect, clipId, clampToSafe(ctx.aspect, box));
  if (!plain.ok) return plain;
  const view = reflowSnapshot(s, ctx.aspect); const z = safeZoneRect(ctx.aspect);
  type Item = { id: string; box: Box; was: Box; from: number; to: number; locked: boolean; moved: boolean };
  const items: Item[] = visibleTexts(view, ctx.bounds, ctx.format ?? defaultFormat).map((x) => ({
    id: x.clip.id, box: x.box, was: x.box, from: x.clip.startFrame, to: x.clip.startFrame + x.clip.durationFrames, locked: !!(x.clip.locked || x.track.locked), moved: !!x.clip.moved,
  }));
  const me = items.find((x) => x.id === clipId); if (!me) return plain;
  const together = (a: Item, b: Item) => a.from < b.to && b.from < a.to;
  const hit = (a: Box, b: Box) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
  const out = (x: Item) => outside(x.was, ctx.aspect);
  // 사람이 일부러 밖에 둔 다른 글자(Clip.moved)는 같이 밀지 않는다 — 고른 글자 자신은 민다
  const moving = items.filter((x) => x === me || (!x.locked && !x.moved && out(x) && together(x, me)));
  const placed = items.filter((x) => !moving.includes(x));
  // 위쪽 끝을 넘은 글자는 위에서부터 아래로, 그 밖의 글자는 아래 끝에서 위로 쌓는다
  const topOut = (x: Item) => x.was.y < z.y - 1e-9 && x.was.y + x.was.h / 2 < z.y + z.h / 2;
  const order = [...moving.filter((x) => !topOut(x)).sort((p, q) => q.was.y + q.was.h / 2 - (p.was.y + p.was.h / 2)), ...moving.filter(topOut).sort((p, q) => p.was.y - q.was.y)];
  for (const x of order) {
    let b = clampToSafe(ctx.aspect, x.was); const down = topOut(x);
    for (let i = 0; i <= items.length; i++) {
      const o = placed.find((y) => together(x, y) && hit(b, y.box)); if (!o) break;
      b = { ...b, y: down ? o.box.y + o.box.h : o.box.y - b.h };
    }
    if (b.y < z.y - 1e-9 || b.y + b.h > z.y + z.h + 1e-9) return plain;
    x.box = b; placed.push(x);
  }
  let cur = s;
  for (const x of moving) {
    const r = setBoxIn(cur, ctx.aspect, x.id, x.box); if (!r.ok) return plain; cur = r.snapshot;
  }
  return { ok: true, snapshot: cur };
}

/** 고침 하나. 고칠 수 없으면(이미 바뀌었거나 잠김 · 자리가 없음) ok: false — 스냅샷은 그대로 */
export function applyQualityFix(s: ProjectSnapshot, fix: QualityFix, ctx: FixContext): OpResult {
  switch (fix.kind) {
    case 'photo_show_all': {
      const next = showWholePhoto(s, fix.sceneId);
      return next === s ? { ok: false, reason: 'out-of-range' } : { ok: true, snapshot: next };
    }
    case 'photo_zoom_out': {
      // 재는 것은 보는 비율로, 바꾸는 것(확대 · 자르기 · 놓는 법)은 프로젝트의 것
      const view = reflowSnapshot(s, ctx.aspect); const out = zoomOutPhoto(view, fix.sceneId, fix.assetId, ctx.photos ?? {});
      if (out === view) return { ok: false, reason: 'out-of-range' };
      const sc = out.scenes.find((x) => x.id === fix.sceneId)!; const { photoEdits: _old, ...rest } = s; void _old;
      return { ok: true, snapshot: { ...rest, ...(out.photoEdits ? { photoEdits: out.photoEdits } : {}), scenes: s.scenes.map((x) => (x.id === fix.sceneId ? { ...x, mediaMotion: sc.mediaMotion, ...(sc.mediaClip ? { mediaClip: sc.mediaClip } : {}) } : x)) } };
    }
    case 'clamp_text': {
      const box = boxIn(s, ctx.aspect, fix.clipId); if (!box) return { ok: false, reason: 'not-found' };
      return clampWithoutStacking(s, ctx, fix.clipId, box);
    }
    case 'raise_text_size': {
      const at = findClip(s, fix.clipId); if (!at?.clip.textStyle || !at.clip.box) return { ok: false, reason: 'not-found' };
      const from = at.clip.textStyle.size; if (from >= fix.size) return { ok: true, snapshot: s };
      // 줄 수를 지키며 상자를 키운다 — 프로젝트 비율의 상자와 따로 둔 비율의 자리 모두
      const boxes = at.clip.boxes ? Object.fromEntries(Object.entries(at.clip.boxes).map(([a, b]) => [a, resizeTextBox(a as MediaAspect, b!, from, fix.size)])) : undefined;
      return updateClip(s, fix.clipId, { textStyle: { ...at.clip.textStyle, size: fix.size }, box: resizeTextBox(s.aspect, at.clip.box, from, fix.size), ...(boxes ? { boxes } : {}) });
    }
    case 'lengthen_text': {
      const at = findClip(s, fix.clipId); if (!at) return { ok: false, reason: 'not-found' };
      if (at.clip.startFrame + at.clip.durationFrames >= fix.endFrame) return { ok: true, snapshot: s };
      return trimClip(s, fix.clipId, 'end', fix.endFrame);
    }
    case 'lengthen_scene': {
      const sc = s.scenes.find((x) => x.id === fix.sceneId); if (!sc) return { ok: false, reason: 'not-found' };
      return sc.durationFrames >= fix.durationFrames ? { ok: true, snapshot: s } : setSceneDuration(s, fix.sceneId, fix.durationFrames);
    }
    case 'fit_model': {
      if (!ctx.bounds) return { ok: false, reason: 'out-of-range' };
      const sc = s.scenes.find((x) => x.id === fix.sceneId); if (!sc) return { ok: false, reason: 'not-found' };
      if (!clippedIn(s, ctx, sc.id)) return { ok: true, snapshot: s };
      const tr = sc.cameraTrack;
      for (let k = 1.1; k <= 4 + 1e-9; k *= 1.1) {
        let next: Scene['cameraTrack'];
        if (tr.keyframes.length) {
          // 사람이 둔 키프레임: 바라보는 점은 그대로, 거리만 k배 (모든 키프레임 — 보간한 사이도 같이 멀어진다)
          next = { ...tr, keyframes: tr.keyframes.map((kf) => {
            const p = kf.value as { position: [number, number, number]; target: [number, number, number]; fov: number };
            return { ...kf, value: { ...p, position: [0, 1, 2].map((j) => p.target[j]! + (p.position[j]! - p.target[j]!) * k) as [number, number, number] } };
          }) };
        } else if (tr.options.fill !== undefined) next = { ...tr, options: { ...tr.options, fill: Math.max(0.3, tr.options.fill / k) } };
        else next = { ...tr, options: { ...tr.options, margin: Math.min(4, tr.options.margin * k) } };
        const r = updateScene(s, sc.id, { cameraTrack: next });
        if (r.ok && !clippedIn(r.snapshot, ctx, sc.id)) return r;
      }
      return { ok: false, reason: 'out-of-range' };
    }
  }
}

/**
 * "Fix all that can be fixed": 고칠 수 있는 항목을 차례로 고치고 다시 점검하기를 바뀌지 않을 때까지 (최대 4번). 결과는 스냅샷 하나 — 편집기는 replace 한 번(되돌리기 한 단계).
 * 표본 프레임은 고친 뒤에는 맞지 않으니 두 번째부터는 쓰지 않는다
 */
export function fixAllQuality(i: QualityInput): { snapshot: ProjectSnapshot; fixed: string[] } {
  let s = i.snapshot; const fixed = new Set<string>(); const ctx: FixContext = { aspect: i.aspect, bounds: i.bounds, ...(i.format ? { format: i.format } : {}), ...(i.photos ? { photos: i.photos } : {}) };
  const tried = new Set<string>();
  for (let pass = 0; pass < 4; pass++) {
    const report = runQualityCheck({ ...i, snapshot: s, samples: pass === 0 ? i.samples ?? null : null });
    let changed = false;
    for (const it of report.items) {
      if (!it.fix || tried.has(it.id)) continue;
      // 사람이 일부러 안전영역 밖에 둔 글자(Clip.moved)는 "모두 고치기"가 밀지 않는다 — 항목별 Fix · Move up은 그대로 된다 (안전영역은 안내일 뿐)
      const fix = it.fix;
      if (fix.kind === 'clamp_text' && s.tracks.some((t) => t.clips.some((c) => c.id === fix.clipId && c.moved))) { tried.add(it.id); continue; }
      const r = applyQualityFix(s, it.fix, ctx);
      if (!r.ok) { tried.add(it.id); continue; }
      if (r.snapshot !== s) { s = r.snapshot; changed = true; fixed.add(it.id); }
    }
    if (!changed) break;
  }
  return { snapshot: s, fixed: [...fixed] };
}
