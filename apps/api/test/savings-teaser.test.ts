import { describe, expect, it } from 'vitest';
import { teaserOf } from '../src/lib/parts/savings-teaser.logic';
import type { Proposal } from '../src/lib/parts/savings';

const pr = (id: string, saving: number | null, status: Proposal['status'] = 'offered'): Proposal => ({ id, status, saving, part: id, color: 0, hidden: false, instances: [{ id: 'x' }] } as unknown as Proposal);

describe('teaserOf (Parts tab "Ways to save" summary)', () => {
  it('is null when nothing is left to apply', () => {
    expect(teaserOf('L', 'KRW', [], null)).toBeNull();
    expect(teaserOf('L', 'KRW', [pr('a', 5, 'applied'), pr('b', 5, 'kept')], null)).toBeNull();
  });
  it('counts only open suggestions, lists the biggest first (at most three) and drops the 3D id lists', () => {
    const t = teaserOf('L', 'KRW', [pr('a', 10), pr('b', 40), pr('c', 20), pr('d', 30), pr('e', 1, 'applied')], { saving: 95, count: 4 })!;
    expect(t.count).toBe(4); expect(t.saving).toBe(95); expect(t.top.map((x) => x.id)).toEqual(['b', 'd', 'c']);
    expect(t.top.every((x) => x.instances.length === 0)).toBe(true);
  });
  it('a single suggestion shows its own saving; unknown amounts stay null', () => {
    expect(teaserOf('L', 'USD', [pr('a', 7)], null)!.saving).toBe(7);
    expect(teaserOf('L', 'USD', [pr('a', null)], null)!.saving).toBeNull();
    expect(teaserOf('L', 'USD', [pr('a', 7), pr('b', 3)], null)!.saving).toBeNull(); // 겹침을 한 번만 센 합계가 없으면 더해서 말하지 않는다
  });
});
