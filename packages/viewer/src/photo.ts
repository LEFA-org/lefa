// Photo Mode 촬영 엔진의 순수 부분 (PRD v1 PM-03 · 04 · 07 · 08): 타입 · 화면비 틀 · 렌즈 · 접사 거리 · 타일 · 오류 코드 · 배경 칠하기.
// three · WebGL을 모르는 값과 식만 있어 단위 테스트가 바로 돈다. 뷰어(viewer.ts)가 이 식을 그대로 쓴다.
import { PHOTO_CONFIG } from './photo-config';
import type { Quality } from './realism';
import type { LensView } from './lens';
import type { LightRig } from './scene-look';

type Vec3 = [number, number, number];

// ── 값의 모양 (앱의 ShotSnapshot이 이 모양으로 매핑된다 — 뷰어는 앱 코드를 모른다)
/** 배경: 촬영 PNG 안에 칠한다 (투명이면 칠하지 않는다). Media Lab BACKGROUNDS의 칠하기(flat · linear · radial)와 같은 식 */
export type PhotoBackground =
  | { type: 'transparent' }
  | { type: 'solid'; color: string }
  | { type: 'linear'; top: string; bottom: string }
  | { type: 'radial'; inner: string; outer: string };
/** 촬영 룩: 조명 리그 · 바닥(그림자만 받는 면) · 배경 · 품질. 빠진 칸은 기본으로 돌아간다 (setLook은 통째로 바꾼다) */
export type PhotoLook = {
  lights?: LightRig | null;
  /** visible: false면 바닥(그림자)을 그리지 않는다. 없으면 lights.floor → 뷰어 기본 */
  floor?: { opacity: number; color: string; visible?: boolean } | null;
  background?: PhotoBackground;
  /** Clean = 'standard' · Realistic = 'realistic' (주인 결정). 없으면 지금 품질 그대로 */
  quality?: Quality;
};
export type Projection = 'perspective' | 'orthographic';
/** 촬영 프레임 기준의 카메라: fov · orthoHalfHeight는 **촬영 프레임(화면비 틀)의 세로** 기준이다 */
export type ShotCamera = { position: Vec3; target: Vec3; fov: number; roll?: number; projection?: Projection; orthoHalfHeight?: number };
export type ShotView = { camera?: ShotCamera; look?: PhotoLook; /** 렌즈 효과(DOF) — 있으면 그것으로, 키가 없으면 지금 것 */ lens?: LensView | null };
export type CaptureOptions = { size: { width: number; height: number }; transparent?: boolean; signal?: AbortSignal };
export type CaptureResult = { blob: Blob; width: number; height: number; tiles: number; ms: { render: number; encode: number } };
/** 렌즈 이름 */
export type LensName = keyof typeof PHOTO_CONFIG.lens;
/** 접사 결과: part = 부품 식별자로 거리까지 제안 · surface = 부품 식별자가 없어 교차점으로 중심만 옮김 */
export type FocusResult = { kind: 'part' | 'surface'; id: string | null; world: Vec3 };

/** 촬영 실패의 구분: 호출한 화면이 안내 · 재시도(1,024px 등)를 고른다 */
export type ShotErrorCode =
  | 'NOT_READY' // 모델이 아직 없다
  | 'BAD_SIZE' // 크기가 정수가 아니거나 0 이하
  | 'TOO_LARGE' // 기기 · 브라우저 한도 밖 (작은 크기로 다시)
  | 'OUT_OF_MEMORY' // 그릴 버퍼 · 캔버스를 못 잡았다
  | 'CONTEXT_LOST' // WebGL 컨텍스트가 사라졌다
  | 'BUSY' // 다른 촬영이 진행 중
  | 'ABORTED' // 호출한 쪽이 취소했다
  | 'ENCODE_FAILED' // PNG로 못 만들었다
  | 'RENDER_FAILED'; // 그 밖의 그리기 오류
export class ShotError extends Error {
  constructor(readonly code: ShotErrorCode, message?: string, options?: { cause?: unknown }) { super(message ?? code, options); this.name = 'ShotError'; }
}

// ── 화면비 틀 (PM-07)
/** 보이는 화면(host)에서 화면비 aspect(가로/세로)인 가장 큰 가운데 사각형 (촬영 영역 마스크) */
export function containRegion(host: { width: number; height: number }, aspect: number): { x: number; y: number; width: number; height: number } {
  const ha = host.width / host.height;
  const width = aspect >= ha ? host.width : host.height * aspect;
  const height = aspect >= ha ? host.width / aspect : host.height;
  return { x: (host.width - width) / 2, y: (host.height - height) / 2, width, height };
}
/** 화면 세로 대비 촬영 프레임 세로 비율 (프레임이 화면보다 가로로 길면 1보다 작다) */
export const frameScale = (hostAspect: number, shotAspect: number) => Math.min(1, hostAspect / shotAspect);
const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
/** 화면의 세로 시야각 → 촬영 프레임의 세로 시야각 (화면 안에 촬영 영역을 그대로 자른다) */
export function shotFov(viewFov: number, hostAspect: number, shotAspect: number): number {
  return deg(2 * Math.atan(Math.tan(rad(viewFov) / 2) * frameScale(hostAspect, shotAspect)));
}
/** shotFov의 거꾸로: 저장한 촬영 카메라를 지금 화면에 다시 열 때 */
export function viewFov(shotFovDeg: number, hostAspect: number, shotAspect: number): number {
  return deg(2 * Math.atan(Math.tan(rad(shotFovDeg) / 2) / frameScale(hostAspect, shotAspect)));
}

// ── 렌즈 (PM-03): 시야각이 바뀌어도 중심 피사체의 화면 크기를 지킨다
/** 시야각을 oldFov → newFov로 바꿀 때 보는 점에서 떨어진 거리 */
export const lensDistance = (dist: number, oldFov: number, newFov: number) => (dist * Math.tan(rad(oldFov) / 2)) / Math.tan(rad(newFov) / 2);
export const clampFov = (fov: number) => Math.min(PHOTO_CONFIG.fov.max, Math.max(PHOTO_CONFIG.fov.min, fov));

// ── 직교 (PM-02 등각 · PM-03)
/** 직교 카메라가 보이는 세로 절반 (월드 길이). 원근에서 바꿀 때 보는 점 평면의 크기를 그대로 잇는다 (zoom = 1) */
export const orthoHalfHeight = (dist: number, fov: number, zoom: number) => (dist * Math.tan(rad(fov) / 2)) / zoom;
export const clampOrthoZoom = (z: number) => Math.min(PHOTO_CONFIG.ortho.zoomMax, Math.max(PHOTO_CONFIG.ortho.zoomMin, z));
/** 직교 투영 행렬의 범위: 세로 절반 half, 화면비 aspect (z는 근 · 원 평면) */
export function orthoExtents(half: number, aspect: number, near: number, far: number) {
  return { left: -half * aspect, right: half * aspect, top: half, bottom: -half, near, far };
}

// ── 접사 (PM-04)
/** 접사 거리: 부품 대각선 × 배수 (하한은 near × 배수) */
export const focusDistance = (partDiagonal: number, near: number) =>
  Math.max(partDiagonal * PHOTO_CONFIG.focus.diagonalFactor, near * PHOTO_CONFIG.focus.nearFactor);

// ── 이전 구도 스택 (PM-04 · PM-03 실행 취소 한 단계)
export class ViewStack<T> {
  private items: T[] = [];
  constructor(private readonly limit: number = PHOTO_CONFIG.viewStack) {}
  push(v: T) { this.items.push(v); if (this.items.length > this.limit) this.items.shift(); }
  pop(): T | undefined { return this.items.pop(); }
  get depth() { return this.items.length; }
  clear() { this.items = []; }
}

// ── 출력 계획 (PM-07 · PM-08): 한 번에 그릴지 타일로 나눌지, 못 그리면 이유
export type CaptureLimits = { maxDim: number; maxSinglePixels: number; tilePx: number; maxTotalPixels: number; maxSide: number };
export type CapturePlan = { mode: 'single' } | { mode: 'tiled'; tile: number; tiles: { x: number; y: number; width: number; height: number }[] };
/** 요청 크기 → 계획. 기기 한도(maxDim)를 넘거나 화소가 많으면 타일, 출력 전체가 한도를 넘으면 TOO_LARGE */
export function planCapture(size: { width: number; height: number }, limits: CaptureLimits): CapturePlan {
  const { width, height } = size;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new ShotError('BAD_SIZE', `size must be positive whole pixels, got ${width}×${height}`);
  if (width > limits.maxSide || height > limits.maxSide || width * height > limits.maxTotalPixels) throw new ShotError('TOO_LARGE', `${width}×${height} is larger than this browser can save`);
  if (width <= limits.maxDim && height <= limits.maxDim && width * height <= limits.maxSinglePixels) return { mode: 'single' };
  const tile = Math.max(1, Math.min(limits.tilePx, limits.maxDim));
  const tiles: { x: number; y: number; width: number; height: number }[] = [];
  for (let y = 0; y < height; y += tile) for (let x = 0; x < width; x += tile) tiles.push({ x, y, width: Math.min(tile, width - x), height: Math.min(tile, height - y) });
  return { mode: 'tiled', tile, tiles };
}
/** 그리다 던져진 것 → 오류 코드 (컨텍스트 손실 · 메모리 · 그 밖). 이미 ShotError면 그대로 */
export function classifyCaptureError(e: unknown, ctx: { contextLost: boolean; glError?: 'out_of_memory' | null }): ShotError {
  if (e instanceof ShotError) return e;
  if (ctx.contextLost) return new ShotError('CONTEXT_LOST', 'The graphics context was lost while taking the photo.', { cause: e });
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (ctx.glError === 'out_of_memory' || /out of memory|memory|allocation|INVALID_FRAMEBUFFER|RangeError/i.test(msg)) return new ShotError('OUT_OF_MEMORY', 'Not enough memory to draw this size.', { cause: e });
  return new ShotError('RENDER_FAILED', 'The photo couldn’t be drawn.', { cause: e });
}

// ── 배경 칠하기: 촬영 PNG와 화면 미리보기가 같은 식을 쓴다
type Ctx2D = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'createLinearGradient' | 'createRadialGradient'>;
/** Media Lab radial과 같은 식: 가운데는 위에서 42%, 반지름은 대각선의 0.62 */
const radialSpec = (w: number, h: number) => ({ cx: w / 2, cy: h * 0.42, r: Math.hypot(w, h) * 0.62 });
export function paintPhotoBackground(c: Ctx2D, w: number, h: number, bg: PhotoBackground | undefined) {
  if (!bg || bg.type === 'transparent') return;
  if (bg.type === 'solid') c.fillStyle = bg.color;
  else if (bg.type === 'linear') { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, bg.top); g.addColorStop(1, bg.bottom); c.fillStyle = g; }
  else { const { cx, cy, r } = radialSpec(w, h); const g = c.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, bg.inner); g.addColorStop(1, bg.outer); c.fillStyle = g; }
  c.fillRect(0, 0, w, h);
}
/** 화면 미리보기 뒤에 깔 CSS 배경 (투명 WebGL 위). radial은 size를 주면 출력과 같은 반지름 */
export function photoBackgroundCss(bg: PhotoBackground | undefined, size?: { width: number; height: number }): string {
  if (!bg || bg.type === 'transparent') return 'transparent';
  if (bg.type === 'solid') return bg.color;
  if (bg.type === 'linear') return `linear-gradient(${bg.top}, ${bg.bottom})`;
  const r = size ? `${Math.round(radialSpec(size.width, size.height).r)}px` : 'farthest-corner';
  return `radial-gradient(circle ${r} at 50% 42%, ${bg.inner}, ${bg.outer})`;
}
