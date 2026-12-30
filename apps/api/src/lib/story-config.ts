// 스토리 쇼케이스 (S03 · W01 · W02): 화면과 서버가 함께 쓰는 순수 부분 — 블록 모양 · 한도 · 검증 · 게시할 내용 · 확대 위치.
// 블록의 자료는 media id로만 참조한다 (주소 · 파일 키는 담지 않는다). id는 만들 때 정하고 바꾸지 않는다 — 장면 댓글(comments.story_block_id · point_id)이 가리킨다.
// 선택형 3D 칸(points · tour · display3d · model · pointIds, lib/story-space-config)은 비었으면 키를 만들지 않는다 — 옛 문서는 그대로다.

import { STORY_SPACE_LIMITS as SPACE, type SceneCamera, type SpaceCapture, type SpacePoint, type SpaceStep, type SpaceTour, type StoryDocAdd, type Vec3 } from './story-space-config';

/** 길이 · 개수 한도. 전부 임시값(TBD — 주인이 정한다) */
export const STORY_LIMITS = {
  blocks: 20, title: 80, text: 2000, points: 12, pointTitle: 60, pointText: 120, alt: 200, entries: 12, entryText: 500, zoom: 8, compareText: 200,
} as const;
/** 게시(교체 포함) 횟수: 한 사람 [번, 창 ms] */
export const STORY_PUBLISH_LIMIT = [20, 3_600_000] as const; // TBD
export const STORY_UPLOAD_LIMIT = [60, 3_600_000] as const; // TBD
/** 저장 전 대기 (PRD R14) */
export const STORY_AUTOSAVE_MS = 2000;
/** 게시할 때 만든 위치 정보 없는 사본의 파일 이름 앞머리 — /files가 짧게만 캐시하고, 게시 해제 · 교체 때 지운다 */
export const STORY_FILE_PREFIX = 'story-';

export const STORY_TYPES = ['statement', 'tour', 'scene', 'detail', 'technique', 'journal', 'compare', 'video', 'related'] as const;
export type StoryType = (typeof STORY_TYPES)[number];
/** 장면(포인트) 목록을 갖는 블록 — 장면 감상(W02)이 열린다 */
export const POINT_TYPES: readonly StoryType[] = ['detail', 'scene', 'technique'];
/** 3D 포인트를 연결할 수 있는 블록 (data.pointIds) */
export const POINT_REF_TYPES: readonly StoryType[] = ['statement', ...POINT_TYPES];
export const STORY_TYPE_LABEL: Record<StoryType, string> = {
  statement: 'Artist’s words', tour: 'Tour block', scene: 'Scenes and world', detail: 'Detail tour', technique: 'Structure and technique',
  journal: 'Making of', compare: 'Design and real build', video: 'Video', related: 'Related information',
};

export type StoryFocus = { cx: number; cy: number; zoom: number };
export type StoryPoint = { id: string; title: string; description: string; alt: string; mediaId: string | null; focus: StoryFocus | null };
/** journalId = 제작 일지에서 넣은 줄 (같은 기록은 다시 넣으면 바뀐다). mediaIds = 사진 여러 장 (mediaId = 첫 장) */
export type StoryEntry = { id: string; date: string; title: string; text: string; mediaId: string | null; journalId?: string; mediaIds?: string[] };
export const STORY_ENTRY_PHOTOS = 8; // TBD
export type StoryData = {
  title?: string; text?: string; points?: StoryPoint[]; entries?: StoryEntry[];
  beforeMediaId?: string | null; afterMediaId?: string | null; mediaId?: string | null;
  /** 설계와 실물: 쪽마다 구도(가운데 · 배율)와 설명. null = 처음 구도 */
  beforeFocus?: StoryFocus | null; afterFocus?: StoryFocus | null; beforeText?: string; afterText?: string;
  /** 투어 블록: 보여줄 투어(웹 투어 · 3D 둘러보기)와 먼저 보일 것 */
  web?: boolean; model?: boolean; first?: TourKind;
  /** 연결한 3D 포인트 (StoryDoc.points). 사진 장면 뒤에 이 순서로 보인다 */
  pointIds?: string[];
};
export type StoryBlockContent = { id: string; type: StoryType; hidden: boolean; data: StoryData };
/** tourHidden: 게시할 때 숨긴 투어 블록이 있었다 — 작품 화면이 투어를 본문 아래에 되살리지 않는다 (투어 블록이 아예 없으면 예전처럼 아래에 보인다) */
export type StoryDoc = { blocks: StoryBlockContent[]; tourHidden?: boolean } & StoryDocAdd;
export type TourKind = 'web' | '3d';
export const EMPTY_STORY: StoryDoc = { blocks: [] };

const ID = /^[A-Za-z0-9-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

class Bad extends Error {}
const str = (v: unknown, max: number): string => {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string' || v.length > max) throw new Bad('That text is too long.');
  return v;
};
const ref = (v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !UUID.test(v)) throw new Bad('That photo wasn’t found.');
  return v.toLowerCase();
};
const clamp = (v: unknown, min: number, max: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
function focusOf(v: unknown): StoryFocus | null {
  if (!v || typeof v !== 'object') return null;
  const f = obj(v); const zoom = clamp(f.zoom, 1, STORY_LIMITS.zoom, 1);
  return zoom > 1 ? { cx: clamp(f.cx, 0, 1, 0.5), cy: clamp(f.cy, 0, 1, 0.5), zoom } : null;
}
function list(v: unknown, max: number, what: string): Record<string, unknown>[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Bad('Reload the page and try again.');
  if (v.length > max) throw new Bad(what);
  return v.map(obj);
}
function idOf(v: unknown, seen: Set<string>): string {
  if (typeof v !== 'string' || !ID.test(v) || seen.has(v)) throw new Bad('Reload the page and try again.');
  seen.add(v); return v;
}

/** 설계와 실물의 구도: 배율 1이어도 가운데를 옮길 수 있다 (틀에 맞춰 잘린 쪽). 처음 구도면 null */
export function compareFocus(v: unknown): StoryFocus | null {
  if (!v || typeof v !== 'object') return null;
  const f = obj(v); const cx = clamp(f.cx, 0, 1, 0.5); const cy = clamp(f.cy, 0, 1, 0.5); const zoom = clamp(f.zoom, 1, STORY_LIMITS.zoom, 1);
  return cx === 0.5 && cy === 0.5 && zoom === 1 ? null : { cx, cy, zoom };
}

// ── 3D 칸의 파서. 읽기(strict=false)는 깨진 항목과 잘못된 참조만 버리고 한도는 보지 않는다(한도를 낮춰도 읽힌다). 저장(strict)은 거절한다

const PART_ID = /^\d{1,20}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const RELOAD = 'Reload the page and try again.';
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuidOf = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: number, [min, max]: readonly [number, number]) => v >= min && v <= max;

function vec(v: unknown, strict: boolean): Vec3 | null {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(finite)) return null;
  return strict && v.some((n) => Math.abs(n) > SPACE.coord) ? null : [v[0]!, v[1]!, v[2]!];
}
function cameraOf(v: unknown, strict: boolean): SceneCamera | null {
  if (!isObj(v)) return null;
  const position = vec(v.position, strict); const target = vec(v.target, strict); const { fov, roll } = v; const ortho = v.ortho ?? null;
  if (!position || !target || !finite(fov) || !finite(roll) || !(ortho === null || (finite(ortho) && ortho > 0))) return null;
  if (strict && (!within(fov, SPACE.fov) || Math.abs(roll) > SPACE.roll)) return null;
  return { position, target, fov, roll, ortho };
}
/** 목록이 아니면 저장은 거절, 읽기는 없는 것으로 */
function arr(v: unknown, strict: boolean): unknown[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v;
  if (strict) throw new Bad(RELOAD);
  return [];
}
/** 아는 id만, 중복 없이 */
function refs(v: unknown, known: Set<string>, strict: boolean): string[] {
  const out: string[] = []; const seen = new Set<string>();
  for (const id of arr(v, strict)) {
    if (typeof id === 'string' && known.has(id) && !seen.has(id)) { seen.add(id); out.push(id); } else if (strict) throw new Bad(RELOAD);
  }
  return out;
}

/** 포인트 하나. null = 읽을 수 없어 버린다 (저장이면 던진다) */
function pointOf(input: unknown, taken: Set<string>, strict: boolean): SpacePoint | null {
  const fail = (error = RELOAD): null => { if (strict) throw new Bad(error); return null; };
  if (!isObj(input)) return fail();
  const { id } = input; const source = obj(input.source); const revisionId = uuidOf(source.revisionId); const view = cameraOf(input.view, strict);
  if (typeof id !== 'string' || !ID.test(id) || taken.has(id) || !revisionId || !view) return fail();
  const text = (v: unknown, max: number) => (strict ? str(v, max) : typeof v === 'string' ? v : '');
  const partIds: string[] = [];
  const unique = new Set<string>();
  for (const x of arr(source.partIds, strict)) {
    if (typeof x === 'string' && PART_ID.test(x) && !unique.has(x)) { unique.add(x); partIds.push(x); } else fail();
  }
  if (strict && partIds.length > SPACE.parts) return fail();
  const style = obj(input.style);
  const color = typeof style.color === 'string' && COLOR.test(style.color) ? style.color : null;
  const dim = finite(style.dim) ? style.dim : SPACE.dimDefault;
  if (strict && ((style.color != null && !color) || !within(dim, SPACE.dim))) return fail();
  let capture: SpaceCapture | null = null;
  if (input.capture != null) {
    const c = obj(input.capture); const mediaId = uuidOf(c.mediaId); const at = uuidOf(c.revisionId);
    if (mediaId && at) capture = { mediaId, revisionId: at }; else if (strict) return fail();
  }
  if (strict && ((input.category !== 'detail' && input.category !== 'story') || (input.use !== 'live' && input.use !== 'capture'))) return fail();
  taken.add(id);
  return {
    id, category: input.category === 'story' ? 'story' : 'detail',
    title: text(input.title, STORY_LIMITS.pointTitle), description: text(input.description, STORY_LIMITS.pointText), alt: text(input.alt, STORY_LIMITS.alt),
    hidden: input.hidden === true, source: { revisionId, partIds }, view,
    style: { color, outline: style.outline !== false, dim }, capture, use: input.use === 'capture' ? 'capture' : 'live',
    ...(input.gate === 'live' || input.gate === 'capture' ? { gate: input.gate } : {}),
  };
}

function tourOf(input: unknown, known: Set<string>, strict: boolean): SpaceTour | null {
  if (input === undefined || input === null) return null;
  if (!isObj(input)) { if (strict) throw new Bad(RELOAD); return null; }
  const start = cameraOf(input.start, strict);
  if (strict && input.start != null && !start) throw new Bad(RELOAD);
  const steps: SpaceStep[] = []; const seen = new Set<string>();
  for (const raw of arr(input.steps, strict)) {
    const x = obj(raw); const pointId = x.pointId;
    if (typeof pointId !== 'string' || !known.has(pointId) || seen.has(pointId)) { if (strict) throw new Bad(RELOAD); continue; }
    const holdMs = finite(x.holdMs) ? x.holdMs : SPACE.holdDefaultMs; const transitionMs = finite(x.transitionMs) ? x.transitionMs : SPACE.transitionDefaultMs;
    if (strict && (!within(holdMs, SPACE.holdMs) || !within(transitionMs, SPACE.transitionMs))) throw new Bad(RELOAD);
    seen.add(pointId); steps.push({ pointId, holdMs, transitionMs });
  }
  const enabled = input.enabled === true;
  return enabled || start || steps.length ? { enabled, start, steps } : null;
}

/** 포인트 하나를 저장 규칙으로 검사한다 (편집 액션) */
export function parseSpacePoint(input: unknown): { ok: true; point: SpacePoint } | { ok: false; error: string } {
  try {
    return { ok: true, point: pointOf(input, new Set(), true)! };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}
/** 카메라가 저장 규칙에 맞는지 */
export const validCamera = (v: unknown): SceneCamera | null => cameraOf(v, true);

/**
 * 저장 · 읽기에서 같은 모양 · 같은 키 순서로. 모르는 값은 버리고, 블록 · 사진 장면은 한도를 넘거나 id가 겹치면 거절한다.
 * 3D 칸은 strict(저장)일 때만 한도와 잘못된 참조를 거절한다
 */
export function parseStory(input: unknown, { strict = false }: { strict?: boolean } = {}): { ok: true; story: StoryDoc } | { ok: false; error: string } {
  try {
    const seen = new Set<string>(); const points = new Set<string>(); const linked: { data: StoryData; raw: unknown }[] = [];
    const blocks = list(obj(input).blocks, STORY_LIMITS.blocks, 'You can’t add more blocks.').map((b): StoryBlockContent => {
      const type = b.type as StoryType;
      if (!STORY_TYPES.includes(type)) throw new Bad('Reload the page and try again.');
      const d = obj(b.data); const data: StoryData = { title: str(d.title, STORY_LIMITS.title) };
      if (type !== 'journal' && type !== 'related' && type !== 'tour') data.text = str(d.text, STORY_LIMITS.text);
      if (POINT_TYPES.includes(type)) data.points = list(d.points, STORY_LIMITS.points, 'You can’t add more scenes.').map((p) => ({
        id: idOf(p.id, points), title: str(p.title, STORY_LIMITS.pointTitle), description: str(p.description, STORY_LIMITS.pointText), alt: str(p.alt, STORY_LIMITS.alt), mediaId: ref(p.mediaId), focus: focusOf(p.focus),
      }));
      if (type === 'journal') {
        const ids = new Set<string>();
        data.entries = list(d.entries, STORY_LIMITS.entries, 'You can’t add more entries.').map((e) => {
          const mediaId = ref(e.mediaId); const journalId = typeof e.journalId === 'string' && UUID.test(e.journalId) ? e.journalId.toLowerCase() : null;
          const many = Array.isArray(e.mediaIds) ? e.mediaIds.slice(0, STORY_ENTRY_PHOTOS).map(ref).filter((x): x is string => !!x) : [];
          return {
            id: idOf(e.id, ids), date: typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : '', title: str(e.title, STORY_LIMITS.title), text: str(e.text, STORY_LIMITS.entryText), mediaId,
            ...(journalId ? { journalId } : {}),
            // 전시 구성에서 사진을 바꾸거나 빼면 (첫 장이 달라지면) 나머지 장도 따라가지 않는다
            ...(mediaId && many[0] === mediaId ? { mediaIds: many } : {}),
          };
        });
      }
      if (type === 'compare') {
        data.beforeMediaId = ref(d.beforeMediaId); data.afterMediaId = ref(d.afterMediaId);
        data.beforeFocus = compareFocus(d.beforeFocus); data.afterFocus = compareFocus(d.afterFocus);
        data.beforeText = str(d.beforeText, STORY_LIMITS.compareText); data.afterText = str(d.afterText, STORY_LIMITS.compareText);
      }
      if (type === 'tour') {
        const web = d.web !== false; const model = d.model !== false; const none = !web && !model;
        data.web = web || none; data.model = model || none; data.first = d.first === '3d' ? '3d' : 'web';
      }
      if (type === 'video') data.mediaId = ref(d.mediaId);
      if (POINT_REF_TYPES.includes(type) && d.pointIds !== undefined) linked.push({ data, raw: d.pointIds });
      return { id: idOf(b.id, seen), type, hidden: b.hidden === true, data };
    });
    if (blocks.filter((b) => b.type === 'tour').length > 1) throw new Bad('Only one tour block can be added.');

    // 3D 포인트: id는 사진 장면과 합쳐서 겹치지 않는다. 블록 · 투어의 참조는 있는 것만
    const rawPoints = arr(obj(input).points, strict);
    if (strict && rawPoints.length > SPACE.points) throw new Bad('You can’t add more scenes.');
    const taken = new Set(points);
    const space = rawPoints.map((p) => pointOf(p, taken, strict)).filter((p): p is SpacePoint => !!p);
    const known = new Set(space.map((p) => p.id));
    for (const { data, raw } of linked) {
      const ids = refs(raw, known, strict);
      if (strict && (data.points?.length ?? 0) + ids.length > SPACE.blockScenes) throw new Bad('You can’t add more scenes.');
      if (ids.length) data.pointIds = ids;
    }
    const tour = tourOf(obj(input).tour, known, strict);
    const model = uuidOf(obj(obj(input).model).revisionId);
    return { ok: true, story: {
      blocks, ...(obj(input).tourHidden === true ? { tourHidden: true } : {}), ...(space.length ? { points: space } : {}), ...(tour ? { tour } : {}),
      ...(obj(input).display3d === 'live' ? { display3d: 'live' as const } : {}), ...(model ? { model: { revisionId: model } } : {}),
    } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}

/** 이 블록이 가리키는 media id (종류를 나눠서 — 사진 자리에 동영상이 오지 않게) */
export function mediaRefs(story: StoryDoc): { images: string[]; videos: string[] } {
  const images = new Set<string>(); const videos = new Set<string>();
  for (const { type, data } of story.blocks) {
    for (const x of [...(data.points ?? []), ...(data.entries ?? [])]) if (x.mediaId) images.add(x.mediaId);
    for (const e of data.entries ?? []) for (const id of e.mediaIds ?? []) images.add(id);
    for (const id of [data.beforeMediaId, data.afterMediaId]) if (id) images.add(id);
    if (type === 'video' && data.mediaId) videos.add(data.mediaId);
  }
  for (const p of story.points ?? []) if (p.capture) images.add(p.capture.mediaId);
  return { images: [...images], videos: [...videos] };
}

/** media id를 바꾼 사본 (게시할 때 위치 정보를 지운 사본으로) */
export function mapMedia(story: StoryDoc, map: (id: string) => string): StoryDoc {
  const m = (id: string | null | undefined) => (id ? map(id) : null);
  return { ...story, blocks: story.blocks.map((b) => ({ ...b, data: {
    ...b.data,
    ...(b.data.points ? { points: b.data.points.map((p) => ({ ...p, mediaId: m(p.mediaId) })) } : {}),
    ...(b.data.entries ? { entries: b.data.entries.map((e) => ({ ...e, mediaId: m(e.mediaId), ...(e.mediaIds ? { mediaIds: e.mediaIds.map(map) } : {}) })) } : {}),
    ...(b.type === 'compare' ? { beforeMediaId: m(b.data.beforeMediaId), afterMediaId: m(b.data.afterMediaId) } : {}),
    ...(b.type === 'video' ? { mediaId: m(b.data.mediaId) } : {}),
  } })), ...(story.points ? { points: story.points.map((p) => (p.capture ? { ...p, capture: { ...p.capture, mediaId: map(p.capture.mediaId) } } : p)) } : {}) };
}

const withPointIds = (data: StoryData, ids: string[]): StoryData => {
  const { pointIds: _, ...rest } = data;
  return ids.length ? { ...rest, pointIds: ids } : rest;
};

/**
 * 방문자에게 나가는 3D 칸: 비공개 · 캡처 없는 포인트, 숨긴 블록에만 연결되고 투어에도 없는 포인트는 뺀다.
 * 투어는 켰고 나가는 장면이 둘 이상일 때만. display3d · model은 나가는 포인트가 있을 때만
 */
function visibleSpace(story: StoryDoc): StoryDocAdd {
  const ready = (story.points ?? []).filter((p) => !p.hidden && p.capture);
  const has = new Set(ready.map((p) => p.id));
  const steps = story.tour?.enabled ? story.tour.steps.filter((x) => has.has(x.pointId)) : [];
  const toured = new Set(steps.length >= 2 ? steps.map((x) => x.pointId) : []);
  const linkedBy = (hidden: boolean) => new Set(story.blocks.filter((b) => b.hidden === hidden).flatMap((b) => b.data.pointIds ?? []));
  const shown = linkedBy(false); const tucked = linkedBy(true);
  const points = ready.filter((p) => !tucked.has(p.id) || shown.has(p.id) || toured.has(p.id));
  if (!points.length) return {};
  return {
    points, ...(toured.size ? { tour: { enabled: true, start: story.tour!.start, steps } } : {}),
    ...(story.display3d ? { display3d: story.display3d } : {}), ...(story.model ? { model: story.model } : {}),
  };
}

/**
 * 방문자에게 나가는 내용: 숨긴 블록은 빼고(글 · 사진 id도 남기지 않는다), 빈 장면 · 일지 · 블록도 뺀다 (PRD R04).
 * 나가는 3D 포인트를 연결한 블록은 글이 없어도 남는다. 게시 · 미리보기가 같은 함수를 쓴다
 */
export function visibleStory(story: StoryDoc): StoryDoc {
  const tourHidden = story.blocks.some((b) => b.type === 'tour' && b.hidden);
  const space = visibleSpace(story);
  const out = new Set((space.points ?? []).map((p) => p.id));
  return { blocks: story.blocks.filter((b) => !b.hidden).map((b) => ({ ...b, data: withPointIds({
    ...b.data,
    ...(b.data.points ? { points: b.data.points.filter((p) => p.mediaId || p.title.trim() || p.description.trim()) } : {}),
    ...(b.data.entries ? { entries: b.data.entries.filter((e) => e.mediaId || e.title.trim() || e.text.trim()) } : {}),
  }, b.data.pointIds?.filter((id) => out.has(id)) ?? []) })).filter(showsSomething), ...(tourHidden ? { tourHidden: true } : {}), ...space };
}
/** 방문자에게 보일 것이 있는 블록 */
function showsSomething(b: StoryBlockContent): boolean {
  if (b.type === 'related' || b.type === 'tour') return true;
  if (b.type === 'journal') return !!b.data.entries?.length;
  if (b.type === 'compare') return !!(b.data.beforeMediaId || b.data.afterMediaId);
  if (b.type === 'video') return !!b.data.mediaId;
  return !!(b.data.points?.length || b.data.text?.trim() || b.data.pointIds?.length);
}
/** 게시본의 블록에서 나가는 3D 장면의 연결만 남긴다. 남는 것이 없는 블록은 뺀다 (3D를 내보내지 않으면 ids는 빈 것) */
export const linkedBlocks = (blocks: StoryBlockContent[], ids: Set<string>): StoryBlockContent[] =>
  blocks.map((b) => (b.data.pointIds ? { ...b, data: withPointIds(b.data, b.data.pointIds.filter((id) => ids.has(id))) } : b)).filter(showsSomething);
/** 게시할 것이 있는지 (블록 · 숨긴 투어 · 3D 포인트) */
export const storyHasContent = (story: StoryDoc): boolean => !!(story.blocks.length || story.tourHidden || story.points?.length);

/** 3D 칸을 뺀 사본 */
export function withoutSpace(story: StoryDoc): StoryDoc {
  const { points: _p, tour: _t, display3d: _d, model: _m, blocks, ...rest } = story;
  return { blocks: blocks.map((b) => (b.data.pointIds ? { ...b, data: withPointIds(b.data, []) } : b)), ...rest };
}

/** story의 글 · 사진에 from의 3D 칸을 얹는다 (pointIds는 블록 id로 맞춘다). 새 칸을 모르는 저장 · 플래그가 꺼진 저장과 게시가 쓴다 */
export function mergeSpace(story: StoryDoc, from: StoryDoc): StoryDoc {
  const plain = withoutSpace(story);
  const links = new Map(from.blocks.map((b) => [b.id, b.data.pointIds]));
  const { points, tour, display3d, model } = from;
  return {
    ...plain,
    blocks: plain.blocks.map((b) => { const ids = links.get(b.id); return ids && POINT_REF_TYPES.includes(b.type) ? { ...b, data: withPointIds(b.data, ids) } : b; }),
    ...(points ? { points } : {}), ...(tour ? { tour } : {}), ...(display3d ? { display3d } : {}), ...(model ? { model } : {}),
  };
}

/** 사진 장면과 연결한 3D 장면을 합쳐 한 블록의 한도를 넘는 블록이 있는지 */
export const tooManyScenes = (blocks: StoryBlockContent[]): boolean => blocks.some((b) => !!b.data.pointIds && (b.data.points?.length ?? 0) + b.data.pointIds.length > SPACE.blockScenes);

/** 게시 때 붙는 값(model · gate)을 뺀 사본 — 초안에는 저장하지 않고, 게시본과 견줄 때도 뺀다 */
export function withoutPublishFields(story: StoryDoc): StoryDoc {
  const { model: _, ...rest } = story;
  return rest.points ? { ...rest, points: rest.points.map(({ gate: _g, ...p }) => p) } : rest;
}

/** 내용 검사에 넘길 글 전부 */
export const storyTexts = (story: StoryDoc): string[] => [...story.blocks.flatMap(({ data }) => [
  data.title ?? '', data.text ?? '', data.beforeText ?? '', data.afterText ?? '', ...(data.points ?? []).flatMap((p) => [p.title, p.description, p.alt]), ...(data.entries ?? []).flatMap((e) => [e.title, e.text]),
]), ...(story.points ?? []).flatMap((p) => [p.title, p.description, p.alt])].filter((s) => s.trim());

/** 장면 하나 (블록 · 포인트 id가 모두 맞아야 — 지운 장면의 감상을 다른 장면에 붙이지 않는다) */
export function findScene(blocks: StoryBlockContent[], blockId: string | undefined, pointId: string | undefined) {
  const block = blocks.find((b) => b.id === blockId);
  const points = block?.data.points ?? [];
  const index = points.findIndex((p) => p.id === pointId);
  return block && index >= 0 ? { block, index, point: points[index]! } : null;
}

export const sceneHref = (projectId: string, blockId: string, pointId: string) => `/projects/${projectId}?scene=${encodeURIComponent(blockId)}&point=${encodeURIComponent(pointId)}`;
