// cinematic 하이라이트: 색 공식 (순수 함수) · 림 재질 (WebGL 없이)
import { Color, AdditiveBlending } from 'three';
import { describe, expect, it } from 'vitest';
import { HIGHLIGHT_LOOK, cinematicTint, rimMaterial, setRimAmount } from '../src/highlight-look';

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
