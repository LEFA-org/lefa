// 짧은 주소 slug (ML-106): 글자 · 길이 · 예약어 · 겹칠 때 다시 뽑기 (DB 없이)
import { describe, expect, it } from 'vitest';
import { SHORT_LINKS } from '../src/lib/short-link-config';
import { SLUG_PATTERN, isReservedSlug, newSlug, withFreshSlug } from '../src/lib/short-links';
import { shortAddress } from '../src/lib/site-host';

/** 정해 둔 순서대로 글자 번호를 내는 rand */
const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]!; };
const indexOf = (s: string) => [...s].map((c) => SHORT_LINKS.alphabet.indexOf(c));

describe('short link slugs', () => {
  it('uses 32 lowercase letters and digits without the look-alikes 0, o, 1 and l', () => {
    expect(SHORT_LINKS.alphabet).toHaveLength(32);
    expect(new Set(SHORT_LINKS.alphabet).size).toBe(32);
    expect(SHORT_LINKS.alphabet).toMatch(/^[a-z2-9]+$/);
    for (const c of ['0', 'o', '1', 'l']) expect(SHORT_LINKS.alphabet).not.toContain(c);
  });

  it('draws 6 characters by default and 7 when asked, only from the alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const s = newSlug();
      expect(s).toHaveLength(6);
      expect([...s].every((c) => SHORT_LINKS.alphabet.includes(c))).toBe(true);
      expect(SLUG_PATTERN.test(s)).toBe(true);
    }
    expect(newSlug(7)).toHaveLength(7);
    expect(SLUG_PATTERN.test(newSlug(7))).toBe(true);
  });

  it('accepts only 6 or 7 alphabet characters as a slug', () => {
    for (const bad of ['ab3xk', 'ab3xk9zz', 'ab0xk9', 'abox k9', 'AB3XK9', 'ab3xl9', '../etc', '']) expect(SLUG_PATTERN.test(bad), bad).toBe(false);
    for (const ok of ['ab3xk9', 'ab3xk9z']) expect(SLUG_PATTERN.test(ok), ok).toBe(true);
  });

  it('never hands out a reserved word or a slug containing a blocked word', () => {
    expect(isReservedSlug('admin')).toBe(true);
    expect(isReservedSlug('search')).toBe(true);
    expect(isReservedSlug('xfuckx')).toBe(true);
    expect(isReservedSlug('ab3xk9')).toBe(false);
    // 처음 뽑은 것이 예약어(search)면 다시 뽑는다
    const rand = seq(...indexOf('search'), ...indexOf('ab3xk9'));
    expect(newSlug(6, rand)).toBe('ab3xk9');
    const blocked = seq(...indexOf('2shit2'), ...indexOf('ab3xk9'));
    expect(newSlug(6, blocked)).toBe('ab3xk9');
  });

  it('retries on a collision: first at 6 characters, then at 7, and gives up after the last try', async () => {
    const lengths: number[] = [];
    const gen = (n: number) => { lengths.push(n); return 'x'.repeat(n); };
    // 세 번 겹치고 네 번째에 들어간다
    let tries = 0;
    expect(await withFreshSlug(async (s) => (++tries < 4 ? null : s), gen)).toBe('xxxxxx');
    expect(lengths).toEqual([6, 6, 6, 6]);
    // 처음 길이로 계속 겹치면 한 글자 늘린다
    lengths.length = 0; tries = 0;
    expect(await withFreshSlug(async (s) => (++tries <= SHORT_LINKS.shortTries ? null : s), gen)).toBe('xxxxxxx');
    expect(lengths).toEqual([...Array(SHORT_LINKS.shortTries).fill(6), 7]);
    // 다 겹치면 null
    lengths.length = 0;
    expect(await withFreshSlug(async () => null, gen)).toBeNull();
    expect(lengths).toHaveLength(SHORT_LINKS.maxTries);
  });

  it('writes the address without https://', () => {
    expect(shortAddress('lefa.pics', 'ab3xk9')).toBe('lefa.pics/r/ab3xk9');
  });
});
