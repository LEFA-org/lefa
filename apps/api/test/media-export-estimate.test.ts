// Media Lab 내보내기 어림 (MLX01 "About 24 MB" · "Made on this device") — 측정이 아니라 어림
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import { ESTIMATE_HEURISTIC, EXPORT_QUALITIES, estimateExport, fillCopy, localRenderNote, timeCopy, timeRange } from '../src/lib/media-export';

describe('export estimate', () => {
  it('is labelled an estimate and uses the export size', () => {
    expect(ESTIMATE_HEURISTIC.placeholder).toBe(true);
    const e = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' });
    expect(e).toMatchObject({ basis: 'estimate', size: { width: 1080, height: 1920 }, frames: 600, fps: 30, seconds: 20 });
    expect(estimateExport({ aspect: '16:9', durationFrames: 600, fps: 30, quality: '720p' }).size).toEqual({ width: 1280, height: 720 });
    expect(e.sizeMB).toBeGreaterThan(10);
    expect(e.sizeMB).toBeLessThan(100);
  });

  it('size follows the measured MP4s: 0.1 bits a pixel, in the middle of the 0.035 ~ 0.125 measured', () => {
    expect(ESTIMATE_HEURISTIC.bitsPerPixel).toBe(0.1);
    // 600 프레임 × 1080 × 1920 × 0.1 비트 = 15.6 MB — 측정한 샘플 여섯: 5.5 ~ 19.4 MB (예전 어림은 17 MB, 구도를 고치기 전 셋은 13.1 · 13.1 · 5.5)
    const mb = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' }).sizeMB;
    expect(mb).toBe(16); expect(mb).toBeGreaterThan(5.5); expect(mb).toBeLessThan(19.4 * 1.2);
    // 720p 9:16 20초: 600 × 720 × 1280 × 0.1 비트 = 6.9 MB — 측정 7.5 MB
    expect(estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '720p' }).sizeMB).toBe(7);
    // 측정: 9:16 · 1:1 · 16:9를 720p · 1080p로 10초 = 2.0 ~ 7.6 MB. 어림은 그 언저리(조금 넉넉히)
    for (const aspect of ['9:16', '1:1', '16:9'] as const) for (const quality of EXPORT_QUALITIES) {
      const m = estimateExport({ aspect, durationFrames: 300, fps: 30, quality }).sizeMB;
      expect(m).toBeGreaterThanOrEqual(2); expect(m).toBeLessThanOrEqual(9);
    }
  });

  it('time is a range: the measured 4 to 6 seconds at the low end, a 3x slower device at the top', () => {
    // 측정 (Chrome · M5 Mac): 9:16 20초 1080p 4.4 ~ 6.4초 · 720p 4.3초. 예전 어림은 "약 30초"였다
    const hi = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' });
    expect(hi.typicalSeconds).toBeGreaterThan(4); expect(hi.typicalSeconds).toBeLessThan(8);
    expect(hi.renderSeconds).toBeGreaterThan(hi.typicalSeconds * 2); expect(hi.renderSeconds).toBeLessThan(hi.typicalSeconds * 3.5);
    expect(timeRange(hi.typicalSeconds, hi.renderSeconds)).toEqual({ from: 5, to: 15 });
    const lo = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '720p' });
    expect(timeRange(lo.typicalSeconds, lo.renderSeconds)).toEqual({ from: 5, to: 10 });
    // 가장 긴 영상(60초 · 1080p · 30fps)도 1분 안쪽
    expect(estimateExport({ aspect: '9:16', durationFrames: 1800, fps: 30, quality: '1080p' }).renderSeconds).toBeLessThan(60);
  });

  it('grows with duration (size and time never go down)', () => {
    for (const aspect of MEDIA_ASPECTS) for (const quality of EXPORT_QUALITIES) {
      let prev = { sizeMB: 0, renderSeconds: -1 };
      for (let f = 30; f <= 3600; f += 90) {
        const e = estimateExport({ aspect, durationFrames: f, fps: 30, quality });
        expect(e.sizeMB).toBeGreaterThanOrEqual(prev.sizeMB);
        expect(e.renderSeconds).toBeGreaterThan(prev.renderSeconds);
        prev = e;
      }
    }
  });

  it('720p is smaller and quicker than 1080p', () => {
    const hi = estimateExport({ aspect: '9:16', durationFrames: 900, fps: 30, quality: '1080p' });
    const lo = estimateExport({ aspect: '9:16', durationFrames: 900, fps: 30, quality: '720p' });
    expect(lo.sizeMB).toBeLessThan(hi.sizeMB);
    expect(lo.renderSeconds).toBeLessThan(hi.renderSeconds);
  });

  it('empty or broken input does not throw', () => {
    expect(estimateExport({ aspect: '1:1', durationFrames: 0, fps: 30, quality: '1080p' })).toMatchObject({ frames: 0, seconds: 0, renderSeconds: 0, sizeMB: 1 });
    expect(estimateExport({ aspect: '1:1', durationFrames: Number.NaN, fps: 0, quality: '1080p' }).frames).toBe(0);
  });

  it('time copy is a rounded range and says slower devices take longer', () => {
    expect(timeRange(6, 15)).toEqual({ from: 5, to: 15 });
    expect(timeRange(12, 33)).toEqual({ from: 10, to: 35 });
    expect(timeRange(2, 3)).toEqual({ from: 5, to: 10 }); // 처음은 5초 아래로 내려가지 않고, 끝은 처음보다 크다
    expect(fillCopy(timeCopy(6, 15).text, timeCopy(6, 15).params)).toBe('usually 5 to 15 seconds on a recent laptop, longer on slower devices');
  });

  it('local render note: keep the tab open; phones get no time promise', () => {
    const e = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' });
    const n = localRenderNote(e, false);
    expect(n.title).toBe('Made on this device');
    expect(fillCopy(n.detail, n.params)).toBe('Keep this tab open while it works. A 20 second video usually takes 5 to 15 seconds on a recent laptop, and longer on slower devices.');
    expect(localRenderNote(e, true).detail).toBe('Keep this tab open while it works. It can take a few minutes on this device.');
  });
});
