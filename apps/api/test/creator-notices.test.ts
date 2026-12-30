// R13: 설계 참고용(미완성) 모델의 부품 목록은 실물 완성품의 구성처럼 읽히지 않게 안내한다.
// R12: 비공개로 되돌리는 자리에서는 이미 저장해 간 사본은 되돌릴 수 없다고 말한다. (웹에는 테스트 러너가 없어 문구와 자리를 여기서 본다 — 화면은 E2E 295)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { PARTS_REFERENCE_NOTE, partsNote } from '../../web/src/lib/parts-note';

const web = (path: string) => readFileSync(resolve(__dirname, '../../web/src', path), 'utf8');
const inBoth = (key: string) => { for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang][key], `${lang}: ${key}`).toBeTruthy(); };

describe('parts list of a design-reference model', () => {
  it('carries the note only when the creator marked it for design reference', () => {
    expect(partsNote(true)).toBe(PARTS_REFERENCE_NOTE);
    expect(partsNote(false)).toBeNull();
    expect(partsNote(undefined)).toBeNull();
    inBoth(PARTS_REFERENCE_NOTE);
  });
  it('is shown at every parts list on the work page', () => {
    expect(web('components/story/PurchaseInfo.tsx')).toContain('partsNote(d.designReference)');
    expect(web('routes/project.tsx').match(/partsNote\(/g)).toHaveLength(2); // Parts 탭 · 옆 카드
  });
});

describe('going private says what it cannot take back', () => {
  const SAYS = /Copies people already saved can’t be taken back/;
  it.each([
    ['components/studio/VisibilityChoice.tsx', /'(Only you\. This unpublishes the work\.[^']*)'/],
    ['routes/studio-project.tsx', /t\('(Visitors can no longer open it\.[^']*)'\)/],
  ])('%s', (file, pattern) => {
    const key = web(file).match(pattern)?.[1] ?? '';
    expect(key).toMatch(SAYS);
    inBoth(key);
  });
});
