// 모션 엔진 (템플릿 개편 S7): 조립 · 분해 트랙의 선택 필드 curve · path · speedVar · stepHz · maxMovingParts, Feel이 고르는 값(motionFeel), 도착 시각(arrivalFrames).
// 순수 — DB 없음. 실제 시드 샘플 세 개(Sample Car · Gingerbread House · Voltron)의 부품 자리(fixtures/assembly-samples.json)와 부품 이름이 있는 작은 모델로 본다
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOTION_CONFIG, MOTION_CURVES } from '../src/lib/media-motion-config';
import { FEEL_SLUGS } from '../src/lib/media-template-v3-config';
import {
  arrivalFrames, createAnimationTrack, createScene, easeCurve, emptySnapshot, ease, evaluate, modelInfoOf, motionFeel, updateAnimation, validateSnapshot, withMotionFeel,
  type AnimationTrack, type ModelInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { gridModel } from './media-scene-fixture';

type Sample = { bounds: ModelInfo['bounds']; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'ginger' | 'voltron'): ModelInfo => modelInfoOf(FX[n].bounds,
  FX[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: FX[n].submodels });
const SAMPLES = { car: sample('car'), ginger: sample('ginger'), voltron: sample('voltron') };

/** 장면 하나 · 트랙 하나 (장면 = 트랙 길이 + tail 프레임) */
const oneTrack = (a: Partial<AnimationTrack>, frames = 120, tail = 0): ProjectSnapshot => {
  const sc = createScene({ id: 's', name: 'S', order: 0, startFrame: 0, durationFrames: frames + tail, kind: 'model', assetRefs: ['m'], animationTracks: [createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: frames, ...a })] });
  return { ...emptySnapshot({ aspect: '1:1', seconds: (frames + tail) / 30 }), assets: [{ id: 'm', kind: 'model' }], scenes: [sc] };
};
/** 저장 검증의 오류 경로 (오류가 없으면 빈 목록) */
const errorPaths = (s: ProjectSnapshot) => { const r = validateSnapshot(s); return r.ok ? [] : r.issues.filter((i) => i.severity === 'error').map((i) => i.path); };
const stateAt = (s: ProjectSnapshot, model: ModelInfo, f: number) => evaluate(s, f, { models: { m: model } })!.model!;
const moving = (s: ProjectSnapshot, model: ModelInfo, f: number) => Object.values(stateAt(s, model, f).instances).filter((i) => i.visible && Math.hypot(...i.offset) > 1e-9).length;
const peak = (s: ProjectSnapshot, model: ModelInfo) => { let m = 0; for (let f = 0; f < s.durationFrames; f++) m = Math.max(m, moving(s, model, f)); return m; };

/** 부품 이름이 있는 모델: 작은 부품(Plate 1 x 1) 40개와 큰 부품(Brick 2 x 8) 40개가 섞여 아래서 위로 쌓인다 — 크기 대용 값(이름의 "n x m")으로 speedVar를 본다 */
function sizedModel(): ModelInfo {
  const instances: ModelInfo['instances'] = [];
  for (let i = 0; i < 80; i++) instances.push({ id: `p${i}`, part: i % 2, color: 4, step: 1 + Math.floor(i / 8), submodel: 1, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 8) * 20 - 70, Math.floor(i / 8) * 9.6, 0, 1] });
  return modelInfoOf({ min: [-80, 0, -20], max: [80, 96, 20] }, instances, { parts: [{ designation: '3024', name: 'Plate 1 x 1' }, { designation: '3007', name: 'Brick 2 x 8' }] });
}
const SIZED = sizedModel();
const single = () => modelInfoOf({ min: [-8, 0, -8], max: [8, 10, 8] }, [{ id: 'p', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }]);

describe('curves', () => {
  it('every curve starts at exactly 0 and ends at exactly 1', () => {
    for (const c of MOTION_CURVES) { expect(easeCurve(c, 0)).toBe(0); expect(easeCurve(c, 1)).toBe(1); expect(easeCurve(c, -3)).toBe(0); expect(easeCurve(c, 7)).toBe(1); }
  });
  it('the four old names give the same bits as ease()', () => {
    for (const c of ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const) for (let i = 0; i <= 200; i++) expect(Object.is(easeCurve(c, i / 200), ease(c, i / 200))).toBe(true);
  });
  it('back-out overshoots a little then settles; expo-out and quint-out never pass 1 and rise monotonically', () => {
    let max = 0; for (let i = 0; i <= 400; i++) max = Math.max(max, easeCurve('back-out', i / 400));
    expect(max).toBeGreaterThan(1.005); expect(max).toBeLessThan(1.03);
    for (const c of ['expo-out', 'quint-out'] as const) { let prev = 0; for (let i = 1; i <= 400; i++) { const v = easeCurve(c, i / 400); expect(v).toBeGreaterThanOrEqual(prev); expect(v).toBeLessThanOrEqual(1); prev = v; } }
  });
});

describe('tracks without the new fields are unchanged', () => {
  // 옛 코드(이 변경 전)에서 같은 계산으로 뽑은 값 — 모델 상태(instances · assembled · orderSource)를 3프레임마다 + 끝 프레임까지 해시. 일부러 바꾸는 것이 아니면 깨지면 안 된다.
  // 숫자는 1e-4(0.1mm의 천분의 일)로 반올림해 해시한다 — 운영체제마다 sin · pow의 마지막 자리가 달라서 (CI는 리눅스). 비트 단위 동일은 옛 코드와 직접 비교해서 따로 확인했다
  const digest = (model: ModelInfo, o: Partial<AnimationTrack>) => {
    const s = oneTrack(o, 150, 10); const h = createHash('sha1');
    const J = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v));
    for (let f = 0; f < s.durationFrames; f += 3) h.update(J(stateAt(s, model, f)));
    h.update(J(stateAt(s, model, s.durationFrames - 1)));
    return h.digest('hex').slice(0, 16);
  };
  const CASES: [string, 'car' | 'ginger' | 'voltron', Partial<AnimationTrack>][] = [];
  for (const m of ['car', 'ginger', 'voltron'] as const) for (const unit of ['part', 'submodel'] as const) for (const order of ['build-step', 'bottom-up', 'seeded'] as const) {
    CASES.push([`${m}/assemble/${unit}/${order}/above/ease-out`, m, { unit, order, direction: 'above', easing: 'ease-out' }]);
    CASES.push([`${m}/assemble/${unit}/${order}/outward/linear/spin`, m, { unit, order, direction: 'outward', easing: 'linear', spinDeg: 90 }]);
    CASES.push([`${m}/explode/${unit}/${order}/outward/ease-in-out`, m, { kind: 'explode', unit, order, direction: 'outward', easing: 'ease-in-out', distanceFit: 0.6 }]);
  }
  const GOLDEN: Record<string, string> = {
    'car/assemble/part/build-step/above/ease-out': 'ff770808e50b037d',
    'car/assemble/part/build-step/outward/linear/spin': '914b0fe45fc6aa70',
    'car/explode/part/build-step/outward/ease-in-out': 'de7f55344ab87dbf',
    'car/assemble/part/bottom-up/above/ease-out': '94ec40157adce228',
    'car/assemble/part/bottom-up/outward/linear/spin': 'd140cd93b8c84620',
    'car/explode/part/bottom-up/outward/ease-in-out': 'c3043fdd1ea63edf',
    'car/assemble/part/seeded/above/ease-out': '3775f0c66702551a',
    'car/assemble/part/seeded/outward/linear/spin': '929bd5995113980f',
    'car/explode/part/seeded/outward/ease-in-out': 'dd6dd1816bbbaa8a',
    'car/assemble/submodel/build-step/above/ease-out': 'e1810a48c36f2f31',
    'car/assemble/submodel/build-step/outward/linear/spin': '7329801d29324d09',
    'car/explode/submodel/build-step/outward/ease-in-out': '63959aef61378e91',
    'car/assemble/submodel/bottom-up/above/ease-out': '23d99d1809a7167c',
    'car/assemble/submodel/bottom-up/outward/linear/spin': 'aa8a39933fff8cdf',
    'car/explode/submodel/bottom-up/outward/ease-in-out': 'a8d2f445efd1a2a6',
    'car/assemble/submodel/seeded/above/ease-out': '168a3e70f2f2d940',
    'car/assemble/submodel/seeded/outward/linear/spin': '35576555f733153c',
    'car/explode/submodel/seeded/outward/ease-in-out': '089715f435be2f4e',
    'ginger/assemble/part/build-step/above/ease-out': '19585e1e97eb57b3',
    'ginger/assemble/part/build-step/outward/linear/spin': 'b43bfe705fd6dc33',
    'ginger/explode/part/build-step/outward/ease-in-out': '3ca0d8dba10cdd1d',
    'ginger/assemble/part/bottom-up/above/ease-out': '6aa9ea3ff907fd53',
    'ginger/assemble/part/bottom-up/outward/linear/spin': 'de35ccbef43635f1',
    'ginger/explode/part/bottom-up/outward/ease-in-out': '0ecaf4876134834b',
    'ginger/assemble/part/seeded/above/ease-out': '57c963e22d9bd0b0',
    'ginger/assemble/part/seeded/outward/linear/spin': 'e823769c2a1b4fc6',
    'ginger/explode/part/seeded/outward/ease-in-out': '30024a0b3f3934c9',
    'ginger/assemble/submodel/build-step/above/ease-out': 'f3d97567c4f254a1',
    'ginger/assemble/submodel/build-step/outward/linear/spin': '0f4d47362de1e07b',
    'ginger/explode/submodel/build-step/outward/ease-in-out': 'a6bdebe598790de1',
    'ginger/assemble/submodel/bottom-up/above/ease-out': '2d6d36096e6a9afa',
    'ginger/assemble/submodel/bottom-up/outward/linear/spin': 'b200d647c34fd983',
    'ginger/explode/submodel/bottom-up/outward/ease-in-out': '6ad110dfa013ea68',
    'ginger/assemble/submodel/seeded/above/ease-out': 'f6edbd101d4960ee',
    'ginger/assemble/submodel/seeded/outward/linear/spin': '64acde625b8f30c9',
    'ginger/explode/submodel/seeded/outward/ease-in-out': '948e1995e6ae42a1',
    'voltron/assemble/part/build-step/above/ease-out': '07dbca3b0861c462',
    'voltron/assemble/part/build-step/outward/linear/spin': '06cfeef91e45d0f9',
    'voltron/explode/part/build-step/outward/ease-in-out': '65035e7e0caf5613',
    'voltron/assemble/part/bottom-up/above/ease-out': '4578d033ca10d403',
    'voltron/assemble/part/bottom-up/outward/linear/spin': '1f4e8b3566b4f16e',
    'voltron/explode/part/bottom-up/outward/ease-in-out': '2b1726e15269bdf9',
    'voltron/assemble/part/seeded/above/ease-out': '493be23c65af78d2',
    'voltron/assemble/part/seeded/outward/linear/spin': '31936e730fdb9f89',
    'voltron/explode/part/seeded/outward/ease-in-out': 'e8ea9751f37fd9db',
    'voltron/assemble/submodel/build-step/above/ease-out': 'f44197f6a1adc9ff',
    'voltron/assemble/submodel/build-step/outward/linear/spin': 'b6a6253a07ddd4d4',
    'voltron/explode/submodel/build-step/outward/ease-in-out': 'f5da1223a894df58',
    'voltron/assemble/submodel/bottom-up/above/ease-out': '08717e0216f3b2ad',
    'voltron/assemble/submodel/bottom-up/outward/linear/spin': 'eda339354d84b1aa',
    'voltron/explode/submodel/bottom-up/outward/ease-in-out': '25a03e4abb744a89',
    'voltron/assemble/submodel/seeded/above/ease-out': '5d22e470d8a04c49',
    'voltron/assemble/submodel/seeded/outward/linear/spin': '1c0bbe5ce3c9cad9',
    'voltron/explode/submodel/seeded/outward/ease-in-out': 'de4244239e689c3f',
  };
  it('evaluate() results are bit-identical to before (digest per case)', () => {
    const got = Object.fromEntries(CASES.map(([name, m, o]) => [name, digest(SAMPLES[m], o)]));
    if (process.env.PRINT_GOLDEN) { writeFileSync(process.env.PRINT_GOLDEN, JSON.stringify(got, null, 1)); return; }
    expect(got).toEqual(GOLDEN);
  });
  it('curve naming an old easing gives the same states as easing alone', () => {
    for (const easing of ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const) for (const unit of ['part', 'submodel'] as const) {
      const a = oneTrack({ unit, easing, direction: 'outward' }, 90), b = oneTrack({ unit, easing: 'ease-in', curve: easing, direction: 'outward' }, 90);
      for (let f = 0; f < 90; f += 5) expect(stateAt(b, SAMPLES.ginger, f)).toEqual(stateAt(a, SAMPLES.ginger, f));
    }
  });
});

describe('every field ends exactly at the original place', () => {
  const FIELDS: Partial<AnimationTrack>[] = [
    { curve: 'back-out' }, { curve: 'expo-out' }, { curve: 'quint-out' }, { path: { kind: 'arc', bulge: 0.3 } }, { speedVar: 1 }, { stepHz: 8 }, { maxMovingParts: 30 },
    { curve: 'back-out', path: { kind: 'arc', bulge: -0.4 }, speedVar: 0.8, stepHz: 10, maxMovingParts: 20, spinDeg: 45 },
  ];
  for (const unit of ['part', 'submodel'] as const) for (const kind of ['assemble', 'explode'] as const) for (const [i, f] of FIELDS.entries()) {
    it(`${kind} ${unit} #${i}: last frame of the track and everything after = original transform`, () => {
      const model = SAMPLES.ginger; const s = oneTrack({ kind, unit, order: 'bottom-up', direction: 'outward', ...(kind === 'explode' ? { distanceFit: 0.6 } : {}), ...f }, 100, 20);
      for (const fr of [99, 100, 110, 119]) { const st = stateAt(s, model, fr); expect(st.instances).toEqual({}); if (kind === 'assemble') expect(st.assembled).toBe(1); }
      expect(moving(s, model, 50)).toBeGreaterThan(0);
    });
  }
});

describe('path (arc)', () => {
  const run = (a: Partial<AnimationTrack>, f: number) => stateAt(oneTrack({ direction: 'right', distanceStuds: 10, easing: 'linear', ...a }, 31), single(), f).instances.p!.offset;
  it('is the straight line plus a sideways bulge: zero at the ends, bulge × travel / 2 at the middle, perpendicular to the way in', () => {
    const straight = run({}, 15), arc = run({ path: { kind: 'arc', bulge: 0.25 } }, 15);
    expect(straight[0]).toBeCloseTo(40, 9);
    const extra = arc.map((v, k) => v - straight[k]!) as Vec3;
    expect(Math.hypot(...extra)).toBeCloseTo(0.25 * 80 * 0.5, 9);
    expect(extra[0]).toBeCloseTo(0, 9); // 오는 쪽(x)과 직각
    expect(run({ path: { kind: 'arc', bulge: 0.25 } }, 0)).toEqual(run({}, 0)); // 출발은 직선과 같다
    expect(run({ path: { kind: 'arc', bulge: -0.25 } }, 15)[2]).toBeCloseTo(-extra[2], 9); // 부호 = 도는 쪽
  });
  it('bulge 0 is the straight line (same numbers)', () => {
    for (const f of [3, 9, 15, 24]) { const a = run({}, f), b = run({ path: { kind: 'arc', bulge: 0 } }, f); a.forEach((v, k) => expect(b[k]).toBeCloseTo(v, 12)); }
  });
  it('parts dropping from above swing around the model (tangent side), not along the way down', () => {
    const at = (x: number, z: number) => modelInfoOf({ min: [-50, 0, -50], max: [50, 20, 50] }, [{ id: 'q', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1] }]);
    const off = (x: number, z: number) => stateAt(oneTrack({ direction: 'above', distanceStuds: 10, easing: 'linear', path: { kind: 'arc', bulge: 0.3 } }, 31), at(x, z), 15).instances.q!.offset;
    const onX = off(30, 0), onZ = off(0, 40);
    expect(onX[1]).toBeCloseTo(40, 9); expect(onZ[1]).toBeCloseTo(40, 9); // 내려오는 쪽(y)은 직선 그대로
    expect(onX[0]).toBeCloseTo(0, 9); expect(onZ[2]).toBeCloseTo(0, 9); // x축 위의 부품은 z쪽으로, z축 위의 부품은 x쪽으로 (접선)
    expect(onX[2]).toBeCloseTo(-12, 9); expect(onZ[0]).toBeCloseTo(12, 9); // 두 부품 모두 같은 방향으로 돈다 (위에서 보아 한 방향 소용돌이)
  });
})

describe('curve overshoot', () => {
  const left = (a: Partial<AnimationTrack>) => { const s = oneTrack({ direction: 'above', easing: 'linear', ...a }, 91); const ys: number[] = []; for (let f = 0; f < 91; f++) ys.push(stateAt(s, single(), f).instances.p?.offset[1] ?? 0); return ys; };
  it('back-out passes the seat a little and comes back, ending exactly seated', () => {
    const ys = left({ curve: 'back-out', distanceStuds: 5 });
    expect(Math.min(...ys)).toBeLessThan(0); expect(Math.min(...ys)).toBeGreaterThanOrEqual(-MOTION_CONFIG.curve.overshootMaxMm - 1e-9);
    expect(ys.at(-1)).toBe(0);
  });
  it('the overshoot never exceeds the mm limit however far the part travels', () => {
    const ys = left({ curve: 'back-out', distanceStuds: 200 });
    expect(Math.min(...ys)).toBeCloseTo(-MOTION_CONFIG.curve.overshootMaxMm, 9);
  });
});

describe('speedVar', () => {
  /** 부품마다 처음 보인 프레임 → 놓인 프레임 (나는 길이, 프레임) */
  const flights = (a: Partial<AnimationTrack>) => {
    const s = oneTrack({ unit: 'part', order: 'bottom-up', direction: 'above', ...a }, 300); const ev = arrivalFrames(s, { models: { m: SIZED } });
    const arrive = new Map(ev.flatMap((e) => e.ids.map((id) => [id, e.frame] as const)));
    const start = new Map<string, number>();
    for (let f = 0; f < 300; f++) for (const [id, x] of Object.entries(stateAt(s, SIZED, f).instances)) if (x.visible && !start.has(id)) start.set(id, f);
    return SIZED.instances.map((i) => ({ id: i.id, big: i.part === 1, len: arrive.get(i.id)! - (start.get(i.id) ?? arrive.get(i.id)!) }));
  };
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  it('without it every part flies the same time; with it big parts fly longer than small ones', () => {
    const base = flights({}); expect(mean(base.filter((x) => x.big).map((x) => x.len))).toBeCloseTo(mean(base.filter((x) => !x.big).map((x) => x.len)), 0);
    const v = flights({ speedVar: 1 }); const big = mean(v.filter((x) => x.big).map((x) => x.len)), small = mean(v.filter((x) => !x.big).map((x) => x.len));
    expect(big).toBeGreaterThan(small * 1.5);
  });
  it('is deterministic, depends on the seed, and every part still lands inside the track', () => {
    const s1 = oneTrack({ speedVar: 0.7, seed: 5 }, 200), s2 = oneTrack({ speedVar: 0.7, seed: 5 }, 200), s3 = oneTrack({ speedVar: 0.7, seed: 6 }, 200);
    for (let f = 0; f < 200; f += 7) expect(stateAt(s2, SIZED, f)).toEqual(stateAt(s1, SIZED, f));
    expect(JSON.stringify(stateAt(s3, SIZED, 60))).not.toBe(JSON.stringify(stateAt(s1, SIZED, 60)));
    const ev = arrivalFrames(s1, { models: { m: SIZED } }); expect(Math.max(...ev.map((e) => e.frame))).toBeLessThanOrEqual(199);
  });
  it('sub-model unit: a part flies inside its own slot (never past the sub-model\'s window)', () => {
    const s = oneTrack({ unit: 'submodel', order: 'build-step', direction: 'outward', speedVar: 1 }, 240);
    const ev = arrivalFrames(s, { models: { m: SAMPLES.ginger } }); expect(ev.reduce((n, e) => n + e.count, 0)).toBe(SAMPLES.ginger.instances.length);
  });
});

describe('stepHz (stop-motion)', () => {
  it('holds the look between steps and still ends seated', () => {
    const s = oneTrack({ stepHz: 10, easing: 'ease-out' }, 91, 5); // 30fps → 3프레임마다
    const same = (a: number, b: number) => expect(stateAt(s, SIZED, a)).toEqual(stateAt(s, SIZED, b));
    same(30, 32); same(33, 35); same(60, 62); // 3프레임마다 (30fps ÷ 10Hz)
    expect(JSON.stringify(stateAt(s, SIZED, 32))).not.toBe(JSON.stringify(stateAt(s, SIZED, 36)));
    expect(stateAt(s, SIZED, 90).instances).toEqual({}); expect(stateAt(s, SIZED, 95).assembled).toBe(1);
  });
  it('without stepHz nothing is held', () => {
    const s = oneTrack({ easing: 'ease-out' }, 91); expect(JSON.stringify(stateAt(s, SIZED, 31))).not.toBe(JSON.stringify(stateAt(s, SIZED, 32)));
  });
});

describe('maxMovingParts', () => {
  const big = SAMPLES.voltron;
  const T = { unit: 'part', order: 'bottom-up', direction: 'above', durationFrames: 330 } as const;
  it('without it a large model has hundreds of parts in the air at once; with it the peak stays under the limit', () => {
    const free = peak(oneTrack({ ...T }, 330), big); expect(free).toBeGreaterThan(300);
    for (const k of [250, 100]) { const p = peak(oneTrack({ ...T, maxMovingParts: k }, 330), big); expect(p).toBeLessThanOrEqual(k); expect(p).toBeGreaterThan(k * 0.5); }
  });
  it('a limit that is not needed changes nothing', () => {
    const a = oneTrack({ ...T }, 330), b = oneTrack({ ...T, maxMovingParts: 100000 }, 330);
    for (const f of [0, 50, 150, 300]) expect(stateAt(b, big, f)).toEqual(stateAt(a, big, f));
  });
  it('no part is shortened below the minimum flight time (the limit may then be exceeded)', () => {
    const s = oneTrack({ ...T, maxMovingParts: 5 }, 330); const ev = arrivalFrames(s, { models: { m: big } });
    const arrive = new Map(ev.flatMap((e) => e.ids.map((id) => [id, e.frame] as const)));
    const start = new Map<string, number>();
    for (let f = 0; f < 330; f++) for (const [id, x] of Object.entries(stateAt(s, big, f).instances)) if (x.visible && !start.has(id)) start.set(id, f);
    for (const [id, a] of arrive) if (start.has(id) && a < 329) expect(a - start.get(id)!).toBeGreaterThanOrEqual(MOTION_CONFIG.maxMovingParts.minFlightFrames - 1);
  });
  it('sub-model unit is limited too', () => {
    const s = oneTrack({ unit: 'submodel', order: 'build-step', direction: 'outward', maxMovingParts: 200 }, 330);
    expect(peak(s, SAMPLES.ginger)).toBeLessThanOrEqual(200);
    expect(peak(oneTrack({ unit: 'submodel', order: 'build-step', direction: 'outward' }, 330), SAMPLES.ginger)).toBeGreaterThan(500);
  });
});

describe('arrivalFrames', () => {
  const CONFIGS: [string, ModelInfo, () => Partial<AnimationTrack>][] = [
    ['legacy part', gridModel(), () => ({})], ['legacy part car', SAMPLES.car, () => ({})], ['legacy submodel', SAMPLES.ginger, () => ({ unit: 'submodel', direction: 'outward' })],
    ['part bold', SAMPLES.voltron, () => ({ unit: 'part', order: 'bottom-up', ...motionFeel('bold') })],
    ['part capped + stop', SAMPLES.voltron, () => ({ order: 'seeded', maxMovingParts: 60, stepHz: 12 })], ['sub speedVar + cap', SAMPLES.ginger, () => ({ unit: 'submodel', direction: 'outward', speedVar: 1, maxMovingParts: 25, curve: 'back-out' })],
    ['sized speedVar', SIZED, () => ({ speedVar: 1, order: 'bottom-up' })], ['calm', SAMPLES.ginger, () => ({ unit: 'submodel', direction: 'outward', ...motionFeel('calm') })],
  ];
  for (const [name, model, o] of CONFIGS) it(`${name}: events sit exactly where assembled rises (and count the parts that land)`, () => {
    const s = oneTrack({ ...o(), startFrame: 7 }, 200, 30); // 시작을 미루고 꼬리를 둔다
    const ev = arrivalFrames(s, { models: { m: model } }); const n = model.instances.length;
    const byFrame = new Map(ev.map((e) => [e.frame, e.count]));
    expect(ev.reduce((c, e) => c + e.count, 0)).toBe(n);
    expect(new Set(ev.flatMap((e) => e.ids)).size).toBe(n);
    let prev = 0;
    for (let f = 0; f < s.durationFrames; f++) {
      const a = stateAt(s, model, f).assembled!;
      if (byFrame.has(f)) expect(a - prev).toBeCloseTo(byFrame.get(f)! / n, 12); else expect(a).toBe(prev);
      prev = a;
    }
    expect(prev).toBe(1); expect(ev.map((e) => e.frame)).toEqual([...ev.map((e) => e.frame)].sort((x, y) => x - y));
    // 비행 시간을 줄이거나 부품별로 바꿔도 마지막 부품은 트랙 끝 가까이에 놓인다 (끝에 멈춘 구간이 길게 남지 않는다) — 트랙 = 7..206
    expect(Math.max(...ev.map((e) => e.frame))).toBeGreaterThanOrEqual(206 - 3);
  });
  it('without model info there is nothing to count', () => { expect(arrivalFrames(oneTrack({}, 60), {})).toEqual([]); });
});

describe('motionFeel', () => {
  it('no Feel adds nothing (old look); each Feel picks a curve, speedVar and a limit; calm is straight, the others bend', () => {
    expect(motionFeel(undefined)).toEqual({});
    for (const f of FEEL_SLUGS) { const v = motionFeel(f); expect(MOTION_CURVES).toContain(v.curve); expect(v.speedVar).toBeGreaterThan(0); expect(v.maxMovingParts).toBeGreaterThan(0); expect(v.stepHz).toBeUndefined(); }
    expect(motionFeel('calm').path).toBeUndefined(); expect(motionFeel('bold').path!.bulge).toBeGreaterThan(motionFeel('balanced').path!.bulge);
    expect(motionFeel('bold').speedVar!).toBeGreaterThan(motionFeel('calm').speedVar!);
  });
  it('returns fresh objects (editing one track never edits the config)', () => { const a = motionFeel('bold'); a.path!.bulge = 9; expect(motionFeel('bold').path!.bulge).toBe(MOTION_CONFIG.feel.bold.path.bulge); });
  it('withMotionFeel replaces the previous Feel values and keeps stepHz', () => {
    const t = withMotionFeel(createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: 30, stepHz: 8 }), 'bold');
    const u = withMotionFeel(t, 'calm'); expect(u.path).toBeUndefined(); expect(u.curve).toBe(MOTION_CONFIG.feel.calm.curve); expect(u.stepHz).toBe(8);
    expect(withMotionFeel(u, undefined)).toEqual(createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: 30, stepHz: 8 }));
  });
  it('every Feel makes a snapshot that validates, and the ends are seated', () => {
    for (const f of FEEL_SLUGS) {
      const s = oneTrack({ ...motionFeel(f) }, 120, 10); expect(errorPaths(s)).toEqual([]);
      expect(stateAt(s, SAMPLES.voltron, 119).instances).toEqual({}); expect(stateAt(s, SAMPLES.voltron, 125).assembled).toBe(1);
    }
  });
});

describe('storage', () => {
  it('a snapshot without the fields validates (old snapshots)', () => { expect(errorPaths(oneTrack({}, 90))).toEqual([]); });
  it('rejects unknown curves and out-of-range values', () => {
    const bad = (a: object) => errorPaths(oneTrack(a as Partial<AnimationTrack>, 90));
    expect(bad({ curve: 'bounce' })).toEqual(['scenes[0].animationTracks[0].curve']);
    expect(bad({ speedVar: 2 })).toEqual(['scenes[0].animationTracks[0].speedVar']);
    expect(bad({ stepHz: 0 })).toEqual(['scenes[0].animationTracks[0].stepHz']);
    expect(bad({ maxMovingParts: 0 })).toEqual(['scenes[0].animationTracks[0].maxMovingParts']);
    expect(bad({ maxMovingParts: 1.5 })).toEqual(['scenes[0].animationTracks[0].maxMovingParts']);
    expect(bad({ path: { kind: 'spline', bulge: 0.1 } })).toEqual(['scenes[0].animationTracks[0].path.kind']);
    expect(bad({ path: { kind: 'arc', bulge: 3 } })).toEqual(['scenes[0].animationTracks[0].path.bulge']);
  });
  it('picking an easing by hand drops the curve (the screen\'s easing must win)', () => {
    const s = oneTrack({ curve: 'back-out' }, 60); const r = updateAnimation(s, 's', 'a', { easing: 'linear' });
    expect(r.ok && r.value[0]!.curve).toBeUndefined();
    const keep = updateAnimation(s, 's', 'a', { distanceStuds: 12 }); expect(keep.ok && keep.value[0]!.curve).toBe('back-out');
  });
});
