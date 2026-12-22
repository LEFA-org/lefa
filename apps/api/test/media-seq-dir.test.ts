// 조립 시퀀스 Directional · Layer · Wave: 순서 독립 평가 · 끝 transform 일치 · 거꾸로 양끝 · 방향 / 층 / 파동의 의도 · 통과 방지 측정표 · 5000부품 시간. DB 없음
import { describe, expect, it } from 'vitest';
import { setBuildDirectionIn, setSubmodelDirectionIn, updateAnimation } from '../src/lib/media-scene';
import { createScene, emptySnapshot, evaluate, findPenetrationsInScene, lastApproachStats, validateSnapshot, worldBoxesOf, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { buildSequence, listSequences, sanitizeSettings, sequenceSpec, type AssemblySequence, type SequenceInput, type SequenceSettings } from '../src/lib/media-scene/assembly-sequence';
import { angleVec, nearestDirection } from '../src/lib/media-scene/assembly-sequence/band-plan';
import { ringCount, waveOrigin } from '../src/lib/media-scene/assembly-sequence/wave';
import { big, car, cube, ginger } from './media-seq-fixtures';

const FPS = 30; const END = { yawDeg: 35, elevationDeg: 14, fill: 0.74 };
const KINDS = ['directional', 'layer', 'wave'] as const;
const input = (model: ModelInfo, frames = 360, o: Partial<SequenceInput> = {}): SequenceInput => ({ model, fps: FPS, frames, seed: 42, idPrefix: 's', endView: END, ...o });
const sceneOf = (seq: AssemblySequence, frames: number): Scene => createScene({ id: 's', durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: seq.tracks });
const snapOf = (scene: Scene): ProjectSnapshot => ({ ...emptySnapshot({ aspect: '9:16', seconds: scene.durationFrames / FPS }), assets: [{ id: 'm', kind: 'model' }], scenes: [scene] });
const at = (s: ProjectSnapshot, m: ModelInfo, f: number) => evaluate(s, f, { models: { m } })!.model!;
const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger (no steps)': () => ginger({ steps: 'zero' }) };
const center = (m: ModelInfo, id: string): [number, number, number] => { const w = worldBoxesOf(m); const k = m.instances.findIndex((i) => i.id === id); if (w && !Number.isNaN(w.box[k * 6]!)) { const o = k * 6; return [(w.box[o]! + w.box[o + 3]!) / 2, (w.box[o + 1]! + w.box[o + 4]!) / 2, (w.box[o + 2]! + w.box[o + 5]!) / 2]; } const t = m.instances[k]!.transform!; return [t[12]!, t[13]!, t[14]!]; };
const issues = (x: unknown) => { const r = validateSnapshot(x); return r.ok ? [] : r.issues; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

describe('seq-dir: registry and settings', () => {
  it('three modules are registered with specs that only list what they read', () => {
    for (const k of KINDS) { const s = sequenceSpec(k)!; expect(s.kind).toBe(k); expect(listSequences().map((x) => x.kind)).toContain(k); expect(s.supports).toContain('reverse'); expect(s.supports).not.toContain('start'); }
    expect(sequenceSpec('directional')!.supports).toEqual(expect.arrayContaining(['sweep', 'angle', 'elevation'])); expect(sequenceSpec('layer')!.supports).toEqual(expect.arrayContaining(['axis', 'layers'])); expect(sequenceSpec('wave')!.supports).toContain('origin');
  });
  it('sanitizeSettings drops what a module does not read and clamps what it does', () => {
    expect(sanitizeSettings({ axis: 'x', layers: 999, sweep: true, origin: 'center', angle: 400 }, sequenceSpec('layer')!)).toEqual({ axis: 'x', layers: 60 });
    expect(sanitizeSettings({ axis: 'x', origin: 'center', origin2: 1, sweep: true, angle: 400, elevation: -200 }, sequenceSpec('directional')!)).toEqual({ sweep: true, angle: 359, elevation: -90 });
    expect(sanitizeSettings({ origin: 'top-center', axis: 'y' }, sequenceSpec('wave')!)).toEqual({ origin: 'top-center' });
    expect(sanitizeSettings({ axis: 'w', origin: 'nowhere' }, sequenceSpec('layer')!)).toEqual({});
  });
  it('custom angle -> unit vector and the nearest named side', () => {
    const v = angleVec(90, 0); expect(v[0]).toBeCloseTo(1); expect(v[1]).toBeCloseTo(0); expect(nearestDirection(v)).toBe('right');
    expect(nearestDirection(angleVec(0, 80))).toBe('above'); expect(nearestDirection(angleVec(180, 10))).toBe('back'); expect(nearestDirection(angleVec(270, 0))).toBe('left');
  });
});

describe.each(KINDS)('seq-dir %s: engine invariants (every model)', (kind) => {
  for (const [name, mk] of Object.entries(MODELS)) {
    it(`${name}: valid, ends at the original transforms, frames are order-independent`, () => {
      const m = mk(); const frames = 360; const seq = buildSequence(kind, input(m, frames)); const sc = sceneOf(seq, frames); const s = snapOf(sc);
      expect(seq.tracks.length).toBeGreaterThan(0); expect(seq.parts).toBe(m.instances.length); expect(seq.lastArrival).toBeLessThan(frames - 1); expect(seq.shots.length).toBeGreaterThan(0);
      for (let i = 1; i < seq.shots.length; i++) expect(seq.shots[i]!.frame).toBeGreaterThan(seq.shots[i - 1]!.frame);
      expect(issues(s)).toEqual([]);
      // 끝: lastArrival 이후 모든 부품이 원본 transform (인스턴스 상태가 비어 있다)
      for (const f of [seq.lastArrival + 1, frames - 1]) expect(Object.keys(at(s, m, f).instances)).toEqual([]);
      expect(at(s, m, 0).assembled).toBe(0); expect(at(s, m, frames - 1).assembled).toBe(1);
      // 순서 독립: 같은 프레임은 어떤 순서로 평가해도 같다
      const order = [200, 40, 300, 10, 120, 359, 0, 75]; const first = order.map((f) => JSON.stringify(at(s, m, f)));
      const again = [...order].reverse().map((f) => JSON.stringify(at(s, m, f))).reverse(); expect(again).toEqual(first);
      expect(JSON.stringify(buildSequence(kind, input(m, frames)).tracks)).toBe(JSON.stringify(seq.tracks));
    }, 60000);
    it(`${name}: reverse starts complete and ends taken apart; mirror is exact`, () => {
      const m = mk(); const frames = 360; const fw = buildSequence(kind, input(m, frames)); const rv = buildSequence(kind, input(m, frames, { settings: { reverse: true } }));
      const s = snapOf(sceneOf(rv, frames)); expect(rv.reversed).toBe(true);
      expect(Object.keys(at(s, m, 0).instances)).toEqual([]); expect(at(s, m, 0).assembled).toBe(1);
      const last = at(s, m, frames - 1); expect(Object.keys(last.instances).length).toBeGreaterThan(0); expect(last.assembled).toBe(0);
      const sf = snapOf(sceneOf(fw, frames));
      for (const f of [30, 100, 180, 250]) expect(JSON.stringify(at(s, m, frames - 1 - f).instances)).toBe(JSON.stringify(at(sf, m, f).instances));
    }, 60000);
  }
});

describe('seq-dir directional: the direction is what the parts do', () => {
  const m = cube();
  const SIDES: [NonNullable<SequenceSettings['direction']>, number, number][] = [['left', 0, -1], ['right', 0, 1], ['above', 1, 1], ['below', 1, -1], ['front', 2, 1], ['back', 2, -1]];
  it.each(SIDES)('%s: parts start on that side, close to their seat (2026-12-22: short flights, not from outside the model), and the track says so', (dir, axis, sign) => {
    const seq = buildSequence('directional', input(m, 360, { settings: { direction: dir } })); const s = snapOf(sceneOf(seq, 360));
    for (const t of seq.tracks) { expect(t.direction).toBe(dir); expect(t.directionVec).toBeUndefined(); }
    // 첫 순간(트랙 시작 프레임, 진행 0)의 부품 시작 위치 = 가운데 + 오프셋 — 그 방향 쪽 모델 상자 바깥이어야 한다 (통과 방지가 길을 바꾼 부품 · 제자리 페이드 부품은 뺀다)
    const b = m.bounds; const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]); let checked = 0, onSide = 0;
    for (const t of seq.tracks) {
      const st = at(s, m, t.startFrame);
      // 그 쪽에서 오는 부품(통과 방지가 막혀 다른 쪽으로 돌린 부품은 뺀다)은 그 축으로 오고, 모두 짧게 (모델 대각선의 1/4 안)
      for (const id of t.targetIds) { const v = st.instances[id]; if (!v || !v.visible) continue; expect(v.opacity).toBeUndefined(); const len = Math.hypot(...v.offset); expect(len).toBeLessThanOrEqual(0.25 * diag + 1e-6); if (v.offset[axis]! * sign < 1) continue; checked++; if (v.offset[axis]! * sign >= 0.7 * len) onSide++; }
    }
    if (dir === 'below') return; // 아래에서 오는 길은 바닥에 막혀 옆에서 짧게 오거나 제자리에 나타난다
    expect(checked).toBeGreaterThan(0); expect(onSide / checked).toBeGreaterThanOrEqual(0.7);
  });
  it('sweep: the side the parts come from is built first (left-to-right: left parts first)', () => {
    for (const [dir, axis, sign] of SIDES) {
      const seq = buildSequence('directional', input(m, 360, { settings: { direction: dir, sweep: true } })); expect(seq.source).toBe('spatial');
      const ms = seq.tracks.map((t) => mean(t.targetIds.map((id) => center(m, id)[axis]! * sign)));
      for (let i = 1; i < ms.length; i++) expect(ms[i]!).toBeLessThanOrEqual(ms[i - 1]! + 1e-6); expect(ms[0]!).toBeGreaterThan(ms.at(-1)!);
      for (let i = 1; i < seq.tracks.length; i++) expect(seq.tracks[i]!.startFrame).toBeGreaterThanOrEqual(seq.tracks[i - 1]!.startFrame);
    }
  });
  it('left-to-right sweep: after the first third of the time the left parts are placed and the right ones are not', () => {
    const seq = buildSequence('directional', input(m, 360, { settings: { direction: 'left', sweep: true } })); const s = snapOf(sceneOf(seq, 360));
    const f = Math.round(seq.lastArrival * 0.4); const st = at(s, m, f); const xs = m.instances.map((i) => center(m, i.id)[0]!); const lo = Math.min(...xs), hi = Math.max(...xs);
    const placed = m.instances.filter((i) => !st.instances[i.id]); const hidden = m.instances.filter((i) => st.instances[i.id] && !st.instances[i.id]!.visible);
    expect(mean(placed.map((i) => center(m, i.id)[0]!))).toBeLessThan(lo + (hi - lo) * 0.5); expect(mean(hidden.map((i) => center(m, i.id)[0]!))).toBeGreaterThan(lo + (hi - lo) * 0.5);
  });
  it('custom angle: tracks carry a unit directionVec (validated) and the nearest named side', () => {
    const seq = buildSequence('directional', input(m, 360, { settings: { angle: 90, elevation: 30 } })); const s = snapOf(sceneOf(seq, 360));
    for (const t of seq.tracks) { const v = t.directionVec!; expect(Math.hypot(...v)).toBeCloseTo(1); expect(v[0]).toBeGreaterThan(0.8); expect(v[1]).toBeCloseTo(0.5); expect(t.direction).toBe('right'); }
    expect(issues(s)).toEqual([]);
    const bad = JSON.parse(JSON.stringify(s)) as ProjectSnapshot; bad.scenes[0]!.animationTracks[0]!.directionVec = [3, 0, 0]; expect(issues(bad).some((e) => /directionVec/.test(e.path))).toBe(true);
    expect(Object.keys(at(s, m, 359).instances)).toEqual([]);
  });
  it('default order is the real build order when the model has steps (source says so), spatial otherwise', () => {
    expect(buildSequence('directional', input(car())).source).toBe('build-step'); expect(buildSequence('directional', input(ginger({ steps: 'zero' }))).source).toBe('spatial');
    expect(buildSequence('directional', input(car(), 360, { settings: { sweep: true } })).source).toBe('spatial');
  });
  it('bigger distance = farther start; a distance setting scales with the model', () => {
    const fit = (d: number) => buildSequence('directional', input(m, 360, { settings: { distance: d } })).tracks.map((t) => t.distanceFit!);
    expect(Math.min(...fit(0.5))).toBeGreaterThan(Math.min(...fit(0.05)));
  });
});

describe('seq-dir layer', () => {
  const m = cube();
  it('cube: layers go bottom-up, every track is one layer, and layers is honoured', () => {
    const seq = buildSequence('layer', input(m, 480)); expect(seq.source).toBe('spatial');
    const ys = seq.tracks.map((t) => mean(t.targetIds.map((id) => center(m, id)[1]!))); for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
    for (const t of seq.tracks) expect(t.direction).toBe('above');
    const three = buildSequence('layer', input(m, 480, { settings: { layers: 3 } })); expect(three.tracks.length).toBe(3); expect(three.groups.length).toBe(3);
    const one = buildSequence('layer', input(m, 480, { settings: { layers: 1 } })); expect(one.tracks.length).toBe(1);
    expect(seq.tracks.length).toBeLessThanOrEqual(8); expect(seq.tracks.length).toBeGreaterThanOrEqual(3);
  });
  it('a short pause between layers and a layer does not start before the previous one ends (minus overlap)', () => {
    const seq = buildSequence('layer', input(m, 480, { settings: { layers: 4 } }));
    for (let i = 1; i < seq.groups.length; i++) expect(seq.groups[i]!.startFrame).toBeGreaterThan(seq.groups[i - 1]!.endFrame);
  });
  it('axis x: layers go along x and parts come from the open (+x) side', () => {
    const seq = buildSequence('layer', input(m, 480, { settings: { axis: 'x', layers: 4 } })); const xs = seq.tracks.map((t) => mean(t.targetIds.map((id) => center(m, id)[0]!))); for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
    for (const t of seq.tracks) expect(t.direction).toBe('right');
  });
  it('more parts -> more layers (auto), within the configured limits', () => { expect(buildSequence('layer', input(big(), 900)).tracks.length).toBeGreaterThan(buildSequence('layer', input(m, 900)).tracks.length - 1); });
  it('camera is per layer group: shots <= groups + 1 and compositions <= groups', () => { const seq = buildSequence('layer', input(ginger(), 480)); expect(seq.compositions).toBeLessThanOrEqual(seq.groups.length); expect(seq.shots.length).toBeLessThanOrEqual(seq.groups.length + 1); });
});

describe('seq-dir wave', () => {
  const m = cube();
  it('rings are in distance order from the origin and do not overlap in distance', () => {
    const o = waveOrigin(m.bounds); const dist = (id: string) => { const c = center(m, id); return Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]); };
    const seq = buildSequence('wave', input(m, 480)); expect(seq.source).toBe('spatial');
    const rings = seq.tracks.map((t) => t.targetIds.map(dist)); for (let i = 1; i < rings.length; i++) expect(Math.min(...rings[i]!)).toBeGreaterThanOrEqual(Math.max(...rings[i - 1]!) - 1e-6);
    for (let i = 1; i < seq.tracks.length; i++) expect(seq.tracks[i]!.startFrame).toBeGreaterThan(seq.tracks[i - 1]!.startFrame);
    expect(seq.tracks.length).toBeLessThanOrEqual(ringCount(m.instances.length));
  });
  it('origin choice moves the first ring', () => {
    const near = (origin: NonNullable<SequenceSettings['origin']>) => { const seq = buildSequence('wave', input(m, 480, { settings: { origin } })); const first = seq.tracks[0]!.targetIds.map((id) => center(m, id)); const o = waveOrigin(m.bounds, origin); return mean(first.map((c) => Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]))); };
    const full = (origin: NonNullable<SequenceSettings['origin']>) => { const o = waveOrigin(m.bounds, origin); return mean(m.instances.map((i) => { const c = center(m, i.id); return Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]); })); };
    for (const o of ['base-center', 'top-center', 'center', 'front-corner', 'back-corner'] as const) expect(near(o)).toBeLessThan(full(o));
    const top = buildSequence('wave', input(m, 480, { settings: { origin: 'top-center' } })).tracks[0]!.targetIds.map((id) => center(m, id)[1]!); const base = buildSequence('wave', input(m, 480)).tracks[0]!.targetIds.map((id) => center(m, id)[1]!);
    expect(mean(top)).toBeGreaterThan(mean(base));
  });
  it('same input -> same rings (deterministic ties) and a faster wave shortens the build', () => {
    const a = buildSequence('wave', input(m, 480)); const b = buildSequence('wave', input(m, 480)); expect(JSON.stringify(a.tracks)).toBe(JSON.stringify(b.tracks));
    expect(buildSequence('wave', input(m, 480, { settings: { speed: 2 } })).lastArrival).toBeLessThan(a.lastArrival);
  });
});

describe('seq-dir: no penetration (numbers are printed) and speed', () => {
  const measure = (kind: (typeof KINDS)[number], name: string, m: ModelInfo, o: Partial<SequenceInput> = {}, every = 1) => {
    const frames = 360; const seq = buildSequence(kind, input(m, frames, o)); const scene = sceneOf(seq, frames);
    const t0 = performance.now(); const pen = findPenetrationsInScene(m, scene, FPS, { everyFrames: every, solidOnly: true }); const ms = performance.now() - t0;
    console.log(`[seq-dir] ${kind}${o.settings?.sweep ? '+sweep' : ''}${o.settings?.reverse ? ' reversed' : ''} ${name}: ${m.instances.length} parts, ${seq.tracks.length} tracks, ${pen.pairs} overlapping pairs (${pen.partsHit} parts), floor ${pen.floorParts}, rest-overlap ${pen.restPairs}, verify ${ms.toFixed(0)} ms`);
    return { pen, seq };
  };
  const SET: [string, () => ModelInfo, number][] = [['cube178', cube, 1], ['ginger1461', () => ginger(), 1], ['ginger-no-steps', () => ginger({ steps: 'zero' }), 1], ['synthetic5000', big, 3]];
  for (const kind of KINDS) for (const [name, mk, every] of SET) it(`${kind} ${name}`, () => {
    const r = measure(kind, name, mk(), {}, every); expect(r.pen.checked).toBe(true); expect(r.pen.floorParts).toBe(0);
    const n = mk().instances.length; expect(r.pen.partsHit).toBeLessThanOrEqual(Math.max(5, Math.round(n * 0.02)));
    if (n <= 200) expect(r.pen.pairs).toBe(0);
  }, 120000);
  it('directional sweep and reverse are measured too', () => { for (const settings of [{ sweep: true }, { reverse: true }, { sweep: true, direction: 'left' as const }]) { const r = measure('directional', 'ginger1461', ginger(), { settings }); expect(r.pen.floorParts).toBe(0); expect(r.pen.partsHit).toBeLessThanOrEqual(60) /* 실측 49(#296 전 ≤40): 제자리 페이드가 짧아져 막힌 부품이 일찍 불투명 */; } }, 120000);
  it('5000 parts: build and frames are fast (no O(n^2))', () => {
    const m = big();
    for (const kind of KINDS) {
      const t0 = performance.now(); const seq = buildSequence(kind, input(m, 600)); const tBuild = performance.now() - t0; const s = snapOf(sceneOf(seq, 600));
      const t1 = performance.now(); evaluate(s, 100, { models: { m } }); const tFirst = performance.now() - t1; const t2 = performance.now(); for (let f = 101; f < 141; f++) evaluate(s, f, { models: { m } }); const tFrame = (performance.now() - t2) / 40;
      console.log(`[seq-dir] ${kind} 5000 parts: build ${tBuild.toFixed(0)} ms, first frame (approach solve) ${tFirst.toFixed(0)} ms, then ${tFrame.toFixed(1)} ms/frame, ${JSON.stringify(lastApproachStats())}`);
      expect(tBuild).toBeLessThan(1500); expect(tFirst).toBeLessThan(3000); expect(tFrame).toBeLessThan(150);
    }
  }, 60000);
});

describe('seq-dir: a partial `targets` selection measures the selected parts (not the unfiltered model)', () => {
  const m = cube(); const picked = m.instances.filter((_, i) => i % 3 === 1 && i > 60).map((i) => i.id); const set = new Set(picked);
  const settings = { targets: picked } as const;
  it.each(KINDS)('%s: only the picked parts move and the sequence ends clean', (kind) => {
    const seq = buildSequence(kind, input(m, 360, { settings })); const all = seq.tracks.flatMap((t) => t.targetIds);
    expect(all.length).toBe(picked.length); expect(all.every((id) => set.has(id))).toBe(true); expect(seq.parts).toBe(picked.length);
    const s = snapOf(sceneOf(seq, 360)); expect(Object.keys(at(s, m, 359).instances)).toEqual([]);
    expect(Object.keys(at(s, m, 0).instances).every((id) => set.has(id))).toBe(true);
  });
  it('directional: every picked part starts beyond the model edge on the chosen side (true centres, not shifted indices)', () => {
    for (const [dir, axis, sign] of [['above', 1, 1], ['left', 0, -1], ['front', 2, 1]] as const) {
      const seq = buildSequence('directional', input(m, 360, { settings: { ...settings, direction: dir } })); const b = m.bounds; const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
      const edge = sign > 0 ? b.max[axis]! : b.min[axis]!;
      for (const t of seq.tracks) for (const id of t.targetIds) expect((center(m, id)[axis]! + sign * t.distanceFit! * diag - edge) * sign).toBeGreaterThanOrEqual(-1e-6);
    }
  });
  it('layer and wave order the picked parts by their own positions', () => {
    const lay = buildSequence('layer', input(m, 360, { settings: { ...settings, layers: 4 } })); const ys = lay.tracks.map((t) => mean(t.targetIds.map((id) => center(m, id)[1]!))); for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
    const o = waveOrigin(m.bounds); const d = (id: string) => { const c = center(m, id); return Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]); };
    const wv = buildSequence('wave', input(m, 360, { settings })); const rings = wv.tracks.map((t) => t.targetIds.map(d)); for (let i = 1; i < rings.length; i++) expect(Math.min(...rings[i]!)).toBeGreaterThanOrEqual(Math.max(...rings[i - 1]!) - 1e-6);
  });
});

describe('seq-dir: custom direction details', () => {
  const m = cube();
  it('elevation alone is honoured (angle defaults to 0 = from the front)', () => {
    const seq = buildSequence('directional', input(m, 360, { settings: { elevation: 0 } })); for (const t of seq.tracks) { expect(t.directionVec![2]).toBeCloseTo(1); expect(t.direction).toBe('front'); }
  });
  it('a non-unit directionVec (validator accepts 0.5..1.5) is normalised when used', () => {
    const seq = buildSequence('directional', input(m, 360, { settings: { angle: 90, elevation: 0 } })); const unit = snapOf(sceneOf(seq, 360));
    const scaled = snapOf(sceneOf({ ...seq, tracks: seq.tracks.map((t) => ({ ...t, directionVec: [t.directionVec![0] * 1.4, 0, 0] as [number, number, number] })) }, 360));
    expect(issues(scaled)).toEqual([]); for (const f of [30, 90, 150]) expect(JSON.stringify(at(scaled, m, f))).toBe(JSON.stringify(at(unit, m, f)));
  });
  it('editing the direction drops directionVec so the choice takes effect', () => {
    const seq = buildSequence('directional', input(m, 360, { settings: { angle: 90, elevation: 30 } })); const sc = sceneOf(seq, 360); const snap = snapOf(sc); const id = sc.animationTracks[0]!.id;
    const r = updateAnimation(snap, sc.id, id, { direction: 'below' }); expect(r.ok).toBe(true); if (!r.ok) return;
    const a = r.value.find((x) => x.id === id)!; expect(a.direction).toBe('below'); expect(a.directionVec).toBeUndefined();
    const other = r.value.find((x) => x.id !== id)!; expect(other.directionVec).toBeDefined();
    const keep = updateAnimation(snap, sc.id, id, { spinDeg: 10 }); expect(keep.ok && keep.value.find((x) => x.id === id)!.directionVec).toBeDefined();
    const r2 = setBuildDirectionIn(snap, [{ sceneId: sc.id, trackId: id }], 'left', 'above'); expect(r2.ok).toBe(true); if (r2.ok) { const t = r2.snapshot.scenes[0]!.animationTracks.find((x) => x.id === id)!; expect(t.direction).toBe('left'); expect(t.directionVec).toBeUndefined(); }
    const r3 = setSubmodelDirectionIn(snap, [{ sceneId: sc.id, trackId: id }], 1, 'back'); if (r3.ok) expect(r3.snapshot.scenes[0]!.animationTracks.find((x) => x.id === id)!.directionVec).toBeUndefined();
  });
});
