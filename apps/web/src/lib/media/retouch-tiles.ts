// 이미지 보정(Retouch) 패널의 타일 8개: 사용자의 지금 그림(사진 · 3D 모델의 지금 프레임)을 작게 줄여 프리셋마다 applyRetouch를 적용해 만든다.
// 바탕은 미리보기(QuickPreview.draw)가 보정을 그리기 "전"에 작게 줄여 넘겨 준다 — 사진이 바뀔 때(키가 바뀔 때)만 다시 가져오고, 만든 타일은 키로 기억한다 (숫자는 RETOUCH_CONFIG.ui, TBD)
import { applyRetouch, presetRetouch, RETOUCH_PRESET_IDS, type RetouchPresetId } from '@api/lib/media-scene';
import { RETOUCH_CONFIG } from '@api/lib/media-retouch-config';

export type RetouchBase = { key: string; source: 'photo' | 'model'; n: number; canvas: HTMLCanvasElement };
export type RetouchTiles = Record<RetouchPresetId, string>;

let base: RetouchBase | null = null;
let redraw: (() => void) | null = null;
const listeners = new Set<() => void>();
const tileCache = new Map<string, RetouchTiles>();

/** 패널이 열려 있는지 — 아니면 미리보기는 바탕을 줄여 넘기지 않는다 (슬라이더를 끄는 동안 화소를 더 읽지 않게) */
export const retouchBaseWanted = (): boolean => listeners.size > 0;

/** 미리보기가 "다시 그려 줘"를 받을 수 있게 알린다 (패널을 열면 지금 그림을 바로 받아 가려고). 돌려주는 함수가 해제 */
export function registerRetouchRedraw(f: () => void): () => void { redraw = f; return () => { if (redraw === f) redraw = null; }; }

/**
 * 미리보기가 (보정 전) 그림을 넘긴다. 사진은 키가 바뀔 때만, 3D는 모델이 올라오는 동안 처음 몇 번만 다시 받는다.
 * 그린 것이 없는 프레임(사진이 아직 안 올라옴 · 모델이 아직 없음)은 부르지 않는다
 */
export function publishRetouchBase(src: HTMLCanvasElement, key: string, source: 'photo' | 'model'): void {
  if (!listeners.size || !src.width || !src.height) return;
  const same = base && base.key === key;
  if (same && (source === 'photo' || base!.n >= RETOUCH_CONFIG.ui.modelCaptures)) return;
  const k = RETOUCH_CONFIG.ui.tileLongPx / Math.max(src.width, src.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  base = { key, source, n: same ? base!.n + 1 : 1, canvas: c };
  listeners.forEach((l) => l());
}

export function subscribeRetouchBase(l: () => void): () => void {
  listeners.add(l);
  queueMicrotask(() => redraw?.()); // 지금 그림이 어떤 키인지는 미리보기만 안다 — 한 번 더 그리게 해서 최신 그림을 받는다
  return () => { listeners.delete(l); if (!listeners.size) base = null; };
}
export const currentRetouchBase = (): RetouchBase | null => base;

/** 프리셋마다 작게 보정한 그림 (data URL). Original은 보정 없는 바탕 그대로. 같은 바탕(키 · 횟수)이면 캐시 */
export function renderRetouchTiles(b: RetouchBase): RetouchTiles {
  const ck = `${b.key}#${b.n}`;
  const hit = tileCache.get(ck); if (hit) { tileCache.delete(ck); tileCache.set(ck, hit); return hit; }
  const { width: w, height: h } = b.canvas;
  const out = {} as RetouchTiles;
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const ctx = tmp.getContext('2d', { willReadFrequently: true })!;
  for (const id of RETOUCH_PRESET_IDS) {
    ctx.clearRect(0, 0, w, h); ctx.drawImage(b.canvas, 0, 0);
    const r = presetRetouch(id);
    if (r) { const img = ctx.getImageData(0, 0, w, h); applyRetouch(img, r); ctx.putImageData(img, 0, 0); }
    out[id] = tmp.toDataURL('image/png');
  }
  tileCache.set(ck, out);
  while (tileCache.size > RETOUCH_CONFIG.ui.tileCacheMax) tileCache.delete(tileCache.keys().next().value!);
  return out;
}
