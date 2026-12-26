// "퍼져서 모이기" 재설계 (2026-12-24 — 조립 템플릿의 스타일 exploded): 바닥에 펼쳐 두고 옆에서 조립. 순수 로직 (DB 없음).
// 펼친 자리(겹치지 않음 · 모델 밖 · 바닥 위 · 먼저 집을 것이 위) · 처음과 끝 프레임 · 순서(설명서처럼과 같은 순서 함수) · 관통 · 동시에 나는 부품 수 · 속도 · 결정적 · 스키마
import { describe, expect, it } from 'vitest';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { GUIDED_CONFIG as G } from '../src/lib/media-assembly-guided-config';
import { SPREAD_CONFIG } from '../src/lib/media-assembly-spread-config';
import { maxTotalSecondsFor } from '../src/lib/media-length-config';
import { buildProjectFromTemplate, findPenetrationsInScene, modelStateAt, sortedScenes, validateSnapshot, worldBoxesOf, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { guidedOrder, spreadBags, spreadNaturalFrames, tablePath, tableSideOf } from '../src/lib/media-scene/assembly-sequence';
import { assemblyZones } from '../src/lib/media-scene/assembly-sequence/zones';
import { assemblySlots, planFor, tableLayoutOf } from '../src/lib/media-scene/evaluate';
import { sceneSequenceOf } from '../src/lib/media-scene/scene-sequence';
import { cube, ginger } from './media-seq-fixtures';

const FPS = 30;
const build = (m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate(ASM_SLUG as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, variant: 'exploded', ...extra } as never).snapshot;
const asm = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!;
/** 부품(칸)마다 펼친 자리를 떠나는 프레임 · 제자리에 닿는 프레임 */
function times(m: ModelInfo, s: ProjectSnapshot) {
  const ix = new Map(m.instances.map((i, k) => [i.id, k] as const)); const dep = new Float64Array(m.instances.length).fill(NaN), arr = new Float64Array(m.instances.length).fill(NaN);
  for (const a of asm(s).animationTracks) { if (a.kind !== 'assemble') continue; const span = a.durationFrames - 1; for (const sl of assemblySlots(planFor(m, a), a)) for (const id of sl.ids) { dep[ix.get(id)!] = a.startFrame + sl.start * span; arr[ix.get(id)!] = a.startFrame + (sl.start + sl.fall) * span; } }
  return { dep, arr };
}

describe('spread: the parts laid out on the floor', () => {
  for (const [name, mk] of [['cube', cube], ['ginger', () => ginger()]] as const) it(`${name}: no two laid-out parts overlap, none sits inside the model or under the floor, and the part picked first is on top of its stack`, () => {
    const m = mk(); const s = build(m); const sc = asm(s); const L = tableLayoutOf(m, sc.animationTracks)!; const w = worldBoxesOf(m)!; const n = m.instances.length; const { dep } = times(m, s);
    expect(L).toBeTruthy(); expect(sc.animationTracks.filter((a) => a.kind === 'assemble').every((a) => a.start?.kind === 'table')).toBe(true);
    const lo = (i: number, a: number) => w.box[i * 6 + a]! + L.off[i * 3 + a]!, hi = (i: number, a: number) => w.box[i * 6 + 3 + a]! + L.off[i * 3 + a]!;
    const e = 1e-6; let overlaps = 0, inside = 0, under = 0, wrongStack = 0;
    const order = [...Array(n).keys()].sort((p, q) => lo(p, 0) - lo(q, 0));
    for (let x = 0; x < n; x++) {
      const i = order[x]!;
      if (lo(i, 1) < m.bounds.min[1] - e) under++;
      if ([0, 2].every((a) => hi(i, a) > m.bounds.min[a]! + e && lo(i, a) < m.bounds.max[a]! - e)) inside++;
      for (let y = x + 1; y < n && lo(order[y]!, 0) < hi(i, 0) - e; y++) {
        const j = order[y]!; if (!(lo(j, 2) < hi(i, 2) - e && hi(j, 2) > lo(i, 2) + e)) continue;
        if (lo(j, 1) < hi(i, 1) - e && hi(j, 1) > lo(i, 1) + e) { overlaps++; continue; }
        const [up, down] = lo(i, 1) > lo(j, 1) ? [i, j] : [j, i]; if (!(dep[up]! <= dep[down]!)) wrongStack++; // 같은 자리에 쌓였으면 위의 것이 먼저 떠난다
      }
    }
    expect({ overlaps, inside, under, wrongStack }).toEqual({ overlaps: 0, inside: 0, under: 0, wrongStack: 0 });
    expect(L.top).toBeGreaterThan(m.bounds.min[1]); expect(L.bagBounds.filter(Boolean).length).toBeGreaterThan(1);
    // 먼저 조립하는 묶음이 모델에서 더 멀다 (남은 부품이 늘 모델 곁에 있다)
    const side = sc.animationTracks.find((a) => a.start)!.start!.side ?? 0; const ax = side % 2 === 0 ? 2 : 0; const sign = side < 2 ? 1 : -1;
    const far = L.bagBounds.map((b) => (b ? sign * (b.min[ax]! + b.max[ax]!) / 2 : 0)); for (let b = 1; b < far.length; b++) expect(far[b - 1]!, `bag ${b}`).toBeGreaterThan(far[b]!);
  });
  it('the first frame shows every part laid out and the build spot empty; the last frame is the finished model', () => {
    const m = cube(); const s = build(m); const sc = asm(s); const L = tableLayoutOf(m, sc.animationTracks)!;
    const first = modelStateAt(sc, m, 0, FPS).instances; let shown = 0;
    m.instances.forEach((inst, k) => { const st = first[inst.id]; expect(st, inst.id).toBeTruthy(); if (st!.visible) { shown++; expect(st!.offset.map((v) => +v.toFixed(6))).toEqual([0, 1, 2].map((a) => +L.off[k * 3 + a]!.toFixed(6))); expect(Math.hypot(...st!.offset)).toBeGreaterThan(1); } });
    expect(shown).toBeGreaterThanOrEqual(Math.ceil(m.instances.length * 0.95));
    expect(Object.keys(modelStateAt(sc, m, sc.durationFrames - 1, FPS).instances)).toEqual([]);
    // 펼친 쪽은 비고 모델 쪽은 자란다: 가운데 프레임에서 놓인 부품과 펼쳐 둔 부품이 둘 다 있다
    const mid = modelStateAt(sc, m, Math.floor(sc.durationFrames / 2), FPS).instances; const waiting = Object.keys(mid).length / m.instances.length; expect(waiting).toBeGreaterThan(0.2); expect(waiting).toBeLessThan(0.8);
  });
});

describe('spread: order, pace and safety', () => {
  it('builds in the same order as By the manual (the shared order function), a few parts in the air at a time, and nothing passes through a placed part', () => {
    const m = cube(); const s = build(m); const sc = asm(s); const { dep, arr } = times(m, s);
    const want = guidedOrder(m, assemblyZones(m)).seq.map((p) => p.inst.id);
    // 같은 순서 함수를 그대로 쓴다. 단 서로 닿지 않는 좌우 짝(mirror 쌍)은 한꺼번에 날리려고 짝을 앞으로 당겨 와요 — 어긋나는 거리는 짝을 찾는 범위(G.pair.lookahead) 안
    const got = sc.animationTracks.filter((a) => a.kind === 'assemble').flatMap((a) => a.targetIds);
    expect([...got].sort()).toEqual([...want].sort()); got.forEach((id, i) => expect(Math.abs(want.indexOf(id) - i), id).toBeLessThanOrEqual(G.pair.lookahead));
    let most = 0; for (let f = 0; f < sc.durationFrames; f++) { let c = 0; for (let k = 0; k < m.instances.length; k++) if (dep[k]! <= f && f < arr[k]!) c++; most = Math.max(most, c); }
    expect(most).toBeGreaterThan(0); expect(most).toBeLessThanOrEqual(6); // 개별 부품 간격을 12.5% 줄여(2026-12-25, TBD) 4 → 5개, 2026-12-26 흐름(1×가 두 배 빠름)으로 6개
    const r = findPenetrationsInScene(m, sc, FPS); expect(r.checked).toBe(true); expect({ pairs: r.pairs, floor: r.floorParts }).toEqual({ pairs: 0, floor: 0 });
    expect(sceneSequenceOf(sc)?.kind).toBe('spread'); expect(validateSnapshot(s).ok).toBe(true);
  });
  it('is deterministic, and the speed slider shortens or lengthens the assembly (Auto)', () => {
    const m = cube(); const a = build(m); expect(JSON.stringify(build(m))).toBe(JSON.stringify(a));
    const nat = spreadNaturalFrames({ model: m, fps: FPS }); expect(asm(a).durationFrames).toBe(nat);
    const fast = build(m, { asmSpeed: 2 }), slow = build(m, { asmSpeed: 0.5 });
    expect(Math.abs(asm(fast).durationFrames - nat / 2)).toBeLessThanOrEqual(1); expect(Math.abs(asm(slow).durationFrames - nat * 2)).toBeLessThanOrEqual(1);
    for (const x of [fast, slow]) {
      expect(validateSnapshot(x).ok).toBe(true); expect(sceneSequenceOf(asm(x))?.settings.speed).toBe(x === fast ? 2 : 0.5);
      expect(Object.keys(modelStateAt(asm(x), m, asm(x).durationFrames - 1, FPS).instances)).toEqual([]);
      expect(findPenetrationsInScene(m, asm(x), FPS).pairs).toBe(0);
    }
    // 느리게 하면 간격이 늘어 끝까지 조립한다 (끝에 멈춘 그림이 길게 남지 않는다)
    const last = Math.max(...asm(slow).animationTracks.map((t) => t.startFrame + t.durationFrames)); expect(asm(slow).durationFrames - last).toBeLessThan(3 * FPS);
    // 목표 길이: 짧은 길이에도 맞춘다 (한 번에 더 많이 집는다)
    const t12 = build(m, { length: { mode: 'target', seconds: 12 } }); expect(Math.abs(t12.durationFrames - 12 * FPS)).toBeLessThanOrEqual(1); expect(asm(t12).animationTracks.some((t) => t.start?.kind === 'table')).toBe(true);
    expect(Object.keys(modelStateAt(asm(t12), m, asm(t12).durationFrames - 1, FPS).instances)).toEqual([]);
  });
  it('large model: bags follow the zones, at most the configured number, and the plan stays inside the length cap', () => {
    const m = ginger(); const s = build(m); const sc = asm(s); const bags = new Set(sc.animationTracks.map((a) => a.start?.bag));
    expect(bags.size).toBeGreaterThan(2); expect(bags.size).toBeLessThanOrEqual(SPREAD_CONFIG.bags.maxBags); expect(s.durationFrames / FPS).toBeLessThanOrEqual(maxTotalSecondsFor(ASM_SLUG)); // 본편 한도 (2026-12-25: 180 → 360, 설정에서 읽는다)
    expect(validateSnapshot(s).ok).toBe(true); expect(Object.keys(modelStateAt(sc, m, sc.durationFrames - 1, FPS).instances)).toEqual([]);
    const b = spreadBags(100, Array.from({ length: 100 }, (_, i) => (i < 60 ? 0 : 1))); expect(b[59]).not.toBe(b[60]); expect([...b].sort((x, y) => x - y)).toEqual(b);
  });
});

describe('spread: path and schema', () => {
  it('the path lifts straight up, carries across, and ends moving only along the last leg', () => {
    const e: [number, number, number] = [100, -20, 40], via: [number, number, number] = [0, 30, 0];
    expect(tablePath(e, via, 30, 1)).toEqual(e); expect(tablePath(e, via, 30, 0)).toEqual([0, 0, 0]);
    const up = tablePath(e, via, 30, 1 - SPREAD_CONFIG.path.lift / 2); expect([up[0], up[2]]).toEqual([100, 40]); expect(up[1]).toBeGreaterThan(-20);
    const down = tablePath(e, via, 30, (1 - SPREAD_CONFIG.path.lift - SPREAD_CONFIG.path.carry) / 2); expect([down[0], down[2]]).toEqual([0, 0]); expect(down[1]).toBeGreaterThan(0); expect(down[1]).toBeLessThan(30);
    expect([0, 44, 46, 135, 180, 270, -90].map(tableSideOf)).toEqual([0, 0, 1, 2, 2, 3, 3]);
  });
  it('a table start validates; an unknown start kind or an out-of-range bag does not', () => {
    const m = cube(); const s = build(m); const patch = (start: unknown): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((x) => (x.id === 'scene-2' ? { ...x, animationTracks: x.animationTracks.map((a, i) => (i === 0 ? { ...a, start } : a)) } : x)) }) as ProjectSnapshot;
    expect(validateSnapshot(patch({ kind: 'table', side: 2, bag: 3 })).ok).toBe(true);
    expect(validateSnapshot(patch({ kind: 'desk' })).ok).toBe(false); expect(validateSnapshot(patch({ kind: 'table', bag: 999 })).ok).toBe(false); expect(validateSnapshot(patch({ kind: 'table', side: 7 })).ok).toBe(false);
  });
});
