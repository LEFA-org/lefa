// 덩어리 붙이기 (설계 H9 · 조각 Z9): 큰 서브 조립을 옆에서 만든 뒤 통째로 붙인다. 끈 상태의 계획은 media-guided-golden.test.ts가 지킨다.
import { describe, expect, it } from 'vitest';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { GUIDED_CONFIG } from '../src/lib/media-assembly-guided-config';
import { buildProjectFromTemplate, evaluate, modelStateAt, overlapsAtRest, remapFps, resolveTargets, setSceneDuration, validateSnapshot, worldBoxesOf, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { collectSeries, measureSeries } from '../src/lib/media-scene/assembly-metrics';
import { arrivalFrames } from '../src/lib/media-scene/arrival';
import { buildSequence, type SequenceInput } from '../src/lib/media-scene/assembly-sequence';
import { planLumps } from '../src/lib/media-scene/assembly-sequence/guided-lump';
import { guidedOrder } from '../src/lib/media-scene/assembly-sequence/guided-order';
import { copyPlacements } from '../src/lib/media-scene/assembly-sequence/sequential';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { asmMaxSpeed, naturalAssemblySeconds } from '../src/lib/media-scene/assembly';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';
import { guidedSnapshot } from './media-guided-helpers';
import { car, cube, ginger } from './media-seq-fixtures';

// 2026-12-25: 덩어리 붙이기는 기본이 꺼졌다 (주인 결정 — 놓는 부품은 모두 놓이는 순간 그 자리에서 보여야 한다). 이 파일은 켰을 때의 동작을 지킨다
(GUIDED_CONFIG.lump as { enabled: boolean }).enabled = true;

const FPS = 30;
const model = ginger();
const input = (seconds: number, extra: Partial<SequenceInput> = {}): SequenceInput => ({ model, fps: FPS, frames: seconds * FPS, seed: 42, idPrefix: 'g', endView: heroEndView(null), ...extra });
const subOf = (m: ModelInfo, id: string) => m.instances.find((i) => i.id === id)!.submodel!;
const nameOf = (sub: number) => model.submodels!.find((s) => s.id === sub)!.name;
/** 덩어리 하나 = 같은 offset · via로 같은 프레임에 붙는 트랙들 */
const keyOf = (t: { startFrame: number; durationFrames: number; lump?: { offset: unknown; via?: unknown } }) => JSON.stringify([t.lump!.offset, t.lump!.via, t.startFrame + t.durationFrames]);
const lumpsOf = (tracks: ReturnType<typeof buildSequence>['tracks']) => {
  const by = new Map<string, typeof tracks>();
  for (const t of tracks) if (t.lump) { const key = keyOf(t); by.set(key, [...(by.get(key) ?? []), t]); }
  return [...by.values()].map((list) => ({ tracks: list, ids: list.flatMap((t) => t.targetIds), sub: subOf(model, list[0]!.targetIds[0]!) }));
};

/** 덩어리 붙이기를 끈(기본) 장면 */
const offSnapshot = (): ProjectSnapshot => { const L = GUIDED_CONFIG.lump as { enabled: boolean }; L.enabled = false; try { return guidedSnapshot(model); } finally { L.enabled = true; } };

describe('guided lumps (side build)', () => {
  const seq = buildSequence('guided', input(200));
  const lumps = lumpsOf(seq.tracks);

  // 2026-12-25 (5차): 덩어리 붙이기는 끈 채로 둔다 (주인 결정). 아래 넷은 끈 기준으로 다시 썼다 — 켰을 때의 "서브 조립 전체가 한 덩어리"는 겉 타일을 마지막에 놓는 규칙과 맞지 않는다 (겉 타일이 덩어리에서 빠진다)
  it('side build off: every part is placed once in place, and each sub-assembly of lump size still arrives', () => {
    const plain = buildSequence('guided', input(200, { sideBuild: false }));
    expect(plain.tracks.some((t) => t.lump)).toBe(false);
    const ids = plain.tracks.flatMap((t) => t.targetIds);
    expect(new Set(ids).size).toBe(ids.length); expect(ids.length).toBe(model.instances.length);
    // 켰을 때 덩어리가 되는 크기(12개 이상 · 모델의 25% 이하)의 서브 조립도 빠짐없이 놓인다
    const placed = new Set(ids); const bySub = new Map<number, string[]>();
    for (const i of model.instances) if (i.submodel != null) bySub.set(i.submodel, [...(bySub.get(i.submodel) ?? []), i.id]);
    const sized = [...bySub.values()].filter((l) => l.length >= 12 && l.length <= model.instances.length * 0.25);
    expect(sized.length).toBeGreaterThanOrEqual(2);
    for (const l of sized) expect(l.every((id) => placed.has(id))).toBe(true);
    expect(plain.lastArrival).toBeLessThan(200 * FPS);
  });

  it('treats every copy the same way and leaves freestanding props in place', () => {
    const lumped = new Set(lumps.map((l) => l.sub));
    const groups = new Map<number, boolean[]>();
    for (const [sub, g] of copyPlacements(model)) groups.set(g, [...(groups.get(g) ?? []), lumped.has(sub)]);
    for (const list of groups.values()) expect(new Set(list).size).toBe(1);
    for (const prop of ['christmas-tree', 'train', 'pram', 'snowblower']) for (const s of model.submodels!.filter((x) => x.name.replace(/^.* - /, '') === prop)) expect(lumped.has(s.id), prop).toBe(false);
  });

  it('switches off: no lump tracks, and models without sub-assemblies are unchanged', () => {
    expect(buildSequence('guided', input(200, { sideBuild: false })).tracks.some((t) => t.lump)).toBe(false);
    const small = { ...input(30), model: car() };
    expect(buildSequence('guided', small)).toEqual(buildSequence('guided', { ...small, sideBuild: false }));
  });

  it('side build off: short and target lengths are planned in place and end inside the length', () => {
    for (const [seconds, extra] of [[8, {}], [75, { target: true }], [100, { target: true }]] as const) {
      const plan = buildSequence('guided', input(seconds, { ...extra, sideBuild: false }));
      expect(plan.tracks.some((t) => t.lump), `${seconds}s`).toBe(false);
      const ids = plan.tracks.flatMap((t) => t.targetIds);
      expect(new Set(ids).size, `${seconds}s`).toBe(model.instances.length);
      expect(plan.lastArrival, `${seconds}s`).toBeLessThan(seconds * FPS);
      for (const t of plan.tracks) expect(t.startFrame + t.durationFrames, `${seconds}s ${t.id}`).toBeLessThanOrEqual(seconds * FPS);
    }
  });

  it('does not lower the fastest speed of the slider', () => {
    expect(naturalAssemblySeconds(model)).toBeGreaterThan(naturalAssemblySeconds(model, false, { sideBuild: false }));
    expect(asmMaxSpeed(model)).toBe(2); // 2026-12-26 흐름: 1×가 예전 2×라 면 시간까지 고르게 퍼져 2×도 안전 길이 안이에요
  });

  describe('scene', () => {
    const snap: ProjectSnapshot = guidedSnapshot(model);
    const scene = snap.scenes.find((s) => s.id === 'scene-2')!;
    const tracks = scene.animationTracks.filter((t) => t.lump);
    const ctx = { models: { m: model } };

    it('validates, and rejects a lump that moves before its parts are built', () => {
      expect(tracks.length).toBeGreaterThan(0);
      expect(tracks.every((t) => t.seat && t.lump!.via && t.lump!.build! <= t.lump!.from)).toBe(true);
      const saved = JSON.parse(JSON.stringify(snap)) as ProjectSnapshot;
      const ok = validateSnapshot(saved); expect(ok.ok ? [] : ok.issues).toEqual([]);
      const bad = JSON.parse(JSON.stringify(snap)) as ProjectSnapshot;
      const t = bad.scenes.find((s) => s.id === 'scene-2')!.animationTracks.find((x) => x.lump)!; t.lump!.from = 0.2; t.lump!.build = 0.5;
      expect(validateSnapshot(bad).ok).toBe(false);
    });

    it('moves the finished lump together and presses it onto its place', () => {
      const one = tracks.filter((t) => keyOf(t) === keyOf(tracks[0]!));
      const ids = one.flatMap((t) => t.targetIds); const t = one[0]!;
      const end = scene.startFrame + t.startFrame + t.durationFrames - 1;
      const dock = scene.startFrame + t.startFrame + Math.round(t.lump!.from * (t.durationFrames - 1));
      const offsets = (f: number) => { const inst = evaluate(snap, f, ctx)!.model!.instances; return ids.map((id) => (inst[id]?.offset ?? [0, 0, 0]).map((v) => Math.round(v * 1000) / 1000).join(',')); };
      for (const f of [dock, Math.round((dock + end) / 2), end - 2]) expect(new Set(offsets(f)).size, `frame ${f}`).toBe(1);
      expect(offsets(dock)[0]).toBe(t.lump!.offset.map((v) => Math.round(v * 1000) / 1000).join(','));
      expect(offsets(end - 2)[0]).not.toBe('0,0,0');
      expect(new Set(offsets(end + 1))).toEqual(new Set(['0,0,0']));
      // 부품마다의 결합 소리는 옆자리에 끼워지는 때에 난다
      const clicks = arrivalFrames(snap, ctx).filter((e) => e.sceneId === 'scene-2' && e.frame >= scene.startFrame + t.startFrame && e.frame < dock);
      expect(clicks.length).toBeGreaterThan(0);
    });

    it('side build off: keeps the penetration, camera and zone limits', () => {
      const plain = offSnapshot();
      expect(plain.scenes.find((s) => s.id === 'scene-2')!.animationTracks.some((t) => t.lump)).toBe(false);
      const r = measureSeries(collectSeries(plain, model));
      const passed = Object.fromEntries(r.metrics.map((m) => [m.id, m.pass]));
      for (const id of ['M1', 'M2', 'M8', 'M10', 'M11']) expect(passed[id], `${id} ${r.metrics.find((m) => m.id === id)!.summary}`).toBe(true);
    }, 120000);
  });
});

// Z9 독립 리뷰에서 나온 것 (2026-12-24)
describe('guided lumps: review findings', () => {
  const issues = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); return v.ok ? [] : v.issues; };
  const assemblyScene = (s: ProjectSnapshot) => s.scenes.find((x) => x.id === 'scene-2')!;
  /** 덩어리마다 옮기는 모든 프레임(붙는 프레임 ~ 끝)에서 부품끼리 오프셋이 벌어진 가장 큰 값 (mm) */
  const carrySpread = (s: ProjectSnapshot) => {
    const sc = assemblyScene(s); let worst = 0;
    for (const l of lumpsOf(sc.animationTracks as never)) {
      const t = l.tracks[0]!; const end = t.startFrame + t.durationFrames - 1;
      const dock = Math.min(...l.tracks.map((x) => x.startFrame + Math.round(x.lump!.from * (x.durationFrames - 1))));
      for (let f = dock; f <= end; f++) {
        const st = modelStateAt(sc, model, f, s.fps).instances; const first = st[l.ids[0]!]?.offset ?? [0, 0, 0];
        for (const id of l.ids) { const o = st[id]?.offset ?? [0, 0, 0]; worst = Math.max(worst, Math.hypot(o[0]! - first[0]!, o[1]! - first[1]!, o[2]! - first[2]!)); }
      }
    }
    return worst;
  };

  it('long lengths do not switch the lumps on and off with rounding', () => {
    const off = [4800, 4860, 4980, 5130, 5190, 5250, 5310, 5370].filter((frames) => !buildSequence('guided', input(0, { frames })).tracks.some((t) => t.lump));
    expect(off).toEqual([]);
  }, 120000);

  it('side build off: the scene still validates after the scene length or the frame rate changes, and every part stays placed', () => {
    const snap: ProjectSnapshot = { ...offSnapshot(), templateSlug: ASM_SLUG as never }; const d = assemblyScene(snap).durationFrames; const all = model.instances.length;
    const placedIn = (x: ProjectSnapshot) => new Set(assemblyScene(x).animationTracks.filter((t) => t.kind === 'assemble').flatMap((t) => t.targetIds)).size;
    expect(assemblyScene(snap).animationTracks.some((t) => t.lump)).toBe(false); expect(placedIn(snap)).toBe(all);
    for (const k of [1.1, 0.75]) {
      const r = setSceneDuration(snap, 'scene-2', Math.round(d * k)); if (!r.ok) throw new Error(r.reason);
      expect(issues(r.snapshot), `×${k}`).toEqual([]); expect(placedIn(r.snapshot), `×${k}`).toBe(all);
      for (const t of assemblyScene(r.snapshot).animationTracks) expect(t.startFrame + t.durationFrames, `×${k} ${t.id}`).toBeLessThanOrEqual(assemblyScene(r.snapshot).durationFrames);
    }
    const slow = remapFps(snap, 24).snapshot;
    expect(issues(slow)).toEqual([]); expect(placedIn(slow)).toBe(all);
  }, 120000);

  it('parts flying to a lump built aside do not pass through finished parts', () => {
    const snap = guidedSnapshot(model); const sc = assemblyScene(snap); const w = worldBoxesOf(model)!; const s = w.shr; const ZERO = [0, 0, 0];
    const ov = (k: number, q: number, dk: readonly number[], dq: readonly number[]) => { let v = 1; for (let a = 0; a < 3; a++) { const l = Math.min(s[k * 6 + 3 + a]! + dk[a]!, s[q * 6 + 3 + a]! + dq[a]!) - Math.max(s[k * 6 + a]! + dk[a]!, s[q * 6 + a]! + dq[a]!); if (l <= 0) return 0; v *= l; } return v; };
    const index = new Map(model.instances.map((i, k) => [i.id, k] as const));
    const lumped = new Map<number, { key: string; dock: number }>();
    for (const t of sc.animationTracks) if (t.kind === 'assemble' && t.lump) for (const i of resolveTargets(model, t.targetIds)) lumped.set(index.get(i.id)!, { key: keyOf(t), dock: t.startFrame + Math.round(t.lump.from * (t.durationFrames - 1)) });
    const hits: string[] = []; let prev: ReturnType<typeof modelStateAt>['instances'] | null = null;
    for (let f = 0; f < sc.durationFrames; f++) {
      const st = modelStateAt(sc, model, f, snap.fps).instances;
      const off = (k: number): readonly number[] => st[model.instances[k]!.id]?.offset ?? ZERO; const seen = (k: number) => st[model.instances[k]!.id]?.visible !== false;
      if (prev) for (const [k, l] of lumped) {
        if (f >= l.dock || !seen(k)) continue;
        const o = off(k); const p = prev[model.instances[k]!.id]?.offset ?? ZERO;
        if (Math.hypot(o[0]! - p[0]!, o[1]! - p[1]!, o[2]! - p[2]!) <= 0.01) continue;
        const vol = ov(k, k, ZERO, ZERO);
        for (let q = 0; q < model.instances.length; q++) {
          if (lumped.get(q)?.key === l.key || !seen(q)) continue;
          const v = ov(k, q, o, off(q)); if (v <= 0) continue;
          const ex = (v - (overlapsAtRest(w, k, q) ? ov(k, q, ZERO, ZERO) : 0)) / vol;
          if (ex > 0.02) hits.push(`f${f} ${model.instances[k]!.id} -> ${model.instances[q]!.id} ${ex.toFixed(3)}`);
        }
      }
      prev = st;
    }
    expect(hits).toEqual([]);
  }, 120000);

  it('plans again when the view angle of a candidate changes, even if the run of angles looks the same', () => {
    const fresh = ginger(); const o = input(200); const table = assemblyZones(model); const order = guidedOrder(model, table); const N = order.seq.length;
    const lateTurn = (i: number) => (i < N - 1 ? 0 : 90), earlyTurn = (i: number) => (i < 1 ? 0 : 90); // 이어진 중복을 지우면 둘 다 [0, 90]
    planLumps(o, order, lateTurn);
    const expected = planLumps({ ...o, model: fresh }, guidedOrder(fresh, assemblyZones(fresh)), earlyTurn).lumps;
    expect(expected.length).toBeGreaterThan(0);
    expect(planLumps(o, order, earlyTurn).lumps).toEqual(expected);
  }, 120000);

  it('a shortened or re-timed assembly scene can still be saved (camera shots move with it)', () => {
    for (const [name, m] of [['car', car()], ['cube', cube()], ['ginger', model]] as const) {
      const snap = buildProjectFromTemplate('assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'C', creator: 'L', partCount: m.instances.length, model: m, hasBuildSteps: m.instances.some((i) => (i.step ?? 0) > 0), buildFirst: true }).snapshot;
      const sc: Scene = assemblyScene(snap); expect((sc.cameraTrack.options.shots ?? []).length, name).toBeGreaterThan(1);
      for (const k of [1.2, 0.95, 0.9, 0.75, 0.5]) {
        const r = setSceneDuration(snap, 'scene-2', Math.round(sc.durationFrames * k));
        if (r.ok) expect(issues(r.snapshot), `${name} ×${k}`).toEqual([]);
      }
      expect(issues(remapFps(snap, 24).snapshot), `${name} 24fps`).toEqual([]);
    }
  }, 120000);
});
