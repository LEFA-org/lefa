// Media Lab v2 프로젝트 입력 정리 (DB 없이)
import { describe, expect, it } from 'vitest';
import { TITLE_MAX, cleanCreate, cleanTitle, copyTitle, templateOf } from '../src/lib/media-project-config';

const base = { source: 'work', workId: '00000000-0000-4000-8000-000000000001', purpose: 'showcase', aspect: '9:16', duration: 20, title: 'Reel' };
describe('media project input', () => {
  it('keeps only known values and picks the template from the purpose', () => {
    expect(cleanCreate(base)).toEqual({ ok: true, input: { source: 'work', workId: base.workId, sampleId: null, template: 'cinematic_reveal', aspect: '9:16', durationS: 20, title: 'Reel' } });
    expect(cleanCreate({ ...base, purpose: 'technical', aspect: '4:5', duration: 30 })).toMatchObject({ ok: true, input: { template: 'technical_showcase_light', aspect: '4:5', durationS: 30 } });
    expect(cleanCreate({ ...base, source: 'photos', workId: base.workId })).toMatchObject({ ok: true, input: { source: 'photos', workId: null } });
  });
  it('refuses unknown or missing values instead of guessing', () => {
    for (const bad of [{ source: 'upload' }, { source: 'nope' }, { workId: 'abc' }, { purpose: 'ad' }, { aspect: '3:2' }, { duration: 15 }, { duration: '20' }, { title: ' ' }, { title: 'x'.repeat(TITLE_MAX + 1) }, { source: 'sample' }])
      expect(cleanCreate({ ...base, ...bad })).toHaveProperty('error');
    expect(cleanCreate(null)).toHaveProperty('error');
  });
  it('tidies names and makes copy names that still fit', () => {
    expect(cleanTitle('  a \n  b ')).toBe('a b'); expect(cleanTitle(3)).toBeNull();
    expect(copyTitle('Reel')).toBe('Reel (copy)');
    // 화면 언어의 꼬리 (웹이 t(' (copy)')로 넘긴다) — 비었거나 길거나 문자열이 아니면 영어
    expect(copyTitle('Reel', ' (사본)')).toBe('Reel (사본)'); expect(copyTitle('Reel', ' (コピー)')).toBe('Reel (コピー)');
    for (const bad of [undefined, '', '  ', 'x'.repeat(21), 3]) expect(copyTitle('Reel', bad)).toBe('Reel (copy)');
    expect(copyTitle('x'.repeat(TITLE_MAX), ' (사본)').endsWith('… (사본)')).toBe(true);
    const long = copyTitle('x'.repeat(TITLE_MAX)); expect(long.length).toBe(TITLE_MAX); expect(long.endsWith('… (copy)')).toBe(true);
    expect(templateOf('satisfying_build')).toMatchObject({ purpose: 'build', name: 'Satisfying Build' });
    expect(templateOf('unknown')).toMatchObject({ purpose: 'blank' });
  });
});
