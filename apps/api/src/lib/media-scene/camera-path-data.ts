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
/** 둘 중 하나는 있다 (둘 다 없으면 path를 지운다 = Auto) */
export type CameraPath = { from: CameraFrom | null; to: CameraTo | null };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const oneOf = <T extends string>(x: unknown, list: readonly T[]): x is T => (list as readonly unknown[]).includes(x);

/** cameraTrack.options.path의 모양 */
export function validCameraPath(x: unknown): boolean {
  if (!isObj(x) || (x.from === null && x.to === null)) return false;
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
