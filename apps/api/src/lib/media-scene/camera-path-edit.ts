// Quick "Camera path" 고치기 · 읽기 (편집기 D9 · ED13~ED17): 컷마다 From(방향 · 높이) · To(모델 전체 · 디테일 칸)를 고르고 Auto로 되돌린다. 순수 — 화면은 결과를 edit 한 번(되돌리기 한 단계)으로 넣는다.
// 평가(얹기 · 점검)는 ./camera-path steerTrack · evaluate steeredScene — 여기는 그것을 화면이 읽는 모양으로 (상태 · 제안 · 지도)
import { CAMERA_PATH_CONFIG, DIRECTOR_CONFIG } from '../media-direction-config';
import { CAMERA_HEIGHTS, CAMERA_SIDES, type CameraFrom, type CameraHeight, type CameraPath, type CameraSide, type CameraTo } from './camera-path-data';
import { pathOf, startAzimuthOf, steerTrack, type CameraPathProblem } from './camera-path';
import { normalizeYaw } from './direction';
import { detailSlots, focusOptions, groupKey, type ModelFacts } from './director';
import { steeredScene } from './evaluate';
import { updateScene, type OpResult } from './ops';
import { sortedScenes, type Bounds, type CameraPreset, type CameraPresetOptions, type ProjectSnapshot, type Scene } from './schema';

/** 컷 하나 (모델 장면만 — 사진 · 영상 장면에는 카메라가 없다). n = 장면 번호 (스토리보드와 같은 1부터) */
export type CameraCut = { sceneId: string; n: number; name: string; set: boolean };
export function cameraCuts(s: ProjectSnapshot): CameraCut[] {
  return sortedScenes(s.scenes).flatMap((sc, i) => (sc.kind === 'model' ? [{ sceneId: sc.id, n: i + 1, name: sc.name, set: !!pathOf(sc) }] : []));
}

/** 끝 고르기의 값: 모델 전체 또는 디테일 칸의 묶음 (열쇠 = groupKey) */
export type CameraToPick = { kind: 'model' } | { kind: 'spot'; key: string };
export type CameraPathView = {
  sceneId: string;
  /** auto = 고른 것 없음, set = 고른 경로로 돈다, error = 고른 경로를 쓰지 못해 Auto로 돈다 (problem), keyframes = Fine-tune 키프레임이 이긴다 */
  state: 'auto' | 'set' | 'error' | 'keyframes';
  from: CameraFrom | null; to: CameraTo | null; problem: CameraPathProblem | null;
  /** Auto가 고르는 것 (제안): 시작 쪽(가장 가까운 방향) · 높이, 끝(디테일이면 그 묶음 이름 · 열쇠) */
  suggested: { side: CameraSide; height: CameraHeight; to: { kind: 'model' } | { kind: 'spot'; name: string | null; key: string } };
  /** 미리보기 지도 (위에서 본 십자): 실제로 도는 경로의 시작 방위각(정면 기준, 도) · 도는 각 */
  map: { startDeg: number; sweepDeg: number };
};

const nearest = <T extends string>(list: readonly T[], deg: Record<T, number>, x: number, wrap: boolean) =>
  list.reduce((best, k) => { const d = (v: number) => Math.abs(wrap ? normalizeYaw(x - v) : x - v); return d(deg[k]) < d(deg[best]) ? k : best; }, list[0]!);
/** 경로가 도는 각 (camera.ts 프리셋 경로와 같다) */
function sweepOf(preset: CameraPreset, o: CameraPresetOptions): number {
  switch (preset) {
    case 'orbit': return o.turnDeg;
    case 'top': return o.turnDeg / 2;
    case 'fly-through': return 140;
    case 'focus': { const f = DIRECTOR_CONFIG.focus; return Math.sign(o.turnDeg || 1) * Math.min(f.maxDeg, Math.max(f.minDeg, Math.abs(o.turnDeg))); }
    default: return 0;
  }
}

/**
 * 컷 하나의 카메라 경로 상태. bounds(모델 정보의 상자 — evaluate와 같은 것)가 있으면 모델 안 · 화면 밖까지 점검하고, 없으면(모델을 읽는 중) 디테일 칸 상태만.
 * 모델 장면이 아니면 null
 */
export function cameraPathOf(s: ProjectSnapshot, sceneId: string, o: { bounds: Bounds | null }): CameraPathView | null {
  const sc = s.scenes.find((x) => x.id === sceneId);
  if (!sc || sc.kind !== 'model' || !sc.cameraTrack.preset) return null;
  const path = pathOf(sc);
  const { path: _p, ...auto } = sc.cameraTrack.options; void _p;
  const front = s.direction?.frontYawDeg ?? 0;
  const preset = sc.cameraTrack.preset;
  const autoStart = startAzimuthOf(s, preset, auto) - front;
  const C = CAMERA_PATH_CONFIG;
  const spot = preset === 'focus' && auto.focus ? detailSlots(s).find((x) => x.chosen && groupKey(x.chosen.targetIds) === groupKey(auto.focus!.targetIds)) ?? null : null;
  const suggested: CameraPathView['suggested'] = {
    side: nearest(CAMERA_SIDES, C.sideDeg, autoStart, true), height: nearest(CAMERA_HEIGHTS, C.heightDeg, auto.elevationDeg, false),
    to: preset === 'focus' && auto.focus ? { kind: 'spot', name: spot?.chosen?.name ?? null, key: groupKey(auto.focus.targetIds) } : { kind: 'model' },
  };
  const keyframes = sc.cameraTrack.keyframes.length > 0;
  let problem: CameraPathProblem | null = null; let used: Scene = sc;
  if (path && !keyframes) {
    if (o.bounds) { const r = steeredScene(s, sc, o.bounds); problem = r.problem; used = r.scene; } else {
      const r = steerTrack(s, sc); problem = r.problem; if (!r.problem) used = { ...sc, cameraTrack: r.track };
    }
  }
  const ut = used.cameraTrack; const uo = ut.options;
  const map = { startDeg: normalizeYaw(startAzimuthOf(s, ut.preset ?? preset, uo) - front), sweepDeg: sweepOf(ut.preset ?? preset, uo) };
  const state: CameraPathView['state'] = keyframes ? 'keyframes' : !path ? 'auto' : problem ? 'error' : 'set';
  return { sceneId, state, from: path?.from ?? null, to: path?.to ?? null, problem, suggested, map };
}

/**
 * 컷의 시작 · 끝 고르기 (안 준 쪽은 그대로, null = 그쪽을 Auto로). 둘 다 Auto가 되면 경로를 지운다 (= Reset to auto).
 * 끝 디테일은 지금 모델의 묶음에서 (facts) — 상자 · 보는 방위각 · 카메라가 모델 상자 밖에 있는 고도를 디테일 컷과 같은 식(focusOptions)으로 재서 둔다.
 * 꺼진 디테일 칸도 고를 수 있다 (그 컷은 칸을 켤 때까지 Auto로 돌고 화면은 "Needs a look")
 */
export function setCameraPath(s: ProjectSnapshot, sceneId: string, patch: { from?: CameraFrom | null; to?: CameraToPick | null }, facts: ModelFacts | null): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId);
  if (!sc || sc.kind !== 'model' || !sc.cameraTrack.preset) return { ok: false, reason: 'not-found' };
  const cur = pathOf(sc);
  let to: CameraTo | null = cur?.to ?? null;
  if (patch.to !== undefined) {
    if (!patch.to) to = null;
    else if (patch.to.kind === 'model') to = { kind: 'model' };
    else {
      const key = patch.to.key;
      if (cur?.to?.kind === 'spot' && !cur.to.gone && groupKey(cur.to.focus.targetIds) === key) to = cur.to;
      else {
        const group = facts?.groups.find((g) => g.key === key); if (!group || !facts) return { ok: false, reason: 'not-found' };
        const { path: _p, ...auto } = sc.cameraTrack.options; void _p;
        const camera = { motion: 'focus' as const, yaw: 'spot' as const, yawDeltaDeg: sc.cameraTrack.preset === 'focus' ? auto.turnDeg : DIRECTOR_CONFIG.focus.minDeg, push: DIRECTOR_CONFIG.focus.push, elevationDeg: DIRECTOR_CONFIG.focus.elevationDeg };
        const fo = focusOptions(facts, group, { camera }, s.aspect, sc.durationFrames, s.direction?.frontYawDeg ?? null);
        to = { kind: 'spot', name: group.name, focus: fo.focus!, elevationDeg: fo.elevationDeg };
      }
    }
  }
  const from = patch.from !== undefined ? patch.from : cur?.from ?? null;
  const next: CameraPath | null = from || to ? { from: from ? { side: from.side, height: from.height } : null, to } : null;
  if (JSON.stringify(next) === JSON.stringify(cur)) return { ok: true, snapshot: s };
  const { path: _old, ...options } = sc.cameraTrack.options; void _old;
  return updateScene(s, sceneId, { cameraTrack: { ...sc.cameraTrack, options: next ? { ...options, path: next } : options } });
}

/** Reset to auto: 그 컷의 경로를 지운다 (나머지 카메라 옵션은 처음부터 Auto 그대로라 손대지 않는다) */
export function resetCameraPath(s: ProjectSnapshot, sceneId: string): OpResult {
  return setCameraPath(s, sceneId, { from: null, to: null }, null);
}
