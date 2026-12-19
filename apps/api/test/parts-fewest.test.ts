// "판매자 적게 사기" (D34)의 순수 함수: 서랍의 두 파일 주소 · 희귀 파일 단추를 보일 조건
import { describe, expect, it } from 'vitest';
import { FEWEST, fewestFileHref, showRareFile } from '../src/lib/parts/fewest-sellers-config';

describe('fewest sellers', () => {
  it('points both files at the existing export route, whole list or hard-to-find lines only', () => {
    expect(fewestFileHref('p1', 'r1', 'all')).toBe('/api/projects/p1/missing?all=1&format=bricklink&what=all&rev=r1');
    expect(fewestFileHref('p1', 'r1', 'rare')).toBe('/api/projects/p1/missing?all=1&format=bricklink&what=rare&rev=r1');
  });
  it('leaves out the revision when there is none, and escapes ids', () => {
    expect(fewestFileHref('p1', '', 'all')).toBe('/api/projects/p1/missing?all=1&format=bricklink&what=all');
    expect(fewestFileHref('a/b', 'x&y', 'rare')).toContain('/api/projects/a%2Fb/missing');
    expect(fewestFileHref('a/b', 'x&y', 'rare')).toContain('&rev=x%26y');
  });
  it('shows the hard-to-find button only when there is at least one such line', () => {
    expect(showRareFile(0)).toBe(false); expect(showRareFile(FEWEST.minRareLines)).toBe(true); expect(showRareFile(12)).toBe(true);
  });
});
