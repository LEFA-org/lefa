// 작품 사진을 다듬어 새 파일로 만들 때의 숫자와 순수 규칙 (Studio IA v2 · 0064). 웹(빠른 편집의 캔버스)도 이 파일을 그대로 읽는다 — DB · node 모듈 없음.
// 서버에는 이미지 처리가 없다: 브라우저가 createImageBitmap(EXIF 방향 반영) → rotate → crop 순서로 그려 보내고, 서버는 크기 · 형식만 다시 본다.
// "TBD"가 붙은 값은 아직 사람이 정하지 않은 권장값이다. 정해지면 이 파일만 바꾼다
import type { MediaDerivation } from '@lefa/db';

export const DERIVE_CONFIG = {
  /** 다듬은 사진의 긴 변 최대 (px). 휴대폰 캔버스 상한(iOS 약 16.7 MP) 안에 들게 — 48 MP 사진도 빈 그림이 되지 않는다. TBD (권장 4096) */
  maxLongSide: 4096,
  /** 브라우저가 JPEG로 뽑을 때의 품질 (원본이 PNG면 PNG). 20 MB를 넘으면 브라우저가 품질을 낮춰 다시 만든다. TBD (권장 0.9) */
  jpegQuality: 0.9,
  /** 파일 하나의 최대 크기 — 갤러리 사진 한도(lib/media MAX_IMAGE_BYTES)와 같다 */
  maxBytes: 20 * 1024 * 1024,
  /** 크롭 횟수: 한 사람이 이 시간 안에 (rate_hits — 복구는 세지 않는다). TBD (권장 60번 / 1시간) */
  cropsPerWindow: 60,
  cropWindowMs: 3_600_000,
  /** 밀려난 파생본이 공개본에 남아 그 자리에서 못 지웠을 때, 워커 정리(sweepSupersededMedia)가 지울 수 있게 되기까지의 날수 (만든 날부터). TBD (권장 7일) */
  sweepAfterDays: 7,
} as const;

/** 빠른 편집(Studio 사진·3D 탭의 Touch up · FT-IA-B1 · BM1) 화면의 숫자 */
export const QUICK_EDIT_CONFIG = {
  /** 모양 고르기. 이름 = 가로:세로, 'original' = 돌린 뒤 사진 그대로의 비율 */
  aspects: ['original', '4:3', '1:1', '4:5', '16:9'] as const,
  /** 처음 고른 모양 — 갤러리 · 표지가 사진을 보여 주는 비율 (.lf-sc__view, 카드). TBD (권장 4:3) */
  defaultAspect: '4:3' as const,
  /** 확대 최대 (1 = 고른 모양이 사진에 꽉 차는 크기). TBD (권장 300%) */
  zoomMax: 3,
  /** 확대 단추 · +/- 키 한 번 */
  zoomStep: 0.1,
  /** 위치 화살표 · 방향키 한 번에 움직이는 양 (틀 크기에 대한 비율). TBD (권장 5%) */
  nudge: 0.05,
  /** 미리보기 그림의 긴 변 (px) — 원본 해상도는 적용할 때만 읽는다 (48 MP 사진도 휴대폰 메모리 · 끌기가 버티게). TBD (권장 2048) */
  previewMaxSide: 2048,
  /** 20 MB를 넘으면 JPEG 품질을 이만큼씩 낮춰 다시 만든다 (이 아래로는 내리지 않는다) */
  qualityStep: 0.1,
  minQuality: 0.5,
} as const;
export type QuickAspect = (typeof QUICK_EDIT_CONFIG.aspects)[number];

export const ROTATIONS = [0, 90, 180, 270] as const;
export type Rotation = (typeof ROTATIONS)[number];
export type CropRect = { x: number; y: number; w: number; h: number };

/** 크롭 사각형이 그림 안에 있는지 (0..1 비율, 너비 · 높이는 0보다 크다). 끝의 반올림 오차는 1e-6까지 받는다 */
export function validCrop(c: unknown): c is CropRect {
  if (!c || typeof c !== 'object') return false;
  const { x, y, w, h } = c as Record<string, unknown>;
  const n = [x, y, w, h];
  if (!n.every((v) => typeof v === 'number' && Number.isFinite(v))) return false;
  const [cx, cy, cw, ch] = n as number[];
  const e = 1e-6;
  return cx! >= 0 && cy! >= 0 && cw! > 0 && ch! > 0 && cx! + cw! <= 1 + e && cy! + ch! <= 1 + e;
}

/** 돌린 뒤의 가로 · 세로 (90 · 270이면 바뀐다) */
export const rotatedSize = (width: number, height: number, rotate: Rotation) => (rotate === 90 || rotate === 270 ? { width: height, height: width } : { width, height });

/**
 * 다듬은 파일의 픽셀 크기: 방향을 바로잡은 원본(width × height)을 rotate만큼 돌리고, 그 위의 crop 비율만큼 잘라, 긴 변이 maxLongSide를 넘으면 비율대로 줄인다.
 * 1px보다 작아지지 않는다. 웹 캔버스와 서버 확인이 같은 함수를 쓴다
 */
export function cropOutputSize(width: number, height: number, crop: CropRect, rotate: Rotation, maxLongSide: number = DERIVE_CONFIG.maxLongSide): { width: number; height: number } {
  const r = rotatedSize(width, height, rotate);
  const w = r.width * crop.w; const h = r.height * crop.h;
  const scale = Math.min(1, maxLongSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** 다듬은 파일의 형식: 원본이 PNG면 PNG (투명 · 선명한 그림), 나머지는 JPEG */
export const cropOutputMime = (originalMime: string): 'image/png' | 'image/jpeg' => (originalMime === 'image/png' ? 'image/png' : 'image/jpeg');

/** 클라이언트가 보낸 derivation을 믿을 수 있는 모양으로 (아니면 null). output은 서버만 만든다 — 여기서 받지 않는다 */
export function cleanDerivation(d: unknown): Extract<MediaDerivation, { kind: 'crop' | 'view' }> | null {
  if (!d || typeof d !== 'object') return null;
  const v = d as Record<string, unknown>;
  if (v.kind === 'crop') {
    if (!validCrop(v.crop) || !ROTATIONS.includes(v.rotate as Rotation)) return null;
    const { x, y, w, h } = v.crop;
    return { kind: 'crop', crop: { x, y, w, h }, rotate: v.rotate as Rotation };
  }
  if (v.kind === 'view') return typeof v.revisionId === 'string' && /^[0-9a-f-]{36}$/i.test(v.revisionId) ? { kind: 'view', revisionId: v.revisionId } : null;
  return null;
}

/**
 * Media Lab 결과를 작품에 적용할 때의 media.kind: 내보낸 스냅샷에 model 장면이 하나라도 있으면 render (렌더를 실물 사진처럼 보이지 않게 — "Renders" 필터),
 * 사진 장면뿐이면 image. 스냅샷이 없으면 판정할 수 없다(null) — 적용은 UNKNOWN_SOURCE로 거절한다
 */
export function appliedKind(snapshot: unknown): 'render' | 'image' | null {
  const scenes = (snapshot as { scenes?: unknown } | null)?.scenes;
  if (!Array.isArray(scenes)) return null;
  return scenes.some((s) => (s as { kind?: unknown } | null)?.kind === 'model') ? 'render' : 'image';
}
