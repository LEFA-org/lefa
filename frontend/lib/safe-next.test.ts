import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('keeps same-origin relative paths', () => {
    expect(safeNext('/studio')).toBe('/studio');
    expect(safeNext('/creations/a-b?tab=parts#x')).toBe('/creations/a-b?tab=parts#x');
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    '/\t/evil.example',
    '/\n/evil.example',
    'studio',
    '',
    undefined,
    null,
    ['/studio'],
  ])('rejects %j', (v) => {
    expect(safeNext(v)).toBe('/');
  });

  it('uses the given fallback', () => {
    expect(safeNext('//x', '/login')).toBe('/login');
  });
});
