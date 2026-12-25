// 보이는 조립 지표 (순수, 2026-12-24 조립 순서 재설계): M18 도착 순간 화면에서 가려진 부품 · M19 이미 둘러싸인 공간으로 들어가는 부품.
// "겉이 먼저 서고 안이 나중에 채워지는" 조립을 숫자로 잡는다. 입력은 collectSeries가 evaluate로 모은 프레임 열 하나뿐이다. 통과 기준은 ../../media-assembly-metrics-config (TBD).
//
// 한계 (보고에도 적는다): 가림은 축 정렬 상자(줄인 상자)로 본다 — 창 · 구멍 · 곡면 사이로 보이는 것은 못 본다(실제보다 더 가려졌다고 센다).
// 옆자리에서 만들어 붙이는 덩어리의 부품은 옆자리에 놓이는 순간으로 잰다 (거기서 쌓이는 모습이 보이는지) — 덩어리째 옮겨 붙는 순간은 재지 않는다. 회전은 보지 않고 오프셋만 본다.
// 뒤쪽 면에 붙는 부품은 카메라가 돌지 않는 한 M18에서 가려진 것으로 센다 — 0이 목표가 아니라 "닫힌 상자 안을 채우는" 조립과 구별하는 값이다
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { projectBox } from '../camera';
import { enclosureOf } from '../enclosure';
import type { Vec3 } from '../schema';
import type { MetricResult } from './parts';
import { isShown, offsetOf, partLives, worldBoxes, type AsmSeries, type PartLife } from './series';

const result = (id: string, name: string, pass: boolean | null, summary: string, values: Record<string, number>): MetricResult => ({ id, name, pass, summary, values });
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

/** 선분 o → o + d·t (0 ≤ t ≤ tMax)가 상자 b[p..p+5]를 지나는가 */
function hitsBox(b: Float64Array, p: number, o: readonly number[], d: readonly number[], tMax: number): boolean {
  let t0 = 0, t1 = tMax;
  for (let k = 0; k < 3; k++) {
    const lo = b[p + k]!, hi = b[p + 3 + k]!; if (lo >= hi) return false;
    if (Math.abs(d[k]!) < 1e-9) { if (o[k]! <= lo || o[k]! >= hi) return false; continue; }
    let ta = (lo - o[k]!) / d[k]!, tb = (hi - o[k]!) / d[k]!; if (ta > tb) { const v = ta; ta = tb; tb = v; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 >= t1) return false;
  }
  return true;
}
type Seat = { /** 부품이 내려앉은 프레임 */ f: number; /** 그때의 오프셋 (제자리면 0 — 옆자리에서 쌓이는 덩어리 부품은 옆자리의 오프셋) */ off: Vec3 };
const same = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= C.state.movingEpsMm;
/**
 * 부품이 내려앉은 순간: 움직이기 시작한 뒤 처음으로 stillFrames 프레임 동안 보이는 채 멈춘 프레임. 보통은 제자리에 도착한 프레임이고,
 * 옆자리에서 만들어 붙이는 덩어리의 부품은 옆자리에 놓인 프레임이다 (거기서 어떻게 쌓이는지가 보이는지를 잰다 — 덩어리째 옮겨 붙는 순간이 아니라)
 */
function seatOf(series: AsmSeries, l: PartLife): Seat {
  const { frames } = series; const still = C.hidden.stillFrames; const st = (f: number) => frames[f]?.inst[l.id];
  for (let f = l.moves[0] ?? l.arrive; f < l.arrive; f++) {
    if (!isShown(st(f))) continue; const o = offsetOf(st(f)); let ok = true;
    for (let d = 1; d <= still && ok; d++) ok = f + d <= l.arrive && isShown(st(f + d)) && same(offsetOf(st(f + d)), o);
    if (ok) return { f, off: o };
  }
  return { f: l.arrive, off: [0, 0, 0] };
}
/** 부품 l이 내려앉기 바로 앞 프레임에 이미 보이는 채 멈춰 있던 부품들과 그 오프셋 (l 자신 빼고) */
function settledBefore(series: AsmSeries, l: PartLife, seat: Seat, ids: readonly string[], known: (k: number) => boolean): { q: number; off: Vec3 }[] {
  const f = Math.max(1, seat.f - 1); const cur = series.frames[f]!.inst, prev = series.frames[f - 1]!.inst; const out: { q: number; off: Vec3 }[] = [];
  for (let q = 0; q < ids.length; q++) { if (q === l.k || !known(q)) continue; const s = cur[ids[q]!]; if (!isShown(s) || !isShown(prev[ids[q]!])) continue; const off = offsetOf(s); if (same(off, offsetOf(prev[ids[q]!]))) out.push({ q, off }); }
  return out;
}

// ── M18 도착 순간 화면에서 가려진 부품 ──
/**
 * 부품이 내려앉은 프레임(seatOf)의 카메라에서 그 부품 상자의 표본점(가운데 · 면 가운데 6 · 모서리 8, 안쪽으로 inset만큼)으로 선을 긋는다.
 * 이미 놓인 다른 부품의 (줄인) 상자에 막히지 않은 표본의 비율 < minVisible이면 "가려진 채 도착". 그런 부품 ÷ 조립된 부품 ≤ maxFrac
 */
export function measureHiddenArrival(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Hidden on arrival'; const w = worldBoxes(series.model); const cfg = C.hidden;
  if (!w) return result('M18', name, null, 'no part boxes', {});
  const ids = series.model.instances.map((i) => i.id); const known = (k: number) => !Number.isNaN(w.box[k * 6]!);
  let measured = 0, hidden = 0, sum = 0;
  for (const l of lives) {
    const seat = seatOf(series, l); const cam = series.frames[seat.f]?.camera; if (!cam || !known(l.k)) continue;
    const o = l.k * 6; const b = w.box; const c: Vec3 = [(b[o]! + b[o + 3]!) / 2 + seat.off[0], (b[o + 1]! + b[o + 4]!) / 2 + seat.off[1], (b[o + 2]! + b[o + 5]!) / 2 + seat.off[2]];
    const h: Vec3 = [((b[o + 3]! - b[o]!) / 2) * (1 - cfg.inset), ((b[o + 4]! - b[o + 1]!) / 2) * (1 - cfg.inset), ((b[o + 5]! - b[o + 2]!) / 2) * (1 - cfg.inset)];
    const pts: Vec3[] = [c];
    for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) { const p: Vec3 = [...c]; p[a] = c[a]! + sg * h[a]!; pts.push(p); }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push([c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]]);
    const blockers = settledBefore(series, l, seat, ids, known); let seen = 0;
    for (const p of pts) {
      const d = [p[0] - cam.position[0], p[1] - cam.position[1], p[2] - cam.position[2]]; let blocked = false;
      for (const { q, off } of blockers) if (hitsBox(w.shr, q * 6, [cam.position[0] - off[0], cam.position[1] - off[1], cam.position[2] - off[2]], d, 1)) { blocked = true; break; }
      if (!blocked) seen++;
    }
    const vis = seen / pts.length; measured++; sum += vis; if (vis < cfg.minVisible) hidden++;
  }
  if (!measured) return result('M18', name, null, 'no assembly with a camera', {});
  const frac = hidden / measured;
  return result('M18', name, frac <= cfg.maxFrac, `${hidden}/${measured} parts arrive hidden behind parts already placed (${pct(frac)}), mean visible share ${pct(sum / measured, 0)}`, { measured, hidden, hiddenFrac: frac, meanVisible: sum / measured });
}

// ── M19 이미 둘러싸인 공간으로 들어가는 부품 ──
/**
 * 카메라와 상관없는 값: 부품의 윗면 가운데(liftMm 위)에서 azimuths개 방위로 높이각 elevationDeg의 선을 긋고, 도착하기 바로 앞에 이미 놓여 있던 부품의 (줄인) 상자에 막히지 않은 방위를 센다.
 * 열린 방위 ≤ maxOpen이면 "둘러싸인 공간으로 들어간 부품"(벽이 절반 넘게 둘러선 구덩이). 그런 부품 ÷ 조립된 부품 ≤ maxFrac
 */
export function measureEnclosedEntry(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Entering an enclosed space'; const w = worldBoxes(series.model); const cfg = C.enclosed;
  if (!w) return result('M19', name, null, 'no part boxes', {});
  if (!lives.length) return result('M19', name, null, 'no assembly', {});
  const ids = series.model.instances.map((i) => i.id); const known = (k: number) => !Number.isNaN(w.box[k * 6]!);
  const e = (cfg.elevationDeg * Math.PI) / 180; const topY = series.model.bounds.max[1];
  const dirs = Array.from({ length: cfg.azimuths }, (_, a) => [Math.cos((2 * Math.PI * a) / cfg.azimuths) * Math.cos(e), Math.sin(e), Math.sin((2 * Math.PI * a) / cfg.azimuths) * Math.cos(e)]);
  let measured = 0, enclosed = 0, sum = 0;
  for (const l of lives) {
    if (!known(l.k)) continue; const o = l.k * 6; const b = w.box;
    const seat = seatOf(series, l); const org = [(b[o]! + b[o + 3]!) / 2 + seat.off[0], b[o + 4]! + cfg.liftMm + seat.off[1], (b[o + 2]! + b[o + 5]!) / 2 + seat.off[2]]; const tMax = (topY - org[1]!) / Math.sin(e);
    let open = cfg.azimuths;
    if (tMax > 0) { const blockers = settledBefore(series, l, seat, ids, known).filter(({ q, off }) => w.shr[q * 6 + 4]! + off[1] > org[1]!); for (const d of dirs) if (blockers.some(({ q, off }) => hitsBox(w.shr, q * 6, [org[0]! - off[0], org[1]! - off[1], org[2]! - off[2]], d, tMax))) open--; }
    measured++; sum += open; if (open <= cfg.maxOpen) enclosed++;
  }
  if (!measured) return result('M19', name, null, 'no part boxes', {});
  const frac = enclosed / measured;
  return result('M19', name, frac <= cfg.maxFrac, `${enclosed}/${measured} parts go into a space already walled in on more than half of its sides (${pct(frac)}), mean open directions ${(sum / measured).toFixed(1)}/${cfg.azimuths}`, { measured, enclosed, enclosedFrac: frac, meanOpen: sum / measured });
}

// ── M21 안쪽부터 ──
/**
 * 완성 모델에서 부품 i를 둘러싼 벽(enclosure.walls — i의 선을 막는 부품 가운데 껍질을 먼저 벗기는, 더 겉인 것) j마다, j가 i보다 먼저 도착한 쌍을 센다.
 * 센 값: 어긴 쌍(early) ÷ 쌍(pairs), 그리고 "자기를 둘러싼 벽보다 늦게 놓이는 부품"의 수(lateParts) — 주인이 보는 것은 이쪽이에요 ("밖에서부터 벽이 세워지고 그 안에 채워지면 안 된다").
 * 통과 = lateParts ÷ 조립된 부품 ≤ maxFrac. 도착 = 제자리에 놓인 프레임 (덩어리의 부품은 덩어리가 붙는 프레임 — 같은 덩어리끼리는 같은 프레임이라 세지 않는다)
 * (2026-12-25 정의를 고쳤어요: 전에는 가림 비율이 margin 이상 낮은 부품을 "겉"으로 봤는데, 사방이 막힌 부품은 가림 비율이 모두 1이라 "벽 · 벽 안의 기둥"을 못 갈랐어요 — 큐브의 바깥 기둥 링이 안쪽 판 12장보다 먼저 서도 못 잡았다)
 */
export function measureInsideFirst(series: AsmSeries, lives: PartLife[] = partLives(series)): MetricResult {
  const name = 'Inside first'; const cfg = C.inside; const enc = enclosureOf(series.model);
  if (!enc) return result('M21', name, null, 'no part boxes', {});
  const arrive = new Map<number, number>(); for (const l of lives) arrive.set(l.k, l.arrive);
  if (!arrive.size) return result('M21', name, null, 'no assembly', {});
  let pairs = 0, early = 0; const late = new Set<number>();
  for (const [i, at] of arrive) for (const j of enc.walls[i]!) {
    const aj = arrive.get(j); if (aj === undefined) continue;
    pairs++; if (aj < at) { early++; late.add(i); }
  }
  if (!pairs) return result('M21', name, true, 'no part is enclosed by a wall', { pairs: 0, early: 0, earlyFrac: 0, lateParts: 0, lateFrac: 0, measured: arrive.size });
  const frac = late.size / arrive.size;
  return result('M21', name, frac <= cfg.maxFrac, `${late.size}/${arrive.size} parts are placed after a wall that encloses them (${pct(frac)}), ${early}/${pairs} wall pairs the wrong way round`, { pairs, early, earlyFrac: early / pairs, lateParts: late.size, lateFrac: frac, measured: arrive.size });
}

// ── M22 꽂히는 자리가 보이는 부품 ──
/**
 * 부품이 내려앉은 프레임(seatOf)에: 들어온 쪽 면(상자의 그 방향 면 — 가운데와 네 귀퉁이)이 화면 안에 있고, 카메라가 그 면 쪽에 있고(뒷면이 아니다), 이미 놓인 부품에 가리지 않았는가.
 * 셋을 다 지킨 부품 ÷ 잰 부품 ≥ minFrac. 못 보여 준 부품은 까닭별로 센다 (화면 밖 · 뒷면 · 가림 — 앞의 것부터)
 */
export function measureSeatView(series: AsmSeries, lives: PartLife[] = partLives(series)): MetricResult {
  const name = 'Seat in view'; const w = worldBoxes(series.model); const cfg = C.seatView;
  if (!w) return result('M22', name, null, 'no part boxes', {});
  const ids = series.model.instances.map((i) => i.id); const known = (k: number) => !Number.isNaN(w.box[k * 6]!);
  let measured = 0, seen = 0, off = 0, back = 0, hid = 0; /** 못 보여 준 부품을 들어온 쪽으로 나눠 센다 (위 · 옆 · 아래) */ const by = { backUp: 0, backSide: 0, backDown: 0, hiddenUp: 0, hiddenSide: 0, hiddenDown: 0 };
  for (const l of lives) {
    const seat = seatOf(series, l); const cam = series.frames[seat.f]?.camera; if (!cam || !known(l.k)) continue;
    // 들어온 방향: 내려앉기 lookBack 프레임 앞의 자리 − 내려앉은 자리 (움직이지 않았으면 위)
    let d: Vec3 = [0, 1, 0];
    for (let g = cfg.lookBack; g >= 1; g--) { const st = series.frames[seat.f - g]?.inst[l.id]; if (!isShown(st)) continue; const o = offsetOf(st); const v: Vec3 = [o[0] - seat.off[0], o[1] - seat.off[1], o[2] - seat.off[2]]; const len = Math.hypot(v[0], v[1], v[2]); if (len > C.state.movingEpsMm) { d = [v[0] / len, v[1] / len, v[2] / len]; break; } }
    const o = l.k * 6; const b = w.box; const c: Vec3 = [(b[o]! + b[o + 3]!) / 2 + seat.off[0], (b[o + 1]! + b[o + 4]!) / 2 + seat.off[1], (b[o + 2]! + b[o + 5]!) / 2 + seat.off[2]];
    const h: Vec3 = [(b[o + 3]! - b[o]!) / 2, (b[o + 4]! - b[o + 1]!) / 2, (b[o + 5]! - b[o + 2]!) / 2];
    // 들어온 쪽 면: 방향의 가장 큰 축
    const ax = Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2; const sg = d[ax]! >= 0 ? 1 : -1; const u = (ax + 1) % 3, v = (ax + 2) % 3;
    const fc: Vec3 = [...c]; fc[ax] = c[ax]! + sg * h[ax]!; const pts: Vec3[] = [fc];
    for (const su of [-1, 1]) for (const sv of [-1, 1]) { const p: Vec3 = [...fc]; p[u] = fc[u]! + su * h[u]! * (1 - C.hidden.inset); p[v] = fc[v]! + sv * h[v]! * (1 - C.hidden.inset); pts.push(p); }
    measured++;
    const bx = projectBox(cam, { min: [c[0] - h[0], c[1] - h[1], c[2] - h[2]], max: [c[0] + h[0], c[1] + h[1], c[2] + h[2]] }, series.aspect, C.nearMm); const M = cfg.margin;
    if (!bx || bx.x < -M || bx.y < -M || bx.x + bx.w > 1 + M || bx.y + bx.h > 1 + M) { off++; continue; }
    const toCam: Vec3 = [cam.position[0] - fc[0], cam.position[1] - fc[1], cam.position[2] - fc[2]]; const tl = Math.hypot(toCam[0], toCam[1], toCam[2]) || 1; const n: Vec3 = [0, 0, 0]; n[ax] = sg;
    if ((n[0] * toCam[0] + n[1] * toCam[1] + n[2] * toCam[2]) / tl <= cfg.backCos) { back++; by[ax !== 1 ? 'backSide' : sg > 0 ? 'backUp' : 'backDown']++; continue; }
    const blockers = settledBefore(series, l, seat, ids, known); let open = 0;
    for (const p of pts) {
      const ray = [p[0] - cam.position[0], p[1] - cam.position[1], p[2] - cam.position[2]]; let blocked = false;
      for (const { q, off: qo } of blockers) if (hitsBox(w.shr, q * 6, [cam.position[0] - qo[0], cam.position[1] - qo[1], cam.position[2] - qo[2]], ray, 0.999)) { blocked = true; break; }
      if (!blocked) open++;
    }
    if (open / pts.length < cfg.minVisible) { hid++; by[ax !== 1 ? 'hiddenSide' : sg > 0 ? 'hiddenUp' : 'hiddenDown']++; continue; }
    seen++;
  }
  if (!measured) return result('M22', name, null, 'no assembly with a camera', {});
  const frac = seen / measured;
  return result('M22', name, frac >= cfg.minFrac, `${seen}/${measured} parts show where they plug in as they seat (${pct(frac)}); not shown: ${off} off screen, ${back} seen from behind, ${hid} hidden behind placed parts`, { measured, seen, seenFrac: frac, offScreen: off, backFace: back, hidden: hid, ...by });
}
