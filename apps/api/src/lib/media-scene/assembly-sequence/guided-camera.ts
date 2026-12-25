// Guided의 카메라 (설계서 H8 · H10, 구역 설계 3.4): 구도 묶음(조립 구역이 둘 이상이면 구역 하나 = 구도 하나, 아니면 이웃 부품 → 구도) · 구도마다 방위와 상자 · 회전 박자(부품이 하나도 날지 않는 구간)의 길이 → 구도(shots) · 회전 박자(turns) · 묶음(groups). 순수 · 결정적.
// 부르는 순서는 ./guided: guidedStage(박자보다 먼저 — 어떤 부품이 어느 구도인지, 회전에 드는 시간) → guided-beat의 guidedBeat → guidedShots(놓인 때를 보고 구도의 프레임을 정한다).
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { CAS_CONFIG as C } from '../../media-cinematic-assembly-config';
import type { AnimationTrack, Bounds, CameraShot } from '../schema';
import type { GuidedSeg } from './guided-beat';
import type { PlannedLump } from './guided-lump';
import type { GuidedOrder } from './guided-order';
import { boxOf, chooseView, diagOf, partition, segmentHitsBox, unionBox, type Part, type View } from './sequential';
import type { SeqGroup, SeqTurn, SeqZone, SequenceInput } from './types';
import type { AssemblyZones } from './zones';
import { worldBoxesOf } from '../approach';
import { followShots, type FollowInput } from './guided-follow';

type Comp = { lo: number; hi: number; box: Bounds; est: number; /** 구역 구도일 때: 이 구도가 맡은 구역 번호 (차례대로) */ zones?: number[] };

const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

export type GuidedStage = {
  /** 묶음마다 순서(order.seq)의 [lo, hi) */ groupBounds: { lo: number; hi: number }[];
  /** 순서의 칸 → 묶음 · 구도 */ groupOfIdx: Int32Array; compOf: Int32Array;
  /** 구도마다: 방위 · 카메라 상자 · 돌아 들어가는 프레임 수 · 그 앞에서 부품이 하나도 날지 않는 프레임 수 */
  views: View[]; camBoxes: Bounds[]; turnTo: number[]; windows: number[]; /** 고정 각도(사용자 덩어리)를 얹기 전의 windows (있을 때만) */ autoWindows?: number[];
  /** 끝 구도로 도는 프레임 수 · 카메라가 움직이기 전(endPre = 끝 구도로 가기 전) · 멈춘 뒤의 틈 · 채움 · 마지막 부품 뒤에 남기는 꼬리 */
  endTurn: number; pre: number; endPre: number; post: number; fill: number; tailFrames: number;
  /** 구역이 둘 이상일 때만: 구역표 · 순서의 칸마다 "지금 차례인 구역"(뒤 구역을 쌓는 중에 마무리하는 앞 구역의 부품은 뒤 구역 차례로 친다) */
  zones?: AssemblyZones; turnOf?: Int32Array;
};

/** 순서를 구역 차례대로 끊은 구도 (구역 하나 = 구도 하나). 길이가 모자라 구도마다 가장 짧은 시간을 줄 수 없으면 같은 물체의 이웃부터(그다음 짧은 것부터) 한 구도로 묶어요 */
function zoneComps(o: SequenceInput, order: GuidedOrder, table: AssemblyZones, estCost: (lo: number, hi: number) => number, W0: number): { comps: Comp[]; turnOf: Int32Array } {
  const zone = order.zone!; const turnOf = new Int32Array(zone.length); let top = 0;
  zone.forEach((z, i) => { if (z > top) top = z; turnOf[i] = top; });
  const comps: Comp[] = [];
  turnOf.forEach((z, i) => { const last = comps[comps.length - 1]; if (last && last.zones![0] === z) last.hi = i + 1; else comps.push({ lo: i, hi: i + 1, box: o.model.bounds, est: 0, zones: [z] }); });
  for (const c of comps) c.est = estCost(c.lo, c.hi);
  const Z = G.camera.zone; const fr = (s: number) => Math.round(s * o.fps);
  /** 앞 구도에서 넘어가는 회전 박자의 가장 긴 프레임 — 다른 물체면 멀리 돌아서 더 길다 */
  const windowInto = (a: Comp, b: Comp) => fr(Z.holdBeforeSeconds) + fr(sameObject(table, a, b) ? G.camera.turnSeconds.max : Z.farTurn.maxSeconds) + fr(G.camera.settleAfterSeconds);
  /** 지금의 구도 수로 구도마다 가장 짧은 시간과 회전 박자를 다 주는 데 드는 프레임 */
  const need = () => comps.reduce((sum, c, i) => sum + fr(G.beat.zoneMinSeconds) + (i ? windowInto(comps[i - 1]!, c) : 0), 0);
  while (comps.length > 1 && need() > W0) {
    let at = 0, best = Infinity;
    for (let i = 0; i + 1 < comps.length; i++) { const v = (sameObject(table, comps[i]!, comps[i + 1]!) ? 0 : 1e9) + comps[i]!.est + comps[i + 1]!.est; if (v < best) { best = v; at = i; } }
    const a = comps[at]!, b = comps[at + 1]!;
    comps.splice(at, 2, { lo: a.lo, hi: b.hi, box: a.box, est: a.est + b.est, zones: [...a.zones!, ...b.zones!] });
  }
  return { comps, turnOf };
}
/** 앞 구도의 마지막 구역과 뒤 구도의 첫 구역이 같은 물체인가 */
const sameObject = (table: AssemblyZones, a: Comp, b: Comp) => table.zones[a.zones![a.zones!.length - 1]!]!.objects.some((x) => table.zones[b.zones![0]!]!.objects.includes(x));

/** 구역 구도의 상자: 구역 부품(이 구도에서 마무리하는 앞 구역 부품까지)에, 이미 놓인 이웃을 contextPad 안쪽만큼 더해요 */
function zoneFocusBox(o: SequenceInput, table: AssemblyZones, c: Comp, seq: readonly Part[], partAt: readonly Part[], diag: number): Bounds {
  const list = [...seq.slice(c.lo, c.hi), ...c.zones!.flatMap((z) => table.zones[z]!.indices.map((k) => partAt[k]!))];
  const base = boxOf(o.model, list, 0, 0); const wb = worldBoxesOf(o.model);
  const pad = G.camera.zone.contextPad * diagOf(base); const min = [...base.min] as Bounds['min'], max = [...base.max] as Bounds['max'];
  for (let i = 0; wb && i < c.lo; i++) {
    const at = seq[i]!.idx * 6; if (Number.isNaN(wb.box[at]!)) continue;
    let near = true; for (let a = 0; a < 3; a++) if (wb.box[at + 3 + a]! < base.min[a]! - pad || wb.box[at + a]! > base.max[a]! + pad) { near = false; break; }
    if (near) for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a]!, Math.max(wb.box[at + a]!, base.min[a]! - pad)); max[a] = Math.max(max[a]!, Math.min(wb.box[at + 3 + a]!, base.max[a]! + pad)); }
  }
  // 날아오는 부품 몫: 옆 · 아래는 조금, 위(부품이 주로 오는 쪽)는 더
  const side = G.camera.zone.sidePad * diag; const top = G.camera.zone.topPad * diag;
  return { min: [min[0] - side, min[1] - side, min[2] - side], max: [max[0] + side, max[1] + top, max[2] + side] };
}

/**
 * 화면의 대략: 구역 상자를 방위 · 높이에서 보고 fill만큼 채웠을 때, 그 앞(카메라 쪽)에서 다른 상자들이 덮는 화면 비율. 계획은 화면 비율을 모르니 9:16 · 16:9 둘 다 재서 큰 쪽을 써요.
 * 실제 맞춤(evaluate의 fitToBox)과 같지는 않고 후보를 서로 비교하는 값이에요
 */
function frontCover(box: Bounds, v: View, fill: number, walls: readonly Part[], wb: Float64Array): number {
  if (!walls.length) return 0;
  const { fovDeg, grid: n } = G.camera.zone.view; const a = (v.yawDeg * Math.PI) / 180, e = (v.elevationDeg * Math.PI) / 180;
  const d = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; // 보는 점 → 카메라
  const r = [Math.cos(a), 0, -Math.sin(a)]; const u = [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)];
  const mid = [0, 1, 2].map((k) => (box.min[k]! + box.max[k]!) / 2); const half = [0, 1, 2].map((k) => (box.max[k]! - box.min[k]!) / 2);
  const dot = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  const span = (axis: number[], h: number[]) => Math.abs(axis[0]!) * h[0]! + Math.abs(axis[1]!) * h[1]! + Math.abs(axis[2]!) * h[2]!;
  const bw = span(r, half), bh = span(u, half);
  let worst = 0; const hit = new Uint8Array(n * n);
  for (const ratio of [9 / 16, 16 / 9]) {
    const w = Math.max(bw, bh * ratio, 1) / fill, h = w / ratio; const dist = h / Math.tan((fovDeg * Math.PI) / 360); hit.fill(0); let count = 0;
    for (const p of walls) {
      const o = p.idx * 6; const rel = [0, 1, 2].map((k) => (wb[o + k]! + wb[o + 3 + k]!) / 2 - mid[k]!); const ext = [0, 1, 2].map((k) => (wb[o + 3 + k]! - wb[o + k]!) / 2);
      const toward = dot(rel, d); if (toward <= 0 || toward >= dist) continue; // 구역보다 뒤이거나 카메라 뒤
      const scale = dist / (dist - toward); const x = dot(rel, r) * scale, y = dot(rel, u) * scale, ex = span(r, ext) * scale, ey = span(u, ext) * scale;
      const cell = (q: number, size: number) => ((q / size + 1) / 2) * n;
      for (let j = Math.max(0, Math.floor(cell(y - ey, h))); j < Math.min(n, Math.ceil(cell(y + ey, h))); j++) for (let i = Math.max(0, Math.floor(cell(x - ex, w))); i < Math.min(n, Math.ceil(cell(x + ex, w))); i++) if (!hit[j * n + i]) { hit[j * n + i] = 1; count++; }
    }
    worst = Math.max(worst, count / (n * n));
  }
  return worst;
}

/**
 * 구역 구도들의 방위 · 높이를 한꺼번에 (동적계획): 구도마다 구역 부품이 가리지 않고 다른 물체(이미 다 지은 큰 집 따위)가 앞을 덮지 않는 후보를 고르되, 이웃한 구도 사이는 돌 수 있는 각(reach[i]) 안이고
 * 마지막 구도는 영웅 방위에서 endReach 안 (끝 공개로 돌아올 수 있게). 값은 GUIDED_CONFIG.camera.zone.view
 */
function zoneViews(o: SequenceInput, table: AssemblyZones, zoneAt: ArrayLike<number>, comps: readonly Comp[], boxes: readonly Bounds[], seq: readonly Part[], reach: readonly number[], endReach: number, fill: number): View[] {
  const V = G.camera.zone.view; const wb = worldBoxesOf(o.model); const hero = o.endView.yawDeg;
  const [yawA, yawB] = G.camera.yawSweepDeg; const n = comps.length;
  const views: View[] = [];
  for (let yaw = 0; yaw < 360; yaw += V.yawStepDeg) for (const elevationDeg of V.elevationsDeg) views.push({ yawDeg: wrap(hero + yaw), elevationDeg });
  const every = <T>(list: T[], max: number) => (list.length > max ? list.filter((_, i) => i % Math.ceil(list.length / max) === 0) : list);
  const costs = comps.map((c, ci) => {
    const box = boxes[ci]!; const mid = box.min.map((v, a) => (v + box.max[a]!) / 2); const far = 2 * diagOf(box) + diagOf(o.model.bounds);
    const known = (p: Part) => !!wb && !Number.isNaN(wb.box[p.idx * 6]!);
    const points = every(seq.slice(c.lo, c.hi).filter(known), V.parts).map((p) => [0, 1, 2].map((a) => (wb!.box[p.idx * 6 + a]! + wb!.box[p.idx * 6 + 3 + a]!) / 2) as [number, number, number]);
    const walls = every(seq.slice(0, c.lo).filter(known), V.boxes);
    const mine = new Set(c.zones!.flatMap((z) => table.zones[z]!.objects)); // 이 구도가 짓는 물체. 같은 물체의 부품은 앞에 있어도 이웃이라 덮개로 치지 않아요
    const others = every(seq.slice(0, c.lo).filter((p, i) => known(p) && !table.zones[zoneAt[i]!]!.objects.some((x) => mine.has(x))), V.boxes);
    const target = hero + yawA + (yawB - yawA) * (n > 1 ? ci / (n - 1) : 0.5);
    return views.map((v) => {
      const a = (v.yawDeg * Math.PI) / 180, e = (v.elevationDeg * Math.PI) / 180;
      const cam: [number, number, number] = [mid[0]! + Math.cos(e) * Math.sin(a) * far, mid[1]! + Math.sin(e) * far, mid[2]! + Math.cos(e) * Math.cos(a) * far];
      let hidden = 0; for (const p of points) if (walls.some((w) => segmentHitsBox(p, cam, wb!.box, w.idx * 6))) hidden++;
      return V.occlusion * (points.length ? hidden / points.length : 0) + V.front * frontCover(box, v, fill, others, wb?.box ?? new Float64Array(0)) + V.target * (Math.abs(wrap(v.yawDeg - target)) / 180) + (v.elevationDeg === V.elevationsDeg[0] ? 0 : V.raise);
    });
  });
  // 뒤에서부터: rest[k] = 이 구도가 후보 k일 때 끝까지의 가장 작은 값 · next[i][k] = 그때의 다음 후보
  let rest = views.map((v, k) => (Math.abs(wrap(v.yawDeg - hero)) <= endReach + 1e-9 ? costs[n - 1]![k]! : Infinity));
  const next: number[][] = [];
  for (let i = n - 2; i >= 0; i--) {
    const pick: number[] = [];
    rest = views.map((v, k) => {
      let best = Infinity, at = k;
      views.forEach((w, j) => {
        const d = Math.abs(wrap(w.yawDeg - v.yawDeg)); if (d > reach[i + 1]! + 1e-9) return;
        const s = rest[j]! + V.turn * (d / 180) + (d < 1e-9 ? V.still : 0); if (s < best - 1e-9) { best = s; at = j; }
      });
      pick[k] = at; return costs[i]![k]! + best;
    });
    next[i] = pick;
  }
  let k = rest.indexOf(Math.min(...rest));
  return comps.map((_, i) => { const v = views[k]!; if (i < n - 1) k = next[i]![k]!; return v; });
}

/**
 * 구역 방위 · 높이는 계획에서 가장 비싼 계산이고 장면 길이 · 속도와는 상관이 없어요 (모델 · 구도 묶음 · 상자 · 돌 수 있는 각 · 영웅 방위에만 달려요).
 * 편집기는 한 번 바꿀 때 계획을 여러 번 세우니 모델마다 기억해 둬요 (같은 입력 → 같은 값)
 */
const viewCache = new WeakMap<SequenceInput['model'], Map<string, View[]>>();
function cachedZoneViews(...args: Parameters<typeof zoneViews>): View[] {
  const [o, , , comps, boxes, seq, reach, endReach, fill] = args;
  const key = JSON.stringify([o.endView.yawDeg, fill, reach, endReach, comps.map((c) => [c.lo, c.hi, c.zones]), boxes, seq.map((p) => p.idx)]);
  let byKey = viewCache.get(o.model); if (!byKey) { byKey = new Map(); viewCache.set(o.model, byKey); }
  let hit = byKey.get(key); if (!hit) { hit = zoneViews(...args); byKey.set(key, hit); }
  return hit;
}

/** estCost = 순서의 [lo, hi)를 보이는 데 드는 대략의 프레임 (박자가 정한다) · tail = 박자가 바라는 꼬리 프레임 · table = 조립 구역 (순서에 구역이 있을 때만 읽는다) */
export function guidedStage(o: SequenceInput, order: GuidedOrder, beat: { estCost: (lo: number, hi: number) => number; tail: number }, table?: AssemblyZones,
  /** 덩어리 붙이기: 옆에서 만드는 자리(lumps)는 구도 상자에만 더해요. 방위 · 높이는 덩어리 없이 고른 것(keep — 옆자리도 그 방위를 보고 정했어요)을 그대로 써요 */
  side: { lumps: readonly PlannedLump[]; keep: readonly View[] } | null = null,
  /** 사용자 덩어리의 고정 각도 (구역 번호 → 각도, 자동이면 null): 구역 구도의 방위 · 높이를 그 값으로 둔다 (회전 박자의 길이도 그 각에 맞는다) */
  fixedOf: ((zone: number) => View | null) | null = null): GuidedStage {
  const { model, fps } = o; const K = G; const seq = order.seq; const N = seq.length; const { estCost, tail } = beat;
  const sec = (s: number) => Math.max(1, Math.round(s * fps));
  const diag = Math.max(1, diagOf(model.bounds));

  // ── 구도 묶음: 이웃 부품을 그룹으로 → 구도(comp)로 (부품 상자가 합쳐도 작은 이웃끼리) ──
  const units: Part[][] = []; { let last = -1; seq.forEach((p, i) => { if (order.unit[i] !== last || order.source === 'spatial') { units.push([]); last = order.unit[i]!; } units[units.length - 1]!.push(p); }); }
  const groupCount = Math.max(1, Math.min(units.length, 16, Math.round(Math.sqrt(N) / 1.5)));
  const groupParts = partition(units, groupCount); let groupBounds: { lo: number; hi: number }[] = []; { let at = 0; for (const g of groupParts) { groupBounds.push({ lo: at, hi: at + g.length }); at += g.length; } }
  const boxRange = (lo: number, hi: number) => boxOf(model, seq.slice(lo, hi), diag, 0);
  const W0 = o.frames - tail; // 마지막 부품이 놓일 수 있는 가장 늦은 프레임 + 1
  const zoned = table && order.zone ? zoneComps(o, order, table, estCost, W0) : null;
  let comps: Comp[] = zoned ? zoned.comps : [];
  if (!zoned) for (const g of groupBounds) {
    const b = boxRange(g.lo, g.hi); const last = comps[comps.length - 1]; const u = last ? unionBox(last.box, b) : b;
    if (last && diagOf(u) <= K.camera.mergeDiag * diag) { last.hi = g.hi; last.box = u; last.est = estCost(last.lo, g.hi); } else comps.push({ lo: g.lo, hi: g.hi, box: b, est: estCost(g.lo, g.hi) });
  }
  const turnFrames = sec((K.camera.turnSeconds.min + K.camera.turnSeconds.max) / 2);
  const maxComps = Math.max(1, Math.min(K.camera.maxCompositions, Math.floor((0.2 * W0) / turnFrames) + 1, Math.floor(W0 / sec(K.camera.minHoldSeconds))));
  const minHold = sec(K.camera.minHoldSeconds);
  while (!zoned && comps.length > 1 && (comps.length > maxComps || comps.some((c) => c.est < minHold))) {
    let k = 0; comps.forEach((c, i) => { if (c.est < comps[k]!.est) k = i; });
    const left = k > 0 ? diagOf(unionBox(comps[k - 1]!.box, comps[k]!.box)) : Infinity; const right = k < comps.length - 1 ? diagOf(unionBox(comps[k]!.box, comps[k + 1]!.box)) : Infinity;
    const a = left <= right ? k - 1 : k; const m: Comp = { lo: comps[a]!.lo, hi: comps[a + 1]!.hi, box: unionBox(comps[a]!.box, comps[a + 1]!.box), est: comps[a]!.est + comps[a + 1]!.est };
    comps.splice(a, 2, m);
  }
  if (zoned) groupBounds = comps.map((c) => ({ lo: c.lo, hi: c.hi })); // 묶음 = 구도 (묶음이 구역 경계를 넘지 않게)
  const compOf = new Int32Array(N); comps.forEach((c, ci) => { for (let i = c.lo; i < c.hi; i++) compOf[i] = ci; });
  const groupOfIdx = new Int32Array(N); groupBounds.forEach((g, gi) => { for (let i = g.lo; i < g.hi; i++) groupOfIdx[i] = gi; });

  // ── 카메라 방위 (회전 박자의 길이를 정한다) ──
  const heroYaw = o.endView.yawDeg; const elev = K.camera.elevationDeg; const fill = Math.min(0.95, (zoned ? K.camera.zone.fill : K.camera.fill) * (o.closeCamera ? C.camera.closeFillBoost : 1));
  const flightPad = 0.12 * diag; const views: View[] = []; const camBoxes: Bounds[] = [];
  const partAt: Part[] = []; for (const p of seq) partAt[p.idx] = p;
  // 구역 구도의 회전: 같은 물체면 짧게, 다른 물체면 길게. 한 번에 도는 각은 그 시간 안에 돌 수 있는 만큼
  const keep = side && side.keep.length === comps.length ? side.keep : null;
  /** 옆에서 만드는 덩어리가 있는 구도의 상자는 그 자리와 옮겨 오는 길까지 (lumps의 lo가 구도 안) */
  const withSide = (box: Bounds, c: Comp): Bounds => (side?.lumps ?? []).reduce((u, l) => (l.lo >= c.lo && l.lo < c.hi ? [l.offset, ...l.via].reduce((v, at) => unionBox(v, { min: l.box.min.map((x, a) => x + at[a]!) as Bounds['min'], max: l.box.max.map((x, a) => x + at[a]!) as Bounds['max'] }), u) : u), box);
  const spin = zoned ? comps.map((c, ci) => (ci === 0 ? 0 : Math.round(K.camera.turnSeconds[sameObject(table!, comps[ci - 1]!, c) ? 'min' : 'max'] * fps))) : null;
  const reachDeg = (frames: number) => Math.min(K.camera.maxTurnDeg, (frames / fps) * K.camera.turnDegPerSecond);
  comps.forEach((c, ci) => {
    if (zoned) { camBoxes.push(zoneFocusBox(o, table!, c, seq, partAt, diag)); return; }
    const focus = seq.slice(c.lo, c.hi); const bx = boxOf(model, focus, diag, 0);
    const box: Bounds = { min: bx.min.map((v) => v - flightPad) as Bounds['min'], max: bx.max.map((v) => v + flightPad) as Bounds['max'] }; camBoxes.push(box);
    if (keep) return;
    const [a, b] = K.camera.yawSweepDeg; const target = heroYaw + a + (b - a) * (comps.length > 1 ? ci / (comps.length - 1) : 0.5);
    const prev = views[ci - 1] ?? null;
    const v = chooseView(model, focus, seq.slice(0, c.lo), box, 'wide', prev, heroYaw, fill, target, { baseElevationDeg: elev });
    if (prev) { const d = wrap(v.yawDeg - prev.yawDeg); if (Math.abs(d) > K.camera.maxTurnDeg) views.push({ yawDeg: prev.yawDeg + Math.sign(d) * K.camera.maxTurnDeg, elevationDeg: v.elevationDeg }); else views.push(v); } else views.push(v);
  });
  // 다른 물체로 넘어가는 회전 · 끝 공개는 필요하면 더 멀리 돌아요(반대편에 선 작은 물체는 큰 집을 등져야 보여요) — 그만큼 오래 돌고, 그동안은 부품이 날지 않아요
  const far = K.camera.zone.farTurn;
  if (keep) views.length = 0, views.push(...keep);
  else if (spin) views.push(...cachedZoneViews(o, table!, order.zone!, comps, camBoxes, seq, spin.map((frames, ci) => (ci && !sameObject(table!, comps[ci - 1]!, comps[ci]!) ? far.maxDeg : reachDeg(frames))), far.maxDeg, fill));
  const autoViews = fixedOf && zoned ? views.slice() : null; // 고정 각도를 얹기 전의 방위 — 박자가 구조(개별 부품 수)를 정할 때는 이쪽의 회전 박자를 읽는다 (각도를 고정해도 다른 것이 달라지지 않게)
  if (fixedOf && zoned) comps.forEach((c, ci) => { const v = c.zones!.length === 1 ? fixedOf(c.zones![0]!) : null; if (v) views[ci] = v; });
  if (side) comps.forEach((c, ci) => { camBoxes[ci] = withSide(camBoxes[ci]!, c); });
  const farLen = (least: number, from: number, to: number) => Math.max(least, Math.round(Math.min(far.maxSeconds, Math.abs(wrap(to - from)) / far.degPerSecond) * fps));
  const turnLen = (from: number, to: number) => Math.round(Math.min(K.camera.turnSeconds.max, Math.max(K.camera.turnSeconds.min, Math.abs(wrap(to - from)) / K.camera.turnDegPerSecond)) * fps);
  const pre = Math.round((zoned ? K.camera.zone.holdBeforeSeconds : K.camera.holdBeforeSeconds) * fps), post = Math.round(K.camera.settleAfterSeconds * fps);
  const turnTo = spin ? spin.map((least, ci) => (ci === 0 ? 0 : farLen(least, views[ci - 1]!.yawDeg, views[ci]!.yawDeg))) : comps.map((_, ci) => (ci === 0 ? 0 : turnLen(views[ci - 1]!.yawDeg, views[ci]!.yawDeg)));  // 구도 ci로 돌아 들어가는 시간 (카메라가 움직이는 프레임 수)
  const windows = turnTo.map((t, ci) => (ci === 0 ? 0 : pre + t + post)); // 부품이 하나도 날지 않는 구간 (움직이기 전 틈 + 돌기 + 멈춘 뒤 틈)
  const autoWindows = autoViews && spin ? spin.map((least, ci) => (ci === 0 ? 0 : pre + farLen(least, autoViews[ci - 1]!.yawDeg, autoViews[ci]!.yawDeg) + post)) : null;
  const endTurn0 = spin ? farLen(Math.round(K.camera.turnSeconds.max * fps), views[views.length - 1]!.yawDeg, o.endView.yawDeg) : turnLen(views[views.length - 1]!.yawDeg, o.endView.yawDeg); // 구역 구도 → 모델 전체는 가장 크게 바뀌어서 늘 길게
  // 따라가는 카메라는 가까운 구도에서 끝난다: 완성 모델 전체로 천천히 물러나고, 물러난 뒤 한동안 전체를 보여 준다
  const FW = K.camera.follow; const endTurn = FW.enabled ? Math.max(endTurn0, Math.round(FW.endTurnSeconds * fps)) : endTurn0;
  const endPre = zoned ? Math.round(K.camera.zone.endHoldSeconds * fps) : pre;
  // 꼬리(마지막 부품 뒤)는 tailMaxSeconds를 넘지 않는다 — 물러난 뒤 머무는 시간을 그 안에서 준다
  const tailFrames = Math.max(tail, endPre + endTurn + (FW.enabled ? Math.max(8, Math.min(Math.round(FW.endHoldSeconds * fps), Math.floor(FW.tailMaxSeconds * fps) - endPre - endTurn)) : 8));
  return { ...(autoWindows ? { autoWindows } : {}), groupBounds, groupOfIdx, compOf, views, camBoxes, turnTo, windows, endTurn, pre, endPre, post, fill, tailFrames, ...(zoned ? { zones: table!, turnOf: zoned.turnOf } : {}) };
}

/** 구역표 → SeqZone (시간은 제 차례의 구간만 — 제 차례에 놓은 부품이 없으면 마무리 구간) */
function seqZones(o: SequenceInput, stage: GuidedStage, order: GuidedOrder, beat: { segs: readonly GuidedSeg[]; tracks: readonly AnimationTrack[] }): SeqZone[] {
  const { zones: table, turnOf } = stage; const zone = order.zone!;
  const own = new Map<number, [number, number]>(), late = new Map<number, [number, number]>();
  beat.segs.forEach((sg, si) => {
    const i = sg.idxs[0]!; const t = beat.tracks[si]!; const into = turnOf![i] === zone[i] ? own : late;
    const span = into.get(zone[i]!); const a = t.startFrame, b = t.startFrame + t.durationFrames;
    into.set(zone[i]!, span ? [Math.min(span[0], a), Math.max(span[1], b)] : [a, b]);
  });
  const partAt: Part[] = []; for (const p of order.seq) partAt[p.idx] = p;
  return table!.zones.map((z) => {
    const [startFrame, endFrame] = own.get(z.index) ?? late.get(z.index) ?? [0, 0];
    return { index: z.index, objects: [...z.objects], parts: z.indices.length, ids: z.indices.map((k) => o.model.instances[k]!.id), box: boxOf(o.model, z.indices.map((k) => partAt[k]!), 0, 0), startFrame, endFrame };
  });
}

/** tracks는 segs와 같은 칸 · lastArrival = 마지막 부품이 놓이는 프레임 */
export function guidedShots(o: SequenceInput, stage: GuidedStage, order: GuidedOrder, beat: { segs: readonly GuidedSeg[]; tracks: readonly AnimationTrack[]; lastArrival: number; faced?: boolean; flights?: readonly number[] }, lumps: readonly PlannedLump[] = [], extra: { lead?: { view: View; frames: number }; maxShots?: number; groups?: FollowInput['groups'] } = {}): { shots: CameraShot[]; turns: SeqTurn[]; groups: SeqGroup[]; zones?: SeqZone[] } {
  const { model } = o; const K = G; const { segs, tracks, lastArrival } = beat;
  const { groupBounds, groupOfIdx, compOf, views, camBoxes, turnTo, windows, endTurn, pre, endPre, post, fill } = stage;

  // ── 구도 · 회전 박자: 구도가 바뀌는 곳은 앞 구도의 마지막 부품이 놓인 뒤 ~ 다음 구도의 첫 부품이 날기 전 ──
  const compEnd = views.map(() => 0);
  segs.forEach((sg, si) => { const tr = tracks[si]!; compEnd[sg.comp] = Math.max(compEnd[sg.comp]!, tr.startFrame + tr.durationFrames - 1); });
  const shots: CameraShot[] = []; const turns: SeqTurn[] = []; const driftSign = (ci: number) => (ci % 2 ? -1 : 1);
  views.forEach((_, ci) => {
    const frame = ci === 0 ? 0 : compEnd[ci - 1]! + pre + turnTo[ci]!; const nextTurn = ci < views.length - 1 ? turnTo[ci + 1]! : endTurn;
    if (ci > 0) turns.push({ frame: compEnd[ci - 1]!, durationFrames: windows[ci]!, fromYawDeg: views[ci - 1]!.yawDeg, toYawDeg: views[ci]!.yawDeg });
    shots.push({ frame, box: camBoxes[ci]!, yawDeg: views[ci]!.yawDeg, elevationDeg: views[ci]!.elevationDeg, fill, driftDeg: driftSign(ci) * K.camera.driftDeg, travelFrames: Math.max(1, nextTurn) });
  });
  turns.push({ frame: lastArrival, durationFrames: endPre + endTurn + post, fromYawDeg: views[views.length - 1]!.yawDeg, toYawDeg: o.endView.yawDeg });
  const wideFrame = Math.min(o.frames - 1, lastArrival + endPre + endTurn);
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Bounds['min'], max: [...model.bounds.max] as Bounds['max'] }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  // 구도의 전환 시간이 앞 구도와 겹치지 않게 (프레임이 엄격히 늘어난다)
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const n = clean[i + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? 1, n.frame - s.frame - 1)); });

  const groups: SeqGroup[] = groupBounds.map((g, gi) => {
    const rows = segs.flatMap((sg, si) => (sg.idxs.some((i) => groupOfIdx[i] === gi) ? [tracks[si]!] : []));
    return { index: gi, parts: g.hi - g.lo, startFrame: rows.length ? Math.min(...rows.map((t) => t.startFrame)) : 0, endFrame: rows.length ? Math.max(...rows.map((t) => t.startFrame + t.durationFrames)) : 0, composition: compOf[g.lo]! };
  });
  // 따라가는 카메라 (2026-12-25): 구도는 부품이 조립되는 자리를 따라간다 — 위의 구역 구도(clean)는 상자를 모르는 모델의 대비책으로만 남는다. 회전 박자(turns — 부품이 날지 않는 틈)와 묶음은 그대로
  const follow = K.camera.follow.enabled ? followShots(o, order, beat, lumps, { first: views[0] ?? null, fill: Math.min(0.95, K.camera.follow.fill * (o.closeCamera ? C.camera.closeFillBoost : 1)), endTurn, endPre, ...extra }) : null;
  return { shots: follow ?? clean, turns, groups, ...(stage.zones ? { zones: seqZones(o, stage, order, beat) } : {}) };
}
