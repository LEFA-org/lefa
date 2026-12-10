// 서브모델별 조립 방향 (슬라이스 W2-C · 계획 항목 10의 화면): 템플릿 Build 줄과 Fine-tune Model 탭이 같은 목록을 같은 상태로 보이고 고친다.
// 순수 — 읽기(buildDirectionsOf)와 고치기(OpResult)만. 실제 편집은 motion-edit의 setSubmodelDirection · updateAnimation과 같은 규칙이고, 그려지는 것은 evaluate의 unitDir (미리보기 · 내보내기 같은 값)
// 대상(BuildTarget) = 장면 · 트랙 한 쌍. Template은 조립 트랙 전부, Fine-tune은 고른 트랙 하나
import { assemblyMotionOf, submodelFlightProgress, type ModelInfo } from './evaluate';
import { submodelChoices } from './director';
import { setSubmodelDirection, updateAnimation } from './motion-edit';
import type { OpError, OpResult } from './ops';
import { ANIMATION_DIRECTIONS, sortedScenes, type AnimationDirection, type AnimationTrack, type ProjectSnapshot } from './schema';

export type BuildTarget = { sceneId: string; trackId: string };
export type SubmodelRow = { id: number; key: string; name: string | null; parts: number; direction: AnimationDirection | null };
export type BuildDirections = {
  /** 트랙 방향 (덮어쓰지 않은 서브모델이 오는 쪽) */
  trackDirection: AnimationDirection;
  /** "Auto": 템플릿이 정하는 방향 — 서브모델이 둘 이상이면 바깥, 아니면 위 (assemblyMotionOf) */
  autoDirection: AnimationDirection;
  rows: SubmodelRow[];
  /** 덮어쓴 서브모델 수 (이 모델에 있는 것만) */
  set: number;
  /** 이 모델에 없는 서브모델의 덮어쓰기 (모델 버전을 바꾼 뒤 — 바꾸기가 지우고 알린다) */
  stale: number;
};

/** 목록의 숫자. TBD — 사람이 정하지 않은 임시값 (디자인 ED24: 8개를 넘으면 검색창, 6줄 뒤부터 스크롤) */
export const SUBMODEL_LIST_CONFIG = { searchAbove: 8, visibleRows: 6 } as const;

export const DIRECTION_ORDER = ANIMATION_DIRECTIONS;

/** Template 모드의 대상: 조립 트랙 전부 (장면 순서). 모델이 서브모델 단위가 아니어도 방향은 서브모델마다 정해진다 (evaluate unitDir) */
export function buildTargetsOf(s: ProjectSnapshot): BuildTarget[] {
  return sortedScenes(s.scenes).flatMap((sc) => (sc.kind === 'model' ? sc.animationTracks.filter((a) => a.kind === 'assemble').map((a) => ({ sceneId: sc.id, trackId: a.id })) : []));
}

const trackOf = (s: ProjectSnapshot, t: BuildTarget): AnimationTrack | null => s.scenes.find((x) => x.id === t.sceneId)?.animationTracks.find((a) => a.id === t.trackId) ?? null;

/** 목록 · 트랙 방향 읽기 (대상 중 첫 트랙 기준). 서브모델이 둘보다 적거나 대상이 없으면 null */
export function buildDirectionsOf(s: ProjectSnapshot, targets: readonly BuildTarget[], model: Pick<ModelInfo, 'instances' | 'submodels'>): BuildDirections | null {
  const a = targets.map((t) => trackOf(s, t)).find((x): x is AnimationTrack => !!x);
  const choices = submodelChoices(model);
  if (!a || choices.length < 2) return null;
  const rows = choices.map((c) => ({ ...c, direction: a.directions?.[c.key] ?? null }));
  const keys = new Set(choices.map((c) => c.key));
  return {
    trackDirection: a.direction, autoDirection: assemblyMotionOf(model).direction, rows,
    set: rows.filter((r) => r.direction).length, stale: Object.keys(a.directions ?? {}).filter((k) => !keys.has(k)).length,
  };
}

/** 대상 트랙마다 고친다 (하나라도 안 되면 아무것도 바꾸지 않고 그 이유) */
function mapTracks(s: ProjectSnapshot, targets: readonly BuildTarget[], f: (s: ProjectSnapshot, t: BuildTarget) => { ok: true; tracks: AnimationTrack[] } | { ok: false; reason: OpError }): OpResult {
  let next = s;
  for (const t of targets) {
    const r = f(next, t);
    if (!r.ok) return { ok: false, reason: r.reason };
    next = { ...next, scenes: next.scenes.map((sc) => (sc.id === t.sceneId ? { ...sc, animationTracks: r.tracks } : sc)) };
  }
  return { ok: true, snapshot: next };
}

/** 서브모델 하나의 방향 (null = 덮어쓰기 지우기 → 트랙 방향) */
export function setSubmodelDirectionIn(s: ProjectSnapshot, targets: readonly BuildTarget[], submodel: number, direction: AnimationDirection | null): OpResult {
  return mapTracks(s, targets, (x, t) => { const r = setSubmodelDirection(x, t.sceneId, t.trackId, submodel, direction); return r.ok ? { ok: true, tracks: r.value } : r; });
}

/** "Reset all": 덮어쓰기를 전부 지운다 (트랙 방향은 그대로). 덮어쓴 것이 없으면 그대로 */
export function resetSubmodelDirectionsIn(s: ProjectSnapshot, targets: readonly BuildTarget[]): OpResult {
  return mapTracks(s, targets, (x, t) => {
    const sc = x.scenes.find((y) => y.id === t.sceneId); const a = sc?.animationTracks.find((y) => y.id === t.trackId);
    if (!sc || !a) return { ok: false, reason: 'not-found' };
    if (!a.directions) return { ok: true, tracks: sc.animationTracks };
    if (a.locked) return { ok: false, reason: 'locked' };
    const next: AnimationTrack = { ...a }; delete next.directions;
    return { ok: true, tracks: sc.animationTracks.map((y) => (y === a ? next : y)) };
  });
}

/** 트랙 방향 ("Each submodel flies in from…"): null = Auto (템플릿이 정하는 방향). 덮어쓴 서브모델은 그대로 남는다 */
export function setBuildDirectionIn(s: ProjectSnapshot, targets: readonly BuildTarget[], direction: AnimationDirection | null, auto: AnimationDirection): OpResult {
  return mapTracks(s, targets, (x, t) => { const r = updateAnimation(x, t.sceneId, t.trackId, { direction: direction ?? auto }); return r.ok ? { ok: true, tracks: r.value } : r; });
}

/** 그 서브모델이 날아오는 중인 프레임 (프로젝트 전체 프레임) — 방향을 바꾼 뒤 미리보기를 옮기는 자리. 서브모델 단위 조립이 아니면 트랙 가운데 */
export function buildFlightFrame(s: ProjectSnapshot, target: BuildTarget, submodel: number | null, model: ModelInfo | null): number | null {
  const sc = s.scenes.find((x) => x.id === target.sceneId); const a = trackOf(s, target);
  if (!sc || !a) return null;
  const p = model && submodel !== null ? submodelFlightProgress(model, a, submodel) : null;
  return sc.startFrame + a.startFrame + Math.round((p ?? 0.5) * Math.max(0, a.durationFrames - 1));
}
