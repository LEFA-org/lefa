// Fine-tune 타임라인 조작 (슬라이스 A): 줄 잠금 · 숨김, 클립 복제 · 붙여넣기 · 앞/뒤 자르기 · 리플 삭제, 사용자 마커.
// 모두 순수 — 스냅샷을 바꾸지 않고 새 스냅샷을 돌려준다. 규칙을 어기면 바꾸지 않고 이유를 돌려준다 (ops.ts와 같은 모양).
// 숨김 · 잠금의 뜻은 evaluate()가 읽는 그대로다: 숨긴 줄은 미리보기 · 내보내기에서 빠지고(소리는 음소거), 잠긴 줄 · 클립은 끌기 · 자르기 · 고치기가 막힌다
import { addClip, addTrack, trimClip, uniqueId, updateClip, type OpError, type OpResult } from './ops';
import { fitsOnTrack } from './text-edit';
import { splitTextAnim } from './text-anim';
import { SCENE_LIMITS, normalizeMarkers, type Clip, type Marker, type ProjectSnapshot, type Track } from './schema';

/** 새로 만든 클립 · 줄을 알려 주는 결과. note = 일은 했지만 알릴 것이 있다 (리플이 잠긴 클립 앞에서 멈췄다) */
export type TimelineResult = OpResult & { created?: string; trackId?: string; note?: 'ripple-stopped' | 'marker-exists' };
const fail = (reason: OpError, ids?: string[]): TimelineResult => ({ ok: false, reason, ...(ids ? { ids } : {}) });

function locate(s: ProjectSnapshot, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of s.tracks) { const clip = track.clips.find((c) => c.id === clipId); if (clip) return { track, clip }; }
  return null;
}
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** 복사본을 놓을 수 있는 다른 줄: 안 잠겼고 안 숨겼고 겹치지 않는다 (숨긴 줄에 놓으면 복사본이 안 보여 헷갈린다) */
const freeFor = (t: Track, start: number, dur: number) => !t.hidden && fitsOnTrack(t, start, dur);

// ── 줄 잠금 · 숨김 ──
/** 줄의 잠금 · 숨김 (음원 줄의 숨김은 음소거). 잠긴 줄도 이 연산으로 풀 수 있다 */
export function setTrackFlags(s: ProjectSnapshot, trackId: string, patch: { locked?: boolean; hidden?: boolean }): TimelineResult {
  const tr = s.tracks.find((t) => t.id === trackId); if (!tr) return fail('not-found');
  const next = { ...tr, ...(patch.locked !== undefined ? { locked: patch.locked } : {}), ...(patch.hidden !== undefined ? { hidden: patch.hidden } : {}) };
  if (next.locked === tr.locked && next.hidden === tr.hidden) return { ok: true, snapshot: s };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === tr ? next : t)) } };
}

// ── 클립 ──
/** 리플 삭제: 지우고, 같은 줄의 뒤 클립을 지운 길이만큼 왼쪽으로 당긴다. 잠긴 클립을 만나면 거기서 멈춘다 (그 뒤는 그대로 — note로 알린다) */
export function rippleDeleteClip(s: ProjectSnapshot, clipId: string): TimelineResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  const { track, clip } = at; const end = clip.startFrame + clip.durationFrames;
  const later = track.clips.filter((c) => c !== clip && c.startFrame >= end).sort((a, b) => a.startFrame - b.startFrame);
  const pull = new Set<string>(); let stopped = false;
  for (const c of later) { if (c.locked) { stopped = true; break; } pull.add(c.id); }
  const clips = track.clips.filter((c) => c !== clip).map((c) => (pull.has(c.id) ? { ...c, startFrame: c.startFrame - clip.durationFrames } : c));
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === track ? { ...t, clips } : t)) }, ...(stopped ? { note: 'ripple-stopped' as const } : {}) };
}

/**
 * 재생 헤드 앞 · 뒤 자르기 (Q · W): before = 앞쪽을 잘라 내고 뒤를 남긴다, after = 뒤쪽을 잘라 내고 앞을 남긴다. 클립 안쪽(양 끝 제외)에서만.
 * 나누기(splitClip)와 같은 규칙: 남는 조각이 앞이면 Out 애니메이션 · 페이드를, 뒤면 In 을 잃고, 다른 쪽 페이드는 새 길이를 넘지 않는다 (Loop는 그대로)
 */
export function cutClip(s: ProjectSnapshot, clipId: string, side: 'before' | 'after', frame: number): TimelineResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  const c = at.clip; const f = Math.round(frame); const end = c.startFrame + c.durationFrames;
  if (f <= c.startFrame || f >= end) return fail('out-of-range');
  const r = trimClip(s, clipId, side === 'before' ? 'start' : 'end', f); if (!r.ok) return r;
  const d = side === 'before' ? end - f : f - c.startFrame;
  const fades = side === 'before' ? { fadeInFrames: 0, fadeOutFrames: Math.min(c.fadeOutFrames, d) } : { fadeInFrames: Math.min(c.fadeInFrames, d), fadeOutFrames: 0 };
  // 남는 조각: after = 앞 조각(splitClip의 left), before = 뒤 조각(right)
  return updateClip(r.snapshot, clipId, { ...fades, ...splitTextAnim(c, side === 'before' ? 'right' : 'left') });
}

/** 클립의 복사본을 [start, start + 길이)에 놓는다: 먼저 고른 줄, 겹치면 같은 종류의 빈 줄, 없으면 새 줄 (원본 줄 이름으로). 새 id · 잠금 풀림 */
function placeCopy(s: ProjectSnapshot, src: Clip, start: number, preferred: Track | null, newTrackName?: string): TimelineResult {
  const dur = src.durationFrames;
  if (dur > s.durationFrames) return fail('out-of-range');
  const at = clamp(Math.round(start), 0, s.durationFrames - dur);
  const type = src.type as Track['type'];
  const clip: Clip = { ...src, id: uniqueId(s, src.type), startFrame: at, locked: false };
  let snapshot = s;
  let track = preferred && fitsOnTrack(preferred, at, dur) ? preferred : s.tracks.find((t) => t.type === type && freeFor(t, at, dur));
  if (!track) {
    if (s.tracks.filter((t) => t.type === type).length >= SCENE_LIMITS.maxTracksPerType) return fail('no-room');
    const made = addTrack(s, type, newTrackName); if (!made.ok || !made.trackId) return made.ok ? fail('not-found') : made;
    snapshot = made.snapshot; track = snapshot.tracks.find((t) => t.id === made.trackId)!;
  }
  const r = addClip(snapshot, track.id, clip);
  return r.ok ? { ...r, created: clip.id, trackId: track.id } : r;
}

/** 복제: 원본 바로 뒤에. 원본이 잠겼거나 줄이 잠겼으면 막는다 (복사본이 같은 줄에 놓이니) */
export function duplicateClip(s: ProjectSnapshot, clipId: string): TimelineResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  // 바로 뒤가 영상 끝을 넘으면 복제하지 않는다 (끝으로 당겨 같은 시간에 쌓지 않는다)
  const start = at.clip.startFrame + at.clip.durationFrames;
  if (start + at.clip.durationFrames > s.durationFrames) return fail('out-of-range');
  return placeCopy(s, at.clip, start, at.track, at.track.name);
}

/**
 * 붙여넣기: 복사해 둔 클립을 재생 헤드(frame)에 놓는다. 놓을 줄은 고른 줄(targetTrackId) → 복사한 줄(sourceTrackId) → 같은 종류의 첫 줄.
 * 그 줄이 잠겼으면 막고(ids = 그 줄), 겹치면 같은 종류의 빈 줄 · 새 줄로 간다
 */
export function pasteClip(s: ProjectSnapshot, copied: Clip, o: { frame: number; sourceTrackId?: string; targetTrackId?: string }): TimelineResult {
  const type = copied.type;
  // 복사한 뒤 파일이 지워졌으면(음악 없애기 · 사진 지우기) 붙여넣지 않는다 — 없는 파일을 가리키는 클립은 저장이 막힌다
  if (copied.assetId && !s.assets.some((a) => a.id === copied.assetId)) return fail('asset-gone');
  const sameKind = (id?: string) => { const t = id ? s.tracks.find((x) => x.id === id) : undefined; return t && t.type === type ? t : null; };
  const target = sameKind(o.targetTrackId) ?? sameKind(o.sourceTrackId) ?? s.tracks.find((t) => t.type === type && !t.locked) ?? null;
  if (target?.locked) return fail('locked', [target.id]);
  const source = o.sourceTrackId ? s.tracks.find((t) => t.id === o.sourceTrackId) : undefined;
  return placeCopy(s, copied, o.frame, target, source?.name ?? target?.name);
}

/**
 * 폰의 "Show in the video": 끄면 이 클립만 숨긴다 — 줄에 다른 클립이 있으면 이 클립을 같은 이름의 새 줄로 옮기고 그 줄을 숨긴다 (한 단계).
 * 켜면 그 줄을 다시 보인다 (줄 전체 — 데스크톱에서 줄째 숨긴 것도 같이 풀린다)
 */
export function hideClip(s: ProjectSnapshot, clipId: string, hidden: boolean): TimelineResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  const { track, clip } = at;
  if (!hidden || track.hidden || track.clips.length === 1) return setTrackFlags(s, track.id, { hidden });
  if (track.locked || clip.locked) return fail('locked');
  const type = track.type as Track['type'];
  if (s.tracks.filter((t) => t.type === type).length >= SCENE_LIMITS.maxTracksPerType) return fail('no-room');
  const made = addTrack(s, type, track.name); if (!made.ok || !made.trackId) return made.ok ? fail('not-found') : made;
  const tracks = made.snapshot.tracks.map((t) => (t.id === track.id ? { ...t, clips: t.clips.filter((c) => c !== clip) } : t.id === made.trackId ? { ...t, hidden: true, clips: [clip] } : t));
  return { ok: true, snapshot: { ...made.snapshot, tracks }, created: clip.id, trackId: made.trackId };
}

// ── 마커 ──
const cleanName = (name: string | undefined) => (name ?? '').replace(/\s+/g, ' ').trim().slice(0, SCENE_LIMITS.markerNameMax);
/** 보여 주는 마커: 영상 안에서만, 프레임 순, 한 프레임에 하나 (schema normalizeMarkers) */
export const markersOf = (s: Pick<ProjectSnapshot, 'markers' | 'durationFrames'>): Marker[] => normalizeMarkers(s.markers, s.durationFrames);
const withMarkers = (s: ProjectSnapshot, list: Marker[]): ProjectSnapshot => {
  const { markers: _old, ...rest } = s; void _old;
  return list.length ? { ...rest, markers: list } : rest;
};

/** 마커 더하기: 같은 프레임에 이미 있으면 바꾸지 않고 note로 알린다. 한도(SCENE_LIMITS.maxMarkers)를 넘으면 거절 */
export function addMarker(s: ProjectSnapshot, frame: number, name?: string): TimelineResult & { markerFrame?: number } {
  const f = clamp(Math.round(frame), 0, s.durationFrames - 1);
  const list = markersOf(s);
  if (list.some((m) => m.frame === f)) return { ok: true, snapshot: s, note: 'marker-exists', markerFrame: f };
  if (list.length >= SCENE_LIMITS.maxMarkers) return fail('marker-limit');
  const n = cleanName(name);
  const next = [...list, { frame: f, ...(n ? { name: n } : {}) }].sort((a, b) => a.frame - b.frame);
  return { ok: true, snapshot: withMarkers(s, next), markerFrame: f };
}

/** 마커 옮기기 (index = markersOf 순서). 다른 마커가 있는 프레임으로는 못 옮긴다 */
export function moveMarker(s: ProjectSnapshot, index: number, toFrame: number): TimelineResult & { markerFrame?: number } {
  const list = markersOf(s); const m = list[index]; if (!m) return fail('not-found');
  const f = clamp(Math.round(toFrame), 0, s.durationFrames - 1);
  if (f === m.frame) return { ok: true, snapshot: s, markerFrame: f };
  if (list.some((x, i) => i !== index && x.frame === f)) return fail('overlap');
  return { ok: true, snapshot: withMarkers(s, list.map((x, i) => (i === index ? { ...x, frame: f } : x)).sort((a, b) => a.frame - b.frame)), markerFrame: f };
}

export function renameMarker(s: ProjectSnapshot, index: number, name: string): TimelineResult {
  const list = markersOf(s); const m = list[index]; if (!m) return fail('not-found');
  const n = cleanName(name); const { name: _old, ...rest } = m; void _old;
  return { ok: true, snapshot: withMarkers(s, list.map((x, i) => (i === index ? { ...rest, ...(n ? { name: n } : {}) } : x))) };
}

export function removeMarker(s: ProjectSnapshot, index: number): TimelineResult {
  const list = markersOf(s); if (!list[index]) return fail('not-found');
  return { ok: true, snapshot: withMarkers(s, list.filter((_, i) => i !== index)) };
}
