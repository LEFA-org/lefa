// 관람 포인트의 순수 규칙 (PRD v3.1 R02 · R03): 추가 · 수정 · 순서 · 삭제, 카드뉴스 페이지, 영상 장면, 원본 비교. 서버 · 편집기 · 테스트가 같이 쓴다.
import { DEFAULT_MEDIA_CLIP } from './media-clip';
import { createClip, createScene, createTrack, emptySnapshot } from './ops';
import { placeScenes, photoScene, titleBox } from './photo-templates';
import { stillSnapshot } from './still';
import { SLOT_STYLE } from './title-slot';
import { DEFAULT_FPS, secondsToFrames, sortedScenes, type Box, type MediaAspect, type ProjectSnapshot, type Scene, type Track } from './schema';
import { MEDIA_CONFIG } from '../media-config';
import { wrappedLineCount } from './text-measure';
import type { OpResult } from './ops';
import { VIEWPOINT_ZOOM } from './viewpoint-check';
import { MAX_VIEWPOINTS, VIEWPOINT_ALT_MAX, VIEWPOINT_DESCRIPTION_MAX, VIEWPOINT_TITLE_MAX, type PhotoViewpointSource, type Viewpoint } from './viewpoints';

/** 영상의 장면 길이 (초). TBD */
export const VIEWPOINT_VIDEO = { wholeS: 2, moveS: 0.8, holdS: 2 } as const;
/** 자막이 길면 줄을 늘린다: 가장 많은 줄 수. TBD */
export const VIEWPOINT_CAPTION_LINES = { title: 2, sub: 4 } as const;
/** 자르지 않고 보여 주는 장면(캡처)의 천천히 다가가기. TBD */
export const VIEWPOINT_WHOLE_ZOOM = 1.05;
/** 밝은 캡처 위에서도 읽히게 */
const CAPTION_SHADOW = { color: '#000000', blur: 24, dx: 0, dy: 2 } as const;
export const CARD_RATIOS = ['4:5', '1:1'] as const;
export type ViewpointFormat = 'card-news' | 'tour-video';

export type PhotoViewpoint = Viewpoint & { source: PhotoViewpointSource };
export const isPhotoViewpoint = (p: Viewpoint): p is PhotoViewpoint => p.source.kind === 'photo';
export const viewpointsOf = (s: ProjectSnapshot): Viewpoint[] => s.viewpoints ?? [];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const cleanSource = (src: PhotoViewpointSource): PhotoViewpointSource => ({ kind: 'photo', fileId: src.fileId, cx: clamp(src.cx, 0, 1), cy: clamp(src.cy, 0, 1), zoom: clamp(src.zoom, VIEWPOINT_ZOOM.min, VIEWPOINT_ZOOM.max), ...(src.whole ? { whole: true as const } : {}) });

/**
 * 원본 사진이 빠졌거나(파일에서 지움) 바뀐(장면이 다른 사진을 쓴다) 포인트의 id — 편집기가 다시 지정해 달라고 한다.
 * 장면이 사진을 하나도 쓰지 않으면(모델만 있는 영상) 프로젝트에 있는 사진이면 된다
 */
export function invalidViewpointIds(s: ProjectSnapshot): string[] {
  const images = new Set(s.assets.filter((a) => a.kind === 'image').map((a) => a.id));
  // 영상으로 만든 작업의 포인트 장면은 포인트를 따라 만든 것이라 "지금 쓰는 사진"의 근거가 아니다
  const used = new Set(s.scenes.filter((x) => s.viewpointFormat !== 'tour-video' || !x.id.startsWith('scene-vp-')).flatMap((x) => x.assetRefs).filter((id) => images.has(id)));
  /** 그 포인트의 장면에서 사진을 바꿨다 (영상으로 만든 작업) */
  const swapped = (p: PhotoViewpoint) => {
    const own = s.viewpointFormat === 'tour-video' ? s.scenes.find((x) => x.id === `scene-vp-${p.id}`) : undefined;
    return !!own && !own.assetRefs.includes(p.source.fileId);
  };
  return viewpointsOf(s).filter((p) => isPhotoViewpoint(p) && (!images.has(p.source.fileId) || swapped(p) || (used.size > 0 && !used.has(p.source.fileId)))).map((p) => p.id);
}

/**
 * 사람이 포인트를 어느 사진에 지정했으면 그 작업이 쓰는 사진으로 적는다: 카드뉴스는 정지 장면의 사진 목록에 더하고(그리는 것은 첫 사진),
 * 영상은 그 포인트 장면의 사진을 바꾼다. 다른 작업은 그대로
 */
function withPointPhoto(s: ProjectSnapshot, pointId: string, fileId: string): ProjectSnapshot {
  if (s.viewpointFormat === 'card-news') return { ...s, scenes: s.scenes.map((x, i) => (i || x.assetRefs.includes(fileId) ? x : { ...x, assetRefs: [...x.assetRefs, fileId] })) };
  if (s.viewpointFormat === 'tour-video') return { ...s, scenes: s.scenes.map((x) => (x.id === `scene-vp-${pointId}` ? { ...x, assetRefs: [fileId] } : x)) };
  return s;
}

/** 영상으로 만든 작업이면 장면을 포인트에 맞춘다 (자막은 남긴다 — resetCaptions의 포인트만 새 문구로) */
function done(s: ProjectSnapshot, viewpoints: Viewpoint[], resetCaptions: string[] = []): OpResult {
  const next = { ...s, viewpoints };
  return next.viewpointFormat === 'tour-video' ? syncViewpointVideo(next, resetCaptions) : { ok: true, snapshot: next };
}

export type NewViewpoint = { id: string; fileId: string; cx: number; cy: number; zoom?: number; title?: string; description?: string };
export function addViewpoint(s: ProjectSnapshot, p: NewViewpoint): OpResult {
  const list = viewpointsOf(s);
  if (list.length >= MAX_VIEWPOINTS || list.some((x) => x.id === p.id)) return { ok: false, reason: 'out-of-range' };
  if (!s.assets.some((a) => a.id === p.fileId && a.kind === 'image')) return { ok: false, reason: 'asset-gone' };
  return done(withPointPhoto(s, p.id, p.fileId), [...list, { id: p.id, title: (p.title ?? '').slice(0, VIEWPOINT_TITLE_MAX), description: (p.description ?? '').slice(0, VIEWPOINT_DESCRIPTION_MAX), source: cleanSource({ kind: 'photo', fileId: p.fileId, cx: p.cx, cy: p.cy, zoom: p.zoom ?? VIEWPOINT_ZOOM.initial }) }]);
}

export type ViewpointPatch = { title?: string; description?: string; alt?: string; fileId?: string; cx?: number; cy?: number; zoom?: number };
/** 문구 고치기 · 사진 위 다시 지정 · 확대 */
export function updateViewpoint(s: ProjectSnapshot, id: string, patch: ViewpointPatch): OpResult {
  const p = viewpointsOf(s).find((x) => x.id === id);
  if (!p || !isPhotoViewpoint(p)) return { ok: false, reason: 'not-found' };
  if (patch.fileId !== undefined && !s.assets.some((a) => a.id === patch.fileId && a.kind === 'image')) return { ok: false, reason: 'asset-gone' };
  const { title, description, alt, ...at } = patch;
  // 영역이나 확대를 고르면 "전체 그대로"가 아니다
  const { whole: _whole, ...framed } = p.source;
  const from = at.cx !== undefined || at.cy !== undefined || at.zoom !== undefined ? framed : p.source;
  const next: Viewpoint = { ...p, ...(title !== undefined ? { title: title.slice(0, VIEWPOINT_TITLE_MAX) } : {}), ...(description !== undefined ? { description: description.slice(0, VIEWPOINT_DESCRIPTION_MAX) } : {}), ...(alt !== undefined ? { alt: alt.slice(0, VIEWPOINT_ALT_MAX) } : {}), source: cleanSource({ ...from, ...at }) };
  const at2 = patch.fileId !== undefined ? withPointPhoto(s, id, patch.fileId) : s;
  return done(at2, viewpointsOf(s).map((x) => (x.id === id ? next : x)), title !== undefined || description !== undefined ? [id] : []);
}

export function moveViewpoint(s: ProjectSnapshot, from: number, to: number): OpResult {
  const list = [...viewpointsOf(s)];
  if (!list[from] || to < 0 || to >= list.length) return { ok: false, reason: 'not-found' };
  const [m] = list.splice(from, 1); list.splice(to, 0, m!);
  return done(s, list);
}

export function removeViewpoint(s: ProjectSnapshot, id: string): OpResult {
  if (!viewpointsOf(s).some((p) => p.id === id)) return { ok: false, reason: 'not-found' };
  return done(s, viewpointsOf(s).filter((p) => p.id !== id));
}

/** 포인트의 자막 자리: 한 줄이면 제목 칸 그대로, 길면 아래에서 위로 줄만큼 늘린다. 제목만 두는 작업은 제목이 맨 아래 */
function captionBoxes(s: ProjectSnapshot, p: PhotoViewpoint): { title: Box; sub: Box } {
  const base = titleBox(s.aspect) as { title: Box; sub: Box };
  const [W] = MEDIA_CONFIG.image.size[s.aspect]; const k = Math.min(...MEDIA_CONFIG.image.size[s.aspect]) / 1080;
  const lines = (slot: 'title' | 'sub', text: string) => Math.min(VIEWPOINT_CAPTION_LINES[slot], wrappedLineCount(text.trim(), base[slot].w * W, SLOT_STYLE[slot].size * k, SLOT_STYLE[slot].weight));
  const bottom = base.sub.y + base.sub.h;
  const subH = base.sub.h * lines('sub', p.description); const titleH = base.title.h * lines('title', p.title);
  const titleBottom = s.viewpointTitleOnly ? bottom : bottom - subH;
  return { sub: { ...base.sub, y: bottom - subH, h: subH }, title: { ...base.title, y: titleBottom - titleH, h: titleH } };
}

// ── 영상: 전체 → 포인트 순 ──
const captionId = (slot: 'title' | 'sub', pointId: string) => `text-vp-${slot}-${pointId}`;
const CAPTION_TRACKS = { title: 'track-vp-title', sub: 'track-vp-sub' } as const;

export function syncViewpointVideo(s: ProjectSnapshot, resetCaptions: string[] = [], holdS: number = VIEWPOINT_VIDEO.holdS): OpResult {
  const fps = s.fps; const invalid = new Set(invalidViewpointIds(s));
  const old = new Map(s.scenes.map((x) => [x.id, x]));
  // 다시 지정이 필요한 포인트는 만들어 둔 장면이 있으면 그대로 두고, 없으면 만들지 않는다
  const points = viewpointsOf(s).filter((p): p is PhotoViewpoint => isPhotoViewpoint(p) && (!invalid.has(p.id) || old.has(`scene-vp-${p.id}`)));
  const move = Math.max(1, secondsToFrames(VIEWPOINT_VIDEO.moveS, fps));
  const background = s.scenes[0]?.environment.background ?? 'studio_dark';
  /** 같은 장면이 있으면 사람이 고친 길이 · 전환 · 배경은 남긴다 */
  const keep = (next: Scene): Scene => { const o = old.get(next.id); return o ? { ...next, name: o.name, durationFrames: o.durationFrames, environment: o.environment, transition: o.transition } : next; };
  const first = points[0]?.source.fileId ?? s.assets.find((a) => a.kind === 'image')?.id;
  const whole = keep(photoScene({ id: 'scene-vp-whole', name: 'Whole', order: 0, durationFrames: secondsToFrames(VIEWPOINT_VIDEO.wholeS, fps), assetRefs: first ? [first] : [], mediaClip: { ...DEFAULT_MEDIA_CLIP, fit: 'fit', end: 'loop' } }, background));
  const scenes = points.map((p, i) => {
    const prev = points[i - 1]?.source.fileId === p.source.fileId ? points[i - 1]!.source : null;
    if (invalid.has(p.id)) return old.get(`scene-vp-${p.id}`)!;
    return keep(photoScene({
      id: `scene-vp-${p.id}`, name: `Point ${i + 1}`, order: i + 1, durationFrames: move + secondsToFrames(holdS, fps), assetRefs: [p.source.fileId], mediaClip: { ...DEFAULT_MEDIA_CLIP, fit: p.source.whole ? 'fit' : 'fill', end: 'loop' },
      mediaMotion: p.source.whole ? { zoomFrom: 1, zoomTo: VIEWPOINT_WHOLE_ZOOM, easing: 'ease-in-out' }
        : { zoomFrom: prev?.zoom ?? 1, zoomTo: p.source.zoom, easing: 'ease-in-out', focus: { from: prev ? { x: prev.cx, y: prev.cy } : { x: 0.5, y: 0.5 }, to: { x: p.source.cx, y: p.source.cy } }, ...(prev ? {} : { fromFit: true }), moveFrames: move },
    }, background));
  }).map((x, i) => ({ ...x, order: i + 1 }));
  const others = sortedScenes(s.scenes).filter((x) => !x.id.startsWith('scene-vp-'));
  const list = [...(s.viewpointNoWhole && scenes.length ? [] : [whole]), ...scenes, ...others].map((x, i) => ({ ...x, order: i }));
  // 자막은 따로 다시 놓는다 (사람이 고친 글자 · 모양은 클립에서 가져온다)
  const clips = new Map(s.tracks.flatMap((t) => t.clips).map((c) => [c.id, c]));
  const bare = { ...s, tracks: s.tracks.filter((t) => t.id !== CAPTION_TRACKS.title && t.id !== CAPTION_TRACKS.sub) };
  const slots = s.viewpointTitleOnly ? (['title'] as const) : (['title', 'sub'] as const);
  const placed = placeScenes(bare, list);
  if (!placed.ok) return placed;
  const at = new Map(placed.snapshot.scenes.map((x) => [x.id, x]));
  const track = (slot: 'title' | 'sub'): Track | null => {
    const made = points.flatMap((p) => {
      const sc = at.get(`scene-vp-${p.id}`)!; const content = slot === 'title' ? p.title : p.description;
      const prev = resetCaptions.includes(p.id) ? undefined : clips.get(captionId(slot, p.id));
      // 이미 있던 장면에 자막이 없으면 사람이 지운 것
      if (!prev && !resetCaptions.includes(p.id) && old.has(sc.id)) return [];
      if (!prev && !content.trim()) return [];
      const style = { size: SLOT_STYLE[slot].size, weight: SLOT_STYLE[slot].weight, color: background === 'studio_dark' || background === 'brick_red' ? '#ffffff' : '#161616', align: 'left' as const };
      const base = prev ?? createClip({ id: captionId(slot, p.id), type: 'text', startFrame: 0, durationFrames: sc.durationFrames, box: captionBoxes(s, p)[slot], text: { binding: 'custom', content }, textStyle: p.source.whole ? { ...style, shadow: CAPTION_SHADOW } : style });
      return [{ ...base, startFrame: sc.startFrame, durationFrames: sc.durationFrames, inFrame: 0, outFrame: sc.durationFrames, fadeInFrames: Math.min(base.fadeInFrames, Math.floor(sc.durationFrames / 3)), fadeOutFrames: Math.min(base.fadeOutFrames, Math.floor(sc.durationFrames / 3)) }];
    });
    return made.length ? createTrack({ id: CAPTION_TRACKS[slot], type: 'text', name: slot === 'title' ? 'Title' : 'Second line', zIndex: slot === 'title' ? 13 : 14, clips: made }) : null;
  };
  const added = slots.map(track).filter((t): t is Track => !!t);
  return { ok: true, snapshot: { ...placed.snapshot, tracks: [...placed.snapshot.tracks, ...added] } };
}

// ── 다른 형식 만들기 ──
export type ConvertFormat = 'card-news' | 'video' | 'photo';
/** points는 순서 그대로, fileId는 새 작업의 파일 id. includeWhole = "전체 보기"를 넣는다 (기본 넣음) */
export type ConvertSeed = { format: ConvertFormat; points: PhotoViewpoint[]; title: string | null; creator: string | null; aspect?: MediaAspect; includeWhole?: boolean; fps?: number; /** 영상: 장면이 머무는 시간 */ holdS?: number; /** 영상: 자막은 제목만 */ titleOnly?: boolean };
export function viewpointSnapshot(o: ConvertSeed): ProjectSnapshot {
  const assets = [...new Set(o.points.map((p) => p.source.fileId))].map((id) => ({ id, kind: 'image' as const }));
  const fps = o.fps ?? DEFAULT_FPS;
  const noWhole = o.includeWhole === false ? { viewpointNoWhole: true } : {};
  if (o.format === 'card-news') {
    const s = stillSnapshot({ aspect: o.aspect === '1:1' ? '1:1' : '4:5', photoAssetId: assets[0]?.id ?? null, title: o.title, creator: o.creator, fps });
    // 정지 장면은 첫 사진을 그리고, 카드에 쓰는 사진을 모두 적어 둔다 (장면에서 사진을 바꾸면 예전 사진의 포인트가 다시 지정을 요청한다)
    return { ...s, assets, scenes: s.scenes.map((x) => ({ ...x, assetRefs: assets.map((a) => a.id) })), viewpoints: o.points, viewpointFormat: 'card-news', ...noWhole };
  }
  if (o.format === 'photo') {
    // 사진 한 장: 포인트가 있으면 그곳을 확대한 채 멈춘 장면, 전체 보기면 사진 전체
    const p = o.includeWhole ? null : o.points[0] ?? null;
    const s = stillSnapshot({ aspect: o.aspect ?? '4:5', photoAssetId: assets[0]?.id ?? null, title: o.title, creator: o.creator, fps });
    const at = p && !p.source.whole ? { x: p.source.cx, y: p.source.cy } : null;
    // 사진이 여럿이면 카드처럼 모두 적어 둔다 (그리는 것은 첫 사진 — 다른 사진의 포인트가 다시 지정을 요청하지 않게)
    return { ...s, assets, viewpoints: o.points, scenes: s.scenes.map((x) => ({
      ...x, ...(assets.length > 1 ? { assetRefs: assets.map((a) => a.id) } : {}), mediaClip: { ...DEFAULT_MEDIA_CLIP, fit: at ? 'fill' : 'fit', end: 'loop' },
      mediaMotion: p && at ? { zoomFrom: p.source.zoom, zoomTo: p.source.zoom, easing: 'linear', focus: { from: at, to: at }, moveFrames: 1 } : null,
    })) };
  }
  const base = emptySnapshot({ aspect: o.aspect ?? '9:16', fps, work: { title: o.title, creator: o.creator } });
  const seed: ProjectSnapshot = { ...base, scenes: [], assets, viewpoints: o.points, viewpointFormat: 'tour-video', ...noWhole, ...(o.titleOnly ? { viewpointTitleOnly: true } : {}) };
  const r = syncViewpointVideo(seed, o.points.map((p) => p.id), o.holdS);
  return r.ok ? r.snapshot : { ...base, assets, viewpoints: o.points };
}

// ── 원본 비교 ──
/** 원본 포인트의 지문 (문구 · 위치 · 사진) */
export function viewpointHash(p: Viewpoint): string {
  const s = p.source;
  const json = JSON.stringify([p.title, p.description, s.kind === 'photo' ? [s.fileId, s.cx, s.cy, s.zoom] : [s.modelRevisionId, s.partIds, s.yawDeg, s.pitchDeg, s.distance], ...(p.alt ? [p.alt] : [])]); // 대체 설명이 없으면 예전 지문 그대로
  let h = 0x811c9dc5; for (let i = 0; i < json.length; i++) h = Math.imul(h ^ json.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
export type ViewpointChange = { id: string; status: 'new' | 'changed' | 'removed'; title: string };
export function diffViewpoints(source: Viewpoint[], target: Viewpoint[]): ViewpointChange[] {
  const mine = new Map(target.flatMap((p) => (p.origin ? [[p.origin.pointId, p] as const] : [])));
  const there = new Set(source.map((p) => p.id));
  return [
    ...source.flatMap((p): ViewpointChange[] => { const m = mine.get(p.id); return !m ? [{ id: p.id, status: 'new', title: p.title }] : m.origin!.hash !== viewpointHash(p) ? [{ id: p.id, status: 'changed', title: p.title }] : []; }),
    ...[...mine].flatMap(([id, p]): ViewpointChange[] => (there.has(id) ? [] : [{ id, status: 'removed', title: p.title }])),
  ];
}
/** 고른 원본 포인트만 다시 가져온다: 있던 것은 그 자리에서 바꾸고 새것은 끝에. fileOf = 원본 파일 id → 이 작업의 파일 id */
export function reimportViewpoints(s: ProjectSnapshot, source: Viewpoint[], ids: string[], fileOf: (sourceFileId: string) => string): OpResult {
  let list = [...viewpointsOf(s)]; const reset: string[] = [];
  for (const p of source) {
    if (!ids.includes(p.id) || !isPhotoViewpoint(p)) continue;
    const i = list.findIndex((x) => x.origin?.pointId === p.id);
    const next: Viewpoint = { id: i >= 0 ? list[i]!.id : p.id, title: p.title, description: p.description, ...(p.alt ? { alt: p.alt } : {}), source: { ...p.source, fileId: fileOf(p.source.fileId) }, origin: { pointId: p.id, hash: viewpointHash(p) } };
    if (i >= 0) list = list.map((x, k) => (k === i ? next : x)); else list.push(next);
    reset.push(next.id);
  }
  if (!reset.length) return { ok: false, reason: 'not-found' };
  if (list.length > MAX_VIEWPOINTS) return { ok: false, reason: 'out-of-range' };
  const at = list.filter((x): x is PhotoViewpoint => reset.includes(x.id) && isPhotoViewpoint(x)).reduce((acc, x) => withPointPhoto(acc, x.id, x.source.fileId), s);
  return done(at, list, reset);
}

// ── 카드뉴스 ──
export type CardPage = { key: string; fileId: string; point: PhotoViewpoint | null; title: string; description: string };
/** 전체 1장 + 포인트별 1장. 사진이 여럿이면 그 사진의 첫 포인트 앞에 전체 한 장 — 같은 전체 사진은 두 번 넣지 않는다 */
export function cardPages(s: ProjectSnapshot): CardPage[] {
  const invalid = new Set(invalidViewpointIds(s)); const seen = new Set<string>(); const out: CardPage[] = [];
  for (const p of viewpointsOf(s)) {
    if (!isPhotoViewpoint(p) || invalid.has(p.id)) continue;
    const f = p.source.fileId;
    if (!seen.has(f) && !s.viewpointNoWhole) { seen.add(f); out.push({ key: `whole-${f}`, fileId: f, point: null, title: out.length ? '' : s.work.title ?? '', description: '' }); }
    out.push({ key: p.id, fileId: f, point: p, title: p.title, description: p.description });
  }
  return out;
}
export const cardFileName = (index: number) => `${String(index + 1).padStart(2, '0')}.png`;

/** 화면 비율의 가로/세로 */
export const ratioOf = (a: MediaAspect): number => { const [w, h] = a.split(':').map(Number) as [number, number]; return w / h; };
/** 카드 한 장의 글자 칸 높이 (폭 1080 기준). TBD */
export const CARD_BAND = 270;
/** 카드에서 사진이 차지하는 칸의 비율 (카드 = 위 사진 + 아래 글자 칸) */
export const cardImageRatio = (a: MediaAspect): number => 1080 / (1080 / ratioOf(a) - CARD_BAND);

export type Region = { x: number; y: number; w: number; h: number };
type Size = { width: number; height: number };
type Focus = { cx: number; cy: number; zoom: number };
/** zoom 1일 때 잘라낼 상자의 크기 (0..1) */
const baseSize = (photo: Size, ratio: number) => { const own = photo.width / photo.height; return { w: Math.min(1, ratio / own), h: Math.min(1, own / ratio) }; };

/** 사진 안의 잘라낼 상자 (0..1): 비율을 채우는 가장 큰 상자를 zoom으로 나눈 것. 가운데를 초점에 두되 사진 밖으로 나가지 않는다 */
export function cropRect(photo: Size, ratio: number | MediaAspect, focus: Focus): Region {
  const b = baseSize(photo, typeof ratio === 'number' ? ratio : ratioOf(ratio));
  const w = b.w / focus.zoom; const h = b.h / focus.zoom;
  return { x: clamp(focus.cx - w / 2, 0, 1 - w), y: clamp(focus.cy - h / 2, 0, 1 - h), w, h };
}

/** 사진 위에 그린 영역 → 저장하는 가운데 · 확대 (그린 영역이 다 들어가는 가장 큰 확대, 한도 안) */
export function focusFromRegion(photo: Size, ratio: number, region: Region): Focus {
  const b = baseSize(photo, ratio);
  const zoom = clamp(Math.min(b.w / Math.max(region.w, 1e-4), b.h / Math.max(region.h, 1e-4)), VIEWPOINT_ZOOM.min, VIEWPOINT_ZOOM.max);
  return { cx: clamp(region.x + region.w / 2, 0, 1), cy: clamp(region.y + region.h / 2, 0, 1), zoom: Math.round(zoom * 100) / 100 };
}

export type FitNote = 'ok' | 'sides' | 'topbottom';
/** 잘림으로 치는 비율. TBD */
const CUT = 0.1;
/** from 비율에서 보이던 영역이 to 비율에서 어디가 잘리는가 */
export function fitNote(photo: Size, from: number, to: number, focus: Focus): FitNote {
  const a = cropRect(photo, from, focus); const b = cropRect(photo, to, focus);
  const seen = (ax: number, aw: number, bx: number, bw: number) => Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx)) / aw;
  const x = seen(a.x, a.w, b.x, b.w); const y = seen(a.y, a.h, b.y, b.h);
  return x >= 1 - CUT && y >= 1 - CUT ? 'ok' : x <= y ? 'sides' : 'topbottom';
}
/** 사진 전체를 to 비율에 넣을 때 여백이 생기는 쪽 */
export function wholeNote(photo: Size, to: number): 'none' | 'sides' | 'topbottom' {
  const k = photo.width / photo.height / to;
  return Math.abs(k - 1) < 0.02 ? 'none' : k > 1 ? 'topbottom' : 'sides';
}
