// 스토리 쇼케이스 (S03 · W01 · W02): 화면과 서버가 함께 쓰는 순수 부분 — 블록 모양 · 한도 · 검증 · 게시할 내용 · 확대 위치.
// 블록의 자료는 media id로만 참조한다 (주소 · 파일 키는 담지 않는다). id는 만들 때 정하고 바꾸지 않는다 — 장면 댓글(comments.story_block_id · point_id)이 가리킨다.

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
};
export type StoryBlockContent = { id: string; type: StoryType; hidden: boolean; data: StoryData };
/** tourHidden: 게시할 때 숨긴 투어 블록이 있었다 — 작품 화면이 투어를 본문 아래에 되살리지 않는다 (투어 블록이 아예 없으면 예전처럼 아래에 보인다) */
export type StoryDoc = { blocks: StoryBlockContent[]; tourHidden?: boolean };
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

/** 저장 · 읽기에서 같은 모양으로. 모르는 값은 버리고, 한도를 넘거나 id가 겹치면 거절한다 */
export function parseStory(input: unknown): { ok: true; story: StoryDoc } | { ok: false; error: string } {
  try {
    const seen = new Set<string>(); const points = new Set<string>();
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
      return { id: idOf(b.id, seen), type, hidden: b.hidden === true, data };
    });
    if (blocks.filter((b) => b.type === 'tour').length > 1) throw new Bad('Only one tour block can be added.');
    return { ok: true, story: { blocks, ...(obj(input).tourHidden === true ? { tourHidden: true } : {}) } };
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
  } })) };
}

/**
 * 방문자에게 나가는 내용: 숨긴 블록은 빼고(글 · 사진 id도 남기지 않는다), 빈 장면 · 일지 · 블록도 뺀다 (PRD R04).
 * 게시 · 미리보기가 같은 함수를 쓴다
 */
export function visibleStory(story: StoryDoc): StoryDoc {
  const tourHidden = story.blocks.some((b) => b.type === 'tour' && b.hidden);
  return { blocks: story.blocks.filter((b) => !b.hidden).map((b) => ({ ...b, data: {
    ...b.data,
    ...(b.data.points ? { points: b.data.points.filter((p) => p.mediaId || p.title.trim() || p.description.trim()) } : {}),
    ...(b.data.entries ? { entries: b.data.entries.filter((e) => e.mediaId || e.title.trim() || e.text.trim()) } : {}),
  } })).filter((b) => {
    if (b.type === 'related' || b.type === 'tour') return true;
    if (b.type === 'journal') return !!b.data.entries?.length;
    if (b.type === 'compare') return !!(b.data.beforeMediaId || b.data.afterMediaId);
    if (b.type === 'video') return !!b.data.mediaId;
    return !!(b.data.points?.length || b.data.text?.trim());
  }), ...(tourHidden ? { tourHidden: true } : {}) };
}

/** 내용 검사에 넘길 글 전부 */
export const storyTexts = (story: StoryDoc): string[] => story.blocks.flatMap(({ data }) => [
  data.title ?? '', data.text ?? '', data.beforeText ?? '', data.afterText ?? '', ...(data.points ?? []).flatMap((p) => [p.title, p.description, p.alt]), ...(data.entries ?? []).flatMap((e) => [e.title, e.text]),
]).filter((s) => s.trim());

/** 장면 하나 (블록 · 포인트 id가 모두 맞아야 — 지운 장면의 감상을 다른 장면에 붙이지 않는다) */
export function findScene(blocks: StoryBlockContent[], blockId: string | undefined, pointId: string | undefined) {
  const block = blocks.find((b) => b.id === blockId);
  const points = block?.data.points ?? [];
  const index = points.findIndex((p) => p.id === pointId);
  return block && index >= 0 ? { block, index, point: points[index]! } : null;
}

export const sceneHref = (projectId: string, blockId: string, pointId: string) => `/projects/${projectId}?scene=${encodeURIComponent(blockId)}&point=${encodeURIComponent(pointId)}`;
