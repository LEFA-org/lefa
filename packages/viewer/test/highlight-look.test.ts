// cinematic 하이라이트: 색 공식 (순수 함수) · 림 재질 (WebGL 없이)
import { Color, AdditiveBlending } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ModelViewer } from '../src/viewer';
import { HIGHLIGHT_LOOK, cinematicStrength, cinematicTint, rimMaterial, setRimAmount } from '../src/highlight-look';

const rgb = (c: Color) => [c.r, c.g, c.b];
const near = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 6));
const base = () => new Color().setRGB(0.8, 0.3, 0.1);
const luma = (c: Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

describe('cinematicTint', () => {
  it('amount 0 changes nothing (hot 0, dim 0)', () => {
    near(rgb(cinematicTint(base(), 0, 0)), [0.8, 0.3, 0.1]);
  });
  it('the chosen part gets exposure × (1 + exposure × amount) and keeps its hue', () => {
    const e = HIGHLIGHT_LOOK.exposure;
    for (const a of [0.5, 1]) near(rgb(cinematicTint(base(), a, 0)), [0.8 * (1 + e * a), 0.3 * (1 + e * a), 0.1 * (1 + e * a)]);
  });
  it('the others get the same colour darker (not mixed toward grey): × (1 − dim), only a little less saturated', () => {
    for (const d of [0.5, 0.8]) {
      const c = cinematicTint(base(), 0, d); const k = HIGHLIGHT_LOOK.dimDesaturate * d; const y = luma(base()); const f = 1 - d;
      near(rgb(c), [(0.8 + (y - 0.8) * k) * f, (0.3 + (y - 0.3) * k) * f, (0.1 + (y - 0.1) * k) * f]);
      // 같은 색 쪽: 붉은 기운이 남는다 (회색 STEP_DIM 섞기처럼 파랑이 올라오지 않는다)
      expect(c.r).toBeGreaterThan(c.g); expect(c.g).toBeGreaterThan(c.b); expect(c.b).toBeLessThan(0.1);
    }
  });
  it('never goes fully black: brightness floor', () => {
    const c = cinematicTint(new Color(1, 1, 1), 0, 1);
    near(rgb(c), [HIGHLIGHT_LOOK.minBrightness, HIGHLIGHT_LOOK.minBrightness, HIGHLIGHT_LOOK.minBrightness]);
  });
  it('strength scales both sides (the caller multiplies it into hot and dim)', () => {
    near(rgb(cinematicTint(base(), 0.5 * 0.5, 0)), [0.8 * (1 + HIGHLIGHT_LOOK.exposure * 0.25), 0.3 * (1 + HIGHLIGHT_LOOK.exposure * 0.25), 0.1 * (1 + HIGHLIGHT_LOOK.exposure * 0.25)]);
  });
});

describe('rimMaterial', () => {
  it('adds light only (additive, no depth write, no tone mapping) and starts off', () => {
    const m = rimMaterial();
    expect(m.blending).toBe(AdditiveBlending); expect(m.depthWrite).toBe(false); expect(m.toneMapped).toBe(false);
    expect(m.uniforms.uAmount!.value).toBe(0);
    setRimAmount(m, 0.6); expect(m.uniforms.uAmount!.value).toBe(0.6);
    expect(m.uniforms.uIntensity!.value).toBe(HIGHLIGHT_LOOK.rim.intensity);
  });
});

describe('cinematicStrength', () => {
  it('defaults to 1 for missing or non-numeric input and clamps the rest', () => {
    for (const x of [undefined, null, NaN, 'a', {}]) expect(cinematicStrength(x)).toBe(1);
    expect(cinematicStrength(0)).toBe(0); expect(cinematicStrength(0.4)).toBe(0.4);
    expect(cinematicStrength(Infinity)).toBe(1); expect(cinematicStrength(-Infinity)).toBe(0); expect(cinematicStrength(7)).toBe(1); expect(cinematicStrength(-2)).toBe(0);
  });
});

// cinematic을 쓴 뒤에도 look 없는 강조는 예전 외곽선을 그린다 (회귀: 림 쌍둥이가 남아 있으면 옛 경로를 건너뛰던 문제). 뷰어를 WebGL 없이 만들 수 없어 drawOutline만 가짜 this로 부른다
describe('drawOutline dispatch', () => {
  type Fake = { sceneCinematic: boolean; sceneHot: Map<number, number>; hotLine: object; rimTwins: Map<unknown, unknown>; drawSilhouette: ReturnType<typeof vi.fn>; drawRim: ReturnType<typeof vi.fn> };
  const run = (f: Fake) => (ModelViewer.prototype as unknown as { drawOutline(this: Fake): void }).drawOutline.call(f);
  const fake = (o: Partial<Fake>): Fake => ({ sceneCinematic: false, sceneHot: new Map([[1, 1]]), hotLine: { id: 'hot' }, rimTwins: new Map(), drawSilhouette: vi.fn(), drawRim: vi.fn(), ...o });
  it('no look: always the old outline with the real hot map, even after cinematic left rim twins behind; the rim is only hidden', () => {
    for (const rim of [new Map(), new Map([['m', {}]])]) {
      const f = fake({ rimTwins: rim });
      run(f);
      expect(f.drawSilhouette).toHaveBeenCalledTimes(1);
      expect(f.drawSilhouette).toHaveBeenCalledWith(f.hotLine, f.sceneHot);
      if (rim.size) expect(f.drawRim).toHaveBeenCalledWith(new Map()); else expect(f.drawRim).not.toHaveBeenCalled();
    }
  });
  it('cinematic: no outline twins (empty hairline map) and the rim gets the hot parts', () => {
    const f = fake({ sceneCinematic: true }); run(f);
    expect(f.drawSilhouette).toHaveBeenCalledWith(f.hotLine, new Map());
    expect(f.drawRim).toHaveBeenCalledWith(f.sceneHot);
  });
});
