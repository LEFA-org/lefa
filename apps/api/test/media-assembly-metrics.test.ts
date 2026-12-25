// 조립 품질 지표 (S0 — media-scene/assembly-metrics): 지표가 "틀린 것을 틀렸다고" 잡는지 확인한다.
// 좋은 합성 입력(위에서 14프레임 내려와 끼우는 부품이 하나씩, 느린 카메라)은 모든 지표를 통과하고, 일부러 나쁘게 만든 입력(관통 · 6프레임 비행 · 제자리 등장 · 공중 부품 · 기울어 끼움 …)은
// 그 지표를 정확히 실패시킨다 (통과만 보는 테스트가 아니다). 실제 템플릿 입력은 모양 · 결정성 · 골든과 같은 evaluate를 쓰는지만 본다 — 기준선 수치는 scripts/assembly-compare가 낸다.
import { describe, expect, it } from 'vitest';
import { ASM_METRICS_CONFIG as C } from '../src/lib/media-assembly-metrics-config';
import { buildProjectFromTemplate, modelInfoOf, type InstanceState, type ModelInfo, type Vec3 } from '../src/lib/media-scene';
import { collectSeries, measureSeries, partLives, type AsmFrame, type AsmSeries } from '../src/lib/media-scene/assembly-metrics';
import { cube } from './media-seq-fixtures';

// ── 합성 모델: 2 × 2 칸 · 층마다 브릭 4개 (16 × 9.6 × 16mm, 상자 있음) ──
const BRICK = [0, 0, 0, 16, 9.6, 16];
function bricks(layers: number, extra: { x: number; y: number; z: number }[] = []): ModelInfo {
  const spots: { x: number; y: number; z: number }[] = [];
  for (let l = 0; l < layers; l++) for (const [x, z] of [[0, 0], [16, 0], [0, 16], [16, 16]] as const) spots.push({ x, y: l * 9.6, z });
  spots.push(...extra);
  return modelInfoOf({ min: [0, 0, 0], max: [32, layers * 9.6, 32] }, spots.map((p, i) => ({ id: `p${i}`, part: 0, step: Math.floor(i / 4) + 1, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, p.y, p.z, 1] })), { parts: [{ designation: '3003', name: 'Brick 2 x 2', box: BRICK }] });
}
const ASPECT = '16:9' as const; const FPS = 30;

type Spec = { id: string; start: number; frames: number; from: Vec3; /** 날아오는 동안 도는 각도(도, 세로축) — 도착하면 0 */ spin?: number; fade?: boolean; /** false = 처음부터 보이는 채로 (제자리 등장) */ hidden?: boolean };
type Opts = { frames: number; camera?: (f: number) => AsmFrame['camera']; highlight?: (f: number) => AsmFrame['highlight']; patch?: (f: number, inst: Record<string, InstanceState>) => void; model?: ModelInfo };
const ident: [number, number, number, number] = [0, 0, 0, 1];
const orbit = (f: number, o: { yaw0?: number; degPerFrame?: number; dist?: number; fov?: number } = {}): NonNullable<AsmFrame['camera']> => {
  const yaw = ((o.yaw0 ?? 35) + (o.degPerFrame ?? 0.1) * f) * (Math.PI / 180), pitch = (30 * Math.PI) / 180, R = o.dist ?? 200; const t: Vec3 = [16, 14, 16];
  return { position: [t[0] + R * Math.sin(yaw) * Math.cos(pitch), t[1] + R * Math.sin(pitch), t[2] + R * Math.cos(yaw) * Math.cos(pitch)], target: t, fov: o.fov ?? 40 };
};
function series(model: ModelInfo, specs: Spec[], o: Opts): AsmSeries {
  const frames: AsmFrame[] = [];
  for (let f = 0; f < o.frames; f++) {
    const inst: Record<string, InstanceState> = {};
    for (const s of specs) {
      if (f < s.start) { if (s.hidden !== false) inst[s.id] = { offset: [0, 0, 0], rotation: ident, visible: false }; continue; }
      const i = f - s.start; if (i >= s.frames) continue; const t = i / s.frames;
      const a = ((s.spin ?? 0) * (1 - t) * Math.PI) / 360;
      inst[s.id] = { offset: [s.from[0] * (1 - t), s.from[1] * (1 - t), s.from[2] * (1 - t)], rotation: s.spin ? [0, Math.sin(a), 0, Math.cos(a)] : ident, visible: true, ...(s.fade ? { opacity: Math.min(0.9, 0.3 + t) } : {}) };
    }
    o.patch?.(f, inst);
    frames.push({ scene: 0, camera: o.camera ? o.camera(f) : orbit(f), inst, highlight: o.highlight ? o.highlight(f) : null });
  }
  return { fps: FPS, aspect: ASPECT, model, frames, scenes: [{ index: 0, start: 0, length: o.frames, assembly: true, model: true }] };
}
/** 좋은 입력: 부품이 순서대로, 위에서 14프레임 내려와 끼워진다 (16프레임마다 하나) */
const good = (n = 12, over: Partial<Spec> = {}, o: Partial<Opts> = {}) => {
  const model = o.model ?? bricks(3); const specs = model.instances.slice(0, n).map((inst, i) => ({ id: inst.id, start: 10 + i * 16, frames: 14, from: [0, 30, 0] as Vec3, ...over }));
  return series(model, specs, { frames: 10 + n * 16 + 30, ...o });
};
const by = (s: AsmSeries) => Object.fromEntries(measureSeries(s).metrics.map((m) => [m.id, m]));

describe('good synthetic input passes every metric', () => {
  const m = by(good());
  for (const id of ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12']) it(id, () => expect(m[id]!.pass, `${id}: ${m[id]!.summary}`).toBe(true));
  it('reads the flight the way it was built', () => {
    expect(partLives(good())).toHaveLength(12);
    expect(m.M3!.values).toMatchObject({ flown: 12, individuals: 12, minFrames: 15 });
    expect(m.M3!.values.medianTravel).toBeGreaterThan(C.flight.minTravelFrac * 3);
    expect(m.M5!.values).toMatchObject({ measured: 12, off: 0 });
    expect(m.M12!.values.idleS).toBeLessThan(C.idle.maxIdleS);
  });
});

describe('M1 penetration', () => {
  it('a part sliding in sideways through a placed neighbour fails', () => {
    const model = bricks(3); const specs = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 16, frames: 14, from: (i === 5 ? [-40, 0, 0] : [0, 30, 0]) as Vec3 }));
    const r = by(series(model, specs, { frames: 250 })).M1!;
    expect(r.pass).toBe(false); expect(r.values.hitParts).toBeGreaterThanOrEqual(1); expect(r.values.deepest).toBeGreaterThan(0.3);
  });
  it('the same part coming from above is clean', () => expect(by(good()).M1!.values).toMatchObject({ hitParts: 0, floorParts: 0 }));
  it('a part dipping below the floor fails', () => {
    const model = bricks(1); const specs = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 16, frames: 14, from: (i === 2 ? [0, -30, 0] : [0, 30, 0]) as Vec3 }));
    const r = by(series(model, specs, { frames: 100 })).M1!;
    expect(r.pass).toBe(false); expect(r.values.floorParts).toBe(1);
  });
  it('is not measurable without part boxes', () => {
    const noBox = modelInfoOf(bricks(1).bounds, bricks(1).instances.map((i) => ({ ...i, part: 0 })), { parts: [{ designation: '3003', name: 'Brick' }] });
    expect(by(good(4, {}, { model: noBox })).M1!.pass).toBeNull();
  });
});

describe('M2 in-place appearance', () => {
  it('parts that just appear fail', () => {
    const model = bricks(3); const specs = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 16, frames: 0, from: [0, 0, 0] as Vec3 }));
    // frames 0 → 부품은 start에서 바로 제자리 (안 보이다 보임)
    const s = series(model, specs.map((x) => ({ ...x })), { frames: 250, patch: (f, inst) => { for (const sp of specs) if (f === sp.start) delete inst[sp.id]; } });
    const r = by(s).M2!; expect(r.pass).toBe(false); expect(r.values).toMatchObject({ assembled: 12, inPlace: 12, inPlaceFrac: 1 });
    expect(by(s).M3!.pass).toBeNull(); // 날아오는 부품이 없으니 비행은 잴 것이 없다
  });
  it('a few pops among many flights stay under the limit', () => {
    const model = bricks(5); const n = model.instances.length; const s = good(n, {}, { model, patch: (f, inst) => { if (f >= 10 + 3 * 16) delete inst.p3; } });
    // p3는 start 프레임에 바로 제자리로 나타난다 → 1/20 = 5% (한도 이하)
    expect(by(s).M2!.values.inPlace).toBe(1); expect(by(s).M2!.pass).toBe(true);
  });
});

describe('M3 visible flight per part', () => {
  it('six-frame, 12mm flights fail (the owner symptom)', () => {
    const r = by(good(12, { frames: 6, from: [0, 12, 0] })).M3!;
    expect(r.pass).toBe(false); expect(r.values.tooShort).toBe(12); expect(r.values.medianFrames).toBeLessThan(C.flight.minFramesIndividual);
  });
  it('a short travel on screen fails even with enough frames', () => {
    const r = by(good(12, { frames: 14, from: [0, 2, 0] })).M3!;
    expect(r.pass).toBe(false); expect(r.values.tooShortTravel).toBeGreaterThan(0); expect(r.values.tooFewFrames).toBe(0);
  });
  it('a burst may be short (6 frames) when many start together, an individual may not', () => {
    const model = bricks(3); const burst = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 2, frames: 6, from: [0, 30, 0] as Vec3 }));
    const r = by(series(model, burst, { frames: 120 })).M3!; expect(r.values.bursts).toBe(12); expect(r.values.tooFewFrames).toBe(0);
    const lone = by(good(12, { frames: 6, from: [0, 30, 0] })).M3!; expect(lone.values.tooFewFrames).toBe(12);
  });
});

describe('M4 support', () => {
  it('a brick that lands in mid air fails', () => {
    const model = bricks(3, [{ x: 0, y: 60, z: 0 }]); const r = by(good(13, {}, { model })).M4!;
    expect(r.pass).toBe(false); expect(r.values.unsupported).toBe(1);
  });
  it('a lump of two bricks landing on the model together is supported', () => {
    const model = bricks(1, [{ x: 0, y: 9.6, z: 0 }, { x: 16, y: 9.6, z: 0 }]); // 둘이 같은 프레임에 1층 위로
    const specs = model.instances.map((inst, i) => ({ id: inst.id, start: i < 4 ? 10 + i * 16 : 100, frames: 14, from: [0, 30, 0] as Vec3 }));
    expect(by(series(model, specs, { frames: 160 })).M4!.pass).toBe(true);
  });
  it('the same two bricks landing before their support fail', () => {
    const model = bricks(1, [{ x: 0, y: 9.6, z: 0 }, { x: 16, y: 9.6, z: 0 }]);
    const specs = model.instances.map((inst, i) => ({ id: inst.id, start: i < 4 ? 100 + i * 16 : 10, frames: 14, from: [0, 30, 0] as Vec3 }));
    expect(by(series(model, specs, { frames: 200 })).M4!.values.unsupported).toBe(2);
  });
});

describe('M5 press-in axis', () => {
  it('coming in at 45° to the stud axis fails', () => {
    const r = by(good(12, { from: [30, 30, 0] })).M5!; expect(r.pass).toBe(false); expect(r.values.worstAngleDeg).toBeGreaterThan(40); expect(r.values.offAxis).toBe(12);
  });
  it('still turning while pressing fails', () => {
    const r = by(good(12, { spin: 90 })).M5!; expect(r.pass).toBe(false); expect(r.values.stillTurning).toBe(12); expect(r.values.offAxis).toBe(0);
  });
});

describe('M6 start and end rest', () => {
  it('a part left off its seat in the last frame fails', () => {
    const s = good(12, {}, { patch: (f, inst) => { if (f === 10 + 12 * 16 + 29) inst.p3 = { offset: [0, 5, 0], rotation: ident, visible: true }; } });
    const r = by(s).M6!; expect(r.pass).toBe(false); expect(r.values.endResidual).toBe(1);
  });
  it('a model hovering above the floor in the first frame fails', () => {
    const r = by(good(12, {}, { patch: (f, inst) => { if (f === 0) inst.p0 = { offset: [0, 20, 0], rotation: ident, visible: true }; } })).M6!;
    expect(r.pass).toBe(false); expect(r.values.startLiftMm).toBeCloseTo(20, 5);
  });
});

describe('M7 colour and opacity', () => {
  it('parts that fade in see-through fail', () => { const r = by(good(12, { fade: true })).M7!; expect(r.pass).toBe(false); expect(r.values.fadeParts).toBe(12); });
  it('a strong highlight and a flash fail', () => {
    const r = by(good(12, {}, { highlight: (f) => (f >= 60 && f < 62 ? { amount: 1, dimOthers: 0 } : null) })).M7!;
    expect(r.pass).toBe(false); expect(r.values.maxHighlight).toBe(1); expect(r.values.maxHighlightStep).toBe(1);
  });
  it('dimming the other parts fails', () => expect(by(good(12, {}, { highlight: () => ({ amount: 0, dimOthers: 0.3 }) })).M7!.pass).toBe(false));
});

describe('M8 camera speed and acceleration', () => {
  it('a 20 degree whip in one frame fails', () => {
    const r = by(good(12, {}, { camera: (f) => orbit(f, { yaw0: f < 100 ? 35 : 55 }) })).M8!;
    expect(r.pass).toBe(false); expect(r.values.maxSpeedDegPerS).toBeGreaterThan(C.camera.maxSpeedDegPerS); expect(r.values.maxAccelDegPerS2).toBeGreaterThan(C.camera.maxAccelDegPerS2);
  });
  it('a slow orbit passes', () => expect(by(good()).M8!.values.maxSpeedDegPerS).toBeLessThan(5));
});

describe('M9 new parts per frame', () => {
  it('twelve parts appearing in the same frame fail', () => {
    const model = bricks(3); const specs = model.instances.map((inst) => ({ id: inst.id, start: 20, frames: 14, from: [0, 30, 0] as Vec3 }));
    const r = by(series(model, specs, { frames: 100 })).M9!; expect(r.pass).toBe(false); expect(r.values.maxNew).toBe(12);
  });
});

describe('M10 flying parts in frame', () => {
  it('a camera too close to see the flights fails', () => {
    const r = by(good(12, {}, { camera: (f) => orbit(f, { dist: 60 }) })).M10!; expect(r.pass).toBe(false); expect(r.values.inFrame).toBeLessThan(C.frame.minInFrame);
  });
  it('a camera inside the model box fails', () => {
    const r = by(good(12, {}, { camera: () => ({ position: [16, 14, 16], target: [16, 14, 100], fov: 40 }) })).M10!; expect(r.pass).toBe(false); expect(r.values.cameraInside).toBeGreaterThan(0);
  });
});

describe('M11 recomposition during flight', () => {
  it('a 40 degree re-framing while parts fly fails, the same move in a quiet stretch passes', () => {
    const swing = (at: number) => (f: number) => orbit(f, { yaw0: 35 + 40 * Math.min(1, Math.max(0, (f - at) / 15)) });
    expect(by(good(12, {}, { camera: swing(100) })).M11!.pass).toBe(false);
    expect(by(good(12, {}, { camera: swing(10 + 12 * 16 + 5) })).M11!.pass).toBe(true); // 마지막 도착 뒤
  });
});

describe('M12 idle stretch', () => {
  it('nothing moving for a second fails', () => {
    const model = bricks(3); const specs = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 16 + (i >= 6 ? 30 : 0), frames: 14, from: [0, 30, 0] as Vec3 }));
    const r = by(series(model, specs, { frames: 300 })).M12!; expect(r.pass).toBe(false); expect(r.values.idleS).toBeGreaterThan(0.9);
  });
  it('a camera that turns during the stop is a rotation beat, not an idle stretch', () => {
    const model = bricks(3); const specs = model.instances.map((inst, i) => ({ id: inst.id, start: 10 + i * 16 + (i >= 6 ? 30 : 0), frames: 14, from: [0, 30, 0] as Vec3 }));
    const turn = (f: number) => orbit(f, { yaw0: 35 + Math.min(60, Math.max(0, (f - 100) * 2)) }); // 100~130프레임: 초당 120도
    const r = by(series(model, specs, { frames: 300, camera: turn })).M12!; expect(r.values.idleS).toBeLessThan(C.idle.maxIdleS + 0.3);
    expect(r.values.partIdleS).toBeGreaterThan(0.9); // 부품만 보면 멈춰 있다
  });
});

// ── 실제 템플릿: evaluate를 그대로 훑는다 ──
describe('collectSeries on real templates (same evaluate as the preview and the export)', () => {
  const model = cube(); const slugs = ['cinematic-reveal', 'assembly-preview', 'satisfying-build-v2', 'build-story', 'exploded-assembly', 'dynamic-assembly'] as const;
  const build = (slug: string) => buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', partCount: model.instances.length, model, hasBuildSteps: true } as never).snapshot;
  for (const slug of slugs) it(`${slug}: nineteen metrics, an assembly scene, deterministic`, () => {
    const snap = build(slug); const a = measureSeries(collectSeries(snap, model)); const b = measureSeries(collectSeries(snap, model));
    expect(a.metrics.map((m) => m.id)).toEqual(['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12', 'M15', 'M16', 'M17', 'M18', 'M19', 'M21', 'M22']);
    expect(a.metrics.filter((m) => m.id === 'M16' || m.id === 'M17').map((m) => m.pass), 'no zone table').toEqual([null, null]);
    expect(a.assemblyScenes).toBeGreaterThan(0); expect(a.frames).toBe(snap.durationFrames); expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.passed + a.failed + a.unmeasured).toBe(19);
    expect(a.metrics.find((m) => m.id === 'M6')!.pass, 'every template ends with all parts seated').toBe(true);
    expect(partLives(collectSeries(snap, model)).length).toBeGreaterThan(model.instances.length * 0.5);
  }, 60_000);
});
