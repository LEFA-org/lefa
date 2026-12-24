// Guided의 구역 순서 (Z4): 구역 → 블록 → 판 한 장 높이의 층 → 방금 놓은 부품에서 가까운 것. 받침이 늘 이기고, 구역이 하나인 모델은 순서가 그대로예요. DB 없음.
import { describe, expect, it } from 'vitest';
import { buildSequence, type SequenceInput } from '../src/lib/media-scene/assembly-sequence';
import { guidedOrder } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';
import type { ModelInfo } from '../src/lib/media-scene';
import { car, cube, ginger, grid } from './media-seq-fixtures';

const zoned = (m: ModelInfo) => { const zones = assemblyZones(m); return { zones, o: guidedOrder(m, zones) }; };
/** 부품(model.instances의 칸)마다 블록 번호 */
const blockTable = (m: ModelInfo) => { const t: number[] = []; assemblyZones(m).zones.flatMap((z) => z.blocks).forEach((b, i) => { for (const k of b) t[k] = i; }); return t; };
/** 같은 값이 이어지는 구간 수 */
const runs = (a: readonly number[]) => a.filter((v, i) => !i || v !== a[i - 1]).length;

const MANY: [string, () => ModelInfo][] = [['cube', cube], ['ginger', () => ginger()], ['ginger (no steps)', () => ginger({ steps: 'zero' })]];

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
  it('Gingerbread: 블록(서브 조립 배치 · 본체의 단계)은 끊기지 않는다 — 똑같은 덩어리는 한 벌씩 끝난다', () => {
    const m = ginger(); const { o } = zoned(m);
    expect(runs(o.block!)).toBe(new Set(o.block).size);
    // 14부품 덩어리(house-step36)의 세 배치가 번갈아 섞이지 않는다
    const count = new Map<number, number>(); for (const i of m.instances) count.set(i.submodel!, (count.get(i.submodel!) ?? 0) + 1);
    const copies = [...count].filter(([, n]) => n === 14).map(([s]) => s);
    expect(copies.length).toBeGreaterThanOrEqual(3);
    for (const s of copies) { const at = o.seq.flatMap((p, k) => (p.inst.submodel === s ? [k] : [])); expect(at[at.length - 1]! - at[0]!).toBe(at.length - 1); }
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
