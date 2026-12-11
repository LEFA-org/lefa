// Quick "Camera" 고치기 · 읽기 (편집기 D10 · CAM01~07 · CAMM01~04): 컷마다 시작 · 끝 시점(Auto · Custom)을 읽고, 바꾸고, 되돌린다. 순수 —
// 화면은 결과를 edit 한 번(되돌리기 한 단계 — 끌기는 같은 key로 한 단계)으로 넣는다 (자동 저장). 평가(키프레임)는 evaluate steeredScene → ./camera-view
import { CAMERA_VIEW_CONFIG, DIRECTION_CONFIG, DIRECTOR_CONFIG } from '../media-direction-config';
import { cameraAt, fitToBox, viewDir } from './camera';
import { pathOf, steerTrack, type CameraPathProblem } from './camera-path';
import type { CameraPath, CameraView } from './camera-path-data';
import { fillFrameSize, occupancy, readView, viewPose } from './camera-view';
import { heroAzimuth, normalizeYaw } from './direction';
import { detailSlots, focusOptions, groupKey, type ModelFacts } from './director';
import { cameraFraming, sceneCameraKeys, steeredScene, viewFit } from './evaluate';
import { updateScene, type OpResult } from './ops';
import { safeZoneRect } from './text';
import { sortedScenes, type Bounds, type Box, type CameraFocus, type CameraPose, type ProjectSnapshot, type Scene } from './schema';

export const CAMERA_VIEW_SIDES = ['start', 'end'] as const;
export type CameraViewSide = (typeof CAMERA_VIEW_SIDES)[number];
export type CameraSizeChoice = 'small' | 'medium' | 'large';

/** 시점 하나를 화면이 읽는 모양: 값 · 점유율(화면 가로 · 세로 비율) · 디테일(열쇠 = groupKey) · 카메라가 모델 안인지 */
export type ViewRead = {
  custom: boolean;
  angleDeg: number; heightDeg: number; size: number; pan: [number, number];
  fillW: number; fillH: number;
  /** spot = 디테일 칸 번호 (0부터 — 이름이 없을 때 "Detail {n}"), 칸에 없으면 null */
  detail: { key: string; name: string | null; spot: number | null } | null;
  inside: boolean;
};
/** 컷 하나: auto = 둘 다 Auto, custom = 하나라도 사람이 정했다, error = 정한 것을 쓰지 못해 Auto로 돈다(problem), keyframes = Fine-tune 키프레임이 이긴다 (Quick은 건드리지 않는다) */
export type CameraCutState = {
  sceneId: string; n: number; name: string; startFrame: number; durationFrames: number;
  state: 'auto' | 'custom' | 'error' | 'keyframes'; problem: CameraPathProblem | null;
  start: ViewRead; end: ViewRead;
  /** "Model looks small?": 시작 시점의 모델 전체가 가로 · 세로 모두 smallHint보다 작다 (디테일 시점이면 false) */
  small: boolean;
};

const sceneOf = (s: ProjectSnapshot, id: string) => s.scenes.find((x) => x.id === id && x.kind === 'model' && !!x.cameraTrack.preset) ?? null;
const frontOf = (s: ProjectSnapshot) => s.direction?.frontYawDeg ?? 0;
const round = (x: number, k: number) => Math.round(x * k) / k;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const autoOptions = (sc: Scene) => { const { path: _p, ...o } = sc.cameraTrack.options; void _p; return o; };

/** 시점이 쓰는 모델 자리 · FOV · Auto 자세 (경로를 얹기 전 — 예전 From/To는 얹은 것) */
function context(s: ProjectSnapshot, sc: Scene, bounds: Bounds) {
  const r = steerTrack(s, sc);
  const steered: Scene = { ...sc, cameraTrack: r.problem ? { ...sc.cameraTrack, options: autoOptions(sc) } : r.track };
  const framing = cameraFraming(s, steered, bounds);
  const region: Box = framing.region ?? safeZoneRect(s.aspect);
  const used = sceneCameraKeys(s, sc, bounds);
  const last = Math.max(0, sc.durationFrames - 1);
  return { region, fov: steered.cameraTrack.options.fov, used, last, focus: steered.cameraTrack.preset === 'focus' ? steered.cameraTrack.options.focus ?? null : null };
}

const spotIndex = (s: ProjectSnapshot, targetIds: readonly string[]) => detailSlots(s).find((x) => x.chosen && groupKey(x.chosen.targetIds) === groupKey(targetIds))?.spot ?? null;
const spotName = (s: ProjectSnapshot, targetIds: readonly string[]) => detailSlots(s).find((x) => x.chosen && groupKey(x.chosen.targetIds) === groupKey(targetIds))?.chosen?.name ?? null;

/** 지금 그쪽 시점의 값 — 사람이 정했으면 그것, 아니면 Auto가 실제로 쓰는 자세에서 읽은 값 (편집을 시작할 때 이 값에서 출발한다) */
export function viewNow(s: ProjectSnapshot, sceneId: string, side: CameraViewSide, bounds: Bounds): CameraView | null {
  const sc = sceneOf(s, sceneId); if (!sc) return null;
  const stored = pathOf(sc)?.[side]; if (stored) return stored;
  const c = context(s, sc, bounds);
  const pose = cameraAt(c.used, side === 'start' ? 0 : c.last); if (!pose) return null;
  const focus = c.focus;
  const fit = focus ? focus.box : bounds;
  const r = readView(pose, fit, s.aspect, frontOf(s), c.region);
  return {
    angleDeg: r.angleDeg, heightDeg: clamp(r.heightDeg, CAMERA_VIEW_CONFIG.height.min, CAMERA_VIEW_CONFIG.height.max), size: round(r.size, 1000), pan: [round(r.pan![0], 1000), round(r.pan![1], 1000)],
    ...(focus ? { detail: { name: spotName(s, focus.targetIds), focus: { targetIds: [...focus.targetIds], box: focus.box, yawDeg: focus.yawDeg } } } : {}),
  };
}

/** 그 시점의 카메라 자세 (편집 중 미리보기 — 쓰지 못하는 시점이어도 그 자세 그대로 보인다) */
export function viewPoseOf(s: ProjectSnapshot, sceneId: string, side: CameraViewSide, bounds: Bounds): CameraPose | null {
  const sc = sceneOf(s, sceneId); if (!sc) return null;
  const v = viewNow(s, sceneId, side, bounds); if (!v) return null;
  const c = context(s, sc, bounds);
  return viewPose(v, viewFit(v, bounds), s.aspect, frontOf(s), c.fov, c.region);
}

function read(s: ProjectSnapshot, sc: Scene, side: CameraViewSide, bounds: Bounds, custom: boolean): ViewRead {
  const v = viewNow(s, sc.id, side, bounds)!;
  const c = context(s, sc, bounds);
  const pose = custom ? viewPose(v, viewFit(v, bounds), s.aspect, frontOf(s), c.fov, c.region) : cameraAt(c.used, side === 'start' ? 0 : c.last)!;
  const o = occupancy(pose, viewFit(v, bounds), s.aspect);
  const inside = pose.position.every((x, k) => x > bounds.min[k]! - 1 && x < bounds.max[k]! + 1);
  return {
    custom, angleDeg: v.angleDeg, heightDeg: v.heightDeg, size: v.size, pan: v.pan ?? [0, 0], fillW: o?.w ?? 0, fillH: o?.h ?? 0, inside,
    detail: v.detail ? { key: groupKey(v.detail.focus.targetIds), name: v.detail.name ?? spotName(s, v.detail.focus.targetIds), spot: spotIndex(s, v.detail.focus.targetIds) } : null,
  };
}

/** 컷 하나의 상태 (모델 장면이 아니면 null). bounds = 모델 정보의 상자 (evaluate와 같은 것) */
export function cameraCutState(s: ProjectSnapshot, sceneId: string, bounds: Bounds): CameraCutState | null {
  const sc = sceneOf(s, sceneId); if (!sc) return null;
  const n = sortedScenes(s.scenes).findIndex((x) => x.id === sceneId) + 1;
  const path = pathOf(sc); const keyframes = sc.cameraTrack.keyframes.length > 0;
  const problem = path && !keyframes ? steeredScene(s, sc, bounds).problem : null;
  // 예전 From은 시작을, To는 끝을 사람이 정한 것으로 본다
  const startCustom = !!path?.start || !!path?.from; const endCustom = !!path?.end || !!path?.to;
  const start = read(s, sc, 'start', bounds, !keyframes && !!path?.start);
  const end = read(s, sc, 'end', bounds, !keyframes && !!path?.end);
  start.custom = !keyframes && startCustom; end.custom = !keyframes && endCustom;
  const state: CameraCutState['state'] = keyframes ? 'keyframes' : problem ? 'error' : startCustom || endCustom ? 'custom' : 'auto';
  const H = CAMERA_VIEW_CONFIG.smallHint;
  return { sceneId, n, name: sc.name, startFrame: sc.startFrame, durationFrames: sc.durationFrames, state, problem, start, end, small: !start.detail && start.fillW < H && start.fillH < H };
}

/** 크기 고르기의 지금 값 (가장 가까운 것이 2% 안이면) */
export function sizeChoiceOf(size: number): CameraSizeChoice | null {
  const S = CAMERA_VIEW_CONFIG.sizes;
  return (Object.keys(S) as CameraSizeChoice[]).find((k) => Math.abs(S[k] - size) < 0.02) ?? null;
}

const tidy = (v: CameraView): CameraView => {
  const C = CAMERA_VIEW_CONFIG;
  const pan: [number, number] = [round(clamp(v.pan?.[0] ?? 0, -C.panMax, C.panMax), 1000), round(clamp(v.pan?.[1] ?? 0, -C.panMax, C.panMax), 1000)];
  return {
    angleDeg: normalizeYaw(round(v.angleDeg, 10)), heightDeg: round(clamp(v.heightDeg, C.height.min, C.height.max), 10), size: round(clamp(v.size, C.size.min, C.size.max), 1000),
    ...(pan[0] || pan[1] ? { pan } : {}), ...(v.detail ? { detail: v.detail } : {}),
  };
};

/**
 * 시점 하나 고치기 (자동 저장 — Set 단추가 없다). patch = 지금 값(viewNow)에 덮을 것, null = 그쪽을 Auto로. 예전 From(시작) · To(끝)는 그쪽을 고치면 빠진다.
 * 모두 Auto가 되면 경로를 지운다. Fine-tune 키프레임이 있는 컷은 고치지 않는다 (Quick은 키프레임을 덮지 않는다 — 'locked')
 */
export function setCameraView(s: ProjectSnapshot, sceneId: string, side: CameraViewSide, patch: Partial<CameraView> | null, bounds: Bounds): OpResult {
  const sc = sceneOf(s, sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  if (sc.cameraTrack.keyframes.length) return { ok: false, reason: 'locked' };
  const cur = pathOf(sc);
  const now = patch ? viewNow(s, sceneId, side, bounds) : null;
  if (patch && !now) return { ok: false, reason: 'not-found' };
  const view = patch ? tidy({ ...now!, ...patch }) : null;
  const legacy = side === 'start' ? 'from' : 'to';
  const next: CameraPath = { from: cur?.from ?? null, to: cur?.to ?? null, ...(cur?.start ? { start: cur.start } : {}), ...(cur?.end ? { end: cur.end } : {}) };
  next[legacy] = null;
  if (view) next[side] = view; else delete next[side];
  const empty = !next.from && !next.to && !next.start && !next.end;
  if (!empty && JSON.stringify(next) === JSON.stringify(cur)) return { ok: true, snapshot: s };
  if (empty && !cur) return { ok: true, snapshot: s };
  const { path: _old, ...options } = sc.cameraTrack.options; void _old;
  return updateScene(s, sceneId, { cameraTrack: { ...sc.cameraTrack, options: empty ? options : { ...options, path: next } } });
}

/**
 * "Zoom to a detail": 그 시점이 디테일 칸의 묶음을 보게 (key = groupKey) — 묶음 쪽 방위각 · 카메라가 모델 밖인 고도(디테일 컷과 같은 focusOptions) · 크기 detailSize.
 * null = 모델 전체 (방향 · 높이는 그대로, 크기는 Fit model)
 */
export function pickViewDetail(s: ProjectSnapshot, sceneId: string, side: CameraViewSide, key: string | null, facts: ModelFacts | null, bounds: Bounds): OpResult {
  const sc = sceneOf(s, sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const now = viewNow(s, sceneId, side, bounds); if (!now) return { ok: false, reason: 'not-found' };
  if (key === null) {
    const { detail: _d, ...rest } = now; void _d;
    const size = viewSizeFor(s, sceneId, side, 'fit', bounds, rest);
    return setCameraView(s, sceneId, side, { ...rest, size, pan: [0, 0], detail: undefined }, bounds);
  }
  if (now.detail && groupKey(now.detail.focus.targetIds) === key && !now.detail.gone) return setCameraView(s, sceneId, side, {}, bounds);
  const group = facts?.groups.find((g) => g.key === key); if (!group || !facts) return { ok: false, reason: 'not-found' };
  const camera = { motion: 'focus' as const, yaw: 'spot' as const, yawDeltaDeg: DIRECTOR_CONFIG.focus.minDeg, push: DIRECTOR_CONFIG.focus.push, elevationDeg: DIRECTOR_CONFIG.focus.elevationDeg };
  const fo = focusOptions(facts, group, { camera }, s.aspect, sc.durationFrames, s.direction?.frontYawDeg ?? null);
  const focus: CameraFocus = fo.focus!;
  const az = focus.yawDeg ?? heroAzimuth(s);
  return setCameraView(s, sceneId, side, {
    angleDeg: az - frontOf(s), heightDeg: fo.elevationDeg, size: CAMERA_VIEW_CONFIG.detailSize, pan: [0, 0],
    detail: { name: spotName(s, group.targetIds) ?? group.name, focus },
  }, bounds);
}

/**
 * 크기 단추의 값 (화면 가로 비율): small · medium · large = CAMERA_VIEW_CONFIG.sizes (Fill the frame을 넘지 않는다 — 키 큰 모델은 세로가 먼저),
 * fill = Fill the frame, fit = Fit model (Auto가 이 방향에서 모델을 맞추는 크기 — 템플릿의 채움 비율 · 모델 자리)
 */
export function viewSizeFor(s: ProjectSnapshot, sceneId: string, side: CameraViewSide, which: CameraSizeChoice | 'fill' | 'fit', bounds: Bounds, base?: CameraView): number {
  const sc = sceneOf(s, sceneId); const v = base ?? viewNow(s, sceneId, side, bounds);
  if (!sc || !v) return CAMERA_VIEW_CONFIG.sizes.medium;
  const c = context(s, sc, bounds); const fit = viewFit(v, bounds); const front = frontOf(s);
  const full = fillFrameSize({ ...v, pan: [0, 0] }, fit, s.aspect, front, c.fov, c.region);
  // 디테일 시점은 묶음에 다가가다 카메라가 모델 안으로 들어갈 수 있다 — 단추가 고르는 크기는 카메라가 모델 밖인 데까지만 (손으로 더 다가가면 Needs a look)
  const outside = (size: number) => {
    if (!v.detail) return size;
    const isIn = (k: number) => viewPose({ ...v, size: k, pan: [0, 0] }, fit, s.aspect, front, c.fov, c.region).position.every((x, i) => x > bounds.min[i]! - 2 && x < bounds.max[i]! + 2);
    if (!isIn(size)) return size;
    let lo: number = CAMERA_VIEW_CONFIG.size.min, hi = size;
    if (isIn(lo)) return lo;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (isIn(m)) hi = m; else lo = m; }
    return lo;
  };
  if (which === 'fill') return round(outside(full), 1000);
  if (which !== 'fit') return round(outside(Math.min(CAMERA_VIEW_CONFIG.sizes[which], full)), 1000);
  const fill = v.detail ? DIRECTOR_CONFIG.focus.fill : sc.cameraTrack.options.fill ?? DIRECTION_CONFIG.fill.target;
  const r = fitToBox(fit, viewDir(front + v.angleDeg, v.heightDeg), c.fov, s.aspect, { fill, region: c.region, reference: safeZoneRect(s.aspect) });
  return round(r.box.w, 1000);
}

/** "Use Quick camera": Fine-tune에서 만든 카메라 키프레임을 지워 Quick(Auto · 정한 시점)으로 돌아간다 */
export function useQuickCamera(s: ProjectSnapshot, sceneId: string): OpResult {
  const sc = sceneOf(s, sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  if (!sc.cameraTrack.keyframes.length) return { ok: true, snapshot: s };
  return updateScene(s, sceneId, { cameraTrack: { ...sc.cameraTrack, keyframes: [] } });
}

/** 재생 위치가 컷 앞 절반이면 시작, 뒤 절반이면 끝 (미리보기를 끌어 편집을 시작할 때) */
export const sideAt = (sc: Pick<Scene, 'startFrame' | 'durationFrames'>, frame: number): CameraViewSide => (frame - sc.startFrame < sc.durationFrames / 2 ? 'start' : 'end');
