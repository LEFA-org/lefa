// 조립 시퀀스 "Submodel": 서브모델을 각자 따로 조립한 뒤, 완성된 서브모델(덩어리)끼리 결합한다. 예: 자동차 → 차체(몸체) 조립 → 바퀴 · 엔진을 모델 밖에서 따로 조립 → 한 덩어리로 날아와 차체에 결합 → 완성.
//
// 구성: 가장 큰 서브모델 = 몸체 (제자리에서 Sequential로 조립 — 같은 설정이 그대로 걸린다). 그 밖에 부품이 minParts 이상인 서브모델 = 덩어리 (최대 maxLumps개). 작은 서브모델 · 서브모델 없는 부품은 몸체와 같이 조립한다.
// 덩어리 하나 = 조립 트랙 하나 (AnimationTrack.lump): 부품이 모델 밖의 "조립 자리"(제자리 + offset)에서 차례로 조립되고, 다 되면 덩어리 전체가 같은 offset으로 제자리까지 날아와 붙는다 (결합 직전 감속, 오버슈트 없음).
// 조립 자리의 방향: 덩어리의 모든 부품이 그 방향의 직선으로 몸체 · 먼저 붙은 덩어리를 뚫지 않고 들어올 수 있는 첫 방향 (approach.ts와 같은 스윕 검사 — 바깥 → 위 → 기울인 위 → 옆). 어느 방향도 안 되면 그 서브모델은 덩어리로 나르지 않고 몸체와 같이 부품별로 제자리에서 조립한다.
// 서브모델이 둘보다 적거나 덩어리를 하나도 못 만들면 Sequential로 폴백하고 AssemblySequence.fallback에 남긴다 (순서 출처는 그 모듈이 정한 그대로).
// 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (ASEQ_CONFIG.submodel — TBD).
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import { CAS_CONFIG } from '../../media-cinematic-assembly-config';
import { approachCandidates, solveApproaches, worldBoxesOf, type ApproachReq, type ApproachStats } from '../approach';
import type { ModelInfo, ModelInstanceInfo } from '../evaluate';
import { createAnimationTrack } from '../ops';
import type { AnimationTrack, Bounds, CameraShot, Vec3 } from '../schema';
import { curveOf, withTrackSettings } from './settings';
import { sequentialPlan, split } from './sequential';
import { emptySequence, type AssemblySequence, type SeqBeat, type SeqGroup, type SequenceInput } from './types';

type Lump = { sub: number; list: ModelInstanceInfo[]; box: Bounds; offset: Vec3; staged: Bounds; step: number; low: number };
const diagOf = (b: Bounds) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
const unionBox = (a: Bounds, b: Bounds): Bounds => ({ min: a.min.map((v, k) => Math.min(v, b.min[k]!)) as Vec3, max: a.max.map((v, k) => Math.max(v, b.max[k]!)) as Vec3 });
const shift = (b: Bounds, d: Vec3): Bounds => ({ min: b.min.map((v, k) => v + d[k]!) as Vec3, max: b.max.map((v, k) => v + d[k]!) as Vec3 });
const overlaps = (a: Bounds, b: Bounds) => [0, 1, 2].every((k) => a.min[k]! < b.max[k]! && a.max[k]! > b.min[k]!);
const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);

/** 부품들의 세계 상자 합 (부품 상자를 알면 그것, 모르면 위치 ± 여유) */
function boxOfParts(model: ModelInfo, list: readonly ModelInstanceInfo[], at: ReadonlyMap<string, number>): Bounds {
  const w = worldBoxesOf(model); const lo: Vec3 = [Infinity, Infinity, Infinity]; const hi: Vec3 = [-Infinity, -Infinity, -Infinity]; const pad = 8;
  for (const i of list) {
    const k = at.get(i.id)!; const o = k * 6; const p = posOf(i);
    if (w && !Number.isNaN(w.box[o]!)) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, w.box[o + a]!); hi[a] = Math.max(hi[a]!, w.box[o + 3 + a]!); }
    else if (p) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, p[a]! - pad); hi[a] = Math.max(hi[a]!, p[a]! + pad); }
  }
  return Number.isFinite(lo[0]!) ? { min: lo, max: hi } : { min: [0, 0, 0], max: [1, 1, 1] };
}

/** 이 방향으로 상자를 옮겨 모델 상자(+ 여유)에서 완전히 떨어지는 거리 (mm) */
function clearDistance(box: Bounds, d: Vec3, bounds: Bounds, margin: number): number {
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]!) < 1e-6) continue;
    const t = d[k]! > 0 ? (bounds.max[k]! + margin - box.min[k]!) / d[k]! : (box.max[k]! - (bounds.min[k]! - margin)) / -d[k]!;
    best = Math.min(best, t);
  }
  return Math.max(0, best);
}

/** 덩어리를 한 방향으로 나르는 길이 막히지 않는가: 모든 부품이 같은 직선으로 제자리까지 오는 동안 이미 놓인 부품(ord −1)에 겹친 부품 수 */
export function blockedParts(model: ModelInfo, members: readonly ModelInstanceInfo[], placedIdx: Uint8Array, at: ReadonlyMap<string, number>, d: Vec3, dist: number): number {
  const w = worldBoxesOf(model); if (!w) return Infinity; // 부품 상자를 모르면 길을 확인할 수 없다 — 막힌 것으로
  const ord = new Float64Array(model.instances.length).fill(Infinity); for (let k = 0; k < ord.length; k++) if (placedIdx[k]) ord[k] = -1;
  const reqs: ApproachReq[] = members.map((m) => ({ idx: at.get(m.id)!, ord: 0, dir: d, dist, bulge: 0, radial: null, fixed: true }));
  const stats: ApproachStats = { parts: 0, keptUserDir: 0, rerouted: 0, blocked: 0, skipped: 0, boxTests: 0 };
  // 결과가 있다 = 막혔거나 다른 길이 필요 · skipped = 상자를 모르는 부품 · 검사 예산이 떨어진 부품 (확인하지 못했으니 막힌 것으로)
  return solveApproaches(w, ord, model.bounds.min[1], reqs, stats).filter((r) => r !== null).length + stats.skipped;
}

export function submodelPlan(o: SequenceInput, sequential: (o: SequenceInput) => AssemblySequence = sequentialPlan): AssemblySequence {
  const K = C.submodel; const T = K.timing; const S = o.settings ?? {}; const { model, fps } = o;
  const fallback = (): AssemblySequence => ({ ...sequential(o), fallback: 'sequential' }); // 설정 · 적용 대상이 걸린 Sequential 그대로 (index.ts buildSequential)
  const tset = o.targetIds ? new Set(o.targetIds) : null;
  const scope = tset ? model.instances.filter((i) => tset.has(i.id)) : model.instances;
  const at = new Map<string, number>(); model.instances.forEach((i, k) => at.set(i.id, k));
  const bySub = new Map<number, ModelInstanceInfo[]>();
  for (const i of scope) if (typeof i.submodel === 'number') (bySub.get(i.submodel) ?? bySub.set(i.submodel, []).get(i.submodel)!).push(i);
  if (bySub.size < 2 || o.frames < 40) return fallback();
  // 몸체 = 가장 큰 서브모델 · 덩어리 후보 = 그 밖에 minParts 이상 (큰 순)
  const sizes = [...bySub].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
  const cands = sizes.slice(1).filter(([, l]) => l.length >= K.minParts);
  if (!cands.length) return fallback();
  const diag = Math.max(1, diagOf(model.bounds)); const margin = K.stage.marginFrac * diag;
  const hasSteps = new Set(scope.map((i) => i.step).filter((s): s is number => typeof s === 'number')).size >= 2;
  const mc: Vec3 = [0, 1, 2].map((k) => (model.bounds.min[k]! + model.bounds.max[k]!) / 2) as Vec3;
  // ── 붙는 순서: 조립 단계(있으면) → 아래 → 위. 먼저 붙는 것이 나중에 붙는 것의 장애물이다
  const draft = cands.map(([sub, list]) => { const box = boxOfParts(model, list, at); const steps = list.map((i) => i.step).filter((s): s is number => typeof s === 'number'); return { sub, list, box, step: hasSteps && steps.length ? Math.min(...steps) : 0, low: box.min[1] }; })
    .sort((a, b) => a.step - b.step || a.low - b.low || a.sub - b.sub);
  const placeCache = new Map<(typeof draft)[number], Lump>();
  // 덩어리 정하기: 큰 것부터 maxLumps개까지 막히지 않는 것을 받는다 (앞서 붙는 덩어리 · 덩어리가 못 된 서브모델의 부품은 이미 놓인 부품이다). 그 뒤 최종 몸체 기준으로 다시 확인해 막히는 것은 뺀다
  const half = Math.hypot(model.bounds.max[0]! - model.bounds.min[0]!, model.bounds.max[2]! - model.bounds.min[2]!) / 2;
  type Draft = (typeof draft)[number];
  const place = (dft: Draft, placed: Uint8Array, staged: readonly Bounds[]): Lump | null => {
    const cx = (dft.box.min[0]! + dft.box.max[0]!) / 2 - mc[0]!, cz = (dft.box.min[2]! + dft.box.max[2]!) / 2 - mc[2]!; const hr = Math.hypot(cx, cz);
    const d0: Vec3 = hr > 0.3 * half ? [cx / hr, 0, cz / hr] : [0, 1, 0];
    for (const d of approachCandidates(d0, hr > 1e-6 ? [cx, 0, cz] : null)) {
      let L = Math.max(clearDistance(dft.box, d, model.bounds, margin), K.stage.minFrac * diag);
      if (L > K.stage.maxFrac * diag) continue;
      // 이미 정한 조립 자리와 겹치지 않게 (겹치면 그 방향으로 더 간다)
      for (let n = 0; n < 4; n++) { const hit = staged.find((b) => overlaps(b, shift(dft.box, [d[0] * L, d[1] * L, d[2] * L]))); if (!hit) break; L += K.stage.gapFrac * diag + diagOf(hit) * 0.5; }
      if (L > K.stage.maxFrac * diag || blockedParts(model, dft.list, placed, at, d, L) > 0) continue;
      const offset: Vec3 = [d[0] * L, d[1] * L, d[2] * L];
      return { sub: dft.sub, list: dft.list, box: dft.box, offset, staged: shift(dft.box, offset), step: dft.step, low: dft.low };
    }
    return null; // 어느 방향도 막혔다 — 몸체와 같이 부품별로 제자리에서
  };
  const attachOrder = (x: Draft, y: Draft) => x.step - y.step || x.low - y.low || x.sub - y.sub;
  const candIds = new Set(draft.flatMap((d) => d.list.map((i) => i.id)));
  const placedFor = (before: (d: Draft) => boolean, extra: ReadonlySet<string>): Uint8Array => {
    const p = new Uint8Array(model.instances.length);
    for (const i of scope) if (!candIds.has(i.id) || extra.has(i.id)) p[at.get(i.id)!] = 1;
    for (const d of draft) if (before(d)) for (const i of d.list) p[at.get(i.id)!] = 1;
    return p;
  };
  const failed = new Set<string>(); let accepted: Draft[] = [];
  for (const dft of [...draft].sort((x, y) => y.list.length - x.list.length || x.sub - y.sub)) {
    if (accepted.length >= K.maxLumps) break;
    const earlier = accepted.filter((x) => attachOrder(x, dft) < 0); // 이미 받은 덩어리 가운데 먼저 붙는 것만 장애물
    const ok = place(dft, placedFor((d) => earlier.includes(d), failed), earlier.map((x) => placeCache.get(x)!.staged));
    if (ok) { placeCache.set(dft, ok); accepted.push(dft); } else for (const i of dft.list) failed.add(i.id);
  }
  const lumps: Lump[] = [];
  for (let pass = 0; pass < 3; pass++) {
    const sorted = [...accepted].sort(attachOrder); const keep: Draft[] = []; const out: Lump[] = [];
    const acceptedIds = new Set(sorted.flatMap((x) => x.list.map((i) => i.id)));
    for (const dft of sorted) {
      const nonLump = new Set(scope.filter((i) => !acceptedIds.has(i.id)).map((i) => i.id));
      const ok = place(dft, placedFor((d) => keep.includes(d), nonLump), out.map((x) => x.staged));
      if (ok) { keep.push(dft); out.push(ok); placeCache.set(dft, ok); }
    }
    if (keep.length === accepted.length) { lumps.push(...out); break; }
    accepted = keep; if (pass === 2) lumps.push(...out);
  }
  const inLump = new Set(lumps.flatMap((l) => l.list.map((i) => i.id)));
  if (!lumps.length) return fallback();
  // ── 시간: [몸체 조립][덩어리 1 조립 → 날아와 결합][덩어리 2 …(앞 덩어리가 날아오는 동안 시작)] [완성 머묾]
  const tail = Math.min(Math.round(T.tailSeconds * fps), Math.floor(o.frames / 4)); const A = o.frames - tail;
  const baseParts = scope.filter((i) => !inLump.has(i.id)); const total = scope.length;
  const minLump = Math.max(8, Math.round(T.lumpMinSeconds * fps));
  const baseEnd = Math.max(6, Math.min(A - lumps.length * minLump, Math.round(A * T.baseShare)));
  if (A - baseEnd < lumps.length * Math.min(minLump, 8)) return fallback();
  const rest = A - baseEnd; const wts = lumps.map((l) => l.list.length ** C.timing.weightPower);
  // 덩어리 i의 길이 d_i: 이웃과 겹치는 만큼(overlap × 날아오는 시간) 빼고 합이 rest — d_i = share_i × 배율
  const lapK = T.overlap * T.travelShare; const sum = wts.reduce((a, b) => a + b, 0);
  const share = wts.map((w) => w / sum); const eff = share.reduce((s, x, i) => s + x * (1 - (i < lumps.length - 1 ? lapK : 0)), 0);
  const durs = split(Math.round(rest / eff), share, Math.min(minLump, Math.floor(rest / lumps.length)));
  const starts: number[] = []; let t0 = baseEnd;
  durs.forEach((d, i) => { starts.push(t0); t0 += d - (i < durs.length - 1 ? Math.round(lapK * d) : 0); });
  const endAt = (i: number) => starts[i]! + durs[i]!;
  const over = endAt(lumps.length - 1) - A; if (over !== 0) durs[lumps.length - 1] = Math.max(2, durs[lumps.length - 1]! - over);
  // ── 몸체: Sequential 그대로 (남은 부품 = 몸체 · 작은 서브모델 · 서브모델 없는 부품)
  const baseModel: ModelInfo = { ...model, instances: baseParts };
  const spot = S.spotlight === 'off' ? undefined : S.spotlight ?? o.spotlight;
  const baseSeq = baseParts.length ? sequentialPlan({ ...o, model: baseModel, frames: baseEnd + Math.round(fps * 0.6), ...(spot ? { spotlight: spot } : {}) }) : emptySequence();
  const baseTracks: AnimationTrack[] = baseSeq.tracks.map((t) => {
    const { spotlight, ...rest } = withTrackSettings(t, S);
    return { ...rest, ...(S.direction ? { direction: S.direction } : {}), ...(S.distance !== undefined ? { distanceFit: S.distance } : {}), ...(spotlight && S.spotlight !== 'off' ? { spotlight } : {}) };
  });
  // ── 덩어리 트랙
  const curve = curveOf(S) ?? C.flight.curve; const stagger = S.stagger ?? T.partStagger; const F = CAS_CONFIG.flight.burst;
  const tracks: AnimationTrack[] = [...baseTracks]; const beats: SeqBeat[] = [...baseSeq.beats]; const groups: SeqGroup[] = [...baseSeq.groups];
  const gOff = groups.length;
  lumps.forEach((l, i) => {
    tracks.push(withTrackSettings(createAnimationTrack({
      id: `${o.idPrefix}-m${i + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', reach: C.band.reach, direction: S.direction ?? 'above', distanceStuds: 400, distanceFit: S.distance ?? F.distanceFit, order: hasSteps ? 'build-step' : 'bottom-up',
      easing: 'ease-out', curve: curve === C.flight.curve ? F.curve : curve, spinDeg: 0, seed: o.seed, targetIds: l.list.map((x) => x.id), startFrame: starts[i]!, durationFrames: durs[i]!, maxMovingParts: C.flight.maxMovingParts, stagger,
      lump: { offset: l.offset.map((v) => Math.round(v * 1000) / 1000) as Vec3, from: Math.round((1 - T.travelShare) * 1000) / 1000 },
    }), { ...S, spotlight: undefined, rotation: S.rotation }));
    beats.push({ kind: 'burst', ids: l.list.map((x) => x.id), group: gOff + i, startFrame: starts[i]!, durationFrames: durs[i]! });
    groups.push({ index: gOff + i, parts: l.list.length, startFrame: starts[i]!, endFrame: endAt(i), composition: 0 });
  });
  const lastArrival = Math.max(...tracks.map((t) => t.startFrame + t.durationFrames - 1));
  // ── 카메라: 몸체 구도(Sequential) → 덩어리마다 [조립 자리 구도 → 날아와 결합하는 구도] → 마지막 와이드 (Reveal 장면의 처음과 같게)
  const shots: CameraShot[] = baseSeq.shots.filter((_, i) => i < baseSeq.shots.length - 1 || !baseSeq.tracks.length).map((s) => ({ ...s }));
  const travel = Math.max(2, Math.round(K.camera.travelSeconds * fps)); const pad = K.camera.pad * diag;
  const padded = (b: Bounds): Bounds => ({ min: b.min.map((v) => v - pad) as Vec3, max: b.max.map((v) => v + pad) as Vec3 });
  const step = K.camera.yawStepDeg;
  lumps.forEach((l, i) => {
    const sign = i % 2 ? -1 : 1; const yaw = o.endView.yawDeg + sign * step * (1 + (i >> 1) * 0.3); const join = starts[i]! + Math.round((durs[i]! * (1 - T.travelShare)));
    const near = padded(l.staged); const path = padded(unionBox(l.box, l.staged));
    shots.push({ frame: starts[i]!, box: near, yawDeg: yaw, elevationDeg: K.camera.elevationDeg, fill: K.camera.fill, driftDeg: sign * K.camera.driftDeg, travelFrames: Math.max(1, Math.min(travel, join - starts[i]! - 2)) });
    shots.push({ frame: Math.max(starts[i]! + 1, join - Math.round(travel * 0.4)), box: path, yawDeg: yaw - sign * step * 0.5, elevationDeg: K.camera.elevationDeg, fill: K.camera.fill * 0.9, driftDeg: -sign * K.camera.driftDeg * 0.5, travelFrames: Math.max(1, Math.min(travel, endAt(i) - join)) });
  });
  const wideFrame = Math.min(o.frames - 1, Math.max(shots.at(-1)!.frame + 1, lastArrival - Math.round(travel * 0.5)));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean.at(-1); if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const n = clean[i + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? travel, n.frame - s.frame - 1)); });
  return { tracks, shots: clean, groups, beats, source: 'submodel', compositions: clean.length, featureCount: baseSeq.featureCount, individualParts: baseSeq.individualParts, lastArrival, parts: total };
}
