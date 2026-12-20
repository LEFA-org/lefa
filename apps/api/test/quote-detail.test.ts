// 싼 매물 목록(상세)의 받은 상태 (PRD 작업 04): 빈 목록만으로는 받은 것이 아니고, 실패 · 한도는 재시도 시각 전에는 다시 묻지 않는다
import { describe, expect, it } from 'vitest';
import { detailRetryable, nextUtcMidnight } from '../src/lib/parts/quote-detail';
import { planLookups } from '../src/lib/parts/estimate-lookup';
import { ESTIMATE_LOOKUP } from '../src/lib/parts/estimate-lookup-config';

const NOW = Date.parse('2026-12-20T12:00:00Z'); const H = 3600_000;
const iso = (ms: number) => new Date(NOW + ms).toISOString();

describe('detailRetryable', () => {
  it('asks when the list was never asked (an old cache) and never when a list was received', () => {
    expect(detailRetryable({}, NOW)).toBe(true);
    expect(detailRetryable({ ladder: [[1, 0.1]], detail: { status: 'ok' } }, NOW)).toBe(false);
    expect(detailRetryable(null, NOW)).toBe(false); expect(detailRetryable(undefined, NOW)).toBe(false);
  });
  it('an empty list is not a success, but it waits for the normal refresh unless the failure said it can retry', () => {
    expect(detailRetryable({ ladder: [], detail: { status: 'empty' } }, NOW)).toBe(false);
    expect(detailRetryable({ ladder: [] }, NOW)).toBe(false); // 표시 없는 빈 목록 (옛 기록)도 호출을 태우지 않는다
    expect(detailRetryable({ ladder: [], detail: { status: 'failed', retryAt: iso(10 * 60_000) } }, NOW)).toBe(false); // 아직 이르다
    expect(detailRetryable({ ladder: [], detail: { status: 'failed', retryAt: iso(-1) } }, NOW)).toBe(true);
    expect(detailRetryable({ ladder: [], detail: { status: 'limited', retryAt: iso(5 * H) } }, NOW)).toBe(false);
    expect(detailRetryable({ ladder: [], detail: { status: 'limited', retryAt: iso(-H) } }, NOW)).toBe(true);
  });
  it('the day limit comes back at the next UTC midnight', () => { expect(nextUtcMidnight(NOW)).toBe('2026-12-21T00:00:00.000Z'); });
});

describe('planLookups with a failed detail', () => {
  const lines = [{ itemId: 'a', blColor: 1, qty: 5 }, { itemId: 'b', blColor: 1, qty: 3 }];
  const old = (d: number) => () => new Date(NOW - d * 24 * H).toISOString();
  const base = { refreshAfterMs: 24 * H, max: ESTIMATE_LOOKUP.maxLinesPerLookup };
  it('asks only the cells that still need it: a cell on hold (retry time not reached) is left alone even when its price is older than a day', () => {
    const hold = (i: string) => i === 'a'; // a: 실패 뒤 재시도 시각 전. b: 받지 못한 옛 캐시
    const r = planLookups(lines, old(3), NOW, { ...base, laddered: (i) => i === 'a', hold });
    expect(r.need.map((n) => n.itemId)).toEqual(['b']);
    expect(planLookups(lines, old(3), NOW, { ...base, laddered: () => false, hold: () => true }).need).toEqual([]); // 둘 다 보류
    expect(planLookups(lines, old(3), NOW, { ...base, laddered: () => false }).need.map((n) => n.itemId).sort()).toEqual(['a', 'b']); // 보류가 없으면 둘 다 다시 묻는다
  });
  // 실제 lookupWorkPrices의 run 닫힘(retryAt → hold)은 market-detail.int.test.ts가 BrickLink 응답을 흉내 내어 확인한다
});
