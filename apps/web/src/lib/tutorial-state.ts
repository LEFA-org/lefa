// Studio 튜토리얼(작품 올리고 게시물 만들기)의 진행 위치. 탭 하나 동안만 남는다 (sessionStorage): 새로고침하거나 다른 화면에 다녀와도 이어서 하고, 탭을 닫으면 사라진다.
// 서버에는 "봤다"(studio_tour 힌트)만 남기고 진행 위치는 저장하지 않는다. 저장소가 막힌 브라우저에서는 이 화면 안에서만(메모리) 이어진다
const KEY = 'lefa:studio-tutorial';
let memory: string | null = null;

/** 저장한 단계 (0부터). 진행 중이 아니면 null */
export function tutorialStep(): number | null {
  if (typeof window === 'undefined') return null;
  let v = memory;
  try { v = sessionStorage.getItem(KEY) ?? memory; } catch { /* 메모리 값을 쓴다 */ }
  const n = v === null ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}
export function setTutorialStep(n: number | null): void {
  memory = n === null ? null : String(n);
  try { if (n === null) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, String(n)); } catch { /* 저장이 막힘: 메모리에만 */ }
}
export const tutorialActive = () => tutorialStep() !== null;
