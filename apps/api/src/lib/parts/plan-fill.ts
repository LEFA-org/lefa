// 구매 계획의 수량 배정 (PRD v1 R1 · R2 · R3): 같은 품목 · 색 · 상태의 매물은 한 번씩만 쓰고, 둘 다 허용하면 두 목록을 합쳐 싼 값부터 채운다.
// 순수 함수 — 밖에 묻지 않는다. 금액은 정수 마이크로(1e-6) 단위로 더해서 평균 단가에 수량을 다시 곱하지 않는다.
// 같은 일을 하는 Studio 쪽 함수가 생기면 (lib/parts/fill-price) 이 파일의 lotsOf만 그쪽으로 바꾼다 — 구매 계획이 배정을 따로 만들지 않게.
import type { Quote } from './optimize';

export type Basis = 'average' | 'lowest';
/** 팔고 있는 한 묶음: 수량 · 단가 */
export type Lot = { qty: number; unit: number };
/**
 * 한 목록(품목 · 색 · 상태)의 남은 매물. lots: 단가를 아는 묶음 (남은 수량), blind: 팔고 있는 줄은 알지만 단가를 모르는 수량 —
 * 평균을 대신 넣어 확정된 매물처럼 보이지 않게 따로 센다 ("상세 미확인")
 */
export type Pool = { lots: Lot[]; blind: number };

export const MICRO = 1e6;
export const micros = (v: number) => Math.round(v * MICRO);
export const fromMicros = (m: number) => Math.round(m) / MICRO;

/**
 * 시세 한 칸을 매물 묶음으로.
 *  - 평균 기준: 전체 수량을 평균 단가의 한 묶음으로 (수량 가중 평균 × 수요)
 *  - 수량 기준 부품가(lowest): lot 목록의 묶음. 목록에 없는 나머지 수량(q.qty − 본 수량)은 blind. 목록이 없으면(옛 캐시 · 못 받음) 전부 blind — 최저 단가만으로 소계를 만들지 않는다
 */
export function lotsOf(q: Pick<Quote, 'unit' | 'qty' | 'ladder'>, basis: Basis): Pool {
  if (basis === 'average') return { lots: q.qty > 0 ? [{ qty: q.qty, unit: q.unit }] : [], blind: 0 };
  const lots = (q.ladder ?? []).filter(([n, u]) => n > 0 && u > 0).map(([n, u]) => ({ qty: Math.floor(n), unit: u })).sort((a, b) => a.unit - b.unit);
  const seen = lots.reduce((s, l) => s + l.qty, 0);
  return { lots, blind: Math.max(0, Math.floor(q.qty) - seen) };
}

export type Take = { pool: number; qty: number; micros: number };
export type Filled = {
  takes: Take[];
  /** 단가를 모르는(상세 미확인) 수량 · 시장에 없는 수량 */
  blind: number; short: number;
};

/**
 * need개를 pools(허용한 상태들, 같은 값이면 앞의 것 먼저)에서 싼 값부터 채운다. pools의 남은 수량을 줄인다 (같은 매물을 다른 줄이 다시 쓰지 못하게).
 * 단가를 아는 묶음을 먼저 쓰고, 그래도 모자라면 단가 미확인 수량, 그래도 모자라면 부족
 */
export function fillFrom(pools: Pool[], need: number): Filled {
  const order = pools.flatMap((p, i) => p.lots.map((lot) => ({ lot, i }))).sort((a, b) => a.lot.unit - b.lot.unit || a.i - b.i);
  const byPool = pools.map((): { qty: number; micros: number } => ({ qty: 0, micros: 0 }));
  let left = Math.max(0, Math.floor(need));
  for (const { lot, i } of order) {
    if (left <= 0) break;
    const n = Math.min(lot.qty, left); if (n <= 0) continue;
    lot.qty -= n; left -= n; byPool[i]!.qty += n; byPool[i]!.micros += n * micros(lot.unit);
  }
  let blind = 0;
  for (const p of pools) { if (left <= 0) break; const n = Math.min(p.blind, left); p.blind -= n; left -= n; blind += n; }
  return { takes: byPool.map((b, pool) => ({ pool, ...b })).filter((t) => t.qty > 0), blind, short: left };
}

/** 같은 일을 하되 매물을 쓰지 않는다 (제안 비교 · "얼마일까"만 볼 때): 복사본에서 채운다 */
export function peekFill(pools: Pool[], need: number): Filled {
  return fillFrom(pools.map((p) => ({ lots: p.lots.map((l) => ({ ...l })), blind: p.blind })), need);
}

/** 채운 수량 · 금액으로 본 평균 단가 (표시용 — 합계는 이것에 수량을 다시 곱하지 않고 micros를 더한다) */
export const unitOfTakes = (qty: number, m: number): number => (qty > 0 ? Math.round(m / qty) / MICRO : 0);
