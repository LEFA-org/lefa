// Quick "Camera path" (편집기 D9 · ED13~ED17) · "Camera" (D10 시작 · 끝 시점 — 키프레임은 ./camera-view, evaluate steeredScene): 컷 카메라에 사람이 고른 시작(From) · 끝(To)을 얹는다. 순수 — 미리보기 · 내보내기가 같은 evaluate()로 쓴다.
//  - 저장: cameraTrack.options.path (선택 필드). 나머지 옵션은 Auto(템플릿 · 스타일 · 디테일 바꾸기가 둔 값) 그대로 — 지우면 Auto로 돌아간다
//  - 평가: steerTrack이 Auto 옵션 위에 경로를 얹은 트랙을 만든다. 키프레임(Fine-tune)이 있으면 키프레임이 이긴다
//  - 끝이 디테일 칸인데 그 칸이 꺼졌거나 없어졌으면(바꾸기 · 모델 버전) 그 컷은 Auto로 돌고 화면은 "Needs a look" (모델 안 · 화면 밖 점검은 evaluate steeredScene)
//  - 템플릿 바꾸기: 컷 수와 컷 종류(디테일 · 전체)가 같으면 컷마다 그대로 남기고, 다르면 모두 Auto (carryCameraPaths — 알림은 템플릿 바꾸기 요약)
import { CAMERA_PATH_CONFIG, DIRECTION_CONFIG, DIRECTOR_CONFIG } from '../media-direction-config';
import { heroAzimuth, normalizeYaw } from './direction';
import { sortedScenes, type CameraPreset, type CameraPresetOptions, type CameraTrack, type ProjectSnapshot, type Scene } from './schema';
import type { CameraPath } from './camera-path-data';

/** 경로가 지금 쓰이지 못하는 이유: 끝 디테일 칸이 꺼졌다 · 디테일 칸에 없다(바꿨거나 모델 버전에 없다) · 카메라가 모델 안으로 들어간다 · 맞출 것이 화면(안전영역) 밖 */
export const CAMERA_PATH_PROBLEMS = ['spot-off', 'spot-gone', 'inside-model', 'off-frame'] as const;
export type CameraPathProblem = (typeof CAMERA_PATH_PROBLEMS)[number];

export const pathOf = (sc: Scene): CameraPath | null => sc.cameraTrack.options.path ?? null;
const keyOf = (ids: readonly string[]) => ids.join(',');

/** 그 부품 묶음이 디테일 칸에 있는지: on = 켜진 칸(장면이 있다), off = 꺼진 칸, none = 어느 칸에도 없다 */
export function spotStatus(s: Pick<ProjectSnapshot, 'direction' | 'scenes'>, targetIds: readonly string[]): 'on' | 'off' | 'none' {
  const key = keyOf(targetIds); const poi = s.direction?.poi ?? [];
  let found: 'off' | 'none' = 'none';
  for (const shot of s.direction?.shots ?? []) {
    if (shot.target.kind !== 'group') continue;
    const chosen = poi[shot.target.spot];
    if (!chosen || keyOf(chosen.targetIds) !== key) continue;
    if (s.scenes.some((x) => x.id === shot.sceneId)) return 'on';
    found = 'off';
  }
  return found;
}

/** focus 경로가 컷 동안 도는 각 (camera.ts fittedKeyframes 'focus'와 같은 범위) */
const focusSweep = (turnDeg: number) => { const f = DIRECTOR_CONFIG.focus; return Math.sign(turnDeg || 1) * Math.min(f.maxDeg, Math.max(f.minDeg, Math.abs(turnDeg))); };
/** 프리셋 경로의 첫 프레임 방위각 = 기준 방위각(az0) + 이 값 (camera.ts 경로들과 같다) */
function startOffset(preset: CameraPreset, o: CameraPresetOptions): number {
  if (preset === 'fly-through') return -70;
  if (preset === 'focus') return -focusSweep(o.turnDeg) / 2;
  return 0;
}
/** 트랙(경로를 얹지 않은 Auto)의 기준 방위각 — evaluate cameraFraming과 같은 식 */
const baseAzimuth = (s: Pick<ProjectSnapshot, 'direction'>, preset: CameraPreset, o: CameraPresetOptions) =>
  (preset === 'focus' ? o.focus?.yawDeg ?? null : null) ?? heroAzimuth(s) + (o.yawOffsetDeg ?? 0);
/** 그 트랙이 시작하는 방위각 (도) */
export const startAzimuthOf = (s: Pick<ProjectSnapshot, 'direction'>, preset: CameraPreset, o: CameraPresetOptions) => baseAzimuth(s, preset, o) + startOffset(preset, o);

/**
 * 경로를 얹은 카메라 트랙. 경로가 없거나 · 모델 장면이 아니거나 · 프리셋이 없거나 · 키프레임이 있으면 그대로 (problem 없음).
 * 끝 디테일 칸이 꺼졌거나 없으면 Auto 트랙(경로만 뺀 것)과 그 이유.
 *  - To = 디테일 묶음: focus 프리셋으로 그 묶음을 (Auto가 이미 같은 묶음을 보면 Auto 옵션 그대로 — 디렉터가 올려 둔 고도 · 도는 각)
 *  - To = 모델 전체: 디테일 컷이면 orbit(상자 맞춤)으로 바꾸고 디테일 컷이 시작하던 방위각에서 시작한다. 전체 컷은 그대로
 *  - From: 시작 방위각 = 정면 + 방향각, 고도 = 높이각 (top · fly-through는 고도가 정해진 경로라 방향만)
 */
export function steerTrack(s: Pick<ProjectSnapshot, 'direction' | 'scenes'>, scene: Scene): { track: CameraTrack; problem: CameraPathProblem | null } {
  const tr = scene.cameraTrack; const path = tr.options.path;
  if (!path || scene.kind !== 'model' || !tr.preset || tr.keyframes.length) return { track: tr, problem: null };
  const { path: _p, ...auto } = tr.options; void _p;
  const to = path.to;
  if (to?.kind === 'spot') {
    const st = to.gone ? 'none' : spotStatus(s, to.focus.targetIds);
    if (st !== 'on') return { track: { ...tr, options: auto }, problem: st === 'off' ? 'spot-off' : 'spot-gone' };
  }
  // 시점(D10)이 고른 디테일도 같은 규칙 (칸을 끄거나 모델 버전에서 사라지면 그 컷은 Auto)
  for (const v of [path.start, path.end]) {
    const d = v?.detail; if (!d) continue;
    const st = d.gone ? 'none' : spotStatus(s, d.focus.targetIds);
    if (st !== 'on') return { track: { ...tr, options: auto }, problem: st === 'off' ? 'spot-off' : 'spot-gone' };
  }
  let preset: CameraPreset = tr.preset; let o: CameraPresetOptions = { ...auto };
  const hero = heroAzimuth(s);
  if (to?.kind === 'spot' && !(preset === 'focus' && auto.focus && keyOf(auto.focus.targetIds) === keyOf(to.focus.targetIds))) {
    const { yawOffsetDeg: _y, ...rest } = o; void _y;
    o = { ...rest, fill: DIRECTOR_CONFIG.focus.fill, push: DIRECTOR_CONFIG.focus.push, elevationDeg: to.elevationDeg, focus: { ...to.focus, targetIds: [...to.focus.targetIds] } };
    preset = 'focus';
  } else if (to?.kind === 'model' && preset === 'focus') {
    const start = startAzimuthOf(s, preset, auto);
    const { focus: _f, push: _q, ...rest } = o; void _f; void _q;
    o = { ...rest, fill: DIRECTION_CONFIG.fill.target, yawOffsetDeg: normalizeYaw(start - hero) };
    preset = 'orbit';
  }
  const from = path.from;
  if (from) {
    const C = CAMERA_PATH_CONFIG;
    if (preset !== 'top' && preset !== 'fly-through') o.elevationDeg = C.heightDeg[from.height];
    const start = (s.direction?.frontYawDeg ?? 0) + C.sideDeg[from.side];
    if (preset === 'focus' && o.focus) o.focus = { ...o.focus, yawDeg: null };
    o.yawOffsetDeg = normalizeYaw(start - startOffset(preset, o) - hero);
  }
  return { track: { preset, options: o, keyframes: [] }, problem: null };
}

/**
 * 경로를 얹으면 그 컷이 디테일(focus)인지 — 경로가 없으면 지금 프리셋대로 (품질 점검의 "모델 전체 컷").
 * 스냅샷을 주면 끝 칸이 꺼졌거나 없어 Auto로 도는 컷은 Auto 프리셋으로 본다 (모델 안 · 화면 밖 판정은 모델 상자가 있는 evaluate steeredScene)
 */
export function aimsAtDetail(sc: Scene, s?: Pick<ProjectSnapshot, 'direction' | 'scenes'>): boolean {
  // 시점(D10): 어느 쪽이든 디테일을 고르면 디테일 컷 (quality isFullModelShot과 같다). 쓰지 못해 Auto로 돌면 Auto 프리셋대로
  const path = pathOf(sc);
  if ((path?.start || path?.end) && !sc.cameraTrack.keyframes.length && !(s && steerTrack(s, sc).problem)) return !!(path.start?.detail || path.end?.detail);
  if (s && pathOf(sc)) return steerTrack(s, sc).track.preset === 'focus';
  const to = pathOf(sc)?.to;
  if (to?.kind === 'spot' && !sc.cameraTrack.keyframes.length) return true;
  if (to?.kind === 'model' && !sc.cameraTrack.keyframes.length) return false;
  return sc.cameraTrack.preset === 'focus';
}

/**
 * 템플릿 바꾸기의 카메라 경로 규칙: 옛 · 새 장면의 모델 컷 수가 같고 순서마다 컷 종류(디테일 focus · 전체)가 같으면 같은 순번 컷에 그대로 옮긴다.
 * 하나라도 다르면 모두 Auto (컷이 하는 일이 달라 같은 시작 · 끝이 맞지 않는다). 끝 디테일 칸이 새 계획에 없으면 옮긴 뒤 그 컷이 "Needs a look"이 된다.
 * kept = 옮긴 경로가 있다, dropped = 경로가 있었는데 Auto로 돌아갔다. 경로가 없으면 같은 스냅샷
 */
export function carryCameraPaths(existing: ProjectSnapshot, built: ProjectSnapshot): { snapshot: ProjectSnapshot; kept: boolean; dropped: boolean } {
  const model = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((x) => x.kind === 'model');
  const old = model(existing);
  if (!old.some((x) => pathOf(x))) return { snapshot: built, kept: false, dropped: false };
  const now = model(built);
  const same = old.length === now.length && old.every((x, i) => (x.cameraTrack.preset === 'focus') === (now[i]!.cameraTrack.preset === 'focus'));
  if (!same) return { snapshot: built, kept: false, dropped: true };
  const carried = new Map(now.map((x, i) => [x.id, pathOf(old[i]!)]));
  const scenes = built.scenes.map((sc) => {
    const path = carried.get(sc.id);
    return path ? { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, path } } } : sc;
  });
  return { snapshot: { ...built, scenes }, kept: true, dropped: false };
}
