// 부품 쪽 지표 (순수): M1 관통 · M2 제자리 등장 · M3 부품당 보이는 비행 · M4 받침 · M5 누르기 구간 · M6 처음과 끝 · M7 색과 불투명도 · M9 한 프레임에 새로 보이는 부품.
// 입력은 collectSeries가 evaluate로 모은 프레임 열 하나뿐이다. 통과 기준은 ../../media-assembly-metrics-config (TBD).
//
// 한계 (보고에도 적는다): 모든 겹침 검사는 축 정렬 상자(AABB)다. 곡면 · 경사 · 맞물린 부품은 상자가 실제보다 크다 — 최종 자리에서 이미 겹친 쌍(restPairs)은
// "더 파고든 만큼"만 세지만, 상자로는 가를 수 없는 스침이 남는다(수치 0인데 눈에는 스침 / 수치 > 0인데 눈에는 맞음). 받침(M4)도 상자가 닿는지로 보므로 곡면 부품 아래의 빈틈은 못 본다
import { ASM_INVARIANTS as L } from '../../media-assembly-invariants-config';
import { APPROACH_CONFIG as A } from '../../media-approach-config';
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { obbInsideFrac, overlapsAtRest } from '../approach';
import type { Vec3 } from '../schema';
import { centerOf, isShown, magOf, offsetOf, partLives, projectPoint, quantile, screenUnits, worldBoxes, type AsmSeries, type PartLife } from './series';

/** pass: true 통과 · false 실패 · null 잴 수 없다 (입력에 필요한 정보가 없다 — 예: 부품 상자 · 조립 장면). values = 보고표에 쓰는 수 */
export type MetricResult = { id: string; name: string; pass: boolean | null; summary: string; values: Record<string, number> };
const result = (id: string, name: string, pass: boolean | null, summary: string, values: Record<string, number>): MetricResult => ({ id, name, pass, summary, values });
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const flown = (lives: PartLife[]) => lives.filter((l) => !l.inPlace);

// ── M1 관통 · 바닥 아래 ──
/**
 * 움직이는 부품(앞 프레임과 오프셋이 다른 보이는 부품)의 (줄인) 상자가 단단한 다른 부품(보이는 · 움직이지 않는 · 반투명이 아닌 부품 — 분해 자리에 떠 있는 부품 포함)의 상자와
 * 최종 자리의 겹침보다 더 파고든 부피 ÷ 움직이는 부품 상자 부피. 조립 불변식 1번(test/media-asm-invariants)과 같은 계산이고 같은 한도(ASM_INVARIANTS.penetration)를 쓴다.
 * 바닥 = 모델 바닥(bounds.min.y) 아래로 상자가 내려간 부품
 */
export function measurePenetration(series: AsmSeries): MetricResult {
  const name = 'Penetration'; const w = worldBoxes(series.model);
  if (!w) return result('M1', name, null, 'no part boxes', {});
  const { frames, model } = series; const n = model.instances.length; const s = w.shr; const floorY = model.bounds.min[1];
  const ids = model.instances.map((i) => i.id); const at = idIndex(series);
  const vol = (k: number) => (s[k * 6 + 3]! - s[k * 6]!) * (s[k * 6 + 4]! - s[k * 6 + 1]!) * (s[k * 6 + 5]! - s[k * 6 + 2]!);
  const ov = (k: number, q: number, dk: Vec3, dq: Vec3) => { let v = 1; for (let a = 0; a < 3; a++) { const l = Math.min(s[k * 6 + 3 + a]! + dk[a]!, s[q * 6 + 3 + a]! + dq[a]!) - Math.max(s[k * 6 + a]! + dk[a]!, s[q * 6 + a]! + dq[a]!); if (l <= 0) return 0; v *= l; } return v; };
  const ZERO: Vec3 = [0, 0, 0]; const moved = new Set<number>(); const hit = new Set<number>(); const floor = new Set<number>(); const rest = new Set<string>(); let deepest = 0; let samples = 0;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    for (let f = sc.start + 1; f < sc.start + sc.length; f++) {
      const cur = frames[f]!.inst, prev = frames[f - 1]!.inst; const moving: number[] = []; const movingSet = new Set<number>();
      for (const id of new Set([...Object.keys(cur), ...Object.keys(prev)])) {
        const k = at.get(id); if (k === undefined || Number.isNaN(s[k * 6]!)) continue;
        const a = cur[id], b = prev[id]; if (!isShown(a) || !isShown(b)) continue;
        const o = offsetOf(a), p = offsetOf(b);
        if (Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) > C.state.movingEpsMm) { moving.push(k); movingSet.add(k); }
      }
      for (const k of moving) {
        samples++; moved.add(k); const o = offsetOf(cur[ids[k]!]); const vk = vol(k);
        if (w.box[k * 6 + 1]! + o[1] < floorY - A.shrinkMm) floor.add(k);
        let worst = 0;
        for (let q = 0; q < n; q++) {
          if (q === k || movingSet.has(q) || Number.isNaN(s[q * 6]!)) continue;
          const sq = cur[ids[q]!]; if (sq && (!sq.visible || (sq.opacity !== undefined && sq.opacity < 1))) continue; // 안 보이는 · 아직 단단하지 않은 부품은 막지 않는다
          const dq = sq?.offset ?? ZERO; const v = ov(k, q, o, dq); if (v <= 0) continue;
          // 기울어진 부품이 낀 쌍은 방향 상자로 잰다 (세계 축 상자는 기울어진 부품에서 부풀어 빈 귀퉁이의 겹침을 관통으로 센다 — 길을 찾는 쪽(approach)과 같은 상자)
          if (w.tilted[k] || w.tilted[q]) {
            const now = obbInsideFrac(w, k, q, o, dq); if (now <= 0) continue;
            const was = obbInsideFrac(w, k, q, ZERO, ZERO); if (was > 0) rest.add(`${k}:${q}`);
            if (now - was > worst) worst = now - was;
            continue;
          }
          const atRest = overlapsAtRest(w, k, q); if (atRest) rest.add(`${k}:${q}`);
          const ex = (v - (atRest ? ov(k, q, ZERO, ZERO) : 0)) / vk; if (ex > worst) worst = ex;
        }
        if (worst > L.penetration.overlapFrac) hit.add(k);
        if (worst > deepest) deepest = worst;
      }
    }
  }
  const frac = moved.size ? hit.size / moved.size : 0;
  const pass = !moved.size ? null : frac <= L.penetration.partsFrac && deepest <= L.penetration.volMax && floor.size === 0;
  return result('M1', name, pass, `${hit.size}/${moved.size} parts through, deepest ${pct(deepest)}, ${floor.size} below floor, ${rest.size} box-only pairs`, { moved: moved.size, hitParts: hit.size, hitFrac: frac, deepest, floorParts: floor.size, restPairs: rest.size, samples });
}
const idIndexCache = new WeakMap<AsmSeries, Map<string, number>>();
function idIndex(series: AsmSeries): Map<string, number> {
  let m = idIndexCache.get(series); if (!m) { m = new Map(); series.model.instances.forEach((i, k) => m!.set(i.id, k)); idIndexCache.set(series, m); }
  return m;
}

// ── M2 제자리 등장 ──
export function measureInPlace(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'In-place appearance';
  if (!lives.length) return result('M2', name, null, 'no assembly', {});
  const n = lives.filter((l) => l.inPlace).length; const frac = n / lives.length;
  return result('M2', name, frac <= C.inPlace.maxFrac, `${n}/${lives.length} parts pop in place (${pct(frac)})`, { assembled: lives.length, inPlace: n, inPlaceFrac: frac });
}

// ── M3 부품당 보이는 비행 ──
export function measureFlight(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Visible flight per part';
  const parts = flown(lives).sort((a, b) => a.moves[0]! - b.moves[0]!);
  if (!parts.length) return result('M3', name, null, 'no flying parts', {});
  const cfg = C.flight; const w = worldBoxes(series.model); const units = screenUnits(series.aspect); const { frames, model } = series;
  // 묶음: 출발 프레임 간격이 burstGapFrames 이내로 이어지는 부품이 burstMinRun개 이상
  const burst = new Array<boolean>(parts.length).fill(false);
  for (let i = 0; i < parts.length;) { let j = i; while (j + 1 < parts.length && parts[j + 1]!.moves[0]! - parts[j]!.moves[0]! <= cfg.burstGapFrames) j++; if (j - i + 1 >= cfg.burstMinRun) for (let t = i; t <= j; t++) burst[t] = true; i = j + 1; }
  const travel = (l: PartLife): number | null => {
    const c = centerOf(model, w, l.k); if (!c) return null; let sum = 0;
    for (const f of l.moves) {
      const cam = frames[f]!.camera; if (!cam) continue;
      const cur = frames[f]!.inst[l.id]; const prev = frames[f - 1]!.inst[l.id]; const o = offsetOf(cur); const p = isShown(prev) ? offsetOf(prev) : o;
      const a = projectPoint(cam, series.aspect, [c[0] + p[0], c[1] + p[1], c[2] + p[2]]); const b = projectPoint(cam, series.aspect, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]);
      if (a && b) sum += Math.hypot((b.x - a.x) * units.w, (b.y - a.y) * units.h);
    }
    return sum;
  };
  const frameCounts = parts.map((l) => l.moves.length); const travels = parts.map(travel);
  let failFrames = 0, failTravel = 0, fail = 0;
  parts.forEach((l, i) => {
    const needFrames = burst[i] ? cfg.minFramesBurst : cfg.minFramesIndividual;
    const shortFlight = l.moves.length < needFrames; const t = travels[i] ?? null; const shortTravel = !burst[i] && t !== null && t < cfg.minTravelFrac;
    if (shortFlight) failFrames++; if (shortTravel) failTravel++; if (shortFlight || shortTravel) fail++;
  });
  const known = travels.filter((t): t is number => t !== null);
  const frac = fail / parts.length; const bursts = burst.filter(Boolean).length;
  return result('M3', name, frac <= cfg.maxFailFrac, `${fail}/${parts.length} parts too short (${pct(frac)}): median ${quantile(frameCounts, 0.5)} frames · ${pct(quantile(known, 0.5))} of the short side`, {
    flown: parts.length, bursts, individuals: parts.length - bursts, tooFewFrames: failFrames, tooShortTravel: failTravel, tooShort: fail, tooShortFrac: frac,
    medianFrames: quantile(frameCounts, 0.5), p10Frames: quantile(frameCounts, 0.1), minFrames: Math.min(...frameCounts), medianTravel: quantile(known, 0.5), p10Travel: quantile(known, 0.1),
  });
}

// ── M4 받침 없는 부품 ──
/** 도착한 프레임의 앞 프레임에서 이미 놓여 있던 부품(보이고 제자리) 또는 바닥과 바깥 상자가 toleranceMm 안에 닿는가 */
export function measureSupport(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Unsupported parts'; const w = worldBoxes(series.model);
  if (!w) return result('M4', name, null, 'no part boxes', {});
  if (!lives.length) return result('M4', name, null, 'no assembly', {});
  const { frames, model } = series; const tol = C.support.toleranceMm; const b = w.box; const floorY = model.bounds.min[1]; const ids = model.instances.map((i) => i.id);
  // 제자리 상자의 격자 (큰 상자는 따로 모든 검사에서 본다 — 접근 계산과 같은 칸 크기)
  const cell = A.grid.cellMm; const grid = new Map<string, number[]>(); const big: number[] = [];
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let i = 0; i < w.n; i++) {
    const o = i * 6; if (Number.isNaN(b[o]!)) continue;
    const x0 = Math.floor((b[o]! - tol) / cell), x1 = Math.floor((b[o + 3]! + tol) / cell), y0 = Math.floor((b[o + 1]! - tol) / cell), y1 = Math.floor((b[o + 4]! + tol) / cell), z0 = Math.floor((b[o + 2]! - tol) / cell), z1 = Math.floor((b[o + 5]! + tol) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > A.grid.maxCellsPerBox) { big.push(i); continue; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = key(x, y, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  }
  const touches = (k: number, q: number) => { const p = k * 6, r = q * 6; return b[p]! - tol <= b[r + 3]! && b[p + 3]! + tol >= b[r]! && b[p + 1]! - tol <= b[r + 4]! && b[p + 4]! + tol >= b[r + 1]! && b[p + 2]! - tol <= b[r + 5]! && b[p + 5]! + tol >= b[r + 2]!; };
  /** 상자 k와 닿는 상자들 (격자 후보 + 큰 상자) */
  const near = (k: number, fn: (q: number) => boolean): void => {
    const o = k * 6; for (const q of big) if (q !== k && touches(k, q) && fn(q)) return;
    const x0 = Math.floor((b[o]! - tol) / cell), x1 = Math.floor((b[o + 3]! + tol) / cell), y0 = Math.floor((b[o + 1]! - tol) / cell), y1 = Math.floor((b[o + 4]! + tol) / cell), z0 = Math.floor((b[o + 2]! - tol) / cell), z1 = Math.floor((b[o + 5]! + tol) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const q of grid.get(key(x, y, z)) ?? []) if (q !== k && touches(k, q) && fn(q)) return;
  };
  // 1) 앞 프레임에 이미 놓여 있던 부품이나 바닥에 닿는 부품
  const known = lives.filter((l) => !Number.isNaN(b[l.k * 6]!)); const supported = new Set<number>();
  for (const l of known) {
    if (b[l.k * 6 + 1]! <= floorY + tol) { supported.add(l.k); continue; }
    const before = frames[l.arrive - 1]!.inst;
    near(l.k, (q) => { const st = before[ids[q]!]; if (isShown(st) && magOf(st) <= C.state.settleMm && !(st?.opacity !== undefined && st.opacity < 1)) { supported.add(l.k); return true; } return false; });
  }
  // 2) 같은 프레임에 함께 도착한 부품은 서로 닿아 이어진 덩어리가 하나라도 받쳐지면 받쳐진 것이다 (덩어리째 날아오는 부품 · 한 층이 한꺼번에 내려앉는 부품)
  const byFrame = new Map<number, PartLife[]>(); for (const l of known) { const g = byFrame.get(l.arrive); if (g) g.push(l); else byFrame.set(l.arrive, [l]); }
  let bad = 0;
  for (const group of byFrame.values()) {
    const inGroup = new Set(group.map((l) => l.k)); const seen = new Set<number>(); const queue = group.filter((l) => supported.has(l.k)).map((l) => l.k);
    for (const k of queue) seen.add(k);
    while (queue.length) { const k = queue.pop()!; near(k, (q) => { if (inGroup.has(q) && !seen.has(q)) { seen.add(q); queue.push(q); } return false; }); }
    for (const l of group) if (!seen.has(l.k)) bad++;
  }
  const checked = known.length;
  if (!checked) return result('M4', name, null, 'no assembled part has a known box', {});
  const frac = bad / checked;
  return result('M4', name, frac <= C.support.maxFrac, `${bad}/${checked} parts land with nothing under or beside them (${pct(frac)})`, { checked, unsupported: bad, unsupportedFrac: frac });
}

// ── M5 누르기 구간의 축 정렬 · 회전 ──
const quatAngleDeg = (q: readonly number[]) => (2 * Math.acos(Math.min(1, Math.abs(q[3] ?? 1))) * 180) / Math.PI;
export function measurePress(series: AsmSeries, lives = partLives(series)): MetricResult {
  const name = 'Press-in axis'; const { frames, model } = series; const cfg = C.press; const col = cfg.axisColumn;
  let measured = 0, bad = 0, badAxis = 0, badRot = 0; let worstAngle = 0, worstRot = 0;
  for (const l of flown(lives)) {
    const t = model.instances[l.k]?.transform; if (!t || t.length < 16) continue;
    const ax: Vec3 = [t[col]!, t[col + 1]!, t[col + 2]!]; const al = Math.hypot(ax[0], ax[1], ax[2]); if (al < 1e-9) continue;
    const from = Math.max(l.moves[0]! - 1, l.arrive - cfg.frames);
    let travel = 0, angle = 0, rot = 0;
    for (let f = from + 1; f <= l.arrive; f++) {
      const cur = frames[f]!.inst[l.id], prev = frames[f - 1]!.inst[l.id]; if (!isShown(cur) || !isShown(prev)) continue;
      const o = offsetOf(cur), p = offsetOf(prev); const d: Vec3 = [o[0] - p[0], o[1] - p[1], o[2] - p[2]]; const dl = Math.hypot(d[0], d[1], d[2]);
      if (dl > 1e-3) { travel += dl; angle = Math.max(angle, (Math.acos(Math.min(1, Math.abs(d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]) / (dl * al))) * 180) / Math.PI); }
      if (f < l.arrive && prev?.rotation) rot = Math.max(rot, quatAngleDeg(prev.rotation));
    }
    if (travel < cfg.minTravelMm) continue;
    measured++; worstAngle = Math.max(worstAngle, angle); worstRot = Math.max(worstRot, rot);
    const a = angle > cfg.maxAngleDeg, r = rot > cfg.maxRotDeg; if (a) badAxis++; if (r) badRot++; if (a || r) bad++;
  }
  if (!measured) return result('M5', name, null, 'no measurable press-in (no transform or no flight)', {});
  const frac = bad / measured;
  return result('M5', name, frac <= cfg.maxFailFrac, `${bad}/${measured} parts not pressed along the stud axis (${pct(frac)}): off-axis ${badAxis}, still turning ${badRot}`, { measured, off: bad, offFrac: frac, offAxis: badAxis, stillTurning: badRot, worstAngleDeg: worstAngle, worstRotDeg: worstRot });
}

// ── M6 처음과 끝 ──
export function measureRest(series: AsmSeries): MetricResult {
  const name = 'Start and end rest'; const { frames, model } = series; const w = worldBoxes(series.model);
  const models = series.scenes.filter((s) => s.model); if (!models.length) return result('M6', name, null, 'no 3D scene', {});
  // 처음: 첫 모델 장면 첫 프레임에서 보이는 가장 낮은 부품의 상자 아래 면이 바닥에서 떠 있는 길이
  let lift: number | null = null;
  if (w) {
    const f0 = frames[models[0]!.start]!; const floorY = model.bounds.min[1]; let low = Infinity;
    for (let k = 0; k < model.instances.length; k++) {
      if (Number.isNaN(w.box[k * 6]!)) continue; const st = f0.inst[model.instances[k]!.id]; if (!isShown(st)) continue;
      low = Math.min(low, w.box[k * 6 + 1]! + offsetOf(st)[1]);
    }
    lift = low === Infinity ? null : low - floorY;
  }
  // 끝: 마지막 모델 장면 마지막 프레임에서 제자리에 불투명하게 보이지 않는 부품 수
  const last = models[models.length - 1]!; const fl = frames[last.start + last.length - 1]!; let residual = 0;
  for (const st of Object.values(fl.inst)) if (!isShown(st) || magOf(st) > C.state.settleMm || (st.opacity !== undefined && st.opacity < 1) || quatAngleDeg(st.rotation) > 0.5) residual++;
  const liftOk = lift === null || lift <= C.rest.maxStartLiftMm; const pass = liftOk && residual <= C.rest.maxEndResidual;
  return result('M6', name, pass, `start lift ${lift === null ? 'n/a' : `${lift.toFixed(1)}mm`}, ${residual} parts not at rest in the last frame`, { startLiftMm: Math.max(0, lift ?? 0), startLiftKnown: lift === null ? 0 : 1, endResidual: residual });
}

// ── M7 색과 불투명도 ──
export function measureColor(series: AsmSeries): MetricResult {
  const name = 'Colour and opacity'; const { frames } = series; const fade = new Set<string>(); let maxHi = 0, maxStep = 0, maxDim = 0, any = false;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue; any = true; let prev = 0;
    for (let f = sc.start; f < sc.start + sc.length; f++) {
      const fr = frames[f]!; for (const [id, st] of Object.entries(fr.inst)) if (st.visible && st.opacity !== undefined && st.opacity > C.state.opacityEps && st.opacity < 1) fade.add(id);
      const h = fr.highlight?.amount ?? 0; maxHi = Math.max(maxHi, h); maxDim = Math.max(maxDim, fr.highlight?.dimOthers ?? 0); if (f > sc.start) maxStep = Math.max(maxStep, Math.abs(h - prev)); prev = h;
    }
  }
  if (!any) return result('M7', name, null, 'no assembly', {});
  const cfg = C.color; const pass = fade.size <= cfg.maxFadeParts && maxHi <= cfg.maxHighlight && maxStep <= cfg.maxHighlightStep && maxDim <= cfg.maxDim;
  return result('M7', name, pass, `${fade.size} see-through parts, highlight max ${maxHi.toFixed(2)} (step ${maxStep.toFixed(2)}), dim ${maxDim.toFixed(2)}`, { fadeParts: fade.size, maxHighlight: maxHi, maxHighlightStep: maxStep, maxDim });
}

// ── M9 한 프레임에 새로 보이는 부품 ──
export function measureNewParts(series: AsmSeries): MetricResult {
  const name = 'New parts per frame'; const { frames } = series; let max = 0, at = -1, over = 0, any = false;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue; any = true;
    for (let f = sc.start + 1; f < sc.start + sc.length; f++) {
      const cur = frames[f]!.inst, prev = frames[f - 1]!.inst; let n = 0;
      for (const id of Object.keys(prev)) if (!isShown(prev[id]) && isShown(cur[id])) n++;
      if (n > C.newParts.maxPerFrame) over++;
      if (n > max) { max = n; at = f; }
    }
  }
  if (!any) return result('M9', name, null, 'no assembly', {});
  return result('M9', name, max <= C.newParts.maxPerFrame, `at most ${max} new parts in a frame (frame ${at}), ${over} frames over ${C.newParts.maxPerFrame}`, { maxNew: max, atFrame: at, framesOver: over });
}

