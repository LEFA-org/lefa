// 안쪽부터 조립 (2026-12-25 주인 결정 "밖에서부터 벽이 세워지고 그 안에 채워지잖아 — 뚫고 들어가면 안 돼"):
// 부품을 둘러싼 벽 · 판 · 패널(enclosure.ts)보다 늦게 놓인 부품이 없어야 한다. 주인의 큐브(Rubik 큐브형 178부품)와 합성 큐브 · Gingerbread로 잰다.
// DB 없음 · 렌더 없음. 실제 형상 관통(M20)은 pnpm assembly:compare --mesh (GLB가 있는 패키지)로 본다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { measureSnapshot } from '../src/lib/media-scene/assembly-metrics';
import { enclosureOf } from '../src/lib/media-scene/enclosure';
import { guidedOrder } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { planGroups, recommendGroups } from '../src/lib/media-scene/assembly-sequence/groups';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { cube, ginger } from './media-seq-fixtures';
import { guidedSnapshot } from './media-guided-helpers';

/** 주인의 큐브 (litor-pack 출력에서 뽑은 부품 · 상자 · 서브모델 · 연결): 바깥 판 4장 + 판 앞 타일 / 기둥 링 / 그 안의 판 12장 + 가운데 기둥 */
const ownerCube = (): ModelInfo => {
  const j = JSON.parse(readFileSync(new URL('./fixtures/owner-cube-model.json', import.meta.url), 'utf8')) as { bounds: never; instances: never; opts: never };
  return modelInfoOf(j.bounds, j.instances, j.opts);
};

/** 자기를 둘러싼 벽(enclosure.walls)보다 늦게 놓인 부품 수 — 순서의 앞에서부터 센다 */
function lateParts(model: ModelInfo, idxs: readonly number[]): number {
  const enc = enclosureOf(model)!; const at = new Map(idxs.map((k, r) => [k, r])); let late = 0;
  for (const i of idxs) if (enc.walls[i]!.some((j) => at.has(j) && at.get(j)! < at.get(i)!)) late++;
  return late;
}
const orderOf = (m: ModelInfo) => guidedOrder(m, assemblyZones(m)).seq.map((p) => p.idx);

describe('안쪽부터: 벽보다 늦게 놓이는 부품', () => {
  it('주인의 큐브: 겉(depth 0) · 링(1) · 안쪽 판(2)을 가르고, 모든 부품이 둘러싼 벽보다 먼저 놓인다', () => {
    const m = ownerCube(); const enc = enclosureOf(m)!; expect(enc).not.toBeNull();
    const depths = new Set(enc.depth); expect(depths.has(0) && depths.has(1) && depths.has(2)).toBe(true);
    expect(enc.walls.reduce((n, w) => n + w.length, 0)).toBeGreaterThan(300);
    expect(lateParts(m, orderOf(m))).toBe(0);
  });
  it('주인의 큐브: 겉부터 놓는 순서(겉 → 안)는 벽보다 늦게 놓이는 부품이 많다 — 지표가 이 일을 잡는다', () => {
    const m = ownerCube(); const enc = enclosureOf(m)!; const outsideFirst = orderOf(m).sort((a, b) => enc.depth[a]! - enc.depth[b]!);
    expect(lateParts(m, outsideFirst)).toBeGreaterThan(40);
  });
  it('주인의 큐브: 추천 덩어리를 그대로 저장해도 안쪽 덩어리가 겉 덩어리보다 먼저다 (벽이 든 덩어리가 앞서지 않는다)', () => {
    const m = ownerCube(); const groups = recommendGroups(m); expect(groups.length).toBeGreaterThanOrEqual(3);
    const plan = planGroups(m, groups)!; expect(lateParts(m, plan.order.seq.map((p) => p.idx))).toBe(0);
    const enc = enclosureOf(m)!; const grp = new Map<number, number>(); plan.order.seq.forEach((p, i) => grp.set(p.idx, plan.of[i]!));
    for (let i = 0; i < m.instances.length; i++) for (const j of enc.walls[i]!) expect(grp.get(j)!, `#${j} (벽) ← #${i}`).toBeGreaterThanOrEqual(grp.get(i)!);
  });
  it('주인의 큐브: 영상 지표 M21(안쪽부터)이 0 · 관통 0', () => {
    const m = ownerCube(); const { report } = measureSnapshot(guidedSnapshot(m), m, 'm', { zoneOf: assemblyZones(m).zoneOf });
    const r = Object.fromEntries(report.metrics.map((x) => [x.id, x])); expect(r.M21!.values.lateParts, r.M21!.summary).toBe(0); expect(r.M21!.pass).toBe(true); expect(r.M1!.pass, r.M1!.summary).toBe(true);
  });
  it('합성 큐브(178부품 격자): 벽보다 늦게 놓이는 부품 0 (순서를 넣기 전에는 37개)', () => {
    const m = cube(); expect(lateParts(m, orderOf(m))).toBe(0);
  });
  it.each([['단계 있음', () => ginger()], ['단계 없음', () => ginger({ steps: 'zero' })]] as const)('Gingerbread(%s): 벽보다 늦게 놓이는 부품이 순서를 넣기 전(390 · 400개)보다 줄었다', (_, make) => {
    const m = make(); const late = lateParts(m, orderOf(m)); expect(late).toBeLessThan(300); expect(late / m.instances.length).toBeLessThan(0.2);
  }, 30_000);
});
