// 편집 동작 (ML-010 장면 CRUD · ML-011 타임라인): 스냅샷을 바꾸지 않고 새 스냅샷을 돌려준다. 규칙을 어기면 바꾸지 않고 이유를 돌려준다.
// 사용자의 글자 · 음원 클립은 조용히 지우지 않는다 — 길이를 줄여 클립이 끝 밖으로 밀리면 거절한다
import { DEFAULT_BOUNDS, sceneCameraKeys } from './evaluate';
import { splitTextAnim } from './text-anim';
import { sliceGainKeys, withGainKeys, withResizedKeys } from './gain-keys';
import { duplicateStep, isTechniqueTemplate, syncTechnique } from './photo-p3';
import {
  DEFAULT_CAMERA_OPTIONS, DEFAULT_FPS, SCENE_LIMITS, SCENE_SCHEMA_VERSION, layoutScenes, maxTotalFrames, maxTransitionFrames, editMinSceneFrames, overlappingClips, remapCameraShots, remapKeyframes, remapLens, remapLightKeys, remapLump, secondsToFrames, sortedScenes,
  type AnimationKind, type AnimationTrack, type Bounds, type Clip, type MediaAspect, type ProjectSnapshot, type Scene, type Track, type WorkInfo,
} from './schema';

export type OpError = 'not-found' | 'locked' | 'overlap' | 'too-short' | 'too-long' | 'out-of-range' | 'clips-past-end' | 'last-scene' | 'marker-limit' | 'no-room' | 'asset-gone';
export type OpResult = { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: OpError; ids?: string[] };
const fail = (reason: OpError, ids?: string[]): OpResult => ({ ok: false, reason, ...(ids ? { ids } : {}) });

// ── 만들기 ──
function allIds(s: ProjectSnapshot): Set<string> {
  const ids = new Set<string>(s.assets.map((a) => a.id));
  for (const sc of s.scenes) { ids.add(sc.id); for (const a of sc.animationTracks) ids.add(a.id); }
  for (const t of s.tracks) { ids.add(t.id); for (const c of t.clips) ids.add(c.id); }
  return ids;
}
/** 프로젝트 안에서 겹치지 않는 id (scene-1, scene-2 …) — 순수 함수라 같은 입력이면 같은 id */
export function uniqueId(s: ProjectSnapshot, prefix: string): string {
  const ids = allIds(s); let n = 1;
  while (ids.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export function createScene(p: Partial<Scene> & Pick<Scene, 'id' | 'durationFrames'>): Scene {
  return {
    name: 'Scene', order: 0, startFrame: 0, kind: 'model', assetRefs: [],
    environment: { background: 'studio_dark', lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } },
    cameraTrack: { preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS }, keyframes: [] },
    mediaMotion: null, animationTracks: [], transition: { type: 'cut', durationFrames: 0 },
    ...p,
  };
}
export function createAnimationTrack(p: Partial<AnimationTrack> & Pick<AnimationTrack, 'id' | 'kind' | 'durationFrames'>): AnimationTrack {
  const names: Record<AnimationKind, string> = { assemble: 'Build up', explode: 'Explode', highlight: 'Highlight', keyframes: 'Motion' };
  return {
    name: names[p.kind], startFrame: 0, targetIds: [], order: 'build-step', unit: 'part',
    direction: p.kind === 'explode' ? 'outward' : 'above', distanceStuds: 40, easing: 'ease-out', seed: 42, spinDeg: 0, dimOthers: 0.6, keyframes: [], locked: false,
    ...p,
  };
}
export function createClip(p: Partial<Clip> & Pick<Clip, 'id' | 'type' | 'startFrame' | 'durationFrames'>): Clip {
  return {
    inFrame: 0, outFrame: (p.inFrame ?? 0) + p.durationFrames, targetIds: [], opacity: 1, fadeInFrames: 0, fadeOutFrames: 0,
    box: null, text: null, textStyle: null, assetId: null, shape: null, audioGain: 1, muted: false, locked: false,
    ...p,
  };
}
export function createTrack(p: Partial<Track> & Pick<Track, 'id' | 'type'>): Track {
  return { name: p.type === 'text' ? 'Text' : p.type === 'audio' ? 'Audio' : 'Elements', zIndex: p.type === 'overlay' ? 20 : 10, locked: false, hidden: false, clips: [], ...p };
}

export const EMPTY_WORK: WorkInfo = { title: null, creator: null, partCount: null, dimensions: null };
/** 빈 프로젝트 — 장면 하나 (빈 프로젝트 복구에도 쓴다) */
export function emptySnapshot(o: { aspect: MediaAspect; fps?: number; seconds?: number; work?: Partial<WorkInfo> }): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS;
  const dur = secondsToFrames(o.seconds ?? 5, fps);
  return {
    schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: dur, work: { ...EMPTY_WORK, ...o.work }, assets: [],
    scenes: [createScene({ id: 'scene-1', name: 'Scene 1', durationFrames: dur })], tracks: [], templateSlug: null,
  };
}

// ── 장면 ──
/** 전체 길이가 바뀐 뒤: 끝을 넘는 클립은 끝에 맞춰 자르고, 끝 이후에 시작하는 클립이 있으면 거절. 끝 밖의 마커는 버린다 */
function fitClips(s: ProjectSnapshot): OpResult {
  const past = s.tracks.flatMap((t) => t.clips.filter((c) => c.startFrame >= s.durationFrames).map((c) => c.id));
  if (past.length) return fail('clips-past-end', past);
  const tracks = s.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => {
      const end = c.startFrame + c.durationFrames; if (end <= s.durationFrames) return c;
      const d = s.durationFrames - c.startFrame;
      return withResizedKeys(c, { ...c, durationFrames: d, outFrame: c.inFrame + d, fadeOutFrames: Math.min(c.fadeOutFrames, d) });
    }),
  }));
  const markers = s.markers?.filter((m) => m.frame < s.durationFrames);
  return { ok: true, snapshot: { ...s, tracks, ...(markers && markers.length !== s.markers!.length ? { markers } : {}) } };
}
function withScenes(s: ProjectSnapshot, scenes: Scene[]): OpResult {
  const next = layoutScenes({ ...s, scenes });
  if (next.durationFrames > maxTotalFrames(s.fps, s.templateSlug)) return fail('too-long');
  return fitClips(next);
}
const findScene = (s: ProjectSnapshot, id: string) => s.scenes.find((x) => x.id === id);
/** 장면 순서가 바뀐 뒤: Technique Tutorial · Photo carousel은 번호 · 장면 이름 · 글자를 장면 순서에 다시 맞춘다 (실물 창작자 P3 — photo-p3 syncTechnique). 그 밖의 프로젝트는 그대로 */
const afterOrder = <R extends OpResult>(r: R): R => (r.ok && isTechniqueTemplate(r.snapshot.templateSlug) ? { ...r, snapshot: syncTechnique(r.snapshot) } : r);

export function addScene(s: ProjectSnapshot, o: { after?: string; kind?: Scene['kind']; durationFrames?: number; name?: string; assetRefs?: string[] } = {}): OpResult & { sceneId?: string } {
  const sorted = sortedScenes(s.scenes);
  if (sorted.length >= SCENE_LIMITS.maxScenes) return fail('too-long');
  const id = uniqueId(s, 'scene');
  const after = o.after ? sorted.findIndex((x) => x.id === o.after) : sorted.length - 1;
  const prev = sorted[after];
  const scene = createScene({
    id, name: o.name ?? `Scene ${sorted.length + 1}`, kind: o.kind ?? prev?.kind ?? 'model',
    durationFrames: Math.max(editMinSceneFrames(s.fps), o.durationFrames ?? secondsToFrames(3, s.fps)),
    assetRefs: o.assetRefs ?? prev?.assetRefs ?? [], environment: prev?.environment ?? createScene({ id, durationFrames: 1 }).environment,
    mediaMotion: (o.kind ?? prev?.kind) === 'media' ? { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' } : null,
  });
  const list = [...sorted]; list.splice(after + 1, 0, scene);
  const r = withScenes(s, list.map((x, i) => ({ ...x, order: i })));
  return r.ok ? { ...r, sceneId: id } : r;
}

export function duplicateScene(s: ProjectSnapshot, sceneId: string): OpResult & { sceneId?: string } {
  // Technique Tutorial · Photo carousel의 단계 장면은 번호 붙은 새 단계로 (설명 · 부품도 같이) — 한도를 넘으면 거절 (P3)
  const step = duplicateStep(s, sceneId); if (step) return step;
  const src = findScene(s, sceneId); if (!src) return fail('not-found');
  const id = uniqueId(s, 'scene');
  let n = 0;
  const copy: Scene = { ...src, id, name: `${src.name} copy`, animationTracks: src.animationTracks.map((a) => ({ ...a, id: `${id}-anim-${++n}` })) };
  const sorted = sortedScenes(s.scenes); const at = sorted.indexOf(src);
  const list = [...sorted]; list.splice(at + 1, 0, copy);
  const r = afterOrder(withScenes(s, list.map((x, i) => ({ ...x, order: i }))));
  return r.ok ? { ...r, sceneId: id } : r;
}

/** 마지막 장면은 지우지 않고 빈 장면으로 바꾼다 (빈 프로젝트 복구) */
export function removeScene(s: ProjectSnapshot, sceneId: string): OpResult {
  const sc = findScene(s, sceneId); if (!sc) return fail('not-found');
  if (s.scenes.length === 1) return withScenes(s, [createScene({ id: uniqueId(s, 'scene'), name: 'Scene 1', durationFrames: sc.durationFrames, assetRefs: sc.assetRefs, kind: sc.kind })]);
  return afterOrder(withScenes(s, s.scenes.filter((x) => x !== sc)));
}

export function moveScene(s: ProjectSnapshot, sceneId: string, toIndex: number): OpResult {
  const sorted = sortedScenes(s.scenes); const i = sorted.findIndex((x) => x.id === sceneId);
  if (i < 0) return fail('not-found');
  if (toIndex < 0 || toIndex >= sorted.length) return fail('out-of-range');
  const list = [...sorted]; const [x] = list.splice(i, 1); list.splice(toIndex, 0, x!);
  return afterOrder(withScenes(s, list.map((y, k) => ({ ...y, order: k }))));
}

export function updateScene(s: ProjectSnapshot, sceneId: string, patch: Partial<Omit<Scene, 'id' | 'order' | 'startFrame' | 'durationFrames'>>): OpResult {
  const sc = findScene(s, sceneId); if (!sc) return fail('not-found');
  const next = { ...sc, ...patch };
  const t = next.transition;
  if (t.type !== 'cut' && t.durationFrames > Math.min(maxTransitionFrames(s.fps), next.durationFrames)) return fail('too-long');
  return { ok: true, snapshot: { ...s, scenes: s.scenes.map((x) => (x === sc ? next : x)) } };
}

/**
 * 장면 길이 바꾸기: 최소 길이 · 전체 한도를 지키고, 장면 안의 카메라 키프레임과 애니메이션은 같은 비율로 늘이고 줄인다 (끝은 끝에)
 */
export function setSceneDuration(s: ProjectSnapshot, sceneId: string, durationFrames: number): OpResult {
  const sc = findScene(s, sceneId); if (!sc) return fail('not-found');
  const d = Math.round(durationFrames);
  if (d < editMinSceneFrames(s.fps)) return fail('too-short');
  if (s.durationFrames - sc.durationFrames + d > maxTotalFrames(s.fps, s.templateSlug)) return fail('too-long');
  const k = sc.durationFrames > 1 ? (d - 1) / (sc.durationFrames - 1) : 1;
  const f = (x: number) => Math.round(x * k);
  const next: Scene = {
    ...sc, durationFrames: d,
    ...(sc.lightKeys ? { lightKeys: remapLightKeys(sc.lightKeys, f, d - 1) } : {}),
    ...(sc.lens ? { lens: remapLens(sc.lens, f, d - 1)! } : {}),
    cameraTrack: remapCameraShots({ ...sc.cameraTrack, keyframes: remapKeyframes(sc.cameraTrack.keyframes, f, d - 1, '', null) }, f, d - 1),
    animationTracks: sc.animationTracks.map((a) => {
      const start = f(a.startFrame); const dur = Math.max(1, Math.min(d - start, f(a.startFrame + a.durationFrames - 1) - start + 1));
      const kk = a.durationFrames > 1 ? (dur - 1) / (a.durationFrames - 1) : 1;
      return { ...a, ...remapLump(a, start, dur, k), startFrame: start, durationFrames: dur, keyframes: remapKeyframes(a.keyframes, (x) => Math.round(x * kk), dur - 1, '', null) };
    }),
    transition: { ...sc.transition, durationFrames: Math.min(sc.transition.durationFrames, d) },
  };
  return withScenes(s, s.scenes.map((x) => (x === sc ? next : x)));
}

/** 프리셋 경로를 편집할 수 있는 키프레임으로 굳힌다 (Inspector에서 카메라를 손대기 시작할 때) */
export function materializeCamera(s: ProjectSnapshot, sceneId: string, bounds: Bounds = DEFAULT_BOUNDS): OpResult {
  const sc = findScene(s, sceneId); if (!sc) return fail('not-found');
  if (sc.cameraTrack.keyframes.length) return { ok: true, snapshot: s };
  const keyframes = sceneCameraKeys(s, sc, bounds).map((k) => ({ ...k }));
  return updateScene(s, sceneId, { cameraTrack: { ...sc.cameraTrack, keyframes } });
}

// ── 클립 ──
function locate(s: ProjectSnapshot, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of s.tracks) { const clip = track.clips.find((c) => c.id === clipId); if (clip) return { track, clip }; }
  return null;
}
function putClips(s: ProjectSnapshot, track: Track, clips: Clip[]): OpResult {
  const bad = overlappingClips(clips); if (bad.length) return fail('overlap', bad.flat());
  if (clips.some((c) => c.startFrame < 0 || c.startFrame + c.durationFrames > s.durationFrames)) return fail('out-of-range');
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === track ? { ...t, clips } : t)) } };
}

export function addTrack(s: ProjectSnapshot, type: Track['type'], name?: string): OpResult & { trackId?: string } {
  if (type !== 'text' && type !== 'overlay' && type !== 'audio') return fail('out-of-range');
  const id = uniqueId(s, `track-${type}`);
  // 새 트랙은 맨 위에 그린다
  const zIndex = Math.max(9, ...s.tracks.map((t) => t.zIndex)) + 1;
  return { ok: true, snapshot: { ...s, tracks: [...s.tracks, createTrack({ id, type, zIndex, ...(name ? { name } : {}) })] }, trackId: id };
}

export function addClip(s: ProjectSnapshot, trackId: string, clip: Clip): OpResult {
  const track = s.tracks.find((t) => t.id === trackId); if (!track) return fail('not-found');
  if (track.locked) return fail('locked');
  if (clip.type !== track.type) return fail('out-of-range');
  if (allIds(s).has(clip.id)) return fail('overlap', [clip.id]);
  return putClips(s, track, [...track.clips, clip]);
}

export function removeClip(s: ProjectSnapshot, clipId: string): OpResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  return putClips(s, at.track, at.track.clips.filter((c) => c !== at.clip));
}

export function moveClip(s: ProjectSnapshot, clipId: string, startFrame: number): OpResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  return putClips(s, at.track, at.track.clips.map((c) => (c === at.clip ? { ...c, startFrame: Math.round(startFrame) } : c)));
}

/** 앞 · 뒤 자르기: 앞을 자르면 원본 in 점도 같이 옮긴다 */
export function trimClip(s: ProjectSnapshot, clipId: string, edge: 'start' | 'end', frame: number): OpResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  const c = at.clip; const f = Math.round(frame); const end = c.startFrame + c.durationFrames;
  let next: Clip;
  if (edge === 'start') {
    if (f >= end) return fail('too-short');
    const inFrame = c.inFrame + (f - c.startFrame); if (inFrame < 0) return fail('out-of-range');
    next = withGainKeys({ ...c, startFrame: f, durationFrames: end - f, inFrame, outFrame: inFrame + end - f }, sliceGainKeys(c.gainKeys, c.durationFrames, f - c.startFrame, c.durationFrames));
  } else {
    if (f <= c.startFrame) return fail('too-short');
    next = withGainKeys({ ...c, durationFrames: f - c.startFrame, outFrame: c.inFrame + f - c.startFrame }, sliceGainKeys(c.gainKeys, c.durationFrames, 0, f - c.startFrame));
  }
  return putClips(s, at.track, at.track.clips.map((x) => (x === c ? next : x)));
}

/** 재생 헤드에서 나누기 (MLE01 "Split at playhead") */
export function splitClip(s: ProjectSnapshot, clipId: string, frame: number): OpResult & { newClipId?: string } {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || at.clip.locked) return fail('locked');
  const c = at.clip; const f = Math.round(frame);
  if (f <= c.startFrame || f >= c.startFrame + c.durationFrames) return fail('out-of-range');
  const id = uniqueId(s, `${c.id}-part`);
  const at2 = f - c.startFrame;
  const left: Clip = withGainKeys({ ...c, durationFrames: at2, outFrame: c.inFrame + at2, fadeOutFrames: 0, ...splitTextAnim(c, 'left') }, sliceGainKeys(c.gainKeys, c.durationFrames, 0, at2));
  const right: Clip = withGainKeys({ ...c, id, startFrame: f, durationFrames: c.startFrame + c.durationFrames - f, inFrame: left.outFrame, outFrame: c.outFrame, fadeInFrames: 0, ...splitTextAnim(c, 'right') }, sliceGainKeys(c.gainKeys, c.durationFrames, at2, c.durationFrames));
  const r = putClips(s, at.track, at.track.clips.flatMap((x) => (x === c ? [left, right] : [x])));
  return r.ok ? { ...r, newClipId: id } : r;
}

export function updateClip(s: ProjectSnapshot, clipId: string, patch: Partial<Omit<Clip, 'id' | 'type' | 'startFrame' | 'durationFrames' | 'inFrame' | 'outFrame'>>): OpResult {
  const at = locate(s, clipId); if (!at) return fail('not-found');
  if (at.track.locked || (at.clip.locked && patch.locked !== false)) return fail('locked');
  return putClips(s, at.track, at.track.clips.map((x) => (x === at.clip ? { ...x, ...patch } : x)));
}
