// 조립 품질 지표의 입력 (순수): evaluate()가 내는 프레임별 상태를 한 번 훑어 모은 "프레임 열".
// 미리보기 · 내보내기와 같은 함수(evaluate)가 낸 값만 읽는다 — 측정용으로 따로 짠 조립 계산이 없다. 지표 함수는 이 열(AsmSeries)만 받으니
// 테스트는 evaluate 없이 손으로 만든 열(나쁜 합성 입력)도 넣을 수 있다.
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { worldBoxesOf, type WorldBoxes } from '../approach';
import { evaluate, type InstanceState, type ModelInfo } from '../evaluate';
import { aspectRatio, sortedScenes, type CameraPose, type MediaAspect, type ProjectSnapshot, type Vec3 } from '../schema';

/** 프레임 하나 (프로젝트 전체 프레임 번호 = 배열 칸). inst = evaluate가 준 "원래와 다른" 인스턴스만 (없는 부품은 제자리에 보인다) */
export type AsmFrame = {
  scene: number;
  camera: CameraPose | null;
  inst: Readonly<Record<string, InstanceState>>;
  highlight: { amount: number; dimOthers: number } | null;
};
/** 장면 하나의 프레임 범위 [start, start + length). assembly = 조립 트랙이 있는 3D 장면 (지표는 이 장면들만 잰다) */
export type AsmScene = { index: number; start: number; length: number; assembly: boolean; model: boolean };
export type AsmSeries = { fps: number; aspect: MediaAspect; model: ModelInfo; scenes: AsmScene[]; frames: AsmFrame[] };

/**
 * 스냅샷의 모든 프레임을 evaluate로 훑는다. 모델 장면의 부품 상태 · 카메라 · 강조만 남긴다.
 * 조립 장면 = 3D 장면 가운데 `unplaced`가 아닌 assemble 트랙이 있는 것
 */
export function collectSeries(snapshot: ProjectSnapshot, model: ModelInfo, modelAssetId = 'm'): AsmSeries {
  const ctx = { models: { [modelAssetId]: model } };
  const scenes = sortedScenes(snapshot.scenes).map((s, index): AsmScene => ({ index, start: s.startFrame, length: s.durationFrames, model: s.kind === 'model', assembly: s.kind === 'model' && s.animationTracks.some((a) => a.kind === 'assemble' && !a.unplaced) }));
  const frames: AsmFrame[] = [];
  for (let f = 0; f < snapshot.durationFrames; f++) {
    const fs = evaluate(snapshot, f, ctx)!;
    const m = fs.model;
    frames.push({
      scene: fs.sceneIndex,
      camera: fs.camera ? { position: fs.camera.position, target: fs.camera.target, fov: fs.camera.fov } : null,
      inst: m?.instances ?? {},
      highlight: m?.highlight ? { amount: m.highlight.amount, dimOthers: m.highlight.dimOthers } : null,
    });
  }
  return { fps: snapshot.fps, aspect: snapshot.aspect, model, scenes, frames };
}

// ── 부품 상태 읽기 ──
export const isShown = (s: InstanceState | undefined): boolean => !s || (s.visible && (s.opacity === undefined || s.opacity > C.state.opacityEps));
export const magOf = (s: InstanceState | undefined): number => (s ? Math.hypot(s.offset[0], s.offset[1], s.offset[2]) : 0);
const ZERO: Vec3 = [0, 0, 0];
export const offsetOf = (s: InstanceState | undefined): Vec3 => s?.offset ?? ZERO;
const delta = (a: InstanceState | undefined, b: InstanceState | undefined): number => { const p = offsetOf(a), q = offsetOf(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

/** 부품 하나가 조립 장면 안에서 거친 일 (프레임 번호는 모두 프로젝트 전체 번호) */
export type PartLife = {
  /** model.instances의 칸 · id */
  k: number; id: string; scene: number;
  /** 도착 = 이 프레임부터 장면 끝까지 보이고 제자리 */
  arrive: number;
  /** 움직이는 프레임들 (보이는 채로 앞 프레임과 오프셋이 다르거나, 오프셋을 가진 채 나타난 프레임 · 도착 프레임 포함) */
  moves: number[];
  /** 한 번도 움직이지 않고 나타났다 (제자리 등장) */
  inPlace: boolean;
  /** 반투명(0 < opacity < 1)인 적이 있다 */
  faded: boolean;
};

/**
 * 조립 장면마다 이 장면에서 "조립된" 부품을 찾는다: 장면 끝에 보이고 제자리에 있으며, 그 전에 한 번이라도 안 보였거나 제자리를 떠나 있었던 부품.
 * (처음부터 끝까지 제자리에 보이는 부품 · 장면 내내 안 보이는 부품 · 끝에 제자리가 아닌 부품은 이 장면의 조립이 아니다)
 */
export function partLives(series: AsmSeries): PartLife[] {
  const { frames, model } = series; const at = new Map<string, number>(); model.instances.forEach((i, k) => at.set(i.id, k));
  const out: PartLife[] = [];
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    const a = sc.start, b = sc.start + sc.length; const ids = new Set<string>();
    for (let f = a; f < b; f++) for (const id of Object.keys(frames[f]!.inst)) ids.add(id);
    for (const id of ids) {
      const k = at.get(id); if (k === undefined) continue;
      const st = (f: number) => frames[f]!.inst[id];
      const last = st(b - 1);
      if (!isShown(last) || magOf(last) > C.state.settleMm) continue;
      let j = b - 1; while (j >= a && isShown(st(j)) && magOf(st(j)) <= C.state.settleMm) j--;
      const arrive = j + 1; if (arrive <= a) continue; // 처음부터 끝까지 제자리
      const moves: number[] = []; let faded = false;
      for (let f = a; f <= arrive && f < b; f++) {
        const s = st(f); if (s?.opacity !== undefined && s.opacity > C.state.opacityEps && s.opacity < 1) faded = true;
        if (f === a || !isShown(s)) continue;
        const was = st(f - 1);
        if (isShown(was) ? delta(s, was) > C.state.movingEpsMm : magOf(s) > C.state.settleMm) moves.push(f);
      }
      out.push({ k, id, scene: sc.index, arrive, moves, inPlace: moves.length <= C.inPlace.maxMoveFrames, faded });
    }
  }
  return out;
}

// ── 기하 ──
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** 점을 화면(0..1, 왼쪽 위 0)에 투영 (카메라 모양은 media-scene/camera의 projectBox와 같다). 카메라 뒤면 null */
export function projectPoint(pose: CameraPose, aspect: MediaAspect, p: Vec3): { x: number; y: number } | null {
  const f = norm(sub(pose.target, pose.position)); let r = cross(f, [0, 1, 0]); if (Math.hypot(r[0], r[1], r[2]) < 1e-6) r = [1, 0, 0]; r = norm(r); const u = cross(r, f);
  const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  const v = sub(p, pose.position); const z = dot(v, f); if (z <= C.nearMm) return null;
  return { x: (dot(v, r) / z / th + 1) / 2, y: (1 - dot(v, u) / z / tv) / 2 };
}
/** 부품의 제자리 가운데: 상자를 알면 상자 가운데, 아니면 transform의 위치. 모르면 null */
export function centerOf(model: ModelInfo, w: WorldBoxes | null, k: number): Vec3 | null {
  if (w && !Number.isNaN(w.box[k * 6]!)) { const o = k * 6; return [(w.box[o]! + w.box[o + 3]!) / 2, (w.box[o + 1]! + w.box[o + 4]!) / 2, (w.box[o + 2]! + w.box[o + 5]!) / 2]; }
  const t = model.instances[k]?.transform; return t && t.length >= 16 ? [t[12]!, t[13]!, t[14]!] : null;
}
/** 화면 비율 (가로 : 세로)의 짧은 변이 1이 되는 크기 — 화면 좌표 차이를 "짧은 변의 비율"로 바꾼다 */
export function screenUnits(aspect: MediaAspect): { w: number; h: number } { const r = aspectRatio(aspect); return r >= 1 ? { w: r, h: 1 } : { w: 1, h: 1 / r }; }

export const worldBoxes = (model: ModelInfo): WorldBoxes | null => worldBoxesOf(model);
export const quantile = (v: readonly number[], q: number): number => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]!; };
