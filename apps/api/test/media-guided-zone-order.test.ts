// Guided의 구역 순서 (Z4): 구역 → 블록 → 판 한 장 높이의 층 → 방금 놓은 부품에서 가까운 것. 받침이 늘 이기고, 구역이 하나인 모델은 순서가 그대로예요. DB 없음.
import { describe, expect, it } from 'vitest';
import { copyPlacements as copyGroups } from '../src/lib/media-scene/assembly-sequence/sequential';
import { buildSequence, type SequenceInput } from '../src/lib/media-scene/assembly-sequence';
import { guidedOrder } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { car, cube, ginger, grid } from './media-seq-fixtures';

const zoned = (m: ModelInfo) => { const zones = assemblyZones(m); return { zones, o: guidedOrder(m, zones) }; };
/** 부품(model.instances의 칸)마다 블록 번호 */
const blockTable = (m: ModelInfo) => { const t: number[] = []; assemblyZones(m).zones.flatMap((z) => z.blocks).forEach((b, i) => { for (const k of b) t[k] = i; }); return t; };
/** 같은 값이 이어지는 구간 수 */
const runs = (a: readonly number[]) => a.filter((v, i) => !i || v !== a[i - 1]).length;

const MANY: [string, () => ModelInfo][] = [['cube', cube], ['ginger', () => ginger()], ['ginger (no steps)', () => ginger({ steps: 'zero' })]];

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 바닥판 하나 위에 똑같은 서브 조립(1 × 1 브릭 기둥들) count벌. 단계 번호는 벌마다 같아요 (LDraw의 같은 서브파일처럼) */
function copiesOnBase(size: number, count: number, columns: number): ModelInfo {
  const width = 8 * columns + 8;
  const instances = [{ id: 'base', part: 0, color: 1, step: 1, submodel: null as number | null, transform: at(0, 0, 0) }];
  for (let c = 0; c < count; c++) for (let i = 0; i < size; i++) {
    const layer = Math.floor(i / columns);
    instances.push({ id: `c${c}-${i}`, part: 1, color: 2 + (i % 3), step: 2 + layer, submodel: c + 1, transform: at(c * width + (i % columns) * 8, 3.2 + layer * 9.6, 0) });
  }
  return modelInfoOf({ min: [0, 0, 0], max: [count * width, 3.2 + Math.ceil(size / columns) * 9.6, 8] }, instances, { parts: [{ designation: 'base', name: 'Plate 1 x 90', box: [0, 0, 0, count * width, 3.2, 8] }, { designation: '3005', name: 'Brick 1 x 1', box: [0, 0, 0, 8, 9.6, 8] }] });
}
/** 똑같은 서브 조립 묶음마다 배치별 "놓는 차례" — 배치 안에서 (부품, 색, 모델 순서)로 매긴 자리 번호를 놓인 차례대로 */
function copyOrders(m: ModelInfo, seq: readonly { idx: number }[]) {
  const subs = new Map<number, number[]>(); m.instances.forEach((i, k) => { if (i.submodel != null) (subs.get(i.submodel) ?? subs.set(i.submodel, []).get(i.submodel)!).push(k); });
  const kind = (k: number) => `${m.instances[k]!.part}/${m.instances[k]!.color}`;
  const groups = new Map<string, number[]>();
  for (const [s, ks] of subs) if (ks.length >= 3) { const key = ks.map(kind).sort().join(' '); (groups.get(key) ?? groups.set(key, []).get(key)!).push(s); }
  const pos = new Map(seq.map((p, i) => [p.idx, i]));
  return [...groups.values()].filter((g) => g.length >= 2).map((g) => g.map((s) => {
    const ks = subs.get(s)!; const slot = new Map([...ks].sort((a, b) => (kind(a) < kind(b) ? -1 : kind(a) > kind(b) ? 1 : a - b)).map((k, i) => [k, i]));
    const order = [...ks].sort((a, b) => pos.get(a)! - pos.get(b)!);
    return { s, span: pos.get(order[order.length - 1]!)! - pos.get(order[0]!)! + 1, size: ks.length, slots: order.map((k) => slot.get(k)!).join(','), kinds: order.map(kind).join(',') };
  }));
}

describe('guided: 똑같은 서브 조립', () => {
  // 가장 큰 복사본이 본체로 잡히거나(54 × 4 · 45 × 6), 목표 크기의 1.5배를 넘어도(96 × 3) 단계별로 섞이지 않아요. 30 × 1 벌 묶음(10 × 3)은 구역 하나짜리 모델
  it.each([[96, 3, 4], [54, 4, 6], [45, 6, 5], [10, 3, 2]])('%i부품 × %i벌: 한 벌씩 끝내고 차례가 같다', (size, count, columns) => {
    const m = copiesOnBase(size, count, columns); const { o } = zoned(m);
    const groups = copyOrders(m, o.seq); expect(groups).toHaveLength(1); expect(groups[0]).toHaveLength(count);
    for (const c of groups[0]!) expect(c.span, `copy ${c.s}`).toBe(c.size);
    expect(new Set(groups[0]!.map((c) => c.slots)).size).toBe(1);
  });
  it.each([['켬', true], ['끔', false]])('Gingerbread(본체 합치기 %s): 복사본 묶음마다 한 벌씩 끝내고 차례가 같다', (_, mergeBodyBlocks) => {
    const m = ginger(); const groups = copyOrders(m, guidedOrder(m, assemblyZones(m), { mergeBodyBlocks }).seq); expect(groups.length).toBeGreaterThanOrEqual(3);
    // 차례는 (부품, 색)의 순서로 견줘요 — 한 벌 안에 좌우로 똑같은 부품 둘은 돌려 놓인 배치에서 모델 순서가 서로 바뀌어도 같은 자리예요 (자리는 모양으로 맞춰요)
    for (const g of groups) { for (const c of g) expect(c.span, `copy ${c.s}`).toBe(c.size); expect(new Set(g.map((c) => c.kinds)).size, g.map((c) => c.s).join(' ')).toBe(1); }
  });
});

describe('guided: 구역 순서', () => {
  it('구역이 하나인 모델(차 · 작은 격자)은 구역표를 주지 않은 순서와 똑같다', () => {
    for (const m of [car(), grid(10, { footprint: 2 })]) {
      expect(assemblyZones(m).zones).toHaveLength(1);
      expect(zoned(m).o).toEqual(guidedOrder(m));
    }
  });
  it.each(MANY)('%s: 모든 부품이 한 번씩 · 받침 없이 놓는 것은 센 것뿐', (_, make) => {
    const m = make(); const { o } = zoned(m); const g = o.graph!;
    expect(o.seq.map((p) => p.idx).sort((a, b) => a - b)).toEqual(m.instances.map((_, i) => i));
    const placed = new Set<number>(); let bare = 0;
    for (const p of o.seq) { if (!(g.floor[p.idx] === 1 || g.adj[p.idx]!.some((n) => placed.has(n)))) bare++; placed.add(p.idx); }
    expect(bare).toBe(o.unsupported); expect(bare).toBeLessThan(m.instances.length * 0.01);
  });
  it.each(MANY)('%s: 한 번에 한 구역 — 앞 구역으로 돌아가는 것은 마무리뿐(3% 이하)', (_, make) => {
    const m = make(); const { zones, o } = zoned(m); expect(zones.zones.length).toBeGreaterThan(1);
    expect(o.zone).toEqual(o.seq.map((p) => zones.zoneOf[p.idx]));
    let top = 0, late = 0; for (const z of o.zone!) { if (z < top) late++; else top = z; }
    expect(late).toBeLessThanOrEqual(m.instances.length * 0.03);
  });
  it('Gingerbread: 똑같은 덩어리는 한 벌씩 끝난다 (그 밖의 서브 조립 · 본체의 단계는 구덩이를 만들면 끊긴다)', () => {
    const m = ginger(); const { o } = zoned(m);
    // 2026-12-24 조립 순서 재설계: 파일 서브 조립 · 본체는 구덩이를 만들면 끊겨요 — 끊기지 않는 것은 똑같은 덩어리의 한 벌 (아래)
    // 14부품 덩어리(house-step36)의 세 배치가 번갈아 섞이지 않는다
    const count = new Map<number, number>(); for (const i of m.instances) count.set(i.submodel!, (count.get(i.submodel!) ?? 0) + 1);
    const same = copyGroups(m); const copies = [...count].filter(([s, n]) => n === 14 && same.has(s)).map(([s]) => s);
    expect(copies.length).toBeGreaterThanOrEqual(3);
    for (const s of copies) { const at = o.seq.flatMap((p, k) => (p.inst.submodel === s ? [k] : [])); expect(at[at.length - 1]! - at[0]!).toBe(at.length - 1); }
  });
  it('본체 합치기 설정: 단계나 서브 조립이 없는 모델은 켜나 끄나 같다', () => {
    for (const m of [cube(), ginger({ steps: 'zero' }), ginger({ steps: 'none' })]) {
      const zones = assemblyZones(m); expect(guidedOrder(m, zones, { mergeBodyBlocks: true })).toEqual(guidedOrder(m, zones, { mergeBodyBlocks: false }));
    }
  });
  it('본체 합치기 설정: 끄면 구역표의 블록(단계 · 서브 조립) 그대로, 켜면 구역마다 본체가 한 블록', () => {
    const m = ginger(); const zones = assemblyZones(m);
    const count = (on: boolean) => new Set(guidedOrder(m, zones, { mergeBodyBlocks: on }).block).size;
    const size = new Map<number, number>(); for (const i of m.instances) size.set(i.submodel!, (size.get(i.submodel!) ?? 0) + 1);
    const subs = zones.zones.flatMap((z) => z.blocks).filter((b) => size.get(m.instances[b[0]!]!.submodel!) === b.length).length;
    expect(count(false)).toBe(zones.zones.flatMap((z) => z.blocks).length);
    expect(count(true)).toBeLessThanOrEqual(subs + zones.zones.length); expect(count(true)).toBeGreaterThanOrEqual(subs);
  });
  it.each(MANY)('%s: 대칭 쌍은 블록을, 묶음은 구역을 넘지 않는다', (_, make) => {
    const m = make(); const { zones } = zoned(m); const block = blockTable(m); const at = new Map(m.instances.map((i, k) => [i.id, k]));
    const input: SequenceInput = { model: m, fps: 30, frames: 60 * 30, seed: 42, idPrefix: 'g', endView: heroEndView(null) };
    for (const t of buildSequence('guided', input).tracks) {
      const ks = t.targetIds.map((id) => at.get(id)!);
      expect(new Set(ks.map((k) => zones.zoneOf[k])).size).toBe(1);
      if (ks.length === 2 && !t.stagger) expect(block[ks[0]!]).toBe(block[ks[1]!]);
    }
  });
});
