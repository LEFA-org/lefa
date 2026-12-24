// 구역 쪽 지표 (순수 — 설계서 「구역 나누기와 조립 속도」 5장): M15 동시 활동 지점 · M16 구역 전환 · M17 구역별 최소 노출. 통과 기준은 ../../media-assembly-metrics-config (TBD).
// (M13 미리보기 = 내보내기 · M14 계획 시간은 다른 곳에서 재서 번호가 15부터다.) 구역표는 여기서 만들지 않는다 — 인스턴스 칸마다 구역 번호(zoneOf, -1 = 없음)를 받기만 한다.
//
// 용어: 부품의 "비행 구간" = [처음 움직인 프레임, 도착 프레임]. 제자리에 그냥 나타난 부품은 도착 프레임 하나다(M15는 활동으로 세고, M16 ①은 날지 않으니 세지 않는다).
// "차례" = 도착 순서를 구역마다 이어진 구간 하나로 가장 잘 나눈 것. 그 구간 밖에 놓인 부품(빌려 오기 · 나중 마무리 · 뒤섞임)이 "구역 밖 배치"다.
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { projectBox } from '../camera';
import type { Bounds, Vec3 } from '../schema';
import { centerOf, partLives, worldBoxes, type AsmScene, type AsmSeries, type PartLife } from './series';
import type { MetricResult } from './parts';

/** model.instances의 칸마다 구역 번호. 음수(-1) = 어느 구역도 아니다 */
export type ZoneOf = readonly number[];

const result = (id: string, name: string, pass: boolean | null, summary: string, values: Record<string, number>): MetricResult => ({ id, name, pass, summary, values });
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const startOf = (l: PartLife) => (l.moves.length ? Math.min(l.moves[0]!, l.arrive) : l.arrive);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const byArrival = (a: PartLife, b: PartLife) => a.arrive - b.arrive || startOf(a) - startOf(b) || a.k - b.k;
/** 조립 장면마다 그 장면에서 조립된 부품 (장면을 넘는 창 · 거리 · 차례는 없다 — 장면 사이는 컷이다) */
function sceneLives(series: AsmSeries, lives: readonly PartLife[]): { scene: AsmScene; lives: PartLife[] }[] {
  return series.scenes.filter((s) => s.assembly).map((scene) => ({ scene, lives: lives.filter((l) => l.scene === scene.index) })).filter((x) => x.lives.length);
}

// ── M15 동시 활동 지점 ──
/** 점들을 radius 안이면 잇는 방식(단일 연결)으로 묶었을 때의 덩어리 수 */
export function activitySpots(points: readonly Vec3[], radius: number): number {
  const parent = points.map((_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; } return x; };
  let groups = points.length;
  for (let i = 0; i < points.length && groups > 1; i++) for (let j = i + 1; j < points.length; j++) {
    const a = find(i), b = find(j); if (a !== b && dist(points[i]!, points[j]!) <= radius) { parent[a] = b; groups--; }
  }
  return groups;
}

/**
 * ① 조립 장면을 windowS 창(stepS씩 옮김)으로 훑어, 창에 비행 구간이 걸친 부품들의 제자리 가운데를 모델 대각선 × radiusFrac 안에서 이어 묶은 덩어리 수 — 두 곳 이상인 창의 비율 (활동이 없는 창은 뺀다)
 * ② 도착 순서에서 잇따른 두 부품의 거리가 대각선 × jumpFrac를 넘는 비율. 구역표가 필요 없다
 */
export function measureSpots(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Simultaneous activity spots'; const cfg = C.spots; const { model, fps } = series;
  const w = worldBoxes(model); const b = model.bounds; const diag = dist(b.min, b.max) || 1;
  const span = Math.max(1, Math.round(cfg.windowS * fps)), step = Math.max(1, Math.round(cfg.stepS * fps));
  let windows = 0, multi = 0, max = 0, sum = 0, pairs = 0, jumps = 0;
  for (const g of sceneLives(series, lives)) {
    const items = [...g.lives].sort(byArrival).flatMap((l) => { const c = centerOf(model, w, l.k); return c ? [{ start: startOf(l), arrive: l.arrive, c }] : []; });
    if (!items.length) continue;
    for (let i = 1; i < items.length; i++) { pairs++; if (dist(items[i]!.c, items[i - 1]!.c) > cfg.jumpFrac * diag) jumps++; }
    const first = items.reduce((m, x) => Math.min(m, x.start), Infinity), last = items[items.length - 1]!.arrive;
    for (let t = first; t === first || t < last; t += step) {
      const active = items.filter((x) => x.arrive >= t && x.start < t + span); if (!active.length) continue;
      const n = activitySpots(active.map((x) => x.c), cfg.radiusFrac * diag); windows++; sum += n; max = Math.max(max, n); if (n >= 2) multi++;
    }
  }
  if (!windows) return result('M15', name, null, 'no assembly', {});
  const multiFrac = multi / windows, jumpFrac = pairs ? jumps / pairs : 0;
  return result('M15', name, multiFrac <= cfg.maxMultiFrac && jumpFrac <= cfg.maxJumpFrac, `${multi}/${windows} windows work in two or more places (${pct(multiFrac)}, up to ${max}), ${jumps}/${pairs} placements jump far (${pct(jumpFrac)})`, {
    windows, multiWindows: multi, multiFrac, maxSpots: max, meanSpots: sum / windows, pairs, jumps, jumpFrac,
  });
}

// ── 구역 차례 (M16 · M17이 같이 쓴다) ──
type Turn = { zone: number; own: PartLife[] };
/**
 * 구역이 있는 부품의 도착 순서를 "구역마다 이어진 구간 하나"로 나눈다. 구역의 앞뒤는 그 구역 부품이 놓인 순위의 가운데값으로 정하고(구역 번호의 크기를 믿지 않는다),
 * 경계는 제 구간에 든 부품이 가장 많아지게 동적계획으로 고른다. 그래서 떠돌이 부품 하나는 하나로만 세고 구간을 끊지 않는다. 같은 프레임에 도착한 부품은 구역 차례로 줄 세운다
 */
function zoneTurns(lives: readonly PartLife[], zoneOf: ZoneOf): { turns: Turn[]; outside: number } {
  const items = lives.filter((l) => zoneOf[l.k]! >= 0).sort(byArrival);
  if (!items.length) return { turns: [], outside: 0 };
  const at = new Map<number, number[]>(); items.forEach((l, i) => { const z = zoneOf[l.k]!; const list = at.get(z); if (list) list.push(i); else at.set(z, [i]); });
  const median = (v: number[]) => (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2;
  const order = [...at.keys()].sort((a, b) => median(at.get(a)!) - median(at.get(b)!) || a - b); const rank = new Map(order.map((z, r) => [z, r] as const));
  items.sort((a, b) => a.arrive - b.arrive || rank.get(zoneOf[a.k]!)! - rank.get(zoneOf[b.k]!)! || byArrival(a, b));
  const n = items.length, m = order.length; const from = new Int32Array(n * m); let best = new Array<number>(m).fill(0);
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(m); let top = -1, arg = 0;
    for (let j = 0; j < m; j++) { if (best[j]! >= top) { top = best[j]!; arg = j; } from[i * m + j] = arg; next[j] = top + (zoneOf[items[i]!.k] === order[j] ? 1 : 0); }
    best = next;
  }
  let j = 0; for (let t = 1; t < m; t++) if (best[t]! > best[j]!) j = t;
  const matched = best[j]!; const own = order.map((): PartLife[] => []);
  for (let i = n - 1; i >= 0; i--) { if (zoneOf[items[i]!.k] === order[j]) own[j]!.unshift(items[i]!); j = from[i * m + j]!; }
  return { turns: order.map((zone, r) => ({ zone, own: own[r]! })).filter((t) => t.own.length), outside: n - matched };
}
const tableProblem = (series: AsmSeries, zoneOf: ZoneOf | null | undefined, lives: readonly PartLife[]): string | null =>
  !zoneOf ? 'not applicable: no zone table' : zoneOf.length !== series.model.instances.length ? 'the zone table does not match the model' : !lives.some((l) => zoneOf[l.k]! >= 0) ? 'no assembled part is in a zone' : null;

// ── M16 구역 전환 ──
/** ① 날고 있는 부품이 두 구역 이상에 걸친 프레임 ÷ 비행이 있는 프레임 ② 구역 밖 배치 ÷ 구역이 있는 조립 부품 ③ 잇따른 구역 전환(차례의 첫 출발) 사이의 가장 짧은 시간 (전환이 둘 미만이면 잴 것이 없다 → 통과) */
export function measureZoneSwitch(series: AsmSeries, zoneOf: ZoneOf | null | undefined, lives = partLives(series)): MetricResult {
  const name = 'Zone switches'; const cfg = C.zoneSwitch;
  const problem = tableProblem(series, zoneOf, lives); if (problem) return result('M16', name, null, problem, {});
  const zones = zoneOf!; let flight = 0, mixed = 0, placed = 0, outside = 0, switches = 0, gap = Infinity; const seen = new Set<number>();
  for (const g of sceneLives(series, lives)) {
    const air = new Map<number, number>(); // 프레임 → 날고 있는 구역 (-2 = 둘 이상)
    for (const l of g.lives) {
      const z = zones[l.k]!; if (z < 0) continue; seen.add(z); placed++;
      for (let f = startOf(l); f < l.arrive; f++) { const was = air.get(f); if (was === undefined) air.set(f, z); else if (was !== z) air.set(f, -2); }
    }
    flight += air.size; for (const z of air.values()) if (z === -2) mixed++;
    const t = zoneTurns(g.lives, zones); outside += t.outside;
    const at = t.turns.slice(1).map((x) => x.own.reduce((m, l) => Math.min(m, startOf(l)), Infinity)); switches += at.length;
    for (let i = 1; i < at.length; i++) gap = Math.min(gap, (at[i]! - at[i - 1]!) / series.fps);
  }
  const mixedFrac = flight ? mixed / flight : 0, outsideFrac = outside / placed; const hasGap = gap !== Infinity;
  const pass = mixedFrac <= cfg.maxMixedFrac && outsideFrac <= cfg.maxOutsideFrac && (!hasGap || gap >= cfg.minSwitchGapS);
  return result('M16', name, pass, `${mixed}/${flight} flight frames span two zones (${pct(mixedFrac)}), ${outside}/${placed} parts placed outside their zone's turn (${pct(outsideFrac)}), ${switches} switches${hasGap ? `, closest ${gap.toFixed(2)}s apart` : ''}`, {
    zones: seen.size, flightFrames: flight, mixedFrames: mixed, mixedFrac, placed, outside, outsideFrac, switches, ...(hasGap ? { minSwitchGapS: gap } : {}),
  });
}

// ── M17 구역별 최소 노출 ──
/** 구역 부품 제자리 상자의 합 (상자를 모르는 부품은 가운데 점) */
function zoneBox(series: AsmSeries, zoneOf: ZoneOf, zone: number): Bounds | null {
  const w = worldBoxes(series.model); const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < zoneOf.length; k++) {
    if (zoneOf[k] !== zone) continue; const c = centerOf(series.model, w, k); if (!c) continue;
    const boxed = !!w && !Number.isNaN(w.box[k * 6]!);
    for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a]!, boxed ? w!.box[k * 6 + a]! : c[a]!); max[a] = Math.max(max[a]!, boxed ? w!.box[k * 6 + 3 + a]! : c[a]!); }
  }
  return min[0] === Infinity ? null : { min, max };
}

/**
 * 구역마다 ① 제 차례의 첫 부품 출발부터 마지막 부품 도착까지의 시간 — 장면마다 따로 판정하고(장면 사이는 컷이라 더하지 않는다) 가장 짧은 장면의 값을 쓴다 ② 그동안 구역 상자가 화면(가장자리 밖 margin까지) 안에 온전히 있는 프레임의 비율(장면을 모두 합쳐).
 * 구역 밖 배치는 시간에 넣지 않는다 (M16 ②가 센다 — 넣으면 떠돌이 하나가 짧은 구역을 길어 보이게 한다). 제 차례가 없는 구역은 0초다
 */
export function measureZoneExposure(series: AsmSeries, zoneOf: ZoneOf | null | undefined, lives = partLives(series)): MetricResult {
  const name = 'Zone exposure'; const cfg = C.zoneExposure; const M = C.frame.margin;
  const problem = tableProblem(series, zoneOf, lives); if (problem) return result('M17', name, null, problem, {});
  const zones = zoneOf!; const acc = new Map<number, { seconds: number; frames: number; inside: number }>();
  for (const l of lives) if (zones[l.k]! >= 0 && !acc.has(zones[l.k]!)) acc.set(zones[l.k]!, { seconds: Infinity, frames: 0, inside: 0 }); // Infinity = 아직 제 차례가 없다
  const boxes = new Map([...acc.keys()].map((z) => [z, zoneBox(series, zones, z)] as const));
  for (const g of sceneLives(series, lives)) for (const turn of zoneTurns(g.lives, zones).turns) {
    const from = turn.own.reduce((m, l) => Math.min(m, startOf(l)), Infinity), to = turn.own.reduce((m, l) => Math.max(m, l.arrive), 0);
    const a = acc.get(turn.zone)!; a.seconds = Math.min(a.seconds, (to - from) / series.fps); const box = boxes.get(turn.zone);
    for (let f = from; f <= to; f++) {
      const cam = series.frames[f]!.camera; if (!cam || !box) continue; a.frames++;
      const r = projectBox(cam, box, series.aspect, C.nearMm); if (r && r.x >= -M && r.y >= -M && r.x + r.w <= 1 + M && r.y + r.h <= 1 + M) a.inside++;
    }
  }
  const all = [...acc.values()].map((a) => (a.seconds === Infinity ? { ...a, seconds: 0 } : a)); if (!all.some((a) => a.frames)) return result('M17', name, null, 'no camera or position for any zone', {});
  const ratio = (a: { frames: number; inside: number }) => (a.frames ? a.inside / a.frames : 0);
  const short = all.filter((a) => a.seconds < cfg.minS).length, off = all.filter((a) => a.frames > 0 && ratio(a) < cfg.minInFrame).length;
  const failed = all.filter((a) => a.seconds < cfg.minS || ratio(a) < cfg.minInFrame).length;
  const minSeconds = Math.min(...all.map((a) => a.seconds)), minInFrame = Math.min(...all.map(ratio));
  return result('M17', name, failed === 0, `${failed}/${all.length} zones under-shown (${short} shorter than ${cfg.minS}s, ${off} out of frame): shortest ${minSeconds.toFixed(2)}s, worst in frame ${pct(minInFrame, 0)}`, {
    zones: all.length, failedZones: failed, shortZones: short, offFrameZones: off, minSeconds, minInFrame,
  });
}

// ── 구역 띠 (비교 페이지) ──
/** 구역마다 그 구역 부품의 비행 구간을 합친 [시작, 끝] 프레임들. 구역은 처음 움직이는 순서 */
export function zoneSpans(series: AsmSeries, zoneOf: ZoneOf, lives = partLives(series)): { zone: number; spans: [number, number][] }[] {
  const by = new Map<number, [number, number][]>();
  for (const l of lives) { const z = zoneOf[l.k] ?? -1; if (z < 0) continue; const list = by.get(z); const s: [number, number] = [startOf(l), l.arrive]; if (list) list.push(s); else by.set(z, [s]); }
  return [...by].map(([zone, list]) => {
    const spans: [number, number][] = [];
    for (const [a, b] of list.sort((x, y) => x[0] - y[0] || x[1] - y[1])) { const last = spans[spans.length - 1]; if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else spans.push([a, b]); }
    return { zone, spans };
  }).sort((a, b) => a.spans[0]![0] - b.spans[0]![0] || a.zone - b.zone);
}
