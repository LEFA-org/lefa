// 서버가 영어로 저장한 글(구매 목록 자동 이름 · 내 부품의 확인 까닭)을 화면이 옮긴다
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { checkNote } from '../../web/src/lib/parts-check-note';
import { wantedName } from '../../web/src/lib/wanted-name';
import { ANY_CONDITION_CHECK } from '@api/lib/parts/import-rows';

const tr = (lang: 'ko' | 'ja') => (s: string, vars?: Record<string, string>) => (CATALOGS[lang][s] ?? s).replace(/\{(\w+)\}/g, (m, k: string) => vars?.[k] ?? m);

describe('saved English text shown in the viewer’s language', () => {
  const notes = [
    'BrickLink 3794 matches more than one LDraw part (3794a, 3794b)', 'BrickLink 3023 matches more than one part', 'BrickLink 9999 isn’t in the LDraw library',
    'BrickLink colour 999 has no LDraw match', 'Rebrickable colour 9999 has no LDraw match', 'colour “abc” isn’t a colour number', 'part 12345 isn’t in the LDraw library', 'no colour given', ANY_CONDITION_CHECK,
  ];
  it.each(['ko', 'ja'] as const)('translates every check note (%s)', (lang) => {
    for (const note of notes) expect(checkNote(tr(lang), note), note).not.toMatch(/matches|isn’t|has no|given|confirm it/);
  });
  it('keeps the values and joins several reasons', () => {
    expect(checkNote(tr('ko'), 'BrickLink 3794 matches more than one LDraw part (3794a, 3794b); no colour given')).toBe('BrickLink 3794에 맞는 LDraw 부품이 여러 개예요 (3794a, 3794b) · 색이 적혀 있지 않아요');
    expect(checkNote(tr('ko'), 'something new from the server')).toBe('something new from the server');
  });
  it('translates automatic list names and leaves typed names', () => {
    expect(wantedName(tr('ko'), 'Sample Car — missing parts (v2)')).toBe('Sample Car — 부족한 부품 (v2)');
    expect(wantedName(tr('ko'), 'My wanted parts')).toBe('내가 구할 부품');
    expect(wantedName(tr('ko'), 'Castle parts')).toBe('Castle parts');
  });
});
