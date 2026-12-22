// 시네마틱 쇼케이스(cinematic-reveal)의 Build 장면: 카메라가 지금 조립되는 부품(그룹)을 향해 가려지지 않는 방위에서 따라간다 (구도 계획 → camera-shots가 키프레임으로).
// 부품 움직임(시작 · 도착 · 거리 · 순서)은 그대로 두고 카메라만 정한다 — 부품이 언제 어디에 놓이는지는 조립 트랙의 도착표(evaluate assemblySlots)를 받아 읽을 뿐이다 (evaluate가 items로 넘긴다 — 순환 import를 피한다).
// 구도 선택(가려지지 않는 방위 · 모델 밖 · 앞 구도에서 크게 돌지 않기)은 assembly-sequence/sequential의 chooseView · boxOf를 그대로 쓴다. 순수 · 결정적. 숫자는 ../media-showcase-follow-config (TBD).
// 평가 · 키프레임 굳히기 · 뷰포트가 모두 camera framing의 shots를 읽는다 (evaluate cameraFraming) — 미리보기와 내보내기가 같다. 저장하지 않는다: 길이 · 모델 · 조립 타이밍이 바뀌어도 그때그때 따라간다.
import { SHOWCASE_FOLLOW_CONFIG as C } from '../media-showcase-follow-config';
import { boxOf, chooseView, diagOf, posOf, unionBox, type Part, type View } from './assembly-sequence/sequential';
import type { ModelInfo } from './evaluate';
import type { Bounds, CameraShot, Scene, Vec3 } from './schema';

/** 조립 트랙의 슬롯 하나: 부품들이 날아오기 시작하는 프레임 · 놓이는 프레임 (장면 안, 소수) */
export type ArrivalItem = { ids: string[]; start: number; arrive: number };
export type ShowcaseFollowInput = {
  model: ModelInfo; fps: number; durationFrames: number;
  items: readonly ArrivalItem[];
  /** 부품이 날아오는 거리(mm, 가장 먼 트랙) — 날아오는 부품이 구도 위쪽에 들어오게 상자를 넓힌다 */
  flightMm: number;
  /** 장면의 기본 고도 (options.elevationDeg) · 마지막 구도(Reveal 시작과 같은 방위 · 높이 · 채움) */
  elevationDeg: number;
  endView: { yawDeg: number; elevationDeg: number; fill: number };
};
/** comps = 구도마다 시간(장면 안 프레임) · 부품 수 · 상자 대각선 / 모델 대각선 (테스트 · 점검용) */
export type ShowcaseFollowPlan = { shots: CameraShot[]; compositions: number; groups: number; parts: number; lastArrival: number; comps: { start: number; end: number; parts: number; diagShare: number }[] };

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

/** 구도 계획: 조립되는 부품 → 그룹 → 구도(이웃한 그룹 묶음) → 구도마다 가려지지 않는 방위. 조립할 부품이 없으면 null */
export function showcaseFollowPlan(o: ShowcaseFollowInput): ShowcaseFollowPlan | null {
  const { model, fps } = o; const diag = Math.max(1, diagOf(model.bounds));
  const idx = new Map<string, number>(); model.instances.forEach((i, k) => idx.set(i.id, k));
  const parts: Part[] = model.instances.map((inst, k) => ({ inst, idx: k, pos: posOf(inst), area: 1, score: 0 }));
  const items = o.items.filter((x) => x.ids.some((id) => idx.has(id))).map((x) => ({ ...x, ids: x.ids.filter((id) => idx.has(id)) })).sort((a, b) => a.arrive - b.arrive || a.start - b.start);
  if (!items.length || o.durationFrames < C.minSceneFrames) return null;
  const moving = new Set<string>(); for (const x of items) for (const id of x.ids) moving.add(id);
  const firstArrive = items[0]!.arrive; const lastArrival = items.reduce((m, x) => Math.max(m, x.arrive), 0);
  const total = items.reduce((s, x) => s + x.ids.length, 0);
  // ── 그룹: 놓이는 시각(arrive)을 groupSeconds쯤의 창으로 나눈다 — 창마다 그 안에 놓이는 부품이 그룹 (빈 창은 건너뛴다). 날아오는 구간은 겹치지만 놓이는 시각은 겹치지 않아 구도가 시간순으로 이어진다
  const win = Math.max(2, C.groupSeconds * fps); const G = Math.min(C.groupsMax, Math.max(1, Math.ceil((lastArrival - firstArrive + 1) / win)));
  const span = (lastArrival - firstArrive + 1) / G;
  type Group = { k: number; items: typeof items; parts: Part[]; start: number; end: number };
  const groups: Group[] = [];
  for (const x of items) {
    const k = Math.min(G - 1, Math.floor((x.arrive - firstArrive) / span)); let g = groups[groups.length - 1];
    if (!g || k > g.k) { g = { k, items: [], parts: [], start: x.arrive, end: x.arrive }; groups.push(g); }
    g.items.push(x); for (const id of x.ids) g.parts.push(parts[idx.get(id)!]!); g.end = Math.max(g.end, x.arrive);
  }
  // ── 구도: 합친 상자가 모델 대각선의 mergeDiag 이하일 때 이웃한 그룹을 한 구도로 묶는다 (구도 수 ≪ 부품 수). 구도의 시간 = 그 부품이 놓이는 때
  type Comp = { groups: number[]; box: Bounds; start: number; end: number };
  const gBox = groups.map((g) => boxOf(model, g.parts, diag, 0));
  const comps: Comp[] = [];
  gBox.forEach((b, gi) => {
    const last = comps[comps.length - 1]; const u = last ? unionBox(last.box, b) : b;
    if (last && diagOf(u) <= C.mergeDiag * diag) { last.groups.push(gi); last.box = u; last.end = groups[gi]!.end; } else comps.push({ groups: [gi], box: b, start: groups[gi]!.start, end: groups[gi]!.end });
  });
  // ── 구도 프레임: 그 구도의 첫 부품이 놓이기 flightLead초 전(날아오는 중)에 자리를 잡는다 (첫 구도는 0). 앞 구도와 최소 간격
  const lead = Math.round(C.leadSeconds * fps); const last = o.durationFrames - 1;
  const frames: number[] = [];
  comps.forEach((c, ci) => { const f = ci === 0 ? 0 : Math.max(frames[ci - 1]! + C.minShotGapFrames, Math.round(c.start) - lead); frames.push(Math.min(f, last - C.tailFrames)); });
  const travelBase = Math.max(2, Math.round(C.travelSeconds * fps));
  // 마지막 와이드: 마지막 부품이 놓이기 조금 전에 완성 모델 전체로 물러난다 — Reveal 장면의 처음 자세(방위 · 높이 · 채움)와 같다
  const wideFrame = clamp(Math.round(lastArrival - C.wideLeadSeconds * fps), frames[frames.length - 1]! + C.wideGapFrames, last);
  const interval = (ci: number) => (comps[ci + 1] ? frames[ci + 1]! : wideFrame) - frames[ci]!;
  const travelOf = (ci: number) => Math.max(1, Math.min(travelBase, interval(ci) - C.holdFrames)); // 구도를 지키는 시간이 적어도 holdFrames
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
    const focus = c.groups.flatMap((gi) => groups[gi]!.parts);
    const placed = [...fixed, ...placedMoving];
    const box = boxOf(model, focus, diag, flightUp);
    const u = comps.length > 1 ? ci / (comps.length - 1) : 1;
    const from: View | null = prev && { yawDeg: prev.yawDeg + prevDrift, elevationDeg: prev.elevationDeg };
    let v = chooseView(model, focus, placed, box, 'follow', from, heroYaw, fill, heroYaw + yawA + (yawB - yawA) * u, { baseElevationDeg: o.elevationDeg, yawStepDeg: C.yawStepDeg, sampleBoxes: C.sampleBoxes, occlusionWeight: C.occlusionWeight, yawJumpPenalty: C.yawJumpPenalty, yawTargetPenalty: C.yawTargetPenalty });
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
    for (const gi of c.groups) placedMoving.push(...groups[gi]!.parts);
  });
  const lastShot = shots.at(-1)!;
  const endYaw = lastShot.yawDeg + lastShot.driftDeg! + wrap180(o.endView.yawDeg - (lastShot.yawDeg + lastShot.driftDeg!));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: endYaw, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  // 프레임이 엄격히 늘어나게 · 마지막 와이드까지 옮기는 시간은 방위 · 높이 변화에 맞춰 늘린다 (앞 구도와 겹치지 않는 범위에서)
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  { const i = clean.length - 2; const s = clean[i]!; const n = clean[i + 1]!;
    if (s) { const need = Math.ceil(Math.max(Math.abs(n.yawDeg - (s.yawDeg + (s.driftDeg ?? 0))) / yawRate, Math.abs(n.elevationDeg - s.elevationDeg) / elRate)); s.travelFrames = Math.max(1, Math.min(Math.max(s.travelFrames ?? 1, need), n.frame - s.frame - 1)); } }
  return { shots: clean, compositions: comps.length, groups: groups.length, parts: total, lastArrival, comps: comps.map((c) => ({ start: c.start, end: c.end, parts: c.groups.reduce((n, g) => n + groups[g]!.parts.length, 0), diagShare: diagOf(c.box) / diag })) };
}
