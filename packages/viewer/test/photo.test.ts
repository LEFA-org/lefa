import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PhotoCamera } from '../src/photo-camera';
import { PHOTO_CONFIG } from '../src/photo-config';
import {
  ShotError, ViewStack, classifyCaptureError, clampFov, containRegion, focusDistance, frameScale, lensDistance, orthoHalfHeight, paintPhotoBackground, photoBackgroundCss, planCapture, shotFov, viewFov,
  type CaptureLimits,
} from '../src/photo';

const near = (a: number, b: number, d = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(d);

describe('PhotoCamera', () => {
  it('is a plain PerspectiveCamera until ortho is turned on (same projection, also with a view offset)', () => {
    const a = new PhotoCamera(40, 1.7, 1.2, 9000); const b = new PerspectiveCamera(40, 1.7, 1.2, 9000);
    expect(a.projectionMatrix.elements).toEqual(b.projectionMatrix.elements);
    a.setViewOffset(1000, 600, 100, 50, 300, 200); b.setViewOffset(1000, 600, 100, 50, 300, 200);
    expect(a.projectionMatrix.elements).toEqual(b.projectionMatrix.elements);
    expect(a.projectionMatrixInverse.elements).toEqual(b.projectionMatrixInverse.elements);
    expect(a.isOrthographicCamera).toBe(false);
  });
  it('draws the same extents as three’s OrthographicCamera, with and without a view offset', () => {
    const p = new PhotoCamera(40, 2, 1, 1000); p.orthoHalfHeight = 50; p.updateProjectionMatrix();
    const o = new OrthographicCamera(-100, 100, 50, -50, -p.far * 0.5, 1000);
    for (let i = 0; i < 16; i++) near(p.projectionMatrix.elements[i]!, o.projectionMatrix.elements[i]!);
    p.setViewOffset(2000, 1000, 500, 250, 800, 400); o.setViewOffset(2000, 1000, 500, 250, 800, 400);
    for (let i = 0; i < 16; i++) near(p.projectionMatrix.elements[i]!, o.projectionMatrix.elements[i]!);
    // 돌아오면 원근
    p.clearViewOffset(); p.orthoHalfHeight = null; p.updateProjectionMatrix();
    expect(p.projectionMatrix.elements).toEqual(new PerspectiveCamera(40, 2, 1, 1000).projectionMatrix.elements);
  });
  it('projects parallel in ortho: a point’s screen x does not change with its depth', () => {
    const p = new PhotoCamera(40, 1, 1, 1000); p.position.set(0, 0, 200); p.orthoHalfHeight = 30; p.updateProjectionMatrix(); p.updateMatrixWorld(true);
    const a = new Vector3(15, 0, 0).project(p), b = new Vector3(15, 0, -400).project(p);
    near(a.x, 0.5); near(b.x, 0.5);
  });
});

describe('frame (PM-07)', () => {
  it('cuts the largest centered frame of the aspect out of the view', () => {
    expect(containRegion({ width: 1600, height: 900 }, 1)).toEqual({ x: 350, y: 0, width: 900, height: 900 });
    expect(containRegion({ width: 1600, height: 900 }, 9 / 16)).toEqual({ x: 546.875, y: 0, width: 506.25, height: 900 });
    const wide = containRegion({ width: 900, height: 900 }, 16 / 9);
    expect(wide).toEqual({ x: 0, y: 900 / 2 - (900 * 9) / 16 / 2, width: 900, height: 506.25 });
    expect(containRegion({ width: 800, height: 600 }, 800 / 600)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
  it('keeps the vertical field of view when the frame is narrower, and narrows it when wider', () => {
    near(shotFov(40, 16 / 9, 1), 40, 1e-9);
    near(shotFov(40, 16 / 9, 16 / 9), 40, 1e-9);
    expect(shotFov(40, 1, 16 / 9)).toBeLessThan(40);
    expect(frameScale(1, 16 / 9)).toBeCloseTo(9 / 16);
  });
  it('shotFov and viewFov are inverses', () => {
    for (const [ha, sa] of [[1.6, 1], [1.6, 2], [0.7, 0.5625], [1, 1.7778]] as const) near(viewFov(shotFov(37, ha, sa), ha, sa), 37, 1e-9);
  });
});

describe('lens and ortho (PM-03)', () => {
  it('keeps the subject the same size on screen when the lens changes', () => {
    // 보는 점 평면의 높이 = 2 · dist · tan(fov/2)
    const h = (d: number, f: number) => 2 * d * Math.tan((f * Math.PI) / 360);
    for (const [from, to] of [[40, 60], [40, 22], [22, 60]] as const) near(h(lensDistance(500, from, to), to), h(500, from), 1e-9);
    expect(lensDistance(500, 40, 22)).toBeGreaterThan(500); // 망원은 멀리
    expect(lensDistance(500, 40, 60)).toBeLessThan(500); // 광각은 가까이
  });
  it('clamps the field of view to the config range', () => {
    expect(clampFov(5)).toBe(PHOTO_CONFIG.fov.min); expect(clampFov(170)).toBe(PHOTO_CONFIG.fov.max); expect(clampFov(40)).toBe(40);
  });
  it('turns on at the same size as the perspective view at the target plane, and zoom shrinks it', () => {
    near(orthoHalfHeight(500, 40, 1), 500 * Math.tan((20 * Math.PI) / 180));
    near(orthoHalfHeight(500, 40, 2), orthoHalfHeight(500, 40, 1) / 2);
  });
  it('focus distance follows the part size, with a floor from the near plane', () => {
    expect(focusDistance(10, 1)).toBe(30);
    expect(focusDistance(0.1, 1)).toBe(20);
  });
});

describe('ViewStack', () => {
  it('pops the latest view and forgets the oldest past its limit', () => {
    const s = new ViewStack<number>(3); [1, 2, 3, 4].forEach((n) => s.push(n));
    expect(s.depth).toBe(3); expect([s.pop(), s.pop(), s.pop(), s.pop()]).toEqual([4, 3, 2, undefined]);
    s.push(9); s.clear(); expect(s.depth).toBe(0);
  });
});

describe('planCapture (PM-07 · PM-08)', () => {
  const limits: CaptureLimits = { maxDim: 4096, maxSinglePixels: 4096 * 4096, tilePx: 2048, maxTotalPixels: 100_000_000, maxSide: 16384 };
  it('draws 2K and 4K in one piece when the device allows it', () => {
    expect(planCapture({ width: 2048, height: 2048 }, limits)).toEqual({ mode: 'single' });
    expect(planCapture({ width: 3840, height: 2160 }, limits)).toEqual({ mode: 'single' });
  });
  it('tiles anything past the device limit, covering every pixel exactly once', () => {
    const plan = planCapture({ width: 5000, height: 3000 }, limits);
    expect(plan.mode).toBe('tiled');
    if (plan.mode !== 'tiled') return;
    expect(plan.tiles.reduce((n, t) => n + t.width * t.height, 0)).toBe(5000 * 3000);
    expect(plan.tiles).toHaveLength(Math.ceil(5000 / 2048) * Math.ceil(3000 / 2048));
    expect(plan.tiles.every((t) => t.width <= 2048 && t.height <= 2048 && t.x + t.width <= 5000 && t.y + t.height <= 3000)).toBe(true);
  });
  it('tiles when the pixel count passes the single-draw budget even if each side fits', () => {
    expect(planCapture({ width: 4096, height: 4096 }, { ...limits, maxSinglePixels: 4096 * 4000 }).mode).toBe('tiled');
  });
  it('refuses bad sizes and sizes past the browser limit with distinct codes', () => {
    const code = (w: number, h: number) => { try { planCapture({ width: w, height: h }, limits); return 'ok'; } catch (e) { return (e as ShotError).code; } };
    expect(code(0, 100)).toBe('BAD_SIZE'); expect(code(10.5, 100)).toBe('BAD_SIZE'); expect(code(-3, 10)).toBe('BAD_SIZE');
    expect(code(20000, 100)).toBe('TOO_LARGE'); expect(code(12000, 12000)).toBe('TOO_LARGE');
  });
});

describe('classifyCaptureError', () => {
  it('tells a lost context, memory and the rest apart, and keeps a ShotError as it is', () => {
    expect(classifyCaptureError(new Error('x'), { contextLost: true }).code).toBe('CONTEXT_LOST');
    expect(classifyCaptureError(new Error('x'), { contextLost: false, glError: 'out_of_memory' }).code).toBe('OUT_OF_MEMORY');
    expect(classifyCaptureError(new RangeError('Array buffer allocation failed'), { contextLost: false }).code).toBe('OUT_OF_MEMORY');
    expect(classifyCaptureError(new Error('shader'), { contextLost: false }).code).toBe('RENDER_FAILED');
    const e = new ShotError('TOO_LARGE'); expect(classifyCaptureError(e, { contextLost: true })).toBe(e);
  });
});

describe('background', () => {
  const calls: string[] = [];
  const ctx = () => {
    calls.length = 0;
    const g = (kind: string) => ({ addColorStop: (o: number, c: string) => calls.push(`${kind}:${o}:${c}`) });
    return { fillStyle: '' as unknown, fillRect: (...a: number[]) => calls.push(`fill:${a.join(',')}`), createLinearGradient: (...a: number[]) => (calls.push(`linear:${a.join(',')}`), g('l')), createRadialGradient: (...a: number[]) => (calls.push(`radial:${a.map((v) => Math.round(v * 100) / 100).join(',')}`), g('r')) };
  };
  it('paints nothing for transparent or none, so the PNG keeps its alpha', () => {
    const c = ctx(); paintPhotoBackground(c as never, 100, 50, { type: 'transparent' }); paintPhotoBackground(c as never, 100, 50, undefined);
    expect(calls).toEqual([]);
  });
  it('paints solid, linear and radial like the Media Lab backgrounds', () => {
    let c = ctx(); paintPhotoBackground(c as never, 100, 50, { type: 'solid', color: '#f1e8d6' });
    expect(c.fillStyle).toBe('#f1e8d6'); expect(calls).toEqual(['fill:0,0,100,50']);
    c = ctx(); paintPhotoBackground(c as never, 100, 50, { type: 'linear', top: '#fff', bottom: '#000' });
    expect(calls).toEqual(['linear:0,0,0,50', 'l:0:#fff', 'l:1:#000', 'fill:0,0,100,50']);
    c = ctx(); paintPhotoBackground(c as never, 200, 100, { type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' });
    expect(calls[0]).toBe(`radial:100,42,0,100,42,${Math.round(Math.hypot(200, 100) * 0.62 * 100) / 100}`);
  });
  it('gives the preview the same background as CSS', () => {
    expect(photoBackgroundCss({ type: 'transparent' })).toBe('transparent');
    expect(photoBackgroundCss({ type: 'solid', color: '#abc' })).toBe('#abc');
    expect(photoBackgroundCss({ type: 'linear', top: '#fff', bottom: '#000' })).toBe('linear-gradient(#fff, #000)');
    expect(photoBackgroundCss({ type: 'radial', inner: '#fff', outer: '#000' }, { width: 200, height: 100 })).toBe(`radial-gradient(circle ${Math.round(Math.hypot(200, 100) * 0.62)}px at 50% 42%, #fff, #000)`);
  });
});
