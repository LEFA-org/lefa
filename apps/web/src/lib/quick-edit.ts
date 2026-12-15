// 빠른 편집(Studio 사진·3D 탭의 Touch up)의 순수 계산 — 화면(CropFrame)과 내보내기(그린 파일)가 같은 함수를 쓴다.
// 좌표: 사진을 rotate만큼 돌린 그림(가로 W × 세로 H) 위의 0..1 비율. 상태는 모양 · 확대 · 틀 가운데 · 돌림이고, 틀(crop)은 늘 그림 안에 있다
import { cropOutputSize, QUICK_EDIT_CONFIG, rotatedSize, type CropRect, type QuickAspect, type Rotation } from '@api/lib/media-derive-config';

export type QuickState = { rotate: Rotation; aspect: QuickAspect; zoom: number; cx: number; cy: number };
export const START: QuickState = { rotate: 0, aspect: QUICK_EDIT_CONFIG.defaultAspect, zoom: 1, cx: 0.5, cy: 0.5 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 모양의 가로 ÷ 세로 ('original'이면 돌린 그림 그대로) */
export function aspectRatio(aspect: QuickAspect, W: number, H: number): number {
  if (aspect === 'original') return W / H;
  const [a, b] = aspect.split(':').map(Number);
  return a! / b!;
}

/** 지금 틀의 크기 (비율): 확대 1이면 고른 모양이 그림에 꽉 차고, 확대할수록 작아진다 */
function frameSize(s: QuickState, W: number, H: number): { w: number; h: number } {
  const a = aspectRatio(s.aspect, W, H);
  const base = W / H > a ? { w: (H * a) / W, h: 1 } : { w: 1, h: W / a / H };
  return { w: base.w / s.zoom, h: base.h / s.zoom };
}

/** 확대를 범위 안에, 가운데를 틀이 그림 밖으로 나가지 않는 곳에 */
export function settle(s: QuickState, W: number, H: number): QuickState {
  const zoom = clamp(s.zoom, 1, QUICK_EDIT_CONFIG.zoomMax);
  const f = frameSize({ ...s, zoom }, W, H);
  return { ...s, zoom, cx: clamp(s.cx, f.w / 2, 1 - f.w / 2), cy: clamp(s.cy, f.h / 2, 1 - f.h / 2) };
}

/** 상태 → 서버에 보낼 crop (돌린 그림 위의 0..1 비율, 끝의 반올림은 그림 안으로) */
export function cropOf(s: QuickState, W: number, H: number): CropRect {
  const t = settle(s, W, H); const f = frameSize(t, W, H);
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  const w = r(Math.min(1, f.w)); const h = r(Math.min(1, f.h));
  return { x: r(clamp(t.cx - f.w / 2, 0, 1 - w)), y: r(clamp(t.cy - f.h / 2, 0, 1 - h)), w, h };
}

/**
 * 사진 옮기기: dx · dy = 틀 크기에 대한 비율 (화살표 한 번 = nudge). 사진을 오른쪽으로 옮기면 틀은 그림의 왼쪽을 본다 —
 * 끌기 · 화살표 · 방향키 모두 "사진이 움직이는 쪽"이다
 */
export function nudge(s: QuickState, dx: number, dy: number, W: number, H: number): QuickState {
  const f = frameSize(settle(s, W, H), W, H);
  return settle({ ...s, cx: s.cx - dx * f.w, cy: s.cy - dy * f.h }, W, H);
}

/** 확대 (가운데는 그대로, 그림 밖으로 나가면 안으로) */
export const zoomTo = (s: QuickState, zoom: number, W: number, H: number): QuickState => settle({ ...s, zoom }, W, H);

/** 모양 바꾸기 — 가운데는 그대로 */
export const withAspect = (s: QuickState, aspect: QuickAspect, W: number, H: number): QuickState => settle({ ...s, aspect }, W, H);

/**
 * 시계 방향으로 90° 돌리기. W · H = 돌리기 전 그림(지금 rotate) 크기. 보던 곳(가운데)은 돌린 그림에서도 같은 곳이다: (x, y) → (1 − y, x)
 */
export function turn(s: QuickState, W: number, H: number): QuickState {
  const rotate = ((s.rotate + 90) % 360) as Rotation;
  return settle({ ...s, rotate, cx: 1 - s.cy, cy: s.cx }, H, W);
}

/** 원본(방향을 바로잡은 W0 × H0)과 rotate로 돌린 그림 크기 */
export const turned = (W0: number, H0: number, rotate: Rotation) => rotatedSize(W0, H0, rotate);

/** 아무것도 바뀌지 않은 상태인지 (돌리지 않았고 틀이 그림 전체) — 원본에 적용할 게 없다 */
export function untouched(s: QuickState, W: number, H: number): boolean {
  const c = cropOf(s, W, H);
  return s.rotate === 0 && c.x < 1e-4 && c.y < 1e-4 && c.w > 1 - 1e-4 && c.h > 1 - 1e-4;
}

/** 같은 crop · rotate인지 (다듬은 사진을 다시 열고 그대로 두었다) */
export function sameCrop(a: { crop: CropRect; rotate: Rotation }, b: { crop: CropRect; rotate: Rotation }): boolean {
  const e = 1e-4;
  return a.rotate === b.rotate && Math.abs(a.crop.x - b.crop.x) < e && Math.abs(a.crop.y - b.crop.y) < e && Math.abs(a.crop.w - b.crop.w) < e && Math.abs(a.crop.h - b.crop.h) < e;
}

/**
 * 다듬은 사진을 다시 열 때: 저장한 crop · rotate → 상태. 모양은 비율이 가장 가까운 것, 확대 = 꽉 찬 틀 ÷ 저장한 틀. W0 · H0 = 방향을 바로잡은 원본 크기
 */
export function fromCrop(saved: { crop: CropRect; rotate: Rotation }, W0: number, H0: number): QuickState {
  const { width: W, height: H } = turned(W0, H0, saved.rotate);
  const want = (saved.crop.w * W) / (saved.crop.h * H);
  const aspect = [...QUICK_EDIT_CONFIG.aspects].sort((a, b) => Math.abs(aspectRatio(a, W, H) - want) - Math.abs(aspectRatio(b, W, H) - want))[0]!;
  const full = frameSize({ ...START, aspect, zoom: 1 }, W, H);
  return settle({ rotate: saved.rotate, aspect, zoom: full.w / saved.crop.w, cx: saved.crop.x + saved.crop.w / 2, cy: saved.crop.y + saved.crop.h / 2 }, W, H);
}

/**
 * 화면에 그리기: 상자(boxW × boxH px) 안에 틀을 여백(margin 비율)을 두고 가운데 놓고, 틀 안에 crop 부분이 꽉 차게 돌린 그림을 놓는다.
 * scale = 돌린 그림 1px이 화면 몇 px인지, left · top = 돌린 그림의 왼쪽 위가 상자의 어디에 오는지, frame = 틀의 자리
 */
export function placement(s: QuickState, W: number, H: number, boxW: number, boxH: number, margin = 0.08) {
  const c = cropOf(s, W, H);
  const fw0 = c.w * W; const fh0 = c.h * H;
  const room = { w: boxW * (1 - 2 * margin), h: boxH * (1 - 2 * margin) };
  const scale = Math.min(room.w / fw0, room.h / fh0);
  const frame = { w: fw0 * scale, h: fh0 * scale, x: 0, y: 0 };
  frame.x = (boxW - frame.w) / 2; frame.y = (boxH - frame.h) / 2;
  return { scale, left: frame.x - c.x * W * scale, top: frame.y - c.y * H * scale, frame };
}

/** 끌기: 화면에서 사진을 px만큼 옮겼을 때의 상태 (틀 크기 px로 나눠 nudge와 같은 단위로) */
export function dragBy(s: QuickState, dxPx: number, dyPx: number, frame: { w: number; h: number }, W: number, H: number): QuickState {
  return nudge(s, dxPx / frame.w, dyPx / frame.h, W, H);
}

/** 내보낼 파일의 크기 (긴 변 maxLongSide 이하) — 서버가 같은 함수로 모양을 다시 본다 */
export function outputSize(W0: number, H0: number, s: QuickState) {
  const { width: W, height: H } = turned(W0, H0, s.rotate);
  return cropOutputSize(W0, H0, cropOf(s, W, H), s.rotate);
}

/**
 * 캔버스에 그리기 (화면 미리보기와 내보내기가 같은 함수): 원본 img(W0 × H0)를 돌린 그림 좌표로 놓는다.
 * 부르는 쪽이 먼저 ctx를 "돌린 그림 1px → 캔버스"로 옮겨 둔다 (scale · translate)
 */
export function drawTurned(ctx: CanvasRenderingContext2D, img: CanvasImageSource, W0: number, H0: number, rotate: Rotation) {
  const { width: W, height: H } = turned(W0, H0, rotate);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(img, -W0 / 2, -H0 / 2, W0, H0);
  ctx.restore();
}
