// 안쪽부터 · 뚫지 않기 (2026-12-25 주인 결정): 옆 스터드 브릭이 이미 선 겉 판을 뚫고 내려오지 않는다 (꽂힘 순서 · 지표 M20), 가림 비율이 높은 안쪽 부품이 먼저 온다 (지표 M21).
// 상자 지표 M1은 스터드 높이(1.6mm)의 겹침을 못 본다 — 상자를 1mm씩 줄여 재고 부피의 2%가 넘어야 세기 때문. 그래서 실제 형상(여기서는 상자로 만든 속)으로 재는 M20을 따로 둔다.
import { describe, expect, it } from 'vitest';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { measureSnapshot, solidFromBox, solidsFromBoxes, type MeshHit } from '../src/lib/media-scene/assembly-metrics';
import { plugAllows, plugDir, plugsOf, worldBoxesOf } from '../src/lib/media-scene/approach';
import { guidedOrder, plugOrder, plugViolations } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { insideBand, occlusionOf } from '../src/lib/media-scene/occlusion';
import { GUIDED_CONFIG as G } from '../src/lib/media-assembly-guided-config';
import { guidedSnapshot } from './media-guided-helpers';

const at = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const N = 4, S = 8, H = 9.6, PLATE = 3.2, STUD = 1.6;
/**
 * 주인 큐브를 줄인 모델: 바닥 판(스터드 없음) → 브릭 두 층(4 x 4, 상자에 윗면 스터드 1.6mm가 들어 있다) → 맨 위 층(서브 조립 "뚜껑" — x 양 끝 줄은 옆 스터드 브릭, 스터드가 바깥으로 1.6mm 나온다) → 양옆에 선 겉 판(옆 스터드에 꽂힌다).
 * 파일의 단계는 일부러 "겉 판이 뚜껑보다 먼저"(2 → 3): 그 순서대로면 뚜껑의 옆 스터드가 이미 선 겉 판을 뚫고 내려온다
 */
function sideStudBox(): { m: ModelInfo; studs: number[]; faces: number[]; core: number[]; fileOrder: number[] } {
  const instances: { id: string; part: number; color: number; step: number; submodel: number | null; transform: number[] }[] = [{ id: 'floor', part: 0, color: 1, step: 1, submodel: null, transform: at(0, 0, 0) }];
  const studs: number[] = [], faces: number[] = [], core: number[] = [];
  for (let l = 0; l < 2; l++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (x > 0 && x < N - 1 && z > 0 && z < N - 1) core.push(instances.length);
    instances.push({ id: `b${l}-${x}-${z}`, part: 1, color: 2, step: 1, submodel: null, transform: at(x * S, PLATE + l * H, z * S) });
  }
  for (const x of [-PLATE, N * S]) { faces.push(instances.length); instances.push({ id: `face${x}`, part: 4, color: 4, step: 2, submodel: null, transform: at(x, PLATE, 0) }); }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const part = x === 0 ? 2 : x === N - 1 ? 3 : 1; if (part !== 1) studs.push(instances.length);
    instances.push({ id: `lid-${x}-${z}`, part, color: 3, step: 3, submodel: 1, transform: at(x * S, PLATE + 2 * H, z * S) });
  }
  const m = modelInfoOf({ min: [-PLATE, 0, 0], max: [N * S + PLATE, PLATE + 3 * H + STUD, N * S] }, instances, {
    parts: [
      { designation: 'floor', name: 'Plate 4 x 5', box: [-PLATE, 0, 0, N * S + PLATE, PLATE, N * S] }, { designation: '3005', name: 'Brick 1 x 1', box: [0, 0, 0, S, H + STUD, S] },
      { designation: '87087a', name: 'Brick 1 x 1 with Stud on 1 Side', box: [-STUD, 0, 0, S, H + STUD, S] }, { designation: '87087b', name: 'Brick 1 x 1 with Stud on 1 Side', box: [0, 0, 0, S + STUD, H + STUD, S] },
      { designation: 'face', name: 'Plate 4 x 4', box: [0, 0, 0, PLATE, 3 * H, N * S] },
    ],
    submodels: [{ name: 'lid', parent: null }],
  } as never);
  return { m, studs, faces, core, fileOrder: instances.map((_, i) => i) };
}
const orderOf = (m: ModelInfo) => guidedOrder(m, assemblyZones(m)).seq.map((p) => p.idx);

describe('뚫지 않기: 꽂힌 쌍과 꽂힘 순서', () => {
  it('꽂힌 쌍: 옆 스터드 브릭과 겉 판은 x축으로 꽂혀 있고, 나란히 앉은 브릭끼리는 꽂혀 있지 않다', () => {
    const { m, studs, faces } = sideStudBox(); const plugs = plugsOf(worldBoxesOf(m)!);
    for (const s of studs) { const face = faces.find((f) => plugs.of[s]?.has(f)); expect(face, `stud brick ${s}`).toBeDefined(); expect(plugs.of[s]!.get(face!)! >> 1).toBe(0); }
    const plain = m.instances.findIndex((i) => i.id === 'b0-1-1'); const side = m.instances.findIndex((i) => i.id === 'b0-2-1');
    expect(plugs.of[plain]?.has(side) ?? false).toBe(false);
  });
  it('꽂힌 쪽으로만 빠진다: 이웃에서 멀어지는 축 방향은 되고, 비스듬하거나 반대인 방향은 안 된다', () => {
    for (const code of [0, 1, 2, 3, 4, 5]) {
      const d = plugDir(code); expect(plugAllows(code, d[0], d[1], d[2])).toBe(true); expect(plugAllows(code, -d[0], -d[1], -d[2])).toBe(false);
      const skew = [d[0] + 0.3 * d[1], d[1] + 0.3 * d[2], d[2] + 0.3 * d[0]]; const len = Math.hypot(skew[0]!, skew[1]!, skew[2]!);
      expect(plugAllows(code, skew[0]! / len, skew[1]! / len, skew[2]! / len)).toBe(false);
    }
  });
  it('파일 순서(겉 판 먼저)는 옆 스터드 브릭이 뚫고 들어와야 하고, 새 순서는 옆 스터드 브릭을 겉 판보다 먼저 놓는다', () => {
    const { m, studs, faces, fileOrder } = sideStudBox();
    expect(plugViolations(m, fileOrder)).toBeGreaterThan(0);
    const order = orderOf(m); const pos = new Map(order.map((i, k) => [i, k]));
    expect(plugViolations(m, order)).toBe(0);
    // 겉 판마다 그 판에 꽂히는 옆 스터드 브릭(N개)이 모두 그 판보다 먼저다 (판 둘이 서로 다른 쪽이라 다른 쪽 판 · 브릭의 앞뒤는 정하지 않아요 — 안쪽부터 규칙은 바깥 판을 그 판이 두른 안쪽 뒤로 보내요)
    const po = plugOrder(m)!;
    for (const f of faces) { const own = po.before[f]!.filter((q) => studs.includes(q)); expect(own.length).toBe(N); expect(Math.max(...own.map((q) => pos.get(q)!)), `face ${f}`).toBeLessThan(pos.get(f)!); }
  });
  it('결정적이다: 같은 모델은 같은 순서', () => { expect(orderOf(sideStudBox().m)).toEqual(orderOf(sideStudBox().m)); });
});

describe('안쪽부터: 가림 비율', () => {
  it('안쪽 기둥은 겉 판보다 많이 가려지고, 맨 위 층은 위가 트여 덜 가려진다', () => {
    const { m, core, faces, studs } = sideStudBox(); const o = occlusionOf(m)!;
    expect(o.rays).toBe(G.inside.azimuths * G.inside.elevationsDeg.length + 1);
    const mean = (xs: number[]) => xs.reduce((n, i) => n + o.occ[i]!, 0) / xs.length;
    expect(mean(core)).toBeGreaterThan(mean(faces)); expect(mean(core)).toBeGreaterThan(mean(studs));
    expect(insideBand(1)).toBe(G.inside.bands - 1); expect(insideBand(0)).toBe(0);
    for (const i of core) expect(insideBand(o.occ[i]!)).toBeGreaterThanOrEqual(insideBand(o.occ[faces[0]!]!));
  });
  it('가리는 부품 목록: 안쪽 기둥을 가리는 부품에 겉 판이 들어 있다', () => {
    const { m, core, faces } = sideStudBox(); const o = occlusionOf(m, true)!;
    expect(core.some((i) => o.by![i]!.some((q) => faces.includes(q)))).toBe(true);
  });
});

describe('뚫지 않기 · 안쪽부터: 지표 M20 · M21', () => {
  it('속: 상자에서 만든 속은 겉 한 겹을 깎아 낸 부피다', () => {
    const s = solidFromBox([0, 0, 0, 8, 9.6, 8])!; let n = 0; for (const v of s.core) n += v;
    const mm3 = n * s.res ** 3; expect(mm3).toBeGreaterThan(0.5 * 8 * 9.6 * 8); expect(mm3).toBeLessThan(8 * 9.6 * 8);
  });
  it('옆 스터드 상자: 옆 스터드 브릭과 겉 판이 서로의 속을 지나가지 않고(M20의 맞은 쌍), 상자 관통(M1) · 제자리 등장(M2)도 없다', () => {
    const { m, studs, faces } = sideStudBox();
    const { report } = measureSnapshot(guidedSnapshot(m), m, 'm', { zoneOf: assemblyZones(m).zoneOf, solids: solidsFromBoxes(m) });
    const r = Object.fromEntries(report.metrics.map((x) => [x.id, x]));
    expect(report.metrics.at(-1)!.id).toBe('M20'); expect(r.M20!.values.moved!).toBeGreaterThan(0);
    const hits = (r.M20 as unknown as { hits: MeshHit[] }).hits;
    const lidFace = hits.filter((h) => (studs.includes(h.k) && faces.includes(h.q)) || (faces.includes(h.k) && studs.includes(h.q)));
    expect(lidFace, JSON.stringify(lidFace)).toEqual([]);
    expect(r.M1!.pass, r.M1!.summary).toBe(true); expect(r.M2!.values.inPlaceFrac ?? 0).toBe(0);
    expect(r.M21, 'M21 is reported').toBeDefined(); expect(r.M21!.values.pairs!).toBeGreaterThan(0);
  }, 60_000);
});
