// 계획이 본 시세를 그대로 남긴다 (D38 S3 · PRD R4): 절약 제안은 "같은 시세 · 같은 환율"로 단계마다 다시 계산한 차이여야 한다.
// 시세 캐시는 다른 계획이 갱신하면 덮어써지므로, 계획을 만들 때 optimize가 실제로 읽은 칸만 계획 옆에 저장해 두고 그것으로 다시 계산한다.
// 순수 함수 (파일 · 네트워크 없음)
import type { Cond, Market, Quote } from './optimize';

/** 저장하는 모양 (JSON). quotes: "품목:색:상태" → 시세 (null = 물어봤는데 파는 곳 없음), colors: 품목 → 색 목록, at: 본 때 */
export type MarketSnap = {
  quotes: [string, Quote | null][];
  colors: [string, { color: number; qty: number }[]][];
  at: [string, string][];
};
const qk = (itemId: string, blColor: number, cond: Cond) => `${itemId}:${blColor}:${cond}`;

/** market을 감싸서 optimize가 읽은 칸을 기록한다. 모르는 칸(undefined)은 기록하지 않는다 — 다시 읽어도 모른다 */
export function recordMarket(m: Market): { market: Market; snap: () => MarketSnap } {
  const quotes = new Map<string, Quote | null>(); const colors = new Map<string, { color: number; qty: number }[]>(); const at = new Map<string, string>();
  const market: Market = {
    quote(itemId, blColor, cond) { const q = m.quote(itemId, blColor, cond); if (q !== undefined) { quotes.set(qk(itemId, blColor, cond), q); const t = m.at?.(itemId, blColor, cond); if (t) at.set(qk(itemId, blColor, cond), t); } return q; },
    colors(itemId) { const c = m.colors(itemId); if (c !== undefined) colors.set(itemId, c); return c; },
    at(itemId, blColor, cond) { const t = m.at?.(itemId, blColor, cond); if (t) at.set(qk(itemId, blColor, cond), t); return t; },
  };
  return { market, snap: () => ({ quotes: [...quotes], colors: [...colors], at: [...at] }) };
}

/** 저장한 시세로 만든 Market — 저장한 칸만 안다 */
export function replayMarket(s: MarketSnap): Market {
  const q = new Map(s.quotes); const c = new Map(s.colors); const a = new Map(s.at);
  return { quote: (i, col, cond) => q.get(qk(i, col, cond)), colors: (i) => c.get(i), at: (i, col, cond) => a.get(qk(i, col, cond)) };
}
