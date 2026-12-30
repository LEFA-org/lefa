// 랜딩 장면의 자리 · 수식 · 영상 프리셋 (승인 시안 그대로). DOM 크기만 읽고 three를 쓰지 않는다 — 3D가 없어도 장면이 돈다
export type Rect = { x: number; y: number; w: number; h: number };
export const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mobile = () => innerWidth < 760;

export type PresetId = 'dark' | 'paper' | 'red';
export const PRESETS: Record<PresetId, { bg: string; ink: string; dur: number; shot: (u: number) => { az: number; el: number; zoom: number } }> = {
  dark: { bg: '#151515', ink: '#ededed', dur: 7, shot: (u) => ({ az: 0.6 + u * Math.PI * 2, el: 0.36, zoom: 1.13 }) },
  paper: { bg: '#fcefd4', ink: '#171717', dur: 6, shot: (u) => ({ az: -0.5 + ease(u) * 1.7, el: 0.2, zoom: lerp(1.35, 1, ease(u * 1.15)) }) },
  red: { bg: '#bc4039', ink: '#ffffff', dur: 6, shot: (u) => ({ az: 2.6 - ease(u) * 1.9, el: lerp(1.35, 0.3, ease(u * 1.2)), zoom: lerp(1.15, 1.05, u) }) },
};

/** 3D 장면(0~2)에서 차가 놓일 칸 */
export function slot(i: number): Rect {
  const W = innerWidth, H = innerHeight;
  if (mobile()) {
    if (i === 0) return R(16, H * 0.5, W - 32, H * 0.4);
    if (i === 2) return R(20, 250, W - 40, H - 250 - 150);
    return R(16, 230, W - 32, H - 230 - 140);
  }
  const x = Math.max(W * 0.4, 500);
  if (i === 0) return R(x, H * 0.18, W - x - W * 0.05, H * 0.66);
  if (i === 2) return R(x + 20, H * 0.2, W - x - W * 0.08, H * 0.64);
  return R(x, H * 0.16, W - x - W * 0.04, H * 0.7);
}

/** 영상 장면의 화면 틀 (비율에 맞춰 칸 가운데) */
export function frameRect(ratio: number): Rect {
  const s = mobile() ? R(16, 214, innerWidth - 32, innerHeight - 214 - 148) : R(slot(3).x, 84, slot(3).w, innerHeight - 84 - 40);
  const w = Math.min(s.w, s.h * ratio), h = w / ratio;
  return R(s.x + (s.w - w) / 2, s.y + (s.h - h) / 2, w, h);
}
