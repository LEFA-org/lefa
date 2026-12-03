// 분류: 레고 창작품의 기본 분류가 작품이 없어도 모두 고를 수 있고, 분류마다 기본 태그가 있다 (lefa_test DB)
import { describe, expect, it } from 'vitest';
import { CATEGORIES, INTEREST_CATEGORIES } from '../src/lib/categories';
import { TAGS_BY_CATEGORY } from '../src/lib/default-tags';
import { groupCategoryGuess } from './helpers-categories';

describe('categories', () => {
  it('lists a broad set of LEGO creation categories, Other last, no duplicates', () => {
    expect(new Set(CATEGORIES).size).toBe(CATEGORIES.length);
    expect(CATEGORIES.at(-1)).toBe('Other');
    for (const c of ['Technic', 'Dioramas', 'Minifigures', 'Fantasy', 'Pop culture', 'Nature', 'Art', 'Historical', 'Castle', 'Space']) expect(CATEGORIES).toContain(c);
    expect(INTEREST_CATEGORIES).not.toContain('Other');
  });
  it('gives every category suggested tags (except Other)', () => {
    for (const c of INTEREST_CATEGORIES) expect(TAGS_BY_CATEGORY[c].length, `${c} has no default tags`).toBeGreaterThan(2);
  });
  it('guesses a category from an Instagram caption, with Technic only as the last resort', () => {
    expect(groupCategoryGuess('Medieval castle finished')).toBe('Castle');
    expect(groupCategoryGuess('Lego technic gundam redfame')).toBe('Mecha');
    expect(groupCategoryGuess('Star Wars X-wing build')).toBe('Pop culture');
    expect(groupCategoryGuess('Little diorama of a harbour')).toBe('Dioramas');
    expect(groupCategoryGuess('Lego technic 8x8 crane #technic')).toBe('Technic');
  });
});
