// 사진 템플릿 P2 (실물 창작자 · D17): Detail Reveal(사진 전체 → 가까이 볼 곳 1~3 → 전체) · Final Brick(마지막 사진 몇 장 → 영상 클립(배속) → 완성 사진). 순수 — 템플릿 만들기 · 편집기의 묶음 · 테스트가 같이 쓴다.
// 숫자는 모두 ../media-physical-p2-config의 TBD. 장면 규칙: 점 하나 = 장면 하나 (같은 사진, 처음 moveFrames 동안 카메라가 이동하고 나머지는 머문다 — MediaMotion), 램프 = 장면 둘.
// 스냅샷은 장면에서 다시 읽는다 (점 목록 · Hold time · 배속은 따로 저장하지 않는다 — 새 필드는 MediaMotion · MediaClip의 선택 필드뿐)
import { FOCUS_ZOOM, P2_CONFIG, type FocusZoomLevel } from '../media-physical-p2-config';
import { mediaRect } from '../media-export/render-plan';
import { clipPlayFrames, clipRateOf, DEFAULT_MEDIA_CLIP, mediaClipOf } from './media-clip';
import { EMPTY_WORK, type OpResult } from './ops';
import { relayoutResult } from './photo-p3';
import { assetList, CREDIT_TRACK, creditTrack, endingTracks, extraTracks, placeScenes, photoScene, titleBox, type PhotoBuild } from './photo-templates';
import { aspectRatio, DEFAULT_FPS, SCENE_LIMITS, SCENE_SCHEMA_VERSION, maxTotalFrames, editMinSceneFrames, minSceneFrames, secondsToFrames, sortedScenes, type MediaAspect, type MediaClip, type ProjectSnapshot, type Scene } from './schema';
export type { FocusZoomLevel } from '../media-physical-p2-config';

export type FocusPoint = { x: number; y: number; level: FocusZoomLevel };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(Number.isFinite(v) ? v : 0.5, 0, 1);
const fitClip = (): MediaClip => ({ ...DEFAULT_MEDIA_CLIP, fit: 'fit', end: 'loop' });
const fillClip = (): MediaClip => ({ ...DEFAULT_MEDIA_CLIP, fit: 'fill', end: 'loop' });
/** 점 사이 이동 · 머묾의 프레임 */
const moveFramesOf = (fps: number) => Math.max(1, secondsToFrames(P2_CONFIG.focus.moveS, fps));
/** Hold time을 범위 · 단계에 맞춘다 (초) */
export function clampHold(v: number, h: { minS: number; maxS: number; stepS: number; defaultS: number }): number {
  const x = Number.isFinite(v) ? v : h.defaultS;
  return clamp(Math.round(x / h.stepS) * h.stepS, h.minS, h.maxS);
}
/** 템플릿이 만드는 장면의 id (그 밖의 장면은 사람이 Fine-tune에서 더한 것 — 다시 만들어도 남긴다) */
const OWNED = /^scene-(whole|point-\d+|final|bricks|clip|clip-last)$/;

/**
 * 템플릿이 새로 만든 장면(gen)을 지금 장면 목록에 합친다: 같은 id는 그 자리에서 바꾸되 사람이 고친 것(이름 · 배경 · 전환 · 클립의 Fit · 되풀이/멈춤 · 램프 뒷장면의 배속)은 남기고,
 * 더 만들지 않는 템플릿 장면은 빼고, 새로 생긴 것은 앞 템플릿 장면 바로 뒤에 넣고, 사람이 더한 장면(+ 그 위 글자)은 있던 자리에 둔다. keep = 사람의 값이 이기는 장면 필드
 */
function mergeTemplateScenes(s: ProjectSnapshot, gen: Scene[]): Scene[] {
  const byId = new Map(gen.map((g) => [g.id, g])); const out: Scene[] = [];
  for (const o of sortedScenes(s.scenes)) {
    if (!OWNED.test(o.id)) { out.push(o); continue; }
    const g = byId.get(o.id); if (!g) continue;
    const clipKeep = o.mediaClip && g.mediaClip && (g.id === 'scene-clip' || g.id === 'scene-clip-last')
      ? { ...g.mediaClip, fit: o.mediaClip.fit, end: o.mediaClip.end, ...(g.id === 'scene-clip-last' && o.mediaClip.rate !== undefined ? { rate: o.mediaClip.rate } : {}) } : g.mediaClip;
    const tr = o.transition.type !== 'cut' || g.transition.type === 'cut' ? o.transition : g.transition;
    out.push({ ...g, name: o.name, environment: o.environment, transition: tr.type === 'cut' ? tr : { ...tr, durationFrames: Math.min(tr.durationFrames, g.durationFrames) }, ...(clipKeep ? { mediaClip: clipKeep } : {}) });
  }
  gen.forEach((g, k) => {
    if (out.some((x) => x.id === g.id)) return;
    const prev = k ? out.findIndex((x) => x.id === gen[k - 1]!.id) : -1;
    out.splice(prev + 1, 0, g);
  });
  return out;
}
const frames = (sec: number, fps: number) => Math.max(minSceneFrames(fps), secondsToFrames(sec, fps));

// ─────────────────────────── Detail Reveal ───────────────────────────

export const defaultFocus = (): FocusPoint[] => [{ x: 0.5, y: 0.5, level: 'close' }];

/** 점 → 점 장면 목록 (Whole · Point n · Final) — 같은 사진. 첫 점은 사진 전체(fit)에서 시작하고 다음 점은 앞 점의 모습에서 시작한다 */
function detailScenes(o: { photo: string | null; points: FocusPoint[]; holdS: number; fps: number; background: PhotoBuild['background'] }): Scene[] {
  const fps = o.fps; const refs = o.photo ? [o.photo] : []; const C = P2_CONFIG.focus;
  const move = moveFramesOf(fps); const hold = frames(o.holdS, fps);
  const out: Scene[] = [photoScene({ id: 'scene-whole', name: 'Whole', order: 0, startFrame: 0, durationFrames: frames(C.wholeS, fps), assetRefs: refs, mediaClip: fitClip() }, o.background)];
  o.points.forEach((p, i) => {
    const prev = i ? o.points[i - 1]! : null;
    out.push(photoScene({
      id: `scene-point-${i + 1}`, name: `Point ${i + 1}`, order: i + 1, startFrame: 0, durationFrames: move + hold, assetRefs: refs, mediaClip: fillClip(),
      mediaMotion: {
        zoomFrom: prev ? FOCUS_ZOOM[prev.level] : 1, zoomTo: FOCUS_ZOOM[p.level], easing: C.easing,
        focus: { from: prev ? { x: prev.x, y: prev.y } : { x: 0.5, y: 0.5 }, to: { x: p.x, y: p.y } }, ...(prev ? {} : { fromFit: true }), moveFrames: move,
      },
    }, o.background));
  });
  const cross = Math.min(secondsToFrames(C.dissolveS, fps), Math.floor(frames(C.wholeS, fps) / 2));
  out.push(photoScene({
    id: 'scene-final', name: 'Final', order: o.points.length + 1, startFrame: 0, durationFrames: frames(C.wholeS, fps), assetRefs: refs, mediaClip: fitClip(),
    transition: cross > 0 ? { type: 'cross-dissolve', durationFrames: cross } : { type: 'cut', durationFrames: 0 },
  }, o.background));
  return out;
}

const cleanPoints = (list: readonly FocusPoint[] | undefined): FocusPoint[] => {
  const pts = (list?.length ? list : defaultFocus()).slice(0, P2_CONFIG.focus.maxPoints);
  return pts.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y), level: p.level === 'closer' ? 'closer' : 'close' }));
};

/** Detail Reveal 만들기 (buildProjectFromTemplate이 부른다). 사진이 없어도 만든다 — 빈 장면 + 편집기가 "Add a photo"를 말한다 */
export function buildDetailReveal(o: PhotoBuild): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS; const photos = o.photos; const photo = o.photo !== undefined ? o.photo : photos[photos.length - 1] ?? null;
  const points = cleanPoints(o.focus); const holdS = clampHold(o.holdS ?? P2_CONFIG.focus.hold.defaultS, P2_CONFIG.focus.hold);
  const assets = assetList(o, photos);
  const scenes = detailScenes({ photo, points, holdS, fps, background: o.background });
  let at = 0; const laid = scenes.map((x) => { const n = { ...x, startFrame: at }; at += x.durationFrames; return n; });
  const last = laid[laid.length - 1]!;
  const tracks = [...endingTracks(o, fps, last.startFrame, last.durationFrames), ...extraTracks(o, fps, at, last)];
  return { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: at, work: { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null }, assets, scenes: laid, tracks, templateSlug: 'detail-reveal' };
}

export type DetailParts = { whole: Scene; pointScenes: Scene[]; final: Scene; photoId: string | null; points: FocusPoint[]; holdS: number };
/** Detail Reveal 스냅샷의 점 · Hold time · 사진 (장면에서 읽는다). 아니면 null */
export function detailRevealOf(s: ProjectSnapshot): DetailParts | null {
  if (s.templateSlug !== 'detail-reveal') return null;
  const list = sortedScenes(s.scenes); const whole = list.find((x) => x.id === 'scene-whole') ?? list[0]; const final = list.find((x) => x.id === 'scene-final') ?? list[list.length - 1];
  if (!whole || !final || whole === final) return null;
  const pointScenes = list.filter((x) => !!x.mediaMotion?.focus && /^scene-point-/.test(x.id));
  const points: FocusPoint[] = pointScenes.map((x) => ({ x: x.mediaMotion!.focus!.to.x, y: x.mediaMotion!.focus!.to.y, level: x.mediaMotion!.zoomTo >= FOCUS_ZOOM.closer - 1e-6 ? 'closer' : 'close' }));
  const first = pointScenes[0]; const mv = first?.mediaMotion?.moveFrames ?? moveFramesOf(s.fps);
  const holdS = first ? clampHold((first.durationFrames - mv) / s.fps, P2_CONFIG.focus.hold) : P2_CONFIG.focus.hold.defaultS;
  return { whole, pointScenes, final, photoId: whole.assetRefs[0] ?? null, points, holdS };
}

/** 점 목록 · Hold time · 사진을 한꺼번에 바꾼다 (모든 편집이 이것 — 장면을 다시 만들고 글자가 따라 옮긴다). 1..maxPoints개, 좌표는 0..1 */
export function setDetailReveal(s: ProjectSnapshot, patch: { points?: FocusPoint[]; holdS?: number; photo?: string | null }): OpResult {
  const d = detailRevealOf(s); if (!d) return { ok: false, reason: 'not-found' };
  const pts = patch.points ?? d.points;
  if (!pts.length || pts.length > P2_CONFIG.focus.maxPoints) return { ok: false, reason: 'out-of-range' };
  if (pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.level !== 'close' && p.level !== 'closer'))) return { ok: false, reason: 'out-of-range' };
  const photo = patch.photo !== undefined ? patch.photo : d.photoId;
  if (photo && !s.assets.some((a) => a.id === photo && a.kind === 'image')) return { ok: false, reason: 'not-found' };
  const holdS = patch.holdS !== undefined ? clampHold(patch.holdS, P2_CONFIG.focus.hold) : d.holdS;
  return placeScenes(s, mergeTemplateScenes(s, detailScenes({ photo, points: cleanPoints(pts), holdS, fps: s.fps, background: d.whole.environment.background })));
}

export const addDetailPoint = (s: ProjectSnapshot, x: number, y: number): OpResult => {
  const d = detailRevealOf(s); if (!d) return { ok: false, reason: 'not-found' };
  if (d.points.length >= P2_CONFIG.focus.maxPoints) return { ok: false, reason: 'out-of-range' };
  return setDetailReveal(s, { points: [...d.points, { x: clamp01(x), y: clamp01(y), level: 'close' }] });
};
export const moveDetailPoint = (s: ProjectSnapshot, index: number, x: number, y: number): OpResult => {
  const d = detailRevealOf(s); const p = d?.points[index]; if (!d || !p) return { ok: false, reason: 'not-found' };
  return setDetailReveal(s, { points: d.points.map((q, i) => (i === index ? { ...q, x: clamp01(x), y: clamp01(y) } : q)) });
};
export const setDetailLevel = (s: ProjectSnapshot, index: number, level: FocusZoomLevel): OpResult => {
  const d = detailRevealOf(s); if (!d || !d.points[index]) return { ok: false, reason: 'not-found' };
  return setDetailReveal(s, { points: d.points.map((q, i) => (i === index ? { ...q, level } : q)) });
};
export const removeDetailPoint = (s: ProjectSnapshot, index: number): OpResult => {
  const d = detailRevealOf(s); if (!d || !d.points[index]) return { ok: false, reason: 'not-found' };
  if (d.points.length <= 1) return { ok: false, reason: 'out-of-range' }; // 점이 하나면 지울 수 없다 (빈 영상은 없다)
  return setDetailReveal(s, { points: d.points.filter((_, i) => i !== index) });
};
/** 점의 방문 순서를 옮긴다 (Move earlier / Move later) */
export const reorderDetailPoint = (s: ProjectSnapshot, from: number, to: number): OpResult => {
  const d = detailRevealOf(s); if (!d || !d.points[from] || to < 0 || to >= d.points.length) return { ok: false, reason: 'not-found' };
  const pts = [...d.points]; const [m] = pts.splice(from, 1); pts.splice(to, 0, m!);
  return setDetailReveal(s, { points: pts });
};
export const setDetailHold = (s: ProjectSnapshot, holdS: number): OpResult => setDetailReveal(s, { holdS });
export const setDetailPhoto = (s: ProjectSnapshot, assetId: string | null): OpResult => setDetailReveal(s, { photo: assetId });

/**
 * 한 점의 보이는 범위 (사진 안 0..1): 영상 칸이 그 점에서 보는 상자 — 핀 둘레의 흰 상자. mediaRect와 같은 계산이라 사진 가장자리에서는 사진 안으로 밀려 있다.
 * photo = 사진의 픽셀 크기. 크기를 모르면 영상 칸과 같은 모양으로 본다
 */
export function focusWindow(photo: { width: number; height: number } | null, aspect: MediaAspect, p: FocusPoint): { x: number; y: number; w: number; h: number } {
  const ratio = aspectRatio(aspect); const src = photo && photo.width > 0 && photo.height > 0 ? photo : { width: ratio * 1000, height: 1000 };
  const r = mediaRect(src, { x: 0, y: 0, w: ratio, h: 1 }, { fit: 'fill', zoom: FOCUS_ZOOM[p.level], focus: { x: p.x, y: p.y } });
  const x0 = clamp((0 - r.x) / r.w, 0, 1), x1 = clamp((ratio - r.x) / r.w, 0, 1), y0 = clamp((0 - r.y) / r.h, 0, 1), y1 = clamp((1 - r.y) / r.h, 0, 1);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/** 핀이 가장자리 가까이라 보이는 범위를 사진 안으로 밀어 넣었는가 ("This spot is near the edge…" 한 줄) */
export function focusNearEdge(photo: { width: number; height: number } | null, aspect: MediaAspect, p: FocusPoint): boolean {
  const w = focusWindow(photo, aspect, p); const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
  return Math.abs(cx - p.x) > 1e-3 || Math.abs(cy - p.y) > 1e-3;
}

// ─────────────────────────── Final Brick ───────────────────────────

/** 클립 장면의 길이가 쓸 수 있는 시간 (초): 상한 − 마지막 벽돌 − Hold time */
export function clipRoomS(bricks: number, holdS: number): number {
  const F = P2_CONFIG.finalBrick;
  return Math.max(0, F.totalMaxS - brickSeconds(bricks) - holdS);
}
/** Last bricks 장면의 길이 (초): 사진 수 × 장당 시간, 장면 최소 길이보다 짧으면 최소로 (실제 장면과 같다) */
const brickSeconds = (n: number) => (n > 0 ? Math.max(SCENE_LIMITS.layoutMinSceneSeconds, n * P2_CONFIG.finalBrick.perPhotoS) : 0);
/** 클립 장면이 아직 없을 때의 영상 길이 (초) */
const UNKNOWN_CLIP_S = 5;

type FinalParams = {
  /** 순서대로 (Build Log면 날짜순) — 마지막 사진이 Final, 그 앞 lastPhotos장이 Last bricks */
  photos: string[]; clip: string | null; clipSeconds: number | null; inFrame: number; outFrame: number | null;
  rate: number; ramp: boolean; holdS: number; fps: number; background: PhotoBuild['background']; muted: boolean;
};

/** Final Brick의 마지막 사진 직전 사진들 (최대 lastPhotos장) */
export const lastBricksOf = (photos: readonly string[]): string[] => photos.slice(Math.max(0, photos.length - 1 - P2_CONFIG.finalBrick.lastPhotos), Math.max(0, photos.length - 1));

function finalScenes(o: FinalParams): { scenes: Scene[]; clipCut: number } {
  const F = P2_CONFIG.finalBrick; const fps = o.fps; const bricks = lastBricksOf(o.photos); const finalPhoto = o.photos[o.photos.length - 1] ?? null;
  const out: Scene[] = []; const roomF = secondsToFrames(clipRoomS(bricks.length, o.holdS), fps);
  if (bricks.length) out.push(photoScene({ id: 'scene-bricks', name: 'Last bricks', order: 0, startFrame: 0, durationFrames: frames(brickSeconds(bricks.length), fps), assetRefs: bricks, mediaSequence: { hz: 1 / F.perPhotoS, blend: true } }, o.background));
  let clipFrames = 0; let cut = 0;
  if (o.clip) {
    const src = o.clipSeconds && o.clipSeconds > 0 ? o.clipSeconds * fps : null;
    const base: MediaClip = { fit: 'fill', inFrame: o.inFrame, outFrame: o.outFrame, end: 'hold', muted: o.muted };
    const end = src !== null ? Math.min(o.outFrame ?? src, Math.floor(src)) : o.outFrame; // 원본 안의 끝 (프레임)
    const rampLen = secondsToFrames(P2_CONFIG.speed.ramp.lastS, fps);
    const canRamp = o.ramp && end !== null && end - o.inFrame >= secondsToFrames(P2_CONFIG.speed.ramp.minClipS, fps) && end - o.inFrame > rampLen;
    const rateField = o.rate !== 1 ? { rate: o.rate } : {};
    if (canRamp) {
      const split = end! - rampLen; // 앞부분은 [in, split) 을 고른 배속으로, 마지막 rampLen은 1배
      const a: MediaClip = { ...base, outFrame: split, ...rateField }; const b: MediaClip = { ...base, inFrame: split, outFrame: end!, end: 'hold' };
      const da = clipPlayFrames(a, src) ?? roomF; const db = clipPlayFrames(b, src) ?? rampLen;
      const fa = Math.max(minSceneFrames(fps), Math.min(da, Math.max(0, roomF - db))); const fb = Math.max(minSceneFrames(fps), Math.min(db, roomF));
      cut = Math.max(0, da + db - (fa + fb));
      const cross = Math.min(secondsToFrames(P2_CONFIG.speed.ramp.dissolveS, fps), Math.floor(fb / 2));
      out.push(photoScene({ id: 'scene-clip', name: 'Clip', order: out.length, startFrame: 0, durationFrames: fa, assetRefs: [o.clip!], mediaClip: a }, o.background));
      out.push(photoScene({ id: 'scene-clip-last', name: 'Clip', order: out.length, startFrame: 0, durationFrames: fb, assetRefs: [o.clip!], mediaClip: b,
        transition: cross > 0 ? { type: 'cross-dissolve', durationFrames: cross } : { type: 'cut', durationFrames: 0 } }, o.background));
      clipFrames = fa + fb;
    } else {
      const c: MediaClip = { ...base, ...(src !== null ? { outFrame: end } : {}), ...rateField };
      const d = clipPlayFrames(c, src) ?? secondsToFrames(UNKNOWN_CLIP_S, fps); // 길이를 모르면 5초 (편집기가 원본 길이를 알려 주면 다시 맞춘다)
      const f = Math.max(minSceneFrames(fps), Math.min(d, Math.max(roomF, minSceneFrames(fps))));
      cut = Math.max(0, d - f); clipFrames = f;
      out.push(photoScene({ id: 'scene-clip', name: 'Clip', order: out.length, startFrame: 0, durationFrames: f, assetRefs: [o.clip!], mediaClip: c }, o.background));
    }
  }
  const rest = (bricks.length ? frames(brickSeconds(bricks.length), fps) : 0) + clipFrames;
  // 최소 하나: 영상 전체 최소 길이(SCENE_LIMITS.minTotalSeconds)를 못 채울 때만 Final이 늘어난다 (Hold time의 아래 끝 — finalHoldMinS)
  const final = Math.max(frames(o.holdS, fps), secondsToFrames(SCENE_LIMITS.minTotalSeconds, fps) - rest);
  out.push(photoScene({ id: 'scene-final', name: 'Final', order: out.length, startFrame: 0, durationFrames: final, assetRefs: finalPhoto ? [finalPhoto] : [], mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' } }, o.background));
  return { scenes: out, clipCut: cut };
}

/** Final Brick 만들기. 영상이 없어도 만든다 (마지막 사진 직전 사진들 + Final), 사진이 한 장이면 Final만 */
export function buildFinalBrick(o: PhotoBuild): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS; const photos = o.photos; const clip = o.clip ?? o.extraAssets?.find((a) => a.kind === 'video')?.id ?? null;
  // 처음 Hold time: 사진이 모자라 5초(totalMinS)가 안 되면 Final이 그만큼 길다 (사진 1장 5초 · 2장 4.5초). 그 뒤에는 Hold time을 1초까지 줄일 수 있다 (영상 최소 3초 안에서)
  const first = Math.max(P2_CONFIG.finalBrick.hold.defaultS, P2_CONFIG.finalBrick.totalMinS - brickSeconds(lastBricksOf(photos).length));
  const holdS = clampHold(o.holdS ?? first, P2_CONFIG.finalBrick.hold);
  const rate = clipRateOf({ rate: o.rate });
  const assets = assetList(o, photos);
  const { scenes } = finalScenes({ photos, clip, clipSeconds: o.clipSeconds ?? null, inFrame: 0, outFrame: null, rate, ramp: !!o.ramp, holdS, fps, background: o.background, muted: true });
  let at = 0; const laid = scenes.map((x, i) => { const n = { ...x, order: i, startFrame: at }; at += x.durationFrames; return n; });
  const last = laid[laid.length - 1]!;
  const tracks = [...endingTracks(o, fps, last.startFrame, last.durationFrames), ...extraTracks(o, fps, at, last)];
  if (clip && !assets.some((a) => a.id === clip)) assets.push({ id: clip, kind: 'video' });
  return { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: Math.min(at, maxTotalFrames(fps)), work: { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null }, assets, scenes: laid, tracks, templateSlug: 'final-brick' };
}

export type FinalParts = {
  bricks: Scene | null; clipScenes: Scene[]; final: Scene; brickPhotos: string[]; finalPhoto: string | null; clipId: string | null;
  rate: number; ramp: boolean; holdS: number; inFrame: number; outFrame: number | null; muted: boolean;
};
/** Final Brick 스냅샷의 장면 · 클립 · 배속 · Hold time (장면에서 읽는다). 아니면 null */
export function finalBrickOf(s: ProjectSnapshot): FinalParts | null {
  if (s.templateSlug !== 'final-brick') return null;
  const list = sortedScenes(s.scenes); const final = list.find((x) => x.id === 'scene-final') ?? list[list.length - 1]; if (!final) return null;
  const bricks = list.find((x) => x.id === 'scene-bricks') ?? null;
  const a = list.find((x) => x.id === 'scene-clip') ?? null; const b = list.find((x) => x.id === 'scene-clip-last') ?? null;
  const ca = a?.mediaClip;
  return {
    bricks, clipScenes: [a, b].filter((x): x is Scene => !!x), final, brickPhotos: bricks?.assetRefs ?? [], finalPhoto: final.assetRefs[0] ?? null, clipId: a?.assetRefs[0] ?? null,
    rate: clipRateOf(ca ?? {}), ramp: !!b, holdS: final.durationFrames / s.fps, inFrame: ca?.inFrame ?? 0, outFrame: b ? b.mediaClip?.outFrame ?? null : ca?.outFrame ?? null, muted: ca?.muted ?? true,
  };
}

/** 영상 클립이 방 안에 들어가는지 · 얼마나 잘리는지 (Speed up to fit 한 줄). srcSeconds = 원본 길이 */
export function finalClipFit(s: ProjectSnapshot, srcSeconds: number | null | undefined): { playS: number; sceneS: number; roomS: number; cutS: number; fits: boolean; suggest: number } | null {
  const f = finalBrickOf(s); if (!f?.clipId || !srcSeconds || srcSeconds <= 0) return null;
  const clip: MediaClip = { fit: 'fill', inFrame: f.inFrame, outFrame: f.outFrame, end: 'hold', muted: true, rate: f.rate };
  const src = srcSeconds * s.fps; const roomS = clipRoomS(f.brickPhotos.length, Math.max(P2_CONFIG.finalBrick.hold.minS, f.holdS));
  const sceneS = f.clipScenes.reduce((n, x) => n + x.durationFrames, 0) / s.fps;
  const trimmed = (clipPlayFrames({ ...clip, rate: 1 }, src) ?? 0) / s.fps;
  // 램프가 켜져 있으면 마지막 lastS는 1배로 재생된다: (자른 길이 − lastS) ÷ 배속 + lastS
  const last = P2_CONFIG.speed.ramp.lastS; const ramped = f.ramp && trimmed > last;
  const playAt = (r: number) => (ramped ? (trimmed - last) / r + last : trimmed / r);
  const playS = playAt(f.rate);
  const quick = P2_CONFIG.speed.quick;
  const suggest = quick.find((r) => playAt(r) <= roomS + 1e-6) ?? quick[quick.length - 1]!;
  return { playS, sceneS, roomS, cutS: Math.max(0, playS - roomS), fits: playS <= roomS + 1e-6, suggest };
}

type FinalPatch = Partial<Pick<FinalParams, 'photos' | 'clip' | 'rate' | 'ramp' | 'holdS' | 'inFrame' | 'outFrame'>> & { clipSeconds?: number | null; muted?: boolean };
/** Final Brick을 다시 만든다 (사진 · 클립 · 배속 · 마지막 벽돌 느리게 · Hold time이 모두 이것). 글자 · 음악이 따라 옮긴다 */
export function setFinalBrick(s: ProjectSnapshot, patch: FinalPatch): OpResult {
  const f = finalBrickOf(s); if (!f) return { ok: false, reason: 'not-found' };
  const rate = patch.rate ?? f.rate;
  if (!(rate >= P2_CONFIG.speed.fine.min && rate <= P2_CONFIG.speed.fine.max)) return { ok: false, reason: 'out-of-range' };
  const clip = patch.clip !== undefined ? patch.clip : f.clipId;
  if (clip && !s.assets.some((a) => a.id === clip && a.kind === 'video')) return { ok: false, reason: 'not-found' };
  const photos = patch.photos ?? [...f.brickPhotos, ...(f.finalPhoto ? [f.finalPhoto] : [])];
  if (photos.some((id) => !s.assets.some((a) => a.id === id && a.kind === 'image'))) return { ok: false, reason: 'not-found' };
  const holdS = clampHold(patch.holdS ?? f.holdS, P2_CONFIG.finalBrick.hold);
  // 클립을 바꾸면 자르기는 처음부터
  const swapped = patch.clip !== undefined && patch.clip !== f.clipId;
  const { scenes } = finalScenes({
    photos, clip, clipSeconds: patch.clipSeconds ?? null, inFrame: swapped ? 0 : patch.inFrame ?? f.inFrame, outFrame: swapped ? null : patch.outFrame !== undefined ? patch.outFrame : f.outFrame,
    rate: swapped && patch.rate === undefined ? 1 : rate, ramp: patch.ramp ?? f.ramp, holdS, fps: s.fps, background: f.final.environment.background, muted: patch.muted ?? f.muted,
  });
  // 쓰지 않게 된 영상은 자산에 남긴다 (되돌리기 · 다시 고르기). 새 클립이 목록에 없으면 호출한 쪽이 먼저 더한다
  const keepFinal = scenes.map((x) => (x.id === 'scene-final' ? { ...x, mediaMotion: f.final.mediaMotion } : x));
  return placeScenes(s, mergeTemplateScenes(s, keepFinal.map((x) => ({ ...x, environment: f.final.environment }))));
}
/** Hold time의 아래 끝 (초): 보통 1초, 마지막 벽돌 · 영상이 모자라 영상 전체 최소 길이(3초)를 못 채우면 그만큼 (그 아래로는 못 줄인다) */
export function finalHoldMinS(s: ProjectSnapshot): number {
  const f = finalBrickOf(s); if (!f) return P2_CONFIG.finalBrick.hold.minS;
  const rest = (s.durationFrames - f.final.durationFrames) / s.fps;
  return Math.max(P2_CONFIG.finalBrick.hold.minS, Math.ceil((SCENE_LIMITS.minTotalSeconds - rest) / P2_CONFIG.finalBrick.hold.stepS) * P2_CONFIG.finalBrick.hold.stepS);
}
/** Speed up to fit: 들어가는 가장 낮은 Quick 배속 (8배로도 안 들어가면 8배) */
export function speedUpToFit(s: ProjectSnapshot, srcSeconds: number | null | undefined): OpResult {
  const fit = finalClipFit(s, srcSeconds); if (!fit) return { ok: false, reason: 'not-found' };
  return setFinalBrick(s, { rate: fit.suggest, clipSeconds: srcSeconds ?? null });
}

// ─────────────────────────── 크레딧 줄 (모든 사진 템플릿 — Words 묶음) ───────────────────────────

/** 지금 크레딧 줄의 글 (없으면 빈 글) */
export const photoCreditOf = (s: ProjectSnapshot): string => s.tracks.find((t) => t.id === CREDIT_TRACK)?.clips[0]?.text?.content ?? '';

/** 크레딧 줄 글자 수의 위쪽 끝 (코드포인트, TBD) */
export const CREDIT_MAX_CHARS = 120;

/**
 * 마지막 장면 위 제목 · 둘째 줄 · 크레딧 줄의 자리를 다시 놓는다 (크레딧 줄이 생기거나 없어질 때). 사람이 옮긴 글자(moved)는 그대로
 */
function restack(s: ProjectSnapshot, credit: boolean): ProjectSnapshot {
  const box = titleBox(s.aspect, credit);
  const slot = (id: string) => (id === 'text-title-1' ? box.title : id === 'text-sub-1' ? box.sub : id === 'text-credit-1' ? box.credit : null);
  return { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => { const b = slot(c.id); return b && !c.moved ? { ...c, box: b } : c; }) })) };
}

/**
 * 크레딧 줄 쓰기: 마지막 장면의 글자 클립 하나 (새 필드 없음). 비면 줄을 뺀다. 잠근 줄은 거절. 글자는 코드포인트 기준으로 CREDIT_MAX_CHARS까지
 */
export function setPhotoCredit(s: ProjectSnapshot, text: string): OpResult {
  const v = [...text.replace(/\s+/g, ' ').trimStart()].slice(0, CREDIT_MAX_CHARS).join('');
  const track = s.tracks.find((t) => t.id === CREDIT_TRACK); const mine = !!v.trim();
  if (track?.locked || track?.clips[0]?.locked) return { ok: false, reason: 'locked' };
  if (track) {
    if (!mine) return { ok: true, snapshot: relayoutResult(restack({ ...s, tracks: s.tracks.filter((t) => t !== track) }, false)) };
    if (track.clips[0]?.text?.content === v) return { ok: true, snapshot: s };
    return { ok: true, snapshot: relayoutResult({ ...s, tracks: s.tracks.map((t) => (t !== track ? t : { ...t, clips: t.clips.map((c, i) => (i ? c : { ...c, text: { binding: 'custom' as const, content: v } })) })) }) };
  }
  if (!mine) return { ok: true, snapshot: s };
  const all = sortedScenes(s.scenes); const last = all.find((x) => x.id === 'scene-final') ?? all.at(-1); if (!last) return { ok: false, reason: 'not-found' };
  const bg = last.environment.background;
  const fade = Math.min(secondsToFrames(0.3, s.fps), Math.floor(last.durationFrames / 3));
  const added: ProjectSnapshot = { ...s, tracks: [...s.tracks, creditTrack(s.aspect, v, bg, last.startFrame, last.durationFrames, fade)] };
  return { ok: true, snapshot: relayoutResult(restack(added, true)) };
}


// ─────────────────────────── 영상 장면의 배속 (Fine-tune · Final Brick 밖에서도) ───────────────────────────

/**
 * 영상 장면의 배속을 바꾼다: 클립의 배속과 장면 길이(= 자른 길이 ÷ 배속, 최소 1초)를 한 번에 (되돌리기 한 단계). 뒤 장면 · 글자 · 음악이 따라 옮긴다.
 * 원본 길이를 모르면 길이는 그대로. 1배는 필드를 쓰지 않는다. 범위(0.25~32) 밖 · 영상 장면이 아니면 거절
 */
export function setClipRate(s: ProjectSnapshot, sceneId: string, rate: number, sourceFrames?: number | null): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const id = sc.assetRefs[0];
  if (sc.kind !== 'media' || !id || !s.assets.some((a) => a.id === id && a.kind === 'video')) return { ok: false, reason: 'out-of-range' };
  if (!(rate >= P2_CONFIG.speed.fine.min && rate <= P2_CONFIG.speed.fine.max)) return { ok: false, reason: 'out-of-range' };
  const { rate: _old, ...rest } = mediaClipOf(sc); void _old;
  const next: MediaClip = rate === 1 ? rest : { ...rest, rate };
  const play = clipPlayFrames(next, sourceFrames);
  const dur = play === null ? sc.durationFrames : Math.max(editMinSceneFrames(s.fps), play);
  const t = sc.transition;
  return placeScenes(s, s.scenes.map((x) => (x.id === sceneId ? { ...x, mediaClip: next, durationFrames: dur, transition: t.type === 'cut' ? t : { ...t, durationFrames: Math.min(t.durationFrames, dur) } } : x)));
}
