// Photo Mode 구도 추천 · 렌즈 · 접사 (lib/photo/photo-compose · photo-frame): 순수, DB 없음
// 잘림 검사는 구현과 따로 쓴 투영으로 한다 (카메라 앞 거리 z, 오른쪽 · 위 성분 / (z · tan)).
import { describe, expect, it } from 'vitest';
import type { Bounds, Vec3 } from '../src/lib/media-scene';
import {
  PHOTO_CONFIG, PHOTO_COMPOSITIONS, applyLens, frameAll, lensFov, lensOf, recenterOn, resolveFront, suggestCloseUp, suggestCompositions, type ShotCamera,
} from '../src/lib/photo';

// 실제 샘플 모델 상자 (test/fixtures/assembly-samples.json) + 극단 비율
const BOXES: Record<string, Bounds> = {
  car: { min: [-18, 0, -43.2], max: [18, 49.6, 43.2] },
  ginger: { min: [-176, 0, -246.1], max: [136, 210.7, -3.6] },
  voltron: { min: [-82, 0.9, -117.7], max: [252, 473.6, 163.2] },
  longTrain: { min: [-1000, 0, -20], max: [1000, 40, 20] },
  tallTower: { min: [-60, 0, -60], max: [60, 900, 60] },
  flatPlate: { min: [-320, 0, -160], max: [320, 9.6, 160] },
  cube: { min: [-10, 0, -10], max: [10, 20, 10] },
};
const RATIOS: Record<string, number> = { '1:1': 1, '4:5': 0.8, '16:9': 16 / 9, '9:16': 9 / 16, wideView: 2.4, tallView: 0.45 };
const corners = (b: Bounds): Vec3[] => { const o: Vec3[] = []; for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) o.push([x, y, z]); return o; };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cr = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
/** 가장 좁은 변 여백 (프레임 변의 비율). 카메라 뒤에 점이 있으면 -1 */
function minMargin(cam: ShotCamera, ratio: number, pts: Vec3[]): number {
  const f = unit(sub(cam.target, cam.position)); let r = cr(f, [0, 1, 0]); r = Math.hypot(...r) < 1e-6 ? [1, 0, 0] : unit(r); const u = cr(r, f);
  let m = Infinity;
  for (const p of pts) {
    const v = sub(p, cam.position); const z = dot(v, f);
    let x: number, y: number;
    if (cam.projection.kind === 'perspective') { if (z <= 0) return -1; const tv = Math.tan((cam.projection.fovDeg * Math.PI) / 360); x = dot(v, r) / z / (tv * ratio); y = dot(v, u) / z / tv; }
    else { x = dot(v, r) / ((cam.projection.height * ratio) / 2); y = dot(v, u) / (cam.projection.height / 2); }
    m = Math.min(m, (1 - Math.abs(x)) / 2, (1 - Math.abs(y)) / 2);
  }
  return m;
}
const at = (b: Bounds, az: number, el: number, dist: number): { position: Vec3; target: Vec3 } => {
  const c: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return { target: c, position: [c[0] + dist * Math.cos(e) * Math.sin(a), c[1] + dist * Math.sin(e), c[2] + dist * Math.cos(e) * Math.cos(a)] };
};

describe('추천 구도: 어떤 모델 · 화면비에서도 잘리지 않는다 (T01 성격)', () => {
  for (const [name, b] of Object.entries(BOXES)) for (const [rn, ratio] of Object.entries(RATIOS)) {
    it(`${name} · ${rn}: 6개 후보 모두 각 변 5% 이상 여백`, () => {
      const s = suggestCompositions({ bounds: b, ratio, current: at(b, 70, 20, 4 * Math.max(...sub(b.max, b.min))), upTo: 'all' });
      expect(s.items).toHaveLength(6);
      expect(s.items.map((i) => i.id).sort()).toEqual([...PHOTO_COMPOSITIONS].sort());
      for (const it2 of s.items) {
        const m = minMargin(it2.camera, ratio, corners(b));
        expect(m, `${it2.id}`).toBeGreaterThanOrEqual(PHOTO_CONFIG.compose.minMargin - 1e-6);
        expect(it2.margin).toBeGreaterThanOrEqual(PHOTO_CONFIG.compose.minMargin - 1e-6);
        expect(it2.camera.rollDeg).toBe(0);
        expect(it2.camera.projection.kind).toBe(it2.id === 'isometric' ? 'orthographic' : 'perspective');
      }
    });
  }

  it('같은 모델도 화면비에 따라 거리가 다시 계산된다 (세로 프레임은 긴 모델을 더 멀리서)', () => {
    const b = BOXES.longTrain!; const cur = at(b, 70, 20, 3000);
    const dist = (ratio: number) => { const c = suggestCompositions({ bounds: b, ratio, current: cur, frontYawDeg: 90 }).items.find((i) => i.id === 'side')!.camera; return Math.hypot(...sub(c.position, c.target)); };
    expect(dist(9 / 16)).toBeGreaterThan(dist(16 / 9) * 1.5);
  });

  it('처음에는 3개(사선 전경 · 낮은 시점 · 측면), 더보기는 위 · 후면 · 등각', () => {
    const b = BOXES.ginger!; const cur = at(b, 200, 30, 800);
    const first = suggestCompositions({ bounds: b, ratio: 16 / 9, current: cur, frontYawDeg: 0 });
    expect(first.items.map((i) => i.id)).toEqual(['three_quarter', 'low', 'side']);
    expect(first.items.every((i) => i.group === 'initial')).toBe(true);
    const all = suggestCompositions({ bounds: b, ratio: 16 / 9, current: cur, frontYawDeg: 0, upTo: 'all' });
    expect(all.items.slice(3).map((i) => i.id)).toEqual(['top', 'back', 'isometric']); expect(all.items[5]!.group).toBe('more');
  });

  it('현재 시점과 거의 같은 후보는 후순위로 간다 (목록에는 남는다)', () => {
    const b = BOXES.voltron!; const base = suggestCompositions({ bounds: b, ratio: 1, frontYawDeg: 0, current: at(b, 200, 30, 900), upTo: 'all' });
    const tq = base.items.find((i) => i.id === 'three_quarter')!.camera;
    const same = suggestCompositions({ bounds: b, ratio: 1, frontYawDeg: 0, current: { position: tq.position, target: tq.target }, upTo: 'all' });
    expect(same.items.find((i) => i.id === 'three_quarter')!.similarToCurrent).toBe(true);
    expect(same.items.findIndex((i) => i.id === 'three_quarter')).toBeGreaterThanOrEqual(3);
    expect(same.items.slice(0, 3).every((i) => !i.similarToCurrent)).toBe(true);
    expect(same.items).toHaveLength(6);
  });

  it('낮은 시점도 카메라가 바닥 밑으로 내려가지 않는다', () => {
    for (const b of Object.values(BOXES)) {
      const low = suggestCompositions({ bounds: b, ratio: 16 / 9, frontYawDeg: 0, current: at(b, 70, 20, 5000), upTo: 'all' }).items.find((i) => i.id === 'low')!;
      expect(low.camera.position[1]).toBeGreaterThanOrEqual(b.min[1] - 1e-6);
    }
  });

  it('윤곽(hull)이 있으면 그 점들로 맞춘다 (상자보다 좁은 윤곽은 더 가까이)', () => {
    const b = BOXES.flatPlate!; const hull: Vec3[] = [[-100, 0, -50], [100, 0, -50], [100, 9.6, 50], [-100, 9.6, 50]];
    const cur = at(b, 70, 20, 3000);
    const dist = (bb: Bounds) => { const c = suggestCompositions({ bounds: bb, ratio: 16 / 9, frontYawDeg: 0, current: cur }).items[0]!.camera; return Math.hypot(...sub(c.position, c.target)); };
    expect(dist({ ...b, hull })).toBeLessThan(dist(b));
  });

  it('결정적이다 (같은 입력 → 같은 결과)', () => {
    const b = BOXES.car!; const i = { bounds: b, ratio: 4 / 5, current: at(b, 40, 10, 300), upTo: 'all' as const };
    expect(suggestCompositions(i)).toEqual(suggestCompositions(i));
  });
});

describe('정면', () => {
  const view = (az: number, el: number) => at(BOXES.cube!, az, el, 100);
  it('정면 정보가 있으면 그대로', () => { expect(resolveFront({ frontYawDeg: 200, ...view(10, 10) })).toEqual({ yawDeg: -160, source: 'given' }); });
  it('없으면 현재 시선의 수평 방향을 임시 정면으로', () => { const f = resolveFront({ frontYawDeg: null, ...view(70, 25) }); expect(f.source).toBe('view'); expect(f.yawDeg).toBeCloseTo(70, 6); });
  it('수직으로 내려다보면 마지막 유효 방향, 그것도 없으면 모델 기본 축', () => {
    expect(resolveFront({ frontYawDeg: undefined, ...view(70, 88), lastValidYawDeg: 33 })).toEqual({ yawDeg: 33, source: 'last' });
    expect(resolveFront({ frontYawDeg: undefined, ...view(70, -89) })).toEqual({ yawDeg: PHOTO_CONFIG.defaultFrontYawDeg, source: 'default' });
  });
  it('정면을 다시 정하면 후보만 바뀌고 현재 카메라 입력은 건드리지 않는다 (T01)', () => {
    const b = BOXES.longTrain!; const cur = at(b, 90, 5, 3000); const snap = JSON.stringify(cur);
    const a = suggestCompositions({ bounds: b, ratio: 9 / 16, current: cur, upTo: 'all' });
    const re = suggestCompositions({ bounds: b, ratio: 9 / 16, current: cur, frontYawDeg: a.front.yawDeg + 90, upTo: 'all' });
    expect(JSON.stringify(cur)).toBe(snap); expect(re.front.source).toBe('given');
    expect(re.items.find((i) => i.id === 'side')!.camera.position).not.toEqual(a.items.find((i) => i.id === 'side')!.camera.position);
    for (const i of [...a.items, ...re.items]) expect(minMargin(i.camera, 9 / 16, corners(b))).toBeGreaterThanOrEqual(0.05 - 1e-6); // 세로 전경에서도 차체가 잘리지 않는다
  });
});

describe('렌즈 · 전체 보기 · 접사', () => {
  const cam = (b: Bounds, fov = 40): ShotCamera => { const p = at(b, 50, 15, 600); return { ...p, rollDeg: 0, projection: { kind: 'perspective', fovDeg: fov } }; };

  it('렌즈 3종: 중심 피사체의 화면 크기를 유지한다 (d × tan(fov/2) 불변)', () => {
    const c = cam(BOXES.ginger!); const k = (x: ShotCamera) => Math.hypot(...sub(x.position, x.target)) * Math.tan(((x.projection as { fovDeg: number }).fovDeg * Math.PI) / 360);
    for (const l of ['wide', 'standard', 'tele'] as const) {
      const r = applyLens(c, l)!; expect(r.camera.projection).toEqual({ kind: 'perspective', fovDeg: lensFov(l) }); expect(r.lens).toBe(l);
      expect(k(r.camera) / k(c)).toBeCloseTo(1, 3); expect(r.camera.target).toEqual(c.target);
    }
    const wide = applyLens(c, 'wide')!.camera, tele = applyLens(c, 'tele')!.camera;
    expect(Math.hypot(...sub(tele.position, tele.target))).toBeGreaterThan(Math.hypot(...sub(wide.position, wide.target)));
  });
  it('렌즈: 직교에서는 없다, 최소 거리에서 멈춘다', () => {
    expect(applyLens({ ...cam(BOXES.car!), projection: { kind: 'orthographic', height: 100 } }, 'wide')).toBeNull();
    const r = applyLens(cam(BOXES.car!, 20), 'wide', 500)!; expect(r.clamped).toBe(true); expect(Math.hypot(...sub(r.camera.position, r.camera.target))).toBeCloseTo(500, 2);
    expect(lensOf(22)).toBe('tele'); expect(lensOf(65)).toBe('wide');
  });

  it('전체 보기: 현재 방향 · 렌즈를 유지하고 모델 전체를 여백 안에 맞춘다 (롤은 0)', () => {
    const b = BOXES.voltron!; const c = { ...cam(b), rollDeg: 12 }; const f = frameAll(b, c, 16 / 9);
    expect(minMargin(f, 16 / 9, corners(b))).toBeGreaterThanOrEqual(0.05 - 1e-6); expect(f.rollDeg).toBe(0); expect(f.projection).toEqual(c.projection);
    const d0 = unit(sub(c.position, c.target)), d1 = unit(sub(f.position, f.target)); expect(dot(d0, d1)).toBeCloseTo(1, 4);
    const o = frameAll(b, { ...c, projection: { kind: 'orthographic', height: 10 } }, 1); expect(minMargin(o, 1, corners(b))).toBeGreaterThanOrEqual(0.05 - 1e-6);
  });

  it('접사: 부품이 프레임을 채우고 (전체 보기보다 가까이) 방향 · 렌즈는 유지, 너무 붙지 않는다', () => {
    const b = BOXES.voltron!; const c = cam(b); const part: Bounds = { min: [20, 100, -10], max: [40, 120, 10] };
    const f = suggestCloseUp(part, c, 16 / 9);
    expect(minMargin(f, 16 / 9, corners(part))).toBeGreaterThanOrEqual((1 - PHOTO_CONFIG.closeUp.fill) / 2 - 1e-3);
    expect(Math.hypot(...sub(f.position, f.target))).toBeLessThan(Math.hypot(...sub(c.position, c.target)));
    expect(dot(unit(sub(c.position, c.target)), unit(sub(f.position, f.target)))).toBeCloseTo(1, 4);
    expect(f.target.every((v, i) => v >= part.min[i]! - 1e-3 && v <= part.max[i]! + 1e-3)).toBe(true);
    const tiny = suggestCloseUp({ min: [0, 0, 0], max: [0.5, 0.5, 0.5] }, c, 1);
    expect(Math.hypot(...sub(tiny.position, tiny.target))).toBeGreaterThanOrEqual(PHOTO_CONFIG.closeUp.minDistanceMm - 1e-3);
  });

  it('부품 id가 없으면 교차 지점으로 중심만 옮긴다 (방향 · 거리 유지)', () => {
    const c = cam(BOXES.car!); const r = recenterOn(c, [5, 10, 2]);
    expect(r.target).toEqual([5, 10, 2]);
    expect(Math.hypot(...sub(r.position, r.target))).toBeCloseTo(Math.hypot(...sub(c.position, c.target)), 2);
    expect(dot(unit(sub(r.position, r.target)), unit(sub(c.position, c.target)))).toBeCloseTo(1, 5);
  });
});
