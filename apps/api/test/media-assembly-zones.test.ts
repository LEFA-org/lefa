// 조립 구역 나누기(assemblyZones): Gingerbread 9구역 · 정보가 모자란 파일 · 결정성 · 쪼개지 않는 블록 · 구역 수 · 큰 모델 속도. DB 없음
import { describe, expect, it } from 'vitest';
import { copyPlacements } from '../src/lib/media-scene/assembly-sequence/sequential';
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
    expect(sizes(r)).toEqual([233, 217, 213, 227, 207, 180, 97, 51, 36]); /* 2026-12-25 안쪽부터(enclosure): 벽보다 안쪽을 먼저 놓는 순서로 구역 경계가 옮겨졌다 */ // // 2026-12-24 조립 순서 재설계: 구역 = 놓는 순서를 자른 것. 2026-12-25 (5차): 한 자리를 올린 뒤 옆으로 가는 칸 규칙(zoneOrder.cellFrac)으로 놓는 순서가 바뀌었다. 2026-12-25: 꽂힘 순서 · 면 규칙이 이 모델에도 적용돼 놓는 순서가 바뀌었다 (구역 수 · 물체 묶음은 그대로)
    expect(r.zones.map((z) => z.objects)).toEqual([[0], [0], [0], [0], [0], [0], [1], [2, 3], [4]]); // 집 6장 · 트리 · 소품 묶음 · 제설기
  });
  it('without steps, and without steps and submodels, it still makes nine zones, biggest object first', () => {
    const sub = assemblyZones(noSteps()); check(noSteps(), sub);
    expect(sizes(sub)).toEqual([233, 217, 212, 227, 208, 180, 97, 64, 23]); // 2026-12-25: 꽂힘 순서 · 면 규칙이 이 모델에도 적용돼 놓는 순서가 바뀌었다 · 안쪽부터(enclosure)로 구역 경계가 또 옮겨졌다
    const bare = ginger({ steps: 'none' }); const r = assemblyZones(bare); check(bare, r);
    expect(sizes(r)).toEqual([234, 213, 208, 227, 212, 183, 97, 64, 23]); // 2026-12-25: 위와 같은 이유 · (5차) 칸 규칙 · 안쪽부터(enclosure)
    expect(sizes(assemblyZones(ginger({ steps: 'zero' })))).toEqual(sizes(r));
  });
  // 2026-12-24 조립 순서 재설계: 파일 서브 조립 · 본체의 단계는 구덩이를 만들면 끊겨요 (겉보다 안을 먼저). 끊기지 않는 것은 똑같은 덩어리(복사본)의 한 벌뿐이에요
  it('a placement of an identical sub-assembly is never split across blocks', () => {
    const m = ginger(); const r = assemblyZones(m); const copies = copyPlacements(m);
    const blockOf = new Map<number, string>(); r.zones.forEach((z) => z.blocks.forEach((b, j) => { for (const k of b) blockOf.set(k, `${z.index}:${j}`); }));
    const where = new Map<number, Set<string>>();
    m.instances.forEach((i, k) => { if (copies.has(i.submodel!)) (where.get(i.submodel!) ?? where.set(i.submodel!, new Set()).get(i.submodel!)!).add(blockOf.get(k)!); });
    expect(where.size).toBeGreaterThan(0);
    expect([...where].filter(([, blocks]) => blocks.size > 1)).toEqual([]);
  });
  it('the zones are consecutive slices of the placing order, so no part is placed outside its zone turn', () => {
    for (const m of [ginger(), noSteps(), cube()]) {
      const r = assemblyZones(m); const plan = r.plan!;
      expect(plan.seq.map((p) => p.idx)).toEqual(r.zones.flatMap((z) => z.indices));
      expect(plan.zone).toEqual([...plan.zone!].sort((a, b) => a - b));
    }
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
  });
  it('a limit under three gives one zone that keeps the order and the blocks', () => {
    const full = assemblyZones(ginger());
    for (const maxZones of [2, 1, 0, -3]) {
      const one = assemblyZones(ginger(), { maxZones }); check(ginger(), one);
      expect(one.zones.length).toBe(1);
      expect(one.zones[0]!.indices).toEqual(full.zones.flatMap((z) => z.indices));
      expect(one.zones[0]!.blocks).toEqual(full.zones.flatMap((z) => z.blocks));
    }
  });
  it('a limit that is not a finite number means the configured one', () => {
    const many = towers(Array<number>(30).fill(50));
    for (const maxZones of [NaN, Infinity, -Infinity]) expect(assemblyZones(many, { maxZones }), String(maxZones)).toEqual(assemblyZones(many));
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
    expect(sizes(r)).toEqual([60, 56, 62]); // 2026-12-25 안쪽부터(enclosure): 안쪽 판 · 기둥이 먼저 놓이면서 구역 경계가 옮겨졌어요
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
  it('renaming the instance ids together with the link ids does not change the zones', () => {
    const linked = remap(towers([50, 50, 50]), (i) => i, { links: [{ a: 't0-0', b: 't1-0', kind: 'pin' }] });
    const name = (id: string) => `renamed-${[...id].reverse().join('')}`;
    const renamed = remap(linked, (i) => ({ ...i, id: name(i.id) }), { links: linked.links!.map((l) => ({ ...l, a: name(l.a), b: name(l.b) })) });
    expect(assemblyZones(renamed)).toEqual(assemblyZones(linked));
    expect(assemblyZones(renamed)).not.toEqual(assemblyZones(towers([50, 50, 50]))); // 링크가 실제로 읽혔는지
  });
  it('a model that folds into one zone keeps every sub-assembly copy together', () => {
    const base = towers([70, 70], { submodel: true });
    const m = remap(base, (i, k) => ({ ...i, step: (k % 70) + 1 })); // 두 벌의 단계 번호가 같아요
    const r = assemblyZones(m); check(m, r);
    expect(r.zones.length).toBe(1);
    const order = r.zones[0]!.indices.map((k) => m.instances[k]!.submodel);
    expect(order.filter((s, i) => i > 0 && s !== order[i - 1]).length).toBe(1);
  });
  it('parts with no step number are still in exactly one zone', () => {
    for (const heights of [[20, 20], [70], [50, 50, 50]]) {
      const m = remap(towers(heights, { steps: true }), (i, k) => ({ ...i, step: k % 7 === 3 ? null : i.step }));
      for (const maxZones of [undefined, 2]) check(m, assemblyZones(m, { maxZones }));
    }
    const short = remap(towers([20, 20], { steps: true }), (i, k) => ({ ...i, step: k < 2 ? null : i.step }));
    expect(assemblyZones(short).zones[0]!.blocks.at(-1)).toEqual([0, 1]);
  });
  it('a sub-assembly over 1.5 times the target size is cut by build step, a smaller one is one block', () => {
    const m = towers([200, 120, 80], { steps: true, submodel: true }); const r = assemblyZones(m); check(m, r);
    const blocksWith = (s: number) => r.zones.flatMap((z) => z.blocks).filter((b) => b.some((k) => m.instances[k]!.submodel === s)).length;
    expect(blocksWith(1)).toBe(1); // 2026-12-24: 블록 = 놓는 순서에서 이어진 구간. 탑 하나는 아무것도 묻지 않아서 통째로 한 블록이에요
    expect(blocksWith(2)).toBe(1);
  });
  it('a sub-assembly placement that sits on two objects goes to the one with most of it', () => {
    const base = towers([60, 60, 60]);
    const inPlacement = (k: number) => (k >= 50 && k < 60) || (k >= 116 && k < 120); // 첫 탑 10개 + 둘째 탑 4개
    const m = remap(base, (i, k) => ({ ...i, submodel: inPlacement(k) ? 5 : 0 })); const r = assemblyZones(m); check(m, r);
    const placement = m.instances.flatMap((_, k) => (inPlacement(k) ? [k] : []));
    const block = r.zones.flatMap((z) => z.blocks).filter((b) => b.some(inPlacement));
    expect(block.length).toBe(1);
    expect([...block[0]!].sort((a, b) => a - b)).toEqual(placement);
    expect(new Set(placement.map((k) => r.zoneOf[k])).size).toBe(1); // 2026-12-24: 구역 = 놓는 순서를 자른 것 — 배치는 통째로 한 구역 안에 있어요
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
  }, 30_000);
});
