// 보이는 조립 순서 (asm-r1): 겉(벽 · 뚜껑)이 먼저 서고 안이 나중에 채워지는 일이 없어야 해요.
// 가림 표(shadeTable) · 구덩이 수(pitEvents) · 순서(guidedOrder) · 지표 M18(도착할 때 가려진 부품) · M19(둘러싸인 자리에 들어가는 부품) · 5000부품 계획 시간. DB 없음.
import { describe, expect, it } from 'vitest';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { measureSnapshot } from '../src/lib/media-scene/assembly-metrics';
import { guidedOrder, openCount, pitEvents, shadeTable } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { ASM_METRICS_CONFIG as C } from '../src/lib/media-assembly-metrics-config';
import { GUIDED_CONFIG as G } from '../src/lib/media-assembly-guided-config';
import { big } from './media-seq-fixtures';
import { guidedSnapshot } from './media-guided-helpers';

const at = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const N = 6, LAYERS = 4, S = 8, H = 9.6, PLATE = 3.2;
const rim = (x: number, z: number) => x === 0 || z === 0 || x === N - 1 || z === N - 1;
/**
 * 속이 찬 상자: 바닥 판 → 둘레 벽(1 x 1 브릭 4층) → 안쪽 기둥(4 x 4, 4층) → 뚜껑 판.
 * 파일의 단계는 일부러 "겉 먼저": 바닥(1) · 벽 전부(2) · 안(3) · 뚜껑(4). subs = 안쪽을 서브 조립 하나로 묶을지(주인 큐브처럼 벽이 본체, 안이 서브 조립)
 */
function box(subs: boolean): { m: ModelInfo; wall: number[]; inner: number[]; lid: number; fileOrder: number[] } {
  const instances: { id: string; part: number; color: number; step: number; submodel: number | null; transform: number[] }[] = [{ id: 'floor', part: 0, color: 1, step: 1, submodel: null, transform: at(0, 0, 0) }];
  const wall: number[] = [], inner: number[] = [];
  for (const edge of [true, false]) for (let l = 0; l < LAYERS; l++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (rim(x, z) !== edge) continue;
    (edge ? wall : inner).push(instances.length);
    instances.push({ id: `${edge ? 'w' : 'i'}${l}-${x}-${z}`, part: 1, color: edge ? 2 : 3, step: edge ? 2 : 3, submodel: edge || !subs ? null : 1, transform: at(x * S, PLATE + l * H, z * S) });
  }
  const lid = instances.length;
  instances.push({ id: 'lid', part: 0, color: 4, step: 4, submodel: null, transform: at(0, PLATE + LAYERS * H, 0) });
  const m = modelInfoOf({ min: [0, 0, 0], max: [N * S, 2 * PLATE + LAYERS * H, N * S] }, instances, { parts: [{ designation: 'plate', name: 'Plate 6 x 6', box: [0, 0, 0, N * S, PLATE, N * S] }, { designation: '3005', name: 'Brick 1 x 1', box: [0, 0, 0, S, H, S] }] });
  return { m, wall, inner, lid, fileOrder: instances.map((_, i) => i) };
}
const orderOf = (m: ModelInfo) => guidedOrder(m, assemblyZones(m)).seq.map((p) => p.idx);
/** 순서대로 놓을 때, 놓는 순간 열린 방위가 limit 이하인 부품의 수 (놓인 부품만 가려요) */
function closedArrivals(m: ModelInfo, order: readonly number[], limit: number): number {
  const t = shadeTable(m)!; const placed = new Set<number>(); let n = 0;
  const by = new Map<number, [number, number][]>(); t.shades.forEach((row, p) => { for (const [q, bits] of row) (by.get(q) ?? by.set(q, []).get(q)!).push([p, bits]); });
  for (const i of order) {
    let bits = 0; for (const [p, b] of by.get(i) ?? []) if (placed.has(p)) bits |= b;
    if (openCount(bits, t.azimuths) <= limit) n++;
    placed.add(i);
  }
  return n;
}

describe('보이는 조립: 가림 표와 구덩이', () => {
  const { m, wall, inner, lid, fileOrder } = box(false);
  it('가림 표: 방위 8개 · 높은 벽은 낮은 안쪽 부품을 가리고, 같은 높이의 이웃은 가리지 않는다', () => {
    const t = shadeTable(m)!; expect(t.azimuths).toBe(G.visible.azimuths);
    const low = inner[0]!; const same = inner[1]!; const tall = wall[wall.length - 1]!;
    expect(t.shades[same]!.some(([q]) => q === low)).toBe(false);
    expect(t.shades.some((row, p) => wall.includes(p) && row.some(([q]) => q === low))).toBe(true);
    expect(t.shades[low]!.some(([q]) => q === tall)).toBe(false); // 가리는 쪽이 늘 더 높아요 (돌고 돌지 않아요)
    expect(t.roofs[lid]!.length).toBeGreaterThan(0); // 뚜껑은 아래 부품의 지붕
  });
  it('파일 순서(겉 먼저)는 구덩이를 만들고, 새 순서는 하나도 만들지 않는다', () => {
    expect(pitEvents(m, fileOrder)).toBeGreaterThan(0);
    const order = orderOf(m); expect([...order].sort((a, b) => a - b)).toEqual(fileOrder);
    expect(pitEvents(m, order)).toBe(0);
  });
  it.each([['본체 하나', false], ['안쪽이 서브 조립', true]])('%s: 둘러싸인 자리로 들어가는 부품이 없고, 뚜껑이 마지막이다', (_, subs) => {
    const b = box(subs as boolean); const order = orderOf(b.m);
    // 본체 하나든, 안쪽이 서브 조립 하나(64부품 — 덩어리로 붙이기에는 너무 커서 부품마다 끊어요)든 벽과 안이 층층이 같이 올라가서 모두 6방위 이상 열린 채 들어와요
    expect(closedArrivals(b.m, order, G.visible.minOpen - 1)).toBe(0); expect(pitEvents(b.m, order)).toBe(0);
    expect(closedArrivals(b.m, b.fileOrder, C.enclosed.maxOpen)).toBeGreaterThan(b.inner.length / 2); // 겉 먼저 순서에서는 안쪽의 절반 넘게 닫힌 자리로 들어가요
    expect(order[order.length - 1]).toBe(b.lid);
    const o = guidedOrder(b.m, assemblyZones(b.m)); expect(o.unsupported).toBe(0);
  });
  it('결정적이다: 같은 모델은 같은 순서', () => { expect(orderOf(box(true).m)).toEqual(orderOf(box(true).m)); });
});

describe('보이는 조립: 지표 M18 · M19', () => {
  it.each([['본체 하나', false], ['안쪽이 서브 조립', true]])('%s 상자: 가려진 채 도착하는 부품 · 둘러싸인 자리에 들어가는 부품이 한도 안이다', (_, subs) => {
    const { m } = box(subs as boolean);
    const { report } = measureSnapshot(guidedSnapshot(m), m, 'm', { zoneOf: assemblyZones(m).zoneOf });
    const r = Object.fromEntries(report.metrics.map((x) => [x.id, x]));
    expect(r.M18!.pass, r.M18!.summary).toBe(true); expect(r.M19!.pass, r.M19!.summary).toBe(true);
    expect(r.M19!.values.enclosedFrac!).toBe(0);
    expect(r.M1!.pass, r.M1!.summary).toBe(true); expect(r.M4!.pass, r.M4!.summary).toBe(true);
  }, 60_000);
});

describe('보이는 조립: 계획 시간', () => {
  it('5000부품 모델의 구역 · 순서 계획이 4초 안에 끝난다', () => {
    const m = big(); const t0 = performance.now(); const z = assemblyZones(m); const o = guidedOrder(m, z); const ms = performance.now() - t0;
    expect(o.seq).toHaveLength(m.instances.length); expect(ms).toBeLessThan(4000);
  });
});
