// 사진 템플릿 P3 (실물 창작자 · D18): Technique Tutorial(제목 → 단계 1~8 → 결과 영상)과 Photo carousel(같은 장면을 4:5 · 1:1 정지 슬라이드로). 순수 — 템플릿 만들기 · 편집기의 Steps 묶음 · 내보내기 · 테스트가 같이 쓴다.
// 숫자는 모두 ../media-physical-p3-config의 TBD. 단계 하나 = 장면 하나 = 슬라이드 하나 (영상 · 캐러셀이 같은 장면).
// 스냅샷은 장면 · 글자 클립에서 다시 읽는다 (설명 · 부품 · 번호 모양 · 시간 · Ending은 따로 저장하지 않는다 — 새 필드는 Scene.mediaBox · 글자 바인딩 step-number뿐):
//   장면 id: scene-cover · scene-step-<n> · scene-result. 단계마다 글자 클립 id: step-<n>-num · step-<n>-cap · step-<n>-part-<j> (칩, 줄마다 트랙 하나) · step-<n>-src (숨긴 트랙: 쉼표로 쓴 부품 줄 그대로)
// 번호는 장면 순서에서 나온다 (renumberSteps · syncTechnique) — 번호를 직접 쓰는 칸은 없다
import { MEDIA_CONFIG } from '../media-config';
import { P3_CONFIG } from '../media-physical-p3-config';
import { TEXT_STYLE_CONFIG } from '../media-text-style-config';
import { CTA_TRACK } from './ending';
import { createClip, createScene, createTrack, EMPTY_WORK, type OpResult } from './ops';
import { moveItem } from './photo-sequence';
import { mapBox } from './reflow';
import { assetList, CREDIT_TRACK, extraTracks, ink, photoScene, placeScenes, type PhotoBuild } from './photo-templates';
import {
  DEFAULT_FPS, SCENE_SCHEMA_VERSION, minSceneFrames, secondsToFrames, sortedScenes,
  type Box, type Clip, type MediaAspect, type MediaBackground, type ProjectSnapshot, type Scene, type TextStyle, type Track,
} from './schema';
import { safeZoneRect, STEP_NUMBER_STYLES, stepNumberContent, type StepNumberStyle } from './text';
import { lineHeightFrac } from './text-edit';
import { estimateTextWidth, wrappedLineCount } from './text-measure';
export { STEP_NUMBER_STYLES, type StepNumberStyle } from './text';

export const TECHNIQUE_SLUGS = ['technique-tutorial', 'photo-carousel'] as const;
export type TechniqueSlug = (typeof TECHNIQUE_SLUGS)[number];
export const isTechniqueTemplate = (slug: unknown): slug is TechniqueSlug => slug === 'technique-tutorial' || slug === 'photo-carousel';

/** 설명 · 부품 줄을 코드포인트로 이만큼까지만 받는다 (입력칸의 위쪽 끝 — 60자(TBD)를 넘어도 막지 않고 알린다) */
export const CAPTION_INPUT_MAX = P3_CONFIG.input.captionMax;
export const PARTS_INPUT_MAX = P3_CONFIG.input.partsMax;

// ─────────────────────────── 글자 다루기 (순수) ───────────────────────────

const cps = (v: string) => Array.from(v);
/** 코드포인트 기준으로 자르고 빈칸을 하나로 (줄바꿈도 빈칸) */
const clean = (v: string, max: number) => cps(v.replace(/\s+/g, ' ').trimStart()).slice(0, max).join('');

/** 설명 글: 한 줄로 정리하고 입력 위쪽 끝까지만 */
export const cleanCaption = (v: string): string => clean(v, CAPTION_INPUT_MAX);
/** 설명이 몇 자 넘쳤나 (0이면 넘지 않았다) */
export const captionOver = (v: string): number => Math.max(0, cps(v.trim()).length - P3_CONFIG.caption.maxChars);

/** 부품 줄 → 조각 (쉼표로 나누고 앞뒤 빈칸을 정리하고 빈 조각은 뺀다. 전각 쉼표 ， 와 、도 쉼표) */
export function parsePartsLine(raw: string): string[] {
  return raw.split(/[,，、]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
/** 칩 글자: 24자(TBD)를 넘으면 …로 끊는다 (… 포함 24자) */
export function chipText(piece: string): string {
  const a = cps(piece); const max = P3_CONFIG.parts.maxChars;
  return a.length <= max ? piece : `${a.slice(0, max - 1).join('')}…`;
}
/** 부품 줄 → 칩 (그림에 나오는 것: 앞의 4개(TBD)) · 넘친 조각 수 */
export function partsChips(raw: string): { chips: string[]; all: string[]; over: number } {
  const all = parsePartsLine(raw);
  return { chips: all.slice(0, P3_CONFIG.parts.maxChips).map(chipText), all, over: Math.max(0, all.length - P3_CONFIG.parts.maxChips) };
}
export const cleanParts = (v: string): string => clean(v, PARTS_INPUT_MAX);

/** 단계 설명이 그림에서 몇 줄로 나뉘나 (자르지 않은 줄 수 — 2줄(TBD)을 넘으면 끝이 …로 잘린다) */
export function captionLines(aspect: MediaAspect, caption: string): number {
  const [W, H] = MEDIA_CONFIG.image.size[aspect]; const u = Math.min(W, H) / 1080;
  const inner = (1 - 2 * P3_CONFIG.layout.sideFrac) * W;
  return wrappedLineCount(caption.trim(), inner, P3_CONFIG.text.caption * u, 700);
}

// ─────────────────────────── 자리 (슬라이드 안) ───────────────────────────

const dims = (aspect: MediaAspect) => { const [W, H] = MEDIA_CONFIG.image.size[aspect]; return { W, H, u: Math.min(W, H) / 1080 }; };
/** 슬라이드 위쪽 시작 높이: 9:16은 안전영역(위 14%) 아래, 그 밖은 위 6% */
export const slideTop = (aspect: MediaAspect): number => (aspect === '9:16' ? safeZoneRect(aspect).y : P3_CONFIG.layout.topFrac);

export type StepLayout = { numberBox: Box; captionBox: Box; chipsTop: number; chipH: number; chipGap: number; rowGap: number; photoBox: Box };
/** 단계 슬라이드의 자리: 번호 알약 → 설명(2줄) → 칩 줄(2줄까지) 아래에 사진 칸. 칸은 단계마다 같다 (사진이 단계 사이에 뛰지 않게) */
export function stepLayout(aspect: MediaAspect): StepLayout {
  const L = P3_CONFIG.layout; const T = P3_CONFIG.text; const { W, H, u } = dims(aspect);
  const x = L.sideFrac; const w = 1 - 2 * x; const gap = (L.gapPx * u) / H; const top = slideTop(aspect);
  const numberBox = { x, y: top, w, h: lineHeightFrac(aspect, T.number) };
  const captionBox = { x, y: numberBox.y + numberBox.h + gap, w, h: lineHeightFrac(aspect, T.caption) * P3_CONFIG.caption.lines };
  const chipsTop = captionBox.y + captionBox.h + gap; const chipH = lineHeightFrac(aspect, T.parts); const rowGap = (L.chipGapPx * u) / H;
  const rows = P3_CONFIG.parts.maxRows; const chipsEnd = chipsTop + rows * chipH + (rows - 1) * rowGap;
  const py = Math.min(L.photoMaxTopFrac, chipsEnd + gap);
  return { numberBox, captionBox, chipsTop, chipH, chipGap: (L.chipGapPx * u) / W, rowGap, photoBox: { x: 0, y: py, w: 1, h: 1 - py } };
}

/** 칩 하나의 상자 폭 (화면 폭에 대한 비율): 글자 넓이 + 양옆 여백, 글꼴 어림이라 조금 넉넉하게 */
export function chipWidthFrac(aspect: MediaAspect, text: string): number {
  const { W, u } = dims(aspect); const px = P3_CONFIG.text.parts * u;
  return (estimateTextWidth(text, px, 500) * 1.06 + 2 * TEXT_STYLE_CONFIG.background.padX * px + 4) / W;
}
/** 칩을 왼쪽 위부터 줄바꿈하며 놓는다 (줄은 maxRows까지 — 안 들어가는 칩은 빼고 몇 개가 들어갔는지 돌려준다) */
export function layoutChips(aspect: MediaAspect, chips: readonly string[]): { boxes: Box[]; shown: number } {
  const lay = stepLayout(aspect); const x0 = P3_CONFIG.layout.sideFrac; const right = 1 - P3_CONFIG.layout.sideFrac;
  const boxes: Box[] = []; let x = x0; let row = 0;
  for (const text of chips) {
    const w = chipWidthFrac(aspect, text);
    if (x > x0 && x + w > right) { row++; x = x0; }
    if (row >= P3_CONFIG.parts.maxRows) break;
    boxes.push({ x, y: lay.chipsTop + row * (lay.chipH + lay.rowGap), w: Math.min(w, right - x0), h: lay.chipH });
    x += w + lay.chipGap;
  }
  return { boxes, shown: boxes.length };
}

const stackBoxes = (aspect: MediaAspect, titleText: string | null, o: { sub: boolean; link: boolean; credit: boolean }): { title: Box; sub: Box; link: Box; credit: Box; photoBox: Box } => {
  const L = P3_CONFIG.layout; const T = P3_CONFIG.text; const { W, H, u } = dims(aspect);
  const x = L.sideFrac; const w = 1 - 2 * x; const gap = (L.gapPx * u) / H; let y = slideTop(aspect);
  const titleLines = Math.min(2, titleText?.trim() ? wrappedLineCount(titleText.trim(), w * W, T.title * u, 700) : 1);
  const place = (h: number, on = true): Box => { const b = { x, y, w, h }; if (on) y += h + gap; return b; };
  const title = place(lineHeightFrac(aspect, T.title) * titleLines);
  const sub = place(lineHeightFrac(aspect, T.creator), o.sub);
  const link = place(lineHeightFrac(aspect, T.link) * 2, o.link); // "View on Lefa" + 주소 두 줄
  const credit = place(lineHeightFrac(aspect, T.credit) * 2, o.credit);
  const py = Math.min(L.photoMaxTopFrac, Math.max(stepLayout(aspect).photoBox.y, y));
  return { title, sub, link, credit, photoBox: { x: 0, y: py, w: 1, h: 1 - py } };
};

// ─────────────────────────── 장면 · 글자 만들기 ───────────────────────────

export type TechniqueStep = { id: string; photo: string | null; caption: string; /** 쉼표로 쓴 부품 줄 그대로 */ parts: string };
export type TechniqueEnding = 'free' | 'instructions' | 'custom';
type Build = {
  aspect: MediaAspect; fps: number; carousel: boolean; background: MediaBackground;
  steps: TechniqueStep[]; numberStyle: StepNumberStyle; timeS: number; coverPhoto: string | null; resultPhoto: string | null;
  title: string | null; creator: string | null; credit: string; ending: TechniqueEnding;
};
const sidOf = (n: number) => `step-${n}`;
const sceneIdOf = (sid: string) => `scene-${sid}`;
const STEP_SCENE = /^scene-(step-\d+)$/;
const nextStepId = (used: readonly string[]): string => { const n = used.map((x) => Number(/^step-(\d+)$/.exec(x)?.[1] ?? 0)); return sidOf(Math.max(0, ...n) + 1); };

const TRACKS = { num: 'track-text-step-num', cap: 'track-text-step-cap', src: 'track-text-step-src', part: (j: number) => `track-text-step-part-${j}`, coverTitle: 'track-text-cover-title', coverSub: 'track-text-cover-sub', resTitle: 'track-text-res-title', resSub: 'track-text-res-sub' } as const;
/** 이 템플릿이 만들고 다시 만드는 글자 줄 (그 밖의 글자 · 음악 · 로고 줄은 사람이 더한 것 — 그대로 둔다. 엔딩 · 크레딧 줄은 따로 다룬다) */
const OWNED_TRACKS = new Set<string>([TRACKS.num, TRACKS.cap, TRACKS.src, ...Array.from({ length: P3_CONFIG.parts.maxChips }, (_, i) => TRACKS.part(i + 1)), TRACKS.coverTitle, TRACKS.coverSub, TRACKS.resTitle, TRACKS.resSub]);
const OWNED_SCENE = /^scene-(cover|result|step-\d+)$/;
const RES_LINK = 'res-link';

const fadeOf = (dur: number, fps: number) => Math.min(secondsToFrames(P3_CONFIG.fadeS, fps), Math.floor(dur / 3));
const text = (id: string, sc: Scene, fps: number, box: Box, t: Clip['text'], style: TextStyle): Clip =>
  createClip({ id, type: 'text', startFrame: sc.startFrame, durationFrames: sc.durationFrames, fadeInFrames: fadeOf(sc.durationFrames, fps), box, text: t, textStyle: style });
const plain = (size: number, color: string, weight: 400 | 500 | 700): TextStyle => ({ size, weight, color, align: 'left' });
const onInk = (bg: MediaBackground) => (ink(bg) === '#ffffff' ? '#161616' : '#ffffff');
const pill = (size: number, bg: MediaBackground): TextStyle => ({ size, weight: 700, color: onInk(bg), align: 'left', background: { color: ink(bg), opacity: 1, corners: 'pill' } });
const chipStyle = (bg: MediaBackground): TextStyle => ({ size: P3_CONFIG.text.parts, weight: 500, color: ink(bg), align: 'left', background: { color: ink(bg), opacity: 0.2, corners: 'pill' } });

/** 장면 목록 (시작 프레임은 부르는 쪽이 이어 붙인다) */
function scenesOf(b: Build): Scene[] {
  const frames = (sec: number) => Math.max(minSceneFrames(b.fps), secondsToFrames(sec, b.fps));
  const stack = stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: b.ending === 'instructions', credit: !!b.credit.trim() });
  const step = stepLayout(b.aspect);
  const out: Scene[] = [photoScene({ id: 'scene-cover', name: b.carousel ? 'Cover' : 'Title', order: 0, startFrame: 0, durationFrames: frames(P3_CONFIG.titleS), assetRefs: b.coverPhoto ? [b.coverPhoto] : [], mediaBox: stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: false, credit: false }).photoBox }, b.background)];
  b.steps.forEach((s, i) => out.push(photoScene({ id: sceneIdOf(s.id), name: `Step ${i + 1}`, order: i + 1, startFrame: 0, durationFrames: frames(b.timeS), assetRefs: s.photo ? [s.photo] : [], mediaBox: step.photoBox }, b.background)));
  out.push(photoScene({ id: 'scene-result', name: 'Result', order: out.length, startFrame: 0, durationFrames: frames(P3_CONFIG.resultS), assetRefs: b.resultPhoto ? [b.resultPhoto] : [], mediaBox: stack.photoBox }, b.background));
  return out;
}

/** 장면(시작 프레임이 정해진 것)에 맞춰 이 템플릿의 글자 줄을 만든다 */
function tracksOf(b: Build, scenes: readonly Scene[]): Track[] {
  const bg = b.background; const T = P3_CONFIG.text; const step = stepLayout(b.aspect);
  const cover = scenes.find((x) => x.id === 'scene-cover')!; const result = scenes.find((x) => x.id === 'scene-result')!;
  const stack = stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: b.ending === 'instructions', credit: !!b.credit.trim() });
  const cover0 = stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: false, credit: false });
  const tracks: Track[] = [];
  const track = (id: string, name: string, z: number, clips: Clip[], hidden = false) => { if (clips.length) tracks.push(createTrack({ id, type: 'text', name, zIndex: z, hidden, clips })); };
  track(TRACKS.coverTitle, 'Title', 10, [text('cover-title', cover, b.fps, cover0.title, { binding: 'title', content: '' }, plain(T.title, ink(bg), 700))]);
  track(TRACKS.coverSub, 'Second line', 11, [text('cover-sub', cover, b.fps, cover0.sub, { binding: 'creator', content: '' }, plain(T.creator, ink(bg), 500))]);
  const num: Clip[] = []; const cap: Clip[] = []; const src: Clip[] = []; const parts: Clip[][] = Array.from({ length: P3_CONFIG.parts.maxChips }, () => []);
  b.steps.forEach((s, i) => {
    const sc = scenes.find((x) => x.id === sceneIdOf(s.id)); if (!sc) return;
    num.push(text(`${s.id}-num`, sc, b.fps, step.numberBox, { binding: 'step-number', content: stepNumberContent(b.numberStyle, i + 1, b.steps.length) }, pill(T.number, bg)));
    if (s.caption.trim()) cap.push(text(`${s.id}-cap`, sc, b.fps, step.captionBox, { binding: 'custom', content: s.caption }, plain(T.caption, ink(bg), 700))); // 끝 빈칸은 그대로 둔다 (칸에서 단어 사이 빈칸을 칠 수 있게) — 그릴 때 resolveText가 trim
    if (s.parts.trim()) src.push(createClip({ id: `${s.id}-src`, type: 'text', startFrame: sc.startFrame, durationFrames: sc.durationFrames, box: step.captionBox, text: { binding: 'custom', content: s.parts }, textStyle: plain(T.parts, ink(bg), 500) }));
    const { boxes } = layoutChips(b.aspect, partsChips(s.parts).chips);
    boxes.forEach((box, j) => parts[j]!.push(text(`${s.id}-part-${j + 1}`, sc, b.fps, box, { binding: 'custom', content: partsChips(s.parts).chips[j]! }, chipStyle(bg))));
  });
  track(TRACKS.num, 'Step numbers', 12, num); track(TRACKS.cap, 'Step captions', 13, cap);
  parts.forEach((clips, j) => track(TRACKS.part(j + 1), `Step parts ${j + 1}`, 14 + j, clips));
  track(TRACKS.src, 'Step parts (text)', 9, src, true);
  track(TRACKS.resTitle, 'Title', 10, [text('res-title', result, b.fps, stack.title, { binding: 'title', content: '' }, plain(T.title, ink(bg), 700))]);
  track(TRACKS.resSub, 'Second line', 11, [text('res-sub', result, b.fps, stack.sub, { binding: 'creator', content: '' }, plain(T.creator, ink(bg), 500))]);
  return tracks;
}
/** 엔딩 주소 줄 (Full instructions) — 작품 주소가 있을 때만 보인다 (work-link 바인딩) */
const linkTrack = (b: Build, result: Scene): Track => createTrack({ id: CTA_TRACK, type: 'text', name: 'Call to action', zIndex: 13, clips: [text(RES_LINK, result, b.fps,
  stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: true, credit: !!b.credit.trim() }).link, { binding: 'work-link', content: '' }, plain(P3_CONFIG.text.link, ink(b.background), 500))] });
const creditTrackFor = (b: Build, result: Scene): Track => createTrack({ id: CREDIT_TRACK, type: 'text', name: 'Credit line', zIndex: 12, clips: [text('text-credit-1', result, b.fps,
  stackBoxes(b.aspect, b.title, { sub: !!b.creator?.trim(), link: b.ending === 'instructions', credit: true }).credit, { binding: 'custom', content: b.credit.trim() }, plain(P3_CONFIG.text.credit, ink(b.background), 500))] });

// ─────────────────────────── 템플릿 만들기 ───────────────────────────

/** 템플릿 카드의 시간 (초): 제목 + 단계 n × 시간 + 결과 */
export const techniqueSeconds = (steps: number, timeS = P3_CONFIG.time.defaultS): number => P3_CONFIG.titleS + steps * timeS + P3_CONFIG.resultS;

const cleanNumberStyle = (v: unknown): StepNumberStyle => ((STEP_NUMBER_STYLES as readonly unknown[]).includes(v) ? (v as StepNumberStyle) : 'step');
export const clampTime = (v: unknown): number => {
  const o = P3_CONFIG.time.options; const n = Number(v);
  return o.includes(n) ? n : P3_CONFIG.time.defaultS;
};

/** 사진 목록 → 단계 (앞에서 steps.max장까지, 사진 순서대로. 설명 · 부품은 비어 있다) */
export const stepsFromPhotos = (photos: readonly string[]): TechniqueStep[] => photos.slice(0, P3_CONFIG.steps.max).map((p, i) => ({ id: sidOf(i + 1), photo: p, caption: '', parts: '' }));

/** Technique Tutorial · Photo carousel 만들기 (buildProjectFromTemplate이 부른다). 사진이 없어도 만든다 — 편집기가 "Add a photo"를 말한다 */
export function buildTechnique(slug: TechniqueSlug, o: PhotoBuild): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS; const photos = o.photos;
  const steps = o.steps ? o.steps.slice(0, P3_CONFIG.steps.max).map((s, i) => ({ id: sidOf(i + 1), photo: s.photo ?? null, caption: cleanCaption(s.caption ?? ''), parts: cleanParts(s.parts ?? '') })) : stepsFromPhotos(photos);
  // 제목 · 결과 사진 = 완성 사진: 단계를 직접 고른 경우(o.steps)는 고른 마지막 사진, 아니면 사진 목록의 마지막
  const last = (o.steps ? steps[steps.length - 1]?.photo : null) ?? photos[photos.length - 1] ?? steps[steps.length - 1]?.photo ?? null;
  const b: Build = {
    aspect: o.aspect, fps, carousel: slug === 'photo-carousel', background: o.background, steps, numberStyle: cleanNumberStyle(o.numberStyle), timeS: clampTime(o.timeS),
    coverPhoto: last, resultPhoto: last, title: o.title?.trim() || null, creator: o.creator?.trim() || null, credit: clean(o.credit ?? '', P3_CONFIG.input.creditMax), ending: o.ending === 'instructions' ? 'instructions' : 'free',
  };
  const assets = assetList(o, photos);
  const placed = scenesOf(b); let at = 0; const scenes = placed.map((x, i) => { const n = { ...x, order: i, startFrame: at }; at += x.durationFrames; return n; });
  const result = scenes[scenes.length - 1]!;
  const tracks = [...tracksOf(b, scenes), ...(b.ending === 'instructions' ? [linkTrack(b, result)] : []), ...(b.credit.trim() ? [creditTrackFor(b, result)] : []), ...extraTracks(o, fps, at, result)];
  return { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: at, work: { ...EMPTY_WORK, title: b.title, creator: b.creator }, assets, scenes, tracks, templateSlug: slug };
}

// ─────────────────────────── 스냅샷에서 읽기 ───────────────────────────

export type TechniqueParts = {
  carousel: boolean; cover: Scene; result: Scene; stepScenes: Scene[]; steps: TechniqueStep[];
  numberStyle: StepNumberStyle; timeS: number; ending: TechniqueEnding; coverPhoto: string | null; resultPhoto: string | null; credit: string;
};
const clipById = (s: ProjectSnapshot, id: string): Clip | undefined => { for (const t of s.tracks) for (const c of t.clips) if (c.id === id) return c; return undefined; };
const textOf = (c: Clip | undefined) => (c?.text?.binding === 'custom' ? c.text.content : '');

/** 스냅샷의 단계 · 번호 모양 · 시간 · Ending (장면 · 글자에서 읽는다). Technique 템플릿이 아니면 null */
export function techniqueOf(s: ProjectSnapshot): TechniqueParts | null {
  if (!isTechniqueTemplate(s.templateSlug)) return null;
  const list = sortedScenes(s.scenes);
  const cover = list.find((x) => x.id === 'scene-cover'); const result = list.find((x) => x.id === 'scene-result');
  if (!cover || !result) return null;
  const stepScenes = list.filter((x) => STEP_SCENE.test(x.id));
  const steps = stepScenes.map((sc): TechniqueStep => { const sid = STEP_SCENE.exec(sc.id)![1]!; return { id: sid, photo: sc.assetRefs[0] ?? null, caption: textOf(clipById(s, `${sid}-cap`)), parts: textOf(clipById(s, `${sid}-src`)) }; });
  const first = stepScenes[0]; const num = steps.length ? clipById(s, `${steps[0]!.id}-num`)?.text?.content ?? '' : '';
  const style = cleanNumberStyle(/^(\w+):/.exec(num)?.[1]);
  const cta = s.tracks.find((t) => t.id === CTA_TRACK)?.clips.find((c) => c.text && c.startFrame < result.startFrame + result.durationFrames && c.startFrame + c.durationFrames > result.startFrame);
  const ending: TechniqueEnding = !cta ? 'free' : cta.text?.binding === 'work-link' ? 'instructions' : 'custom';
  return {
    carousel: s.templateSlug === 'photo-carousel', cover, result, stepScenes, steps, numberStyle: style,
    timeS: first ? clampTime(Math.round((first.durationFrames / s.fps) * 100) / 100) : P3_CONFIG.time.defaultS, ending,
    coverPhoto: cover.assetRefs[0] ?? null, resultPhoto: result.assetRefs[0] ?? null, credit: s.tracks.find((t) => t.id === CREDIT_TRACK)?.clips[0]?.text?.content ?? '',
  };
}

// ─────────────────────────── 편집 ───────────────────────────

export type TechniquePatch = Partial<{ steps: TechniqueStep[]; numberStyle: StepNumberStyle; timeS: number; ending: TechniqueEnding; coverPhoto: string | null; resultPhoto: string | null }>;

/**
 * 장면 목록을 다시 만든다 (모든 편집이 이것 — 장면 · 글자가 새로 맞춰지고 뒤 장면 · 글자 · 음악이 따라 옮긴다). 사람이 Fine-tune에서 더한 장면 · 줄은 그대로 둔다.
 * 단계는 1..steps.max개, 사진은 프로젝트에 있는 사진, 시간은 3 · 4 · 5초. 사람이 고친 값 중 남기는 것: 장면의 배경 · 전환 · 사진 놓는 법(Fit), 옮기거나 잠근 글자
 */
export function setTechnique(s: ProjectSnapshot, patch: TechniquePatch = {}, from?: MediaAspect): OpResult {
  const cur = techniqueOf(s); if (!cur) return { ok: false, reason: 'not-found' };
  const steps = patch.steps ?? cur.steps;
  if (steps.length < P3_CONFIG.steps.min || steps.length > P3_CONFIG.steps.max) return { ok: false, reason: 'out-of-range' };
  if (new Set(steps.map((x) => x.id)).size !== steps.length || steps.some((x) => !/^step-\d+$/.test(x.id))) return { ok: false, reason: 'out-of-range' };
  const known = new Set(s.assets.filter((a) => a.kind === 'image').map((a) => a.id));
  const photos = [...steps.map((x) => x.photo), patch.coverPhoto !== undefined ? patch.coverPhoto : cur.coverPhoto, patch.resultPhoto !== undefined ? patch.resultPhoto : cur.resultPhoto];
  if (photos.some((p) => p && !known.has(p))) return { ok: false, reason: 'not-found' };
  if (patch.timeS !== undefined && !P3_CONFIG.time.options.includes(patch.timeS)) return { ok: false, reason: 'out-of-range' };
  if (patch.numberStyle !== undefined && !(STEP_NUMBER_STYLES as readonly unknown[]).includes(patch.numberStyle)) return { ok: false, reason: 'out-of-range' };
  const ending = patch.ending ?? (cur.ending === 'custom' ? 'free' : cur.ending);
  const b: Build = {
    aspect: s.aspect, fps: s.fps, carousel: cur.carousel, background: cur.cover.environment.background, numberStyle: patch.numberStyle ?? cur.numberStyle, timeS: patch.timeS ?? cur.timeS,
    steps: steps.map((x) => ({ ...x, caption: cleanCaption(x.caption), parts: cleanParts(x.parts) })),
    coverPhoto: patch.coverPhoto !== undefined ? patch.coverPhoto : cur.coverPhoto, resultPhoto: patch.resultPhoto !== undefined ? patch.resultPhoto : cur.resultPhoto,
    title: s.work.title, creator: s.work.creator, credit: cur.credit, ending,
  };
  const gen = scenesOf(b);
  const merged = mergeScenes(s, gen);
  const placed = placeScenes(s, merged); if (!placed.ok) return placed;
  const next = placed.snapshot; const byId = new Map(next.scenes.map((x) => [x.id, x]));
  const laid = gen.map((g) => byId.get(g.id)!).filter(Boolean); const result = byId.get('scene-result')!;
  const old = new Map(s.tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
  // 새로 만든 글자 줄: 사람이 Fine-tune에서 고친 것(색 · 굵기 · 움직임 · 투명도 · 돌림 · 칩 글자)은 이어받는다 — 시간은 새 장면에 맞춘다.
  // 사람이 옮긴(moved) 글자는 상자도 그대로: 비율이 바뀌면 그 비율에서 따로 둔 자리(boxes[비율]), 없으면 옛 비율(from)의 자리를 새 비율로 옮긴 것
  const newSteps = new Map(b.steps.map((x) => [x.id, x] as const)); const curSteps = new Map(cur.steps.map((x) => [x.id, x] as const));
  const inherit = (c: Clip): Clip => {
    const o = old.get(c.id); if (!o) return c;
    let n: Clip = { ...c, opacity: o.opacity, ...(o.textStyle ? { textStyle: o.textStyle } : {}), ...(o.textAnim ? { textAnim: o.textAnim } : {}), ...(o.rotationDeg ? { rotationDeg: o.rotationDeg } : {}),
      fadeInFrames: Math.min(o.fadeInFrames, Math.floor(c.durationFrames / 3)), fadeOutFrames: Math.min(o.fadeOutFrames, Math.floor(c.durationFrames / 2)), ...(o.locked ? { locked: true } : {}) };
    // 부품 칩: Fine-tune에서 칩 글자를 직접 고쳤으면 (부품 줄이 그대로인 동안) 그 글을 남긴다
    const chip = /^(step-\d+)-part-(\d)$/.exec(c.id);
    if (chip) { const cs = curSteps.get(chip[1]!); const ns = newSteps.get(chip[1]!); const was = cs ? partsChips(cs.parts).chips[Number(chip[2]) - 1] : undefined;
      if (cs && ns && cs.parts === ns.parts && o.text && o.text.content !== was) n = { ...n, text: o.text }; }
    if (o.moved && o.box) {
      const own = o.boxes?.[s.aspect];
      const box = own ?? (from && from !== s.aspect ? mapBox(o.box, from, s.aspect) : o.box);
      n = { ...n, box, moved: true, ...(o.boxes ? { boxes: o.boxes } : {}), ...(o.autoBoxes ? { autoBoxes: o.autoBoxes } : {}) };
    }
    return n;
  };
  const made = tracksOf(b, laid).map((t) => ({ ...t, clips: t.clips.map(inherit) }));
  const keepHidden = new Map(s.tracks.map((t) => [t.id, t] as const));
  const owned = made.map((t) => { const o = keepHidden.get(t.id); return o && t.id !== TRACKS.src ? { ...t, hidden: o.hidden, locked: o.locked } : t; });
  const others = next.tracks.filter((t) => !OWNED_TRACKS.has(t.id) && t.id !== CTA_TRACK && t.id !== CREDIT_TRACK);
  const credit = next.tracks.find((t) => t.id === CREDIT_TRACK); const cta = next.tracks.find((t) => t.id === CTA_TRACK);
  const extra: Track[] = [];
  if (credit?.clips[0]) extra.push({ ...credit, clips: credit.clips.map((c, i) => (i ? c : { ...c, startFrame: result.startFrame, durationFrames: result.durationFrames, outFrame: c.inFrame + result.durationFrames, fadeInFrames: fadeOf(result.durationFrames, s.fps), ...(c.moved ? {} : { box: stackBoxes(s.aspect, b.title, { sub: !!b.creator?.trim(), link: ending === 'instructions', credit: true }).credit }) })) });
  if (cur.ending === 'custom' && patch.ending === undefined && cta) extra.push(cta);
  else if (ending === 'instructions') extra.push(linkTrack(b, result));
  return { ok: true, snapshot: { ...next, tracks: [...others, ...owned, ...extra] } };
}

/** 새로 만든 장면(gen)을 지금 장면 목록에 합친다: 같은 id는 그 자리에서 바꾸되 사람이 고친 것(배경 · 전환 · 사진 놓는 법)은 남기고, 더 만들지 않는 장면은 빼고, 사람이 더한 장면은 있던 자리에 둔다 */
function mergeScenes(s: ProjectSnapshot, gen: Scene[]): Scene[] {
  const byId = new Map(gen.map((g) => [g.id, g])); const out: Scene[] = [];
  for (const o of sortedScenes(s.scenes)) {
    if (!OWNED_SCENE.test(o.id)) { out.push(o); continue; }
    const g = byId.get(o.id); if (!g) continue;
    out.push({ ...g, environment: o.environment, transition: o.transition.type === 'cut' ? g.transition : { ...o.transition, durationFrames: Math.min(o.transition.durationFrames, g.durationFrames) }, ...(o.mediaClip ? { mediaClip: o.mediaClip } : {}) });
  }
  gen.forEach((g, k) => {
    if (out.some((x) => x.id === g.id)) return;
    const prev = k ? out.findIndex((x) => x.id === gen[k - 1]!.id) : -1;
    out.splice(prev + 1, 0, g);
  });
  return out;
}

/**
 * 단계 장면 복사 (Fine-tune의 Duplicate): 같은 사진 · 설명 · 부품의 새 단계가 바로 뒤에 생기고 번호가 다시 매겨진다. 단계 한도(steps.max)를 넘으면 거절.
 * 단계 장면이 아니면(표지 · 결과 · 사람이 더한 장면) null — 부르는 쪽이 보통 복사를 한다
 */
export function duplicateStep(s: ProjectSnapshot, sceneId: string): (OpResult & { sceneId?: string }) | null {
  const t = techniqueOf(s); if (!t) return null;
  const i = t.stepScenes.findIndex((x) => x.id === sceneId); if (i < 0) return null;
  if (t.steps.length >= P3_CONFIG.steps.max) return { ok: false, reason: 'out-of-range' };
  const id = nextStepId(t.steps.map((x) => x.id)); const steps = [...t.steps]; steps.splice(i + 1, 0, { ...t.steps[i]!, id });
  const r = setTechnique(s, { steps });
  return r.ok ? { ...r, sceneId: sceneIdOf(id) } : r;
}

/** 번호 · 장면 이름 · 글자를 장면 순서에 다시 맞춘다 (Fine-tune에서 장면을 옮기거나 복사 · 지운 뒤). Technique 템플릿이 아니면 그대로 */
export function syncTechnique(s: ProjectSnapshot): ProjectSnapshot {
  if (!isTechniqueTemplate(s.templateSlug)) return s;
  const r = setTechnique(s, {});
  return r.ok ? r.snapshot : s;
}
/** 번호 글자만 다시 맞춘다 (장면 순서에서) — syncTechnique의 가벼운 판 (테스트 · 순서가 안 바뀌었는지 볼 때). 단계가 없으면 그대로 */
export function renumberSteps(s: ProjectSnapshot): ProjectSnapshot {
  const t = techniqueOf(s); if (!t || !t.steps.length) return s;
  const total = t.steps.length; const idx = new Map(t.steps.map((x, i) => [`${x.id}-num`, i + 1]));
  const sceneNames = new Map(t.stepScenes.map((x, i) => [x.id, `Step ${i + 1}`]));
  return { ...s, scenes: s.scenes.map((x) => (sceneNames.has(x.id) ? { ...x, name: sceneNames.get(x.id)! } : x)),
    tracks: s.tracks.map((tr) => (tr.id !== TRACKS.num ? tr : { ...tr, clips: tr.clips.map((c) => (idx.has(c.id) ? { ...c, text: { binding: 'step-number' as const, content: stepNumberContent(t.numberStyle, idx.get(c.id)!, total) } } : c)) })) };
}

// ── 단계 하나씩 (Quick의 Steps 묶음) ──
const edit = (s: ProjectSnapshot, f: (t: TechniqueParts) => TechniquePatch | null): OpResult => { const t = techniqueOf(s); const p = t && f(t); return p ? setTechnique(s, p) : { ok: false, reason: 'not-found' }; };

export const setStepCaption = (s: ProjectSnapshot, index: number, caption: string): OpResult =>
  edit(s, (t) => (t.steps[index] ? { steps: t.steps.map((x, i) => (i === index ? { ...x, caption: cleanCaption(caption) } : x)) } : null));
export const setStepParts = (s: ProjectSnapshot, index: number, parts: string): OpResult =>
  edit(s, (t) => (t.steps[index] ? { steps: t.steps.map((x, i) => (i === index ? { ...x, parts: cleanParts(parts) } : x)) } : null));
/** 단계를 옮긴다 (설명 · 부품은 사진과 함께, 번호는 순서에서 다시 나온다) */
export const moveStep = (s: ProjectSnapshot, from: number, to: number): OpResult =>
  edit(s, (t) => (t.steps[from] && to >= 0 && to < t.steps.length ? { steps: moveItem(t.steps, from, to) } : null));
/** 단계를 지운다 (하나뿐이면 거절) */
export const removeStep = (s: ProjectSnapshot, index: number): OpResult =>
  edit(s, (t) => (t.steps[index] && t.steps.length > P3_CONFIG.steps.min ? { steps: t.steps.filter((_, i) => i !== index) } : null));
/** 사진을 단계로 더한다 (뒤에 붙는다 · 한도 steps.max를 넘으면 앞에서부터 들어가는 만큼만이 아니라 거절 — 호출한 쪽이 남은 칸을 안다) */
export function addSteps(s: ProjectSnapshot, photos: readonly string[]): OpResult {
  const t = techniqueOf(s); if (!t) return { ok: false, reason: 'not-found' };
  if (!photos.length || t.steps.length + photos.length > P3_CONFIG.steps.max) return { ok: false, reason: 'out-of-range' };
  const used = t.steps.map((x) => x.id); const add: TechniqueStep[] = [];
  for (const p of photos) { const id = nextStepId([...used, ...add.map((x) => x.id)]); add.push({ id, photo: p, caption: '', parts: '' }); }
  return setTechnique(s, { steps: [...t.steps, ...add] });
}
/** 단계 사진을 바꾼다 */
export const setStepPhoto = (s: ProjectSnapshot, index: number, photo: string): OpResult =>
  edit(s, (t) => (t.steps[index] ? { steps: t.steps.map((x, i) => (i === index ? { ...x, photo } : x)) } : null));
export const setNumberStyle = (s: ProjectSnapshot, style: StepNumberStyle): OpResult => setTechnique(s, { numberStyle: style });
export const setTimePerStep = (s: ProjectSnapshot, timeS: number): OpResult => setTechnique(s, { timeS });
/** Ending: free = 제목 · 크레딧만, instructions = 작품 주소 줄 더하기 (공개 작품일 때만 보인다 — 비공개면 화면이 이 칸을 막는다) */
export const setEnding = (s: ProjectSnapshot, ending: 'free' | 'instructions'): OpResult => setTechnique(s, { ending });

/** 사진 목록 → 단계 목록으로 바꾼다 (Change · 사진 고르기): 남는 사진은 설명 · 부품이 따라가고, 새 사진은 뒤에 비어서 붙는다 (최대 steps.max) */
export function setStepPhotos(s: ProjectSnapshot, photos: readonly string[]): OpResult {
  const t = techniqueOf(s); if (!t) return { ok: false, reason: 'not-found' };
  if (!photos.length || photos.length > P3_CONFIG.steps.max || new Set(photos).size !== photos.length) return { ok: false, reason: 'out-of-range' };
  const by = new Map(t.steps.filter((x) => x.photo).map((x) => [x.photo!, x]));
  const used = t.steps.map((x) => x.id); const fresh: string[] = [];
  const steps = photos.map((p) => { const had = by.get(p); if (had) return had; const id = nextStepId([...used, ...fresh]); fresh.push(id); return { id, photo: p, caption: '', parts: '' }; });
  const last = photos[photos.length - 1]!;
  return setTechnique(s, { steps, coverPhoto: last, resultPhoto: last });
}

/** 결과 장면 글자(제목 · 둘째 줄 · 주소 · 크레딧)의 자리를 다시 놓는다 — 크레딧 줄이 생기거나 없어질 때 (setPhotoCredit이 부른다). 사람이 옮긴 글자는 그대로 */
export function relayoutResult(s: ProjectSnapshot): ProjectSnapshot {
  const t = techniqueOf(s); if (!t) return s;
  const credit = s.tracks.find((x) => x.id === CREDIT_TRACK)?.clips[0]?.text?.content ?? '';
  const stack = stackBoxes(s.aspect, s.work.title, { sub: !!s.work.creator?.trim(), link: t.ending === 'instructions', credit: !!credit.trim() });
  const slot: Record<string, Box> = { 'res-title': stack.title, 'res-sub': stack.sub, [RES_LINK]: stack.link, 'text-credit-1': stack.credit };
  return { ...s,
    scenes: s.scenes.map((x) => (x.id === 'scene-result' ? { ...x, mediaBox: stack.photoBox } : x)),
    tracks: s.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (slot[c.id] && !c.moved ? { ...c, box: slot[c.id]! } : c)) })) };
}

/** 크레딧 줄이 그 템플릿의 결과 글자 자리와 같은 것인가 — 장면에 걸쳐 있는 id (테스트 · 품질 점검이 쓴다) */
export const isStepClipId = (id: string): boolean => /^step-\d+-(num|cap|src|part-\d)$/.test(id);

// ─────────────────────────── 캐러셀 (슬라이드 = 장면) ───────────────────────────

export type CarouselAspect = (typeof P3_CONFIG.carousel.aspects)[number];
export const isCarouselAspect = (v: unknown): v is CarouselAspect => (P3_CONFIG.carousel.aspects as readonly unknown[]).includes(v);
/** 슬라이드 한 장의 크기 (px) — 이미지 내보내기와 같은 크기 표 */
export const carouselSize = (aspect: CarouselAspect): { width: number; height: number } => { const [width, height] = MEDIA_CONFIG.image.size[aspect]; return { width, height }; };

/** "About {n} MB in all": 화소 수 × 슬라이드 수 × 파일 종류별 화소당 바이트(config bytesPerPixel, 실측에서 잡은 TBD), 소수 한 자리 올림 */
export const carouselEstimateMB = (size: { width: number; height: number }, slides: number, format: 'png' | 'jpg'): number =>
  Math.max(0.1, Math.ceil(((size.width * size.height * P3_CONFIG.carousel.bytesPerPixel[format] * slides) / 1_048_576) * 10) / 10);

export type CarouselSlide = { sceneId: string; name: string; /** 그릴 프로젝트 프레임: 장면 길이의 60%(TBD) 시점 */ frame: number };
/** 슬라이드 목록: 장면 하나에 슬라이드 하나 (장면 순서), 최대 maxSlides장. left = 한도 때문에 빠진 장면 이름 */
export function carouselSlides(s: Pick<ProjectSnapshot, 'scenes'>, max: number = P3_CONFIG.carousel.maxSlides): { slides: CarouselSlide[]; left: string[] } {
  const list = sortedScenes(s.scenes);
  // 장면 길이의 60% 시점. 들어오는 전환이 그보다 길면 전환이 끝난 뒤 (미리보기와 내보내기가 같은 모습이 되게)
  const at = (sc: Scene) => sc.startFrame + Math.min(sc.durationFrames - 1, Math.max(Math.floor(sc.durationFrames * P3_CONFIG.carousel.frameAt), (sc.transition?.type ?? 'cut') === 'cut' ? 0 : sc.transition.durationFrames));
  return { slides: list.slice(0, max).map((sc) => ({ sceneId: sc.id, name: sc.name, frame: at(sc) })), left: list.slice(max).map((sc) => sc.name) };
}
