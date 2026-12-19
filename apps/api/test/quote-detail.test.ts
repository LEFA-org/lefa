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
  const seen = () => new Date(NOW - H).toISOString();
  it('does not ask again before the retry time, asks only that cell after it, and leaves finished cells alone (T11: only the rest is retried)', () => {
    const retry: Record<string, boolean> = { a: false, b: true };
    // laddered = "다시 물을 필요 없다": 받은 칸(b)은 true, 재시도 시각 전의 실패 칸(a)도 true
    const before = planLookups(lines, seen, NOW, { refreshAfterMs: 24 * H, max: ESTIMATE_LOOKUP.maxLinesPerLookup, laddered: () => true });
    expect(before.need).toEqual([]);
    const after = planLookups(lines, seen, NOW, { refreshAfterMs: 24 * H, max: ESTIMATE_LOOKUP.maxLinesPerLookup, laddered: (i) => !retry[i]! });
    expect(after.need.map((n) => n.itemId)).toEqual(['b']);
  });
});
