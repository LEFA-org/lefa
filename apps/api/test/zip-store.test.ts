// 저장만 하는 zip 쓰기 (Photo carousel 내보내기): CRC-32 · 쓰고 다시 읽기 왕복 · 이름 · 한도 · 시스템 unzip이 받아들이는 모양
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, unzipStore, zipStore } from '../src/lib/zip-store';

const bytes = (s: string) => new TextEncoder().encode(s);
describe('zip-store', () => {
  it('CRC-32 known values', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926); expect(crc32(new Uint8Array())).toBe(0);
  });
  it('writes then reads back the same names, bytes and order', () => {
    const png = new Uint8Array(5000).map((_, i) => (i * 31) % 251);
    const z = zipStore([{ name: 'a-slide-01.png', data: png }, { name: '한글-slide-02.jpg', data: bytes('jpg') }, { name: 'empty.bin', data: new Uint8Array() }]);
    const r = unzipStore(z);
    expect(r.map((e) => e.name)).toEqual(['a-slide-01.png', '한글-slide-02.jpg', 'empty.bin']);
    expect(Array.from(r[0]!.data)).toEqual(Array.from(png)); expect(r[2]!.data.length).toBe(0);
  });
  it('rejects no files, empty or repeated names, and a damaged checksum', () => {
    expect(() => zipStore([])).toThrow(); expect(() => zipStore([{ name: '', data: bytes('x') }])).toThrow();
    expect(() => zipStore([{ name: 'a', data: bytes('x') }, { name: 'a', data: bytes('y') }])).toThrow();
    const z = zipStore([{ name: 'a.png', data: bytes('hello world') }]); z[30 + 5 + 2] = z[30 + 5 + 2]! ^ 0xff;
    expect(() => unzipStore(z)).toThrow(/checksum/);
  });
  it('the system unzip accepts it (when unzip exists)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    const z = zipStore([{ name: 's-01.png', data: bytes('one') }, { name: 's-02.png', data: bytes('two!') }]); writeFileSync(join(dir, 't.zip'), z);
    let out = ''; try { out = execFileSync('unzip', ['-t', join(dir, 't.zip')]).toString(); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; throw e; }
    expect(out).toMatch(/No errors detected/); expect(readFileSync(join(dir, 't.zip')).length).toBe(z.length);
  });
});
