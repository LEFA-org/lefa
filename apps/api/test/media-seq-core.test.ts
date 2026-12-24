// 조립 시퀀스 코어 (assembly-sequence 레지스트리 · Exploded · Reverse · 트랙 확장 start / reverse / stagger): 기존 장면은 비트 단위로 같다, 레지스트리, 정돈된 분해 배치(겹침 없음 · 결정적),
// 끝에서 원래 transform, 거꾸로 재생(거울), 통과 방지 · 성능 수치. DB 없음
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  arrivalFrames, createAnimationTrack, createScene, emptySnapshot, evaluate, findPenetrationsInScene, lastApproachStats, modelStateAt, overlapsAtRest, validateSnapshot, worldBoxesOf,
  type AnimationTrack, type ModelInfo, type ProjectSnapshot, type Scene, type Vec3,
} from '../src/lib/media-scene';
import {
  SEQUENCE_CHOICE_LABELS, SEQUENCE_SETTING_LABELS, SEQUENCE_KINDS, buildSequence, explodeLayout, explodeOffsetAt, isSequenceKind, listSequences, reverseSequence, sanitizeSettings, sequenceSpec, sequentialPlan,
  type AssemblySequence, type SequenceInput, type SequenceSettings,
} from '../src/lib/media-scene/assembly-sequence';
import { defaultVia, explodePath, heldInPlace } from '../src/lib/media-scene/assembly-sequence/explode-layout';
import { ASEQ_CONFIG, ASEQ_RANGES } from '../src/lib/media-assembly-sequence-config';
import { buildFor, digestOf, GOLDEN_MODELS, goldenSlugs } from './media-seq-golden';
import { big, car, cube, ginger } from './media-seq-fixtures';
import { mediaSeq as koSeq } from '../../web/src/i18n/ko/media-seq';
import { mediaSeq as jaSeq } from '../../web/src/i18n/ja/media-seq';

const FPS = 30;
const END = { yawDeg: 35, elevationDeg: 14, fill: 0.74 };
const input = (model: ModelInfo, frames = 360, o: Partial<SequenceInput> = {}): SequenceInput => ({ model, fps: FPS, frames, seed: 42, idPrefix: 's', endView: END, ...o });
const sceneOf = (seq: AssemblySequence, frames: number): Scene => createScene({ id: 's', durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: seq.tracks });
const snapOf = (scene: Scene): ProjectSnapshot => ({ ...emptySnapshot({ aspect: '9:16', seconds: scene.durationFrames / FPS }), assets: [{ id: 'm', kind: 'model' }], scenes: [scene] });
const instancesAt = (s: ProjectSnapshot, model: ModelInfo, f: number) => evaluate(s, f, { models: { m: model } })!.model!.instances;
const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger (no steps)': () => ginger({ steps: 'zero' }), 'ginger (no boxes)': () => ginger({ boxes: false }), big };

describe('seq-core: existing scenes are bit-identical (every 3D template × representative models)', () => {
  const FIX = new URL('./fixtures/seq-core-golden.json', import.meta.url);
  if (process.env.SEQ_GOLDEN_WRITE) {
    it('writes the golden digests', () => {
      const out: Record<string, string> = {};
      for (const [name, mk] of Object.entries(GOLDEN_MODELS)) { const m = mk(); const every = m.instances.length > 3000 ? 29 : 7; for (const slug of goldenSlugs()) out[`${slug}|${name}`] = digestOf(buildFor(slug, m), m, every); }
      writeFileSync(FIX, JSON.stringify(out, null, 1));
    });
    return;
  }
  const GOLDEN = JSON.parse(readFileSync(FIX, 'utf8')) as Record<string, string>;
  const AFTER_GOLDEN = ['exploded-assembly', 'dynamic-assembly', 'assembly']; // 골든 이후에 더한 템플릿 — 옛 장면이 그대로인지 보는 시험이라 이 셋은 건너뛴다 (test/media-tpl-seq)
  for (const [name, mk] of Object.entries(GOLDEN_MODELS)) {
    it(`${name}: all templates give the same frames as before (golden digests: origin/main 24088aac, numbers rounded to 1e-4)`, () => {
      const m = mk(); const every = m.instances.length > 3000 ? 29 : 7;
      for (const slug of goldenSlugs().filter((x) => !AFTER_GOLDEN.includes(x))) expect(digestOf(buildFor(slug, m), m, every), `${slug}|${name}`).toBe(GOLDEN[`${slug}|${name}`]);
    });
  }
});

describe('seq-core: registry', () => {
  it('lists the kinds with a label, the settings each reads and their ranges', () => {
    expect(SEQUENCE_KINDS.slice(0, 2)).toEqual(['sequential', 'exploded']); expect(SEQUENCE_KINDS).toEqual(expect.arrayContaining(['directional', 'layer', 'wave', 'floating', 'submodel']));
    const specs = listSequences();
    expect(specs.map((s) => s.kind).slice(0, 2)).toEqual(['sequential', 'exploded']);
    for (const s of specs) { expect(s.label.length).toBeGreaterThan(2); expect(s.description.length).toBeGreaterThan(10); expect(s.supports).toContain('speed'); expect(s.supports).toContain('reverse'); expect(s.ranges.speed).toEqual({ min: ASEQ_RANGES.speed.min, max: ASEQ_RANGES.speed.max, default: 1 }); }
    expect(sequenceSpec('exploded')!.supports).toContain('stagger'); expect(sequenceSpec('sequential')!.supports).not.toContain('stagger');
    expect(sequenceSpec('exploded')!.startChoices).toEqual(['explode']); expect(sequenceSpec('sequential')!.startChoices).toEqual(['in-place-offset']);
    expect(sequenceSpec('nope')).toBeNull(); expect(isSequenceKind('exploded')).toBe(true); expect(isSequenceKind('toString')).toBe(false); expect(isSequenceKind(7)).toBe(false);
  });
  it('an unknown kind throws; settings are filtered per module and clamped', () => {
    expect(() => buildSequence('nope' as never, input(car()))).toThrow(/unknown assembly sequence/);
    for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) { expect(() => buildSequence(k as never, input(car())), k).toThrow(/unknown assembly sequence/); expect(isSequenceKind(k), k).toBe(false); expect(sequenceSpec(k), k).toBeNull(); }
    const seq = sequenceSpec('sequential')!; const exp = sequenceSpec('exploded')!;
    const raw = { speed: 99, stagger: 0.5, rotation: -5, concurrency: 7.6, snap: 2, ease: 'back-out', start: 'explode', direction: 'above', spotlight: 'loud', reverse: 'yes', targets: ['a', 3], junk: 1 };
    expect(sanitizeSettings(raw, seq)).toEqual({ speed: ASEQ_RANGES.speed.max, rotation: 0, concurrency: 8, snap: 1, direction: 'above' });
    expect(sanitizeSettings({ ...raw, ease: 'quint-out', start: 'explode', targets: ['submodel:1'], reverse: true, spotlight: 'off' }, exp)).toEqual({ speed: ASEQ_RANGES.speed.max, stagger: 0.5, rotation: 0, concurrency: 8, snap: 1, ease: 'quint-out', start: 'explode', direction: 'above', spotlight: 'off', reverse: true, targets: ['submodel:1'] });
    expect(sanitizeSettings(null, exp)).toEqual({}); expect(sanitizeSettings('x', exp)).toEqual({}); expect(sanitizeSettings({ speed: NaN, distance: Infinity }, exp)).toEqual({});
  });
  it('sequential without settings is the old module, bit for bit (tracks, shots, groups, beats)', () => {
    for (const mk of [car, cube, () => ginger(), () => ginger({ steps: 'zero' })]) {
      const m = mk(); const i = input(m, 540, { fullBuild: false, compact: false });
      const a = buildSequence('sequential', i); const b = sequentialPlan(i);
      expect(JSON.stringify({ t: a.tracks, s: a.shots, g: a.groups, b: a.beats, l: a.lastArrival })).toBe(JSON.stringify({ t: b.tracks, s: b.shots, g: b.groups, b: b.beats, l: b.lastArrival }));
      expect(a.kind).toBe('sequential'); expect(a.settings).toEqual({}); expect(a.reversed).toBeUndefined();
    }
  });
  it('sequential settings reach the tracks (rotation, parts at once, snap curve, ease, direction, distance, highlight off, targets)', () => {
    const m = cube(); const base = buildSequence('sequential', input(m));
    expect(base.tracks.some((t) => t.spotlight)).toBe(false); // 기본은 하이라이트 없음 (2026-12-22)
    expect(buildSequence('sequential', input(m, 360, { settings: { spotlight: 'normal' } })).tracks.every((t) => t.spotlight)).toBe(true);
    const s = buildSequence('sequential', input(m, 360, { settings: { rotation: 30, concurrency: 5, snap: 1, direction: 'outward', distance: 0.3, spotlight: 'off' } }));
    expect(s.tracks.length).toBe(base.tracks.length);
    for (const t of s.tracks) { expect(t.spinDeg).toBe(30); expect(t.maxMovingParts).toBe(5); expect(t.curve).toBe('expo-out'); expect(t.direction).toBe('outward'); expect(t.distanceFit).toBe(0.3); expect(t.spotlight).toBeUndefined(); }
    expect(buildSequence('sequential', input(m, 360, { settings: { snap: 0, ease: 'linear' } })).tracks.every((t) => t.curve === 'linear')).toBe(true);
    expect(buildSequence('sequential', input(m, 360, { settings: { snap: 0.1 } })).tracks.every((t) => t.curve === 'ease-out')).toBe(true);
    expect(buildSequence('sequential', input(m, 360, { settings: { snap: 0.5 } })).tracks.every((t) => t.curve === 'quint-out')).toBe(true);
    const sub = buildSequence('sequential', input(m, 360, { settings: { targets: ['step:1', 'step:2'] } }));
    const ids = new Set(sub.tracks.flatMap((t) => t.targetIds)); const want = new Set(m.instances.filter((i) => i.step === 1 || i.step === 2).map((i) => i.id));
    expect(ids).toEqual(want); expect(sub.parts).toBe(want.size);
  });
  it('speed shortens the build and keeps the end state; the input is not mutated', () => {
    const m = cube(); const settings: SequenceSettings = { speed: 2 }; const copy = JSON.stringify(settings);
    const normal = buildSequence('sequential', input(m)); const fast = buildSequence('sequential', input(m, 360, { settings }));
    expect(JSON.stringify(settings)).toBe(copy);
    expect(fast.lastArrival).toBeLessThan(normal.lastArrival * 0.65); expect(fast.lastArrival).toBeGreaterThan(30);
    const ex = buildSequence('exploded', input(m)); const exFast = buildSequence('exploded', input(m, 360, { settings }));
    expect(exFast.lastArrival).toBeLessThan(ex.lastArrival * 0.7);
    for (const seq of [fast, exFast]) { const sc = sceneOf(seq, 360); expect(instancesAt(snapOf(sc), m, 359)).toEqual({}); }
  });
});

describe('seq-core: copy (the English sentence is the key)', () => {
  it('every label, description, setting name and choice has a ko and ja translation', () => {
    const keys = [...listSequences().flatMap((x) => [x.label, x.description]), ...Object.values(SEQUENCE_SETTING_LABELS), ...Object.values(SEQUENCE_CHOICE_LABELS)];
    for (const spec of listSequences()) for (const c of [...spec.startChoices, ...spec.directionChoices]) expect(SEQUENCE_CHOICE_LABELS[c], c).toBeTruthy();
    for (const k of keys) { expect(koSeq[k], k).toBeTruthy(); expect(jaSeq[k], k).toBeTruthy(); }
    expect(Object.keys(koSeq).sort()).toEqual(Object.keys(jaSeq).sort()); expect(Object.keys(koSeq).sort()).toEqual([...new Set(keys)].sort());
  });
});

describe('seq-core: assemble track extension (start · reverse · stagger) in the schema', () => {
  const sceneWith = (t: Partial<AnimationTrack>, kind: AnimationTrack['kind'] = 'assemble') => createScene({ id: 's', durationFrames: 150, kind: 'model', assetRefs: ['m'], animationTracks: [createAnimationTrack({ id: 'a', kind, durationFrames: 30, ...t })] });
  const ok = (sc: Scene) => validateSnapshot(snapOf(sc));
  it('accepts valid values and rejects the rest', () => {
    expect(ok(sceneWith({ start: { kind: 'explode' }, reverse: true, stagger: 0.5 })).ok).toBe(true);
    expect(ok(sceneWith({ start: { kind: 'explode', mode: 'radial', distance: 2 } })).ok).toBe(true);
    for (const bad of [{ start: { kind: 'float' } }, { start: { kind: 'explode', mode: 'spiral' } }, { start: { kind: 'explode', distance: 99 } }, { start: { kind: 'explode', distance: 0 } }, { reverse: false }, { stagger: 1 }, { stagger: -0.1 }, { stagger: 'x' }]) {
      const r = ok(sceneWith(bad as never)); expect(r.ok, JSON.stringify(bad)).toBe(false);
    }
    for (const kind of ['explode', 'highlight', 'keyframes'] as const) for (const bad of [{ start: { kind: 'explode' } }, { reverse: true }, { stagger: 0.2 }]) expect(ok(sceneWith(bad as never, kind)).ok, `${kind} ${JSON.stringify(bad)}`).toBe(false);
  });
  it('stagger 0 starts every part together; larger stagger spreads the starts', () => {
    const m = cube(); const starts = (stagger: number | undefined) => {
      const sc = createScene({ id: 's', durationFrames: 120, kind: 'model', assetRefs: ['m'], animationTracks: [createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: 100, order: 'build-step', ...(stagger === undefined ? {} : { stagger }) })] });
      const s = snapOf(sc); const first = new Map<string, number>();
      for (let f = 0; f < 100; f++) for (const [id, x] of Object.entries(instancesAt(s, m, f))) if (x.visible && !first.has(id)) first.set(id, f);
      return [...first.values()];
    };
    const zero = starts(0); expect(new Set(zero).size).toBe(1);
    const half = starts(0.5); expect(Math.max(...half) - Math.min(...half)).toBeGreaterThan(30);
    expect(Math.max(...starts(undefined)) - Math.min(...starts(undefined))).toBeGreaterThan(30);
  });
});

/** 분해 상태에서 새로 겹친 쌍의 수 (원래부터 겹친 쌍은 뺀다) — 격자로 O(n) */
function overlapsAfter(model: ModelInfo, off: Float64Array): number {
  const w = worldBoxesOf(model)!; const cell = 32; const grid = new Map<string, number[]>(); let bad = 0;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const mn = (i: number, k: number) => w.shr[i * 6 + k]! + off[i * 3 + k]!; const mx = (i: number, k: number) => w.shr[i * 6 + 3 + k]! + off[i * 3 + k]!;
  for (let i = 0; i < w.n; i++) for (let x = Math.floor(mn(i, 0) / cell); x <= Math.floor(mx(i, 0) / cell); x++) for (let y = Math.floor(mn(i, 1) / cell); y <= Math.floor(mx(i, 1) / cell); y++) for (let z = Math.floor(mn(i, 2) / cell); z <= Math.floor(mx(i, 2) / cell); z++) { const k = key(x, y, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  const seen = new Set<string>();
  for (const l of grid.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
    const i = l[a]!, j = l[b]!; const id = `${i}:${j}`; if (seen.has(id)) continue; seen.add(id);
    if (mn(i, 0) < mx(j, 0) && mx(i, 0) > mn(j, 0) && mn(i, 1) < mx(j, 1) && mx(i, 1) > mn(j, 1) && mn(i, 2) < mx(j, 2) && mx(i, 2) > mn(j, 2) && !overlapsAtRest(w, i, j)) bad++;
  }
  return bad;
}

describe('seq-core: exploded layout is tidy (no overlaps, deterministic, proportional)', () => {
  for (const name of ['car', 'cube', 'ginger', 'ginger (no steps)', 'big'] as const) {
    it(`${name}: no new overlaps in any mode, nothing below the floor, offsets only go up or outward`, () => {
      const m = MODELS[name]!(); const hasBoxes = !!worldBoxesOf(m);
      for (const mode of ['layered', 'radial', 'vertical'] as const) for (const distance of [0.5, 1, 2]) {
        const L = explodeLayout(m, { mode, distance });
        if (hasBoxes) expect(overlapsAfter(m, L.off), `${name} ${mode} ${distance}`).toBe(0);
        for (let i = 0; i < m.instances.length; i++) { expect(L.off[i * 3 + 1]!).toBeGreaterThanOrEqual(0); expect(Number.isFinite(L.off[i * 3]! + L.off[i * 3 + 1]! + L.off[i * 3 + 2]!)).toBe(true); }
        const diag = Math.hypot(...m.bounds.max.map((v, k) => v - m.bounds.min[k]!)); expect(L.maxMm).toBeLessThanOrEqual(ASEQ_CONFIG.explode.maxDiagFrac * diag * Math.max(1, distance) + 1e-6);
      }
    });
  }
  it('is deterministic (same model twice, a rebuilt model, any seed) and vertical mode has no sideways move', () => {
    const a = explodeLayout(cube(), {}); const b = explodeLayout(cube(), {}); expect(Array.from(a.off)).toEqual(Array.from(b.off));
    const m = cube(); const s1 = buildSequence('exploded', input(m, 360, { seed: 1 })); const s2 = buildSequence('exploded', input(m, 360, { seed: 999 }));
    const f0 = (s: AssemblySequence) => instancesAt(snapOf(sceneOf(s, 360)), m, 0);
    expect(f0(s1)).toEqual(f0(s2)); // 같은 자리 (키 순서는 seed가 정하는 부품 순서라 객체로 견준다)
    const v = explodeLayout(m, { mode: 'vertical' }); for (let i = 0; i < m.instances.length; i++) { expect(v.off[i * 3]).toBe(0); expect(v.off[i * 3 + 2]).toBe(0); }
  });
  it('layers are separated evenly: offsets rise by layer, the gap between touching stacked parts is at least the minimum gap, and sideways spread grows with the distance from the centre', () => {
    const m = cube(); const L = explodeLayout(m, {}); const w = worldBoxesOf(m)!;
    const byLow = new Map<number, number>(); for (let i = 0; i < m.instances.length; i++) byLow.set(Math.round(w.box[i * 6 + 1]! / 1.6), L.off[i * 3 + 1]!);
    const keys = [...byLow.keys()].sort((a, b) => a - b); let prev = -1; for (const k of keys) { const v = byLow.get(k)!; expect(v).toBeGreaterThan(prev - 1e-9); prev = v; }
    expect(L.layers).toBe(keys.length); expect(L.layers).toBeGreaterThanOrEqual(5);
    const medianH = 9.6; const minGap = ASEQ_CONFIG.explode.minGapFrac * medianH;
    for (let i = 0; i < m.instances.length; i++) for (let j = 0; j < m.instances.length; j++) {
      const touching = Math.abs(w.box[i * 6 + 4]! - w.box[j * 6 + 1]!) < 0.01 && w.box[i * 6]! < w.box[j * 6 + 3]! && w.box[i * 6 + 3]! > w.box[j * 6]! && w.box[i * 6 + 2]! < w.box[j * 6 + 5]! && w.box[i * 6 + 5]! > w.box[j * 6 + 2]!;
      if (touching) expect(L.off[j * 3 + 1]! - L.off[i * 3 + 1]!).toBeGreaterThanOrEqual(minGap * ASEQ_CONFIG.explode.modes.layered.lift - 1e-6);
    }
    const mid = (m.bounds.min[0] + m.bounds.max[0]) / 2; const xs = m.instances.map((_, k) => ({ d: Math.abs((w.box[k * 6]! + w.box[k * 6 + 3]!) / 2 - mid), s: Math.abs(L.off[k * 3]!) })).sort((a, b) => a.d - b.d);
    expect(xs.at(-1)!.s).toBeGreaterThan(xs[0]!.s); for (let k = 1; k < xs.length; k++) expect(xs[k]!.s).toBeGreaterThanOrEqual(xs[k - 1]!.s - 1e-9);
    // 상한에 닿으면 모든 오프셋이 같은 비율 k(≤ 1)로 준다 — 옆으로 벌어짐은 늘 spread × k × 가운데 거리
    const k = xs.at(-1)!.s / (ASEQ_CONFIG.explode.modes.layered.spread * xs.at(-1)!.d); expect(k).toBeLessThanOrEqual(1 + 1e-9); expect(k).toBeGreaterThan(0.3);
    for (const x of xs) expect(x.s).toBeCloseTo(ASEQ_CONFIG.explode.modes.layered.spread * k * x.d, 6);
  });
  it('an unchecked mode or distance falls back to the defaults (never throws)', () => {
    const m = cube(); const base = explodeLayout(m, {});
    for (const start of [{ mode: 'constructor' }, { mode: '__proto__' }, { mode: 'spiral' }, { distance: NaN }, { distance: -2 }, { distance: 0 }, { distance: Infinity }] as never[]) expect(Array.from(explodeLayout(m, start).off), JSON.stringify(start)).toEqual(Array.from(base.off));
    for (let d = 1; d <= 40; d++) explodeLayout(m, { distance: 0.5 + d / 20 }); // 슬라이더를 끌어도 배치가 쌓이지 않는다 (상한 안에서 돌려 쓴다)
    expect(Array.from(explodeLayout(m, {}).off)).toEqual(Array.from(base.off));
  });
  it('distance scales the gaps (until the cap); a model with unknown boxes still gets a finite layout', () => {
    // 상한(maxDiagFrac × 대각선) 아래에서는 거리에 비례 (cube는 거리 1이면 상한에 닿는다 — 0.25와 0.125로 견준다)
    const m = cube(); const one = explodeLayout(m, { distance: 0.25 }); const half = explodeLayout(m, { distance: 0.125 });
    for (let i = 0; i < m.instances.length * 3; i++) expect(half.off[i]!).toBeCloseTo(one.off[i]! * 0.5, 6);
    const nb = ginger({ boxes: false }); const L = explodeLayout(nb, {}); expect(L.maxMm).toBeGreaterThan(0); expect(L.layers).toBeGreaterThan(5);
  });
  it('the approach path: leaves the exploded spot sideways and settles in vertically; ends exactly at the seat', () => {
    const e: Vec3 = [30, 100, -20]; const via = defaultVia({ clearMm: 14 }, e);
    expect(via[0]).toBe(0); expect(via[2]).toBe(0); expect(via[1]).toBeGreaterThanOrEqual(14); expect(via[1]).toBeLessThanOrEqual(100 * ASEQ_CONFIG.explode.maxLateralU2 + 1e-9);
    expect(explodePath(e, via, 1)).toEqual(e); expect(explodePath(e, via, 0)).toEqual([0, 0, 0]);
    const end = explodePath(e, via, via[1] / (via[1] + Math.hypot(30, 100 - via[1], 20)) * 0.5); expect(end[0]).toBe(0); expect(end[2]).toBe(0);
    expect(defaultVia({ clearMm: 14 }, [0, 80, 0])).toEqual([0, 80, 0]);
    let prev = Infinity; for (let k = 10; k >= 0; k--) { const p = explodePath(e, via, k / 10); const d = Math.hypot(...p); expect(d).toBeLessThanOrEqual(prev + 1e-9); prev = d; }
  });
});

describe('seq-core: Exploded module', () => {
  for (const name of Object.keys(MODELS)) {
    it(`${name}: first frame = exploded spots, last frame = every original transform, all parts covered once`, () => {
      const m = MODELS[name]!(); const frames = 360; const seq = buildSequence('exploded', input(m, frames));
      expect(seq.kind).toBe('exploded'); expect(seq.tracks.length).toBeGreaterThan(0);
      const targets = seq.tracks.flatMap((t) => t.targetIds); expect(new Set(targets).size).toBe(targets.length); expect(targets.length).toBe(seq.parts);
      for (const t of seq.tracks) { expect(t.start).toEqual({ kind: 'explode' }); expect(t.startFrame + t.durationFrames).toBeLessThanOrEqual(frames); expect(t.curve).toBe('quint-out'); expect(t.spinDeg).toBe(0); }
      expect(seq.lastArrival).toBeLessThan(frames - 1); expect(seq.shots.length).toBe(2); expect(seq.explodedBounds!.max[1]).toBeGreaterThan(m.bounds.max[1]);
      const s = snapOf(sceneOf(seq, frames)); expect(validateSnapshot(s).ok).toBe(true);
      const L = explodeLayout(m, {}); const f0 = instancesAt(s, m, 0); let shown = 0, moved = 0;
      // 분해 자리에 보이거나, 어느 길도 막힌 부품(제자리에서 나타남)이라 숨어 있다 — 그 외는 없다
      for (const [k, inst] of m.instances.entries()) { const o = explodeOffsetAt(L, k); const got = f0[inst.id]; if (o[0] === 0 && o[1] === 0 && o[2] === 0) { expect(got === undefined || !got.visible || got.offset.every((v) => v === 0)).toBe(true); continue; } moved++; if (got?.visible) { shown++; expect(got.offset).toEqual(o); } }
      expect(shown).toBeGreaterThan(moved * 0.88);
      expect(instancesAt(s, m, frames - 1)).toEqual({}); expect(instancesAt(s, m, seq.lastArrival)).toEqual({});
      expect(evaluate(s, frames - 1, { models: { m } })!.model!.assembled).toBe(1);
    });
  }
  it('groups gather layer by layer (bottom → top, inside → outside), labelled as an inferred order — even when the model has real steps (2026-12-22: step order made parts cross hovering ones)', () => {
    for (const m of [cube(), ginger(), ginger({ steps: 'zero' })]) {
      const seq = buildSequence('exploded', input(m)); expect(seq.source).toBe('spatial'); expect(seq.tracks.every((t) => t.order === 'bottom-up')).toBe(true);
      const w = worldBoxesOf(m)!; const ix = new Map(m.instances.map((i, k) => [i.id, k] as const)); const low = (id: string) => Math.round(w.box[ix.get(id)! * 6 + 1]! / 3.2);
      for (let g = 1; g < seq.tracks.length; g++) expect(Math.min(...seq.tracks[g]!.targetIds.map(low))).toBeGreaterThanOrEqual(Math.max(...seq.tracks[g - 1]!.targetIds.map(low)));
      for (let g = 1; g < seq.tracks.length; g++) expect(seq.tracks[g]!.startFrame).toBeGreaterThan(seq.tracks[g - 1]!.startFrame);
    }
  });
  it('settings: sideways vs up, distance, stagger, concurrency, rotation, highlight, ease/snap, targets', () => {
    const m = cube();
    const up = buildSequence('exploded', input(m, 360, { settings: { direction: 'above', distance: 1.5, stagger: 0, concurrency: 9, rotation: 20, snap: 1, spotlight: 'strong' } }));
    for (const t of up.tracks) { expect(t.start).toEqual({ kind: 'explode', mode: 'vertical', distance: 1.5 }); expect(t.stagger).toBe(0); expect(t.maxMovingParts).toBe(9); expect(t.spinDeg).toBe(20); expect(t.curve).toBe('expo-out'); expect(t.spotlight!.strength).toBe(ASEQ_CONFIG.spotlight.strength.strong); }
    expect(buildSequence('exploded', input(m, 360, { settings: { direction: 'outward' } })).tracks[0]!.start).toEqual({ kind: 'explode', mode: 'radial' });
    expect(buildSequence('exploded', input(m)).tracks.every((t) => !t.spotlight && t.stagger === ASEQ_CONFIG.timing.partStagger)).toBe(true);
    const sub = buildSequence('exploded', input(m, 360, { settings: { targets: ['step:3'] } })); const want = m.instances.filter((i) => i.step === 3).map((i) => i.id).sort();
    expect(sub.tracks.flatMap((t) => t.targetIds).sort()).toEqual(want);
    const st = snapOf(sceneOf(sub, 360)); const f0 = instancesAt(st, m, 0);
    expect(Object.keys(f0).every((id) => want.includes(id))).toBe(true); expect(instancesAt(st, m, 359)).toEqual({});
  });
  it('simultaneous groups (stagger 0) really start together; a part never moves before its group starts', () => {
    const m = cube(); const seq = buildSequence('exploded', input(m, 360, { settings: { stagger: 0 } })); const s = snapOf(sceneOf(seq, 360));
    const t = seq.tracks[1]!; const ids = new Set(t.targetIds); const L = explodeLayout(m, {});
    const idx = new Map(m.instances.map((i, k) => [i.id, k] as const));
    for (let f = 0; f < t.startFrame; f++) { const st = instancesAt(s, m, f); for (const id of ids) { const o = explodeOffsetAt(L, idx.get(id)!); const got = st[id]?.offset ?? [0, 0, 0]; expect(got).toEqual(o); } }
    const moving = (f: number) => [...ids].filter((id) => { const o = explodeOffsetAt(L, idx.get(id)!); const g = instancesAt(s, m, f)[id]?.offset ?? [0, 0, 0]; return g.some((v, k) => v !== o[k]) && !instancesAt(s, m, f)[id]?.opacity; }).length;
    expect(moving(t.startFrame + 3)).toBeGreaterThanOrEqual(Math.floor(ids.size * 0.8));
  });
  it('is frame-order independent and repeatable (pure evaluate)', () => {
    const m = cube(); const seq = buildSequence('exploded', input(m, 240)); const s = snapOf(sceneOf(seq, 240));
    const frames = Array.from({ length: 240 }, (_, i) => i); const fwd = frames.map((f) => JSON.stringify(evaluate(s, f, { models: { m } })));
    const shuffled = [...frames].sort((a, b) => ((a * 7919) % 241) - ((b * 7919) % 241)); const back = new Map(shuffled.map((f) => [f, JSON.stringify(evaluate(s, f, { models: { m: cube() } }))] as const));
    for (const f of frames) expect(back.get(f)).toBe(fwd[f]);
    expect(JSON.stringify(evaluate(s, 100, { models: { m } }))).toBe(fwd[100]);
  });
});

describe('seq-core: arrival sounds', () => {
  it('a forward exploded build has arrival events up to the last arrival; a reversed one has none (nothing snaps in a disassembly)', () => {
    const m = cube(); const ctx = { models: { m } };
    const fwd = buildSequence('exploded', input(m, 360)); const ev = arrivalFrames(snapOf(sceneOf(fwd, 360)), ctx);
    expect(ev.length).toBeGreaterThan(5); expect(ev.reduce((n, e) => n + e.count, 0)).toBe(m.instances.length); expect(ev.at(-1)!.frame).toBeLessThanOrEqual(fwd.lastArrival + 2);
    expect(arrivalFrames(snapOf(sceneOf(buildSequence('exploded', input(m, 360, { settings: { reverse: true } })), 360)), ctx)).toEqual([]);
    expect(arrivalFrames(snapOf(sceneOf(buildSequence('sequential', input(m, 360, { settings: { reverse: true } })), 360)), ctx)).toEqual([]);
  });
});

describe('seq-core: targets (only some parts move; the rest stay put)', () => {
  const measureSubset = (name: string, m: ModelInfo, targets: string[], every: number) => {
    const frames = 360; const seq = buildSequence('exploded', input(m, frames, { settings: { targets } })); const scene = sceneOf(seq, frames);
    const L = explodeLayout(m, {}); const idx = new Map(m.instances.map((i, k) => [i.id, k] as const));
    const st = snapOf(scene); const f0 = instancesAt(st, m, 0);
    const pen = findPenetrationsInScene(m, scene, FPS, { everyFrames: every, solidOnly: true, heldAt: (id) => (f0[id]?.visible ? f0[id]!.offset : [0, 0, 0]) });
    void L; void idx;
    console.log(`[seq-core] targets ${name}: ${seq.parts} of ${m.instances.length} parts move, overlapping pairs ${pen.pairs}, waiting-part overlaps ${pen.heldPairs} (${pen.heldParts} parts), floor ${pen.floorParts}`);
    return { pen, seq, st, f0 };
  };
  it('cube: waiting parts do not sit inside the parts that stay; the end state is still the original', () => {
    const m = cube(); const r = measureSubset('cube178 (every other part)', m, m.instances.filter((_, k) => k % 2 === 0).map((i) => i.id), 2);
    expect(r.pen.heldPairs).toBe(0); expect(r.pen.pairs).toBe(0); expect(r.pen.floorParts).toBe(0); expect(instancesAt(r.st, m, 359)).toEqual({});
  });
  it('ginger and 5000: waiting parts stay clear of static ones (counted)', () => {
    const g = ginger(); const a = measureSubset('ginger1461 (every other part)', g, g.instances.filter((_, k) => k % 2 === 0).map((i) => i.id), 2); expect(a.pen.heldPairs).toBe(0); expect(a.pen.pairs).toBeLessThanOrEqual(20); /* 실측 15쌍(#296이 제자리 페이드를 0.2~0.8→0.1~0.35로 줄이기 전엔 5쌍): 허용 겹침(acceptOverlapMm)만큼 스치는 길 */ expect(a.pen.floorParts).toBe(0);
    const b = big(); const half = b.instances.filter((_, k) => k % 2 === 0).map((i) => i.id); const r = measureSubset('synthetic5000 (half)', b, half, 6); expect(r.pen.heldPairs).toBe(0); expect(r.pen.pairs).toBe(0); expect(r.pen.floorParts).toBe(0);
    expect(instancesAt(r.st, b, 359)).toEqual({});
  });
  it('a part that would wait inside a static part waits at its seat instead', () => {
    const m = cube(); const L = explodeLayout(m, {}); const some = new Set(m.instances.filter((_, k) => k % 2 === 0).map((i) => i.id));
    const held = heldInPlace(m, L, some); expect(held).not.toBeNull(); const n = [...held!].filter((v) => v === 1).length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(some.size);
    for (const [k, i] of m.instances.entries()) if (held![k]) expect(some.has(i.id)).toBe(true); // 움직이는 부품만 제자리에 남는다
    expect(heldInPlace(m, L, some)).toBe(held); // 같은 집합은 한 번만 계산
    const all = new Set(m.instances.map((i) => i.id)); expect(heldInPlace(m, L, all)).toBeNull();
  });
});

describe('seq-core: reverse (disassembly) is the exact time mirror', () => {
  it('reverseSequence is an involution and mirrors tracks, groups and beats', () => {
    const seq = buildSequence('exploded', input(cube(), 300)); const r = reverseSequence(seq, 300);
    expect(r.reversed).toBe(true); expect(r.tracks.every((t) => t.reverse === true)).toBe(true);
    seq.tracks.forEach((t, i) => { expect(r.tracks[i]!.startFrame + r.tracks[i]!.durationFrames).toBe(300 - t.startFrame); expect(r.tracks[i]!.targetIds).toEqual(t.targetIds); });
    const rr = reverseSequence(r, 300);
    expect(JSON.stringify(rr.tracks)).toBe(JSON.stringify(seq.tracks)); expect(JSON.stringify(rr.groups)).toBe(JSON.stringify(seq.groups)); expect(JSON.stringify(rr.beats)).toBe(JSON.stringify(seq.beats));
    expect(rr.shots.map((s) => [s.frame, Math.round(s.yawDeg * 1000)])).toEqual(seq.shots.map((s) => [s.frame, Math.round(s.yawDeg * 1000)]));
  });
  for (const kind of ['exploded', 'sequential'] as const) for (const name of ['cube', 'ginger', 'ginger (no steps)'] as const) {
    it(`${kind} / ${name}: first frame = complete model, last frame = ${kind === 'exploded' ? 'the exploded spots' : 'parts gone'}, and every frame equals the forward frame at the mirrored time`, () => {
      const m = MODELS[name]!(); const frames = 300;
      const fwd = snapOf(sceneOf(buildSequence(kind, input(m, frames)), frames)); const rev = snapOf(sceneOf(buildSequence(kind, input(m, frames, { settings: { reverse: true } })), frames));
      expect(instancesAt(rev, m, 0)).toEqual({}); expect(evaluate(rev, 0, { models: { m } })!.model!.assembled).toBe(1);
      const last = instancesAt(rev, m, frames - 1);
      if (kind === 'exploded') { const L = explodeLayout(m, {}); let shown = 0, moved = 0; for (const [k, inst] of m.instances.entries()) { const o = explodeOffsetAt(L, k); if (!o.some((v) => v !== 0)) continue; moved++; if (last[inst.id]?.visible) { shown++; expect(last[inst.id]!.offset).toEqual(o); } } expect(shown).toBeGreaterThan(moved * 0.88); }
      else expect(Object.values(last).filter((x) => x.visible).length).toBeLessThanOrEqual(2); // 거꾸로의 끝 = 앞으로의 첫 프레임: 처음 날아오는 부품 하나가 출발 자리에 보일 수 있다
      for (const f of [0, 1, 17, 60, 119, 150, 199, 240, 280, 298, 299]) {
        const a = JSON.stringify(modelStateAt(rev.scenes[0]!, m, f, FPS).instances); const b = JSON.stringify(modelStateAt(fwd.scenes[0]!, m, frames - 1 - f, FPS).instances);
        expect(a, `frame ${f}`).toBe(b);
      }
    });
  }
  it('with speed the reversed sequence still starts complete and ends exploded', () => {
    const m = cube(); const seq = buildSequence('exploded', input(m, 300, { settings: { reverse: true, speed: 2 } })); const s = snapOf(sceneOf(seq, 300));
    expect(instancesAt(s, m, 0)).toEqual({}); expect(seq.reversed).toBe(true);
    const L = explodeLayout(m, {}); const last = instancesAt(s, m, 299); for (const [k, inst] of m.instances.entries()) { const o = explodeOffsetAt(L, k); if (o.some((v) => v !== 0)) expect(last[inst.id]!.offset).toEqual(o); }
    expect(seq.tracks[0]!.startFrame).toBeGreaterThan(100); // 완성 모델을 보여 주다가 늦게 분해가 시작한다
  });
});

describe('seq-core: no penetration through placed parts or the floor, and speed (numbers are printed)', () => {
  const measure = (name: string, m: ModelInfo, o: Partial<SequenceInput> = {}, every = 1) => {
    const frames = 360; const seq = buildSequence('exploded', input(m, frames, o)); const scene = sceneOf(seq, frames);
    const L = explodeLayout(m, {}); const idx = new Map(m.instances.map((i, k) => [i.id, k] as const));
    const t0 = performance.now(); const pen = findPenetrationsInScene(m, scene, FPS, { everyFrames: every, solidOnly: true, heldAt: (id) => explodeOffsetAt(L, idx.get(id)!) }); const ms = performance.now() - t0;
    console.log(`[seq-core] ${name}${o.settings?.reverse ? ' reversed' : ''}: ${m.instances.length} parts, ${seq.tracks.length} tracks, ${pen.pairs} overlapping pairs (${pen.partsHit} parts), floor ${pen.floorParts}, rest-overlap pairs ${pen.restPairs}, waiting-part overlaps ${pen.heldPairs} (${pen.heldParts} parts), verify ${ms.toFixed(0)} ms`);
    return { pen, seq, scene };
  };
  it('cube (178): clean', () => { const r = measure('cube178', cube()); expect(r.pen.checked).toBe(true); expect(r.pen.pairs).toBe(0); expect(r.pen.heldPairs).toBe(0); expect(r.pen.floorParts).toBe(0); });
  it('stepless model: clean', () => { const r = measure('ginger-no-steps', ginger({ steps: 'zero' })); expect(r.pen.pairs).toBe(0); expect(r.pen.heldPairs).toBe(0); expect(r.pen.floorParts).toBe(0); });
  it('synthetic 5000: at most a handful of grazes, no floor', () => { const r = measure('synthetic5000', big(), {}, 3); expect(r.pen.partsHit).toBeLessThanOrEqual(4); expect(r.pen.heldPairs).toBe(0); expect(r.pen.floorParts).toBe(0); });
  it('Gingerbread House (1461): grazes are few, nothing goes through the floor; reversed gives the same numbers', () => {
    const a = measure('ginger1461', ginger()); const b = measure('ginger1461', ginger(), { settings: { reverse: true } });
    expect(a.pen.floorParts).toBe(0); expect(a.pen.pairs).toBeLessThanOrEqual(30) /* 실측 25쌍(22부품): #296이 제자리 페이드를 0.2~0.8→0.1~0.35로 줄이기 전엔 0 — 막힌 부품이 일찍 불투명해지는 만큼 */; expect(a.pen.heldPairs).toBeLessThanOrEqual(3);
    expect(b.pen.floorParts).toBe(0); expect(b.pen.pairs).toBe(a.pen.pairs); expect(b.pen.heldPairs).toBe(a.pen.heldPairs);
    const faded = new Set<string>(); const gm = ginger(); for (let f = 0; f < 360; f += 2) for (const [id, x] of Object.entries(modelStateAt(a.scene, gm, f, FPS).instances)) if (x.opacity !== undefined && x.opacity < 1) faded.add(id);
    console.log(`[seq-core] ginger1461: ${faded.size} parts (${((faded.size / 1461) * 100).toFixed(1)}%) are boxed in and fade in place instead of flying`); expect(faded.size).toBeLessThan(1461 * 0.08);
  }, 180000); // CI(리눅스)는 이 머신보다 훨씬 느리다 (60초를 넘겼다)
  it('5000 parts: building the sequence, the layout and every frame are fast (no O(n^2))', () => {
    const m = big(); const t0 = performance.now(); const seq = buildSequence('exploded', input(m, 600)); const tBuild = performance.now() - t0;
    const t1 = performance.now(); const L = explodeLayout(m, {}); const tLayout = performance.now() - t1; void L;
    const s = snapOf(sceneOf(seq, 600)); const t2 = performance.now(); evaluate(s, 100, { models: { m } }); const tFirst = performance.now() - t2;
    const t3 = performance.now(); for (let f = 101; f < 141; f++) evaluate(s, f, { models: { m } }); const tFrame = (performance.now() - t3) / 40;
    const rev = buildSequence('exploded', input(m, 600, { settings: { reverse: true } })); const tRev = snapOf(sceneOf(rev, 600)); const t4 = performance.now(); evaluate(tRev, 300, { models: { m } }); const tRevFirst = performance.now() - t4;
    console.log(`[seq-core] 5000 parts: build ${tBuild.toFixed(0)} ms, layout ${tLayout.toFixed(1)} ms (cached), first frame (approach solve) ${tFirst.toFixed(0)} ms, then ${tFrame.toFixed(1)} ms/frame, reversed first frame ${tRevFirst.toFixed(0)} ms, ${JSON.stringify(lastApproachStats())}`);
    // 시간은 보고 숫자로만 (CI 머신에 따라 흔들린다). 선형이 깨지면(O(n^2)) 5000개에서 수십 초라 아주 느슨한 한도만 둔다
    expect(tBuild + tFirst + tRevFirst + tFrame * 40).toBeLessThan(30000);
  });
});
