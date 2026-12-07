// 결과를 계정에 보관하는 한도 · 기한 계산 (순수 — lib/media-outputs-config): 파일 하나 · 전체 크기 · 개수의 거절 순서, 기한 · 남은 날수, 크기 글자, 파일 이름
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MB, OUTPUTS_CONFIG, daysLeft, expiresAtFrom, mediaFileName, outputRefusal, remainingBytes, sizeLabel, type OutputSpace } from '../src/lib/media-outputs-config';
import { outputLimits } from '../src/lib/media-outputs';

const space = (o: Partial<OutputSpace> = {}): OutputSpace => ({ usedBytes: 0, count: 0, maxTotalBytes: 1024 * MB, maxFileBytes: 200 * MB, maxCount: 100, keepDays: 30, ...o });

describe('media outputs limits', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('recommended defaults: 200 MB a file, 1 GB a person, 30 days', () => {
    expect(OUTPUTS_CONFIG.maxFileBytes).toBe(200 * MB);
    expect(OUTPUTS_CONFIG.maxTotalBytes).toBe(1024 * MB);
    expect(OUTPUTS_CONFIG.keepDays).toBe(30);
  });

  it('a file that fits is accepted, at exactly the limits too', () => {
    expect(outputRefusal(10 * MB, space())).toBeNull();
    expect(outputRefusal(200 * MB, space())).toBeNull();
    expect(outputRefusal(24 * MB, space({ usedBytes: 1000 * MB }))).toBeNull(); // 1000 + 24 = 1024
    expect(outputRefusal(1, space({ count: 99 }))).toBeNull();
  });

  it('refuses one byte over: per-file first, then the count, then the total', () => {
    expect(outputRefusal(200 * MB + 1, space())?.code).toBe('too_large');
    expect(outputRefusal(1, space({ count: 100 }))?.code).toBe('count');
    expect(outputRefusal(24 * MB + 1, space({ usedBytes: 1000 * MB }))?.code).toBe('quota');
    // 셋 다 넘으면 파일 크기를 먼저 말한다 (지워도 소용없으니)
    expect(outputRefusal(300 * MB, space({ count: 100, usedBytes: 1024 * MB }))?.code).toBe('too_large');
  });

  it('remaining space never goes below zero', () => {
    expect(remainingBytes(space({ usedBytes: 100 * MB }))).toBe(924 * MB);
    expect(remainingBytes(space({ usedBytes: 2048 * MB }))).toBe(0);
  });

  it('expiry: created + keepDays, days left rounds up and stops at zero', () => {
    const at = new Date('2026-12-07T10:00:00Z');
    expect(expiresAtFrom(at, 30).toISOString()).toBe('2027-01-06T10:00:00.000Z');
    const exp = expiresAtFrom(at, 30);
    expect(daysLeft(exp, at.getTime())).toBe(30);
    expect(daysLeft(exp, exp.getTime() - 3600_000)).toBe(1); // 마지막 날 (한 시간 남음)
    expect(daysLeft(exp, exp.getTime())).toBe(0);
    expect(daysLeft(exp.toISOString(), exp.getTime() + 86_400_000)).toBe(0);
  });

  it('size labels: KB, MB with one decimal, GB', () => {
    expect(sizeLabel(500)).toBe('1 KB');
    expect(sizeLabel(300 * 1024)).toBe('300 KB');
    expect(sizeLabel(1.44 * MB)).toBe('1.4 MB');
    expect(sizeLabel(200 * MB)).toBe('200 MB');
    expect(sizeLabel(1024 * MB)).toBe('1 GB');
  });

  it('file names come from the title, ASCII only, with the aspect and format', () => {
    expect(mediaFileName('Steampunk Elephant · Reel', '9:16', 'mp4')).toBe('steampunk-elephant-reel-9x16.mp4');
    expect(mediaFileName('코끼리', '1:1', 'png')).toBe('lefa-media-1x1.png');
    expect(mediaFileName('a"b\\c', '4:5', 'jpg')).toBe('a-b-c-4x5.jpg');
  });

  it('every limit can be changed with env; bad values fall back to the config', () => {
    expect(outputLimits()).toMatchObject({ maxFileBytes: OUTPUTS_CONFIG.maxFileBytes, maxTotalBytes: OUTPUTS_CONFIG.maxTotalBytes, maxCount: OUTPUTS_CONFIG.maxCount, keepDays: 30 });
    vi.stubEnv('MEDIA_OUTPUTS_MAX_TOTAL_BYTES', '5000'); vi.stubEnv('MEDIA_OUTPUTS_MAX_FILE_BYTES', '100'); vi.stubEnv('MEDIA_OUTPUTS_MAX_COUNT', '2');
    vi.stubEnv('MEDIA_OUTPUTS_KEEP_DAYS', '7'); vi.stubEnv('MEDIA_OUTPUTS_UPLOADS_PER_HOUR', '3');
    expect(outputLimits()).toMatchObject({ maxTotalBytes: 5000, maxFileBytes: 100, maxCount: 2, keepDays: 7, uploadsPerWindow: 3 });
    vi.stubEnv('MEDIA_OUTPUTS_MAX_TOTAL_BYTES', 'lots'); vi.stubEnv('MEDIA_OUTPUTS_MAX_COUNT', '-1');
    expect(outputLimits()).toMatchObject({ maxTotalBytes: OUTPUTS_CONFIG.maxTotalBytes, maxCount: OUTPUTS_CONFIG.maxCount });
  });
});
