// Media Lab 템플릿 개편 S1 (순수): 모델 분석 사실 — 크기 · 비율 · 크기 등급 · 주요 색 · 서브모델 · 단계 · 클로즈업 후보 접근 함수 (media-scene/model-facts)
import { describe, expect, it } from 'vitest';
import { STYLE_CONFIG } from '../src/lib/media-direction-config';
import { TEMPLATE_V3_CONFIG } from '../src/lib/media-template-v3-config';
import { closeupCandidates, colorShares, modelFacts, modelInfoOf, modelProfile, pickSpots, sizeClassOf, type ModelInfo, type ModelInstanceInfo } from '../src/lib/media-scene';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 합성 모델 (mm): 가운데 몸통(서브모델 1, 회색 40개) · 위 안테나(서브모델 2, 빨강 6개) · 앞 바퀴(서브모델 3, 파랑 5개) · 손잡이(서브모델 5, 회색 4개) — 조립 단계 1~3 */
function synthetic(o: { steps?: boolean; submodels?: boolean } = {}): ModelInfo {
  const list: ModelInstanceInfo[] = [];
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number]) => {
    for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: o.submodels === false ? null : sub, color, part: 0, step: o.steps === false ? null : step, transform: at(...p(i)) });
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20]);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0]);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3]);
  add(4, 5, 71, 2, (i) => [90, 70, -55 + i * 3]);
  return modelInfoOf({ min: [-100, 0, -60], max: [100, 180, 70] }, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }],
    submodels: [{ id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 5, name: 'Rover - handle' }],
  });
}

describe('modelProfile', () => {
  it('reads the size, the proportions, the submodels, the steps and the colors from the model', () => {
    const m = synthetic(); const p = modelProfile(m)!;
    expect(p.partCount).toBe(55);
    expect(p.size).toMatchObject({ x: 200, y: 180, z: 130 }); expect(p.size.diag).toBeCloseTo(Math.hypot(200, 180, 130), 6);
    expect(p.aspect.footprint).toBeCloseTo(130 / 200, 6); // 짧은 쪽 ÷ 긴 쪽
    expect(p.aspect.footprintToHeight).toBeCloseTo(130 / 180, 6); // autoTourLayout이 보는 값과 같다
    expect(p.aspect.widthToHeight).toBeCloseTo(200 / 180, 6);
    expect(p.sizeClass).toBe('medium'); // 부품은 적지만 대각선이 중형 이상
    expect(p.hasSubmodels).toBe(true); expect(p.submodelCount).toBe(4);
    expect(p.hasSteps).toBe(true); expect(p.stepCount).toBe(3);
    expect(p.closeupSource).toBe(modelFacts(m)!.source); expect(p.closeupCount).toBe(modelFacts(m)!.groups.length);
    expect(p.colors.map((c) => [c.code, c.name])).toEqual([[71, 'Light Bluish Grey'], [4, 'Red'], [1, 'Blue']]);
    expect(p.colors[0]!.share).toBeCloseTo(44 / 55, 6); expect(p.colors.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 6);
  });

  it('knows when there are no steps or no submodels (those templates and variants lock), and when there is no model', () => {
    const plain = modelProfile(synthetic({ steps: false, submodels: false }))!;
    expect(plain.hasSteps).toBe(false); expect(plain.stepCount).toBe(0); expect(plain.hasSubmodels).toBe(false); expect(plain.submodelCount).toBe(0);
    expect(modelProfile(null)).toBeNull(); expect(modelProfile(undefined)).toBeNull();
    expect(closeupCandidates(null)).toEqual([]);
  });

  it('is computed once per model, but the work’s part count wins for the size class when it differs', () => {
    const m = synthetic();
    expect(modelProfile(m)).toBe(modelProfile(m));
    const big = modelProfile(m, { partCount: STYLE_CONFIG.suggest.largeParts })!;
    expect(big.partCount).toBe(STYLE_CONFIG.suggest.largeParts); expect(big.sizeClass).toBe('large');
    expect(modelProfile(m)!.partCount).toBe(55); // 원래 값은 그대로
  });
});

describe('size class and colors', () => {
  it('uses the larger of the part count and the box diagonal (limits are the config’s)', () => {
    const P = STYLE_CONFIG.suggest; const D = TEMPLATE_V3_CONFIG.size.diagMm;
    expect(sizeClassOf(P.smallParts - 1, D.medium - 1)).toBe('small');
    expect(sizeClassOf(P.smallParts, 0)).toBe('medium'); expect(sizeClassOf(0, D.medium)).toBe('medium');
    expect(sizeClassOf(P.largeParts, 0)).toBe('large'); expect(sizeClassOf(0, D.large)).toBe('large');
    expect(sizeClassOf(P.largeParts - 1, D.large - 1)).toBe('medium');
  });

  it('keeps at most N colors above the minimum share, ties broken by color code, and works without a color table', () => {
    const C = TEMPLATE_V3_CONFIG.colors;
    const list: ModelInstanceInfo[] = []; let n = 0;
    const add = (color: number, k: number) => { for (let i = 0; i < k; i++) list.push({ id: String(n++), color, transform: at(0, 0, 0) }); };
    // 7색: 큰 쪽 여섯 + 비율이 최소(minShare) 아래인 하나
    add(5, 30); add(3, 30); add(9, 20); add(8, 10); add(7, 5); add(6, 4); add(2, 1);
    const shares = colorShares({ instances: list });
    expect(shares.length).toBeLessThanOrEqual(C.max);
    expect(shares.map((c) => c.code)).toEqual([3, 5, 9, 8, 7].slice(0, C.max)); // 같은 수(30 · 30)는 코드 오름차순
    expect(shares.every((c) => c.share >= C.minShare && c.name === null && c.rgb === null)).toBe(true);
    expect(colorShares({ instances: [] })).toEqual([]);
    expect(colorShares({ instances: [{ id: 'a', transform: at(0, 0, 0) }] })).toEqual([]); // 색 없는 부품
  });
});

describe('closeupCandidates', () => {
  it('is the director’s score order, spaced apart, up to n — and empty when nothing groups', () => {
    const m = synthetic(); const facts = modelFacts(m)!;
    expect(closeupCandidates(m, 2).map((g) => g.key)).toEqual(pickSpots(facts, 2).map((g) => g.key));
    expect(closeupCandidates(m, 99).length).toBeLessThanOrEqual(facts.groups.length);
    expect(closeupCandidates(m, 0)).toEqual([]);
    expect(closeupCandidates(synthetic({ steps: false, submodels: false }))).toEqual([]);
    expect(closeupCandidates(m).length).toBeLessThanOrEqual(TEMPLATE_V3_CONFIG.closeups.max);
  });
});
