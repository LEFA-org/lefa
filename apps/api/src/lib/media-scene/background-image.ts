// 배경 사진 (Media Lab — 선택 필드, 판 그대로): 장면 환경(Environment.backgroundImage)에 사용자가 올린 사진 한 장. 있으면 배경 프리셋 칠 대신 이 사진을 그린다.
// 사진은 화면에 고정된 2D 뒷판이다 — 3D 카메라(회전 · 확대)와 무관하고 모델을 비추는 빛(environment.lighting)과도 따로다 (사진 밝기를 바꿔도 모델 빛은 그대로).
// 프리셋(Environment.background)은 그대로 남는다 — 사진을 지우면 프리셋으로 돌아가고, 사진을 못 불러와도 프리셋을 그린다. 프로젝트에는 하나 — 장면마다 같은 값을 넣는다
// (배경 프리셋과 같은 방식: setProjectBackground). 옛 프로젝트 · 필드가 없는 장면은 예전과 똑같이 그린다.
// 미리보기 · 내보내기 · 썸네일은 아래 순수 함수(배치 사각형 · 필터)를 같이 쓴다 — 그리는 쪽은 apps/web/src/lib/media/background-photo
import { BACKGROUND_PHOTO_CONFIG, type BackgroundPhotoFit } from '../media-bgphoto-config';
import type { OpResult } from './ops';
import { sortedScenes, type BackgroundImage, type Environment, type ProjectSnapshot } from './schema';

export type { BackgroundImage } from './schema';

/** 사진을 처음 골랐을 때의 값 (fit · dim은 설정의 기본값) */
export function defaultBackgroundImage(assetId: string): BackgroundImage {
  const K = BACKGROUND_PHOTO_CONFIG;
  return { assetId, fit: K.defaultFit, scale: K.scale.default, offset: [K.offset.default, K.offset.default], brightness: K.brightness.default, saturation: K.saturation.default, contrast: K.contrast.default, blur: K.blur.default, dim: K.dim.default };
}

/** 프로젝트의 배경 사진 (첫 사진이 있는 장면의 것 — setProjectBackgroundImage가 모든 장면에 같은 값을 넣는다). 없으면 null */
export const backgroundImageOf = (s: Pick<ProjectSnapshot, 'scenes'>): BackgroundImage | null => sortedScenes(s.scenes).find((sc) => sc.environment.backgroundImage)?.environment.backgroundImage ?? null;

/** 스냅샷의 배경 사진 파일 id들 (장면마다 같아도 한 번씩) — 쓰는 파일 목록 · 지우기 막기에 쓴다 */
export function backgroundImageIds(s: Pick<ProjectSnapshot, 'scenes'>): string[] {
  return [...new Set(s.scenes.flatMap((sc) => (sc.environment.backgroundImage ? [sc.environment.backgroundImage.assetId] : [])))];
}

/** 사진을 장면 환경에 얹은 것 (없으면 뺀 것) */
export function withBackgroundImage(e: Environment, bg: BackgroundImage | null): Environment {
  const { backgroundImage: _drop, ...rest } = e; void _drop;
  return bg ? { ...rest, backgroundImage: bg } : rest;
}

const inRange = (v: number, r: { min: number; max: number }) => Number.isFinite(v) && v >= r.min && v <= r.max;
/** 값이 설정 범위 안인가 (밖이면 ops가 out-of-range로 거절한다) */
export function backgroundImageInRange(b: BackgroundImage): boolean {
  const K = BACKGROUND_PHOTO_CONFIG;
  return inRange(b.scale, K.scale) && b.offset.length === 2 && b.offset.every((v) => inRange(v, K.offset)) && inRange(b.brightness, K.brightness) && inRange(b.saturation, K.saturation)
    && inRange(b.contrast, K.contrast) && inRange(b.blur, K.blur) && inRange(b.dim, K.dim) && (b.fit === 'cover' || b.fit === 'contain');
}

/**
 * 모든 장면의 배경 사진 (null이면 지운다 — 프리셋으로 돌아간다). 사진은 이 프로젝트의 사진 파일이어야 한다 (자산 목록에 없으면 더한다).
 * 같은 사진을 다시 고르면 지금 값에 patch만 덮는다. 다른 사진을 새로 고르면 기본값에서 시작 (patch는 그 위에). 프리셋 · 글자색은 건드리지 않는다
 */
export function setProjectBackgroundImage(s: ProjectSnapshot, bg: ({ assetId: string } & Partial<Omit<BackgroundImage, 'assetId'>>) | null): OpResult {
  if (!bg) {
    if (!s.scenes.some((sc) => sc.environment.backgroundImage)) return { ok: true, snapshot: s };
    return { ok: true, snapshot: { ...s, scenes: s.scenes.map((sc) => (sc.environment.backgroundImage ? { ...sc, environment: withBackgroundImage(sc.environment, null) } : sc)) } };
  }
  const known = s.assets.find((a) => a.id === bg.assetId);
  if (known && known.kind !== 'image') return { ok: false, reason: 'out-of-range' };
  const now = backgroundImageOf(s);
  const base = now && now.assetId === bg.assetId ? now : defaultBackgroundImage(bg.assetId);
  const next: BackgroundImage = { ...base, ...bg, offset: bg.offset ? [bg.offset[0], bg.offset[1]] : base.offset };
  if (!backgroundImageInRange(next)) return { ok: false, reason: 'out-of-range' };
  const assets = known ? s.assets : [...s.assets, { id: bg.assetId, kind: 'image' as const }];
  return { ok: true, snapshot: { ...s, assets, scenes: s.scenes.map((sc) => ({ ...sc, environment: withBackgroundImage(sc.environment, next) })) } };
}

type Size = { width: number; height: number };
export type PhotoRect = { x: number; y: number; w: number; h: number };

/**
 * 사진이 화면(size)에 놓이는 자리. cover = 화면을 가득 · contain = 사진 전체, 여기에 scale(확대만)을 곱한다. offset = 확대로 넘치는 여유(또는 contain의 남는 칸) 대비 비율:
 * 가로 여유 = |w − 화면 가로| / 2, [1, 0]이면 사진이 그만큼 오른쪽으로 (사진 왼쪽 끝이 화면 왼쪽 끝에 닿는다 — cover). 카메라 · 3D와 무관하다 (입력에 없다).
 * bleedPx > 0이면(흐림) cover가 화면을 덮는 경우 그만큼 더 키워 가장자리가 투명하게 번지지 않게 한다. 미리보기 · 내보내기 · 썸네일이 같은 함수
 */
export function backgroundPhotoRect(src: Size, size: Size, bg: Pick<BackgroundImage, 'fit' | 'scale' | 'offset'>, bleedPx = 0): PhotoRect {
  if (!(src.width > 0 && src.height > 0)) return { x: 0, y: 0, w: size.width, h: size.height };
  const k = (bg.fit === 'cover' ? Math.max : Math.min)(size.width / src.width, size.height / src.height) * Math.max(1, bg.scale);
  let w = src.width * k, h = src.height * k;
  // 흐림이 가장자리에서 투명을 끌어오지 않게: 화면을 덮는 사진은 번짐만큼 키운다 (위치는 화면 기준 그대로)
  const grow = bleedPx > 0 ? { w: w >= size.width ? 2 * bleedPx : 0, h: h >= size.height ? 2 * bleedPx : 0 } : { w: 0, h: 0 };
  const slackX = Math.abs(w - size.width) / 2, slackY = Math.abs(h - size.height) / 2;
  const cx = size.width / 2 + bg.offset[0] * slackX, cy = size.height / 2 + bg.offset[1] * slackY;
  w += grow.w; h += grow.h;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export type PhotoFilter = { brightness: number; saturation: number; contrast: number; blurPx: number; dim: number };
/** 사진에 거는 필터 값: 흐림은 화면 짧은 변 대비 비율 → px (설정 maxShortSideRatio). 같은 값이면 어느 출력 크기에서도 같은 모습 */
export function backgroundPhotoFilter(bg: Pick<BackgroundImage, 'brightness' | 'saturation' | 'contrast' | 'blur' | 'dim'>, size: Size): PhotoFilter {
  const blurPx = Math.round(bg.blur * BACKGROUND_PHOTO_CONFIG.blur.maxShortSideRatio * Math.min(size.width, size.height) * 100) / 100;
  return { brightness: bg.brightness, saturation: bg.saturation, contrast: bg.contrast, blurPx, dim: bg.dim };
}

/** 캔버스 filter 글자 (CanvasRenderingContext2D.filter). 모두 그대로면 'none' */
export function backgroundPhotoFilterText(f: PhotoFilter): string {
  const parts = [f.brightness !== 1 ? `brightness(${f.brightness})` : '', f.saturation !== 1 ? `saturate(${f.saturation})` : '', f.contrast !== 1 ? `contrast(${f.contrast})` : '', f.blurPx > 0 ? `blur(${f.blurPx}px)` : ''].filter(Boolean);
  return parts.length ? parts.join(' ') : 'none';
}
