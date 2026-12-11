// 모델 투어 Tour 묶음 (템플릿 통합 B · 설계 D11 TPL03 · TPL03b · TPLM02): 배치(Auto · Compact · Walk) · 클로즈업 수(1~3) · 어디를 클로즈업할지 · "Start with a close-up".
// 순수 — Make it yours(웹)와 테스트가 같이 쓴다. 장면은 언제나 같은 템플릿 엔진(applyTemplate → planShots → compileScenes)이 만든다:
//  - 배치 · 첫 컷 · 계획보다 많은 클로즈업 = 투어를 같은 템플릿으로 다시 만든다 (글자 · 음악 · 자산 · 스타일 · 정면 · 길이 · 고른 칸은 그대로 — previewTemplateSwitchStyled)
//  - 클로즈업 줄이기 · 다시 늘리기 = 그 칸의 장면만 끄고 켠다 (setSpotOn — 다른 장면 · 카메라 편집은 그대로), 어디를 = 그 장면의 카메라만 (swapSpot)
// 고른 것은 예전 그대로 direction.poi (칸마다 {targetIds, name})에 남는다. 사람이 고른 배치만 선택 필드 direction.tourLayout (없으면 Auto)
import { DIRECTOR_CONFIG, TOUR_CONFIG } from '../media-direction-config';
import {
  autoTourLayout, clampCloseUps, detailSlots, focusOptions, groupKey, pickSpots, planTourOf, setSpotOn, swapSpot, tourCloseUpsFit, tourSpots,
  type DetailGroup, type ModelFacts, type SpotSlot, type TourLayout, type TourOptions,
} from './director';
import type { DirectorSpot } from './director-data';
import type { ModelInfo } from './evaluate';
import { createScene, type OpResult } from './ops';
import { sortedScenes, type ProjectSnapshot, type Scene } from './schema';
import { previewTemplateSwitchStyled } from './style';
import { resolveTemplateSlug } from './template-aliases';

/** 모델 투어인가 (옛 Detail Shorts · Gallery Walk 프로젝트도 — 별칭) */
export const isTour = (s: Pick<ProjectSnapshot, 'templateSlug'>) => resolveTemplateSlug(s.templateSlug) === 'hero-reveal';

/** 클로즈업 한 줄: 영상에 있는 칸만 (끈 칸은 클로즈업 수를 늘리면 돌아온다) */
export type TourSlot = { spot: number; sceneId: string; chosen: NonNullable<DirectorSpot>; group: DetailGroup | null;
  /** Auto 고르기(tourSpots)의 같은 순번과 같다 — 화면 "auto", 아니면 "yours" */
  auto: boolean };
export type TourState = {
  /**
   * 지금 계획의 배치 (계획이 없으면 Auto가 고를 것) · 사람이 고른 것인지 · Auto가 고를 것.
   * layoutStale = 고르지 않았는데 계획이 지금 Auto와 다르다 (예전 레시피로 만든 것 · 모델 버전을 바꿔 Auto가 달라진 것) — 화면은 "Made as …"로 말한다
   */
  layout: TourLayout; layoutSet: boolean; autoLayout: TourLayout; layoutStale: boolean;
  /** 지금 클로즈업 수 (영상에 있는 칸) · 스테퍼의 끝 (후보 묶음 수 · 영상 길이에 들어가는 수까지 — 모델을 모르면 길이만) · 끝이 영상 길이 때문인지 */
  closeUps: number; max: number; shortVideo: boolean;
  closeFirst: boolean;
  slots: TourSlot[];
  /** 사람이 고른 칸 수 ("2 set by you") · 모두 Auto인지 (Reset to auto를 흐리게) */
  setByYou: number; isAuto: boolean;
};

const onSlots = (s: ProjectSnapshot): SpotSlot[] => detailSlots(s).filter((x) => x.on && !!x.chosen).sort((a, b) => a.spot - b.spot);

/** Tour 묶음의 지금 값. facts가 없으면(모델을 읽는 중 · 사진만) 칸은 auto로 보고 끝은 TOUR_CONFIG */
export function tourState(s: ProjectSnapshot, facts: ModelFacts | null): TourState {
  const plan = planTourOf(s); const autoLayout = autoTourLayout(facts);
  const stored = s.direction?.tourLayout;
  const on = onSlots(s);
  const autoList = tourSpots(facts, TOUR_CONFIG.closeUps.max);
  const slots = on.map((x, i): TourSlot => {
    const key = groupKey(x.chosen!.targetIds);
    return { spot: x.spot, sceneId: x.sceneId, chosen: x.chosen!, group: facts?.groups.find((g) => g.key === key) ?? null, auto: !facts || autoList[i]?.targetIds.join(',') === key };
  });
  const layout = stored ?? plan?.layout ?? autoLayout; const closeFirst = plan?.closeFirst ?? false;
  const fit = tourCloseUpsFit(layout, closeFirst, s.durationFrames / s.fps, s.fps);
  const max = Math.min(fit, facts ? facts.groups.length : TOUR_CONFIG.closeUps.max);
  const autoCount = facts ? pickSpots(facts, TOUR_CONFIG.closeUps.auto).length : TOUR_CONFIG.closeUps.auto;
  const setByYou = slots.filter((x) => !x.auto).length;
  const layoutStale = !stored && layout !== autoLayout;
  return { layout, layoutSet: !!stored, autoLayout, layoutStale, closeUps: on.length, max, shortVideo: fit < TOUR_CONFIG.closeUps.max && fit < (facts?.groups.length ?? Infinity), closeFirst, slots, setByYou,
    isAuto: !stored && !layoutStale && !closeFirst && setByYou === 0 && on.length === autoCount };
}

/** 투어를 다시 만들 때 필요한 것: 모델 정보 (디테일 상자 · 서브모델) · 실제 단계가 있는지 */
export type TourContext = { model: ModelInfo | null; hasBuildSteps?: boolean };
/** Tour 편집의 결과: cameraReset = 다시 만들면서 사람이 고친 카메라 시점이 Auto로 돌아갔다 (컷 구조가 바뀌었다 — 화면이 토스트로 말한다) */
export type TourResult = OpResult & { cameraReset?: boolean };

/** 같은 템플릿(모델 투어)으로 다시 만든다: tour · spots대로, 배치 선택(choice — undefined면 지금 것 그대로, null이면 Auto)은 direction.tourLayout에 */
function rebuild(s: ProjectSnapshot, c: TourContext, tour: Required<TourOptions>, spots: DirectorSpot[] | undefined, choice?: TourLayout | null): TourResult {
  if (!c.model) return { ok: false, reason: 'not-found' };
  const r = previewTemplateSwitchStyled(s, 'hero-reveal', { model: c.model, ...(c.hasBuildSteps !== undefined ? { hasBuildSteps: c.hasBuildSteps } : {}), tour, ...(spots ? { spots } : {}) });
  const want = choice === undefined ? s.direction?.tourLayout : choice;
  const direction = { ...(r.snapshot.direction ?? { frontYawDeg: null }) }; delete direction.tourLayout;
  if (want) direction.tourLayout = want;
  return { ok: true, snapshot: { ...r.snapshot, direction }, ...(r.reset.includes('camera-path') ? { cameraReset: true } : {}) };
}
/** 지금 칸에 고른 것 (영상에 있는 칸 먼저, 끈 칸은 그 뒤 — 다시 만들 때 그대로 앞 칸에 둔다) */
const keepOf = (s: ProjectSnapshot): DirectorSpot[] => {
  const all = detailSlots(s).sort((a, b) => a.spot - b.spot);
  return [...all.filter((x) => x.on), ...all.filter((x) => !x.on)].map((x) => x.chosen).filter((x): x is NonNullable<DirectorSpot> => !!x);
};

/** Layout: null = Auto (모델로 고른다, 고른 표시를 지운다). 같은 배치로 바꾸면 표시만 바꾼다 (장면은 그대로) */
export function setTourLayout(s: ProjectSnapshot, layout: TourLayout | null, facts: ModelFacts | null, c: TourContext): TourResult {
  const st = tourState(s, facts); const next = layout ?? st.autoLayout;
  if (next === st.layout) {
    if ((layout ?? undefined) === s.direction?.tourLayout) return { ok: true, snapshot: s };
    const direction = { ...(s.direction ?? { frontYawDeg: null }) }; delete direction.tourLayout;
    if (layout) direction.tourLayout = layout;
    return { ok: true, snapshot: { ...s, direction } };
  }
  const n = st.closeUps || TOUR_CONFIG.closeUps.auto;
  return rebuild(s, c, { layout: next, closeUps: n, closeFirst: st.closeFirst }, facts ? tourSpots(facts, n, keepOf(s)) : undefined, layout);
}

/**
 * Close-ups 스테퍼 (1 … max): 줄이면 뒤 칸의 장면을 끈다 (시간은 이웃 장면이 — 다른 장면 · 카메라 편집은 그대로). 늘리면 끈 칸을 다시 켜고,
 * 계획의 칸보다 많으면 투어를 클로즈업 n개로 다시 만든다 (고른 칸은 앞에 그대로, 새 칸은 Auto 고르기)
 */
export function setCloseUps(s: ProjectSnapshot, n: number, facts: ModelFacts | null, c: TourContext): TourResult {
  if (!facts) return { ok: false, reason: 'not-found' };
  const st = tourState(s, facts); const want = Math.max(TOUR_CONFIG.closeUps.min, Math.min(st.max, clampCloseUps(n)));
  if (!st.max || want === st.closeUps) return { ok: true, snapshot: s }; // 고를 묶음이 없으면 전체 모델 투어 그대로
  const on = onSlots(s);
  let x = s;
  if (want < on.length) {
    for (const sl of on.slice(want).reverse()) { const r = setSpotOn(x, sl.spot, false, facts); if (!r.ok) return r; x = r.snapshot; }
    return { ok: true, snapshot: x };
  }
  // 끈 칸 다시 켜기 (낮은 칸부터) — 고른 묶음이 아직 후보이고 다른 칸과 겹치지 않을 때만
  const used = new Set(on.map((y) => groupKey(y.chosen!.targetIds))); let count = on.length;
  for (const sl of detailSlots(s).filter((y) => !y.on).sort((a, b) => a.spot - b.spot)) {
    if (count >= want) break;
    const key = sl.chosen ? groupKey(sl.chosen.targetIds) : null;
    if (!key || used.has(key) || !facts.groups.some((g) => g.key === key)) continue;
    const r = setSpotOn(x, sl.spot, true, facts); if (!r.ok) continue;
    x = r.snapshot; used.add(key); count++;
  }
  if (count >= want) return { ok: true, snapshot: x };
  return rebuild(s, c, { layout: st.layout, closeUps: want, closeFirst: st.closeFirst }, tourSpots(facts, want, keepOf(s)));
}

/** "Start with a close-up": 켜면 첫 컷이 클로즈업 1, 끄면 전체 모델부터 (투어를 다시 만든다 — 고른 칸 · 수 · 배치는 그대로) */
export function setCloseFirst(s: ProjectSnapshot, on: boolean, facts: ModelFacts | null, c: TourContext): TourResult {
  const st = tourState(s, facts); if (st.closeFirst === on) return { ok: true, snapshot: s };
  const n = st.closeUps || TOUR_CONFIG.closeUps.auto;
  return rebuild(s, c, { layout: st.layout, closeUps: n, closeFirst: on }, facts ? tourSpots(facts, n, keepOf(s)) : undefined);
}

/** Reset to auto: 배치 Auto · 클로즈업 수 · 어디를 모두 Auto 고르기 · 영웅 컷부터 (투어를 처음처럼 다시 만든다) */
export function resetTour(s: ProjectSnapshot, facts: ModelFacts | null, c: TourContext): TourResult {
  return rebuild(s, c, { layout: autoTourLayout(facts), closeUps: TOUR_CONFIG.closeUps.auto, closeFirst: false }, undefined, null);
}

/**
 * 클로즈업 한 칸을 고른다 (팝오버 · 폰 시트의 칸 하나): 다른 칸이 쓰는 묶음이면 두 칸을 맞바꾼다 (같은 묶음이 두 번 나오지 않게). 그 칸 장면의 카메라 · 이름만 바뀐다 (swapSpot)
 */
export function pickCloseUp(s: ProjectSnapshot, spot: number, key: string, facts: ModelFacts | null): OpResult {
  const on = onSlots(s); const me = on.find((x) => x.spot === spot); if (!me || !facts) return { ok: false, reason: 'not-found' };
  const other = on.find((x) => x.spot !== spot && groupKey(x.chosen!.targetIds) === key);
  const mine = groupKey(me.chosen!.targetIds);
  const r = swapSpot(s, spot, key, facts); if (!r.ok || !other) return r;
  const r2 = swapSpot(r.snapshot, other.spot, mine, facts); if (!r2.ok) return r2;
  // 맞바꾼 두 컷에서 사람이 고른 시점이 떠난 묶음을 보면 그 시점은 쓸 수 없다 (같은 디테일이 영상에 두 번 나오지 않게 — 그 컷은 Auto, "Needs a look")
  return { ok: true, snapshot: markMoved(markMoved(r2.snapshot, me.sceneId, mine), other.sceneId, key) };
}
/** 그 장면의 카메라 경로 · 시점이 key 묶음을 보면 gone (camera-path steerTrack이 Auto로 돌리고 이유를 말한다) */
function markMoved(s: ProjectSnapshot, sceneId: string, key: string): ProjectSnapshot {
  let changed = false;
  const scenes = s.scenes.map((sc) => {
    const path = sc.id === sceneId ? sc.cameraTrack.options.path : undefined; if (!path) return sc;
    const view = <V extends { detail?: { focus: { targetIds: string[] }; gone?: true } } | null | undefined>(v: V): V =>
      (v?.detail && !v.detail.gone && groupKey(v.detail.focus.targetIds) === key ? { ...v, detail: { ...v.detail, gone: true as const } } : v);
    const to = path.to?.kind === 'spot' && !path.to.gone && groupKey(path.to.focus.targetIds) === key ? { ...path.to, gone: true as const } : path.to;
    const next = { ...path, ...(path.to !== undefined ? { to } : {}), ...(path.start !== undefined ? { start: view(path.start) } : {}), ...(path.end !== undefined ? { end: view(path.end) } : {}) };
    if (next.to === path.to && next.start === path.start && next.end === path.end) return sc;
    changed = true;
    return { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, path: next } } };
  });
  return changed ? { ...s, scenes } : s;
}
/** "Use the auto pick": 그 칸을 Auto 고르기의 같은 순번 묶음으로 */
export function autoCloseUp(s: ProjectSnapshot, spot: number, facts: ModelFacts | null): OpResult {
  const i = onSlots(s).findIndex((x) => x.spot === spot); const want = tourSpots(facts, TOUR_CONFIG.closeUps.max)[i];
  if (i < 0 || !want) return { ok: false, reason: 'not-found' };
  return pickCloseUp(s, spot, groupKey(want.targetIds), facts);
}

/**
 * 후보 그림용 스냅샷 (팝오버 · 폰 시트의 썸네일 — 미리보기 · 내보내기와 같은 그리기): 후보 묶음마다 그 묶음을 보는 클로즈업 장면 하나(id probe-<n>, 1초).
 * 글자 없이, 첫 모델 장면의 배경 · 조명으로, 1:1. 모델 장면이 없으면 null
 */
export function closeUpProbe(s: ProjectSnapshot, facts: ModelFacts): ProjectSnapshot | null {
  const model = sortedScenes(s.scenes).find((x) => x.kind === 'model' && x.assetRefs[0]); if (!model) return null;
  const F = DIRECTOR_CONFIG.focus; const dur = s.fps;
  const shot = { camera: { motion: 'focus' as const, yaw: 'spot' as const, yawDeltaDeg: F.minDeg, push: F.push, elevationDeg: F.elevationDeg } };
  const scenes: Scene[] = facts.groups.map((g, i) => createScene({
    id: probeId(g.key, facts), name: g.name ?? `Detail ${i + 1}`, order: i, startFrame: i * dur, durationFrames: dur, kind: 'model', assetRefs: [model.assetRefs[0]!], environment: model.environment,
    cameraTrack: { preset: 'focus', options: focusOptions(facts, g, shot, '1:1', dur, s.direction?.frontYawDeg ?? null), keyframes: [] },
  }));
  return { ...s, aspect: '1:1', durationFrames: Math.max(1, scenes.length) * dur, scenes, tracks: [] };
}
/** 후보 그림 장면의 id (closeUpProbe) */
export const probeId = (key: string, facts: Pick<ModelFacts, 'groups'>) => `probe-${facts.groups.findIndex((g) => g.key === key) + 1}`;
