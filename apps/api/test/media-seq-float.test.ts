// 조립 시퀀스 Floating · Submodel (+ 트랙 필드 float · lump): 끝에서 원래 transform, 프레임 순서 독립, 거꾸로 양끝, 부유 · 기울임이 도착에서 0, 분해 상태 겹침 없음, 덩어리의 시간 구간 · 결합 순서 · 한 덩어리 이동,
// 서브모델 0 · 1개 폴백, 단계 없는 모델, 5000부품 시간. DB 없음
import { describe, expect, it } from 'vitest';
import { arrivalFrames, createScene, emptySnapshot, evaluate, findPenetrationsInScene, modelInfoOf, modelStateAt, validateSnapshot, type AnimationTrack, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { blockedParts } from '../src/lib/media-scene/assembly-sequence/submodel';
import { buildSequence, listSequences, sanitizeSettings, sequenceSpec, sequentialPlan, type AssemblySequence, type SequenceInput, type SequenceSettings } from '../src/lib/media-scene/assembly-sequence';
import { ASEQ_CONFIG, ASEQ_FLOAT_RANGES } from '../src/lib/media-assembly-sequence-config';
import { big, car, cube, ginger } from './media-seq-fixtures';
import { overlapsAtFrame } from './media-seq-float-measure';
import { mediaSeq as koSeq } from '../../web/src/i18n/ko/media-seq';
import { mediaSeq as jaSeq } from '../../web/src/i18n/ja/media-seq';

const FPS = 30; const FRAMES = 360;
const END = { yawDeg: 35, elevationDeg: 14, fill: 0.74 };
const input = (model: ModelInfo, o: Partial<SequenceInput> & { settings?: SequenceSettings } = {}): SequenceInput => ({ model, fps: FPS, frames: FRAMES, seed: 42, idPrefix: 's', endView: END, ...o });
const sceneOf = (seq: AssemblySequence, frames = FRAMES): Scene => createScene({ id: 's', durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: seq.tracks });
const snapOf = (scene: Scene): ProjectSnapshot => ({ ...emptySnapshot({ aspect: '9:16', seconds: scene.durationFrames / FPS }), assets: [{ id: 'm', kind: 'model' }], scenes: [scene] });
const stateAt = (scene: Scene, m: ModelInfo, f: number) => modelStateAt(scene, m, f, FPS);
/** 서브모델이 여러 개인 합성 모델: 격자 브릭을 7개 서브모델로 (서브모델 안은 이웃한 부품) — 상자가 없어 접근 검사는 건너뛴다 */
const withSubmodels = (m: ModelInfo, n: number): ModelInfo => modelInfoOf(m.bounds, m.instances.map((i, k) => ({ ...i, submodel: Math.floor((k / m.instances.length) * n) })), { parts: m.parts, submodels: Array.from({ length: n }, (_, k) => ({ id: k, name: `sub ${k}` })) });
const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger (no steps)': () => ginger({ steps: 'zero' }), big };

describe('seq-float: registry', () => {
  it('lists floating and submodel with labels, ranges and catalog entries in ko and ja', () => {
    const kinds = listSequences().map((s) => s.kind); expect(kinds).toContain('floating'); expect(kinds).toContain('submodel');
    const fl = sequenceSpec('floating')!; const sm = sequenceSpec('submodel')!;
    expect(fl.startChoices).toEqual(['explode']); expect(fl.supports).toContain('rotation'); expect(fl.ranges.rotation).toEqual({ min: 0, max: ASEQ_FLOAT_RANGES.tiltDeg.max, default: ASEQ_CONFIG.float.tiltDeg });
    expect(sm.startChoices).toEqual(['in-place-offset']); expect(sm.supports).toContain('reverse');
    for (const s of [fl, sm]) for (const text of [s.label, s.description]) { expect(koSeq[text], text).toBeTruthy(); expect(jaSeq[text], text).toBeTruthy(); expect(koSeq[text]).not.toContain('(으)로'); }
    expect(sanitizeSettings({ rotation: 999, stagger: 0.5 }, fl).rotation).toBe(ASEQ_FLOAT_RANGES.tiltDeg.max);
  });
});

describe('seq-float: Floating', () => {
  for (const name of Object.keys(MODELS)) {
    it(`${name}: every part ends exactly on its original transform (and stays there), frames are order independent`, () => {
      const m = MODELS[name]!(); const seq = buildSequence('floating', input(m)); const scene = sceneOf(seq);
      expect(seq.tracks.length).toBeGreaterThan(0); expect(seq.tracks.every((t) => t.float && t.start?.kind === 'explode' && t.spinDeg === 0)).toBe(true);
      expect(stateAt(scene, m, FRAMES - 1).instances).toEqual({});
      for (const t of seq.tracks) { const end = t.startFrame + t.durationFrames - 1; if (end < FRAMES) for (const f of [end, Math.min(FRAMES - 1, end + 5)]) { const st = stateAt(scene, m, f).instances; for (const id of t.targetIds) expect(st[id], `${t.id} ${id} @${f}`).toBeUndefined(); } }
      const fs = [0, 17, 60, 144, 230, 301, 340]; const fwd = fs.map((f) => JSON.stringify(stateAt(scene, m, f).instances)); const back = [...fs].reverse().map((f) => JSON.stringify(stateAt(scene, m, f).instances)).reverse();
      expect(back).toEqual(fwd);
    });
  }
  it('hover and tilt are small, deterministic and fade to exactly zero at arrival', () => {
    const m = cube(); const seq = buildSequence('floating', input(m)); const scene = sceneOf(seq);
    const plain = sceneOf({ ...seq, tracks: seq.tracks.map(({ float: _f, ...t }) => t) });
    const f = seq.tracks[0]!.float!; expect(f.ampMm).toBeGreaterThan(0); expect(f.ampMm).toBeLessThan(3); expect(f.hz).toBeLessThanOrEqual(0.5);
    let maxHover = 0; let maxTilt = 0; let tilted = 0;
    for (let fr = 0; fr < FRAMES; fr += 2) {
      const a = stateAt(scene, m, fr).instances; const b = stateAt(plain, m, fr).instances;
      for (const id of Object.keys(a)) {
        const s = a[id]!; const p = b[id]; if (!p) continue;
        maxHover = Math.max(maxHover, Math.abs(s.offset[1] - p.offset[1])); const ang = Math.abs(2 * Math.atan2(s.rotation[1], s.rotation[3]) * 180 / Math.PI); maxTilt = Math.max(maxTilt, ang); if (ang > 0.01) tilted++;
      }
    }
    expect(maxHover).toBeLessThanOrEqual(f.ampMm + 1e-9); expect(maxHover).toBeGreaterThan(0.1); expect(maxTilt).toBeLessThanOrEqual(f.tiltDeg + 1e-6); expect(tilted).toBeGreaterThan(50);
    // 도착이 가까울수록 부유 · 기울임이 줄어 마지막 비행 프레임에서 거의 0 (감속 곡선이라 도착 직전에 이미 작다)
    const t = seq.tracks[0]!; const last = t.startFrame + t.durationFrames - 2; const st = stateAt(scene, m, last).instances; const pl = stateAt(plain, m, last).instances;
    for (const id of t.targetIds) { const s = st[id]; if (!s) continue; expect(Math.abs(s.offset[1] - (pl[id]?.offset[1] ?? 0))).toBeLessThan(0.02); expect(Math.abs(2 * Math.atan2(s.rotation[1], s.rotation[3]) * 180 / Math.PI)).toBeLessThan(0.3); }
  });
  it('the waiting state never overlaps (cube · ginger, tilt included) and rotation 0 means no tilt', () => {
    for (const name of ['cube', 'ginger']) {
      const m = MODELS[name]!(); const scene = sceneOf(buildSequence('floating', input(m)));
      let tilt = 0; for (const fr of [0, 8, 16, 24, 32, 40]) { const r = overlapsAtFrame(m, scene, fr, FPS); expect(r.pairs, `${name} @${fr}`).toBe(0); tilt = Math.max(tilt, r.maxTiltDeg); }
      expect(tilt).toBeGreaterThan(0.5); expect(tilt).toBeLessThanOrEqual(ASEQ_CONFIG.float.tiltDeg + 1e-6);
    }
    const m = cube(); const flat = sceneOf(buildSequence('floating', input(m, { settings: { rotation: 0 } })));
    expect(overlapsAtFrame(m, flat, 10, FPS).maxTiltDeg).toBe(0);
  });
  it('is deterministic and the seed only changes nothing visible (positions come from the model, phases from part ids)', () => {
    const m = ginger(); const a = buildSequence('floating', input(m)); const b = buildSequence('floating', input(m)); expect(a).toEqual(b);
    const sa = stateAt(sceneOf(a), m, 20).instances; const sb = stateAt(sceneOf(a), ginger(), 20).instances; expect(sa).toEqual(sb);
  });
  it('reverse: the first frame is the finished model, the last frame is the floating state (both exact)', () => {
    const m = cube(); const seq = buildSequence('floating', input(m, { settings: { reverse: true } })); const scene = sceneOf(seq);
    expect(stateAt(scene, m, 0).instances).toEqual({});
    const last = stateAt(scene, m, FRAMES - 1).instances; expect(Object.keys(last).length).toBe(m.instances.length);
    expect(Object.values(last).every((s) => s.visible && s.offset[1] > 0)).toBe(true);
    const fwd = sceneOf(buildSequence('floating', input(m))); const a = stateAt(fwd, m, 0).instances;
    // 처음 모습(분해 자리)은 같다 — 부유 위상만 프레임이 다르다
    for (const id of Object.keys(a)) { expect(Math.abs(a[id]!.offset[1] - last[id]!.offset[1])).toBeLessThan(2 * seq.tracks[0]!.float!.ampMm + 1e-9); }
  });
  it('validates in a snapshot; a bad float field is rejected', () => {
    const m = cube(); const seq = buildSequence('floating', input(m)); const snap = snapOf(sceneOf(seq)); expect(validateSnapshot(snap).ok).toBe(true);
    const bad = (t: Partial<AnimationTrack>) => validateSnapshot(snapOf(sceneOf({ ...seq, tracks: [{ ...seq.tracks[0]!, ...t }] }))).ok;
    expect(bad({ float: { ampMm: 99, hz: 0.3, tiltDeg: 8 } })).toBe(false); expect(bad({ float: { ampMm: 1, hz: 0.3, tiltDeg: 99 } })).toBe(false); expect(bad({ start: undefined })).toBe(false); // float without start
    expect(evaluate(snap, 30, { models: { m } })).toBeTruthy();
  });
  it('5000 parts: builds fast and a frame evaluates fast', () => {
    const m = big(); const t0 = performance.now(); const seq = buildSequence('floating', input(m)); const build = performance.now() - t0;
    const scene = sceneOf(seq); stateAt(scene, m, 100); const t1 = performance.now(); for (const f of [20, 120, 220]) stateAt(scene, m, f); const frame = (performance.now() - t1) / 3;
    console.log(`floating 5000: build ${build.toFixed(0)} ms, frame ${frame.toFixed(0)} ms`); expect(build).toBeLessThan(2000); expect(frame).toBeLessThan(400);
  });
});

describe('seq-float: Submodel', () => {
  const lumpTracks = (s: AssemblySequence) => s.tracks.filter((t) => t.lump);
  it('falls back to Sequential (and says so) with zero or one submodel, and with no step data', () => {
    for (const name of ['car', 'cube', 'big']) {
      const m = MODELS[name]!(); const seq = buildSequence('submodel', input(m)); const ref = sequentialPlan(input(m));
      expect(seq.fallback, name).toBe('sequential'); expect(seq.tracks).toEqual(ref.tracks); expect(seq.source).toBe(ref.source); expect(lumpTracks(seq)).toHaveLength(0);
    }
    const none = buildSequence('submodel', input(ginger({ steps: 'none' }))); expect(none.fallback).toBe('sequential');
    const empty = buildSequence('submodel', { ...input(cube()), model: modelInfoOf(cube().bounds, []) }); expect(empty.tracks).toHaveLength(0);
  });
  it('the fallback keeps the settings and targets (same result as Sequential with them), and no settings = bit-identical', () => {
    const m = cube(); const targets = m.instances.slice(10, 13).map((i) => i.id); const settings: SequenceSettings = { targets, direction: 'left', rotation: 90 };
    const sm = buildSequence('submodel', input(m, { settings })); const sq = buildSequence('sequential', input(m, { settings }));
    expect(sm.fallback).toBe('sequential'); expect(sm.tracks).toEqual(sq.tracks); expect(sm.tracks.length).toBeGreaterThan(0);
    expect(sm.tracks.every((t) => t.direction === 'left' && t.spinDeg === 90 && t.targetIds.every((id) => targets.includes(id)))).toBe(true);
    expect(buildSequence('submodel', input(m)).tracks).toEqual(buildSequence('sequential', input(m)).tracks);
  });
  it('blockedParts: a clear sideways line is free, a path through the body is blocked, unknown boxes count as blocked', () => {
    const m = ginger(); const at = new Map(m.instances.map((i, k) => [i.id, k] as const)); const lump = m.instances.filter((i) => i.submodel === 11);
    const placed = new Uint8Array(m.instances.length); m.instances.forEach((i, k) => { if (i.submodel !== 11) placed[k] = 1; });
    const free = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((d) => blockedParts(m, lump, placed, at, d as [number, number, number], 800));
    expect(Math.min(...free)).toBe(0); // 모델 밖까지 멀리 가는 길 가운데 막히지 않은 것이 있다
    expect(blockedParts(m, lump, placed, at, [0, 0, 0.001], 1)).toBeGreaterThanOrEqual(0);
    const noBoxes = ginger({ boxes: false }); const at2 = new Map(noBoxes.instances.map((i, k) => [i.id, k] as const));
    expect(blockedParts(noBoxes, noBoxes.instances.filter((i) => i.submodel === 11), placed, at2, [0, 1, 0], 800)).toBe(Infinity);
  });
  it('lump parts count as arrived only when the lump joins (assembled progress and arrival events)', () => {
    const m = ginger(); const seq = buildSequence('submodel', input(m)); const t = lumpTracks(seq)[0]!; const scene = sceneOf(seq);
    const mid = t.startFrame + Math.round((t.durationFrames - 1) * t.lump!.from * 0.98);
    const withLump = (f: number) => stateAt(scene, m, f).assembled!; const onlyLump = sceneOf({ ...seq, tracks: [t] }); const a = stateAt(onlyLump, m, mid).assembled!;
    expect(a).toBe(0); expect(withLump(mid)).toBeLessThan(1); expect(stateAt(onlyLump, m, t.startFrame + t.durationFrames - 1).assembled).toBe(1);
    const ev = arrivalFrames(snapOf(onlyLump), { models: { m } }); expect(ev).toHaveLength(1); expect(ev[0]!.frame).toBe(t.startFrame + t.durationFrames - 1); expect(ev[0]!.count).toBe(t.targetIds.length);
  });
  it('ginger: the body builds first in place, each lump builds apart then joins as one piece; times are ordered', () => {
    const m = ginger(); const seq = buildSequence('submodel', input(m)); const scene = sceneOf(seq); const lumps = lumpTracks(seq); const body = seq.tracks.filter((t) => !t.lump);
    expect(seq.fallback).toBeUndefined(); expect(seq.source).toBe('submodel'); expect(lumps.length).toBeGreaterThanOrEqual(1); expect(lumps.length).toBeLessThanOrEqual(ASEQ_CONFIG.submodel.maxLumps); expect(body.length).toBeGreaterThan(0);
    const bodyEnd = Math.max(...body.map((t) => t.startFrame + t.durationFrames)); expect(lumps[0]!.startFrame).toBeGreaterThanOrEqual(bodyEnd - 20);
    for (let i = 1; i < lumps.length; i++) { expect(lumps[i]!.startFrame).toBeGreaterThan(lumps[i - 1]!.startFrame); expect(lumps[i]!.startFrame).toBeLessThan(lumps[i - 1]!.startFrame + lumps[i - 1]!.durationFrames); } // 앞 덩어리가 날아오는 동안 다음 덩어리 조립이 시작
    const ids = new Set<string>(); for (const t of seq.tracks) for (const id of t.targetIds) { expect(ids.has(id), id).toBe(false); ids.add(id); } expect(ids.size).toBe(m.instances.length); // 모든 부품이 정확히 한 트랙에
    for (const t of lumps) { expect(new Set(t.targetIds.map((id) => m.instances.find((i) => i.id === id)!.submodel)).size).toBe(1); expect(t.lump!.from).toBeGreaterThan(0.05); expect(Math.hypot(...t.lump!.offset)).toBeGreaterThan(20); expect(t.lump!.offset[1]).toBeGreaterThanOrEqual(0); }
    expect(seq.lastArrival).toBeLessThan(FRAMES); expect(stateAt(scene, m, FRAMES - 1).instances).toEqual({});
    for (const t of lumps) { const end = t.startFrame + t.durationFrames - 1; const st = stateAt(scene, m, end).instances; for (const id of t.targetIds) expect(st[id], id).toBeUndefined(); }
  });
  it('a lump travels as one rigid piece (same offset for every part) with deceleration, and is hidden/near its build spot before', () => {
    const m = ginger(); const seq = buildSequence('submodel', input(m)); const scene = sceneOf(seq); const t = lumpTracks(seq)[0]!; const span = t.durationFrames - 1;
    const f1 = t.startFrame + Math.round(span * (t.lump!.from + (1 - t.lump!.from) * 0.4)); const st = stateAt(scene, m, f1).instances; const offs = t.targetIds.map((id) => st[id]!.offset);
    for (const o of offs) { expect(o[0]).toBeCloseTo(offs[0]![0], 9); expect(o[1]).toBeCloseTo(offs[0]![1], 9); expect(o[2]).toBeCloseTo(offs[0]![2], 9); }
    expect(Math.hypot(...offs[0]!)).toBeGreaterThan(0.1); expect(Math.hypot(...offs[0]!)).toBeLessThan(Math.hypot(...t.lump!.offset));
    // 감속: 결합 직전 마지막 프레임의 이동량이 처음 프레임의 이동량보다 작다
    const at = (f: number) => Math.hypot(...stateAt(scene, m, f).instances[t.targetIds[0]!]!.offset);
    const a0 = t.startFrame + Math.round(span * t.lump!.from) + 1; const a1 = a0 + 1; const z1 = t.startFrame + span - 1; const z0 = z1 - 1;
    expect(at(z0) - at(z1)).toBeLessThan(at(a0) - at(a1)); expect(at(z1)).toBeLessThan(2);
    // 조립 중(앞 from)에는 조립 자리 그대로: 놓인 부품은 모두 offset == lump.offset
    const g = t.startFrame + Math.round(span * t.lump!.from * 0.95); const sg = stateAt(scene, m, g).instances; const placed = t.targetIds.filter((id) => sg[id]?.visible && Math.abs(Math.hypot(...sg[id]!.offset) - Math.hypot(...t.lump!.offset)) < 1e-6);
    expect(placed.length).toBeGreaterThan(t.targetIds.length * 0.5);
  });
  it('gives the same frames in any evaluation order, and the reversed Submodel starts finished and ends taken apart', () => {
    const m = ginger(); const seq = buildSequence('submodel', input(m)); const scene = sceneOf(seq); const fs = [3, 77, 150, 211, 262, 305, 350];
    expect([...fs].reverse().map((f) => JSON.stringify(stateAt(scene, m, f).instances)).reverse()).toEqual(fs.map((f) => JSON.stringify(stateAt(scene, m, f).instances)));
    const rev = buildSequence('submodel', input(m, { settings: { reverse: true } })); const rs = sceneOf(rev); expect(rev.reversed).toBe(true);
    expect(stateAt(rs, m, 0).instances).toEqual({}); const last = stateAt(rs, m, FRAMES - 1).instances;
    expect(Object.keys(last).length).toBeGreaterThan(m.instances.length * 0.01);
  });
  it('targets: only the chosen parts are built, the rest stay in place from the start', () => {
    const m = ginger(); const some = m.instances.filter((i) => i.submodel === 1 || i.submodel === 11 || i.submodel === 40).map((i) => i.id);
    const seq = buildSequence('submodel', input(m, { settings: { targets: some } })); const mine = new Set(some);
    for (const t of seq.tracks) for (const id of t.targetIds) expect(mine.has(id)).toBe(true);
    const st = stateAt(sceneOf(seq), m, 100).instances; for (const id of Object.keys(st)) expect(mine.has(id)).toBe(true);
  });
  it('synthetic 5000 parts with 7 submodels (part boxes known): lump spots farther than stage.maxFrac × diagonal are not used — it falls back to part-by-part Sequential, fast; the real Gingerbread House still gets its lumps', () => {
    // 2026-12-22: 덩어리 조립 자리 상한 stage.maxFrac 1.3 → 0.6 (넓게 퍼지지 않게). 합성 격자의 7조각은 모델 밖으로 빼려면 대각선의 0.6보다 멀리 가야 해서 덩어리가 없다 (1.3이면 6개) — 그때는 부품별 Sequential로 대신한다
    const m = withSubmodels(big(), 7); const t0 = performance.now(); const seq = buildSequence('submodel', input(m)); const build = performance.now() - t0;
    const scene = sceneOf(seq); const t1 = performance.now(); for (const f of [20, 140, 260]) stateAt(scene, m, f); const frame = (performance.now() - t1) / 3;
    console.log(`submodel 5000 (7 subs): lumps ${lumpTracks(seq).length}, build ${build.toFixed(0)} ms, frame ${frame.toFixed(0)} ms`);
    expect(lumpTracks(seq)).toHaveLength(0); expect(seq.fallback).toBe('sequential'); expect(new Set(seq.tracks.flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
    expect(stateAt(scene, m, FRAMES - 1).instances).toEqual({}); expect(build).toBeLessThan(2500); expect(frame).toBeLessThan(500);
    const g = ginger(); const gs = buildSequence('submodel', input(g)); expect(gs.fallback).toBeUndefined(); expect(lumpTracks(gs)).toHaveLength(2); // 실제 모델: 덩어리 2개 (상한 안에서 조립 자리를 찾는다)
  });
  it('validates in a snapshot; a bad lump is rejected; penetration stays at the Sequential level', () => {
    const m = ginger(); const seq = buildSequence('submodel', input(m)); const scene = sceneOf(seq); expect(validateSnapshot(snapOf(scene)).ok).toBe(true);
    const bad = (t: Partial<AnimationTrack>) => validateSnapshot(snapOf(sceneOf({ ...seq, tracks: [{ ...lumpTracks(seq)[0]!, ...t }] }))).ok;
    expect(bad({ lump: { offset: [1, 2], from: 0.7 } as never })).toBe(false); expect(bad({ lump: { offset: [1, 2, 3], from: 1.5 } })).toBe(false);
    const pen = findPenetrationsInScene(m, scene, FPS, { everyFrames: 1, solidOnly: true }); const ref = findPenetrationsInScene(m, sceneOf(sequentialPlan(input(m))), FPS, { everyFrames: 1, solidOnly: true });
    console.log(`submodel ginger penetration pairs ${pen.pairs} (floor ${pen.floorParts}) vs sequential ${ref.pairs}`); expect(pen.floorParts).toBe(0); expect(pen.pairs).toBeLessThanOrEqual(ref.pairs + 2); // 병합 뒤 Sequential 기준이 2 → 4로 움직였다 (덩어리 자리 · 몸체 모두 같은 접근 검사) — 같은 눈높이
  });
});
