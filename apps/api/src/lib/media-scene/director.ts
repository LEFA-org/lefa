// 디렉터 (계획 3.2 · 문서 5장 레시피 · 7장 컷 계획): 모델 사실(facts) → 샷 계획(planShots) → 장면(compilePlan). 순수 — 서버(처음 모습)와 웹(Quick Create)이 같이 쓴다.
// 규칙 기반이다 (AI 없음). 사실은 검증된 값만: 모델 상자 · 부품 수 · 실제 조립 단계 · parts.json의 서브모델 · 색 · analysis.json 가시성. 없으면 null이고 지어내지 않는다.
//  - 디테일(관심 영역)은 서브모델(없으면 조립 단계) 묶음에 점수를 매겨 2~3개를 서로 떨어지게 고른다. 묶음이 없으면 디테일 컷을 빼고 전체 → 실루엣 → 반대쪽 → 엔딩으로
//  - 컷마다 목적(intent) 하나 · 카메라 움직임 하나 · 하드 컷. 디테일 컷에는 글자를 올리지 않는다 (문서 2장)
//  - 조립 소개(C)는 실제 단계가 있을 때만 — 순서를 만들지 않는다. 기능 시연(B)은 관절 데이터가 없어 작품 공개(A)로 대신한다
//  - 계획은 direction.shots, 고른 디테일은 direction.poi로 스냅샷에 남는다 — 장면은 늘 그렇듯 고칠 수 있고, 디테일 켜기 · 끄기 · 바꾸기는 그 장면만 다시 만든다
import { CHECK_CONFIG, DIRECTION_CONFIG, DIRECTOR_CONFIG, ENDING_CONFIG, TOUR_CONFIG } from '../media-direction-config';
import { capMood, protectInfo, protectLast } from './ending';
import { boundsSphere, cameraAt, cameraPresetKeyframes, length, sub } from './camera';
import { heroAzimuth, normalizeYaw } from './direction';
import { turntableOptions } from './turntable';
import type { DirectorShot, DirectorSpot, ShotBinding, ShotCheck, ShotIntent, ShotMotion, ShotSlot, ShotYaw } from './director-data';
import { assemblyMotionOf, submodelsInUse, type ModelInfo, type ModelInstanceInfo } from './evaluate';
import { createAnimationTrack, createScene, setSceneDuration, uniqueId, type OpResult } from './ops';
import {
  DEFAULT_CAMERA_OPTIONS, layoutScenes, minSceneFrames, secondsToFrames, sortedScenes,
  type AnimationTrack, type Bounds, type CameraPose, type CameraPresetOptions, type Keyframe, type MediaAspect, type MediaBackground, type ProjectSnapshot, type Scene, type Vec3,
} from './schema';


// ── 모델 사실 ──
/** 디테일 후보 하나: 서브모델 또는 조립 단계의 부품 묶음 */
export type DetailGroup = {
  /** 장면 · 애니메이션 targetIds와 같은 꼴: ['submodel:<n>'] · ['step:<n>'] · 한 단계가 여러 곳에 부품을 놓으면 그 한 곳의 인스턴스 id들 */
  targetIds: string[];
  /** targetIds를 이은 것 (고르기 · 바꾸기의 열쇠) */
  key: string; kind: 'submodel' | 'step';
  /** 서브모델 이름을 다듬은 것. 단계 · 이름 없는 서브모델은 null (화면은 "Detail 1") */
  name: string | null;
  count: number;
  /** 부품 원점의 상자 + 여유 (mm) */
  box: Bounds; center: Vec3;
  score: number; scores: { outer: number; height: number; contrast: number; density: number };
};
export type ModelFacts = {
  bounds: Bounds;
  partCount: number | null;
  /** 실제 조립 단계가 둘 이상 (지어낸 순서가 아니다) */
  hasSteps: boolean;
  /** 조립 단계 (오름차순, 인스턴스에 있는 것만) */
  steps: number[];
  /** 디테일 후보 (점수 높은 순) · 어디서 묶었는지 */
  groups: DetailGroup[]; source: 'submodel' | 'step' | 'none';
  /** 조립 장면의 단위 · 방향 기본값 (evaluate assemblyMotionOf — 서브모델이 둘 이상이면 서브모델 단위 · 바깥쪽) */
  assembly: Pick<AnimationTrack, 'unit' | 'direction'>;
};

const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const diag = (b: Bounds) => length(sub(b.max, b.min));
function rgbOf(hex: string | undefined): Vec3 | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : null;
}
/** 가장 많이 쓴 색 코드 */
function dominant(list: ModelInstanceInfo[]): number | null {
  const n = new Map<number, number>();
  for (const i of list) if (typeof i.color === 'number') n.set(i.color, (n.get(i.color) ?? 0) + 1);
  let best: number | null = null, most = 0;
  for (const [c, k] of n) if (k > most || (k === most && best !== null && c < best)) { best = c; most = k; }
  return best;
}

/**
 * 서브모델 이름 → 사람이 읽는 이름: 확장자 · 모든 이름이 같이 가진 머리("10267 - ")를 떼고, 낱말 사이 '-' · '_'를 띄어 쓴다.
 * 남는 것이 없거나 모델 전체 이름(main)이면 null
 */
export function spotName(raw: string, all: readonly string[] = []): string | null {
  let s = raw.replace(/\.(ldr|dat|mpd|io)$/i, '').trim();
  const head = /^(.{1,40}?)\s+-\s+/.exec(s)?.[1];
  if (head && all.filter((x) => x.startsWith(`${head} - `)).length > all.length / 2) s = s.slice(s.indexOf(' - ') + 3);
  s = s.replace(/(?<=\p{L})[-_](?=\p{L})/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!s || /^main$/i.test(s)) return null;
  return (s[0]!.toUpperCase() + s.slice(1)).slice(0, 120);
}

/**
 * 부품이 든 서브모델과 사람이 읽는 이름 (spotName — 머리 "10267 - " · 확장자를 뗀 것, 이름이 없거나 main이면 null → 화면은 "Sub-model n").
 * key = 대상 · 서브모델별 방향(AnimationTrack.directions)의 열쇠. parts = 바로 가진 부품 수 (중첩된 서브모델은 따로 — evaluate submodelsInUse)
 */
export function submodelChoices(model: Pick<ModelInfo, 'instances' | 'submodels'>): { id: number; key: string; name: string | null; parts: number }[] {
  const all = (model.submodels ?? []).map((x) => x.name);
  const nameOf = new Map((model.submodels ?? []).map((x) => [x.id, x.name]));
  const count = new Map<number, number>();
  for (const i of model.instances) if (typeof i.submodel === 'number') count.set(i.submodel, (count.get(i.submodel) ?? 0) + 1);
  return submodelsInUse(model).map((id) => ({ id, key: `submodel:${id}`, name: spotName(nameOf.get(id) ?? '', all), parts: count.get(id) ?? 0 }));
}

export const groupKey = (targetIds: readonly string[]) => targetIds.join(',');
/** 한 단계의 부품을 서로 가까운 것끼리 (원점 사이 gap 안이면 같은 곳) — 바퀴 넷처럼 여러 곳에 놓은 단계는 곳마다 하나 */
function clusters(list: ModelInstanceInfo[], gap: number): ModelInstanceInfo[][] {
  const ps = list.map(posOf); const up = list.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const pa = ps[a], pb = ps[b]; if (pa && pb && length(sub(pa, pb)) <= gap) up[root(a)] = root(b);
  }
  const by = new Map<number, ModelInstanceInfo[]>();
  list.forEach((x, i) => { const r = root(i); const l = by.get(r); if (l) l.push(x); else by.set(r, [x]); });
  return [...by.values()];
}

/** 부품 묶음 → 디테일 후보 (점수까지). 모델의 크기 · 주된 색 · 밀도에 견준다 */
function groupsOf(model: ModelInfo, kind: 'submodel' | 'step', modelDominant: Vec3 | null): DetailGroup[] {
  const C = DIRECTOR_CONFIG; const b = model.bounds; const total = model.instances.length;
  const by = new Map<number, ModelInstanceInfo[]>();
  for (const i of model.instances) {
    const k = kind === 'submodel' ? i.submodel : i.step;
    if (typeof k !== 'number') continue;
    const l = by.get(k); if (l) l.push(i); else by.set(k, [i]);
  }
  const buckets: { k: number; ids: string[]; list: ModelInstanceInfo[] }[] = [];
  for (const [k, list] of by) {
    const parts = kind === 'step' && list.length > 1 ? clusters(list, diag(b) * C.clusterGap) : [list];
    for (const l of parts) buckets.push({ k, list: l, ids: parts.length === 1 ? [`${kind}:${k}`] : l.map((i) => i.id) });
  }
  const names = (model.submodels ?? []).map((x) => x.name);
  const nameOf = new Map((model.submodels ?? []).map((x) => [x.id, x.name]));
  const size = sub(b.max, b.min); const mc = boundsSphere(b).center;
  const modelVol = Math.max(1, size[0] * size[1] * size[2]);
  const horiz = Math.max(1e-6, Math.hypot(size[0], size[2]) / 2);
  const colors = new Map((model.colors ?? []).map((c) => [c.code, c]));
  const out: DetailGroup[] = [];
  for (const { k, list, ids } of buckets) {
    const ps = list.map(posOf).filter((p): p is Vec3 => !!p);
    if (list.length < C.candidate.minParts || list.length > total * C.candidate.maxShare || !ps.length) continue;
    const span = Math.hypot(...[0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!)) - Math.min(...ps.map((p) => p[a]!))));
    const pad = Math.min(C.groupPadMm, diag(b) * C.padFraction, Math.max(C.groupPadMinMm, span * C.groupPadShare));
    const box: Bounds = {
      min: [0, 1, 2].map((a) => Math.min(...ps.map((p) => p[a]!)) - pad) as Vec3,
      max: [0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!)) + pad) as Vec3,
    };
    if (diag(box) > diag(b) * C.candidate.maxSize) continue;
    const center = boundsSphere(box).center;
    const vis = model.visibility ? list.map((i) => model.visibility![i.id]).filter((v): v is number => typeof v === 'number') : [];
    const outer = vis.length ? vis.reduce((s, v) => s + v, 0) / vis.length : clamp01(Math.hypot(center[0] - mc[0], center[2] - mc[2]) / horiz);
    if (vis.length && outer < C.candidate.minVisibility) continue; // 밖에서 거의 안 보이는 묶음 (집 안의 가구 같은 것)
    const height = clamp01(Math.abs(center[1] - mc[1]) / Math.max(1e-6, size[1] / 2));
    const own = dominant(list); const a = own === null ? null : rgbOf(colors.get(own)?.rgb);
    const contrast = a && modelDominant ? clamp01(length(sub(a, modelDominant)) / 441.68) : 0;
    const gs = sub(box.max, box.min); const r = (list.length / Math.max(1, gs[0] * gs[1] * gs[2])) / (total / modelVol);
    const density = clamp01(r / (1 + r));
    const w = C.weights;
    const score = w.outer * outer + w.height * height + w.contrast * contrast + w.density * density;
    out.push({ targetIds: ids, key: groupKey(ids), kind, name: kind === 'submodel' ? spotName(nameOf.get(k) ?? '', names) : null, count: list.length, box, center, score, scores: { outer, height, contrast, density } });
  }
  return out.sort((x, y) => y.score - x.score || (x.key < y.key ? -1 : 1));
}

/**
 * 모델 사실: ModelInfo(parts.json · analysis.json을 modelInfoOf로 읽은 것)에서. 모델이 없으면 null.
 * 디테일 묶음은 서브모델이 먼저(후보가 둘 이상일 때), 아니면 조립 단계, 그것도 없으면 서브모델 하나 · 없음
 */
export function modelFacts(model: ModelInfo | null | undefined, o: { partCount?: number | null } = {}): ModelFacts | null {
  if (!model) return null;
  // 모델 정보마다 한 번 (템플릿 바꾸기 · 썸네일이 같은 모델로 여러 번 만든다 — 모델 정보는 바뀌지 않는다, evaluate의 캐시와 같다)
  let f = factsCache.get(model); if (!f) { f = computeFacts(model); factsCache.set(model, f); }
  return { bounds: f.bounds, partCount: o.partCount ?? (model.instances.length || null), hasSteps: f.hasSteps, steps: f.steps, groups: f.groups, source: f.source, assembly: f.assembly };
}
const factsCache = new WeakMap<ModelInfo, Omit<ModelFacts, 'partCount'>>();
function computeFacts(model: ModelInfo): Omit<ModelFacts, 'partCount'> {
  const steps = [...new Set(model.instances.map((i) => i.step).filter((s): s is number => typeof s === 'number'))].sort((a, b) => a - b);
  const md = dominant(model.instances); const mrgb = md === null ? null : rgbOf(model.colors?.find((c) => c.code === md)?.rgb);
  const subs = groupsOf(model, 'submodel', mrgb);
  const byStep = subs.length >= 2 ? [] : groupsOf(model, 'step', mrgb);
  const [groups, source] = subs.length >= 2 ? [subs, 'submodel' as const] : byStep.length ? [byStep, 'step' as const] : subs.length ? [subs, 'submodel' as const] : [[], 'none' as const];
  return { bounds: model.bounds, hasSteps: steps.length >= 2, steps, groups, source, assembly: assemblyMotionOf(model) };
}

/** 점수 높은 것부터, 이미 고른 것과 충분히 떨어진 것만 n개까지 */
export function pickSpots(facts: Pick<ModelFacts, 'bounds' | 'groups'> | null, n: number): DetailGroup[] {
  if (!facts) return [];
  const min = diag(facts.bounds) * DIRECTOR_CONFIG.minSeparation; const out: DetailGroup[] = [];
  for (const g of facts.groups) {
    if (out.length >= n) break;
    if (out.every((x) => length(sub(x.center, g.center)) >= min)) out.push(g);
  }
  return out;
}

/**
 * 투어의 클로즈업 n칸 (템플릿 통합 B): keep(지금 고른 것 — 아직 후보이고 겹치지 않는 것만, 순서대로) 뒤를 Auto 고르기(pickSpots)로, 그래도 모자라면 남은 후보를 점수 순으로.
 * 후보가 모자라면 그만큼만. keep이 없으면 = Auto 고르기 (화면의 "auto" 표시 · "Use the auto pick"의 기준)
 */
export function tourSpots(facts: Pick<ModelFacts, 'bounds' | 'groups'> | null, n: number, keep: readonly DirectorSpot[] = []): NonNullable<DirectorSpot>[] {
  if (!facts) return [];
  const has = new Set(facts.groups.map((g) => g.key)); const used = new Set<string>(); const out: NonNullable<DirectorSpot>[] = [];
  const add = (targetIds: readonly string[], name: string | null) => { const k = groupKey(targetIds); if (out.length >= n || used.has(k) || !has.has(k)) return; used.add(k); out.push({ targetIds: [...targetIds], name }); };
  for (const x of keep) if (x) add(x.targetIds, x.name);
  for (const g of [...pickSpots(facts, n), ...facts.groups]) add(g.targetIds, g.name);
  return out;
}

/** 디테일을 보는 방위각: 모델 가운데에서 묶음 쪽 (밖에서 본다). 묶음이 가운데 가까우면 null (영웅 각도) */
export function spotYaw(bounds: Bounds, center: Vec3): number | null {
  const mc = boundsSphere(bounds).center; const dx = center[0] - mc[0], dz = center[2] - mc[2];
  const w = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]);
  if (Math.hypot(dx, dz) < w * DIRECTOR_CONFIG.centreYawFraction) return null;
  return normalizeYaw((Math.atan2(dx, dz) * 180) / Math.PI);
}

// ── 레시피 (문서 5장) ──
export const DIRECTOR_RECIPES = ['hero-reveal', 'detail-shorts', 'gallery-walk', 'assembly-preview'] as const;
export type DirectorRecipe = (typeof DIRECTOR_RECIPES)[number];
/** 목적: 작품 공개(A) · 디테일(D) · 건축 · 디오라마(E) · 조립 소개(C) · 기능 시연(B — 데이터가 없어 A) */
export type DirectorPurpose = 'showcase' | 'details' | 'architecture' | 'build' | 'function';
export const RECIPE_OF: Record<DirectorPurpose, DirectorRecipe> = { showcase: 'hero-reveal', details: 'detail-shorts', architecture: 'gallery-walk', build: 'assembly-preview', function: 'hero-reveal' };
export const PURPOSE_OF: Record<DirectorRecipe, DirectorPurpose> = { 'hero-reveal': 'showcase', 'detail-shorts': 'details', 'gallery-walk': 'architecture', 'assembly-preview': 'build' };

type Beat = {
  intent: ShotIntent; seconds: number; spot?: number;
  motion: ShotMotion; yaw: ShotYaw; elevationDeg: number; turn?: 1 | -1; push?: number;
  overlay?: { binding: ShotBinding; slot: ShotSlot }[];
  /** 조립 소개: 실제 단계 목록의 비율 (from 앞은 놓여 있고, from~to는 이 컷에서 쌓이고, to 뒤는 숨는다) */
  build?: { from: number; to: number };
  /** 턴테이블 (./turntable): 이 컷의 orbit은 영상 전체를 도는 하나의 회전의 한 구간 — 도는 각 · 시작 방위는 컷의 turn이 아니라 영상 시간이 정한다 (turn · push는 쓰지 않는다) */
  turntable?: true;
};
const T = (binding: ShotBinding, slot: ShotSlot) => ({ binding, slot });
/** 턴테이블 컷의 카메라: 모델 둘레를 도는 orbit (방위 · 도는 각은 ./turntable이 영상 시간으로 정한다), 고도는 내내 같게 */
const TURNTABLE = { motion: 'orbit', yaw: 'hero', elevationDeg: DIRECTION_CONFIG.turntable.elevationDeg, turntable: true } as const;
const detail = (spot: number, seconds: number): Beat => ({ intent: 'detail', seconds, spot, motion: 'focus', yaw: 'spot', elevationDeg: DIRECTOR_CONFIG.focus.elevationDeg, turn: spot % 2 ? -1 : 1 });
export const RECIPES: Record<DirectorRecipe, { seconds: number; beats: Beat[] }> = {
  // A 18초: 영웅 → 실루엣 + 제목 → 디테일 1 · 2 → 반대쪽 3/4 + 부품 수 → 엔딩(제목 · 만든 이)
  'hero-reveal': { seconds: 18, beats: [
    { intent: 'hero_hook', seconds: 2, motion: 'orbit', yaw: 'hero', elevationDeg: 15, turn: 1 },
    { intent: 'silhouette', seconds: 3, motion: 'orbit', yaw: 'front', elevationDeg: 6, turn: -1, overlay: [T('title', 'title')] },
    detail(0, 3), detail(1, 3),
    { intent: 'return', seconds: 4, motion: 'orbit', yaw: 'opposite', elevationDeg: 18, turn: -1, overlay: [T('part-count', 'detail')] },
    { intent: 'ending', seconds: 3, motion: 'dolly', yaw: 'hero', elevationDeg: 12, push: DIRECTOR_CONFIG.endingPush, overlay: [T('title', 'title'), T('creator', 'sub')] },
  ] },
  // D 15초: 디테일 셋 → 전체로 돌아와 부품 수 → 엔딩
  'detail-shorts': { seconds: 15, beats: [
    detail(0, 2), detail(1, 3), detail(2, 3),
    { intent: 'return', seconds: 4, motion: 'orbit', yaw: 'hero', elevationDeg: 15, turn: 1, overlay: [T('part-count', 'detail')] },
    { intent: 'ending', seconds: 3, motion: 'dolly', yaw: 'opposite', elevationDeg: 12, push: DIRECTOR_CONFIG.endingPush, overlay: [T('title', 'title'), T('creator', 'sub')] },
  ] },
  // E 25초: 전체 실루엣 → 입면 · 크기 → 주요 영역 → 반대면 → 가까운 디테일 → 넓은 전체 → 작품 · 만든 이
  'gallery-walk': { seconds: 25, beats: [
    { intent: 'silhouette', seconds: 3, motion: 'orbit', yaw: 'front', elevationDeg: 10, turn: 1 },
    { intent: 'elevation', seconds: 4, motion: 'dolly', yaw: 'front', elevationDeg: 4, push: 0.08, overlay: [T('title', 'title'), T('dimensions', 'sub')] },
    detail(0, 4),
    { intent: 'opposite', seconds: 4, motion: 'orbit', yaw: 'back', elevationDeg: 16, turn: -1 },
    detail(1, 4),
    { intent: 'wide', seconds: 3, motion: 'orbit', yaw: 'hero', elevationDeg: 35, turn: -1 },
    { intent: 'ending', seconds: 3, motion: 'dolly', yaw: 'hero', elevationDeg: 12, push: DIRECTOR_CONFIG.endingPush, overlay: [T('title', 'title'), T('creator', 'sub')] },
  ] },
  // C 22초 (실제 단계가 있을 때만): 완성품 → 기반 → 중간 단계 몽타주 → 마지막 단계 → 완성품 + 부품 수 → 엔딩.
  // 컷은 하드 컷이지만 카메라는 하나의 턴테이블 — 컷마다 각도 · 고도가 바뀌거나 멈추지 않고 영상 내내 같은 빠르기로 돈다 (./turntable)
  'assembly-preview': { seconds: 22, beats: [
    { intent: 'finished', seconds: 3, ...TURNTABLE, overlay: [T('title', 'title')] },
    { intent: 'base', seconds: 3, ...TURNTABLE, build: { from: 0, to: 0.25 } },
    { intent: 'build', seconds: 6, ...TURNTABLE, build: { from: 0.25, to: 0.85 } },
    { intent: 'last_step', seconds: 4, ...TURNTABLE, build: { from: 0.85, to: 1 } },
    { intent: 'finished', seconds: 3, ...TURNTABLE, overlay: [T('part-count', 'detail')] },
    { intent: 'ending', seconds: 3, ...TURNTABLE, overlay: [T('title', 'title'), T('creator', 'sub')] },
  ] },
};
/** 디테일이 하나도 없을 때의 리듬: 영웅 → 실루엣 + 제목 → 반대쪽 + 부품 수 → 엔딩 */
const FALLBACK: Beat[] = RECIPES['hero-reveal'].beats.filter((b) => b.intent !== 'detail');

// ── 모델 투어 (템플릿 통합 B): 예전 Hero Reveal(Compact) · Gallery Walk(Walk) · Detail Shorts("Start with a close-up")를 한 템플릿으로. slug는 hero-reveal 그대로
/** 배치: compact = 영웅 · 실루엣 · 클로즈업 · 반대쪽 · 엔딩 (작은 모델), walk = 실루엣 · 정면과 크기 · 클로즈업 · 반대면 · 넓게 · 엔딩 (건물 · 디오라마) */
export const TOUR_LAYOUTS = ['compact', 'walk'] as const;
export type TourLayout = (typeof TOUR_LAYOUTS)[number];
/** 투어 만들기 값: layout 없으면 Auto(autoTourLayout), closeUps 없으면 TOUR_CONFIG.closeUps.auto, closeFirst = 첫 컷을 클로즈업 1로 */
export type TourOptions = { layout?: TourLayout; closeUps?: number; closeFirst?: boolean };
/** Auto 배치 (TOUR_CONFIG.walk — TBD): 발자국이 가로 · 세로 모두 높이 이상이고 부품이 많으면 Walk. 모델을 모르면 Compact */
export function autoTourLayout(facts: Pick<ModelFacts, 'bounds' | 'partCount'> | null): TourLayout {
  if (!facts) return 'compact';
  const W = TOUR_CONFIG.walk; const s = sub(facts.bounds.max, facts.bounds.min);
  const footprint = Math.min(s[0], s[2]) / Math.max(1e-6, s[1]);
  return footprint >= W.minFootprintToHeight && (facts.partCount ?? 0) >= W.minParts ? 'walk' : 'compact';
}
/** 클로즈업 수를 범위 안으로 (정수) */
export const clampCloseUps = (n: number) => Math.max(TOUR_CONFIG.closeUps.min, Math.min(TOUR_CONFIG.closeUps.max, Math.round(n)));
/**
 * 투어의 컷 (컷 길이는 비율 — planShots가 전체 길이로 나눈다): 배치의 기본 컷(예전 Hero Reveal · Gallery Walk 그대로)에서 클로즈업을 n개로 —
 * 2개보다 적으면 뒤 칸을 빼고, 3개면 마지막 클로즈업 바로 뒤에 하나 더. closeFirst면 클로즈업 1을 맨 앞으로 (예전 Detail Shorts의 훅)
 */
export function tourBeats(layout: TourLayout, closeUps: number, closeFirst: boolean): Beat[] {
  const n = clampCloseUps(closeUps);
  let beats = RECIPES[layout === 'walk' ? 'gallery-walk' : 'hero-reveal'].beats.filter((b) => b.spot === undefined || b.spot < n);
  for (let k = 2; k < n; k++) {
    const at = beats.reduce((last, b, i) => (b.spot !== undefined ? i : last), -1);
    beats = [...beats.slice(0, at + 1), detail(k, TOUR_CONFIG.detailSeconds[layout]), ...beats.slice(at + 1)];
  }
  const first = beats.findIndex((b) => b.spot === 0);
  if (closeFirst && first > 0) beats = [beats[first]!, ...beats.slice(0, first), ...beats.slice(first + 1)];
  return beats;
}
/** 컷들이 글자를 읽을 만큼 · 엔딩까지 들어가는 데 필요한 길이 (프레임): 엔딩 = ENDING_CONFIG 목표, 글자 컷 = 점검 rhythm 최소(2초), 나머지 = 장면 최소 */
function beatsNeed(beats: Beat[], fps: number, shows: (b: ShotBinding) => boolean): number {
  const min = minSceneFrames(fps), info = secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, fps), end = secondsToFrames(ENDING_CONFIG.targetSeconds, fps);
  return beats.reduce((n, b) => n + (b.intent === 'ending' ? end : (b.overlay ?? []).some((x) => shows(x.binding)) ? info : min), 0);
}
/**
 * 이 길이에 들어가는 클로즈업 수 (1 … TOUR_CONFIG 끝): 짧은 영상(10초)에 클로즈업이 많으면 글자 컷이 2초를 못 받는다 — 그때는 뒤 클로즈업을 뺀다.
 * planShots와 Tour 묶음의 스테퍼 끝이 같은 계산을 쓴다 (shows가 없으면 모든 글자가 보인다고 본다 — 스테퍼는 넉넉하지 않게)
 */
export function tourCloseUpsFit(layout: TourLayout, closeFirst: boolean, seconds: number, fps: number, shows: (b: ShotBinding) => boolean = () => true): number {
  const total = secondsToFrames(seconds, fps);
  for (let n = TOUR_CONFIG.closeUps.max; n > TOUR_CONFIG.closeUps.min; n--) if (beatsNeed(tourBeats(layout, n, closeFirst), fps, shows) <= total) return n;
  return TOUR_CONFIG.closeUps.min;
}
/**
 * 저장된 투어 계획이 어떻게 만들어졌는지 (direction.shots · poi에서): 배치(정면과 크기 · 넓게 컷이 있으면 Walk) · 클로즈업 칸 수(poi 길이 — 만들 때의 n) · 첫 컷이 클로즈업인지.
 * 계획이 없으면 null. 템플릿을 바꿀 때 옛 투어를 그때처럼 다시 만들어 글자를 알아보는 데(applyTemplate) · 화면의 지금 값에 쓴다
 */
export function planTourOf(s: Pick<ProjectSnapshot, 'direction'>): Required<TourOptions> | null {
  const shots = s.direction?.shots; if (!shots?.length) return null;
  const details = shots.filter((x) => x.target.kind === 'group' || x.intent === 'detail').length;
  return {
    layout: shots.some((x) => x.intent === 'elevation' || x.intent === 'wide') ? 'walk' : 'compact',
    closeUps: clampCloseUps(s.direction?.poi?.length || details || TOUR_CONFIG.closeUps.auto),
    closeFirst: shots[0]!.intent === 'detail',
  };
}

export type DirectorNote = 'no-detail-spots' | 'build-steps-needed' | 'function-demo-unavailable';
export type ShotPlan = {
  purpose: DirectorPurpose; recipe: DirectorRecipe; style: string | null; aspect: MediaAspect; fps: number; durationFrames: number;
  shots: DirectorShot[]; spots: DirectorSpot[]; notes: DirectorNote[];
};

/** 컷 길이 (프레임): 비율대로 나누고 끝점을 반올림해 합이 정확히 total. 최소 길이는 가장 긴 컷에서 빌린다 */
function split(seconds: number[], total: number, min: number): number[] {
  const sum = seconds.reduce((a, b) => a + b, 0);
  let acc = 0; const ends = seconds.map((s) => { acc += s; return Math.round((acc / sum) * total); });
  const out = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < out.length; i++) while (out[i]! < min) { const j = out.indexOf(Math.max(...out)); if (out[j]! <= min) break; out[j]!--; out[i]!++; }
  return out;
}
const CHECKS = (b: Beat): ShotCheck[] => [
  ...(b.motion === 'focus' ? ['detail_in_frame' as const] : ['model_not_clipped' as const]), 'original_geometry',
  ...(b.overlay?.length ? ['text_not_over_model' as const, 'verified_text_only' as const] : []), ...(b.build ? ['real_build_order' as const] : []),
];

/**
 * 샷 계획 (문서 7장 모양, 프레임 단위). facts가 없으면(사진만 · 모델을 읽지 못함) 디테일 없이. spots를 주면 그것을 디테일 칸에 (null = 그 칸을 뺀다),
 * 없으면 pickSpots로 고른다. 디테일 칸이 빈 컷은 빼고 남은 컷을 같은 비율로 늘인다 — 모두 비면 FALLBACK 리듬
 */
export function planShots(facts: ModelFacts | null, purpose: DirectorPurpose, style: string | null, aspect: MediaAspect, seconds: number, o: { fps: number; spots?: DirectorSpot[]; shows?: (b: ShotBinding) => boolean; tour?: TourOptions }): ShotPlan {
  const notes: DirectorNote[] = [];
  let recipe = RECIPE_OF[purpose];
  if (purpose === 'function') notes.push('function-demo-unavailable');
  if (recipe === 'assembly-preview' && !facts?.hasSteps) { recipe = 'hero-reveal'; notes.push('build-steps-needed'); }
  // 모델 투어 (hero-reveal): 배치 · 클로즈업 수 · 첫 컷 (없으면 Auto 배치 · 클로즈업 2 · 영웅 컷부터 — 예전 Hero Reveal과 같다)
  // 짧은 영상에서는 글자 컷이 읽을 만큼 남도록 클로즈업 수를 줄인다 (tourCloseUpsFit — 스테퍼의 끝과 같은 계산)
  const layout = o.tour?.layout ?? autoTourLayout(facts); const first = !!o.tour?.closeFirst;
  const all = recipe === 'hero-reveal'
    ? tourBeats(layout, Math.min(o.tour?.closeUps ?? TOUR_CONFIG.closeUps.auto, tourCloseUpsFit(layout, first, seconds, o.fps, o.shows)), first) : RECIPES[recipe].beats;
  const want = Math.max(0, ...all.map((b) => (b.spot ?? -1) + 1));
  const spots: DirectorSpot[] = o.spots ? o.spots.slice(0, want) : pickSpots(facts, want).map((g) => ({ targetIds: [...g.targetIds], name: g.name }));
  while (spots.length < want) spots.push(null);
  let beats = all.filter((b) => b.spot === undefined || !!spots[b.spot]);
  // 디테일이 하나도 없으면 전체 모델 컷만 — 투어는 고른 배치 그대로 (Walk면 정면과 크기 · 반대면 · 넓게), 예전 레시피는 FALLBACK
  if (want && !beats.some((b) => b.spot !== undefined)) {
    beats = recipe === 'hero-reveal' ? tourBeats(layout, 1, false).filter((b) => b.spot === undefined) : FALLBACK;
    notes.push('no-detail-spots');
  }
  const min = minSceneFrames(o.fps);
  // 컷마다 최소 길이는 지킨다 — 아주 짧은 길이(컷 수 × 1초보다 짧은)는 그만큼 늘린다 (기본 템플릿 sceneFrames와 같다)
  const total = Math.max(secondsToFrames(seconds, o.fps), min * beats.length);
  // 엔딩 카드는 적어도 ENDING_CONFIG 목표 길이까지 (계획 3.5 — 짧은 영상에서도). 다른 컷 최소 길이는 지킨다
  const split0 = split(beats.map((b) => b.seconds), total, min);
  const ending = secondsToFrames(ENDING_CONFIG.targetSeconds, o.fps);
  const lens0 = beats.at(-1)?.intent === 'ending' ? protectLast(split0, min, ending) : split0;
  // 글자가 보이는 컷은 읽을 만큼 (점검 rhythm 2초) — 글자 없는 컷에서 빌린다
  const shows = o.shows ?? (() => true);
  const info = beats.map((b) => (b.overlay ?? []).some((x) => shows(x.binding)));
  // 글자 없는 컷은 4초까지 (긴 영상에서 디테일 · 조립 컷이 늘어지지 않게) — 남는 시간은 글자 컷에
  const lens = capMood(protectInfo(lens0, info, min, secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, o.fps), ending), info, secondsToFrames(CHECK_CONFIG.rhythm.moodMaxSeconds, o.fps));
  let at = 0;
  const shots = beats.map((b, i): DirectorShot => {
    const startFrame = at; at += lens[i]!;
    const spot = b.spot !== undefined ? spots[b.spot]! : null;
    // 턴테이블 컷: 도는 각 = 초당 각도 × 컷 길이 (반올림 · 최소 · 최대 없이 — 컷마다 빠르기가 같아야 컷에서 속도가 튀지 않는다)
    const sweep = b.turntable ? turntableOptions({ startFrame, durationFrames: lens[i]! }, total, o.fps).turnDeg
      : b.turn ? b.turn * orbitDeg(lens[i]! / o.fps, b.motion === 'focus' ? DIRECTOR_CONFIG.focus : DIRECTOR_CONFIG.orbit) : 0;
    return {
      id: `shot-${i + 1}`, startFrame, endFrame: at, intent: b.intent,
      target: spot ? { kind: 'group', spot: b.spot!, targetIds: [...spot.targetIds] } : { kind: 'model' },
      framing: spot ? 'detail' : 'full_model',
      camera: { motion: b.motion, yaw: b.yaw, yawDeltaDeg: sweep, push: b.push ?? (b.motion === 'focus' ? DIRECTOR_CONFIG.focus.push : 0), elevationDeg: b.elevationDeg, ...(b.turntable ? { turntable: true as const } : {}) },
      transitionOut: 'cut', overlay: spot ? [] : [...(b.overlay ?? [])], verification: CHECKS(b), sceneId: `scene-${i + 1}`,
      ...(b.build && facts?.hasSteps ? { build: { ...b.build } } : {}),
    };
  });
  return { purpose, recipe, style, aspect, fps: o.fps, durationFrames: total, shots, spots, notes };
}
function orbitDeg(seconds: number, c: { degPerSecond: number; minDeg: number; maxDeg: number }): number {
  return Math.round(Math.min(c.maxDeg, Math.max(c.minDeg, seconds * c.degPerSecond)));
}

// ── 장면으로 ──
/** 컷의 시작 방위각을 영웅 각도에서 얼마나 돌릴지 (도) */
const YAW_OFFSET: Record<Exclude<ShotYaw, 'spot'>, number> = {
  hero: 0, front: -DIRECTION_CONFIG.heroOffsetDeg, opposite: -2 * DIRECTION_CONFIG.heroOffsetDeg, back: 180 - 2 * DIRECTION_CONFIG.heroOffsetDeg,
};

/** 디테일 장면의 카메라 옵션: 묶음 상자 · 그쪽 방위각 · 카메라가 모델 상자 안으로 들어가지 않는 고도 (안 되면 기본 고도) */
export function focusOptions(facts: Pick<ModelFacts, 'bounds'>, group: Pick<DetailGroup, 'targetIds' | 'box' | 'center'>, shot: Pick<DirectorShot, 'camera'>, aspect: MediaAspect, durationFrames: number, frontYawDeg: number | null): CameraPresetOptions {
  const yawDeg = spotYaw(facts.bounds, group.center);
  const base: CameraPresetOptions = {
    ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTOR_CONFIG.focus.fill, turnDeg: shot.camera.yawDeltaDeg || DIRECTOR_CONFIG.focus.minDeg, push: shot.camera.push || DIRECTOR_CONFIG.focus.push,
    elevationDeg: shot.camera.elevationDeg, focus: { targetIds: [...group.targetIds], box: group.box, yawDeg },
  };
  const az = yawDeg ?? heroAzimuth({ direction: { frontYawDeg } });
  // 모델 상자에서 적어도 1mm 떨어져야 밖이다 (겉면에 붙은 카메라는 near 면이 모델을 자른다)
  const b = facts.bounds; const eps = 1;
  const inside = (p: Vec3) => p.every((v, k) => v > b.min[k]! - eps && v < b.max[k]! + eps);
  const L = DIRECTOR_CONFIG.liftDeg;
  const outside = (o: CameraPresetOptions) => {
    const keys: Keyframe[] = cameraPresetKeyframes('focus', b, aspect, durationFrames, o, { azimuthDeg: az, fitBounds: o.focus!.box });
    // 키프레임 사이(보간한 자리)도 본다
    const poses = Array.from({ length: 13 }, (_, i) => cameraAt(keys, Math.round((i / 12) * Math.max(0, durationFrames - 1))));
    return !poses.some((p) => p && inside(p.position));
  };
  for (let el = base.elevationDeg; el <= L.max; el += L.step) { const o = { ...base, elevationDeg: el }; if (outside(o)) return o; }
  // 올려도 모델 안이면(길고 납작한 모델 · 큰 모델의 작은 묶음) 묶음 둘레를 넓혀 물러난다 — 묶음 가운데는 그대로, 낮은 고도부터. 그래도 안이면 가장 넓게 · 가장 높이
  const c = boundsSphere(group.box).center;
  const grown = (g: number): Bounds => ({ min: group.box.min.map((v, k) => c[k]! + (v - c[k]!) * g) as Vec3, max: group.box.max.map((v, k) => c[k]! + (v - c[k]!) * g) as Vec3 });
  let last = base;
  for (const g of DIRECTOR_CONFIG.focus.growBox) for (let el = base.elevationDeg; el <= L.max; el += L.step) {
    last = { ...base, elevationDeg: el, focus: { ...base.focus!, box: grown(g) } };
    if (outside(last)) return last;
  }
  return last;
}

export type CompileInput = {
  aspect: MediaAspect; fps: number; background: MediaBackground;
  /** 모델 자산 id (없으면 사진 · 영상 장면 — photos 차례로) */
  modelId: string | null; photos: string[]; videos: Set<string>;
  facts: ModelFacts | null; frontYawDeg: number | null; seed: number;
};

/** 컷 하나 → 장면 (id · 순서 · 시작은 컷에서) */
function sceneOf(plan: ShotPlan, shot: DirectorShot, index: number, c: CompileInput, photoAt: number): Scene {
  const dur = shot.endFrame - shot.startFrame;
  const environment: Scene['environment'] = { background: c.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const named = sceneName(plan, shot);
  // 사진만 있는 프로젝트의 장면 이름은 사진 번호 (Orbit · Explode 대신)
  const name = !c.modelId && c.photos.length ? `Photo ${(photoAt % c.photos.length) + 1}` : named;
  if (!c.modelId) {
    const media = c.photos.length ? c.photos[photoAt % c.photos.length]! : null;
    return createScene({ id: shot.sceneId, name, order: index, startFrame: shot.startFrame, durationFrames: dur, kind: 'media', assetRefs: media ? [media] : [], environment,
      cameraTrack: { preset: null, options: { ...DEFAULT_CAMERA_OPTIONS }, keyframes: [] },
      mediaMotion: media && !c.videos.has(media) ? { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' } : null });
  }
  const cam = shot.camera;
  let options: CameraPresetOptions;
  const group = shot.target.kind === 'group' ? c.facts?.groups.find((g) => g.key === groupKey((shot.target as { targetIds: string[] }).targetIds)) ?? null : null;
  if (cam.motion === 'focus' && group && c.facts) options = focusOptions(c.facts, group, shot, c.aspect, dur, c.frontYawDeg);
  else {
    const yawOffsetDeg = YAW_OFFSET[cam.yaw === 'spot' ? 'hero' : cam.yaw];
    options = { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target, elevationDeg: cam.elevationDeg, turnDeg: cam.yawDeltaDeg,
      ...(cam.motion === 'dolly' ? { push: cam.push } : {}), ...(yawOffsetDeg ? { yawOffsetDeg } : {}),
      // 턴테이블 컷: 방위 · 도는 각은 영상 시간으로 (이웃 컷과 이어진다), 이징 linear
      ...(cam.turntable ? turntableOptions({ startFrame: shot.startFrame, durationFrames: dur }, plan.durationFrames, c.fps) : {}) };
  }
  const anims: AnimationTrack[] = [];
  const build = shot.build;
  if (build && c.facts?.hasSteps) {
    const st = c.facts.steps; const cut = (f: number) => Math.round(f * st.length);
    const now = st.slice(cut(build.from), cut(build.to)); const later = st.slice(cut(build.to));
    const last = Math.max(1, Math.round(dur * 0.9));
    if (later.length) anims.push(createAnimationTrack({ id: `${shot.sceneId}-anim-hide`, kind: 'keyframes', name: 'Hide', durationFrames: dur, targetIds: later.map((n) => `step:${n}`),
      keyframes: later.map((n) => ({ targetId: `step:${n}`, property: 'visible', frame: 0, value: false, easing: 'linear' })) }));
    // 서브모델이 둘 이상이면 그 컷의 단계 부품을 서브모델별로 묶어 제 방향에서 (facts.assembly)
    if (now.length) anims.push(createAnimationTrack({ id: `${shot.sceneId}-anim-build`, kind: 'assemble', durationFrames: last, targetIds: now.map((n) => `step:${n}`), order: 'build-step',
      ...c.facts.assembly, distanceStuds: 30, easing: 'ease-out', seed: c.seed }));
  }
  return createScene({
    id: shot.sceneId, name, order: index, startFrame: shot.startFrame, durationFrames: dur, kind: 'model', assetRefs: [c.modelId], environment,
    cameraTrack: { preset: cam.motion === 'focus' && group ? 'focus' : cam.motion === 'dolly' ? 'dolly' : 'orbit', options, keyframes: [] },
    animationTracks: anims,
  });
}
/** 장면 이름 (영어 = 번역 키). 디테일은 고른 묶음의 이름, 없으면 "Detail n" */
const INTENT_NAME: Record<ShotIntent, string> = {
  hero_hook: 'Hero', silhouette: 'Silhouette', detail: 'Detail', return: 'Other side', ending: 'Ending', elevation: 'Front and size', opposite: 'Far side',
  wide: 'Wide view', finished: 'Finished model', base: 'Base', build: 'Build steps', last_step: 'Last steps',
};
function sceneName(plan: ShotPlan, shot: DirectorShot): string {
  if (shot.target.kind !== 'group') return INTENT_NAME[shot.intent];
  return plan.spots[shot.target.spot]?.name ?? `Detail ${shot.target.spot + 1}`;
}

/** 계획 → 장면 목록 (글자는 templates.ts가 컷의 overlay로 얹는다) */
export function compileScenes(plan: ShotPlan, c: CompileInput): Scene[] {
  let photoAt = 0;
  return plan.shots.map((shot, i) => sceneOf(plan, shot, i, c, c.modelId ? 0 : photoAt++));
}

// ── Quick Create "Detail spots" ──
export type SpotSlot = { spot: number; shot: DirectorShot; chosen: DirectorSpot; on: boolean; sceneId: string };
/** 디테일 칸들 (계획의 디테일 컷 순서). 계획이 없으면 빈 목록 */
export function detailSlots(s: ProjectSnapshot): SpotSlot[] {
  const shots = s.direction?.shots ?? []; const poi = s.direction?.poi ?? [];
  const slots: SpotSlot[] = [];
  for (const shot of shots) {
    if (shot.target.kind !== 'group' && shot.intent !== 'detail') continue;
    const spot = shot.target.kind === 'group' ? shot.target.spot : slots.length;
    slots.push({ spot, shot, chosen: poi[spot] ?? null, on: s.scenes.some((x) => x.id === shot.sceneId), sceneId: shot.sceneId });
  }
  return slots;
}

/** 길이를 바꿀 때 글자 트랙을 비워 두고(클립 시간은 그대로) 장면만 다시 놓는다 — 다른 장면의 시작은 바뀌지 않는다 */
function resize(s: ProjectSnapshot, scenes: Scene[], id: string, durationFrames: number): OpResult {
  const base = layoutScenes({ ...s, tracks: [], scenes });
  const r = setSceneDuration(base, id, durationFrames);
  return r.ok ? { ok: true, snapshot: { ...r.snapshot, tracks: s.tracks } } : r;
}
const withDirection = (s: ProjectSnapshot, d: Partial<NonNullable<ProjectSnapshot['direction']>>): ProjectSnapshot =>
  ({ ...s, direction: { frontYawDeg: s.direction?.frontYawDeg ?? null, ...s.direction, ...d } });

/**
 * 디테일 끄기: 그 장면을 빼고 시간은 앞 장면이(첫 장면이면 뒤 장면이) 갖는다 — 전체 길이 · 다른 장면 · 글자 시간은 그대로.
 * 켜기: 고른 묶음(spot, 없으면 지금 칸의 것)으로 장면을 다시 만들어 계획의 자리(앞 컷의 장면 뒤)에 넣고, 그 길이만큼 이웃 장면을 줄인다
 */
export function setSpotOn(s: ProjectSnapshot, spot: number, on: boolean, facts: ModelFacts | null): OpResult {
  const slot = detailSlots(s).find((x) => x.spot === spot); if (!slot) return { ok: false, reason: 'not-found' };
  if (slot.on === on) return { ok: true, snapshot: s };
  const sorted = sortedScenes(s.scenes);
  if (!on) {
    const i = sorted.findIndex((x) => x.id === slot.sceneId); const me = sorted[i]!;
    const nb = sorted[i - 1] ?? sorted[i + 1]; if (!nb) return { ok: false, reason: 'last-scene' };
    return resize(s, sorted.filter((x) => x !== me), nb.id, nb.durationFrames + me.durationFrames);
  }
  if (!slot.chosen || !facts) return { ok: false, reason: 'not-found' };
  const group = facts.groups.find((g) => g.key === groupKey(slot.chosen!.targetIds)); if (!group) return { ok: false, reason: 'not-found' };
  const shots = s.direction?.shots ?? []; const k = shots.indexOf(slot.shot);
  const live = (x: DirectorShot) => sorted.find((sc) => sc.id === x.sceneId);
  const before = [...shots.slice(0, k)].reverse().map(live).find(Boolean); const after = shots.slice(k + 1).map(live).find(Boolean);
  const nb = before ?? after; if (!nb) return { ok: false, reason: 'not-found' };
  const min = minSceneFrames(s.fps);
  const len = Math.min(slot.shot.endFrame - slot.shot.startFrame, nb.durationFrames - min);
  if (len < min) return { ok: false, reason: 'too-short' };
  const shrunk = resize(s, sorted, nb.id, nb.durationFrames - len); if (!shrunk.ok) return shrunk;
  const sceneId = s.scenes.some((x) => x.id === slot.sceneId) ? uniqueId(s, 'scene') : slot.sceneId;
  const shot: DirectorShot = { ...slot.shot, sceneId, endFrame: slot.shot.startFrame + len };
  const model = nb.kind === 'model' ? nb.assetRefs[0] ?? null : s.scenes.find((x) => x.kind === 'model')?.assetRefs[0] ?? null;
  if (!model) return { ok: false, reason: 'not-found' };
  const scene: Scene = {
    ...createScene({ id: sceneId, name: slot.chosen.name ?? `Detail ${spot + 1}`, durationFrames: len, kind: 'model', assetRefs: [model], environment: nb.environment }),
    cameraTrack: { preset: 'focus', options: focusOptions(facts, group, shot, s.aspect, len, s.direction?.frontYawDeg ?? null), keyframes: [] },
  };
  const list = sortedScenes(shrunk.snapshot.scenes); const at = list.findIndex((x) => x.id === nb.id);
  list.splice(before ? at + 1 : at, 0, scene);
  const next = layoutScenes({ ...shrunk.snapshot, scenes: list.map((x, i) => ({ ...x, order: i })) });
  return { ok: true, snapshot: withDirection(next, { shots: shots.map((x) => (x === slot.shot ? shot : x)) }) };
}

/** 디테일 바꾸기: 그 칸의 묶음 · 이름을 바꾸고, 장면이 있으면 그 장면의 카메라 · 이름만 다시 만든다 */
export function swapSpot(s: ProjectSnapshot, spot: number, key: string, facts: ModelFacts | null): OpResult {
  const slot = detailSlots(s).find((x) => x.spot === spot); const group = facts?.groups.find((g) => g.key === key);
  if (!slot || !group || !facts) return { ok: false, reason: 'not-found' };
  if (slot.chosen && groupKey(slot.chosen.targetIds) === key) return { ok: true, snapshot: s };
  const chosen: DirectorSpot = { targetIds: [...group.targetIds], name: group.name };
  const poi = [...(s.direction?.poi ?? [])]; while (poi.length <= spot) poi.push(null); poi[spot] = chosen;
  const shot: DirectorShot = { ...slot.shot, target: { kind: 'group', spot, targetIds: [...group.targetIds] }, framing: 'detail', overlay: [] };
  const shots = (s.direction?.shots ?? []).map((x) => (x === slot.shot ? shot : x));
  const scenes = s.scenes.map((sc) => {
    if (sc.id !== slot.sceneId) return sc;
    const oldName = slot.chosen?.name ?? `Detail ${spot + 1}`;
    return { ...sc, name: sc.name === oldName ? group.name ?? `Detail ${spot + 1}` : sc.name,
      // 사람이 고른 카메라 경로(Quick "Camera path")는 남긴다 — 끝이 옛 묶음이면 그 컷은 "Needs a look"이 된다 (camera-path spotStatus)
      cameraTrack: { preset: 'focus' as const, options: { ...focusOptions(facts, group, shot, s.aspect, sc.durationFrames, s.direction?.frontYawDeg ?? null), ...(sc.cameraTrack.options.path ? { path: sc.cameraTrack.options.path } : {}) }, keyframes: [] } };
  });
  return { ok: true, snapshot: withDirection({ ...s, scenes }, { shots, poi }) };
}
