// 덩어리 붙이기 (설계 H9 · 조각 Z9): 큰 서브 조립을 옆에서 만든 뒤 통째로 붙인다. 끈 상태의 계획은 media-guided-golden.test.ts가 지킨다.
import { describe, expect, it } from 'vitest';
import { evaluate, validateSnapshot, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { collectSeries, measureSeries } from '../src/lib/media-scene/assembly-metrics';
import { arrivalFrames } from '../src/lib/media-scene/arrival';
import { buildSequence, type SequenceInput } from '../src/lib/media-scene/assembly-sequence';
import { copyPlacements } from '../src/lib/media-scene/assembly-sequence/sequential';
import { asmMaxSpeed, naturalAssemblySeconds } from '../src/lib/media-scene/assembly';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';
import { guidedSnapshot } from './media-guided-helpers';
import { car, ginger } from './media-seq-fixtures';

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

describe('guided lumps (side build)', () => {
  const seq = buildSequence('guided', input(200));
  const lumps = lumpsOf(seq.tracks);

  it('builds whole sub-assemblies aside, within the size limits', () => {
    expect(lumps.length).toBeGreaterThanOrEqual(2);
    for (const l of lumps) {
      const all = model.instances.filter((i) => i.submodel === l.sub).map((i) => i.id);
      expect([...l.ids].sort(), nameOf(l.sub)).toEqual(all.sort());
      expect(l.ids.length).toBeGreaterThanOrEqual(12);
      expect(l.ids.length).toBeLessThanOrEqual(model.instances.length * 0.25);
      // 한 덩어리의 트랙은 같은 프레임에 옮기기 시작한다 (붙는 프레임은 묶는 열쇠)
      const dock = l.tracks.map((t) => t.startFrame + t.lump!.from * (t.durationFrames - 1));
      expect(Math.max(...dock) - Math.min(...dock)).toBeLessThan(0.01);
    }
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

  it('falls back to building in place when the docks do not fit the length', () => {
    const short = buildSequence('guided', input(8)), off = buildSequence('guided', input(8, { sideBuild: false }));
    expect(short.tracks.some((t) => t.lump)).toBe(false);
    expect(short).toEqual(off);
    // 옮기는 시간을 빼면 부품이 서로 뚫지 않는 길이(1461부품 ÷ 초당 21개)보다 빽빽해지는 길이도
    expect(buildSequence('guided', input(75, { target: true }))).toEqual(buildSequence('guided', input(75, { target: true, sideBuild: false })));
    expect(buildSequence('guided', input(100, { target: true })).tracks.some((t) => t.lump)).toBe(true);
  });

  it('does not lower the fastest speed of the slider', () => {
    expect(naturalAssemblySeconds(model)).toBeGreaterThan(naturalAssemblySeconds(model, false, { sideBuild: false }));
    expect(asmMaxSpeed(model)).toBe(1.75);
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

    it('keeps the penetration, camera and zone limits', () => {
      const r = measureSeries(collectSeries(snap, model));
      const passed = Object.fromEntries(r.metrics.map((m) => [m.id, m.pass]));
      for (const id of ['M1', 'M2', 'M8', 'M10', 'M11']) expect(passed[id], `${id} ${r.metrics.find((m) => m.id === id)!.summary}`).toBe(true);
    }, 120000);
  });
});
