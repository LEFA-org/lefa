// 동영상 메타데이터 지우기 (S1 · IMP-02): 위치 · 찍은 때가 빠지고, 크기 · 구조는 그대로라 영상이 깨지지 않는다
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readMedia } from '../src/lib/media-files';
import { stripVideoMetadata } from '../src/lib/strip-video';

const file = (n: string) => readFileSync(new URL(`./fixtures/media/${n}`, import.meta.url));
const GPS = '+37.5665+126.9780/';
const box = (type: string, ...body: Buffer[]) => { const b = Buffer.concat(body); const h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
/** 버전 0 머리(만든 때 · 고친 때 = 1234567890) + 나머지 */
const timed = (type: string, rest = 12) => { const b = Buffer.alloc(4 + 8 + rest); b.writeUInt32BE(1234567890, 4); b.writeUInt32BE(1234567890, 8); return box(type, b); };
const top = (b: Buffer) => { const out: string[] = []; for (let i = 0; i + 8 <= b.length; i += b.readUInt32BE(i)) out.push(b.toString('latin1', i + 4, i + 8)); return out; };

describe('stripVideoMetadata', () => {
  it('MP4: blanks udta and meta (GPS, camera) in place and zeroes the creation times', () => {
    const gps = box('©xyz', Buffer.from(`\0\x12\x15\xc7${GPS}`, 'latin1'));
    const mp4 = Buffer.concat([
      box('ftyp', Buffer.from('isom\0\0\0\0isomavc1', 'latin1')),
      box('moov', timed('mvhd', 88), box('trak', timed('tkhd', 72), box('mdia', timed('mdhd', 12)), box('udta', gps)), box('udta', gps, box('meta', Buffer.from('Apple iPhone 15', 'latin1')))),
      box('mdat', Buffer.alloc(32, 7)),
    ]);
    const before = mp4.length;
    const out = stripVideoMetadata(Buffer.from(mp4), 'mp4');
    expect(out.length).toBe(before); // 바이트 위치(stco)가 어긋나지 않게 크기 그대로
    expect(out.includes(GPS)).toBe(false);
    expect(out.includes('iPhone')).toBe(false);
    expect(out.includes(Buffer.from([0x49, 0x96, 0x02, 0xd2]))).toBe(false); // 1234567890
    expect(top(out)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(out.subarray(out.length - 32).every((x) => x === 7)).toBe(true); // 영상 자료는 손대지 않는다
  });

  it('MP4 and WebM from the browser encoders still read the same after stripping', () => {
    for (const n of ['turn-9x16.mp4', 'turn-9x16.webm', 'recorder.webm']) {
      const src = file(n); const out = stripVideoMetadata(Buffer.from(src), n.endsWith('.mp4') ? 'mp4' : 'webm');
      expect(out.length, n).toBe(src.length);
      expect(readMedia(out), n).toEqual(readMedia(src));
    }
  });

  it('WebM: Tags become a Void element of the same size and DateUTC is zeroed', () => {
    const el = (id: number[], body: Buffer) => Buffer.concat([Buffer.from(id), Buffer.from([0x80 | body.length]), body]); // 크기 1바이트 (127 미만)
    const date = Buffer.alloc(8); date.writeBigInt64BE(700000000000000000n);
    const info = el([0x15, 0x49, 0xa9, 0x66], Buffer.concat([el([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])), el([0x44, 0x61], date)]));
    const tags = el([0x12, 0x54, 0xc3, 0x67], el([0x73, 0x73], el([0x67, 0xc8], Buffer.concat([el([0x45, 0xa3], Buffer.from('LOCATION')), el([0x44, 0x87], Buffer.from(GPS))]))));
    const cluster = el([0x1f, 0x43, 0xb6, 0x75], Buffer.alloc(20, 9));
    const seg = Buffer.concat([info, tags, cluster]);
    const head = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], Buffer.from('webm')));
    const webm = Buffer.concat([head, Buffer.from([0x18, 0x53, 0x80, 0x67, 0x01, 0, 0, 0, 0, 0, 0, seg.length]), seg]);
    const out = stripVideoMetadata(Buffer.from(webm), 'webm');
    expect(out.length).toBe(webm.length);
    expect(out.includes(GPS)).toBe(false);
    expect(out.includes(date)).toBe(false);
    const at = webm.indexOf(tags);
    expect(out[at]).toBe(0xec); // Void
    expect(out.subarray(out.length - 20).every((x) => x === 9)).toBe(true);
    expect(readMedia(out)).toMatchObject({ format: 'webm', docType: 'webm' });
  });

  it('leaves unknown or broken bytes alone', () => {
    const junk = Buffer.from('not a video at all, just text');
    expect(stripVideoMetadata(Buffer.from(junk), 'mp4')).toEqual(junk);
    expect(stripVideoMetadata(Buffer.from(junk), 'webm')).toEqual(junk);
  });
});
