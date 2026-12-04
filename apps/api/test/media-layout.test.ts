// Media Lab 출력 크기 · 글자 자리 · 회전 (MO01 · MO02) — 미리보기와 파일이 같은 값을 쓴다
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS, MEDIA_CONFIG } from '../src/lib/media-config';
import { fitInside, monthStart, nextMonthStart, outputSize, textLayout, turntable, turntableAngle, viewShift } from '../src/lib/media-layout';

describe('media layout', () => {
  it('image sizes are the frame sizes; video keeps the short side and even pixels', () => {
    expect(MEDIA_ASPECTS.map((a) => outputSize('image', a))).toEqual([{ width: 1080, height: 1080 }, { width: 1080, height: 1350 }, { width: 1080, height: 1920 }, { width: 1920, height: 1080 }]);
    expect(outputSize('video', '9:16')).toEqual({ width: MEDIA_CONFIG.video.shortSide, height: 1920 });
    expect(outputSize('video', '16:9', true)).toEqual({ width: 1280, height: 720 });
    expect(outputSize('video', '4:5', true)).toEqual({ width: 720, height: 900 });
    for (const a of MEDIA_ASPECTS) for (const s of [false, true]) { const z = outputSize('video', a, s); expect(z.width % 2 + z.height % 2).toBe(0); }
  });

  it('the preview box keeps the aspect ratio inside the space it has', () => {
    expect(fitInside({ width: 1080, height: 1350 }, { width: 800, height: 640 })).toEqual({ width: 512, height: 640 });
    expect(fitInside({ width: 1920, height: 1080 }, { width: 390, height: 600 })).toEqual({ width: 390, height: 219 });
  });

  it('text sits in the 64 px safe area at 1080 and scales with the short side', () => {
    const s = { width: 1080, height: 1350 };
    const [title, by] = textLayout(s, { title: true, byline: true, position: 'bottom_left' });
    expect(title).toMatchObject({ role: 'title', x: 64, size: 72, align: 'left', maxWidth: 952, weight: 700 });
    expect(by).toMatchObject({ role: 'byline', x: 64, size: 36 });
    expect(by!.y + by!.size * 0.2).toBeCloseTo(1350 - 64); // 마지막 줄의 아래가 여백에 닿는다
    expect(title!.y).toBeLessThan(by!.y - by!.size);
    // 720 영상: 모두 2/3
    const [t720] = textLayout({ width: 720, height: 1280 }, { title: true, byline: false, position: 'bottom_left' });
    expect(t720).toMatchObject({ x: 64 * (720 / 1080), size: 48 });
    // 가운데 · 위 · 없음
    expect(textLayout(s, { title: false, byline: true, position: 'bottom_center' })).toEqual([expect.objectContaining({ role: 'byline', align: 'center', x: 540 })]);
    const top = textLayout(s, { title: true, byline: true, position: 'top_left' });
    expect(top[0]!.y - top[0]!.size * 0.8).toBeCloseTo(64);
    expect(top[1]!.y).toBeGreaterThan(top[0]!.y);
    expect(textLayout(s, { title: false, byline: false, position: 'bottom_left' })).toEqual([]);
  });

  it('the 3D view moves away from the text (up for bottom text, down for top text, none without text)', () => {
    const s = { width: 1080, height: 1920 };
    expect(viewShift(s, { title: true, byline: true, position: 'bottom_left' })).toBeGreaterThan(0.03);
    expect(viewShift(s, { title: true, byline: true, position: 'top_left' })).toBeLessThan(-0.03);
    expect(viewShift(s, { title: false, byline: false, position: 'bottom_left' })).toBe(0);
    // 미리보기(작은 크기)와 파일(큰 크기)이 같은 비율만큼 민다
    expect(viewShift({ width: 360, height: 640 }, { title: true, byline: true, position: 'bottom_left' })).toBeCloseTo(viewShift(s, { title: true, byline: true, position: 'bottom_left' }));
  });

  it('one full turn: frames from speed × fps, ending where it started, clockwise is negative', () => {
    expect(turntable('medium')).toEqual({ seconds: MEDIA_CONFIG.video.turnSeconds.medium, frames: MEDIA_CONFIG.video.turnSeconds.medium * MEDIA_CONFIG.video.fps, fps: MEDIA_CONFIG.video.fps });
    expect(turntable('slow').frames).toBeGreaterThan(turntable('fast').frames);
    const n = turntable('fast').frames;
    expect(turntableAngle(0, n, true)).toBeCloseTo(0);
    expect(turntableAngle(n, n, true)).toBeCloseTo(-2 * Math.PI); // 다음 프레임이면 첫 프레임과 같은 자리
    expect(turntableAngle(n / 4, n, false)).toBeCloseTo(Math.PI / 2);
  });

  it('monthly limits reset on the 1st (UTC)', () => {
    expect(monthStart(new Date('2026-12-04T10:00:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(nextMonthStart(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
