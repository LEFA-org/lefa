// 카메라와 시간표 쪽 지표 (순수): M8 카메라 속도 · 가속 · M10 화면 안 · M11 비행 중 구도 전환 · M12 무동작 구간.
// 입력은 collectSeries가 evaluate로 모은 프레임 열 하나뿐이다. 통과 기준은 ../../media-assembly-metrics-config (TBD).
// 카메라 값은 보는 점(target) 둘레의 방위(yaw) · 고도(pitch) · 거리다 — media-motion-measure와 같은 정의 (컷을 넘는 프레임 쌍은 따로 센다)
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { projectBox } from '../camera';
import type { CameraPose, Vec3 } from '../schema';
import { centerOf, isShown, magOf, offsetOf, projectPoint, worldBoxes, type AsmFrame, type AsmSeries } from './series';
import type { MetricResult } from './parts';

const result = (id: string, name: string, pass: boolean | null, summary: string, values: Record<string, number>): MetricResult => ({ id, name, pass, summary, values });
const wrap = (a: number) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };
const DEG = 180 / Math.PI;
type Ang = { yaw: number; pitch: number; dist: number; target: Vec3 };
function angOf(c: CameraPose): Ang {
  const o: Vec3 = [c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]]; const d = Math.hypot(o[0], o[1], o[2]) || 1;
  return { yaw: Math.atan2(o[0], o[2]) * DEG, pitch: Math.asin(Math.max(-1, Math.min(1, o[1] / d))) * DEG, dist: d, target: c.target };
}
const diagOf = (series: AsmSeries) => { const b = series.model.bounds; return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1; };

// ── 프레임마다 부품이 움직이는가 (M11 · M12가 같이 쓴다) ──
type Flags = { /** 보이는 부품 가운데 오프셋 · 보임 · 불투명도 · 회전이 앞 프레임과 다른 것이 있다 */ motion: boolean[]; /** 제자리를 떠나 있는(offset > settle) 부품이 앞 프레임과 다르게 움직이는 중이다 */ flying: boolean[] };
const IDENT = [0, 0, 0, 1] as const;
const flagCache = new WeakMap<AsmSeries, Flags>();
export function motionFlags(series: AsmSeries): Flags {
  const hit = flagCache.get(series); if (hit) return hit;
  const n = series.frames.length; const motion = new Array<boolean>(n).fill(false); const flying = new Array<boolean>(n).fill(false);
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    for (let f = sc.start + 1; f < sc.start + sc.length; f++) {
      const cur = series.frames[f]!.inst, prev = series.frames[f - 1]!.inst;
      for (const id of new Set([...Object.keys(cur), ...Object.keys(prev)])) {
        const a = cur[id], b = prev[id]; const sa = isShown(a), sb = isShown(b);
        if (sa !== sb) { motion[f] = true; if (sa && magOf(a) > C.state.settleMm) flying[f] = true; continue; }
        if (!sa) continue;
        const o = offsetOf(a), p = offsetOf(b); const d = Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]);
        const op = (a?.opacity ?? 1) !== (b?.opacity ?? 1); const ra = a?.rotation ?? IDENT, rb = b?.rotation ?? IDENT; const rot = ra.some((v, i) => Math.abs(v - rb[i]!) > 1e-6);
        if (d > C.state.movingEpsMm || op || rot) { motion[f] = true; if (d > C.state.movingEpsMm && Math.max(magOf(a), magOf(b)) > C.state.settleMm) flying[f] = true; }
      }
    }
  }
  const out = { motion, flying }; flagCache.set(series, out); return out;
}

// ── M8 카메라 속도 · 가속 ──
export function measureCamera(series: AsmSeries): MetricResult {
  const name = 'Camera speed and acceleration'; const { frames, fps } = series; const diag = diagOf(series);
  let speed = 0, accel = 0, targetSpeed = 0, distStep = 0, pairs = 0;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    let pv: [number, number] | null = null;
    for (let f = sc.start + 1; f < sc.start + sc.length; f++) {
      const a = frames[f - 1]!.camera, b = frames[f]!.camera; if (!a || !b) { pv = null; continue; }
      const p = angOf(a), q = angOf(b); const v: [number, number] = [wrap(q.yaw - p.yaw), q.pitch - p.pitch]; pairs++;
      speed = Math.max(speed, Math.hypot(v[0], v[1]) * fps); if (pv) accel = Math.max(accel, Math.hypot(v[0] - pv[0], v[1] - pv[1]) * fps * fps); pv = v;
      targetSpeed = Math.max(targetSpeed, (Math.hypot(q.target[0] - p.target[0], q.target[1] - p.target[1], q.target[2] - p.target[2]) / diag) * fps); distStep = Math.max(distStep, Math.abs(q.dist / p.dist - 1));
    }
  }
  // 컷: 조립 장면이 시작 · 끝나는 곳의 프레임 쌍 (한도는 없다 — 컷은 일부러 바꾸는 것이다)
  let cutYaw = 0, cutDist = 0, cuts = 0;
  for (const sc of series.scenes) if (sc.assembly && sc.start > 0) { const a = frames[sc.start - 1]!.camera, b = frames[sc.start]!.camera; if (a && b) { const p = angOf(a), q = angOf(b); cuts++; cutYaw = Math.max(cutYaw, Math.abs(wrap(q.yaw - p.yaw))); cutDist = Math.max(cutDist, Math.abs(q.dist / p.dist - 1)); } }
  if (!pairs) return result('M8', name, null, 'no camera in assembly scenes', {});
  const pass = speed <= C.camera.maxSpeedDegPerS && accel <= C.camera.maxAccelDegPerS2;
  return result('M8', name, pass, `max ${speed.toFixed(0)} deg/s, accel ${accel.toFixed(0)} deg/s², target ${targetSpeed.toFixed(2)} diag/s, cuts in ${cuts} (yaw ${cutYaw.toFixed(0)}°, dist ${(cutDist * 100).toFixed(0)}%)`, { maxSpeedDegPerS: speed, maxAccelDegPerS2: accel, maxTargetDiagPerS: targetSpeed, maxDistStep: distStep, cutsIn: cuts, cutYawDeg: cutYaw, cutDistRatio: cutDist });
}

// ── M10 날아오는 부품이 화면 안에 있는 비율 · 카메라가 모델 상자 밖 ──
export function measureInFrame(series: AsmSeries): MetricResult {
  const name = 'Flying parts in frame'; const { frames, model } = series; const w = worldBoxes(model); const M = C.frame.margin; const b = model.bounds;
  const at = new Map<string, number>(); model.instances.forEach((i, k) => at.set(i.id, k));
  let samples = 0, inside = 0, cameraInside = 0, any = false;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue; any = true;
    for (let f = sc.start; f < sc.start + sc.length; f++) {
      const fr: AsmFrame = frames[f]!; const cam = fr.camera; if (!cam) continue;
      const p = cam.position; if (p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1] && p[2] >= b.min[2] && p[2] <= b.max[2]) cameraInside++;
      for (const [id, st] of Object.entries(fr.inst)) {
        if (!isShown(st) || magOf(st) <= C.state.settleMm) continue;
        const k = at.get(id); if (k === undefined) continue; const o = st.offset; let ok: boolean;
        if (w && !Number.isNaN(w.box[k * 6]!)) {
          const q = k * 6; const bx = projectBox(cam, { min: [w.box[q]! + o[0], w.box[q + 1]! + o[1], w.box[q + 2]! + o[2]], max: [w.box[q + 3]! + o[0], w.box[q + 4]! + o[1], w.box[q + 5]! + o[2]] }, series.aspect, C.nearMm);
          ok = !!bx && bx.x >= -M && bx.y >= -M && bx.x + bx.w <= 1 + M && bx.y + bx.h <= 1 + M;
        } else {
          const c = centerOf(model, w, k); if (!c) continue;
          const pt = projectPoint(cam, series.aspect, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]); ok = !!pt && pt.x >= -M && pt.x <= 1 + M && pt.y >= -M && pt.y <= 1 + M;
        }
        samples++; if (ok) inside++;
      }
    }
  }
  if (!any) return result('M10', name, null, 'no assembly', {});
  const insideOk = cameraInside <= C.frame.maxCameraInside;
  if (!samples) return result('M10', name, insideOk ? null : false, `no flying parts, camera inside the model box ${cameraInside} frames`, { samples: 0, cameraInside });
  const ratio = inside / samples;
  return result('M10', name, ratio >= C.frame.minInFrame && insideOk, `${(ratio * 100).toFixed(1)}% of ${samples} flying-part samples in frame, camera inside the model box ${cameraInside} frames`, { samples, inFrame: ratio, outOfFrame: 1 - ratio, cameraInside });
}

// ── M11 비행 중 구도 전환 ──
export function measureRecompose(series: AsmSeries): MetricResult {
  const name = 'Recomposition during flight'; const { frames } = series; const cfg = C.recompose; const diag = diagOf(series); const flags = motionFlags(series);
  let events = 0, any = false; const where: number[] = [];
  for (const sc of series.scenes) {
    if (!sc.assembly) continue; any = true; const a = sc.start, b = sc.start + sc.length;
    // 컷: 이 장면이 바로 앞 장면에서 이어 시작할 때 (앞 프레임이나 이 프레임에서 날고 있으면) — 장면이 시작하는 프레임에서는 앞 장면이 조립 장면일 때만 본다
    const prevScene = series.scenes[sc.index - 1];
    if (prevScene?.assembly && (flags.flying[a - 1] || flags.flying[a])) { events++; where.push(a); }
    // 구도 전환 구간: windowFrames 사이 변화가 한도를 넘는 프레임이 이어진 것
    let run: { from: number; to: number } | null = null; const closeRun = () => { if (run) { let fly = false; for (let f = Math.max(a, run.from); f <= run.to && !fly; f++) fly = flags.flying[f]!; if (fly) { events++; where.push(run.from); } run = null; } };
    for (let f = a + cfg.windowFrames; f < b; f++) {
      const c0 = frames[f - cfg.windowFrames]!.camera, c1 = frames[f]!.camera; let moved = false;
      if (c0 && c1) { const p = angOf(c0), q = angOf(c1); moved = Math.abs(wrap(q.yaw - p.yaw)) > cfg.yawDeg || Math.abs(q.dist / p.dist - 1) > cfg.distRatio || Math.hypot(q.target[0] - p.target[0], q.target[1] - p.target[1], q.target[2] - p.target[2]) / diag > cfg.targetFrac; }
      if (moved) { if (run) run.to = f; else run = { from: f - cfg.windowFrames, to: f }; } else closeRun();
    }
    closeRun();
  }
  if (!any) return result('M11', name, null, 'no assembly', {});
  return result('M11', name, events <= cfg.maxEvents, `${events} recompositions while parts fly${where.length ? ` (frames ${where.slice(0, 6).join(', ')}${where.length > 6 ? ', …' : ''})` : ''}`, { events });
}

// ── M12 가장 긴 무동작 구간 ──
export function measureIdle(series: AsmSeries): MetricResult {
  const name = 'Longest idle stretch'; const { frames, fps } = series; const flags = motionFlags(series);
  let idle = 0, partIdle = 0, any = false, at = -1;
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    const a = sc.start, b = sc.start + sc.length; let first = -1, last = -1;
    for (let f = a + 1; f < b; f++) if (flags.motion[f]) { if (first < 0) first = f; last = f; }
    if (first < 0) continue; any = true;
    let run = 0, prun = 0;
    for (let f = first; f <= last; f++) {
      let cam = false; const c0 = frames[f - 1]!.camera, c1 = frames[f]!.camera;
      if (c0 && c1) { const p = angOf(c0), q = angOf(c1); cam = Math.hypot(wrap(q.yaw - p.yaw), q.pitch - p.pitch) * fps >= C.idle.cameraMinDegPerS || Math.abs(q.dist / p.dist - 1) * fps >= C.idle.cameraMinDistPerS; }
      prun = flags.motion[f] ? 0 : prun + 1; run = flags.motion[f] || cam ? 0 : run + 1;
      partIdle = Math.max(partIdle, prun); if (run > idle) { idle = run; at = f - run + 1; }
    }
  }
  if (!any) return result('M12', name, null, 'no assembly motion', {});
  return result('M12', name, idle / fps <= C.idle.maxIdleS, `nothing moves for up to ${(idle / fps).toFixed(2)}s${at >= 0 ? ` (from frame ${at})` : ''}; parts alone ${(partIdle / fps).toFixed(2)}s`, { idleS: idle / fps, partIdleS: partIdle / fps, atFrame: at });
}
