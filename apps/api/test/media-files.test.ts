// Media Lab 결과 파일 머리 읽기 (MED-07): Chromium의 실제 인코더가 만든 작은 파일로 (fixtures/media — `node scripts/media-spike.mjs --fixtures`가 만든다)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readMedia, readMp4, readPng, readWebm } from '../src/lib/media-files';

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
