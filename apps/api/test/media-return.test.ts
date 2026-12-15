// Studio IA v2 S7 · Media Lab 왕복의 순수 규칙 (lib/media-entry-config): 진입 주소 만들기(parseEntry로 다시 읽힌다) · 돌아갈 주소 · 돌아올 자리(sessionStorage, 15분 TBD) ·
// 적용하면 갤러리가 어떻게 되는지(표지로 사용 = 맨 앞 + 표지, 갤러리에 추가 = 맨 뒤) · 견주는 그림 줄
import { describe, expect, it } from 'vitest';
import { RETURN_CONFIG, afterApply, compareStrip, entryHref, parseEntry, readReturn, returnKey, workReturnHref } from '../src/lib/media-entry-config';

const W = '3f2b8a6e-1c4d-4e5f-9a0b-1c2d3e4f5a6b';
const M = '00000000-0000-4000-8000-000000000001';
const MP = '00000000-0000-4000-8000-0000000000aa';
const sp = (href: string) => Object.fromEntries(new URL(href, 'http://x').searchParams);

describe('entryHref', () => {
  it('builds the address parseEntry reads back (with and without picked photos)', () => {
    expect(parseEntry(sp(entryHref({ workId: W, intent: 'cover', origin: 'showcase', mediaIds: [M] })))).toEqual({ workId: W, intent: 'cover', origin: 'showcase', mediaIds: [M] });
    const promo = entryHref({ workId: W, intent: 'promo', origin: 'publish', mediaIds: [] });
    expect(promo.startsWith('/studio/media/new?')).toBe(true);
    expect(promo).not.toContain('media=');
    expect(parseEntry(sp(promo))).toEqual({ workId: W, intent: 'promo', origin: 'publish', mediaIds: [] });
  });
});

describe('workReturnHref', () => {
  it('goes back to the tab the job came from, says which job, and can pick the applied item', () => {
    expect(workReturnHref(W, 'showcase', MP)).toBe(`/studio/projects/${W}?tab=showcase&from=media&mp=${MP}`);
    expect(workReturnHref(W, 'publish', MP)).toBe(`/studio/projects/${W}?tab=publish&from=media&mp=${MP}`);
    expect(workReturnHref(W, 'media', MP, M)).toBe(`/studio/projects/${W}?tab=showcase&from=media&mp=${MP}&item=${M}`);
  });
});

describe('readReturn', () => {
  const now = 1_800_000_000_000;
  const raw = (v: unknown) => JSON.stringify(v);
  it('keeps tab, selection and scroll within the window', () => {
    expect(returnKey(W)).toBe(`lefa:work-return:${W}`);
    expect(readReturn(raw({ tab: 'showcase', sel: M, y: 412.6, at: now - 60_000 }), now)).toEqual({ tab: 'showcase', sel: M, y: 413, at: now - 60_000 });
    expect(readReturn(raw({ tab: 'publish', sel: null, y: 0, at: now }), now)).toEqual({ tab: 'publish', sel: null, y: 0, at: now });
  });
  it('drops it after restoreMinutes, from the future, or when it isn’t the right shape', () => {
    const late = now - RETURN_CONFIG.restoreMinutes * 60_000 - 1;
    expect(readReturn(raw({ tab: 'showcase', sel: M, y: 10, at: late }), now)).toBeNull();
    expect(readReturn(raw({ tab: 'showcase', sel: M, y: 10, at: now + 1 }), now)).toBeNull();
    for (const bad of [null, '', 'not json', raw(null), raw([]), raw({ tab: 'x y', at: now }), raw({ tab: 'showcase' }), raw({ tab: 'showcase', at: 'soon' })]) expect(readReturn(bad, now)).toBeNull();
    // 이상한 sel · y는 버리고 나머지는 쓴다
    expect(readReturn(raw({ tab: 'showcase', sel: 'x'.repeat(41), y: -5, at: now }), now)).toEqual({ tab: 'showcase', sel: null, y: 0, at: now });
  });
});

describe('afterApply', () => {
  it('Use as cover puts the result first and makes it the cover; the old cover stays as photo 2', () => {
    expect(afterApply(['a', 'b', 'c'], 'a', 'r', 'cover')).toEqual({ ids: ['r', 'a', 'b', 'c'], coverId: 'r' });
    expect(afterApply(['a', 'r', 'c'], 'a', 'r', 'cover')).toEqual({ ids: ['r', 'a', 'c'], coverId: 'r' }); // 이미 든 결과는 맨 앞으로 옮긴다
  });
  it('Add to gallery puts it at the end once; it becomes the cover only when there was none', () => {
    expect(afterApply(['a', 'b'], 'a', 'r', 'gallery')).toEqual({ ids: ['a', 'b', 'r'], coverId: 'a' });
    expect(afterApply(['a', 'r'], 'a', 'r', 'gallery')).toEqual({ ids: ['a', 'r'], coverId: 'a' });
    expect(afterApply([], null, 'r', 'gallery')).toEqual({ ids: ['r'], coverId: 'r' });
  });
});

describe('compareStrip', () => {
  it('shows the first n, and swaps the last slot for the result when it would be hidden', () => {
    expect(compareStrip(['a', 'b'], 5)).toEqual({ ids: ['a', 'b'], gap: false });
    expect(compareStrip(['a', 'b', 'c', 'd', 'e', 'f', 'r'], 5, 'r')).toEqual({ ids: ['a', 'b', 'c', 'd', 'r'], gap: true });
    expect(compareStrip(['r', 'a', 'b', 'c', 'd', 'e'], 5, 'r')).toEqual({ ids: ['r', 'a', 'b', 'c', 'd'], gap: false });
    expect(compareStrip(['a', 'b', 'c', 'd', 'e', 'f'], 5)).toEqual({ ids: ['a', 'b', 'c', 'd', 'e'], gap: false });
  });
});
