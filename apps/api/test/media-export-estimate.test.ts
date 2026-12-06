// Media Lab 내보내기 어림 (MLX01 "About 24 MB" · "Made on this device") — 측정이 아니라 어림
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import { ESTIMATE_HEURISTIC, EXPORT_QUALITIES, estimateExport, fillCopy, localRenderNote, timeCopy } from '../src/lib/media-export';

describe('export estimate', () => {
  it('is labelled an estimate and uses the export size', () => {
    expect(ESTIMATE_HEURISTIC.placeholder).toBe(true);
    const e = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' });
    expect(e).toMatchObject({ basis: 'estimate', size: { width: 1080, height: 1920 }, frames: 600, fps: 30, seconds: 20 });
    expect(estimateExport({ aspect: '16:9', durationFrames: 600, fps: 30, quality: '720p' }).size).toEqual({ width: 1280, height: 720 });
    expect(e.sizeMB).toBeGreaterThan(10);
    expect(e.sizeMB).toBeLessThan(100);
  });

  it('size follows the measured MP4s: 0.11 bits a pixel, so 10 s is a few MB', () => {
    expect(ESTIMATE_HEURISTIC.bitsPerPixel).toBe(0.11);
    // 600 프레임 × 1080 × 1920 × 0.11 비트 = 17.1 MB
    expect(estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' }).sizeMB).toBe(17);
    // 측정: 9:16 · 1:1 · 16:9를 720p · 1080p로 10초 = 2.0 ~ 7.6 MB. 어림은 그 언저리(조금 넉넉히)
    for (const aspect of ['9:16', '1:1', '16:9'] as const) for (const quality of EXPORT_QUALITIES) {
      const mb = estimateExport({ aspect, durationFrames: 300, fps: 30, quality }).sizeMB;
      expect(mb).toBeGreaterThanOrEqual(2); expect(mb).toBeLessThanOrEqual(9);
    }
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

  it('time copy rounds to friendly words', () => {
    expect(fillCopy(timeCopy(12).text, timeCopy(12).params)).toBe('about 15 seconds on a recent laptop');
    expect(fillCopy(timeCopy(41).text, timeCopy(41).params)).toBe('about 50 seconds on a recent laptop');
    expect(timeCopy(70).text).toBe('about a minute on a recent laptop');
    expect(timeCopy(95).text).toBe('about 1½ minutes on a recent laptop');
    expect(fillCopy(timeCopy(300).text, timeCopy(300).params)).toBe('about 5 minutes on a recent laptop');
  });

  it('local render note: keep the tab open; phones get no time promise', () => {
    const e = estimateExport({ aspect: '9:16', durationFrames: 600, fps: 30, quality: '1080p' });
    const n = localRenderNote(e, false);
    expect(n.title).toBe('Made on this device');
    expect(fillCopy(n.detail, n.params)).toMatch(/^Keep this tab open while it works\. A 20 second video takes about .+ on a recent laptop\.$/);
    expect(localRenderNote(e, true).detail).toBe('Keep this tab open while it works. It can take a few minutes on this device.');
  });
});
