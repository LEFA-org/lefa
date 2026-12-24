// 조립 구역 나누기(assemblyZones): Gingerbread 9구역 · 정보가 모자란 파일 · 결정성 · 쪼개지 않는 블록 · 구역 수 · 큰 모델 속도. DB 없음
import { describe, expect, it } from 'vitest';
import { ASSEMBLY_ZONES_CONFIG as C } from '../src/lib/media-assembly-zones-config';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { assemblyZones, type AssemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { car, cube, ginger, grid } from './media-seq-fixtures';

const sizes = (r: AssemblyZones) => r.zones.map((z) => z.indices.length);
const extras = (m: ModelInfo) => ({ colors: m.colors, parts: m.parts, submodels: m.submodels, links: m.links });
const remap = (m: ModelInfo, f: (i: ModelInfo['instances'][number], k: number) => ModelInfo['instances'][number], more: Partial<ReturnType<typeof extras>> = {}) =>
  modelInfoOf({ ...m.bounds }, m.instances.map(f), { ...extras(m), ...more });
/** 단계만 지운 Gingerbread (서브모델은 그대로) */
const noSteps = () => remap(ginger(), (i) => ({ ...i, step: 0 }));

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 서로 떨어진 탑 여러 개: 탑마다 1 × 1 브릭을 위로 height개 */
function towers(heights: number[], o: { steps?: boolean; submodel?: boolean } = {}): ModelInfo {
  let step = 0;
  const instances = heights.flatMap((h, t) => Array.from({ length: h }, (_, i) => ({ id: `t${t}-${i}`, part: 0, step: o.steps ? ++step : null, submodel: o.submodel ? t : null, transform: at(t * 100, i * 9.6, 0) })));
  return modelInfoOf({ min: [0, 0, 0], max: [heights.length * 100, Math.max(...heights) * 9.6, 8] }, instances, { parts: [{ designation: '1', name: 'Brick 1 x 1', box: [0, 0, 0, 8, 9.6, 8] }] });
}

/** 어떤 결과든 지켜야 하는 것 */
function check(m: ModelInfo, r: AssemblyZones) {
  const n = m.instances.length;
  expect(r.zones.length === 1 || (r.zones.length >= C.minZones && r.zones.length <= C.maxZones), `zones ${r.zones.length}`).toBe(true);
  const all = r.zones.flatMap((z) => z.indices);
  expect(all.length).toBe(n); expect(new Set(all).size).toBe(n);
  expect(r.zoneOf.length).toBe(n);
  r.zones.forEach((z, i) => {
    expect(z.index).toBe(i);
    expect(z.blocks.flat()).toEqual(z.indices);
    for (const k of z.indices) expect(r.zoneOf[k]).toBe(i);
  });
}

describe('assemblyZones: Gingerbread House (1461 parts)', () => {
  it('with build steps and submodels it makes the nine zones of the design', () => {
    const r = assemblyZones(ginger()); check(ginger(), r);
    expect(sizes(r)).toEqual([216, 203, 200, 223, 265, 170, 97, 51, 36]);
    expect(r.zones.map((z) => z.objects)).toEqual([[0], [0], [0], [0], [0], [0], [1], [2, 3], [4]]); // 집 6장 · 트리 · 소품 묶음 · 제설기
  });
  it('without steps, and without steps and submodels, it still makes nine zones, biggest object first', () => {
    const sub = assemblyZones(noSteps()); check(noSteps(), sub);
    expect(sizes(sub)).toEqual([203, 225, 224, 217, 206, 202, 97, 64, 23]);
    const bare = ginger({ steps: 'none' }); const r = assemblyZones(bare); check(bare, r);
    expect(sizes(r)).toEqual([270, 160, 202, 199, 235, 211, 97, 64, 23]);
    expect(sizes(assemblyZones(ginger({ steps: 'zero' })))).toEqual(sizes(r));
  });
  it('a sub-assembly placement is never split, and neither is one build step of the main body inside an object', () => {
    const m = ginger(); const r = assemblyZones(m);
    const count = new Map<number, number>(); for (const i of m.instances) count.set(i.submodel!, (count.get(i.submodel!) ?? 0) + 1);
    const main = [...count].sort((a, b) => b[1] - a[1])[0]![0];
    const blockOf = new Map<number, string>(); r.zones.forEach((z) => z.blocks.forEach((b, j) => { for (const k of b) blockOf.set(k, `${z.index}:${j}`); }));
    const where = new Map<string, Set<string>>();
    m.instances.forEach((i, k) => {
      const key = i.submodel === main ? `step ${i.step} of object ${r.zones[r.zoneOf[k]!]!.objects.join('+')}` : `placement ${i.submodel}`;
      (where.get(key) ?? where.set(key, new Set()).get(key)!).add(blockOf.get(k)!);
    });
    expect([...where].filter(([, blocks]) => blocks.size > 1)).toEqual([]);
  });
  it('with build steps the zones follow the instructions: the chapters of one object never go back to an earlier step', () => {
    const m = ginger(); const r = assemblyZones(m);
    const firstSteps = r.zones.slice(0, 6).map((z) => Math.min(...z.indices.map((k) => m.instances[k]!.step!)));
    expect(firstSteps).toEqual([...firstSteps].sort((a, b) => a - b));
  });
  it('the same input gives the same output, and other instance ids give the same zones', () => {
    expect(assemblyZones(ginger())).toEqual(assemblyZones(ginger()));
    const renamed = remap(ginger(), (i, k) => ({ ...i, id: `other-${(k * 7919) % 100003}` }));
    expect(assemblyZones(renamed)).toEqual(assemblyZones(ginger()));
  });
  it('a lower limit only merges neighbouring zones', () => {
    const full = assemblyZones(ginger()); const six = assemblyZones(ginger(), { maxZones: 6 }); check(ginger(), six);
    expect(six.zones.length).toBe(6);
    expect(six.zones.flatMap((z) => z.indices)).toEqual(full.zones.flatMap((z) => z.indices));
    const ends = (r: AssemblyZones) => r.zones.reduce<number[]>((a, z) => [...a, (a[a.length - 1] ?? 0) + z.indices.length], []);
    for (const e of ends(six)) expect(ends(full)).toContain(e);
    expect(assemblyZones(ginger(), { maxZones: 2 }).zones.length).toBe(1);
  });
  it('without part boxes the submodel placements are the objects', () => {
    const m = ginger({ boxes: false }); const r = assemblyZones(m); check(m, r);
    expect(r.zones.length).toBe(10);
  });
});

describe('assemblyZones: small and incomplete models', () => {
  it('a model under 60 parts is one zone, in the order guided uses today', () => {
    const m = towers([20, 20, 19]); const r = assemblyZones(m); check(m, r);
    expect(r.zones.length).toBe(1);
  });
  it('the sample car (no part boxes) is one zone', () => {
    const r = assemblyZones(car()); check(car(), r);
    expect(r.zones.length).toBe(1);
  });
  it('the 178-part block is three chapters of one object', () => {
    const r = assemblyZones(cube()); check(cube(), r);
    expect(sizes(r)).toEqual([36, 72, 70]);
  });
  it('with no boxes, steps or submodels at all it is one zone', () => {
    const m = modelInfoOf({ min: [0, 0, 0], max: [8, 960, 8] }, Array.from({ length: 100 }, (_, i) => ({ id: `${i}`, transform: at(0, i * 9.6, 0) })));
    const r = assemblyZones(m); check(m, r);
    expect(r.zones.length).toBe(1);
  });
  it('an empty model has no zones', () => {
    expect(assemblyZones(modelInfoOf({ min: [0, 0, 0], max: [1, 1, 1] }, []))).toEqual({ zones: [], zoneOf: [] });
  });
  it('without steps the biggest object comes first; with steps the one the instructions start with does', () => {
    const plain = towers([45, 90, 60]);
    expect(sizes(assemblyZones(plain))).toEqual([90, 60, 45]);
    const stepped = towers([45, 90, 60], { steps: true });
    expect(sizes(assemblyZones(stepped))).toEqual([45, 90, 60]);
  });
  it('connections join parts that do not touch into one object', () => {
    const base = towers([50, 50, 50]);
    expect(assemblyZones(base).zones.length).toBe(3);
    const linked = remap(base, (i) => i, { links: [{ a: 't0-0', b: 't1-0', kind: 'pin' }] });
    const r = assemblyZones(linked); check(linked, r);
    expect(r.zones.map((z) => z.objects)).toEqual([[0], [0], [1]]); // 이어진 두 탑(100부품)이 한 물체의 두 장, 남은 탑이 따로
    expect([r.zoneOf[0], r.zoneOf[50], r.zoneOf[100]]).toEqual([0, 0, 2]);
  });
  it('the zone count stays 1 or 3 to 10 whatever the number of objects', () => {
    for (const heights of [[70], [70, 70], [100, 30], Array<number>(8).fill(50), Array<number>(30).fill(50), Array<number>(40).fill(15), Array<number>(200).fill(1)]) {
      for (const o of [{}, { steps: true }, { submodel: true }]) { const m = towers(heights, o); check(m, assemblyZones(m)); }
    }
    expect(assemblyZones(towers(Array<number>(30).fill(50))).zones.length).toBe(C.maxZones);
  });
});

describe('assemblyZones: large models', () => {
  it('5000-part synthetic models, including one build step per part, are zoned in reasonable time', () => {
    const base = grid(5000);
    for (const [name, m] of [['layers', base], ['step per part', remap(base, (i, k) => ({ ...i, step: k + 1 }))]] as const) {
      const t0 = performance.now(); const r = assemblyZones(m); const ms = performance.now() - t0;
      check(m, r);
      expect(r.zones.length, name).toBeGreaterThanOrEqual(3);
      expect(ms, name).toBeLessThan(6000);
    }
  });
});
