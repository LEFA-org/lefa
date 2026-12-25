// 조립 시퀀스 "Spread" (퍼져서 모이기 — 2026-12-24 재설계): 모든 부품이 모델 옆 바닥에 가지런히 펼쳐져 있고, 사람이 하나씩 집어 옆의 빈 자리에서 모델을 쌓는다.
// 펼친 쪽은 점점 비고 모델 쪽은 점점 자란다. 순수 · 결정적. 숫자는 ../../media-assembly-spread-config (TBD).
//
//  순서   : "설명서처럼"과 같은 순서 함수를 그대로 부른다 (assemblyZones → guidedOrder — 구역 · 받침 규칙이 그대로 따라온다. 그쪽이 바뀌면 이 스타일도 같이 바뀐다).
//  묶음   : 조립 구역을 따라 묶음(봉지)으로 나눈다. 묶음 하나 = 펼친 자리의 구획 하나. 먼저 조립하는 묶음이 모델에서 가장 멀다.
//  박자   : (2026-12-25 주인 결정) "설명서처럼"의 박자 그대로 — 부품을 가져와 그 자리에서 천천히 끼운다 (운반 → 정렬 → 누르기 → 쉼. ./guided의 계획을 그대로 받아 출발 자리만 펼친 자리로 바꾼다).
//  길     : 펼친 자리 → 들어 올림 → 옮김 → 끼우는 축 위에서 멈춤 → 누르기 (AnimationTrack.start 'table' — evaluate · approach가 막히지 않는 길을 고른다. 시간표는 SPREAD_CONFIG.seat). 돌지 않는다.
//  카메라 : 처음에만 펼쳐 둔 모습 전체(모델 + 펼친 자리)를 보이고, 그다음은 조립되는 자리를 가까이 따라간다 (./guided-follow). 마지막은 완성 모델 와이드 (Reveal 장면의 처음과 같다).
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { SPREAD_CONFIG as C } from '../../media-assembly-spread-config';
import { tableLayoutOf } from '../evaluate';
import { createAnimationTrack } from '../ops';
import { TABLE_BAG_MAX, type AnimationTrack, type Bounds, type CameraShot, type Vec3 } from '../schema';
import { planGroups } from './groups';
import { guidedNaturalFrames, guidedPlan } from './guided';
import { guidedOrder } from './guided-order';
import { tableSideOf } from './table-layout';
import { emptySequence, type AssemblySequence, type SequenceInput } from './types';
import { assemblyZones } from './zones';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** 따라가는 구도 수의 위쪽: 펼친 모습 한 장을 앞에 붙인다 */
const FOLLOW_SHOTS = G.camera.follow.maxShots - 1;

/** 순서의 칸마다 묶음 번호 (0부터, 늘어나기만 한다). zone = 순서의 칸마다 구역 번호 (없으면 한 구역) */
export function spreadBags(n: number, zone?: readonly number[], maxBags: number = C.bags.maxBags): number[] {
  // 구역이 이어진 구간 — 짧은 구간(뒤늦게 마무리하는 부품 몇 개)은 앞 구간에 붙인다
  const runs: number[] = []; const minRun = Math.max(1, Math.floor(C.bags.min / 2));
  for (let i = 0; i < n; ) { let j = i + 1; while (j < n && zone && zone[j] === zone[i]) j++; if (!zone) j = n; if (runs.length && j - i < minRun) runs[runs.length - 1]! += j - i; else runs.push(j - i); i = j; }
  if (runs.length > 1 && runs[0]! < minRun) { runs[1]! += runs[0]!; runs.shift(); }
  const cap = Math.max(1, Math.min(maxBags, C.bags.maxBags, TABLE_BAG_MAX + 1));
  for (let grow = 1; ; grow *= 1.3) {
    const target = clamp(n / C.bags.count, C.bags.min, C.bags.max) * grow; const out: number[] = []; let bag = 0;
    for (const len of runs) { const pieces = Math.max(1, Math.round(len / target)); for (let k = 0; k < len; k++) out.push(bag + Math.min(pieces - 1, Math.floor((k * pieces) / len))); bag += pieces; }
    if (bag <= cap) return out;
    if (grow > 1e3) return out.map((b) => Math.floor((b * cap) / bag)); // 구역이 상한보다 많다: 이웃 구역끼리 합친다
  }
}

/** 펼쳐 둔 모습을 보이는 시간 · 거기서 첫 조립 자리로 다가가는 시간 (프레임) */
const leadOf = (fps: number) => { const T = C.timing; const hold = Math.max(1, Math.round(T.leadSeconds * fps)), travel = Math.max(2, Math.round(T.focusSeconds * fps)); return { hold, travel, total: hold + travel }; };
/** 순서의 칸마다 구역 번호 (묶음을 나눌 때 읽는다) */
function zonesOf(model: SequenceInput['model'], groups?: NonNullable<SequenceInput['settings']>['groups']) { const ord = (groups?.length ? planGroups(model, groups)?.order : undefined) ?? guidedOrder(model, assemblyZones(model)); return { source: ord.source, at: new Map(ord.seq.map((p, i) => [p.inst.id, i] as const)), zone: ord.zone, n: ord.seq.length }; }
// 자연 길이는 방위와 상관없다 (끝 공개로 도는 시간은 고정) — 길이 Auto는 모델과 fps만 안다
const NATURAL_VIEW = { yawDeg: 0, elevationDeg: C.camera.elevationDeg, fill: C.camera.fill } as const;

/** 이 모델을 자연스러운 빠르기로 조립하는 데 드는 프레임 수 (길이 Auto가 읽는다) */
export function spreadNaturalFrames(input: Pick<SequenceInput, 'model' | 'fps' | 'targetIds' | 'settings' | 'timeScale'>): number {
  if (!input.model.instances.length) return 0;
  const nat = guidedNaturalFrames({ model: input.model, fps: input.fps, seed: 0, idPrefix: 'n', endView: NATURAL_VIEW, sideBuild: false, ...(input.settings?.groups ? { settings: { groups: input.settings.groups } } : {}), ...(input.timeScale !== undefined ? { timeScale: input.timeScale } : {}) });
  return nat ? nat + leadOf(input.fps).total : 0;
}

const union = (a: Bounds, b: Bounds | null): Bounds => (b ? { min: a.min.map((v, k) => Math.min(v, b.min[k]!)) as Vec3, max: a.max.map((v, k) => Math.max(v, b.max[k]!)) as Vec3 } : a);

export function spreadPlan(o: SequenceInput): AssemblySequence {
  const { model, fps } = o; const z = zonesOf(model, o.settings?.groups);
  if (!z.n || o.frames < 8) return emptySequence(z.source);
  // 짧은 장면: 펼쳐 둔 모습과 다가가는 시간을 길이의 leadShare까지만 쓴다
  const full = leadOf(fps); const k = Math.min(1, (C.timing.leadShare * o.frames) / full.total);
  const hold = Math.max(1, Math.round(full.hold * k)), travel = Math.max(2, Math.round(full.travel * k)), lead = hold + travel;
  const landscape = (() => { const [w, h] = String(o.aspect ?? '').split(':').map(Number); return !!w && !!h && w > h; })();
  const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
  // 세로 화면: 펼친 자리는 모델 뒤에 둔다 — 카메라가 모델을 따라갈 때 화면 앞쪽에 큰 부품이 깔리지 않고, 부품은 모델 뒤(화면 위쪽)에서 날아온다 (2026-12-25 "설명서처럼" 구도 그대로 · TBD). 가로 화면은 모델 옆
  const camAxis = tableSideOf(o.endView.yawDeg) * 90;
  const side = landscape ? tableSideOf(o.endView.yawDeg + 90) : tableSideOf(camAxis + 180);
  const yaw = landscape ? o.endView.yawDeg : camAxis + (wrap(o.endView.yawDeg - camAxis) < 0 ? -1 : 1) * C.camera.sideAngleDeg;
  // "설명서처럼"의 계획 (순서 · 박자 · 따라가는 카메라) — 덩어리는 옆에서 만들지 않는다 (부품은 모두 펼친 자리에서 온다). 첫 구도는 펼친 모습에서 돌아올 수 있는 방위 안에서 고른다
  const g = guidedPlan({ ...o, frames: o.frames - lead, sideBuild: false }, { lead: { view: { yawDeg: yaw, elevationDeg: C.camera.elevationDeg }, frames: travel }, maxShots: FOLLOW_SHOTS });
  if (!g.tracks.length) return emptySequence(g.source);
  // 묶음: 순서의 칸 → 묶음 번호. 트랙 하나는 첫 부품의 묶음에 둔다 (늘어나기만 한다 · 빈 번호 없이)
  const bags = spreadBags(z.n, z.zone); let bag = -1, top = -1; const bagStart: number[] = []; const bagEnd: number[] = [];
  const tracks: AnimationTrack[] = g.tracks.map((a, i) => {
    const b = bags[z.at.get(a.targetIds[0]!) ?? 0] ?? 0; if (b > top) { top = b; bag++; bagStart[bag] = a.startFrame + lead; } bagEnd[bag] = Math.max(bagEnd[bag] ?? 0, a.startFrame + a.durationFrames + lead);
    return createAnimationTrack({
      id: `${o.idPrefix}-s${i + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, order: 'bottom-up', easing: 'ease-in-out', spinDeg: 0, seed: o.seed,
      targetIds: [...a.targetIds], startFrame: a.startFrame + lead, durationFrames: a.durationFrames, ...(a.stagger !== undefined ? { stagger: a.stagger } : {}), ...(a.spotlight ? { spotlight: a.spotlight } : {}), start: { kind: 'table', side, bag: Math.max(0, bag) },
    });
  });
  const lastArrival = g.lastArrival + lead;
  if (lastArrival >= o.frames) return emptySequence(g.source);
  // ── 카메라: 펼쳐 둔 모습 전체(모델 + 펼친 자리) 2~3초 → 첫 조립 자리로 다가간다 → 따라가는 구도들 (./guided-follow — 설명서처럼과 같다) → 완성 모델 와이드
  const layout = tableLayoutOf(model, tracks); const modelBox: Bounds = { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 };
  const fill = Math.min(0.95, C.camera.fill * (o.closeCamera ? 1.05 : 1));
  const first: CameraShot = { frame: 0, box: union(modelBox, layout?.bounds ?? null), yawDeg: yaw, elevationDeg: C.camera.elevationDeg, fill, driftDeg: 0, travelFrames: travel };
  // (2026-12-25 주인 결정) 펼친 부품은 처음에만 보이고(leadSeconds), 그다음 카메라는 "설명서처럼"과 같은 거리 · 구도 · 속도로 조립 자리만 따라간다 — 펼친 자리를 계속 담으려고 물러나지 않는다 (부품은 제 자리에서 날아온다 · 화면 밖에서 들어와도 된다)
  const followShots: CameraShot[] = g.shots.map((s) => ({ ...s, frame: s.frame + lead }));
  const shots: CameraShot[] = [first, ...followShots];
  const shift = <T extends { startFrame: number }>(x: T): T => ({ ...x, startFrame: x.startFrame + lead });
  return {
    ...g, tracks, shots, compositions: shots.length, lastArrival,
    groups: g.groups.map((x) => ({ ...shift(x), endFrame: x.endFrame + lead })), beats: g.beats.map(shift), turns: (g.turns ?? []).map((t) => ({ ...t, frame: t.frame + lead })),
    ...(g.zones ? { zones: g.zones.map((x) => ({ ...shift(x), endFrame: x.endFrame + lead })) } : {}),
    naturalFrames: (g.naturalFrames ?? 0) + full.total,
    ...(layout ? { explodedBounds: { min: [...layout.bounds.min] as [number, number, number], max: [...layout.bounds.max] as [number, number, number] } } : {}),
  };
}
