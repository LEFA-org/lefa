// 빠른 편집(Studio 사진·3D 탭 Touch up)의 순수 계산 (apps/web/src/lib/quick-edit): 모양 · 확대 · 옮기기 · 돌리기 → crop, 다시 열기, 화면 배치, 내보낼 크기
import { describe, expect, it } from 'vitest';
import { QUICK_EDIT_CONFIG, cleanDerivation, validCrop } from '../src/lib/media-derive-config';
import { START, cropOf, fromCrop, nudge, outputSize, placement, sameCrop, settle, turn, untouched, withAspect, zoomTo, type QuickState } from '../../web/src/lib/quick-edit';

const close = (a: Record<string, number>, b: Record<string, number>, e = 1e-6) => Object.keys(b).every((k) => Math.abs(a[k]! - b[k]!) < e);

describe('crop from the quick-edit state', () => {
  it('a 4:3 frame on a 3:2 photo fills the height and sits in the middle; Original keeps the whole photo', () => {
    const c = cropOf(START, 3000, 2000);
    expect(QUICK_EDIT_CONFIG.defaultAspect).toBe('4:3');
    expect(close(c, { x: (1 - 2 / 3 * 4 / 3) / 2, y: 0, w: (2000 * 4 / 3) / 3000, h: 1 })).toBe(true);
    expect(cropOf({ ...START, aspect: 'original' }, 3000, 2000)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(untouched({ ...START, aspect: 'original' }, 3000, 2000)).toBe(true);
    expect(untouched(START, 3000, 2000)).toBe(false); // 4:3로 잘린다
    // 세로 사진에 1:1 → 가로가 꽉 찬다
    expect(close(cropOf({ ...START, aspect: '1:1' }, 2000, 3000), { x: 0, y: 1 / 6, w: 1, h: 2 / 3 })).toBe(true);
  });

  it('zoom shrinks the frame around the same centre and stays between 100% and the maximum', () => {
    const s = zoomTo({ ...START, aspect: 'original' }, 2, 4000, 3000);
    expect(close(cropOf(s, 4000, 3000), { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })).toBe(true);
    expect(zoomTo(s, 99, 4000, 3000).zoom).toBe(QUICK_EDIT_CONFIG.zoomMax);
    expect(zoomTo(s, 0.2, 4000, 3000).zoom).toBe(1);
  });

  it('moving the photo right shows more of its left side, and the frame never leaves the picture', () => {
    const s = zoomTo({ ...START, aspect: 'original' }, 2, 4000, 3000);
    const right = nudge(s, QUICK_EDIT_CONFIG.nudge, 0, 4000, 3000);
    expect(cropOf(right, 4000, 3000).x).toBeCloseTo(0.25 - QUICK_EDIT_CONFIG.nudge * 0.5, 6);
    let far = s; for (let i = 0; i < 100; i++) far = nudge(far, 1, 1, 4000, 3000);
    expect(cropOf(far, 4000, 3000)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    for (let i = 0; i < 100; i++) far = nudge(far, -1, -1, 4000, 3000);
    expect(cropOf(far, 4000, 3000)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    expect(validCrop(cropOf(far, 4000, 3000))).toBe(true);
  });

  it('changing the shape after moving keeps the frame inside the photo', () => {
    const s = nudge(zoomTo({ ...START, aspect: 'original' }, 1.5, 4000, 3000), -1, 0, 4000, 3000);
    const wide = withAspect(s, '16:9', 4000, 3000);
    const c = cropOf(wide, 4000, 3000);
    expect(validCrop(c)).toBe(true);
    expect((c.w * 4000) / (c.h * 3000)).toBeCloseTo(16 / 9, 4);
  });
});

describe('turning by 90°', () => {
  it('swaps the sides, keeps looking at the same spot, and four turns come back', () => {
    const s: QuickState = settle({ ...START, aspect: 'original', zoom: 2, cx: 0.3, cy: 0.4 }, 4000, 3000);
    const t1 = turn(s, 4000, 3000);
    expect(t1.rotate).toBe(90);
    expect(t1.cx).toBeCloseTo(0.6, 6); expect(t1.cy).toBeCloseTo(0.3, 6);
    // 돌린 그림은 3000 × 4000 — original 모양도 그 비율로
    const c = cropOf(t1, 3000, 4000);
    expect((c.w * 3000) / (c.h * 4000)).toBeCloseTo(3 / 4, 4);
    const back = turn(turn(turn(t1, 3000, 4000), 4000, 3000), 3000, 4000);
    expect(back.rotate).toBe(0);
    expect(back.cx).toBeCloseTo(s.cx, 6); expect(back.cy).toBeCloseTo(s.cy, 6);
    expect(untouched({ ...START, aspect: 'original', rotate: 90 }, 3000, 4000)).toBe(false); // 돌리기만 해도 바뀐 것
  });

  it('what is sent passes the server’s derivation check', () => {
    const t = turn(zoomTo(START, 1.7, 4032, 3024), 4032, 3024);
    expect(cleanDerivation({ kind: 'crop', crop: cropOf(t, 3024, 4032), rotate: t.rotate })).toMatchObject({ kind: 'crop', rotate: 90 });
  });
});

describe('reopening a touched-up photo', () => {
  it('rebuilds the shape, zoom and position from the saved crop', () => {
    const was = nudge(zoomTo({ ...START, aspect: '1:1' }, 1.6, 4000, 3000), 0.2, -0.1, 4000, 3000);
    const saved = { crop: cropOf(was, 4000, 3000), rotate: 0 as const };
    const again = fromCrop(saved, 4000, 3000);
    expect(again.aspect).toBe('1:1');
    expect(again.zoom).toBeCloseTo(1.6, 4);
    expect(sameCrop({ crop: cropOf(again, 4000, 3000), rotate: again.rotate }, saved)).toBe(true);
    // 돌린 것도
    const r = turn(was, 4000, 3000); const savedR = { crop: cropOf(r, 3000, 4000), rotate: r.rotate };
    const againR = fromCrop(savedR, 4000, 3000);
    expect(againR.rotate).toBe(90);
    expect(sameCrop({ crop: cropOf(againR, 3000, 4000), rotate: 90 }, savedR)).toBe(true);
  });
});

describe('drawing and output', () => {
  it('places the frame in the middle of the box with the crop filling it', () => {
    const s = zoomTo({ ...START, aspect: 'original' }, 2, 4000, 3000);
    const p = placement(s, 4000, 3000, 800, 600, 0.1);
    expect(close(p.frame, { w: 640, h: 480, x: 80, y: 60 })).toBe(true);
    expect(p.scale).toBeCloseTo(640 / 2000, 6);
    // 돌린 그림의 crop 왼쪽 위(1000, 750)가 틀의 왼쪽 위에 온다
    expect(p.left + 1000 * p.scale).toBeCloseTo(80, 6); expect(p.top + 750 * p.scale).toBeCloseTo(60, 6);
  });

  it('keeps the long side under the limit (48 MP photo) and matches the crop shape', () => {
    const big = outputSize(8064, 6048, { ...START, aspect: 'original' });
    expect(big).toEqual({ width: 4096, height: 3072 });
    const sq = outputSize(4000, 3000, { ...START, aspect: '1:1', rotate: 90 });
    expect(sq.width).toBe(sq.height);
    expect(Math.max(...Object.values(outputSize(8064, 6048, START)))).toBeLessThanOrEqual(4096);
  });
});
