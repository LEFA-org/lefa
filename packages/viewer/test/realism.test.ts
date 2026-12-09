// 겉면 (R1) · 품질 모드 (R5) · 한 곳의 값 (WebGL 없이)
import { describe, expect, it } from 'vitest';
import {
  autoQuality, chooseQuality, deviceQuality, finishForMaterial, finishOfColor, fleckTintOf, isMobileDevice, isRubberPart, QUALITY_CHOICES, qualityFromSearch,
  qualityState, QUALITY_STORAGE_KEY, readQualityChoice, REALISM, resolveQuality, surfaceKey, surfaceOf, writeQualityChoice, type Finish,
} from '../src/realism';

const store = (v: string | null) => ({ getItem: (k: string) => (k === QUALITY_STORAGE_KEY ? v : null) });

describe('finishOfColor', () => {
  it('reads the LDraw finish from the colour name litor-pack writes (underscores become spaces)', () => {
    const cases: [string, Finish][] = [
      ['Red', 'abs'], ['Light Bluish Grey', 'abs'], ['Main Colour', 'abs'],
      ['Chrome Silver', 'chrome'], ['Chrome Gold', 'chrome'], ['Chrome_Antique_Brass', 'chrome'],
      ['Pearl Gold', 'pearl'], ['Pearl Light Grey', 'pearl'], ['Flat Silver', 'pearl'], ['Copper', 'pearl'], ['Metallic Blue', 'pearl'], ['Titanium Metallic', 'pearl'],
      ['Metallic Silver', 'metallic'], ['Metallic Gold', 'metallic'], ['Metallic Dark Grey', 'metallic'],
      ['Rubber Black', 'rubber'], ['Rubber Pearl Gold', 'rubber'], ['Rubber Trans Clear', 'rubber'],
      ['Glitter Trans Clear', 'glitter'], ['Speckle Black Silver', 'speckle'],
      ['Milky White', 'matte'], ['Glow In Dark Opaque', 'matte'], ['Conductive Black', 'matte'],
      ['Trans Clear', 'transparent'], ['Trans-Red', 'transparent'], ['Opal Trans Light Blue', 'transparent'],
    ];
    for (const [name, f] of cases) expect([name, finishOfColor({ name })]).toEqual([name, f]);
  });

  it('falls back to the LDraw code when the converter had no LDConfig (names like "C383")', () => {
    expect(finishOfColor({ code: 383, name: 'C383' })).toBe('chrome');
    expect(finishOfColor({ code: 297, name: 'C297' })).toBe('pearl');
    expect(finishOfColor({ code: 256, name: 'Unknown' })).toBe('rubber');
    expect(finishOfColor({ code: 80, name: '' })).toBe('metallic');
    expect(finishOfColor({ code: 132, name: null })).toBe('speckle');
    expect(finishOfColor({ code: 4, name: 'C4' })).toBe('abs');
  });

  it('treats an alpha below 1 as see-through, and missing or odd input as plain ABS', () => {
    expect(finishOfColor({ code: 47, name: 'C47', alpha: 0.5 })).toBe('transparent');
    expect(finishOfColor(null)).toBe('abs');
    expect(finishOfColor(undefined)).toBe('abs');
    expect(finishOfColor({ name: 42 as unknown as string })).toBe('abs');
    // "Metal" in a word is not a finish
    expect(finishOfColor({ name: 'Metalic-looking Red' })).toBe('abs');
  });
});

describe('surfaceOf', () => {
  it('makes tyres rubber even in plain Black, but not a rim with a tyre in its name', () => {
    expect(isRubberPart({ name: 'Tyre 12/ 40 x 11 Wide with Centre Band', category: 'Tyre' })).toBe(true);
    expect(isRubberPart({ name: 'Tire 30.4 x 14', category: '' })).toBe(true);
    expect(isRubberPart({ name: 'Rubber Band 2 x 2' })).toBe(true);
    expect(isRubberPart({ name: 'Wheel 11mm D. x 12mm with Black Tyre', category: 'Wheel' })).toBe(false);
    expect(isRubberPart(null)).toBe(false);
    expect(surfaceOf({ code: 0, name: 'Black' }, { name: 'Tyre 6/ 50 x 8', category: 'Tyre' })).toEqual({ finish: 'rubber', fleck: null });
    // 색이 먼저: 크롬 타이어 같은 건 크롬으로
    expect(surfaceOf({ code: 383, name: 'Chrome Silver' }, { name: 'Tyre 6/ 50 x 8' }).finish).toBe('chrome');
  });

  it('picks fleck tints from the colour name and keys surfaces so equal ones share a material', () => {
    expect(surfaceOf({ name: 'Speckle Black Gold' })).toEqual({ finish: 'speckle', fleck: 'gold' });
    expect(surfaceOf({ name: 'Speckle Black Copper' }).fleck).toBe('copper');
    expect(surfaceOf({ name: 'Speckle Dark Bluish Grey Silver' }).fleck).toBe('silver');
    expect(surfaceOf({ name: 'Glitter Trans Purple' }).fleck).toBe('white');
    expect(fleckTintOf('abs', 'Gold')).toBeNull();
    expect(surfaceKey({ finish: 'speckle', fleck: 'gold' })).toBe('speckle:gold');
    expect(surfaceKey({ finish: 'chrome', fleck: null })).toBe('chrome');
  });

  it('follows the glb node’s transparency: a blended node is glass, an opaque one is never glass', () => {
    expect(finishForMaterial('abs', true)).toBe('transparent');
    expect(finishForMaterial('transparent', false)).toBe('abs');
    expect(finishForMaterial('glitter', false)).toBe('speckle');
    expect(finishForMaterial('glitter', true)).toBe('glitter');
    expect(finishForMaterial('rubber', true)).toBe('rubber');
    expect(finishForMaterial('chrome', false)).toBe('chrome');
  });
});

describe('REALISM', () => {
  it('keeps every number in one place with sane ranges, ABS as tuned in #130', () => {
    const finishes = Object.keys(REALISM.finishes).sort();
    expect(finishes).toEqual(['abs', 'chrome', 'glitter', 'matte', 'metallic', 'pearl', 'rubber', 'speckle', 'transparent']);
    for (const f of Object.values(REALISM.finishes)) {
      for (const v of [f.roughness, f.metalness, f.clearcoat, f.clearcoatRoughness, f.specularIntensity]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      expect(f.envMapIntensity).toBeGreaterThan(0);
      if (f.fleck) { expect(f.fleck.cellMm).toBeGreaterThan(0); expect(f.fleck.fraction).toBeGreaterThan(0); expect(f.fleck.fraction).toBeLessThan(1); }
    }
    expect(REALISM.finishes.abs).toMatchObject({ roughness: 0.32, clearcoat: 0.35, metalness: 0 });
    expect(REALISM.finishes.chrome.metalness).toBe(1);
    expect(REALISM.finishes.rubber.roughness).toBeGreaterThan(REALISM.finishes.matte.roughness);
    expect(REALISM.finishes.matte.roughness).toBeGreaterThan(REALISM.finishes.abs.roughness);
    expect(REALISM.bevel.widthMm).toBeGreaterThan(0); expect(REALISM.bevel.widthMm).toBeLessThan(1.6); // 스터드 밑동(몸통 위 1.6mm)에 닿지 않게
    expect(REALISM.bevel.strength).toBeGreaterThan(0);
    for (const c of Object.values(REALISM.fleckColors)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('quality', () => {
  it('chooses Realistic on desktop-class devices and Standard on phones, weak devices and heavy models', () => {
    expect(autoQuality({ cores: 8, memoryGB: 8 })).toBe('realistic');
    expect(autoQuality({})).toBe('realistic'); // Safari: 모르는 값은 약하다고 보지 않는다
    expect(autoQuality({ cores: 8, mobile: true })).toBe('standard');
    expect(autoQuality({ cores: 2 })).toBe('standard');
    expect(autoQuality({ cores: 8, memoryGB: 2 })).toBe('standard');
    expect(autoQuality({ cores: 16, memoryGB: 32, heavy: true })).toBe('standard');
    expect(autoQuality({ cores: 0, memoryGB: 0 })).toBe('realistic');
  });

  it('lets ?quality= (QA) beat the saved choice, and the saved choice beat the automatic one', () => {
    expect(qualityFromSearch('?quality=standard')).toBe('standard');
    expect(qualityFromSearch('?a=1&quality=realistic')).toBe('realistic');
    expect(qualityFromSearch('?quality=ultra')).toBeNull();
    expect(qualityFromSearch(null)).toBeNull();
    expect(readQualityChoice(store('standard'))).toBe('standard');
    expect(readQualityChoice(store('nope'))).toBeNull();
    expect(readQualityChoice({ getItem: () => { throw new Error('blocked'); } })).toBeNull();
    expect(readQualityChoice(null)).toBeNull();
    expect(resolveQuality('standard', 'realistic', 'realistic')).toBe('standard');
    expect(resolveQuality(null, 'standard', 'realistic')).toBe('standard');
    expect(resolveQuality(null, null, 'realistic')).toBe('realistic');
  });

  it('tells phones and tablets apart from desktops', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
    expect(isMobileDevice({ userAgent: iphone })).toBe(true);
    expect(isMobileDevice({ userAgent: mac, maxTouchPoints: 0 }, 1440)).toBe(false);
    expect(isMobileDevice({ userAgent: mac, maxTouchPoints: 5 }, 1024)).toBe(true); // iPadOS 사파리
    expect(isMobileDevice({ userAgent: iphone, userAgentData: { mobile: false } })).toBe(false); // userAgentData가 먼저
    expect(isMobileDevice(null)).toBe(false);
  });

  it('puts it together from browser values', () => {
    const desktop = { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', hardwareConcurrency: 8, deviceMemory: 8, maxTouchPoints: 0 };
    expect(chooseQuality({ nav: desktop, screenWidth: 1920 })).toBe('realistic');
    expect(chooseQuality({ nav: desktop, screenWidth: 1920, heavy: true })).toBe('standard');
    expect(chooseQuality({ nav: desktop, screenWidth: 1920, store: store('standard') })).toBe('standard');
    expect(chooseQuality({ nav: { ...desktop, userAgentData: { mobile: true } }, search: '?quality=realistic' })).toBe('realistic');
    expect(chooseQuality({ nav: { ...desktop, userAgentData: { mobile: true } } })).toBe('standard');
    expect(chooseQuality({})).toBe('realistic');
  });

  it('maps the stored value and the automatic result to the chosen option and the drawn quality', () => {
    expect(QUALITY_CHOICES).toEqual(['auto', 'standard', 'realistic']);
    expect(qualityState(null, 'realistic')).toEqual({ choice: 'auto', effective: 'realistic' });
    expect(qualityState(null, 'standard')).toEqual({ choice: 'auto', effective: 'standard' });
    expect(qualityState('standard', 'realistic')).toEqual({ choice: 'standard', effective: 'standard' });
    // 큰 모델 (자동은 Standard)이어도 직접 고른 Realistic을 따른다
    expect(qualityState('realistic', 'standard')).toEqual({ choice: 'realistic', effective: 'realistic' });
    // ?quality= (QA)가 가장 먼저 — 라디오는 저장값 그대로
    expect(qualityState('standard', 'standard', 'realistic')).toEqual({ choice: 'standard', effective: 'realistic' });
    expect(qualityState(null, 'realistic', 'standard')).toEqual({ choice: 'auto', effective: 'standard' });
  });

  it('stores Standard and Realistic on this device, and Auto removes the key', () => {
    const mem = new Map<string, string>();
    const s = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    writeQualityChoice(s, 'standard');
    expect(mem.get(QUALITY_STORAGE_KEY)).toBe('standard');
    expect(readQualityChoice(s)).toBe('standard');
    writeQualityChoice(s, 'realistic');
    expect(readQualityChoice(s)).toBe('realistic');
    writeQualityChoice(s, 'auto');
    expect(mem.has(QUALITY_STORAGE_KEY)).toBe(false);
    expect(readQualityChoice(s)).toBeNull();
    writeQualityChoice(s, 'ultra' as never); // 모르는 값은 쓰지 않는다
    expect(mem.has(QUALITY_STORAGE_KEY)).toBe(false);
    // 저장소가 없거나 막혀도 던지지 않는다
    const blocked = { setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(() => writeQualityChoice(blocked, 'standard')).not.toThrow();
    expect(() => writeQualityChoice(blocked, 'auto')).not.toThrow();
    expect(() => writeQualityChoice(null, 'auto')).not.toThrow();
  });

  it('reads the automatic quality from the device alone, ignoring the stored choice', () => {
    const desktop = { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', hardwareConcurrency: 8, deviceMemory: 8, maxTouchPoints: 0 };
    expect(deviceQuality({ nav: desktop, screenWidth: 1920 })).toBe('realistic');
    expect(deviceQuality({ nav: desktop, screenWidth: 1920, heavy: true })).toBe('standard');
    expect(deviceQuality({ nav: { ...desktop, hardwareConcurrency: 2 } })).toBe('standard');
    expect(deviceQuality({})).toBe('realistic');
  });
});
