// 고른 볼륨 점 (Fine-tune 슬라이스 D): 타임라인의 점과 패널의 Volume shape 줄이 같은 점을 가리킨다. 저장하지 않는 보기 상태 — 모듈에 하나만 둔다
import { useCallback, useSyncExternalStore } from 'react';

export type GainSelection = { clipId: string; index: number } | null;
let current: GainSelection = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function setGainSelection(next: GainSelection) {
  if (current?.clipId === next?.clipId && current?.index === next?.index) return;
  current = next; subs.forEach((f) => f());
}
export function useGainSelection(): [GainSelection, (s: GainSelection) => void] {
  const sel = useSyncExternalStore(subscribe, () => current, () => null);
  return [sel, useCallback((s: GainSelection) => setGainSelection(s), [])];
}
