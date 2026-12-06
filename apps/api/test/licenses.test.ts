// 작품 라이선스 (lib/licenses): Studio가 고르게 하는 목록과 저장할 때 받는 값
import { describe, expect, it } from 'vitest';
import { DEFAULT_LICENSE, LICENSES, licenseOf } from '../src/lib/licenses';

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
});
