// 조립 접근 경로 (부품이 이미 놓인 부품 · 바닥을 뚫지 않는 길 — media-scene/approach): 합성 장면(위에 튀어나온 판 아래로 끼워 넣기 · 오른쪽 · 바깥에서 오는 변형),
// 상자 정보가 없을 때는 예전 결과 그대로 · approach 'free' · 도착 프레임 불변 · 5000부품 성능 · 실제 샘플(Gingerbread House)의 전 · 후 겹침 횟수 · GLB에서 상자 읽기. DB 없음
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPROACH_CONFIG } from '../src/lib/media-approach-config';
import {
  approachCandidates, arrivalFrames, buildProjectFromTemplate, createAnimationTrack, createScene, emptySnapshot, evaluate, findPenetrations, findPenetrationsInScene, glbJsonEnd, lastApproachStats,
  modelInfoOf, partBoxesFromGlb, sortedScenes, validateSnapshot, worldBoxesOf, type AnimationTrack, type Bounds, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Scene, type Vec3,
} from '../src/lib/media-scene';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
type Box = [number, number, number, number, number, number];
/** 합성 모델: parts = 부품 종류의 로컬 상자 (없으면 상자 정보 없는 모델), list = [id, 종류, 단계, x, y, z] */
function synth(parts: (Box | null)[], list: [string, number, number, number, number, number][], withBoxes = true): ModelInfo {
  const instances: ModelInstanceInfo[] = list.map(([id, part, step, x, y, z]) => ({ id, part, step, submodel: null, transform: at(x, y, z) }));
  let mn: Vec3 = [Infinity, Infinity, Infinity]; let mx: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const [, part, , x, y, z] of list) { const b = parts[part] ?? BRICK; for (let k = 0; k < 3; k++) { const o = [x, y, z][k]!; mn[k] = Math.min(mn[k]!, o + b[k]!); mx[k] = Math.max(mx[k]!, o + b[3 + k]!); } }
  const bounds: Bounds = { min: mn, max: mx };
  return modelInfoOf(bounds, instances, { parts: parts.map((b, i) => ({ designation: String(i), name: `Part ${i}`, ...(withBoxes && b ? { box: b } : {}) })) });
}
const FPS = 30;
const track = (o: Partial<AnimationTrack> = {}, frames = 90): AnimationTrack => createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: frames, order: 'build-step', unit: 'part', direction: 'above', distanceStuds: 10, easing: 'ease-out', ...o });
const snapOf = (tracks: AnimationTrack[], frames = 90): ProjectSnapshot => {
  const sc = createScene({ id: 's', name: 'S', order: 0, startFrame: 0, durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: tracks });
  return { ...emptySnapshot({ aspect: '1:1', seconds: frames / FPS }), assets: [{ id: 'm', kind: 'model' }], scenes: [sc] };
};
const frames = (s: ProjectSnapshot, model: ModelInfo, from = 0, to = 89) => Array.from({ length: to - from + 1 }, (_, i) => evaluate(s, from + i, { models: { m: model } })!.model!);

// 부품 종류
const FLOOR: Box = [-32, 0, -32, 32, 4.8, 32]; const PILLAR: Box = [-4, 0, -4, 4, 26.8, 4]; const BEAM: Box = [-32, 0, -8, 32, 4.8, 8]; const BRICK: Box = [-4, 0, -4, 4, 11.2, 4];
/** 바닥 + 기둥 둘 + 위에 튀어나온 판(기둥 위, 단계 3) + 그 판 아래에 끼워 넣는 벽돌(단계 4) */
const UNDER_BEAM: [string, number, number, number, number, number][] = [
  ['floor', 0, 1, 0, 0, 0], ['pl', 1, 2, -28, 3.2, 0], ['pr', 1, 2, 28, 3.2, 0], ['beam', 2, 3, 0, 30, 0], ['under', 3, 4, 0, 3.2, 0],
];
const PARTS = [FLOOR, PILLAR, BEAM, BRICK];

describe('clear path: a part that slides in under an overhang', () => {
  const model = synth(PARTS, UNDER_BEAM);
  const base = track({ distanceStuds: 10 });
  it('before: it flew straight through the overhang; now: no overlap, and it does not come from straight above', () => {
    const before = findPenetrations(model, { ...base, approach: 'free' }, FPS);
    const after = findPenetrations(model, base, FPS);
    expect(before.checked).toBe(true);
    expect(before.pairs).toBeGreaterThan(0); expect(before.partsHit).toBeGreaterThan(0);
    expect(after.pairs).toBe(0); expect(after.floorParts).toBe(0);
    // 그 부품이 처음 움직이는 방향이 위가 아니다 (수평 성분이 있다)
    const s = snapOf([base]); let off: Vec3 | null = null;
    for (let f = 0; f < 89 && !off; f++) { const x = evaluate(s, f, { models: { m: model } })!.model!.instances.under; if (x?.visible && Math.hypot(...x.offset) > 1e-6) off = x.offset; }
    expect(off).not.toBeNull(); expect(Math.hypot(off![0], off![2])).toBeGreaterThan(1);
  });
  it('the final pose is untouched: every part is at its origin transform on the last frame', () => {
    expect(frames(snapOf([base]), model, 89, 89)[0]!.instances).toEqual({});
    expect(frames(snapOf([base]), model, 89, 89)[0]!.assembled).toBe(1);
  });
  it('a part that lands before the overhang is placed does not need a detour (the overhang is not there yet)', () => {
    const m2 = synth(PARTS, UNDER_BEAM.map((l) => (l[0] === 'under' ? ['under', 3, 2.5, 0, 3.2, 0] : l)) as typeof UNDER_BEAM);
    const lastDir = (() => { const s = snapOf([base]); for (let f = 0; f < 89; f++) { const x = evaluate(s, f, { models: { m: m2 } })!.model!.instances.under; if (x?.visible && Math.hypot(...x.offset) > 1e-6) return x.offset; } return null; })();
    expect(lastDir).not.toBeNull(); expect(Math.hypot(lastDir![0], lastDir![2])).toBeLessThan(1e-6);
    expect(findPenetrations(m2, base, FPS).pairs).toBe(0);
  });
});

describe('clear path: a part that is placed last inside a closed box appears in place instead of flying through the walls', () => {
  const BASE: Box = [-64, 0, -64, 64, 4.8, 64]; const LID: Box = [-50, 0, -50, 50, 4.8, 50]; const WALL_X: Box = [-4, 0, -64, 4, 40, 64]; const WALL_Z: Box = [-56, 0, -4, 56, 40, 4];
  const CLOSED: [string, number, number, number, number, number][] = [
    ['base', 0, 1, 0, 0, 0], ['wl', 1, 2, -60, 0, 0], ['wr', 1, 2, 60, 0, 0], ['wf', 2, 2, 0, 0, -60], ['wb', 2, 2, 0, 0, 60], ['lid', 4, 3, 0, 20, 0], ['inside', 3, 4, 0, 4.8, 0],
  ];
  const model = synth([BASE, WALL_X, WALL_Z, BRICK, LID], CLOSED);
  const t = track({ distanceStuds: 10 });
  const at = (s: ProjectSnapshot, f: number) => evaluate(s, f, { models: { m: model } })!.model!.instances.inside;
  it('before: the part flew through the lid; now: no overlap — it slides in only as far as the inside is free, never see-through (2026-12-22: no fade)', () => {
    expect(findPenetrations(model, { ...t, approach: 'free' }, FPS).pairs).toBeGreaterThan(0);
    expect(findPenetrations(model, t, FPS).pairs).toBe(0);
    const s = snapOf([t]);
    for (let f = 0; f < 89; f++) {
      const x = at(s, f); if (!x) continue; expect(x.opacity).toBeUndefined();
      // 닫힌 상자 안에서만 움직인다: 벽 안쪽 면 ±56 − 부품 반 폭 4 (+ 상자를 줄이는 여유 1mm씩) · 뚜껑 아래 (부품 윗면 4.8 + 11.2)
      if (x.visible) { expect(Math.abs(x.offset[0]!)).toBeLessThanOrEqual(54 + 1e-6); expect(Math.abs(x.offset[2]!)).toBeLessThanOrEqual(54 + 1e-6); expect(16 + x.offset[1]!).toBeLessThanOrEqual(20 + 2); }
    }
  });
  it('the other parts still fly as before, and the last frame is the finished model', () => {
    const s = snapOf([t]);
    expect(frames(s, model, 89, 89)[0]!.instances).toEqual({}); expect(frames(s, model, 89, 89)[0]!.assembled).toBe(1);
    const lid = Array.from({ length: 89 }, (_, f) => evaluate(s, f, { models: { m: model } })!.model!.instances.lid).filter((x) => x && x.visible && Math.hypot(...x.offset) > 1e-6);
    expect(lid.length).toBeGreaterThan(0);
  });
  it('with approach "free" the old flight is unchanged (it flies, no fade)', () => {
    const s = snapOf([{ ...t, approach: 'free' as const }]);
    const xs = Array.from({ length: 89 }, (_, f) => at(s, f)).filter((x) => x && x.visible && Math.hypot(...x.offset) > 1e-6);
    expect(xs.length).toBeGreaterThan(0); expect(xs.every((x) => x!.opacity === undefined)).toBe(true);
  });
});

describe('clear path: right and outward flights through parts that landed first', () => {
  // 한 줄로 늘어선 벽돌 9개, 오른쪽 것부터 놓인다 — 왼쪽 것은 오른쪽에서 날아오다 오른쪽의 놓인 부품을 모두 뚫는다
  const ROW: [string, number, number, number, number, number][] = [['floor', 0, 0, 0, 0, 0], ...Array.from({ length: 9 }, (_, i) => [`b${i}`, 3, 10 - i, -64 + i * 16, 3.2, 0] as [string, number, number, number, number, number])];
  const ROW_PARTS: (Box | null)[] = [[-100, 0, -20, 100, 4.8, 20], null, null, [-8, 0, -4, 8, 11.2, 4]];
  const rowModel = synth(ROW_PARTS, ROW);
  it('right: overlap before, none now', () => {
    const t = track({ direction: 'right', distanceStuds: 12, targetIds: ROW.slice(1).map((l) => l[0]) });
    expect(findPenetrations(rowModel, { ...t, approach: 'free' }, FPS).pairs).toBeGreaterThan(5);
    expect(findPenetrations(rowModel, t, FPS).pairs).toBe(0);
  });
  // 가운데에서 바깥으로 두 줄, 바깥 것부터 놓인다 — outward는 안쪽 부품이 바깥의 놓인 부품을 뚫는다
  const OUT: [string, number, number, number, number, number][] = [['floor', 0, 0, 0, 0, 0]];
  [56, 40, 24].forEach((r, i) => { OUT.push([`e${r}`, 3, 1 + i, r, 3.2, 0], [`w${r}`, 3, 1 + i, -r, 3.2, 0]); });
  const outModel = synth(ROW_PARTS, OUT);
  it('outward: overlap before, none now', () => {
    const t = track({ direction: 'outward', distanceStuds: 12, targetIds: OUT.slice(1).map((l) => l[0]) });
    expect(findPenetrations(outModel, { ...t, approach: 'free' }, FPS).pairs).toBeGreaterThan(0);
    expect(findPenetrations(outModel, t, FPS).pairs).toBe(0);
  });
  it('sub-model unit and an arc (path.bulge) are handled too', () => {
    const t = track({ direction: 'right', distanceStuds: 12, targetIds: ROW.slice(1).map((l) => l[0]), path: { kind: 'arc', bulge: 0.3 } });
    expect(findPenetrations(rowModel, { ...t, approach: 'free' }, FPS).pairs).toBeGreaterThan(0);
    expect(findPenetrations(rowModel, t, FPS).pairs).toBe(0);
  });
  it('an arc that would bulge into a neighbour is shrunk (arc 1 → less), straight line kept clear', () => {
    // 부품은 위에서 곡선으로 오는데 곡선이 부푸는 쪽(−z)에 먼저 놓인 벽이 있다
    const L: [string, number, number, number, number, number][] = [['floor', 0, 0, 0, 0, 0], ['wall', 2, 1, 0, 3.2, -22], ['p', 3, 2, 26, 3.2, 0]];
    const m = synth([[-60, 0, -20, 60, 4.8, 20], null, [-30, 0, -2, 30, 40, 2], BRICK], L);
    const t = track({ direction: 'above', distanceStuds: 10, targetIds: ['wall', 'p'], path: { kind: 'arc', bulge: 0.9 } });
    expect(findPenetrations(m, { ...t, approach: 'free' }, FPS).pairs).toBeGreaterThan(0);
    expect(findPenetrations(m, t, FPS).pairs).toBe(0);
  });
});

describe('clear path: no box information → exactly the old result', () => {
  const withBoxes = synth(PARTS, UNDER_BEAM); const noBoxes = synth(PARTS, UNDER_BEAM, false);
  const t = track({ distanceStuds: 10, path: { kind: 'arc', bulge: 0.2 }, speedVar: 0.5 });
  it('a model without boxes evaluates the same as the same model with approach "free" on every frame', () => {
    expect(worldBoxesOf(noBoxes)).toBeNull();
    expect(frames(snapOf([t]), noBoxes)).toEqual(frames(snapOf([{ ...t, approach: 'free' }]), withBoxes));
    expect(frames(snapOf([t]), noBoxes)).toEqual(frames(snapOf([{ ...t, approach: 'free' }]), noBoxes));
  });
  it('the box-aware result differs only where something was in the way', () => {
    const a = frames(snapOf([t]), withBoxes); const b = frames(snapOf([{ ...t, approach: 'free' }]), withBoxes);
    const different = new Set<string>();
    a.forEach((fa, i) => { for (const id of new Set([...Object.keys(fa.instances), ...Object.keys(b[i]!.instances)])) if (JSON.stringify(fa.instances[id]) !== JSON.stringify(b[i]!.instances[id])) different.add(id); });
    expect([...different]).toEqual(['under']);
  });
  it('parts whose box is unknown keep the old direction (others are still checked)', () => {
    const partial = synth([FLOOR, PILLAR, BEAM, null], UNDER_BEAM); // 벽돌 종류의 상자만 모른다
    expect(frames(snapOf([t]), partial)).toEqual(frames(snapOf([{ ...t, approach: 'free' }]), partial));
  });
  it('arrival frames (and the per-frame assembled share) do not depend on boxes or on approach', () => {
    const ctx = (m: ModelInfo) => ({ models: { m } });
    const s = snapOf([t]);
    expect(arrivalFrames(s, ctx(withBoxes))).toEqual(arrivalFrames(s, ctx(noBoxes)));
    expect(arrivalFrames(snapOf([{ ...t, approach: 'free' }]), ctx(withBoxes))).toEqual(arrivalFrames(s, ctx(withBoxes)));
    expect(frames(s, withBoxes).map((f) => f.assembled)).toEqual(frames(s, noBoxes).map((f) => f.assembled));
    // 같은 프레임에 보이는 부품 집합도 같다 (방향만 바뀐다)
    const vis = (fs: ReturnType<typeof frames>) => fs.map((f) => Object.entries(f.instances).filter(([, v]) => !v.visible).map(([id]) => id).sort());
    expect(vis(frames(s, withBoxes))).toEqual(vis(frames(s, noBoxes)));
  });
  it('the schema accepts approach "free" and rejects anything else', () => {
    expect(validateSnapshot(snapOf([{ ...t, approach: 'free' }])).ok).toBe(true);
    expect(validateSnapshot(snapOf([t])).ok).toBe(true);
    expect(validateSnapshot(snapOf([{ ...t, approach: 'clear' as unknown as 'free' }])).ok).toBe(false);
  });
  it('same input → same result (a fresh model object gives the same frames)', () => {
    expect(frames(snapOf([t]), synth(PARTS, UNDER_BEAM))).toEqual(frames(snapOf([t]), synth(PARTS, UNDER_BEAM)));
  });
});

describe('clear path: candidate directions', () => {
  it('the chosen direction comes first, then straight up, then tilted, then the horizontal compass — no duplicates', () => {
    const c = approachCandidates([1, 0, 0], null);
    expect(c[0]).toEqual([1, 0, 0]); expect(c[1]).toEqual([0, 1, 0]);
    expect(c.length).toBe(1 + 1 + APPROACH_CONFIG.candidates.tiltDeg.length * APPROACH_CONFIG.candidates.azimuths + APPROACH_CONFIG.candidates.azimuths - 1); // +x는 수평 후보와 겹쳐 빠진다
    for (const d of c) expect(Math.hypot(...d)).toBeCloseTo(1, 9);
    const above = approachCandidates([0, 1, 0], [10, 0, 0]);
    expect(above[1]).not.toEqual([0, 1, 0]); expect(above[1]![0]).toBeGreaterThan(0); // 위가 정한 방향이면 바로 기울인 위, 가까운 방위(모델 가운데 → 부품 쪽)부터
  });
});

describe('clear path: GLB part boxes', () => {
  const glb = (doc: object, junk = 0) => {
    const json = new TextEncoder().encode(JSON.stringify(doc)); const pad = (4 - (json.length % 4)) % 4;
    const out = new Uint8Array(20 + json.length + pad + junk); const v = new DataView(out.buffer);
    v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, json.length + pad, true); v.setUint32(16, 0x4e4f534a, true);
    out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + pad);
    return out;
  };
  const doc = { meshes: [{ extras: { part: 1 }, primitives: [{ attributes: { POSITION: 0 } }] }, { extras: { part: 0 }, primitives: [{ attributes: { POSITION: 1 } }] }, { extras: { part: 1 }, primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ min: [-4, 0, -8], max: [4, 11.2, 8] }, { min: [-8, 0, -4], max: [8, 4.8, 4] }] };
  it('reads min / max of each part kind from the JSON chunk (mesh order is not part order)', () => {
    const bytes = glb(doc, 50);
    expect(glbJsonEnd(bytes.subarray(0, 20))).toBe(20 + (bytes.length - 20 - 50));
    expect(partBoxesFromGlb(bytes, 3)).toEqual([[-8, 0, -4, 8, 4.8, 4], [-4, 0, -8, 4, 11.2, 8], null]);
  });
  it('a prefix that stops inside the JSON, a non-GLB file and a broken box give null (old behaviour)', () => {
    const bytes = glb(doc);
    expect(partBoxesFromGlb(bytes.subarray(0, bytes.length - 3), 2)).toBeNull();
    expect(glbJsonEnd(new TextEncoder().encode('{"not":"a glb file at all"}'))).toBeNull();
    expect(partBoxesFromGlb(glb({ meshes: [{ extras: { part: 0 }, primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [1, 1, 1], max: [0, 0, 0] }] }), 1)).toEqual([null]);
  });
});

describe('clear path: the server reads the same boxes (media-director-model)', () => {
  it('reads the head of a GLB file for the part boxes; a missing or broken file gives null', async () => {
    const { readGlbPartBoxes } = await import('../src/lib/media-director-model');
    const json = new TextEncoder().encode(JSON.stringify({ meshes: [{ extras: { part: 0 }, primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [-8, 0, -4], max: [8, 11.2, 4] }] }));
    const pad = (4 - (json.length % 4)) % 4; const out = new Uint8Array(20 + json.length + pad + 100); const v = new DataView(out.buffer);
    v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, json.length + pad, true); v.setUint32(16, 0x4e4f534a, true); out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + pad);
    const { configureStorage, put } = await import('../src/lib/storage');
    const { createLocalStorage } = await import('@lefa/pipeline/storage/local');
    configureStorage(createLocalStorage(mkdtempSync(join(tmpdir(), 'clear-path-'))));
    await put('pkg/model.glb', out); await put('pkg/junk.glb', 'not a glb');
    expect(await readGlbPartBoxes('pkg/model.glb', 1)).toEqual([[-8, 0, -4, 8, 11.2, 4]]);
    expect(await readGlbPartBoxes('pkg/junk.glb', 1)).toBeNull();
    expect(await readGlbPartBoxes('pkg/nope.glb', 1)).toBeNull();
    configureStorage(null);
  });
});

describe('clear path: a 5000-part model', () => {
  const N = { x: 25, z: 20, y: 10 };
  const list: [string, number, number, number, number, number][] = [];
  for (let y = 0; y < N.y; y++) for (let x = 0; x < N.x; x++) for (let z = 0; z < N.z; z++) list.push([`p${list.length}`, 0, y + 1, x * 16, y * 9.6, z * 16]);
  const big = synth([[-8, 0, -8, 8, 11.2, 8]], list);
  it('plans every part in well under the 1.5 s target and stays deterministic (box-test budget, not a clock)', () => {
    const s = snapOf([track({ direction: 'outward', order: 'seeded', distanceStuds: 400, distanceFit: 0.5, maxMovingParts: 300, curve: 'quint-out' }, 240)], 240);
    const t0 = performance.now(); evaluate(s, 100, { models: { m: big } }); const ms = performance.now() - t0;
    const st = lastApproachStats();
    console.log(`clear-path: ${list.length} parts planned in ${ms.toFixed(0)} ms (${st.boxTests} box tests, ${st.rerouted} rerouted, ${st.blocked} blocked, ${st.skipped} skipped)`);
    expect(st.parts).toBe(list.length);
    expect(st.skipped).toBe(0); // 예산을 다 쓰지 않았다
    expect(st.boxTests).toBeLessThan(APPROACH_CONFIG.budget.boxTests);
    expect(ms).toBeLessThan(4000); // 목표 1.5초 — 느린 CI를 위해 여유를 두고, 실제 수치는 위 로그
    const t1 = performance.now(); evaluate(s, 101, { models: { m: big } }); expect(performance.now() - t1).toBeLessThan(250); // 다음 프레임은 계획을 다시 만들지 않는다
  });
});

// ── 실제 샘플 (Gingerbread House 10267 — litor-pack 변환 결과에서 부품 상자 · 위치만 뽑은 것) ──
type GingerFx = { bounds: Bounds; parts: { designation: string; name: string; box: Box }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as GingerFx;
const ginger = (boxes: boolean): ModelInfo => modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
  const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
  return { id: `i${i}`, part, step: step ?? null, submodel: submodel ?? null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
}), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, ...(boxes ? { box: p.box } : {}) })), submodels: FX.submodels });
const GINGER = ginger(true); const GINGER_NO_BOX = ginger(false);
const template = (slug: string, extra: Record<string, unknown>, model: ModelInfo) =>
  buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion', partCount: model.instances.length, model, ...extra } as never).snapshot;
const free = (s: Scene): Scene => ({ ...s, animationTracks: s.animationTracks.map((a) => (a.kind === 'assemble' ? { ...a, approach: 'free' as const } : a)) });
const assembling = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((sc) => sc.animationTracks.some((a) => a.kind === 'assemble'));
/** 장면들의 합 (전: approach free · 후: 기본) */
function totals(s: ProjectSnapshot, model: ModelInfo) {
  const sum = { before: { pairs: 0, floor: 0, parts: 0 }, after: { pairs: 0, floor: 0, parts: 0 } };
  for (const sc of assembling(s)) {
    const b = findPenetrationsInScene(model, free(sc), s.fps); const a = findPenetrationsInScene(model, sc, s.fps);
    sum.before.pairs += b.pairs; sum.before.floor += b.floorParts; sum.before.parts += b.partsHit; sum.after.pairs += a.pairs; sum.after.floor += a.floorParts; sum.after.parts += a.partsHit;
  }
  return sum;
}

describe('clear path: the Gingerbread House sample (1461 parts) — before / after', () => {
  const cases: [string, string, Record<string, unknown>][] = [
    ['satisfying-build-v2', 'Rain', { variant: 'rain' }], ['satisfying-build-v2', 'Layer', { variant: 'layer' }], ['satisfying-build-v2', 'Magnetic', { variant: 'magnetic' }], ['satisfying-build-v2', 'Wave', { variant: 'wave' }],
    ['build-story', 'Build Story', {}], ['assembly-preview', 'Assembly Preview', {}], ['cinematic-reveal', 'Showcase', {}],
  ];
  it('the fixture is the real model (1461 parts, every part kind has a box)', () => {
    expect(GINGER.instances.length).toBe(1461); expect(FX.parts.length).toBe(178); expect(FX.parts.every((p) => p.box.length === 6)).toBe(true);
    expect(worldBoxesOf(GINGER)!.known).toBe(1461);
  });
  for (const [slug, label, extra] of cases) {
    it(`${label}: far fewer overlapping (flying part, placed part) pairs than before, no part flies through the floor`, () => {
      const s = template(slug, extra, GINGER); const r = totals(s, GINGER);
      console.log(`clear-path ${label.padEnd(17)} before: ${r.before.pairs} pairs (${r.before.parts} parts, ${r.before.floor} under the floor)  after: ${r.after.pairs} pairs (${r.after.parts} parts, ${r.after.floor} under the floor)`);
      expect(r.before.pairs).toBeGreaterThan(50);
      expect(r.after.pairs).toBeLessThanOrEqual(r.before.pairs * 0.25);
      expect(r.after.floor).toBe(0);
    });
  }
  it('Exploded / Dynamic Assembly: boxes may reorder parts (box-bottom layers) but never move the slot times — per track [frame, count] is the same with or without boxes', () => {
    for (const slug of ['exploded-assembly', 'dynamic-assembly']) {
      const sBox = template(slug, {}, GINGER); const sNo = template(slug, {}, GINGER_NO_BOX);
      const tracks = sBox.scenes.flatMap((x) => x.animationTracks.filter((t) => t.kind === 'assemble'));
      if (slug === 'exploded-assembly') expect(tracks.some((t) => t.start)).toBe(true);
      const varied = new Set(tracks.filter((t) => t.speedVar).map((t) => t.id));
      const slots = (ev: ReturnType<typeof arrivalFrames>) => { const m = new Map<string, [number, number][]>(); for (const e of ev) { const l = m.get(e.trackId) ?? []; l.push([e.frame, e.count]); m.set(e.trackId, l); }
        return Object.fromEntries([...m].sort().map(([k, l]) => [k, varied.has(k) ? [l.reduce((q, x) => q + x[1], 0), Math.max(...l.map((x) => x[0]))] : l.sort((x, y) => x[0] - y[0] || x[1] - y[1])])); };
      const aBox = arrivalFrames(sBox, { models: { m: GINGER } }); expect(aBox.length).toBeGreaterThan(0);
      expect(slots(arrivalFrames(sBox, { models: { m: GINGER_NO_BOX } })), slug).toEqual(slots(aBox));
      expect(slots(arrivalFrames(sNo, { models: { m: GINGER_NO_BOX } })), slug).toEqual(slots(aBox));
    }
  });
  it('without boxes the same templates evaluate exactly as with approach "free" (old behaviour), and arrival frames never change', () => {
    for (const [slug, , extra] of cases) {
      // reach 트랙(2026-12-22 조립 근본 수정)은 부품 상자가 거리와 층 순서(상자 아래 면 3.2mm 층 — 도착 프레임)도 정한다: 견줄 때는 둘 다 reach를 뺀 예전 트랙으로 — 그 트랙에서는 상자가 바꾸는 것이 길뿐이다
      const noReach = (x: Scene): Scene => ({ ...x, animationTracks: x.animationTracks.map((a) => { const { reach: _r, ...rest } = a; void _r; return rest; }) });
      const plain = (p: ProjectSnapshot): ProjectSnapshot => ({ ...p, scenes: p.scenes.map(noReach) });
      const sNoR = template(slug, extra, GINGER_NO_BOX); const sBoxR = template(slug, extra, GINGER); const sNo = plain(sNoR); const sBox = plain(sBoxR);
      // 분해 자리에서 모이는 트랙(start) · reach 트랙은 상자 아래 면 층으로 부품 순서를 정한다 — 그래도 슬롯 시각은 부품 순서와 상관없다:
      // 트랙마다 [도착 프레임, 그 프레임에 놓인 부품 수] 목록(부품 id 없이)은 상자가 있든 없든 같아야 한다 (상자가 start 트랙 도착 시각을 바꾸는 회귀를 잡는다)
      // 예외: 속도 차이(speedVar) 트랙은 부품 무게 · 부품 키마다 비행 시간이 달라 시각이 순서를 따라간다 — 그 트랙은 도착한 부품 수와 마지막 도착 프레임만 견준다
      const varied = new Set(sBoxR.scenes.flatMap((x) => x.animationTracks.filter((t) => t.speedVar).map((t) => t.id)));
      const slots = (ev: ReturnType<typeof arrivalFrames>) => { const m = new Map<string, [number, number][]>(); for (const e of ev) { const l = m.get(e.trackId) ?? []; l.push([e.frame, e.count]); m.set(e.trackId, l); }
        return Object.fromEntries([...m].sort().map(([k, l]) => [k, varied.has(k) ? [l.reduce((s, x) => s + x[1], 0), Math.max(...l.map((x) => x[0]))] : l.sort((x, y) => x[0] - y[0] || x[1] - y[1])])); };
      expect([...varied].some((id) => sBoxR.scenes.some((x) => x.animationTracks.some((t) => t.id === id && t.start)))).toBe(false); // start 트랙은 늘 시각까지 견준다
      for (const [withBoxes, noBoxes] of [[sBox, sNo], [sBoxR, sNoR]] as const) {
        const aBox = arrivalFrames(withBoxes, { models: { m: GINGER } });
        expect(slots(aBox)).toEqual(slots(arrivalFrames(withBoxes, { models: { m: GINGER_NO_BOX } })));
        expect(slots(arrivalFrames(noBoxes, { models: { m: GINGER_NO_BOX } }))).toEqual(slots(aBox));
      }
      // 장면 안 한 프레임을 골라 비교
      const sc = assembling(sBox)[0]!; const f = sc.startFrame + Math.floor(sc.durationFrames * 0.45);
      const freed = { ...sBox, scenes: sBox.scenes.map((x) => (x.id === sc.id ? noReach(free(x)) : x)) };
      const sNo2 = { ...sNo, scenes: sNo.scenes.map((x) => (x.id === sc.id ? noReach(x) : x)) };
      expect(evaluate(sNo2, f, { models: { m: GINGER_NO_BOX } })!.model).toEqual(evaluate(freed, f, { models: { m: GINGER } })!.model);
    }
  });
});
