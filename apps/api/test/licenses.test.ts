// 작품 라이선스 (lib/licenses): Studio가 고르게 하는 목록과 저장할 때 받는 값
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_LICENSE, LICENSES, LICENSE_INFO, creditLine, licenseInfo, licenseOf, licenseUrl } from '../src/lib/licenses';
import { CATALOGS } from '../../web/src/i18n';
import { MEDIA_CONFIG, sampleCredit } from '../src/lib/media-config';
import { STOCK_SHOWCASE } from '../src/lib/showcase-stock';


describe('work licences', () => {
  it('offers CC BY 2.0 next to the others, once', () => {
    expect(LICENSES).toContain('CC BY 2.0');
    expect(LICENSES.filter((l) => l === 'CC BY 2.0')).toHaveLength(1);
    expect(LICENSES[0]).toBe(DEFAULT_LICENSE);
  });
  it('saves a licence from the list as it is', () => {
    expect(licenseOf('CC BY 2.0', DEFAULT_LICENSE)).toBe('CC BY 2.0');
    expect(licenseOf(' CC BY 4.0 ', 'CC BY 2.0')).toBe('CC BY 4.0');
    for (const l of LICENSES) expect(licenseOf(l, null)).toBe(l);
  });
  it('keeps an older value that is not on the list when it is sent back unchanged', () => {
    expect(licenseOf('LDraw sample model', 'LDraw sample model')).toBe('LDraw sample model');
  });
  it('falls back to the default when empty, and ignores values that are not on the list', () => {
    expect(licenseOf('', 'CC BY 2.0')).toBe(DEFAULT_LICENSE);
    expect(licenseOf(null, 'CC BY 2.0')).toBe(DEFAULT_LICENSE);
    expect(licenseOf('CC BY 3.0', 'CC BY 2.0')).toBe('CC BY 2.0');
    expect(licenseOf('Public domain, trust me', null)).toBe(DEFAULT_LICENSE);
    expect(licenseOf(42, 'CC BY 4.0')).toBe(DEFAULT_LICENSE);
  });

  it('lists every licence once, and each one the creator can pick is the one the screens name', () => {
    const ids = LICENSE_INFO.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LICENSES).toEqual(LICENSE_INFO.filter((l) => l.selectable).map((l) => l.id));
  });
  it('has a Korean and a Japanese name for every licence the creator can pick', () => {
    for (const l of LICENSES) for (const lang of ['ko', 'ja'] as const) {
      expect(CATALOGS[lang][l], `${lang} has no name for “${l}”`).toBeTruthy();
    }
    // 고른 라이선스를 가리키는 말은 이 파일 하나에 있다 (같은 키를 여러 카탈로그에 흩어 두지 않는다)
    for (const lang of ['ko', 'ja']) for (const l of LICENSES) {
      const files = ['license', 'project', 'studio'].filter((f) => new RegExp(`['"]${l.replace(/[()]/g, '\\$&')}['"]\\s*:`).test(readFileSync(new URL(`../../web/src/i18n/${lang}/${f}.ts`, import.meta.url), 'utf8')));
      expect(files, `${lang}: “${l}” is defined in ${files.join(', ')}`).toEqual(['license']);
    }
    expect(CATALOGS.ko['License text']).toBeTruthy(); expect(CATALOGS.ja['License text']).toBeTruthy();
  });
  it('links every Creative Commons licence to its text, in the visitor’s language', () => {
    for (const l of LICENSE_INFO.filter((x) => x.kind === 'cc' || x.kind === 'public-domain')) {
      expect(licenseUrl(l.id), l.id).toMatch(/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\/[a-z-]+\/\d\.\d\/$/);
      expect(licenseUrl(l.id, 'ko')).toBe(`${licenseUrl(l.id)}deed.ko`);
      expect(licenseUrl(l.id, 'ja')).toBe(`${licenseUrl(l.id)}deed.ja`);
    }
    // 각 이름이 가리키는 판이 맞다 (CC BY-NC-SA 4.0 → by-nc-sa/4.0)
    for (const l of LICENSE_INFO.filter((x) => x.kind === 'cc')) {
      const m = /^CC (BY(?:-NC)?(?:-SA)?) (\d\.\d)$/.exec(l.id)!;
      expect(licenseUrl(l.id)).toBe(`https://creativecommons.org/licenses/${m[1]!.toLowerCase()}/${m[2]}/`);
    }
    expect(licenseUrl('CC0 (public domain)')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
    expect(licenseUrl('All rights reserved', 'ko')).toBeNull();
  });
  it('shows an older value that is not on the list as it is, without a link', () => {
    expect(licenseInfo('LDraw sample model')).toMatchObject({ short: 'LDraw sample model', url: null });
    expect(licenseInfo('Something old')).toMatchObject({ id: 'Something old', kind: 'other', url: null });
    expect(licenseInfo(null).id).toBe(DEFAULT_LICENSE);
  });
  it('writes credit lines from the same list: sample models and stock photos', () => {
    expect(creditLine('Model', 'Orion Pobursky', 'CC BY 2.0')).toBe('Model: Orion Pobursky · CC BY 2.0');
    expect(creditLine('Model', 'X', 'CC0 (public domain)')).toBe('Model: X · CC0');
    for (const c of Object.values(MEDIA_CONFIG.sample.credits)) {
      const name = / · (.+)$/.exec(c)![1]!;
      expect(LICENSE_INFO.some((l) => l.short === name), `the sample credit “${c}” names a licence that is not on the list`).toBe(true);
    }
    expect(sampleCredit('Voltron')).toBe('Model: Orion Pobursky · CC BY 2.0');
    for (const s of STOCK_SHOWCASE) {
      const name = /^Photo: .+ · (.+) · Wikimedia Commons$/.exec(s.credit!)![1]!;
      expect(licenseInfo(name).url, `the photo credit “${s.credit}” names a licence with no link`).toBeTruthy();
    }
  });
  it('shows the licence through the one badge on the work page, and puts it in the data download', () => {
    const page = readFileSync(new URL('../../web/src/routes/project.tsx', import.meta.url), 'utf8');
    expect(page).not.toMatch(/t\(p\.permissions\.license\)/);
    expect((page.match(/<LicenseBadge id=\{p\.permissions\.license\} \/>/g) ?? []).length).toBe(2);
    expect(readFileSync(new URL('../src/lib/data-export.ts', import.meta.url), 'utf8')).toMatch(/showcase, permissions, origin[^`]*from projects where owner_id/);
  });
});
