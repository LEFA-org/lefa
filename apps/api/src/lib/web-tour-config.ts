// 웹 투어 (Media Lab v3.1 R05 · S02 · V01): 화면과 서버가 함께 쓰는 순수 부분 — 저장된 관람 포인트 읽기 · 확대 위치 계산 · 게시본과의 차이.
import { MAX_VIEWPOINTS, VIEWPOINT_ALT_MAX, VIEWPOINT_DESCRIPTION_MAX, VIEWPOINT_TITLE_MAX } from './media-scene/viewpoints';

/** 게시(교체 포함) 횟수: 한 사람 [번, 창 ms] */
export const TOUR_PUBLISH_LIMIT = [20, 3_600_000] as const; // TBD
/** 확대 상한 */
export const TOUR_ZOOM_MAX = 8; // TBD
/** 공개용 사진 사본의 파일 이름 앞머리 — 원본과 사본을 가른다 */
export const TOUR_FILE_PREFIX = 'tour-';

export type TourFocus = { cx: number; cy: number; zoom: number };
/** 포인트 하나: file = 작업이 가리키는 사진(사진 포인트) 또는 2D 캡처(모델 포인트). 캡처가 아직 없으면 null */
export type TourSourcePoint = { id: string; title: string; description: string; /** 대체 설명 (없으면 키도 없다) */ alt?: string; file: string | null; focus: TourFocus | null };
export type TourPoint = { id: string; title: string; description: string; alt?: string; image: number; focus: TourFocus | null };
/** 관람객 · 미리보기가 받는 모양 */
export type TourView = { images: { url: string }[]; points: TourPoint[] };

const num = (v: unknown, min: number, max: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** 저장된 스냅샷의 viewpoints를 읽는다. 모양이 틀린 줄은 버린다. 공개에 쓰지 않는 값(부품 · 카메라 · 복사 출처)은 가져오지 않는다 */
export function readViewpoints(snapshot: unknown): TourSourcePoint[] {
  const list = (snapshot as { viewpoints?: unknown } | null)?.viewpoints;
  if (!Array.isArray(list)) return [];
  const out: TourSourcePoint[] = [];
  const seen = new Set<string>();
  for (const v of list as Record<string, unknown>[]) {
    const s = v?.source as Record<string, unknown> | undefined;
    if (!s || typeof v.id !== 'string' || !v.id || seen.has(v.id) || (s.kind !== 'photo' && s.kind !== 'model')) continue;
    seen.add(v.id);
    const file = s.kind === 'photo' ? s.fileId : s.captureFileId;
    out.push({
      id: v.id.slice(0, 80), title: str(v.title, VIEWPOINT_TITLE_MAX), description: str(v.description, VIEWPOINT_DESCRIPTION_MAX),
      ...(str(v.alt, VIEWPOINT_ALT_MAX) ? { alt: str(v.alt, VIEWPOINT_ALT_MAX) } : {}),
      file: typeof file === 'string' && file ? file : null,
      focus: s.kind === 'photo' ? { cx: num(s.cx, 0, 1, 0.5), cy: num(s.cy, 0, 1, 0.5), zoom: num(s.zoom, 1, TOUR_ZOOM_MAX, 1) } : null,
    });
    if (out.length === MAX_VIEWPOINTS) break;
  }
  return out;
}

/** (cx, cy)를 가운데로 zoom배. 사진 밖이 보이지 않게 가장자리에서 멈춘다. x · y는 사진 크기에 대한 비율, at = 확대한 뒤 그 점이 화면에서 있는 자리 */
export function focusTransform(f: TourFocus): { x: number; y: number; zoom: number; at: { x: number; y: number } } {
  const shift = (c: number) => Math.min(0, Math.max(1 - f.zoom, 0.5 - f.zoom * c)) || 0;
  const x = shift(f.cx); const y = shift(f.cy);
  return { x, y, zoom: f.zoom, at: { x: x + f.zoom * f.cx, y: y + f.zoom * f.cy } };
}

export type TourDiff = {
  added: { id: string; title: string }[]; removed: { id: string; title: string }[];
  /** name = 제목, text = 설명 · 대체 설명, photo = 사진, position = 확대 위치 */
  changed: { id: string; title: string; name: boolean; text: boolean; photo: boolean; position: boolean }[];
  reordered: boolean;
};
type Comparable = { id: string; title: string; description: string; alt?: string; file: string | null; focus: TourFocus | null };
const same = (a: TourFocus | null, b: TourFocus | null) => a?.cx === b?.cx && a?.cy === b?.cy && a?.zoom === b?.zoom;

/** 게시본 → 지금 작업 */
export function diffTour(published: Comparable[], draft: Comparable[]): TourDiff {
  const was = new Map(published.map((p) => [p.id, p])); const now = new Set(draft.map((p) => p.id));
  const changed = draft.flatMap((p) => {
    const o = was.get(p.id); if (!o) return [];
    const c = { id: p.id, title: p.title, name: o.title !== p.title, text: o.description !== p.description || (o.alt ?? '') !== (p.alt ?? ''), photo: o.file !== p.file, position: !same(o.focus, p.focus) };
    return c.name || c.text || c.photo || c.position ? [c] : [];
  });
  const order = (a: Comparable[], keep: (id: string) => boolean) => a.map((p) => p.id).filter(keep).join();
  const brief = (p: Comparable) => ({ id: p.id, title: p.title });
  return {
    added: draft.filter((p) => !was.has(p.id)).map(brief), removed: published.filter((p) => !now.has(p.id)).map(brief), changed,
    reordered: order(published, (id) => now.has(id)) !== order(draft, (id) => was.has(id)),
  };
}
