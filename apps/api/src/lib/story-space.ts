// 선택형 3D 스토리의 편집 액션 (순수 함수): 화면이 문서를 고치고 saveStory(문서 + space: 1, version) 하나로 저장한다.
// 입력은 바꾸지 않는다. 한도 · 모양에 어긋나면 ok: false (error는 영어 문장 = 번역 키). 서버가 저장할 때 다시 검사한다.
import { parseSpacePoint, POINT_REF_TYPES, validCamera, type StoryBlockContent, type StoryDoc } from './story-config';
import { SCENE_PRESETS, STORY_SPACE_LIMITS as SPACE, type PointStatus, type PublicPoint, type PublicSpace, type SceneCamera, type SpaceCapture, type SpacePoint, type SpaceStep, type SpaceStyle, type SpaceTour } from './story-space-config';

export type SpaceEdit = { ok: true; doc: StoryDoc } | { ok: false; error: string };
const fail = (error = 'Reload the page and try again.'): SpaceEdit => ({ ok: false, error });
const gone = () => fail('That scene is gone.');
const full = () => fail('You can’t add more scenes.');
const done = (doc: StoryDoc): SpaceEdit => ({ ok: true, doc });

/** 비어 있으면 키를 지운다 */
function put<K extends 'points' | 'tour' | 'display3d'>(doc: StoryDoc, key: K, value: StoryDoc[K] | undefined): StoryDoc {
  const next = { ...doc };
  if (value === undefined || (Array.isArray(value) && !value.length)) delete next[key]; else next[key] = value;
  return next;
}
const tourOrNone = (t: SpaceTour) => (t.enabled || t.start || t.steps.length ? t : undefined);

/** 새 포인트 (저장한 적 없는 값). id는 randomUUID — 다시 쓰지 않는다 */
export function newPoint(init: { id: string; revisionId: string; view: SceneCamera; partIds?: string[]; title?: string; category?: SpacePoint['category']; capture?: SpaceCapture | null }): SpacePoint {
  return {
    id: init.id, category: init.category ?? 'detail', title: init.title ?? '', description: '', alt: '', hidden: false,
    source: { revisionId: init.revisionId, partIds: init.partIds ?? [] }, view: init.view,
    style: { color: null, outline: true, dim: SPACE.dimDefault }, capture: init.capture ?? null, use: 'live',
  };
}

/** 사진 장면까지 합쳐 겹치지 않는 id여야 한다 */
export function addPoint(doc: StoryDoc, point: SpacePoint): SpaceEdit {
  const points = doc.points ?? [];
  if (points.length >= SPACE.points) return full();
  const p = parseSpacePoint(point);
  if (!p.ok) return fail(p.error);
  if (points.some((x) => x.id === p.point.id) || doc.blocks.some((b) => b.data.points?.some((x) => x.id === p.point.id))) return fail();
  return done(put(doc, 'points', [...points, p.point]));
}

/** 포인트 하나를 고치고 저장 규칙으로 검사한다 */
function edit(doc: StoryDoc, pointId: string, change: (p: SpacePoint) => SpacePoint): SpaceEdit {
  const old = doc.points?.find((p) => p.id === pointId);
  if (!old) return gone();
  const next = parseSpacePoint(change(old));
  return next.ok ? done(put(doc, 'points', doc.points!.map((p) => (p === old ? next.point : p)))) : fail(next.error);
}

export const updateText = (doc: StoryDoc, pointId: string, text: Partial<Pick<SpacePoint, 'title' | 'description' | 'alt'>>) =>
  edit(doc, pointId, (p) => ({ ...p, title: text.title ?? p.title, description: text.description ?? p.description, alt: text.alt ?? p.alt }));
export const setCategory = (doc: StoryDoc, pointId: string, category: SpacePoint['category']) => edit(doc, pointId, (p) => ({ ...p, category }));
/** 지금 버전에서 시점과 캡처를 다시 찍는다. 다른 버전이면 relink */
export const retake = (doc: StoryDoc, pointId: string, view: SceneCamera, capture: SpaceCapture | null) => edit(doc, pointId, (p) => ({ ...p, view, capture }));
/** [] = 선택 전체 취소 (시점만) */
export const setParts = (doc: StoryDoc, pointId: string, partIds: string[]) => edit(doc, pointId, (p) => ({ ...p, source: { ...p.source, partIds: [...new Set(partIds)] } }));
export const setStyle = (doc: StoryDoc, pointId: string, style: Partial<SpaceStyle>) => edit(doc, pointId, (p) => ({ ...p, style: { ...p.style, ...style } }));
export const setHidden = (doc: StoryDoc, pointId: string, hidden: boolean) => edit(doc, pointId, (p) => ({ ...p, hidden }));

/** 지우기 전에 보여줄 것: 연결한 블록과 투어 순번(1부터, 없으면 null). 댓글 수는 서버가 센다 */
export function pointUsage(doc: StoryDoc, pointId: string): { blockIds: string[]; tourStep: number | null } {
  const at = doc.tour?.steps.findIndex((s) => s.pointId === pointId) ?? -1;
  return { blockIds: doc.blocks.filter((b) => b.data.pointIds?.includes(pointId)).map((b) => b.id), tourStep: at < 0 ? null : at + 1 };
}

function setRefs(doc: StoryDoc, block: StoryBlockContent, ids: string[]): StoryDoc {
  const { pointIds: _, ...data } = block.data;
  return { ...doc, blocks: doc.blocks.map((b) => (b === block ? { ...b, data: ids.length ? { ...data, pointIds: ids } : data } : b)) };
}

/** 포인트를 지우고 블록 · 투어의 참조도 지운다 */
export function removePoint(doc: StoryDoc, pointId: string): SpaceEdit {
  if (!doc.points?.some((p) => p.id === pointId)) return gone();
  let next = put(doc, 'points', doc.points.filter((p) => p.id !== pointId));
  for (const id of pointUsage(doc, pointId).blockIds) {
    const block = next.blocks.find((b) => b.id === id)!;
    next = setRefs(next, block, block.data.pointIds!.filter((x) => x !== pointId));
  }
  if (next.tour) next = put(next, 'tour', tourOrNone({ ...next.tour, steps: next.tour.steps.filter((s) => s.pointId !== pointId) }));
  return done(next);
}

// ── 버전
/** 끊긴 포인트를 대상 버전에 다시 잇는다: 부품을 다시 고르고 다시 찍는다 */
export const relink = (doc: StoryDoc, pointId: string, to: { revisionId: string; partIds: string[]; view: SceneCamera; capture: SpaceCapture | null }) =>
  edit(doc, pointId, (p) => ({ ...p, source: { revisionId: to.revisionId, partIds: [...new Set(to.partIds)] }, view: to.view, capture: to.capture, use: 'live' }));
/** changed를 작가가 승인: 부품은 그대로, 기준 버전만 바꾼다 */
export const confirmPoint = (doc: StoryDoc, pointId: string, revisionId: string) => edit(doc, pointId, (p) => ({ ...p, source: { ...p.source, revisionId } }));
export const useCapture = (doc: StoryDoc, pointId: string) => edit(doc, pointId, (p) => ({ ...p, use: 'capture' }));
export const useLive = (doc: StoryDoc, pointId: string) => edit(doc, pointId, (p) => ({ ...p, use: 'live' }));

// ── 블록
export function linkPoint(doc: StoryDoc, blockId: string, pointId: string): SpaceEdit {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block || !POINT_REF_TYPES.includes(block.type)) return fail();
  if (!doc.points?.some((p) => p.id === pointId)) return gone();
  const ids = block.data.pointIds ?? [];
  if (ids.includes(pointId)) return fail();
  if ((block.data.points?.length ?? 0) + ids.length >= SPACE.blockScenes) return full();
  return done(setRefs(doc, block, [...ids, pointId]));
}
/** 연결만 푼다. 포인트는 남는다 */
export function unlinkPoint(doc: StoryDoc, blockId: string, pointId: string): SpaceEdit {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (!block?.data.pointIds?.includes(pointId)) return fail();
  return done(setRefs(doc, block, block.data.pointIds.filter((x) => x !== pointId)));
}
export function reorderPointIds(doc: StoryDoc, blockId: string, pointIds: string[]): SpaceEdit {
  const block = doc.blocks.find((b) => b.id === blockId);
  const now = block?.data.pointIds ?? [];
  if (!block || pointIds.length !== now.length || new Set(pointIds).size !== now.length || !pointIds.every((x) => now.includes(x))) return fail();
  return done(setRefs(doc, block, [...pointIds]));
}

// ── 투어 · 공개
const emptyTour = (): SpaceTour => ({ enabled: false, start: null, steps: [] });
const withTour = (doc: StoryDoc, change: (t: SpaceTour) => SpaceTour): SpaceEdit => done(put(doc, 'tour', tourOrNone(change(doc.tour ?? emptyTour()))));

/** 순서를 정한다. 남는 장면의 시간은 그대로, 새 장면은 기본값 */
export function setTourSteps(doc: StoryDoc, pointIds: string[]): SpaceEdit {
  if (new Set(pointIds).size !== pointIds.length) return fail();
  if (!pointIds.every((id) => doc.points?.some((p) => p.id === id))) return gone();
  const old = new Map((doc.tour?.steps ?? []).map((s) => [s.pointId, s]));
  return withTour(doc, (t) => ({ ...t, steps: pointIds.map((pointId): SpaceStep => old.get(pointId) ?? { pointId, holdMs: SPACE.holdDefaultMs, transitionMs: SPACE.transitionDefaultMs }) }));
}
export function setStepTiming(doc: StoryDoc, pointId: string, timing: { holdMs?: number; transitionMs?: number }): SpaceEdit {
  const step = doc.tour?.steps.find((s) => s.pointId === pointId);
  if (!step) return gone();
  const holdMs = timing.holdMs ?? step.holdMs; const transitionMs = timing.transitionMs ?? step.transitionMs;
  if (!(holdMs >= SPACE.holdMs[0] && holdMs <= SPACE.holdMs[1] && transitionMs >= SPACE.transitionMs[0] && transitionMs <= SPACE.transitionMs[1])) return fail();
  return withTour(doc, (t) => ({ ...t, steps: t.steps.map((s) => (s === step ? { pointId, holdMs, transitionMs } : s)) }));
}
export function setStartView(doc: StoryDoc, view: SceneCamera | null): SpaceEdit {
  const start = view === null ? null : validCamera(view);
  return view !== null && !start ? fail() : withTour(doc, (t) => ({ ...t, start }));
}
/** 켜도 나가는 장면이 둘 미만이면 게시본에는 담기지 않는다 (visibleStory) */
export const enableTour = (doc: StoryDoc, enabled: boolean) => withTour(doc, (t) => ({ ...t, enabled }));
export const removeTour = (doc: StoryDoc): SpaceEdit => done(put(doc, 'tour', undefined));
/** false = 캡처만 공개 */
export const setDisplay3d = (doc: StoryDoc, live: boolean): SpaceEdit => done(put(doc, 'display3d', live ? 'live' : undefined));

/** 새 포인트의 장면 찾기 (comments.story_block_id = SPACE_BLOCK_ID). 사진 장면은 findScene. 저장 문서와 방문자 응답(PublicSpace) 모두 */
export function findSpacePoint<P extends { id: string }>(story: { points?: P[] }, pointId: string | undefined): { index: number; point: P } | null {
  const index = story.points?.findIndex((p) => p.id === pointId) ?? -1;
  return index >= 0 ? { index, point: story.points![index]! } : null;
}

// ── 편집 화면
/** 블록 목록만 바꾼 사본. 3D 칸(points · tour · display3d)은 그대로 — 화면이 {blocks}만 남기면 space: 1 저장이 장면을 전부 지운다 */
export const withBlocks = (doc: StoryDoc, blocks: StoryBlockContent[]): StoryDoc => ({ ...doc, blocks });

/** 편집 액션을 차례로. 하나라도 어긋나면 그 오류 */
export function chain(doc: StoryDoc, ...edits: ((d: StoryDoc) => SpaceEdit)[]): SpaceEdit {
  let now = doc;
  for (const next of edits) { const r = next(now); if (!r.ok) return r; now = r.doc; }
  return done(now);
}

/**
 * 시점 저장 패널이 돌려준 장면을 넣거나 바꾼다. transitionMs를 고쳤으면 관람 순서의 그 장면에 적는다 —
 * 순서에 없는 장면은 투어가 꺼져 있을 때만 끝에 더한다 (켜진 투어는 건드리지 않는다)
 */
export function putPoint(doc: StoryDoc, point: SpacePoint, transitionMs?: number): SpaceEdit {
  const exists = !!doc.points?.some((p) => p.id === point.id);
  return chain(doc,
    ...(exists ? [(d: StoryDoc) => edit(d, point.id, () => point)] : [(d: StoryDoc) => addPoint(d, point)]),
    ...(transitionMs === undefined ? [] : [(d: StoryDoc) => {
      const steps = d.tour?.steps ?? [];
      if (steps.some((s) => s.pointId === point.id)) return setStepTiming(d, point.id, { transitionMs });
      if (d.tour?.enabled) return done(d);
      return chain(d, (x) => setTourSteps(x, [...steps.map((s) => s.pointId), point.id]), (x) => setStepTiming(x, point.id, { holdMs: SCENE_PRESETS.holdDefaultMs, transitionMs }));
    }]));
}

/** 손봐야 하는 장면: 3D로 내보내려 했는데 대상 버전에서 그대로 쓸 수 없는 것 (비공개 · 기존 캡처를 고른 것은 해결된 것) */
export const scenesToFix = (points: SpacePoint[], statuses: PointStatus[]): { point: SpacePoint; status: PointStatus }[] => {
  const by = new Map(statuses.map((s) => [s.pointId, s]));
  return points.flatMap((point) => { const status = by.get(point.id); return status && status.status !== 'ok' && !point.hidden && point.use === 'live' ? [{ point, status }] : []; });
};

// ── 방문자 응답
const camera = (c: SceneCamera): SceneCamera => ({ position: [...c.position], target: [...c.target], fov: c.fov, roll: c.roll, ortho: c.ortho });

/**
 * 게시본의 3D 칸을 방문자에게 보낼 모양으로 새로 만든다 (허용 목록 — 게시 JSON을 그대로 보내지 않는다).
 * 3D 값은 display3d='live' ∧ use='live' ∧ gate='live' ∧ canView(model의 버전)일 때만. canView는 3D를 보낼 장면이 있을 때만 요청마다 묻는다.
 * 게시와 미리보기가 같은 함수를 쓴다
 */
export async function publicSpace(story: StoryDoc, canView: (revisionId: string) => Promise<boolean>): Promise<PublicSpace | null> {
  const shown = (story.points ?? []).filter((p) => !p.hidden && p.capture);
  if (!shown.length) return null;
  const revisionId = story.model?.revisionId;
  const eligible = (p: SpacePoint) => p.use === 'live' && p.gate === 'live';
  const open = story.display3d === 'live' && !!revisionId && shown.some(eligible) && await canView(revisionId);
  const points = shown.map((p): PublicPoint => ({
    id: p.id, category: p.category, title: p.title, description: p.description, alt: p.alt, captureId: p.capture!.mediaId,
    ...(open && eligible(p) ? { live: { partIds: [...p.source.partIds], view: camera(p.view), style: { color: p.style.color, outline: p.style.outline, dim: p.style.dim } } } : {}),
  }));
  const ids = new Set(points.map((p) => p.id));
  const steps = story.tour?.enabled ? story.tour.steps.filter((s) => ids.has(s.pointId)).map((s) => ({ pointId: s.pointId, holdMs: s.holdMs, transitionMs: s.transitionMs })) : [];
  return {
    points, ...(open ? { model: { revisionId: revisionId! } } : {}),
    ...(steps.length >= 2 ? { tour: { ...(open && story.tour!.start ? { start: camera(story.tour!.start) } : {}), steps } } : {}),
  };
}
