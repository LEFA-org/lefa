// 조립 덩어리 (사용자가 정하는 서브모델 — SequenceSettings.groups): 추천 · 순서 · 고정 각도 · 덩어리 속도 · 검증 · 편집 함수 · 전체 속도의 느린 쪽.
// 카메라는 미리보기 · 내보내기와 같은 evaluate()가 낸 값을 읽는다.
import { describe, expect, it } from 'vitest';
import { ASM_PACE } from '../src/lib/media-assembly-config';
import { ASSEMBLY_GROUPS_CONFIG as GC } from '../src/lib/media-assembly-groups-config';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { lengthCustomMaxSecondsFor } from '../src/lib/media-length-config';
import { buildProjectFromTemplate, evaluate, sortedScenes, validateSnapshot, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { asmGroupsOf, asmSpeedOf, assemblyCapSeconds } from '../src/lib/media-scene/assembly';
import { asmGroupsView, asmMinSpeed, asmPaceView, setAsmGroups, setAsmSpeed } from '../src/lib/media-scene/assembly-speed';
import {
  buildSequence, groupSpeedFrom, groupViewFrom, groupWarnings, guidedNaturalFrames, mergeGroups, moveGroup, moveParts, planGroups, recommendGroups, sanitizeGroups, sanitizeSettings, sequenceSpec, splitGroup, updateGroup,
  type AssemblyGroup,
} from '../src/lib/media-scene/assembly-sequence';
import { applyLengthChoice, markManual } from '../src/lib/media-scene/length-mode';
import { assemblyTracksOf } from '../src/lib/media-scene/scene-sequence';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { big, car, cube, ginger, grid } from './media-seq-fixtures';

const FPS = 30;
const build = (m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate('assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra } as never).snapshot;
const asm = (s: ProjectSnapshot): Scene => sortedScenes(s.scenes)[1]!;
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
const input = (m: ModelInfo) => ({ model: m, fps: FPS, seed: 0, idPrefix: 'a', endView: { yawDeg: 35, elevationDeg: 20, fill: 0.9 } });
type Tr = { startFrame: number; durationFrames: number; targetIds: string[] };
/** 덩어리마다 그 부품이 날기 시작해서 다 놓일 때까지 [첫 출발, 마지막 도착) */
const spans = (tracks: readonly Tr[], groups: readonly AssemblyGroup[]): [number, number][] => {
  const of = new Map<string, number>(); groups.forEach((g, i) => { for (const p of g.parts) of.set(p, i); });
  const out: [number, number][] = groups.map(() => [Infinity, -Infinity]);
  for (const t of tracks) for (const id of t.targetIds) { const g = out[of.get(id)!]!; g[0] = Math.min(g[0], t.startFrame); g[1] = Math.max(g[1], t.startFrame + t.durationFrames); }
  return out;
};
const lengths = (sp: readonly [number, number][]) => sp.map(([a, b]) => b - a);
/** 카메라가 보는 방향 (목표 → 카메라): 방위 · 높이 (도) */
const viewAt = (s: ProjectSnapshot, m: ModelInfo, frame: number) => {
  const c = evaluate(s, frame, { models: { m } })!.camera!; const d = [c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]] as const; const l = Math.hypot(...d);
  return { yaw: (Math.atan2(d[0], d[2]) * 180) / Math.PI, el: (Math.asin(d[1] / l) * 180) / Math.PI };
};
const yawGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const FIXED = { yawDeg: 120, elevationDeg: 40 };
/** 다른 덩어리의 길이가 달라져도 되는 폭 (프레임): 간격을 프레임으로 반올림하는 자리가 전체 길이에 따라 한 칸씩 달라진다 */
const SLACK = 2;

describe('recommended groups', () => {
  it('cube: three groups that cover every part once, in the automatic order', () => {
    const m = cube(); const rec = recommendGroups(m);
    expect(rec.map((g) => g.parts.length)).toEqual([60, 56, 62]); // 2026-12-25 안쪽부터(enclosure): 큐브의 구역 크기
    expect(rec.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(new Set(rec.flatMap((g) => g.parts)).size).toBe(m.instances.length);
    for (const g of rec) expect(g).toMatchObject({ view: 'auto', speed: 1 });
    expect(recommendGroups(m)).toEqual(rec); // 결정적
  });
  it('Gingerbread: 2 to 12 groups named after the LDraw submodels, far under the snapshot limit', () => {
    const m = ginger(); const rec = recommendGroups(m);
    expect(rec.length).toBeGreaterThanOrEqual(GC.recommend.min); expect(rec.length).toBeLessThanOrEqual(GC.recommend.max);
    expect(rec.reduce((n, g) => n + g.parts.length, 0)).toBe(m.instances.length);
    expect(Math.min(...rec.map((g) => g.parts.length))).toBeGreaterThanOrEqual(20); // 너무 잘게 쪼개지지 않는다
    const names = rec.map((g) => g.name);
    expect(names.every((n) => !!n)).toBe(true); expect(new Set(names).size).toBe(names.length); // 같은 이름에는 번호
    expect(names).toContain('christmas-tree'); expect(names.filter((n) => n!.startsWith('house')).length).toBeGreaterThanOrEqual(2);
    // 스냅샷 1 MB 한도: 1461부품의 덩어리 목록 전체가 약 11 KB
    expect(JSON.stringify(rec).length).toBeLessThan(20_000);
    expect(validateSnapshot(build(m, { asmGroups: rec })).ok).toBe(true);
  });
  it('a model with one zone and one submodel stays one group; an empty model has none', () => {
    const m = car(); const rec = recommendGroups(m);
    expect(rec.length).toBe(1); expect(rec[0]!.parts.length).toBe(m.instances.length);
    expect(recommendGroups({ ...m, instances: [] } as ModelInfo)).toEqual([]);
  });
});

describe('no groups, or the recommendation as it is: the same video', () => {
  it('saving the recommendation gives the same tracks and camera as no groups (cube · Gingerbread)', () => {
    for (const m of [cube(), ginger()]) {
      const frames = guidedNaturalFrames(input(m)); const rec = recommendGroups(m);
      const a = buildSequence('guided', { ...input(m), frames }); const b = buildSequence('guided', { ...input(m), frames, settings: { groups: rec } });
      expect(b.tracks).toEqual(a.tracks); expect(b.shots).toEqual(a.shots);
      expect(guidedNaturalFrames({ ...input(m), settings: { groups: rec } })).toBe(frames);
      expect(a.userGroups).toBeUndefined(); expect(b.userGroups!.map((g) => g.parts)).toEqual(rec.map((g) => g.parts.length)); expect(b.groupWarnings).toEqual([]);
    }
  }, 60000);
  it('the template: no groups stores nothing, the recommendation only adds the setting', () => {
    const m = cube(); const s0 = build(m); const rec = recommendGroups(m); const sr = build(m, { asmGroups: rec });
    expect(asm(s0).sequence!.settings?.groups).toBeUndefined(); expect(asmGroupsOf(s0)).toBeNull();
    expect(JSON.stringify(build(m, { asmGroups: null }))).toBe(JSON.stringify(s0));
    expect(asmGroupsOf(sr)).toEqual(rec);
    const strip = (s: ProjectSnapshot) => JSON.stringify({ ...s, scenes: s.scenes.map((x) => ({ ...x, sequence: undefined })) });
    expect(strip(sr)).toBe(strip(s0));
  });
  it('an empty list is the automatic order', () => {
    const m = cube(); const frames = guidedNaturalFrames(input(m)); const a = buildSequence('guided', { ...input(m), frames });
    const b = buildSequence('guided', { ...input(m), frames, settings: { groups: [] } }); expect(b.tracks).toEqual(a.tracks); expect(b.shots).toEqual(a.shots); expect(b.userGroups).toBeUndefined();
    expect(planGroups(m, [])).toBeNull();
  });
});

describe('group order', () => {
  it('parts are placed group by group in the order of the list, and the engine does not reorder', () => {
    const m = cube(); const rec = recommendGroups(m);
    for (const groups of [rec, moveGroup(rec, 'g3', 0), [...rec].reverse()]) {
      const q = buildSequence('guided', { ...input(m), frames: guidedNaturalFrames({ ...input(m), settings: { groups } }), settings: { groups } });
      const sp = spans(q.tracks, groups);
      for (let i = 1; i < sp.length; i++) expect(sp[i]![0], `${groups.map((g) => g.id)} ${i}`).toBeGreaterThanOrEqual(sp[i - 1]![1]); // 앞 덩어리가 다 놓인 뒤에 출발
      expect(new Set(q.tracks.flatMap((t) => t.targetIds)).size).toBe(m.instances.length); // 빠진 부품 없이
      for (const t of q.tracks) expect(new Set(t.targetIds.map((id) => groups.findIndex((g) => g.parts.includes(id)))).size).toBe(1); // 한 번에 나는 부품은 한 덩어리
      expect(q.userGroups!.map((g) => g.id)).toEqual(groups.map((g) => g.id));
      const of = planGroups(m, groups)!; expect(Array.from(of.of)).toEqual([...of.of].sort((a, b) => a - b));
    }
  });
  it('inside a group the automatic order is kept', () => {
    const m = cube(); const rec = recommendGroups(m); const auto = planGroups(m, rec)!.order.seq.map((p) => p.inst.id);
    const moved = planGroups(m, moveGroup(rec, 'g3', 0))!.order.seq.map((p) => p.inst.id);
    for (const g of rec) { const mine = new Set(g.parts); expect(moved.filter((id) => mine.has(id))).toEqual(auto.filter((id) => mine.has(id))); }
  });
  it('a group placed before what it stands on comes back as a warning (the order stays)', () => {
    const m = cube(); const rec = recommendGroups(m);
    expect(groupWarnings(m, rec)).toEqual([]);
    const top = moveGroup(rec, 'g3', 0); const w = groupWarnings(m, top);
    expect(w.length).toBeGreaterThan(0); expect(w[0]).toMatchObject({ groupId: 'g3', kind: 'support' }); expect(w[0]!.parts).toBeGreaterThan(0);
    for (const x of w) for (const need of x.needs) expect(top.findIndex((g) => g.id === need)).toBeGreaterThan(top.findIndex((g) => g.id === x.groupId));
    const q = buildSequence('guided', { ...input(m), frames: guidedNaturalFrames({ ...input(m), settings: { groups: top } }), settings: { groups: top } });
    expect(q.groupWarnings).toEqual(w); expect(q.userGroups![0]!.id).toBe('g3');
  });
  it('unknown part ids are ignored and parts in no group go to the last group', () => {
    const m = cube(); const rec = recommendGroups(m);
    const groups: AssemblyGroup[] = [{ id: 'a', parts: [...rec[2]!.parts.slice(0, 10), 'no-such-part'], view: 'auto', speed: 1 }, { id: 'b', parts: rec[0]!.parts.slice(0, 5), view: 'auto', speed: 1 }];
    const p = planGroups(m, groups)!;
    expect(p.groups.map((g) => [g.id, g.parts])).toEqual([['a', 10], ['b', m.instances.length - 10]]);
    expect(p.order.seq.length).toBe(m.instances.length);
    expect(p.order.seq.slice(0, 10).map((x) => x.inst.id).sort()).toEqual(rec[2]!.parts.slice(0, 10).sort());
    // 부품이 없는 덩어리는 건너뛴다
    expect(planGroups(m, [{ id: 'e', parts: [], view: 'auto', speed: 1 }, ...groups])!.groups.map((g) => g.id)).toEqual(['a', 'b']);
  });
});

describe('fixed view', () => {
  const m = cube(); const rec = recommendGroups(m); const groups = updateGroup(rec, 'g2', { view: FIXED });
  it('the camera keeps exactly that direction while the group is built, and does not turn inside it', () => {
    const s = build(m, { asmGroups: groups }); valid(s); const sc = asm(s);
    const [a, b] = spans(assemblyTracksOf(sc) as Tr[], groups)[1]!;
    for (let f = a; f <= b; f += 3) { const v = viewAt(s, m, sc.startFrame + f); expect(yawGap(v.yaw, FIXED.yawDeg), `frame ${f}`).toBeLessThan(0.05); expect(Math.abs(v.el - FIXED.elevationDeg), `frame ${f}`).toBeLessThan(0.05); }
    // 자동이면 같은 구간에서 카메라가 돈다 (고정이 실제로 무엇을 바꿨는지)
    const s0 = build(m, { asmGroups: rec }); const sc0 = asm(s0); const [a0, b0] = spans(assemblyTracksOf(sc0) as Tr[], rec)[1]!;
    const yaws: number[] = []; for (let f = a0; f <= b0; f += 3) yaws.push(viewAt(s0, m, sc0.startFrame + f).yaw);
    expect(Math.max(...yaws.map((y) => yawGap(y, yaws[0]!)))).toBeGreaterThan(5);
  });
  it('the plan: every composition inside the group has that view and no drift, and the turn happens in a gap before it', () => {
    const frames = guidedNaturalFrames({ ...input(m), settings: { groups } }); const q = buildSequence('guided', { ...input(m), frames, settings: { groups } });
    const [g1, g2, g3] = spans(q.tracks, groups); const inside = q.shots!.filter((x) => x.frame >= g2![0] && x.frame < g2![1]);
    expect(inside.length).toBeGreaterThan(0);
    for (const x of inside) { expect(yawGap(x.yawDeg, FIXED.yawDeg)).toBe(0); expect(x).toMatchObject({ elevationDeg: FIXED.elevationDeg, driftDeg: 0 }); }
    // 카메라가 옮겨 갈 틈: 앞 덩어리가 다 놓인 뒤 이 덩어리가 출발하기까지
    expect(g2![0] - g1![1]).toBeGreaterThanOrEqual(Math.round(GC.turn.seconds * FPS)); expect(g3![0] - g2![1]).toBeGreaterThan(0);
    // 고정 각도는 그 덩어리의 조립 자체를 바꾸지 않는다: 덩어리마다 걸리는 시간이 추천과 같다
    const q0 = buildSequence('guided', { ...input(m), frames: guidedNaturalFrames({ ...input(m), settings: { groups: rec } }), settings: { groups: rec } });
    lengths(spans(q.tracks, groups)).forEach((l, i) => expect(Math.abs(l - lengths(spans(q0.tracks, rec))[i]!)).toBeLessThanOrEqual(SLACK));
    expect(q.userGroups![1]).toMatchObject({ id: 'g2', view: FIXED, speed: 1 });
  });
  it('two fixed groups in a row each get their own view', () => {
    const other = { yawDeg: -60, elevationDeg: 10 }; const two = updateGroup(groups, 'g3', { view: other });
    const s = build(m, { asmGroups: two }); valid(s); const sc = asm(s); const sp = spans(assemblyTracksOf(sc) as Tr[], two);
    for (const [gi, want] of [[1, FIXED], [2, other]] as const) for (let f = sp[gi]![0]; f <= sp[gi]![1]; f += 5) { const v = viewAt(s, m, sc.startFrame + f); expect(yawGap(v.yaw, want.yawDeg), `g${gi + 1} frame ${f}`).toBeLessThan(0.05); expect(Math.abs(v.el - want.elevationDeg)).toBeLessThan(0.05); }
  });
});

describe('group speed', () => {
  const m = cube(); const rec = recommendGroups(m);
  const run = (groups: AssemblyGroup[]) => { const frames = guidedNaturalFrames({ ...input(m), settings: { groups } }); const q = buildSequence('guided', { ...input(m), frames, settings: { groups } }); return { frames, q, len: lengths(spans(q.tracks, groups)) }; };
  const base = run(rec);
  it('slower: only that group takes longer, and the video grows by the same amount', () => {
    const slow = run(updateGroup(rec, 'g3', { speed: 0.5 }));
    expect(Math.abs(slow.len[0]! - base.len[0]!)).toBeLessThanOrEqual(SLACK); expect(Math.abs(slow.len[1]! - base.len[1]!)).toBeLessThanOrEqual(SLACK);
    expect(slow.len[2]!).toBeGreaterThan(base.len[2]! * 1.6); expect(slow.len[2]!).toBeLessThan(base.len[2]! * 2.2);
    expect(Math.abs(slow.frames - base.frames - (slow.len[2]! - base.len[2]!))).toBeLessThanOrEqual(2 * SLACK);
    expect(slow.q.tracks.length).toBe(base.q.tracks.length); expect(slow.q.individualParts).toBe(base.q.individualParts); // 놓는 방식은 그대로
  });
  it('faster: only that group gets shorter', () => {
    const fast = run(updateGroup(rec, 'g1', { speed: 2 }));
    expect(Math.abs(fast.len[1]! - base.len[1]!)).toBeLessThanOrEqual(SLACK); expect(Math.abs(fast.len[2]! - base.len[2]!)).toBeLessThanOrEqual(SLACK);
    expect(fast.len[0]!).toBeLessThan(base.len[0]! * 0.7); expect(Math.abs(fast.frames - base.frames - (fast.len[0]! - base.len[0]!))).toBeLessThanOrEqual(2 * SLACK);
    expect(new Set(fast.q.tracks.flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
  });
  it('the flight itself slows down or speeds up with the group, within the configured range', () => {
    const slow = run(updateGroup(rec, 'g3', { speed: 0.5 })); const fast = run(updateGroup(rec, 'g3', { speed: 2 }));
    const mine = new Set(rec[2]!.parts); const flights = (q: typeof base.q, own: boolean) => q.tracks.filter((t) => t.targetIds.length === 1 && mine.has(t.targetIds[0]!) === own).map((t) => t.durationFrames); // 하나씩 놓는 부품의 비행
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(flights(slow.q, true))).toBeGreaterThan(mean(flights(base.q, true)) * 1.7);
    expect(mean(flights(fast.q, true))).toBeLessThan(mean(flights(base.q, true)) * 0.75); expect(mean(flights(fast.q, true))).toBeGreaterThanOrEqual(mean(flights(base.q, true)) * GC.flightScale.min - 1);
    expect(flights(slow.q, false)).toEqual(flights(base.q, false)); expect(flights(fast.q, false)).toEqual(flights(base.q, false));
  });
  it('the template (Auto) follows: the assembly scene grows by the slowed group and the snapshot is valid', () => {
    const s0 = build(m); const s = build(m, { asmGroups: updateGroup(rec, 'g3', { speed: 0.5 }) }); valid(s);
    expect(asm(s).durationFrames - asm(s0).durationFrames).toBe(run(updateGroup(rec, 'g3', { speed: 0.5 })).frames - base.frames); expect(asm(s).durationFrames).toBeGreaterThan(asm(s0).durationFrames + 3 * FPS);
    expect(s.durationFrames - s0.durationFrames).toBe(asm(s).durationFrames - asm(s0).durationFrames);
  });
});

describe('overall speed: the slow end', () => {
  it('the slider goes down to 0.25× and the assembly really takes that much longer (gaps and flights)', () => {
    expect(ASM_PACE.min).toBe(0.25); expect(ASM_PACE.max).toBe(2);
    const m = cube(); const s0 = build(m); const f0 = asm(s0).durationFrames;
    const med = (s: ProjectSnapshot) => { const d = assemblyTracksOf(asm(s)).map((t) => t.durationFrames).sort((a, b) => a - b); return d[d.length >> 1]!; };
    for (const v of [0.25, 0.5, 0.75]) {
      const r = setAsmSpeed(s0, v, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); const s = r.snapshot; valid(s);
      expect(Math.abs(asm(s).durationFrames - f0 / v), `${v}×`).toBeLessThanOrEqual(1);
      expect(med(s), `${v}× flight`).toBeGreaterThan(med(s0) * (1 / v) * 0.9);
      const last = Math.max(...assemblyTracksOf(asm(s)).map((t) => t.startFrame + t.durationFrames)); expect(asm(s).durationFrames - last).toBeLessThan(3 * FPS); // 끝에 멈춘 그림이 길게 남지 않는다
      expect(new Set(assemblyTracksOf(asm(s)).flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
      expect(asmPaceView(s, m)).toMatchObject({ mode: 'auto', value: v, min: ASM_PACE.min, slowLimited: false });
    }
  });
  it('a model too long for the limit reports it: the slow end moves up and slowLimited is true', () => {
    const m = grid(7000); const s0 = build(m); const nat = asm(s0).durationFrames / FPS; const cap = assemblyCapSeconds(); // 2026-12-26 흐름: 기본 속도가 빨라져 Gingerbread는 0.25×까지 한도 안이에요
    expect(nat / ASM_PACE.min).toBeGreaterThan(cap); expect(nat / 0.75).toBeLessThanOrEqual(cap); expect(nat / 0.5).toBeGreaterThan(cap); // 600초 한도: 0.75×는 들어가고 0.5×는 넘는다
    expect(asmMinSpeed(m, { fps: FPS, style: 'guided' })).toEqual({ min: 0.75, limited: true });
    expect(asmPaceView(s0, m)).toMatchObject({ min: 0.75, slowLimited: true });
    const r = setAsmSpeed(s0, 0.75, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason);
    expect(Math.abs(asm(r.snapshot).durationFrames - asm(s0).durationFrames / 0.75)).toBeLessThanOrEqual(1); // 한도에 걸리지 않고 실제로 1/0.75배
    expect(r.snapshot.durationFrames).toBeLessThanOrEqual(lengthCustomMaxSecondsFor(ASM_SLUG) * FPS + 4 * FPS);
    expect(asmMinSpeed(cube(), { fps: FPS, style: 'guided' })).toEqual({ min: ASM_PACE.min, limited: false });
  }, 60000);
});

describe('validation and limits', () => {
  const m = cube(); const rec = recommendGroups(m);
  const withGroups = (groups: unknown): ProjectSnapshot => { const s = build(m); return { ...s, scenes: s.scenes.map((sc) => (sc.sequence ? { ...sc, sequence: { ...sc.sequence, settings: { ...sc.sequence.settings, groups } } } : sc)) } as ProjectSnapshot; };
  it('schema: accepts well-formed groups and refuses the rest', () => {
    expect(validateSnapshot(withGroups(rec)).ok).toBe(true);
    expect(validateSnapshot(withGroups(updateGroup(updateGroup(rec, 'g1', { view: FIXED, name: '바닥' }), 'g2', { speed: 0.5 }))).ok).toBe(true);
    const g = rec[0]!;
    const bad: unknown[] = [
      'groups', [], Array.from({ length: GC.maxGroups + 1 }, (_, i) => ({ ...g, id: `x${i}`, parts: [] })),
      [g, { ...rec[1]!, id: g.id }], [{ ...g, id: '' }], [{ ...g, id: 'x'.repeat(GC.idMax + 1) }], [{ ...g, name: 'n'.repeat(GC.nameMax + 1) }], [{ ...g, name: 5 }],
      [{ ...g, parts: 'all' }], [{ ...g, parts: [1, 2] }], [{ ...g, parts: [''] }], [{ ...g, speed: 3 }], [{ ...g, speed: '1' }], [{ id: 'a', parts: [], view: 'auto' }],
      [{ ...g, view: 'front' }], [{ ...g, view: { yawDeg: 200, elevationDeg: 0 } }], [{ ...g, view: { yawDeg: 0, elevationDeg: GC.elevationDeg.max + 1 } }], [{ ...g, view: { yawDeg: 0 } }], [null],
      [{ ...g, parts: Array.from({ length: GC.maxPartIds + 1 }, (_, i) => `p${i}`) }],
    ];
    for (const groups of bad) expect(validateSnapshot(withGroups(groups)).ok, JSON.stringify(groups).slice(0, 120)).toBe(false);
  });
  it('sanitize: drops what it cannot read, keeps the first owner of a part, renames duplicate ids, snaps speed and view', () => {
    expect(sanitizeGroups(undefined)).toBeUndefined(); expect(sanitizeGroups('x')).toBeUndefined(); expect(sanitizeGroups([])).toBeUndefined(); expect(sanitizeGroups([null, 3, []])).toBeUndefined();
    const out = sanitizeGroups([
      { id: 'a', name: '  roof  ', parts: ['1', '2', 3, '', '2'], view: { yawDeg: 270, elevationDeg: 200 }, speed: 0.4 },
      { id: 'a', parts: ['2', '3'], view: 'sideways', speed: 7 }, 'junk', { parts: ['4'] },
    ])!;
    expect(out).toEqual([
      { id: 'a', name: 'roof', parts: ['1', '2'], view: { yawDeg: -90, elevationDeg: GC.elevationDeg.max }, speed: 0.5 },
      { id: 'g1', parts: ['3'], view: 'auto', speed: 2 }, { id: 'g2', parts: ['4'], view: 'auto', speed: 1 },
    ]);
    expect(sanitizeGroups(out)).toEqual(out); // 한 번 더 해도 같다
    const many = sanitizeGroups(Array.from({ length: GC.maxGroups + 5 }, (_, i) => ({ id: `x${i}`, parts: [`p${i}`], view: 'auto', speed: 1 })))!;
    expect(many.length).toBe(GC.maxGroups); expect(many.at(-1)!.parts.length).toBe(6); expect(many.flatMap((g) => g.parts).length).toBe(GC.maxGroups + 5); // 넘치는 덩어리는 마지막에 합친다
    expect(groupSpeedFrom(1.6)).toBe(2); expect(groupSpeedFrom(0.7)).toBe(0.5); expect(groupSpeedFrom(NaN)).toBe(1); expect(groupSpeedFrom(-1)).toBe(1);
    expect(groupViewFrom({ yawDeg: -190, elevationDeg: -90 })).toEqual({ yawDeg: 170, elevationDeg: GC.elevationDeg.min }); expect(groupViewFrom(null)).toBe('auto');
  });
  it('the sequence settings keep groups only for the kinds that build by groups', () => {
    for (const kind of ['guided', 'spread']) { const spec = sequenceSpec(kind)!; expect(spec.supports).toContain('groups'); expect(sanitizeSettings({ groups: rec }, spec).groups).toEqual(rec); expect(sanitizeSettings({ groups: 'x' }, spec).groups).toBeUndefined(); }
    const other = sequenceSpec('sequential')!; expect(other.supports).not.toContain('groups'); expect(sanitizeSettings({ groups: rec }, other).groups).toBeUndefined();
  });
});

describe('editing groups (pure functions for the editor)', () => {
  const g = (id: string, parts: string[], extra: Partial<AssemblyGroup> = {}): AssemblyGroup => ({ id, parts, view: 'auto', speed: 1, ...extra });
  const list = [g('a', ['1', '2', '3'], { name: 'A', speed: 0.5 }), g('b', ['4', '5'], { view: FIXED }), g('c', ['6'])];
  const frozen = JSON.stringify(list);
  it('merge: into the first of the picked groups, parts in group order', () => {
    expect(mergeGroups(list, ['c', 'a'])).toEqual([g('a', ['1', '2', '3', '6'], { name: 'A', speed: 0.5 }), list[1]]);
    expect(mergeGroups(list, ['a'])).toEqual(list); expect(mergeGroups(list, ['a', 'zz'])).toEqual(list);
  });
  it('split: the picked parts become a new group right after, with the same view and speed', () => {
    expect(splitGroup(list, 'a', ['2', '9'], { name: 'New' })).toEqual([g('a', ['1', '3'], { name: 'A', speed: 0.5 }), g('g1', ['2'], { name: 'New', speed: 0.5 }), list[1], list[2]]);
    expect(splitGroup(list, 'b', ['5'], { newId: 'b2' })[2]).toEqual(g('b2', ['5'], { view: FIXED }));
    expect(splitGroup(list, 'b', ['5'], { newId: 'a' })[2]!.id).toBe('g1'); // 쓰는 id는 다시 쓰지 않는다
    expect(splitGroup(list, 'a', ['1', '2', '3'])).toEqual(list); expect(splitGroup(list, 'a', [])).toEqual(list); expect(splitGroup(list, 'zz', ['1'])).toEqual(list);
  });
  it('move parts: out of where they are, to the end of the target group', () => {
    expect(moveParts(list, ['1', '6', '9'], 'b').map((x) => x.parts)).toEqual([['2', '3'], ['4', '5', '1', '6', '9'], []]);
    expect(moveParts(list, ['1'], 'zz')).toEqual(list); expect(moveParts(list, [], 'b')).toEqual(list);
  });
  it('reorder and update', () => {
    expect(moveGroup(list, 'c', 0).map((x) => x.id)).toEqual(['c', 'a', 'b']); expect(moveGroup(list, 'a', 99).map((x) => x.id)).toEqual(['b', 'c', 'a']); expect(moveGroup(list, 'zz', 0)).toEqual(list);
    expect(updateGroup(list, 'a', { name: '', speed: 2 })[0]).toEqual(g('a', ['1', '2', '3'], { speed: 2 }));
    expect(updateGroup(list, 'b', { view: 'auto' })[1]).toEqual(g('b', ['4', '5']));
    expect(updateGroup(list, 'c', { view: { yawDeg: 400, elevationDeg: 0 }, name: 'Top' })[2]).toEqual(g('c', ['6'], { name: 'Top', view: { yawDeg: 40, elevationDeg: 0 } }));
  });
  it('never changes its input, and every result passes validation', () => {
    const results = [mergeGroups(list, ['a', 'b']), splitGroup(list, 'a', ['1']), moveParts(list, ['1'], 'c'), moveGroup(list, 'a', 2), updateGroup(list, 'a', { speed: 2 })];
    expect(JSON.stringify(list)).toBe(frozen);
    for (const r of results) expect(sanitizeGroups(r)).toEqual(r);
  });
});

describe('in a project: view, set, and what is kept', () => {
  const m = cube(); const rec = recommendGroups(m); const mine = updateGroup(moveGroup(rec, 'g2', 0), 'g2', { view: FIXED, speed: 0.5 });
  const set = (s: ProjectSnapshot, groups: AssemblyGroup[] | null) => { const r = setAsmGroups(s, groups, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
  it('the view shows the recommendation until the user saves groups; clearing goes back to the automatic video', () => {
    const s0 = build(m);
    expect(asmGroupsView(s0, m)).toMatchObject({ stored: false, groups: rec, warnings: [], maxGroups: GC.maxGroups, speeds: GC.speeds });
    const s1 = set(s0, mine); valid(s1);
    expect(asmGroupsView(s1, m)).toMatchObject({ stored: true, groups: mine }); expect(asmGroupsView(s1, m)!.warnings).toEqual(groupWarnings(m, mine));
    expect(asm(s1).durationFrames).toBeGreaterThan(asm(s0).durationFrames); // 느리게 한 덩어리 · 각도를 옮길 틈
    expect(JSON.stringify(set(s1, null).scenes)).toBe(JSON.stringify(s0.scenes));
    expect(asmGroupsView({ ...s0, templateSlug: null } as ProjectSnapshot, m)).toBeNull(); expect(setAsmGroups({ ...s0, templateSlug: null } as ProjectSnapshot, mine, { model: m }).ok).toBe(false);
  });
  it('groups survive a speed change and a style change, and the speed survives a group change', () => {
    const s1 = set(build(m), mine);
    const r = setAsmSpeed(s1, 0.5, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason);
    expect(asmGroupsOf(r.snapshot)).toEqual(mine); expect(asmSpeedOf(r.snapshot)).toBe(0.5); valid(r.snapshot);
    const again = set(r.snapshot, updateGroup(mine, 'g1', { speed: 2 })); expect(asmSpeedOf(again)).toBe(0.5); expect(asmGroupsOf(again)![1]!.speed).toBe(2);
    const ex = previewTemplateSwitchStyled(s1, 'assembly', { model: m, hasBuildSteps: true, variant: 'exploded' }).snapshot; valid(ex);
    expect(asmGroupsOf(ex)).toEqual(mine);
    expect(asmGroupsOf(previewTemplateSwitchStyled(ex, 'assembly', { model: m, hasBuildSteps: true, variant: 'guided' }).snapshot)).toEqual(mine);
  });
  it('"spread out" also builds in the order of the groups', () => {
    const order = moveGroup(rec, 'g3', 0);
    const ex = previewTemplateSwitchStyled(build(m, { asmGroups: order }), 'assembly', { model: m, hasBuildSteps: true, variant: 'exploded' }).snapshot; valid(ex);
    const sp = spans(assemblyTracksOf(asm(ex)) as Tr[], order).map(([, b]) => b); // 놓이는 때 (출발은 모두 바닥에서)
    expect(sp).toEqual([...sp].sort((a, b) => a - b)); expect(sp[0]).toBeLessThan(sp[1]!);
  });
  it('Target keeps the length the user asked for; Manual keeps the scene length', () => {
    const t0 = applyLengthChoice(build(m), { mode: 'target', seconds: 40 }, { model: m, hasBuildSteps: true } as never); if (!t0.ok) throw new Error('target');
    const t1 = set(t0.snapshot, mine); valid(t1); expect(t1.durationFrames).toBe(t0.snapshot.durationFrames); expect(t1.length).toEqual({ mode: 'target', seconds: 40 }); expect(asmGroupsOf(t1)).toEqual(mine);
    const man = markManual(build(m)); const m1 = set(man, mine); valid(m1);
    expect(asm(m1).durationFrames).toBe(asm(man).durationFrames); expect(m1.durationFrames).toBe(man.durationFrames); expect(asmGroupsOf(m1)).toEqual(mine);
    expect(new Set(assemblyTracksOf(asm(m1)).flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
  });
});

describe('cost', () => {
  it('a 5000-part model with groups is planned within the budget', () => {
    const m = big(); const rec = recommendGroups(m); expect(rec.length).toBeGreaterThanOrEqual(1);
    const groups = rec.length > 1 ? updateGroup(updateGroup(moveGroup(rec, rec.at(-1)!.id, 0), rec[0]!.id, { view: FIXED }), rec.at(-1)!.id, { speed: 0.5 }) : updateGroup(rec, rec[0]!.id, { view: FIXED, speed: 0.5 });
    const t0 = performance.now();
    const frames = guidedNaturalFrames({ ...input(m), settings: { groups } }); const q = buildSequence('guided', { ...input(m), frames, settings: { groups } });
    const ms = performance.now() - t0;
    expect(new Set(q.tracks.flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
    expect(ms, `planning took ${Math.round(ms)} ms`).toBeLessThan(4000);
  }, 60000);
});

/** direction(asmKeep 포함)에 검증 문제가 없다 — 장면의 다른 문제(예: 부품 reach 범위)는 이 시험이 보는 것이 아니다 */
const directionValid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok ? [] : v.issues.filter((i) => i.path.startsWith('direction'))).toEqual([]); };
describe('chunks and speed survive leaving Assembly (direction.asmKeep)', () => {
  it('Assembly → Model tour → Assembly gives back the saved chunks and speed, without asking again', () => {
    const m = ginger(); const base = build(m);
    const chunked = setAsmGroups(base, mergeGroups(recommendGroups(m), ['g1', 'g2']), { model: m, hasBuildSteps: true });
    expect(chunked.ok).toBe(true); if (!chunked.ok) return;
    const saved = asmGroupsOf(chunked.snapshot)!; expect(saved.length).toBe(recommendGroups(m).length - 1);
    const sped = setAsmSpeed(chunked.snapshot, 1.5, { model: m, hasBuildSteps: true }); const withSpeed = sped.ok ? sped.snapshot : chunked.snapshot;
    const wantSpeed = asmSpeedOf(withSpeed);
    // 모델 투어로: 장면에는 없고 direction.asmKeep이 기억한다
    const tour = previewTemplateSwitchStyled(withSpeed, 'hero-reveal', { model: m, hasBuildSteps: true }).snapshot;
    expect(tour.templateSlug).toBe('hero-reveal'); expect(asmGroupsOf(tour)).toBeNull(); directionValid(tour);
    expect(tour.direction?.asmKeep?.groups).toEqual(saved);
    // 투어 → 다른 템플릿 → 조립: 기억이 이어진다
    const other = previewTemplateSwitchStyled(tour, 'cinematic', { model: m, hasBuildSteps: true }).snapshot; expect(other.direction?.asmKeep?.groups).toEqual(saved);
    const back = previewTemplateSwitchStyled(other, ASM_SLUG, { model: m, hasBuildSteps: true }).snapshot; directionValid(back);
    expect(back.templateSlug).toBe(ASM_SLUG); expect(asmGroupsOf(back)).toEqual(saved); expect(asmSpeedOf(back)).toBe(wantSpeed);
    expect(back.direction?.asmKeep).toBeUndefined(); // 조립이 다시 가진다 (장면이 단 하나의 출처)
  });
  it('nothing chosen → nothing remembered, and resetting to the recommendation forgets it', () => {
    const m = ginger(); const base = build(m);
    const tour = previewTemplateSwitchStyled(base, 'hero-reveal', { model: m, hasBuildSteps: true }).snapshot; expect(tour.direction?.asmKeep).toBeUndefined();
    const chunked = setAsmGroups(base, mergeGroups(recommendGroups(m), ['g1', 'g2']), { model: m, hasBuildSteps: true }); if (!chunked.ok) throw new Error('chunks');
    const reset = setAsmGroups(chunked.snapshot, null, { model: m, hasBuildSteps: true }); if (!reset.ok) throw new Error('reset');
    expect(previewTemplateSwitchStyled(reset.snapshot, 'hero-reveal', { model: m, hasBuildSteps: true }).snapshot.direction?.asmKeep).toBeUndefined();
  });
});
