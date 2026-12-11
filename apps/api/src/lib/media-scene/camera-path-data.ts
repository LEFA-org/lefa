// Quick "Camera path"이 스냅샷에 남기는 값 (편집기 D9 · ED13~ED17): 컷 카메라의 사람이 고른 시작(From) · 끝(To). 모양과 검사만.
// schema.ts가 읽으니 여기서는 다른 장면 파일을 부르지 않는다 (director-data.ts와 같은 자리). 평가 · 고치기는 ./camera-path
import { validFocus } from './director-data';
import type { CameraFocus } from './schema';

/** 위에서 본 십자의 네 쪽 (정면 기준) */
export const CAMERA_SIDES = ['front', 'right', 'back', 'left'] as const;
export type CameraSide = (typeof CAMERA_SIDES)[number];
export const CAMERA_HEIGHTS = ['above', 'level', 'below'] as const;
export type CameraHeight = (typeof CAMERA_HEIGHTS)[number];

/** 카메라가 시작하는 곳: 정면 기준 방향 + 높이 (각도는 CAMERA_PATH_CONFIG — 정면을 바꾸면 같이 돈다) */
export type CameraFrom = { side: CameraSide; height: CameraHeight };
/**
 * 카메라가 끝나는 것: 모델 전체 또는 디테일 칸의 부품 묶음. 묶음은 고를 때 모델에서 잰 focus(상자 · 보는 방위각)와
 * 카메라가 모델 상자 밖에 있는 고도(director focusOptions)를 같이 둔다 — 평가할 때 모델 정보 없이 쓴다.
 * gone = 모델 버전을 바꿔 그 묶음의 부품이 새 모델에 없다 (model-swap) — 오류 상태, 컷은 Auto로 돈다
 */
export type CameraTo =
  | { kind: 'model' }
  | { kind: 'spot'; name: string | null; focus: CameraFocus; elevationDeg: number; gone?: true };
/**
 * Quick "Camera" (편집기 D10 · CAM01~07)가 남기는 시점 하나 (판을 올리지 않고 더한 선택 필드): 정면 기준 방향 각(도, 오른쪽 +) · 카메라 높이(고도, 도) ·
 * 크기(맞출 것 — 모델 또는 detail — 이 화면 가로에서 차지하는 비율) · 옮김(pan — 맞출 것의 가운데를 모델 자리 가운데에서 화면 비율만큼, 오른쪽 · 아래 +).
 * detail = "Zoom to a detail"로 고른 디테일 칸의 묶음 (고를 때 모델에서 잰 상자 — 평가할 때 모델 정보 없이 쓴다). gone = 모델 버전을 바꿔 그 부품이 없다
 */
export type CameraView = {
  angleDeg: number; heightDeg: number; size: number; pan?: [number, number];
  detail?: { name: string | null; focus: CameraFocus; gone?: true };
};
/**
 * 컷의 사람이 정한 카메라. from · to = 예전 "Camera path"(D9) 고르기 — 저장된 프로젝트를 그대로 읽으려고 남겼다 (새 화면은 쓰지 않는다).
 * start · end = 새 "Camera"(D10)의 시작 · 끝 시점 (선택 필드 — 없으면 그쪽은 Auto). 넷 중 하나는 있다 (모두 없으면 path를 지운다 = Auto)
 */
export type CameraPath = { from: CameraFrom | null; to: CameraTo | null; start?: CameraView; end?: CameraView };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const oneOf = <T extends string>(x: unknown, list: readonly T[]): x is T => (list as readonly unknown[]).includes(x);

const num = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
/** 시점 하나의 모양 (범위는 넉넉히 — 화면의 범위는 CAMERA_VIEW_CONFIG) */
export function validCameraView(x: unknown): boolean {
  if (!isObj(x) || !num(x.angleDeg, -360, 360) || !num(x.heightDeg, -89, 89) || !num(x.size, 0.01, 10)) return false;
  if (x.pan !== undefined && !(Array.isArray(x.pan) && x.pan.length === 2 && x.pan.every((v) => num(v, -1, 1)))) return false;
  const d = x.detail;
  if (d === undefined) return true;
  if (!isObj(d) || !validFocus(d.focus) || !(d.focus as CameraFocus).targetIds.length) return false;
  if (!(d.name === null || (typeof d.name === 'string' && d.name.length <= 120 && !d.name.includes('\u0000')))) return false;
  return d.gone === undefined || d.gone === true;
}

/** cameraTrack.options.path의 모양 */
export function validCameraPath(x: unknown): boolean {
  if (!isObj(x)) return false;
  if (x.start !== undefined && !validCameraView(x.start)) return false;
  if (x.end !== undefined && !validCameraView(x.end)) return false;
  if (x.from === null && x.to === null && x.start === undefined && x.end === undefined) return false;
  const f = x.from;
  if (f !== null && !(isObj(f) && oneOf(f.side, CAMERA_SIDES) && oneOf(f.height, CAMERA_HEIGHTS))) return false;
  const t = x.to;
  if (t === null) return true;
  if (!isObj(t)) return false;
  if (t.kind === 'model') return true;
  if (t.kind !== 'spot' || !validFocus(t.focus) || !(t.focus as CameraFocus).targetIds.length) return false;
  if (!(t.name === null || (typeof t.name === 'string' && t.name.length <= 120 && !t.name.includes('\u0000')))) return false;
  if (t.gone !== undefined && t.gone !== true) return false;
  return typeof t.elevationDeg === 'number' && Number.isFinite(t.elevationDeg) && t.elevationDeg >= -89 && t.elevationDeg <= 89;
}
