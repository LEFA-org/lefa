// 시네마틱 쇼케이스(cinematic-reveal)의 Build 장면: 카메라가 지금 조립되는 부품(그룹)을 향해 가려지지 않는 방위에서 따라간다 (구도 계획 → camera-shots가 키프레임으로).
// 부품 움직임(시작 · 도착 · 거리 · 순서)은 그대로 두고 카메라만 정한다 — 부품이 언제 어디에 놓이는지는 조립 트랙의 도착표(evaluate assemblySlots)를 받아 읽을 뿐이다 (evaluate가 items로 넘긴다 — 순환 import를 피한다).
// 구도 선택(가려지지 않는 방위 · 모델 밖 · 앞 구도에서 크게 돌지 않기)은 assembly-sequence/sequential의 chooseView · boxOf를 그대로 쓴다. 순수 · 결정적. 숫자는 ../media-showcase-follow-config (TBD).
// 평가 · 키프레임 굳히기 · 뷰포트가 모두 camera framing의 shots를 읽는다 (evaluate cameraFraming) — 미리보기와 내보내기가 같다. 저장하지 않는다: 길이 · 모델 · 조립 타이밍이 바뀌어도 그때그때 따라간다.
import { SHOWCASE_FOLLOW_CONFIG as C } from '../media-showcase-follow-config';
import { boxOf, chooseView, diagOf, posOf, unionBox, type Part, type View } from './assembly-sequence/sequential';
import type { ModelInfo } from './evaluate';
import { worldBoxesOf } from './approach';
import type { Bounds, CameraShot, Scene, Vec3 } from './schema';
import { splitZones, type ArrivalItem, type ZoneMethod } from './showcase-zones';

export type { ArrivalItem } from './showcase-zones';
export type ShowcaseFollowInput = {
  model: ModelInfo; fps: number; durationFrames: number;
  items: readonly ArrivalItem[];
  /** 부품이 날아오는 거리(mm, 가장 먼 트랙) — 날아오는 부품이 구도 위쪽에 들어오게 상자를 넓힌다 */
  flightMm: number;
  /** 장면의 기본 고도 (options.elevationDeg) · 마지막 구도(Reveal 시작과 같은 방위 · 높이 · 채움) */
  elevationDeg: number;
  endView: { yawDeg: number; elevationDeg: number; fill: number };
  /** 사람이 고른 시작 방위 돌리기 (options.yawOffsetDeg, 도) — 구도의 방위 일정에 더한다 */
  yawOffsetDeg?: number;
  /** 구역 나누는 방법 (측정 · 테스트용 — 없으면 설정의 method) */
  zoneMethod?: ZoneMethod;
};
/** 구역 하이라이트의 한 구간: [s, e] 프레임(장면 안)에서 ids가 밝아진다 (앞 · 뒤 ramp 프레임에 걸쳐 부드럽게 오르내린다) */
export type ZoneWindow = { s: number; e: number; ramp: number; ids: string[] };
/** comps = 구역마다 시간(장면 안 프레임) · 부품 수 · 상자 대각선 / 모델 대각선 (테스트 · 점검용). zones = 구역마다 부품 id · 하이라이트 구간 */
export type ShowcaseFollowPlan = { shots: CameraShot[]; compositions: number; groups: number; parts: number; lastArrival: number; comps: { start: number; end: number; parts: number; diagShare: number }[]; zones: ZoneWindow[] };

const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/**
 * 이 Build 장면이 따라가는 카메라를 쓰는가: 쇼케이스(현재 버전)의 조립 장면이고, 카메라가 템플릿의 기본(키프레임 · 경로 · 구도 계획 · 턴테이블 · 디테일 없음)이다.
 * 사람이 만든 카메라(키프레임 · 경로)는 늘 이긴다. 옛 쇼케이스(cinematic-reveal-v1) · Satisfying Build는 그 템플릿이 만든 그대로 둔다
 */
export function followsAssembly(slug: string | null | undefined, sc: Pick<Scene, 'kind' | 'cameraTrack' | 'animationTracks'>): boolean {
  const t = sc.cameraTrack; const o = t.options;
  return slug === 'cinematic-reveal' && sc.kind === 'model' && t.preset === 'orbit' && !t.keyframes.length && !o.path && !o.shots?.length && !o.turntable && !o.focus && !(o.stepZoom ?? 0)
    && sc.animationTracks.some((a) => a.kind === 'assemble');
}

/** 구도 계획: 조립되는 부품 → 서브 구역 (showcase-zones) → 구역마다 한 구도 (가려지지 않는 방위) · 구역마다 하이라이트 구간. 조립할 부품이 없으면 null */
export function showcaseFollowPlan(o: ShowcaseFollowInput): ShowcaseFollowPlan | null {
  const { model, fps } = o; const diag = Math.max(1, diagOf(model.bounds));
  const idx = new Map<string, number>(); model.instances.forEach((i, k) => idx.set(i.id, k));
  const parts: Part[] = model.instances.map((inst, k) => ({ inst, idx: k, pos: posOf(inst), area: 1, score: 0 }));
  const items = o.items.filter((x) => x.ids.some((id) => idx.has(id)));
  if (!items.length || o.durationFrames < C.minSceneFrames) return null;
  const moving = new Set<string>(); for (const x of items) for (const id of x.ids) if (idx.has(id)) moving.add(id);
  const lastArrival = items.reduce((m, x) => Math.max(m, x.arrive), 0);
  const total = moving.size;
  // ── 구역: 도착 순서에서 이어지는 구간 (서브모델 · 단계 · 공간 · 시간 — showcase-zones). 구역마다 카메라 한 구도
  const split = splitZones(model, items, fps, o.durationFrames, o.zoneMethod);
  const zones = split.zones; if (!zones.length) return null;
  const zoneParts = zones.map((z) => z.ids.map((id) => parts[idx.get(id)!]!));
  type Comp = { groups: number[]; box: Bounds; start: number; end: number };
  const wb = worldBoxesOf(model);
  // 구도의 상자: 구역의 부품 + 이미 놓인 주변 (구역 상자를 contextPad만큼 넓혀 닿는 놓인 부품 — 합친 상자가 모델 대각선의 contextMaxDiag를 넘으면 더하지 않는다)
  const contextBox = (base: Bounds, placed: readonly Part[]): Bounds => {
    if (!wb) return base; const pad = C.context.pad * diagOf(base); let u = base; const lo = base.min.map((v) => v - pad), hi = base.max.map((v) => v + pad);
    for (const p of placed) { const o = p.idx * 6; if (Number.isNaN(wb.box[o]!)) continue; let hit = true; for (let k = 0; k < 3; k++) if (wb.box[o + 3 + k]! < lo[k]! || wb.box[o + k]! > hi[k]!) { hit = false; break; } if (hit) u = unionBox(u, { min: [wb.box[o]!, wb.box[o + 1]!, wb.box[o + 2]!], max: [wb.box[o + 3]!, wb.box[o + 4]!, wb.box[o + 5]!] }); }
    return diagOf(u) <= Math.max(diagOf(base), C.context.maxDiag * diag) ? u : base;
  };
  const comps: Comp[] = zones.map((z, i) => ({ groups: [i], box: boxOf(model, zoneParts[i]!, diag, 0), start: z.first, end: z.last }));
  // ── 구도 프레임: 그 구도의 첫 부품이 놓이기 flightLead초 전(날아오는 중)에 자리를 잡는다 (첫 구도는 0). 앞 구도와 최소 간격
  const lead = Math.round(C.leadSeconds * fps); const last = o.durationFrames - 1;
  const frames: number[] = [];
  comps.forEach((c, ci) => { const f = ci === 0 ? 0 : Math.max(frames[ci - 1]! + C.minShotGapFrames, Math.round(c.start) - lead); frames.push(Math.min(f, last - C.tailFrames)); });
  // 구도 전환: 같은 1차 구역(서브모델 묶음) 안의 서브구역 사이는 짧고 작게(intra), 서브모델 묶음 사이는 길고 크게(inter) — 서브모델을 넘어갈 때가 더 부드럽다
  const intra = (ci: number) => !!zones[ci + 1] && zones[ci + 1]!.parent === zones[ci]!.parent;
  const travelBase = (ci: number) => Math.max(2, Math.round((intra(ci) ? C.travelSecondsIntra : C.travelSeconds) * fps));
  // 마지막 와이드: 마지막 부품이 놓이기 조금 전에 완성 모델 전체로 물러난다 — Reveal 장면의 처음 자세(방위 · 높이 · 채움)와 같다
  const wideFrame = clamp(Math.round(lastArrival - C.wideLeadSeconds * fps), frames[frames.length - 1]! + C.wideGapFrames, last);
  const interval = (ci: number) => (comps[ci + 1] ? frames[ci + 1]! : wideFrame) - frames[ci]!;
  const travelOf = (ci: number) => Math.max(1, Math.min(travelBase(ci), interval(ci) - C.holdFrames)); // 구도를 지키는 시간이 적어도 holdFrames
  const driftOf = (ci: number) => Math.min(C.driftMaxDeg, (C.driftDegPerSecond * Math.max(0, interval(ci) - travelOf(ci))) / fps);
  // ── 구도마다 가려지지 않는 방위 (놓인 부품 = 앞 구도까지 놓인 부품 + 조립 트랙의 대상이 아닌 부품). 방위 · 높이 변화는 옮겨 오는 시간에 비례해 제한한다 (카메라 점프 한도)
  const heroYaw = o.endView.yawDeg; const [yawA, yawB] = C.yawSweepDeg;
  const flightUp = Math.min(o.flightMm * C.flightPad.share, C.flightPad.maxDiag * diag);
  const fill = Math.min(C.fillMax, C.fill);
  const fixed = parts.filter((p) => !moving.has(p.inst.id));
  const yawRate = C.maxYawPer6Frames / 6, elRate = C.maxElevPer6Frames / 6; // 프레임당
  // 마지막 와이드(Reveal의 시작 자세)까지 한도 안에서 닿으려면 각 구도가 와이드에서 얼마까지 떨어져도 되는지 (뒤에서부터 · 옮기는 시간 × 프레임당 한도의 합 — 방위는 구도마다 도는 각만큼 줄인다)
  const E = o.endView; const nC = comps.length;
  const bandEl: number[] = new Array(nC), bandYaw: number[] = new Array(nC);
  for (let i = nC - 1; i >= 0; i--) {
    bandEl[i] = (i === nC - 1 ? 0 : bandEl[i + 1]!) + elRate * travelOf(i);
    bandYaw[i] = i === nC - 1 ? yawRate * travelOf(i) : Math.max(0, bandYaw[i + 1]! + yawRate * travelOf(i) - driftOf(i + 1));
  }
  const shots: CameraShot[] = []; let prev: View | null = null; let prevDrift = 0; const placedMoving: Part[] = [];
  comps.forEach((c, ci) => {
    const focus = zoneParts[ci]!;
    const placed = [...fixed, ...placedMoving];
    const box = contextBox(boxOf(model, focus, diag, flightUp), placed);
    const u = comps.length > 1 ? ci / (comps.length - 1) : 1;
    const from: View | null = prev && { yawDeg: prev.yawDeg + prevDrift, elevationDeg: prev.elevationDeg };
    let v = chooseView(model, focus, placed, box, 'follow', from, heroYaw, fill, heroYaw + (o.yawOffsetDeg ?? 0) + yawA + (yawB - yawA) * u, { baseElevationDeg: o.elevationDeg, yawStepDeg: C.yawStepDeg, sampleBoxes: C.sampleBoxes, occlusionWeight: C.occlusionWeight, yawJumpPenalty: C.yawJumpPenalty, yawTargetPenalty: C.yawTargetPenalty });
    // 앞 구도의 끝(drift)에서 이 구도까지 옮기는 시간에 비례해 방위 · 높이 변화를 제한한다 (카메라 점프 한도)
    if (from) {
      const tr = travelOf(ci - 1);
      const dy = clamp(wrap180(v.yawDeg - from.yawDeg), -yawRate * tr, yawRate * tr); const de = clamp(v.elevationDeg - from.elevationDeg, -elRate * tr, elRate * tr);
      v = { yawDeg: from.yawDeg + dy, elevationDeg: from.elevationDeg + de };
    }
    // 와이드에서 너무 멀리 있지 않게 (앞 한도와 겹치는 범위 — 앞 구도가 같은 띠 안이라 늘 겹친다)
    const drift = driftOf(ci);
    const dEnd = wrap180(v.yawDeg + drift - E.yawDeg); const dEndC = clamp(dEnd, -bandYaw[ci]!, bandYaw[ci]!);
    v = { yawDeg: v.yawDeg + (dEndC - dEnd), elevationDeg: clamp(v.elevationDeg, E.elevationDeg - bandEl[ci]!, E.elevationDeg + bandEl[ci]!) };
    prev = v; prevDrift = drift;
    shots.push({ frame: frames[ci]!, box, yawDeg: v.yawDeg, elevationDeg: v.elevationDeg, fill, driftDeg: drift, travelFrames: travelOf(ci) });
    placedMoving.push(...focus);
  });
  const lastShot = shots.at(-1)!;
  const endYaw = lastShot.yawDeg + lastShot.driftDeg! + wrap180(o.endView.yawDeg - (lastShot.yawDeg + lastShot.driftDeg!));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: endYaw, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  // 프레임이 엄격히 늘어나게 · 마지막 와이드까지 옮기는 시간은 방위 · 높이 변화에 맞춰 늘린다 (앞 구도와 겹치지 않는 범위에서)
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  { const i = clean.length - 2; const s = clean[i]!; const n = clean[i + 1]!;
    if (s) { const need = Math.ceil(Math.max(Math.abs(n.yawDeg - (s.yawDeg + (s.driftDeg ?? 0))) / yawRate, Math.abs(n.elevationDeg - s.elevationDeg) / elRate)); s.travelFrames = Math.max(1, Math.min(Math.max(s.travelFrames ?? 1, need), n.frame - s.frame - 1)); } }
  // ── 하이라이트 구간: 구역마다 [첫 부품이 놓이기 hlLead 전, 마지막 부품이 놓인 hlHold 뒤] — 이웃 구역과는 사이 가운데에서 끝나 겹치지 않는다 (구역이 바뀌는 곳에서 값이 0을 지나 튀지 않는다). 마지막은 장면 끝 앞에서 0
  const hl = Math.round(C.highlight.leadSeconds * fps), hh = Math.round(C.highlight.holdSeconds * fps), hr = Math.max(1, Math.round(C.highlight.rampSeconds * fps));
  const zoneWin: ZoneWindow[] = zones.length < 2 ? [] : zones.map((z, i) => {
    const prevEnd = i > 0 ? (zones[i - 1]!.last + z.first) / 2 : -Infinity; const nextStart = i < zones.length - 1 ? (z.last + zones[i + 1]!.first) / 2 : last;
    return { s: Math.max(z.first - hl, prevEnd, 0), e: Math.min(z.last + hh, nextStart, last), ramp: hr, ids: z.ids };
  });
  return { shots: clean, compositions: comps.length, groups: zones.length, parts: total, lastArrival, comps: comps.map((c, i) => ({ start: c.start, end: c.end, parts: zones[i]!.parts, diagShare: diagOf(c.box) / diag })), zones: zoneWin };
}

/** 구역 하이라이트 (순수 · 프레임 하나가 그 프레임만으로 정해진다): 지금 구역이면 ids + 0..1 amount, 아니면 null. 구간 양끝에서 amount는 0 (smoothstep) */
export function zoneHighlightAt(zones: readonly ZoneWindow[], frame: number): { ids: string[]; amount: number } | null {
  for (const z of zones) {
    if (frame <= z.s || frame >= z.e) continue;
    const r = Math.max(1, Math.min(z.ramp, (z.e - z.s) / 3)); const k = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
    const amount = k((frame - z.s) / r) * k((z.e - frame) / r);
    return amount > 0 ? { ids: z.ids, amount } : null;
  }
  return null;
}
