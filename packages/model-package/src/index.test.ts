import { describe, expect, it } from 'vitest';
import { PackageFileError, isSupportedVersion, jointKey, parsePackageFile } from './index';

describe('model package', () => {
  it('joint keys put the smaller id first, even past 2^53', () => {
    expect(jointKey('12', '3')).toBe('3:12');
    expect(jointKey('18446744073709551615', '9007199254740993')).toBe('9007199254740993:18446744073709551615');
  });

  it('reads a parts file that follows the schema', () => {
    const parts = parsePackageFile('parts', {
      parts: [{ designation: '3001', name: 'Brick 2 x 4' }],
      colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }],
      instances: [{ id: '7', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
    });
    expect(parts.instances[0]?.id).toBe('7');
  });

  it('rejects numeric ids — they must be strings', () => {
    expect(() => parsePackageFile('connections', { edges: [{ a: 7, b: '8', kind: 'stud' }] })).toThrow(PackageFileError);
  });

  it('rejects an unknown joint kind', () => {
    expect(() => parsePackageFile('rig', { segments: [], root: 0, joints: [{ key: '1:2', a: '1', b: '2', kind: 'spring', parent: 0, child: 1, pivot: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], limits: [[0, 1], [0, 0], [0, 0]] }] })).toThrow(/kind/);
  });

  it('accepts the same major version only', () => {
    expect(isSupportedVersion('1.3')).toBe(true);
    expect(isSupportedVersion('2.0')).toBe(false);
  });
});
