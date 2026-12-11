// Media Lab v2 편집기 Text 패널(MLE04)의 순수 편집: 글자 더하기(프리셋) · 안전영역 안의 자리 · 크기에 맞춘 상자 높이 · 나타나는 때 · 페이드.
// 상자는 출력 화면 기준 0..1, 높이 = 줄 수 × 줄 높이 — 내보내기(render-plan wrapText · LINE_HEIGHT)가 같은 상자에서 같은 줄 수를 쓴다
import { MEDIA_CONFIG } from '../media-config';
import { TEXT_STYLE_CONFIG } from '../media-text-style-config';
import { wrappedLineCount } from './text-measure';
import { TEXT_EDIT_CONFIG, TEXT_PRESETS, type TextPlace, type TextPresetId } from '../media-editor-text-config';
import { LINE_HEIGHT } from '../media-export/render-plan';
import { addClip, addTrack, createClip, uniqueId, type OpResult } from './ops';
import { overlappingClips, secondsToFrames, type Box, type Clip, type MediaAspect, type ProjectSnapshot, type TextStyle, type Track } from './schema';
import { safeZoneRect, textOutsideSafeZone } from './text';

const e = 1e-6;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 글자 한 줄의 높이 (화면 높이에 대한 비율) */
export function lineHeightFrac(aspect: MediaAspect, size: number): number {
  const [w, h] = MEDIA_CONFIG.image.size[aspect];
  return (size * LINE_HEIGHT * (Math.min(w, h) / 1080)) / h;
}
/** 상자에 들어가는 줄 수 (내보내기의 maxLines와 같은 계산) */
export function boxLines(aspect: MediaAspect, box: Box, size: number): number {
  return Math.max(1, Math.floor(box.h / lineHeightFrac(aspect, size) + 0.5));
}

/**
 * 글자 text가 폭 widthFrac(화면 폭에 대한 비율)의 상자에 들어가려면 몇 줄인가 (글꼴 넓이 표로 어림 — 그리는 쪽과 같은 wrapText 나누기). 최대 max.
 * 배경 상자가 있으면 글자는 양옆 padX 안쪽에 놓이므로 그만큼 좁게 센다 (text-look layoutText) — 안 그러면 마지막 줄이 …로 잘린다
 */
export function textLinesNeeded(aspect: MediaAspect, text: string, widthFrac: number, st: Pick<TextStyle, 'size' | 'weight' | 'background'>, max = 3): number {
  const [w] = MEDIA_CONFIG.image.size[aspect];
  const px = (st.size * Math.min(...MEDIA_CONFIG.image.size[aspect])) / 1080;
  const inner = widthFrac * w - (st.background ? 2 * TEXT_STYLE_CONFIG.background.padX * px : 0);
  return Math.max(1, Math.min(max, wrappedLineCount(text, Math.max(1, inner), px, st.weight)));
}

/** 상자를 안전영역 안으로 (넓으면 줄이고, 밖이면 안으로 민다) */
export function clampToSafe(aspect: MediaAspect, box: Box): Box {
  const z = safeZoneRect(aspect);
  const w = Math.min(box.w, z.w), h = Math.min(box.h, z.h);
  return { x: clamp(box.x, z.x, z.x + z.w - w), y: clamp(box.y, z.y, z.y + z.h - h), w, h };
}

/**
 * 화면 밖으로 사라지지만 않게 (안전영역은 안내일 뿐 — 사람이 옮긴 글자는 안전영역 밖 · 가장자리에 둘 수 있다): 상자 폭 · 높이의
 * TEXT_EDIT_CONFIG.keepOnScreen만큼은 화면(0..1) 안에 남긴다. 크기는 그대로
 */
export function clampBoxOnScreen(box: Box): Box {
  const k = TEXT_EDIT_CONFIG.keepOnScreen;
  return { ...box, x: clamp(box.x, -box.w * (1 - k), 1 - box.w * k), y: clamp(box.y, -box.h * (1 - k), 1 - box.h * k) };
}

/**
 * 사람이 옮긴 글자(Clip.moved)의 상자를 새 글자 크기 · 줄 수에 맞춘다: 자리(x · y)는 그대로, 높이 = 줄 수 × 새 줄 높이 — 화면 안에만.
 * 줄 수는 지금 상자의 줄 수와 want(그 비율에서 잰 필요한 줄 수) 중 큰 것 (사람이 늘린 줄 수를 줄이지 않는다). 프로젝트 비율의 box와 비율마다 따로 둔 boxes 모두에
 */
export function refitMovedBoxes(c: Pick<Clip, 'box' | 'boxes'>, aspect: MediaAspect, from: number, to: number, want?: (a: MediaAspect) => number): Pick<Clip, 'box' | 'boxes'> {
  const fit = (a: MediaAspect, b: Box): Box => clampBoxOnScreen({ ...b, h: Math.max(boxLines(a, b, from), want?.(a) ?? 1) * lineHeightFrac(a, to) });
  return { box: c.box ? fit(aspect, c.box) : null, ...(c.boxes ? { boxes: Object.fromEntries(Object.entries(c.boxes).map(([a, b]) => [a, fit(a as MediaAspect, b!)])) as Clip['boxes'] } : {}) };
}

/** 아홉 자리 중 하나에 놓는다 (크기는 그대로) */
export function placeBox(aspect: MediaAspect, box: Pick<Box, 'w' | 'h'>, place: TextPlace): Box {
  const z = safeZoneRect(aspect); const w = Math.min(box.w, z.w), h = Math.min(box.h, z.h);
  const [v, hz] = place.split('-') as ['top' | 'middle' | 'bottom', 'left' | 'center' | 'right'];
  const x = hz === 'left' ? z.x : hz === 'right' ? z.x + z.w - w : z.x + (z.w - w) / 2;
  const y = v === 'top' ? z.y : v === 'bottom' ? z.y + z.h - h : z.y + (z.h - h) / 2;
  return { x, y, w, h };
}

/** 상자가 아홉 자리 중 하나에 딱 놓여 있으면 그 자리, 아니면 null (끌어 옮긴 자리) */
export function boxPlace(aspect: MediaAspect, box: Box): TextPlace | null {
  for (const p of ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const) {
    const b = placeBox(aspect, box, p);
    if (Math.abs(b.x - box.x) < e && Math.abs(b.y - box.y) < e) return p;
  }
  return null;
}

/** 새 글자 상자: 안전영역 폭의 일부 × 줄 수 */
export function textBox(aspect: MediaAspect, size: number, lines: number, place: TextPlace): Box {
  const z = safeZoneRect(aspect);
  return placeBox(aspect, { w: z.w * TEXT_EDIT_CONFIG.boxWidth, h: lineHeightFrac(aspect, size) * lines }, place);
}

/** 높이를 바꾼 상자의 자리: 아홉 자리면 그 자리, 안전영역 안이던 상자는 안에, 사람이 안전영역 밖에 둔 상자는 그 자리 그대로(화면 안에만) */
function keepPlace(aspect: MediaAspect, box: Box, next: Box): Box {
  const place = boxPlace(aspect, box);
  return place ? placeBox(aspect, next, place) : textOutsideSafeZone(aspect, box) ? clampBoxOnScreen(next) : clampToSafe(aspect, next);
}

/**
 * 글자 크기를 바꾼 뒤의 상자: 줄 수는 그대로, 높이를 새 크기에 맞춘다.
 * 아홉 자리에 놓여 있었으면 그 자리를 지키고(아래 자리면 아래 끝이 그대로), 아니면 위 끝을 지킨다 — 안전영역 안이던 글자는 안에, 밖에 둔 글자는 밖 그대로
 */
export function resizeTextBox(aspect: MediaAspect, box: Box, from: number, to: number): Box {
  const lines = boxLines(aspect, box, from);
  return keepPlace(aspect, box, { ...box, h: lineHeightFrac(aspect, to) * lines });
}

/** 상자 높이를 줄 수에 맞춘다 (Lines 칸). 자리는 resizeTextBox와 같은 규칙 */
export function setTextLines(aspect: MediaAspect, box: Box, size: number, lines: number): Box {
  return keepPlace(aspect, box, { ...box, h: lineHeightFrac(aspect, size) * Math.max(1, Math.round(lines)) });
}

/** 끌어 옮기기 · 숫자 칸: 상자 왼쪽 위를 (x, y)로. 안전영역 밖도 된다 (안내일 뿐) — 화면 밖으로 사라지지만 않게 */
export const moveTextBox = (aspect: MediaAspect, box: Box, x: number, y: number): Box => { void aspect; return clampBoxOnScreen({ ...box, x, y }); };

/** 페이드 길이: 둘을 더해 클립보다 길지 않게 (바꾼 쪽을 지킨다) */
export function clampFades(durationFrames: number, fadeIn: number, fadeOut: number, keep: 'in' | 'out'): { fadeInFrames: number; fadeOutFrames: number } {
  const i = clamp(Math.round(fadeIn), 0, durationFrames), o = clamp(Math.round(fadeOut), 0, durationFrames);
  if (i + o <= durationFrames) return { fadeInFrames: i, fadeOutFrames: o };
  return keep === 'in' ? { fadeInFrames: i, fadeOutFrames: durationFrames - i } : { fadeInFrames: durationFrames - o, fadeOutFrames: o };
}

/** [start, start + dur)가 그 트랙의 클립과 겹치지 않는지 */
export const fitsOnTrack = (t: Track, start: number, dur: number, skip?: string) =>
  !t.locked && !overlappingClips([...t.clips.filter((c) => c.id !== skip), { id: '\u0000new', startFrame: start, durationFrames: dur }]).length;

/**
 * 클립 하나를 그 종류의 트랙에 더한다: 겹치지 않는 첫 트랙, 없으면 새 트랙 (되돌리기 한 단계가 되게 스냅샷 하나로)
 */
export function addClipToFreeTrack(s: ProjectSnapshot, clip: Clip, trackName?: string): OpResult & { clipId?: string; trackId?: string } {
  const type = clip.type as Track['type'];
  let snapshot = s;
  let track = s.tracks.find((t) => t.type === type && fitsOnTrack(t, clip.startFrame, clip.durationFrames));
  if (!track) {
    const r = addTrack(s, type, trackName); if (!r.ok || !r.trackId) return r.ok ? { ok: false, reason: 'not-found' } : r;
    snapshot = r.snapshot; track = snapshot.tracks.find((t) => t.id === r.trackId)!;
  }
  const r = addClip(snapshot, track.id, clip);
  return r.ok ? { ...r, clipId: clip.id, trackId: track.id } : r;
}

/** 클립의 시작 · 길이: frame에서 시작해 seconds만큼, 끝을 넘으면 앞으로 당긴다 */
export function spanAt(s: ProjectSnapshot, frame: number, seconds: number): { startFrame: number; durationFrames: number } {
  const dur = clamp(secondsToFrames(seconds, s.fps), 1, s.durationFrames);
  const start = clamp(Math.round(frame), 0, s.durationFrames - dur);
  return { startFrame: start, durationFrames: dur };
}

/** MLE04 왼쪽 목록에서 글자 더하기: 프리셋의 바인딩 · 모양 · 자리, 재생 헤드에서 시작 */
export function addTextPreset(s: ProjectSnapshot, preset: TextPresetId, frame: number, o: { color?: string } = {}): OpResult & { clipId?: string; trackId?: string } {
  const p = TEXT_PRESETS[preset];
  const style: TextStyle = { ...p.style, ...(o.color ? { color: o.color } : {}) };
  const span = spanAt(s, frame, p.seconds);
  const clip = createClip({
    id: uniqueId(s, 'text'), type: 'text', ...span,
    fadeInFrames: Math.min(secondsToFrames(0.3, s.fps), Math.floor(span.durationFrames / 3)),
    box: textBox(s.aspect, style.size, p.lines, p.place), text: { binding: p.binding, content: '' }, textStyle: style,
  });
  return addClipToFreeTrack(s, clip);
}
