// 테두리 (Edges): 단계 · 선 색 · 굵기 · 어느 단계를 보여 줄지 (WebGL 없이)
import { describe, expect, it } from 'vitest';
import { DEFAULT_EDGES, EDGE_FLOOR, EDGE_HEAVY_TRIANGLES, EDGE_LOOK, EDGES_STORAGE_KEY, edgeColor, edgeWidthPx, isEdgeMode, isHeavyModel, readEdgeChoice, resolveEdges, shownEdges, writeEdgeChoice } from '../src/edge-look';

// sRGB 0..255 → 선형 (부품 색은 glb에 선형으로 들어 있다)
const lin = (hex: string) => [0, 2, 4].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
const lum = ([r, g, b]: number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;

describe('edge levels', () => {
  it('knows the three levels and nothing else, and defaults to Thin', () => {
    expect(['off', 'thin', 'bold'].every(isEdgeMode)).toBe(true);
    for (const bad of ['', 'Thin', 'on', null, undefined, 1, {}]) expect(isEdgeMode(bad)).toBe(false);
    expect(DEFAULT_EDGES).toBe('thin');
  });

  it('the viewer’s own choice wins, then the owner default, then Thin', () => {
    expect(resolveEdges('bold', 'off')).toBe('bold');
    expect(resolveEdges(null, 'off')).toBe('off');
    expect(resolveEdges('nonsense', 'bold')).toBe('bold');
    expect(resolveEdges(null, undefined)).toBe('thin');
    expect(resolveEdges(undefined, 'weird')).toBe('thin');
  });

  it('turns edges off on very large models until someone turns them on anyway', () => {
    expect(isHeavyModel(EDGE_HEAVY_TRIANGLES)).toBe(false);
    expect(isHeavyModel(EDGE_HEAVY_TRIANGLES + 1)).toBe(true);
    expect(shownEdges('thin', true, false)).toEqual({ mode: 'off', autoOff: true });
    expect(shownEdges('bold', true, true)).toEqual({ mode: 'bold', autoOff: false });
    expect(shownEdges('thin', false, false)).toEqual({ mode: 'thin', autoOff: false });
    // 끔을 고른 사람에게는 알릴 것이 없다
    expect(shownEdges('off', true, false)).toEqual({ mode: 'off', autoOff: false });
  });
});

describe('edge colour', () => {
  it('is the part colour, darker, in the same hue — not pure black', () => {
    const red = lin('C91A09'); const c = edgeColor(red, 'thin');
    expect(c[0]).toBeCloseTo(red[0] * EDGE_LOOK.thin.shade, 6);
    expect(c[0]).toBeGreaterThan(c[1]); // 여전히 붉다
    expect(c.every((x) => x >= EDGE_FLOOR)).toBe(true);
  });

  it('reads on white and yellow parts: clearly darker than the part', () => {
    for (const hex of ['F4F4F4', 'F2CD37']) {
      const part = lin(hex);
      expect(lum(edgeColor(part, 'thin')) / lum(part)).toBeLessThan(0.5);
      expect(lum(edgeColor(part, 'bold'))).toBeLessThan(lum(edgeColor(part, 'thin'))); // 또렷하게가 더 진하다
    }
  });

  it('stays subtle on black parts: the floor keeps the line equal to or a touch lighter than the part', () => {
    const black = lin('1B2A34'); const c = edgeColor(black, 'bold');
    expect(lum(c)).toBeGreaterThanOrEqual(lum(black) * EDGE_LOOK.bold.shade);
    expect(lum(c)).toBeLessThan(0.06); // 여전히 아주 어둡다
    expect(edgeColor([0, 0, 0], 'thin')).toEqual([EDGE_FLOOR, EDGE_FLOOR, EDGE_FLOOR]);
  });

  it('clamps colours outside 0..1 (tinted or brightened instances)', () => {
    expect(edgeColor([2, -1, 0.5], 'thin')).toEqual([EDGE_LOOK.thin.shade, EDGE_FLOOR, 0.5 * EDGE_LOOK.thin.shade]);
  });
});

describe('edge width', () => {
  it('is CSS pixels × the screen’s pixel ratio, at least one device pixel, and 0 when off', () => {
    expect(edgeWidthPx('thin', 1)).toBe(EDGE_LOOK.thin.width);
    expect(edgeWidthPx('thin', 2)).toBe(EDGE_LOOK.thin.width * 2);
    expect(edgeWidthPx('bold', 2)).toBe(EDGE_LOOK.bold.width * 2);
    expect(edgeWidthPx('bold', 1)).toBeGreaterThan(edgeWidthPx('thin', 1));
    expect(edgeWidthPx('thin', 0.5)).toBe(1); // 반 해상도 미리보기에서도 1픽셀
    expect(edgeWidthPx('thin', Number.NaN)).toBe(EDGE_LOOK.thin.width);
    expect(edgeWidthPx('off', 2)).toBe(0);
  });
});

describe('remembering the choice on this device', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

  it('reads back what was stored and ignores anything that is not a level', () => {
    const s = memory();
    expect(readEdgeChoice(s)).toBeNull();
    writeEdgeChoice(s, 'bold'); expect(s.m.get(EDGES_STORAGE_KEY)).toBe('bold'); expect(readEdgeChoice(s)).toBe('bold');
    s.m.set(EDGES_STORAGE_KEY, 'loud'); expect(readEdgeChoice(s)).toBeNull();
  });

  it('works without storage: blocked, missing or throwing storage never breaks the page', () => {
    const throwing = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(readEdgeChoice(throwing)).toBeNull();
    expect(() => writeEdgeChoice(throwing, 'thin')).not.toThrow();
    expect(readEdgeChoice(null)).toBeNull(); expect(readEdgeChoice(undefined)).toBeNull();
    expect(() => writeEdgeChoice(null, 'off')).not.toThrow();
  });
});
