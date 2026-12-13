// 디렉터가 스냅샷에 남기는 값 (계획 3.2): 샷 계획(direction.shots)과 고른 디테일(direction.poi)의 모양과 검사.
// schema.ts가 읽으니 여기서는 다른 장면 파일을 부르지 않는다 (brand-data.ts와 같은 자리). 모양은 문서 7장의 컷 계획을 프레임 단위로 옮긴 것
import type { Bounds } from './schema';

export const SHOT_INTENTS = [
  'hero_hook', 'silhouette', 'detail', 'return', 'ending', 'elevation', 'opposite', 'wide', 'finished', 'base', 'build', 'last_step',
] as const;
export type ShotIntent = (typeof SHOT_INTENTS)[number];
export const SHOT_MOTIONS = ['orbit', 'dolly', 'focus'] as const;
export type ShotMotion = (typeof SHOT_MOTIONS)[number];
export const SHOT_CHECKS = ['model_not_clipped', 'original_geometry', 'text_not_over_model', 'detail_in_frame', 'verified_text_only', 'real_build_order'] as const;
export type ShotCheck = (typeof SHOT_CHECKS)[number];
export const SHOT_SLOTS = ['title', 'sub', 'detail'] as const;
export type ShotSlot = (typeof SHOT_SLOTS)[number];
/** 글자로 올리는 값 — 작품 데이터에 묶인 것만 (지어낸 문구는 없다) */
export const SHOT_BINDINGS = ['title', 'creator', 'part-count', 'dimensions', 'build-progress'] as const;
export type ShotBinding = (typeof SHOT_BINDINGS)[number];
/** 컷의 시작 방위: hero = 정면 + 3/4, opposite = 반대쪽 3/4, front = 정면, spot = 디테일 묶음 쪽 */
export const SHOT_YAWS = ['hero', 'opposite', 'front', 'back', 'spot'] as const;
export type ShotYaw = (typeof SHOT_YAWS)[number];

/** 컷 하나. 프레임은 프로젝트 기준 (endFrame은 다음 컷의 시작 — 합 = 전체 길이). target은 모델 가운데 또는 디테일 칸(spot)의 묶음 */
export type DirectorShot = {
  id: string;
  startFrame: number; endFrame: number;
  intent: ShotIntent;
  target: { kind: 'model' } | { kind: 'group'; spot: number; targetIds: string[] };
  framing: 'full_model' | 'detail';
  /** turntable: 이 컷의 orbit은 영상 전체를 도는 하나의 회전의 한 구간 (./turntable) — 방위는 컷의 시작 시간으로 정해진다 (선택 필드) */
  camera: { motion: ShotMotion; yaw: ShotYaw; yawDeltaDeg: number; push: number; elevationDeg: number; turntable?: true };
  transitionOut: 'cut';
  overlay: { binding: ShotBinding; slot: ShotSlot }[];
  verification: ShotCheck[];
  /** 이 컷으로 만든 장면 (지금 없으면 그 컷은 빠진 것 — 디테일을 끈 경우) */
  sceneId: string;
  /** 조립 소개(C): 실제 단계 목록의 비율 — from 앞은 놓여 있고, from~to는 이 컷에서 쌓이고, to 뒤는 숨는다 */
  build?: { from: number; to: number };
};
/** 디테일 칸 하나: 고른 부품 묶음 (targetIds)과 이름 (서브모델 이름, 없으면 null — 화면은 "Detail 1"). null = 이 칸에 고른 것이 없다 */
export type DirectorSpot = { targetIds: string[]; name: string | null } | null;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const int = (x: unknown, min = 0) => typeof x === 'number' && Number.isInteger(x) && x >= min;
const num = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const str = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 200 && !x.includes('\u0000');
const ids = (x: unknown) => Array.isArray(x) && x.length <= 2000 && x.every(str);
const oneOf = <T extends string>(x: unknown, list: readonly T[]): x is T => (list as readonly unknown[]).includes(x);

/** 샷 하나의 모양 · 범위 (컷 사이의 연결은 보지 않는다 — 장면을 고친 뒤에도 계획은 기록으로 남는다) */
export function validShot(x: unknown): boolean {
  if (!isObj(x) || !str(x.id) || !int(x.startFrame) || !int(x.endFrame, 1) || (x.endFrame as number) <= (x.startFrame as number)) return false;
  if (!oneOf(x.intent, SHOT_INTENTS) || !oneOf(x.framing, ['full_model', 'detail'] as const) || x.transitionOut !== 'cut' || !str(x.sceneId)) return false;
  const t = x.target;
  if (!isObj(t) || (t.kind !== 'model' && !(t.kind === 'group' && int(t.spot) && (t.spot as number) < 10 && ids(t.targetIds)))) return false;
  const c = x.camera;
  if (!isObj(c) || !oneOf(c.motion, SHOT_MOTIONS) || !oneOf(c.yaw, SHOT_YAWS) || !num(c.yawDeltaDeg, -360, 360) || !num(c.push, 0, 1) || !num(c.elevationDeg, -89, 89) || !(c.turntable === undefined || c.turntable === true)) return false;
  if (x.build !== undefined && !(isObj(x.build) && num(x.build.from, 0, 1) && num(x.build.to, 0, 1) && (x.build.from as number) <= (x.build.to as number))) return false;
  if (!Array.isArray(x.overlay) || x.overlay.length > 4 || !x.overlay.every((o) => isObj(o) && oneOf(o.binding, SHOT_BINDINGS) && oneOf(o.slot, SHOT_SLOTS))) return false;
  return Array.isArray(x.verification) && x.verification.length > 0 && x.verification.every((v) => oneOf(v, SHOT_CHECKS));
}
export const validShots = (x: unknown) => Array.isArray(x) && x.length <= 30 && x.every(validShot);
export const validSpots = (x: unknown) =>
  Array.isArray(x) && x.length <= 10 && x.every((s) => s === null || (isObj(s) && ids(s.targetIds) && (s.targetIds as unknown[]).length > 0 && (s.name === null || (typeof s.name === 'string' && s.name.length <= 120 && !s.name.includes('\u0000')))));

/** camera options.focus의 모양 */
export function validFocus(x: unknown): boolean {
  if (!isObj(x) || !ids(x.targetIds) || !(x.yawDeg === null || num(x.yawDeg, -360, 360))) return false;
  const b = x.box as Bounds | undefined;
  const v = (a: unknown) => Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === 'number' && Number.isFinite(n));
  return isObj(b) && v(b.min) && v(b.max) && b.min.every((m, i) => m <= b.max[i]!);
}
