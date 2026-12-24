// 구역 지표 M15~M17 (media-scene/assembly-metrics/zones): 손으로 만든 좋은 열은 통과하고, 일부러 나쁘게 만든 열(두 곳 동시 조립 · 먼 점프 · 구역 섞임 · 떠돌이 부품 · 짧은 구역 · 화면 밖)은 그 지표를 실패시킨다.
import { describe, expect, it } from 'vitest';
import { modelInfoOf, type InstanceState, type ModelInfo, type Vec3 } from '../src/lib/media-scene';
import { activitySpots, measureSeries, measureSpots, measureZoneExposure, measureZoneSwitch, zoneSpans, type AsmFrame, type AsmSeries, type ZoneOf } from '../src/lib/media-scene/assembly-metrics';

const BRICK = [0, 0, 0, 16, 9.6, 16];
/** 두 섬: 부품 0~19는 x = 0, 20~39는 x = 320에 한 줄씩 (16mm 간격). 모델 대각선 ≈ 464mm → 활동 반경 ≈ 56mm, 먼 점프 ≈ 116mm. 섬을 한 번 옮기면 점프 1/39 = 2.6% */
function islands(): ModelInfo {
  const inst = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, part: 0, step: 1, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i < 20 ? 0 : 320, 0, (i % 20) * 16, 1] }));
  return modelInfoOf({ min: [0, 0, 0], max: [336, 9.6, 336] }, inst, { parts: [{ designation: '3003', name: 'Brick 2 x 2', box: BRICK }] });
}
const ZONES: ZoneOf = Array.from({ length: 40 }, (_, i) => (i < 20 ? 0 : 1));
const IDENT: [number, number, number, number] = [0, 0, 0, 1];
/** 두 섬을 모두 담는 먼 카메라 */
const WIDE: NonNullable<AsmFrame['camera']> = { position: [168, 500, 1100], target: [168, 0, 160], fov: 45 };

type Spec = { k: number; start: number; frames?: number };
/** 부품마다 start에 30mm 위에 나타나 frames(14) 동안 내려온다. 목록에 없는 부품은 처음부터 제자리 */
function series(specs: Spec[], camera: (f: number) => AsmFrame['camera'] = () => WIDE): AsmSeries {
  const length = Math.max(...specs.map((s) => s.start + (s.frames ?? 14))) + 30; const frames: AsmFrame[] = [];
  for (let f = 0; f < length; f++) {
    const inst: Record<string, InstanceState> = {};
    for (const s of specs) {
      const n = s.frames ?? 14;
      if (f < s.start) inst[`p${s.k}`] = { offset: [0, 0, 0], rotation: IDENT, visible: false };
      else if (f < s.start + n) inst[`p${s.k}`] = { offset: [0, 30 * (1 - (f - s.start) / n), 0], rotation: IDENT, visible: true };
    }
    frames.push({ scene: 0, camera: camera(f), inst, highlight: null });
  }
  return { fps: 30, aspect: '16:9', model: islands(), frames, scenes: [{ index: 0, start: 0, length, assembly: true, model: true }] };
}
const seq = (ks: number[], pitch = 16, from = 10): Spec[] => ks.map((k, i) => ({ k, start: from + i * pitch }));
const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
/** 같은 조립 장면을 times번 이어 붙인 열 (장면 사이는 컷) */
const repeated = (s: AsmSeries, times: number): AsmSeries => ({
  ...s, frames: range(0, times).flatMap((i) => s.frames.map((f) => ({ ...f, scene: i }))),
  scenes: range(0, times).map((i) => ({ index: i, start: i * s.frames.length, length: s.frames.length, assembly: true, model: true })),
});
/** 좋은 열: 섬 0을 다 놓고 섬 1 */
const good = () => series(seq(range(0, 40)));
/** 나쁜 열: 두 섬을 번갈아 */
const zigzag = () => series(seq(range(0, 20).flatMap((i) => [i, i + 20])));

describe('activitySpots', () => {
  it('chains points that are within the radius', () => {
    const line: Vec3[] = [[0, 0, 0], [10, 0, 0], [20, 0, 0], [100, 0, 0]];
    expect(activitySpots(line, 10)).toBe(2); expect(activitySpots(line, 9)).toBe(4); expect(activitySpots([], 10)).toBe(0);
  });
});

describe('M15 simultaneous activity spots', () => {
  it('one island after the other passes', () => {
    const r = measureSpots(good()); expect(r.pass, r.summary).toBe(true);
    expect(r.values).toMatchObject({ jumps: 1, pairs: 39, maxSpots: 2 }); expect(r.values.multiFrac).toBeLessThanOrEqual(0.3);
  });
  it('switching islands with every part fails both numbers', () => {
    const r = measureSpots(zigzag()); expect(r.pass).toBe(false);
    expect(r.values.multiFrac).toBeGreaterThan(0.9); expect(r.values.jumpFrac).toBe(1);
  });
  it('building both islands side by side fails the window share even with a slow pace', () => {
    const r = measureSpots(series([...seq(range(0, 20), 40), ...seq(range(20, 20), 40)])); expect(r.pass).toBe(false); expect(r.values.multiFrac).toBeGreaterThan(0.9);
  });
  it('far jumps alone fail even when the windows are calm', () => {
    const r = measureSpots(series(seq(range(0, 20).flatMap((i) => [i, i + 20]), 60))); // 2초 간격: 창마다 한 곳
    expect(r.values.multiFrac).toBe(0); expect(r.values.jumpFrac).toBe(1); expect(r.pass).toBe(false);
  });
  it('is not measurable without assembly', () => {
    const s = good(); expect(measureSpots({ ...s, scenes: [{ ...s.scenes[0]!, assembly: false }] }).pass).toBeNull();
  });
});

describe('M16 zone switches', () => {
  it('one switch between two zones passes', () => {
    const r = measureZoneSwitch(good(), ZONES); expect(r.pass, r.summary).toBe(true);
    expect(r.values).toMatchObject({ zones: 2, mixedFrames: 0, outside: 0, switches: 1 }); expect(r.values.minSwitchGapS).toBeUndefined();
  });
  it('the zone numbers need not follow the build order', () => {
    const r = measureZoneSwitch(good(), ZONES.map((z) => 1 - z)); expect(r.pass, r.summary).toBe(true); expect(r.values.outside).toBe(0);
  });
  it('two zones in flight at once fail', () => {
    const r = measureZoneSwitch(series([...seq(range(0, 20)), ...seq(range(20, 20), 16, 40)]), ZONES);
    expect(r.pass).toBe(false); expect(r.values.mixedFrac).toBeGreaterThan(0.5);
  });
  it('alternating zones put many parts outside their turn', () => {
    const r = measureZoneSwitch(zigzag(), ZONES); expect(r.pass).toBe(false); expect(r.values.outsideFrac).toBeGreaterThan(0.4);
  });
  it('one stray part counts once and does not cut the turn in two', () => {
    // 섬 0 열아홉 개 → 섬 1 열 개 → 섬 0의 남은 하나(떠돌이) → 섬 1 열 개
    const r = measureZoneSwitch(series(seq([...range(0, 19), ...range(20, 10), 19, ...range(30, 10)])), ZONES);
    expect(r.values).toMatchObject({ outside: 1, switches: 1 }); expect(r.values.outsideFrac).toBeCloseTo(1 / 40); expect(r.pass, r.summary).toBe(true); // 2.5% ≤ 3%
  });
  it('switches closer than 2.5 seconds fail', () => {
    const three: ZoneOf = range(0, 40).map((i) => (i < 18 ? 0 : i < 21 ? 2 : 1)); // 가운데 구역 = 부품 3개 = 1.6초
    const r = measureZoneSwitch(good(), three); expect(r.values).toMatchObject({ mixedFrames: 0, outside: 0, switches: 2 });
    expect(r.values.minSwitchGapS).toBeCloseTo((3 * 16) / 30); expect(r.pass).toBe(false);
  });
  it('without a zone table it is not applicable', () => {
    for (const z of [undefined, null, [0, 1], range(0, 40).map(() => -1)]) { const r = measureZoneSwitch(good(), z); expect(r.pass, r.summary).toBeNull(); expect(r.values).toEqual({}); }
  });
  it('parts with no zone (-1) are left out', () => {
    const r = measureZoneSwitch(zigzag(), ZONES.map((z) => (z === 1 ? -1 : z))); expect(r.values).toMatchObject({ zones: 1, placed: 20, outside: 0, mixedFrames: 0 }); expect(r.pass).toBe(true);
  });
});

describe('M17 zone exposure', () => {
  it('zones built for several seconds inside the frame pass', () => {
    const r = measureZoneExposure(good(), ZONES); expect(r.pass, r.summary).toBe(true);
    expect(r.values).toMatchObject({ zones: 2, failedZones: 0, minInFrame: 1 }); expect(r.values.minSeconds).toBeCloseTo((19 * 16 + 14) / 30);
  });
  it('a zone that flashes by fails', () => {
    const r = measureZoneExposure(series([...seq(range(0, 20)), ...seq(range(20, 20), 2, 400)]), ZONES);
    expect(r.pass).toBe(false); expect(r.values).toMatchObject({ shortZones: 1, offFrameZones: 0 }); expect(r.values.minSeconds).toBeCloseTo((19 * 2 + 14) / 30);
    // 1.73초: 2초에 못 미친다
  });
  it('judges the two seconds in each scene: the same short scene twice still fails', () => {
    const short = series(seq(range(0, 10), 3)); // 1.37초 — 두 장면을 더하면 2.73초
    const r = measureZoneExposure(repeated(short, 2), ZONES);
    expect(r.pass, r.summary).toBe(false); expect(r.values).toMatchObject({ zones: 1, failedZones: 1, shortZones: 1 }); expect(r.values.minSeconds).toBeCloseTo((9 * 3 + 14) / 30);
    const long = measureZoneExposure(repeated(series(seq(range(0, 10))), 2), ZONES); expect(long.pass, long.summary).toBe(true); expect(long.values.minSeconds).toBeCloseTo((9 * 16 + 14) / 30);
  });
  it('a stray part does not make a short zone look long', () => {
    // 구역 1의 열아홉 개는 잠깐, 남은 하나는 한참 뒤에 다른 구역 다음에 온다
    const zones: ZoneOf = [...ZONES.slice(0, 39), 1]; const r = measureZoneExposure(series([...seq(range(20, 19), 2, 10), ...seq(range(0, 20), 16, 100), { k: 39, start: 600 }]), zones);
    expect(r.values.shortZones).toBe(1); expect(r.values.minSeconds).toBeCloseTo((18 * 2 + 14) / 30); expect(r.pass).toBe(false);
  });
  it('a camera that looks elsewhere while the zone is built fails', () => {
    const near: NonNullable<AsmFrame['camera']> = { position: [8, 160, 640], target: [8, 0, 160], fov: 40 }; // 섬 0만
    const r = measureZoneExposure(series(seq(range(0, 40)), () => near), ZONES);
    expect(r.pass).toBe(false); expect(r.values).toMatchObject({ offFrameZones: 1, shortZones: 0, minInFrame: 0 });
  });
  it('without a zone table it is not applicable', () => expect(measureZoneExposure(good(), null).pass).toBeNull());
});

describe('zone band and report', () => {
  it('merges each zone’s flights into bars, in build order', () => {
    expect(zoneSpans(series([...seq(range(20, 3), 10, 10), ...seq(range(0, 2), 40, 100)]), ZONES)).toEqual([{ zone: 1, spans: [[10, 44]] }, { zone: 0, spans: [[100, 114], [140, 154]] }]);
  });
  it('measureSeries carries M15–M17 and takes the zone table', () => {
    const ids = (z?: ZoneOf) => Object.fromEntries(measureSeries(good(), { zoneOf: z }).metrics.map((m) => [m.id, m.pass]));
    expect(ids(ZONES)).toMatchObject({ M15: true, M16: true, M17: true }); expect(ids()).toMatchObject({ M15: true, M16: null, M17: null });
  });
});
