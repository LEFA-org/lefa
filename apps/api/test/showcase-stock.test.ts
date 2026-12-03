import { describe, expect, it } from 'vitest';
import { padTags, suggestTags, DEFAULT_TAGS } from '../src/lib/default-tags';
import { pickShowcase, STOCK_MIN_REAL, STOCK_SHOWCASE, type Shot } from '../src/lib/showcase-stock';

const real = (n: number): Shot[] => Array.from({ length: n }, (_, i) => ({ title: `T${i}`, photo: `/files/m/${i}.jpg`, by: 'A', category: 'Castle', credit: null }));

describe('sign-up photos', () => {
  it('uses free-licence photos until enough real creations exist, then the real ones', () => {
    expect(pickShowcase(real(0), STOCK_MIN_REAL)).toBe(STOCK_SHOWCASE);
    expect(pickShowcase(real(STOCK_MIN_REAL - 1), STOCK_MIN_REAL)).toBe(STOCK_SHOWCASE);
    const enough = real(STOCK_MIN_REAL);
    expect(pickShowcase(enough, STOCK_MIN_REAL)).toBe(enough);
  });
  it('every stock photo names its author and licence and is a local file', () => {
    expect(STOCK_SHOWCASE).toHaveLength(12);
    for (const s of STOCK_SHOWCASE) { expect(s.photo).toMatch(/^\/showcase\/\d\d\.jpg$/); expect(s.credit).toMatch(/^Photo: .+ · CC BY(-SA)? \d\.\d · Wikimedia Commons$/); }
  });
});

describe('default tags', () => {
  it('are lowercase letters, digits and hyphens only, with no duplicates', () => {
    expect(DEFAULT_TAGS.every((t) => /^[a-z0-9-]+$/.test(t))).toBe(true);
    expect(new Set(DEFAULT_TAGS).size).toBe(DEFAULT_TAGS.length);
  });
  it('suggest the category’s own tags first, skip the ones chosen, and cap the list', () => {
    const s = suggestTags('Castle', ['castle']);
    expect(s[0]).toBe('medieval'); expect(s).not.toContain('castle'); expect(s.length).toBeLessThanOrEqual(10);
    expect(suggestTags(undefined)[0]).toBe('moc');
  });
  it('fill up after the tags really used, never repeating one', () => {
    const t = padTags(['Dragon', 'my-own'], 6);
    expect(t.slice(0, 2)).toEqual(['Dragon', 'my-own']); expect(t).toHaveLength(6);
    expect(t.filter((x) => x.toLowerCase() === 'dragon')).toHaveLength(1);
  });
});
