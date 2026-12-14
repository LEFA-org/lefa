// Media Lab 결과 파일 머리 읽기 (MED-07): Chromium의 실제 인코더가 만든 작은 파일로 (fixtures/media — `node scripts/media-spike.mjs --fixtures`가 만든다)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readMedia, readMp4, readPng, readWebm } from '../src/lib/media-files';
import { MP4_MAX_BOXES } from '../src/lib/media-physical-config';
import { stripVideoMetadata } from '../src/lib/strip-video';

const file = (n: string) => new Uint8Array(readFileSync(new URL(`./fixtures/media/${n}`, import.meta.url)));

describe('media file headers', () => {
  it('PNG: size, alpha and a complete file', () => {
    expect(readMedia(file('still-4x5.png'))).toEqual({ format: 'png', width: 40, height: 50, alpha: true, complete: true });
    const cut = file('still-4x5.png').slice(0, 100);
    expect(readPng(cut)).toMatchObject({ width: 40, height: 50, complete: false });
  });

  it('JPG: size from the frame header', () => {
    expect(readMedia(file('still-4x5.jpg'))).toEqual({ format: 'jpg', width: 40, height: 50 });
  });

  it('MP4 from WebCodecs: H.264 track, size, frame count, length, moov first', () => {
    const m = readMedia(file('turn-9x16.mp4'));
    expect(m).toMatchObject({ format: 'mp4', fastStart: true, video: { codec: 'avc1', width: 72, height: 128, frames: 15 } });
    expect((m as { durationSec: number }).durationSec).toBeCloseTo(0.5, 2);
    expect((m as { video: { profile: number } }).video.profile).toBeGreaterThan(0);
  });

  it('WebM from WebCodecs and from MediaRecorder: VP9, size, length', () => {
    const w = readMedia(file('turn-9x16.webm'));
    expect(w).toMatchObject({ format: 'webm', docType: 'webm', codec: 'V_VP9', width: 72, height: 128 });
    expect((w as { durationSec: number }).durationSec).toBeCloseTo(0.5, 2);
    // MediaRecorder: 크기를 모르는 Segment · Cluster, 길이는 없을 수 있다
    expect(readWebm(file('recorder.webm'))).toMatchObject({ docType: 'webm', codec: 'V_VP9', width: 72, height: 128 });
  });

  it('unknown or broken bytes are null, never a throw', () => {
    expect(readMedia(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toBeNull();
    expect(readMedia(new Uint8Array(0))).toBeNull();
    const mp4 = file('turn-9x16.mp4');
    expect(readMp4(mp4.slice(0, 24))).toBeNull(); // ftyp만 있고 moov가 없다
    const junk = new Uint8Array(64); junk.set([0x1a, 0x45, 0xdf, 0xa3, 0xff, 0xff]);
    expect(() => readMedia(junk)).not.toThrow();
  });
});

describe('MP4 · MOV head: a file packed with tiny boxes (box bomb)', () => {
  // 8바이트 'free' 상자 n개 (속이 비어 있다)
  const frees = (n: number) => { const b = Buffer.alloc(8 * n); for (let i = 0; i < n; i++) { b.writeUInt32BE(8, i * 8); b.write('free', i * 8 + 4, 'latin1'); } return b; };
  const tops = (b: Buffer) => { const out: Buffer[] = []; for (let i = 0; i + 8 <= b.length; i += b.readUInt32BE(i)) out.push(b.subarray(i, i + b.readUInt32BE(i))); return out; };
  const mp4 = Buffer.from(file('turn-9x16.mp4'));
  const [ftyp, ...rest] = tops(mp4);
  const box = (type: string, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };

  it('reads moov when the boxes before it stay under the cap, and stops reading at moov', () => {
    expect(readMp4(Buffer.concat([ftyp!, frees(MP4_MAX_BOXES - 2), ...rest]))).toMatchObject({ video: { codec: 'avc1' } });
    // moov 뒤는 읽지 않는다: 뒤에 상자가 아무리 많아도 머리는 읽힌다
    expect(readMp4(Buffer.concat([mp4, frees(MP4_MAX_BOXES * 2)]))).toMatchObject({ video: { codec: 'avc1' }, fastStart: true });
  });

  it('gives up (null, no throw) past the cap at the top or inside moov', () => {
    expect(readMp4(Buffer.concat([ftyp!, frees(MP4_MAX_BOXES), ...rest]))).toBeNull();
    const moov = rest.find((x) => x.toString('latin1', 4, 8) === 'moov')!;
    const bomb = box('moov', Buffer.concat([frees(MP4_MAX_BOXES + 1), moov.subarray(8)]));
    expect(readMedia(Buffer.concat([ftyp!, bomb]))).toBeNull();
  });

  it('a large bomb is turned down quickly without walking all of it, and stripping it leaves the bytes alone', () => {
    const big = Buffer.concat([ftyp!, frees(1_000_000), ...rest]); // 8 MB, 상자 100만 개
    const t0 = performance.now();
    expect(readMedia(big)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(200);
    const copy = Buffer.from(big);
    expect(stripVideoMetadata(copy, 'mp4').equals(big)).toBe(true); // 상한에서 멈추고 (경고 로그) 고친 것이 없다
  });
});
