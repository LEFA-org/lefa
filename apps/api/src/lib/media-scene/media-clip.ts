// 사진 · 영상 장면의 놓는 법과 영상 클립 (ML-004 · N4.5d: fit/fill · 자르기 · 되풀이/멈춤 · 소리) + 그림 · 로고 · 도형 얹기 (ML-020 Elements).
// 순수 — 편집기 · 미리보기 · 내보내기 · 테스트가 같이 쓴다. 규칙을 어기면 바꾸지 않고 { ok: false, reason }을 돌려준다
import { P2_CONFIG } from '../media-physical-p2-config';
import { setPhotoEdit } from './photo-edit';
import { addClip, addTrack, createClip, removeClip, updateScene, type OpResult } from './ops';
import { aspectRatio, overlappingClips, type Box, type MediaAspect, type MediaClip, type ProjectSnapshot, type Scene } from './schema';
import { safeZoneEdges, safeZoneRect } from './text';

/** 영상은 처음에 소리를 끈다 (찍을 때의 잡음이 음악 위에 깔리지 않게 — 켜는 것은 사람이 고른다) */
export const DEFAULT_MEDIA_CLIP: MediaClip = { fit: 'fill', inFrame: 0, outFrame: null, end: 'loop', muted: true };
export const mediaClipOf = (sc: Pick<Scene, 'mediaClip'>): MediaClip => ({ ...DEFAULT_MEDIA_CLIP, ...(sc.mediaClip ?? {}) });
/** 영상 클립의 배속 (없으면 1배). 범위 밖의 값은 범위 안으로 — 손으로 고친 스냅샷이 0이나 음수로 나눗셈을 깨지 않게 */
export const clipRateOf = (clip: Pick<MediaClip, 'rate'>): number => {
  const r = clip.rate; if (typeof r !== 'number' || !Number.isFinite(r)) return 1;
  return Math.min(P2_CONFIG.speed.fine.max, Math.max(P2_CONFIG.speed.fine.min, r));
};
/** 1배가 아니면 소리는 늘 꺼진다 (저장된 muted는 그대로 둔다 — 1배로 돌리면 이전 선택이 돌아온다) */
export const clipMutedNow = (clip: Pick<MediaClip, 'muted' | 'rate'>): boolean => clip.muted || clipRateOf(clip) !== 1;

/** 원본 안에서 쓰는 길이 (프레임): 자른 끝(원본보다 길면 원본 끝) − 시작. 원본 길이도 끝도 모르면 null */
export function trimmedFrames(clip: MediaClip, sourceFrames?: number | null): number | null {
  const src = sourceFrames != null && sourceFrames > 0 ? Math.floor(sourceFrames) : null;
  const out = clip.outFrame !== null ? (src !== null ? Math.min(clip.outFrame, src) : clip.outFrame) : src;
  return out === null ? null : Math.max(1, out - clip.inFrame);
}

/** 장면 로컬 프레임 → 원본 프레임. 자른 길이보다 장면이 길면 loop는 처음부터, hold는 마지막 프레임에 멈춘다 (프레임만으로 정해진다 — 스크럽해도 같다). 배속(rate)은 장면 프레임에 곱한다 */
export function mediaSourceFrame(clip: MediaClip, localFrame: number, sourceFrames?: number | null): number {
  const f = Math.floor(Math.max(0, Math.floor(localFrame)) * clipRateOf(clip) + 1e-9);
  const len = trimmedFrames(clip, sourceFrames);
  if (len === null) return clip.inFrame + f;
  return clip.inFrame + (clip.end === 'loop' ? f % len : Math.min(f, len - 1));
}

/** 클립이 이 배속으로 재생되는 길이 (장면 프레임, 최소 1프레임): 자른 길이 ÷ 배속. 원본 길이를 모르면 null */
export function clipPlayFrames(clip: MediaClip, sourceFrames?: number | null): number | null {
  const len = trimmedFrames(clip, sourceFrames);
  return len === null ? null : Math.max(1, Math.round(len / clipRateOf(clip)));
}

/**
 * 장면의 놓는 법 · 자르기 바꾸기. 시작은 0 이상, 끝은 시작보다 뒤(원본 길이를 알면 그 안으로 줄인다). 원본 끝까지 쓰려면 outFrame: null.
 * 사진 · 영상 장면이 아니면 거절
 */
export function setMediaClip(s: ProjectSnapshot, sceneId: string, patch: Partial<MediaClip>, sourceFrames?: number | null): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId);
  if (!sc) return { ok: false, reason: 'not-found' };
  if (sc.kind !== 'media') return { ok: false, reason: 'out-of-range' };
  const next: MediaClip = { ...mediaClipOf(sc), ...patch };
  if (next.rate !== undefined && !(next.rate >= P2_CONFIG.speed.fine.min && next.rate <= P2_CONFIG.speed.fine.max)) return { ok: false, reason: 'out-of-range' };
  if (next.rate === 1) delete next.rate; // 1배는 쓰지 않은 것과 같다 — 예전 스냅샷과 같은 모양
  const src = sourceFrames != null && sourceFrames > 0 ? Math.floor(sourceFrames) : null;
  next.inFrame = Math.round(next.inFrame);
  if (next.outFrame !== null) next.outFrame = Math.round(src !== null ? Math.min(next.outFrame, src) : next.outFrame);
  if (next.inFrame < 0 || (src !== null && next.inFrame >= src)) return { ok: false, reason: 'out-of-range' };
  if (next.outFrame !== null && next.outFrame <= next.inFrame) return { ok: false, reason: 'too-short' };
  return updateScene(s, sceneId, { mediaClip: next });
}

/** 영상 장면의 소리 (내보내기 믹스 · 미리보기): 소리를 켠 영상 장면마다 원본의 어느 곳을 언제 트는지 (초). 되풀이면 조각을 이어 붙인다 */
export type VideoAudioSegment = { sceneId: string; assetId: string; when: number; offset: number; duration: number };
export function videoAudioPlan(s: ProjectSnapshot, sourceSeconds: (assetId: string) => number | null | undefined): VideoAudioSegment[] {
  const kinds = new Map(s.assets.map((a) => [a.id, a.kind]));
  const out: VideoAudioSegment[] = [];
  for (const sc of s.scenes) {
    const id = sc.assetRefs[0];
    if (sc.kind !== 'media' || !id || kinds.get(id) !== 'video') continue;
    const clip = mediaClipOf(sc); if (clipMutedNow(clip)) continue; // 배속이 1이 아니면 소리가 없다
    const secs = sourceSeconds(id); const len = trimmedFrames(clip, secs != null ? secs * s.fps : null);
    const span = len === null ? sc.durationFrames : clip.end === 'loop' ? len : Math.min(len, sc.durationFrames);
    for (let at = 0; at < sc.durationFrames; at += span) {
      const d = Math.min(span, sc.durationFrames - at);
      out.push({ sceneId: sc.id, assetId: id, when: (sc.startFrame + at) / s.fps, offset: clip.inFrame / s.fps, duration: d / s.fps });
      if (len !== null && clip.end === 'hold') break; // 멈춘 화면 뒤에는 소리가 없다
    }
  }
  return out;
}

// ── Elements: 그림 · 로고 · 도형 (overlay 트랙의 클립) ──
export const ELEMENT_POSITIONS = ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'] as const;
export type ElementPosition = (typeof ELEMENT_POSITIONS)[number];
/** 새로 얹는 것의 크기 (짧은 변에 대한 비율) · 고를 수 있는 범위. TBD — 사람이 정하지 않은 임시값 */
export const ELEMENT_CONFIG = { size: 0.22, minSize: 0.05, maxSize: 0.6 } as const;

/** 화면 픽셀로 정사각형인 상자 (짧은 변의 size배). 출력 비율마다 0..1 값이 다르다 */
export function squareBox(aspect: MediaAspect, size: number): Pick<Box, 'w' | 'h'> {
  const r = aspectRatio(aspect); // 가로 / 세로
  return r <= 1 ? { w: size, h: size * r } : { w: size / r, h: size };
}

/** 안전영역 안의 자리 (구석 · 가운데). size = 짧은 변에 대한 비율 */
export function elementBox(aspect: MediaAspect, position: ElementPosition, size: number = ELEMENT_CONFIG.size): Box {
  const z = safeZoneRect(aspect); const { w, h } = squareBox(aspect, Math.min(ELEMENT_CONFIG.maxSize, Math.max(ELEMENT_CONFIG.minSize, size)));
  const left = z.x, right = z.x + z.w - w, top = z.y, bottom = z.y + z.h - h;
  const at: Record<ElementPosition, [number, number]> = {
    'top-left': [left, top], 'top-right': [right, top], center: [z.x + (z.w - w) / 2, z.y + (z.h - h) / 2], 'bottom-left': [left, bottom], 'bottom-right': [right, bottom],
  };
  const [x, y] = at[position];
  return { x, y, w, h };
}

/** 상자가 어느 자리에 가장 가까운지 (패널의 "Position" 값) */
export function elementPositionOf(aspect: MediaAspect, box: Box): ElementPosition {
  const size = elementSizeOf(aspect, box);
  const d = (p: ElementPosition) => { const b = elementBox(aspect, p, size); return Math.hypot(b.x - box.x, b.y - box.y); };
  return [...ELEMENT_POSITIONS].sort((a, b) => d(a) - d(b))[0]!;
}
/** 상자의 크기 (짧은 변에 대한 비율) */
export const elementSizeOf = (aspect: MediaAspect, box: Box) => (aspectRatio(aspect) <= 1 ? box.w : box.h);

/** 안전영역 밖으로 나간 상자를 안으로 (크기가 넘치면 줄인다) — "Move inside the safe zone" */
export function fitInSafeZone(aspect: MediaAspect, box: Box): Box {
  const z = safeZoneRect(aspect);
  const w = Math.min(box.w, z.w), h = Math.min(box.h, z.h);
  return { x: Math.min(Math.max(box.x, z.x), z.x + z.w - w), y: Math.min(Math.max(box.y, z.y), z.y + z.h - h), w, h };
}
export const elementOutsideSafeZone = (aspect: MediaAspect, box: Box) => safeZoneEdges(aspect, box).length > 0;

export type ElementKind = 'image' | 'shape';
export type AddElement = {
  /** 그림 · 로고: 프로젝트의 사진 파일 id. 없으면 도형 */
  assetId?: string | null; shape?: 'rect' | 'ellipse';
  name?: string; position?: ElementPosition; size?: number;
  /** 없으면 영상 처음부터 끝까지 */
  startFrame?: number; durationFrames?: number;
};

/** 얹을 것 하나: 자기 트랙(겹치지 않게 — 위에 그린다)에 클립 하나. 그림이면 그 사진을 스냅샷 자산에 더한다 */
export function addElement(s: ProjectSnapshot, o: AddElement): OpResult & { clipId?: string; trackId?: string } {
  const image = !!o.assetId;
  const have = image ? s.assets.find((a) => a.id === o.assetId) : null;
  if (have && have.kind !== 'image') return { ok: false, reason: 'out-of-range' };
  const base = image && !have ? { ...s, assets: [...s.assets, { id: o.assetId!, kind: 'image' as const }] } : s;
  const t = addTrack(base, 'overlay', o.name ?? (image ? 'Image' : 'Shape'));
  if (!t.ok || !t.trackId) return t;
  const start = Math.max(0, Math.min(s.durationFrames - 1, Math.round(o.startFrame ?? 0)));
  const dur = Math.max(1, Math.min(s.durationFrames - start, Math.round(o.durationFrames ?? s.durationFrames - start)));
  const clipId = `${t.trackId}-clip`;
  const clip = createClip({
    id: clipId, type: 'overlay', startFrame: start, durationFrames: dur, box: elementBox(s.aspect, o.position ?? 'top-right', o.size),
    assetId: image ? o.assetId! : null, shape: image ? null : o.shape ?? 'rect', opacity: image ? 1 : 0.9,
  });
  const r = addClip(t.snapshot, t.trackId, clip);
  return r.ok ? { ...r, clipId, trackId: t.trackId } : r;
}

/** 얹은 것 지우기: 클립과, 비게 된 그 트랙 */
export function removeElement(s: ProjectSnapshot, clipId: string): OpResult {
  const track = s.tracks.find((t) => t.type === 'overlay' && t.clips.some((c) => c.id === clipId));
  if (!track) return { ok: false, reason: 'not-found' };
  const r = removeClip(s, clipId);
  if (!r.ok) return r;
  return { ok: true, snapshot: { ...r.snapshot, tracks: r.snapshot.tracks.filter((t) => t.id !== track.id || t.clips.length > 0) } };
}

/** 얹은 것이 보이는 때 (영상 전체 · 한 장면): 시작 · 길이를 한 번에 (원본 in은 0부터 — 그림은 시간이 없다). 같은 트랙의 다른 조각과 겹치면 거절 */
export function setElementTiming(s: ProjectSnapshot, clipId: string, startFrame: number, durationFrames: number): OpResult {
  const track = s.tracks.find((t) => t.type === 'overlay' && t.clips.some((c) => c.id === clipId));
  const c = track?.clips.find((x) => x.id === clipId);
  if (!track || !c) return { ok: false, reason: 'not-found' };
  if (track.locked || c.locked) return { ok: false, reason: 'locked' };
  const start = Math.round(startFrame), dur = Math.round(durationFrames);
  if (dur < 1) return { ok: false, reason: 'too-short' };
  if (start < 0 || start + dur > s.durationFrames) return { ok: false, reason: 'out-of-range' };
  const next = { ...c, startFrame: start, durationFrames: dur, inFrame: 0, outFrame: dur, fadeInFrames: Math.min(c.fadeInFrames, dur), fadeOutFrames: Math.min(c.fadeOutFrames, dur) };
  const clips = track.clips.map((x) => (x === c ? next : x));
  if (overlappingClips(clips).length) return { ok: false, reason: 'overlap' };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === track ? { ...t, clips } : t)) } };
}

/** 스냅샷이 이 파일을 쓰는지 (장면 · 장면의 배경 사진 · 보이든 숨겼든 모든 클립) — 프로젝트에서 파일을 빼기 전에 */
export function assetInUse(s: ProjectSnapshot, assetId: string): boolean {
  return s.scenes.some((sc) => sc.assetRefs.includes(assetId) || sc.environment.backgroundImage?.assetId === assetId) || s.tracks.some((t) => t.clips.some((c) => c.assetId === assetId));
}
/** 쓰지 않는 파일을 스냅샷 자산 목록에서 뺀다 (프로젝트에서 그 파일을 지운 뒤). 쓰고 있으면 그대로 */
export function forgetAsset(s: ProjectSnapshot, assetId: string): ProjectSnapshot {
  if (assetInUse(s, assetId) || !s.assets.some((a) => a.id === assetId)) return s;
  return setPhotoEdit({ ...s, assets: s.assets.filter((a) => a.id !== assetId) }, assetId, { crop: undefined, brightness: undefined });
}
