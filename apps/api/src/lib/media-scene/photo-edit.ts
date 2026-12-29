// 사진 편집 (PRD v3.1 R03): 원본 파일은 그대로 두고 설정(자르기 · 밝기)만 스냅샷의 선택 필드 photoEdits에 저장한다. 설정이 없으면 그리는 모습이 예전과 같다.
// 순수 — 미리보기 · 내보내기 · 썸네일 · 점검이 같이 쓴다 (evaluate()가 MediaState에 실어 보내고, 그리는 쪽은 photoLight와 mediaRect만 쓴다). 서버 전용 import 금지
import { PHOTO_EDIT_CONFIG as C } from '../media-photo-edit-config';
import { mediaBoxRect, mediaRect, type Rect } from '../media-export/render-plan';
import { outputSize, type Size } from '../media-layout';
import { mediaClipOf } from './media-clip';
import { aspectRatio, sortedScenes, type Box, type MediaAspect, type ProjectSnapshot, type Scene } from './schema';
import { MEDIA_ASPECTS } from '../media-config';

/** crop = 원본(바로 선 방향) 안의 0..1 상자. brightness = 0이 변화 없음 */
export type PhotoEdit = { crop?: Box; brightness?: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = (v: number) => Math.round(v * 10000) / 10000;

export const photoEditOf = (s: Pick<ProjectSnapshot, 'photoEdits'>, assetId: string | null | undefined): PhotoEdit | null => (assetId ? s.photoEdits?.[assetId] ?? null : null);

/** 범위 안으로 정리한다. 원본 전체 · 밝기 0이면 그 값은 뺀다 */
function cleanEdit(e: PhotoEdit): PhotoEdit | null {
  const out: PhotoEdit = {};
  if (e.crop) {
    const w = round(clamp(e.crop.w, C.minCrop, 1)), h = round(clamp(e.crop.h, C.minCrop, 1));
    const x = round(clamp(e.crop.x, 0, 1 - w)), y = round(clamp(e.crop.y, 0, 1 - h));
    if (w < 1 || h < 1) out.crop = { x, y, w, h };
  }
  if (e.brightness) { const b = round(clamp(e.brightness, C.brightness.min, C.brightness.max)); if (b !== 0) out.brightness = b; }
  return out.crop || out.brightness !== undefined ? out : null;
}

/** 사진 한 장의 설정을 바꾼다 (값이 undefined면 그 설정을 지운다). 남는 것이 없으면 필드 자체를 뺀다 */
export function setPhotoEdit(s: ProjectSnapshot, assetId: string, patch: { crop?: Box | undefined; brightness?: number | undefined }): ProjectSnapshot {
  const next = cleanEdit({ ...s.photoEdits?.[assetId], ...patch } as PhotoEdit);
  const { [assetId]: before, ...rest } = s.photoEdits ?? {};
  if (JSON.stringify(before ?? null) === JSON.stringify(next)) return s;
  const map = next ? { ...rest, [assetId]: next } : rest;
  if (Object.keys(map).length) return { ...s, photoEdits: map };
  const { photoEdits: _drop, ...plain } = s; void _drop; return plain;
}

/** "처음으로 되돌리기": 이 사진의 자르기 · 밝기, "원본" 모양(sceneId의 fit)과 (이미지 모드의) 보정을 한 번에 — 편집 한 번이라 되돌리기도 한 번 */
export function resetPhoto(s: ProjectSnapshot, assetId: string | null, sceneId?: string): ProjectSnapshot {
  const filled = sceneId ? fillFrame(s, sceneId) : s;
  const cleared = assetId ? setPhotoEdit(filled, assetId, { crop: undefined, brightness: undefined }) : filled;
  if (!cleared.retouch) return cleared;
  const { retouch: _drop, ...plain } = cleared; void _drop; return plain;
}

/** 원본 비교: 저장한 것은 그대로 두고 보여 주는 것만 설정 없는 모습으로 */
export function originalView(s: ProjectSnapshot): ProjectSnapshot {
  if (!s.photoEdits && !s.retouch) return s;
  const { photoEdits: _e, retouch: _r, ...rest } = s; void _e; void _r; return rest;
}

export function photoEditProblems(x: unknown): [string, string][] {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return [['photoEdits', 'expected photo settings']];
  const out: [string, string][] = [];
  const within = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo - 1e-9 && v <= hi + 1e-9;
  for (const [id, raw] of Object.entries(x as Record<string, unknown>)) {
    const p = `photoEdits.${id}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { out.push([p, 'expected photo settings']); continue; }
    const e = raw as PhotoEdit;
    if (e.brightness !== undefined && !within(e.brightness, C.brightness.min, C.brightness.max)) out.push([`${p}.brightness`, `expected ${C.brightness.min} to ${C.brightness.max}`]);
    if (e.crop !== undefined) {
      const c = e.crop as Partial<Box> | null;
      if (!c || !within(c.w, C.minCrop, 1) || !within(c.h, C.minCrop, 1) || !within(c.x, 0, 1 - c.w!) || !within(c.y, 0, 1 - c.h!)) out.push([`${p}.crop`, 'expected a box inside the photo']);
    }
  }
  return out;
}

/** 밝기를 사진 위에 덮는 한 겹 (캔버스 globalCompositeOperation · CSS mix-blend-mode가 같은 계산). 밝히기 = 색 더하기, 어둡게 = 검정을 그만큼 */
export function photoLight(brightness: number | undefined): { composite: 'lighter' | 'source-over'; blend: 'plus-lighter' | 'normal'; color: string } | null {
  if (!brightness) return null;
  if (brightness > 0) { const v = Math.round(brightness * 255); return { composite: 'lighter', blend: 'plus-lighter', color: `rgb(${v}, ${v}, ${v})` }; }
  return { composite: 'source-over', blend: 'normal', color: `rgba(0, 0, 0, ${-brightness})` };
}

/** 원본 화소 크기에서 자른 곳 (설정이 없으면 원본 전체) */
export function cropPixels(dims: Size, crop: Box | undefined): Rect {
  return crop ? { x: crop.x * dims.width, y: crop.y * dims.height, w: crop.w * dims.width, h: crop.h * dims.height } : { x: 0, y: 0, w: dims.width, h: dims.height };
}

// ── 자르기 칸의 값 ↔ 상자 ──
/** 화면의 손잡이: size = 그 모양으로 가장 크게 잡은 상자에 대한 배율, px · py = 남는 곳에서의 자리 (0..1). ratio · photoRatio = 화소 가로 / 세로 */
export function cropBox(o: { photoRatio: number; ratio: number; size: number; px: number; py: number }): Box {
  const maxW = o.photoRatio > o.ratio ? o.ratio / o.photoRatio : 1, maxH = o.photoRatio > o.ratio ? 1 : o.photoRatio / o.ratio;
  const k = clamp(o.size, Math.min(1, C.minCrop / Math.min(maxW, maxH)), 1);
  const w = maxW * k, h = maxH * k;
  return { x: clamp(o.px, 0, 1) * (1 - w), y: clamp(o.py, 0, 1) * (1 - h), w, h };
}
export function cropControls(crop: Box | undefined, photoRatio: number): { ratio: number; size: number; px: number; py: number } {
  const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const ratio = (c.w / c.h) * photoRatio;
  const maxW = photoRatio > ratio ? ratio / photoRatio : 1;
  return { ratio, size: clamp(c.w / maxW, 0, 1), px: c.w < 1 - 1e-6 ? c.x / (1 - c.w) : 0.5, py: c.h < 1 - 1e-6 ? c.y / (1 - c.h) : 0.5 };
}

// ── 점검: 잘림 · 흐려짐 ──
export type PhotoDims = Record<string, Size>;
/** 크기를 아는 파일만 (사진) */
export function photoDimsOf(files: Iterable<{ id: string; kind: string; width?: number | null; height?: number | null }>): PhotoDims {
  const out: PhotoDims = {};
  for (const f of files) if (f.kind === 'image' && f.width && f.height) out[f.id] = { width: f.width, height: f.height };
  return out;
}
export type PhotoWarning = {
  sceneId: string; index: number; assetId: string;
  /** cut = 고른 영역이 화면 밖으로, point = 가까이 보는 점이 자른 곳 밖, blurry = 너무 크게 늘림 */
  kind: 'cut' | 'point' | 'blurry';
  /** blurry: 원본 화소 대비 배율 */
  scale?: number;
  fixable: boolean;
};

const zoomMax = (sc: Scene) => (!sc.mediaMotion ? 1 : sc.mediaMotion.fromFit ? sc.mediaMotion.zoomTo : Math.max(sc.mediaMotion.zoomFrom, sc.mediaMotion.zoomTo));
const sceneAssets = (sc: Scene) => (sc.mediaSequence ? sc.assetRefs : sc.assetRefs.slice(0, 1));
/** 출력 px에서 사진이 놓이는 자리 (자른 것 기준) */
function placed(s: ProjectSnapshot, sc: Scene, dims: Size, crop: Box | undefined, zoom: number) {
  const out = outputSize('video', s.aspect); const dst = mediaBoxRect(sc.mediaBox, out); const src = cropPixels(dims, crop);
  return { dst, src, r: mediaRect({ width: src.w, height: src.h }, dst, { fit: mediaClipOf(sc).fit, zoom }) };
}
function upscale(s: ProjectSnapshot, sc: Scene, assetId: string, dims: Size): number {
  const p = placed(s, sc, dims, photoEditOf(s, assetId)?.crop, zoomMax(sc));
  return p.src.w > 0 ? p.r.w / p.src.w : 0;
}

/** s는 보는 비율로 놓은 스냅샷 (s.aspect가 그 비율). 크기를 모르는 사진 · 영상은 건너뛴다 */
export function photoWarnings(s: ProjectSnapshot, photos: PhotoDims): PhotoWarning[] {
  const out: PhotoWarning[] = [];
  sortedScenes(s.scenes).forEach((sc, index) => {
    if (sc.kind !== 'media') return;
    for (const assetId of sceneAssets(sc)) {
      const dims = photos[assetId]; if (!dims) continue;
      const base = { sceneId: sc.id, index, assetId }; const crop = photoEditOf(s, assetId)?.crop;
      if (crop) {
        const { dst, r } = placed(s, sc, dims, crop, 1);
        const seen = Math.max(0, Math.min(r.x + r.w, dst.x + dst.w) - Math.max(r.x, dst.x)) * Math.max(0, Math.min(r.y + r.h, dst.y + dst.h) - Math.max(r.y, dst.y));
        const f = sc.mediaMotion?.focus;
        const lost = f && [f.from, f.to].some((q) => q.x < crop.x || q.x > crop.x + crop.w || q.y < crop.y || q.y > crop.y + crop.h);
        if (lost) out.push({ ...base, kind: 'point', fixable: false });
        else if (seen / (r.w * r.h) < 1 - C.cutTolerance) out.push({ ...base, kind: 'cut', fixable: true });
      }
      const scale = upscale(s, sc, assetId, dims);
      if (scale > C.maxUpscale + 1e-6) out.push({ ...base, kind: 'blurry', scale, fixable: zoomOutPhoto(s, sc.id, assetId, photos) !== s });
    }
  });
  return out;
}

const patchScene = (s: ProjectSnapshot, id: string, patch: Partial<Scene>): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
/** "잘림" 고치기: 고른 곳이 다 보이게 놓는다 (남는 곳은 배경) */
export function showWholePhoto(s: ProjectSnapshot, sceneId: string): ProjectSnapshot {
  const sc = s.scenes.find((x) => x.id === sceneId);
  return !sc || mediaClipOf(sc).fit === 'fit' ? s : patchScene(s, sceneId, { mediaClip: { ...mediaClipOf(sc), fit: 'fit' } });
}

/** "축소" 고치기: 확대를 줄이고 → 그래도 크면 자른 곳을 넓히고 → 그래도 크면 사진 전체가 보이게. 고칠 것이 없거나 이것으로도 흐리면 같은 객체 */
export function zoomOutPhoto(s: ProjectSnapshot, sceneId: string, assetId: string, photos: PhotoDims): ProjectSnapshot {
  const dims = photos[assetId]; const find = (x: ProjectSnapshot) => x.scenes.find((y) => y.id === sceneId);
  const sc = find(s); if (!sc || !dims) return s;
  const over = (x: ProjectSnapshot) => upscale(x, find(x)!, assetId, dims) / C.maxUpscale;
  let cur = s;
  if (over(cur) <= 1) return s;
  const m = sc.mediaMotion; const z = zoomMax(sc);
  if (m && z > 1) {
    const cap = Math.max(1, z / over(cur));
    cur = patchScene(cur, sceneId, { mediaMotion: { ...m, zoomFrom: Math.min(m.zoomFrom, cap), zoomTo: Math.min(m.zoomTo, cap) } });
  }
  const crop = photoEditOf(cur, assetId)?.crop;
  if (crop && over(cur) > 1 + 1e-6) {
    const k = Math.min(over(cur), 1 / Math.max(crop.w, crop.h));
    const w = crop.w * k, h = crop.h * k;
    cur = setPhotoEdit(cur, assetId, { crop: { x: crop.x + (crop.w - w) / 2, y: crop.y + (crop.h - h) / 2, w, h } });
  }
  if (over(cur) > 1 + 1e-6) cur = showWholePhoto(cur, sceneId);
  // 다 줄여도 흐리면(사진 자체가 작다) 고친 척하지 않는다 — 그대로 둔다
  return over(cur) <= 1 + 1e-6 ? cur : s;
}

// ── 편집 화면 (시안 09 · 10 · M07) ──
function fillFrame(s: ProjectSnapshot, sceneId: string): ProjectSnapshot {
  const sc = s.scenes.find((x) => x.id === sceneId);
  return !sc || mediaClipOf(sc).fit === 'fill' ? s : patchScene(s, sceneId, { mediaClip: { ...mediaClipOf(sc), fit: 'fill' } });
}
/** 사진이 놓이는 칸의 화소 가로 / 세로 (Scene.mediaBox가 있으면 그 칸) */
export const frameRatioOf = (aspect: MediaAspect, box: Box | undefined): number => (box ? (box.w * aspectRatio(aspect)) / box.h : aspectRatio(aspect));
/** 비율을 채울 때 보이는 원본의 가운데 창 (자르지 않았을 때의 틀) */
export const fillWindow = (photoRatio: number, frameRatio: number): Box => cropBox({ photoRatio, ratio: frameRatio, size: 1, px: 0.5, py: 0.5 });
/** 틀을 옮긴다 (원본에 대한 비율만큼). 사진 밖으로 나가지 않는다 */
export const moveCrop = (b: Box, dx: number, dy: number): Box => ({ ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) });
const centreOf = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
/** 가운데를 지키며 그 모양 · 확대(1 = 가장 크게)의 틀 */
export function zoomCrop(photoRatio: number, ratio: number, zoom: number, centre: { x: number; y: number }): Box {
  const b = cropBox({ photoRatio, ratio, size: 1 / Math.max(1, zoom), px: 0, py: 0 });
  return moveCrop({ ...b, x: 0, y: 0 }, centre.x - b.w / 2, centre.y - b.h / 2);
}
export type CropState = {
  frameRatio: number;
  /** 화면에 그릴 틀 (원본 0..1) */
  shown: Box; zoom: number; maxZoom: number;
  /** 고른 칩: 'original' = 사진 전체, 비율 = 그 비율로 채움, null = 어느 것도 아님 (비율을 바꾼 뒤 남은 자르기) */
  chip: 'original' | MediaAspect | null;
  /** 이 비율이 원본을 크게 빼는 방향과, 덜 빼는 비율 */
  lost: { side: 'sides' | 'topbottom'; suggest: MediaAspect } | null;
  /** 저장할 때 원본에서 쓰는 화소 · 저장 크기 */
  used: { width: number; height: number }; out: { width: number; height: number };
  warnings: PhotoWarning[];
};
export function cropState(s: ProjectSnapshot, sceneId: string, assetId: string, photos: PhotoDims): CropState | null {
  const sc = s.scenes.find((x) => x.id === sceneId); const dims = photos[assetId];
  if (!sc || !dims) return null;
  const photoRatio = dims.width / dims.height, frameRatio = frameRatioOf(s.aspect, sc.mediaBox);
  const crop = photoEditOf(s, assetId)?.crop; const whole = mediaClipOf(sc).fit === 'fit';
  const shown = crop ?? (whole ? { x: 0, y: 0, w: 1, h: 1 } : fillWindow(photoRatio, frameRatio));
  const max = fillWindow(photoRatio, (shown.w / shown.h) * photoRatio);
  const loss = (r: number) => 1 - Math.min(r / photoRatio, photoRatio / r);
  let lost: CropState['lost'] = null;
  if (!whole && loss(frameRatio) > C.sideCut) {
    const others = MEDIA_ASPECTS.filter((a) => a !== s.aspect && loss(frameRatioOf(a, sc.mediaBox)) < loss(frameRatio) - 1e-6);
    const suggest = others.includes('1:1') ? '1:1' : [...others].sort((a, b) => loss(frameRatioOf(a, sc.mediaBox)) - loss(frameRatioOf(b, sc.mediaBox)))[0];
    if (suggest) lost = { side: frameRatio < photoRatio ? 'sides' : 'topbottom', suggest };
  }
  const p = placed(s, sc, dims, crop, zoomMax(sc)); const scale = p.r.w / p.src.w;
  const size = outputSize('video', s.aspect);
  return {
    frameRatio, shown, zoom: max.w / shown.w, maxZoom: Math.max(1, Math.min(max.w, max.h) / C.minCrop),
    chip: whole && !crop ? 'original' : Math.abs((shown.w / shown.h) * photoRatio - frameRatio) < 0.01 ? s.aspect : null,
    lost, used: { width: Math.round(p.dst.w / scale), height: Math.round(p.dst.h / scale) }, out: size,
    warnings: photoWarnings(s, photos).filter((w) => w.sceneId === sceneId && w.assetId === assetId),
  };
}
/** 비율 칩을 고른 뒤: 화면을 채우고, 자르기가 있으면 같은 가운데 · 확대로 새 비율에 맞춘다 */
export function refitCrop(s: ProjectSnapshot, sceneId: string, assetId: string, photos: PhotoDims): ProjectSnapshot {
  const filled = fillFrame(s, sceneId);
  const sc = filled.scenes.find((x) => x.id === sceneId); const dims = photos[assetId]; const crop = photoEditOf(filled, assetId)?.crop;
  if (!sc || !dims || !crop) return filled;
  const photoRatio = dims.width / dims.height;
  const zoom = fillWindow(photoRatio, (crop.w / crop.h) * photoRatio).w / crop.w;
  return setPhotoEdit(filled, assetId, { crop: zoomCrop(photoRatio, frameRatioOf(filled.aspect, sc.mediaBox), zoom, centreOf(crop)) });
}
/** "원본" 칩: 자르지 않고 사진 전체가 보이게 (남는 곳은 배경) */
export const originalShape = (s: ProjectSnapshot, sceneId: string, assetId: string): ProjectSnapshot => showWholePhoto(setPhotoEdit(s, assetId, { crop: undefined }), sceneId);
