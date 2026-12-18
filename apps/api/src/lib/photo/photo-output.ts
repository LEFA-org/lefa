// 출력 (PM-07 · PRD §2.3): 화면비 5종 + 품질 → 출력 픽셀 크기 · 촬영 영역(뷰어 화면 안에서 찍히는 부분) · 기기 한도 점검. 순수
import { PHOTO_ASPECTS, PHOTO_CONFIG, PHOTO_QUALITIES, type PhotoAspect, type PhotoQuality } from './photo-look-config';

export type PhotoSize = { width: number; height: number };

const clampRatio = (r: number) => (Number.isFinite(r) && r > 0 ? Math.min(PHOTO_CONFIG.currentRatio.max, Math.max(PHOTO_CONFIG.currentRatio.min, r)) : 1);

/**
 * 프레임의 가로 / 세로. 고정 비율은 비율표 값, 'current'는 뷰어 장면 영역의 비율(currentRatio, 허용 범위로 붙잡는다 — 없으면 1)
 */
export function frameRatio(aspect: PhotoAspect, currentRatio?: number): number {
  return aspect === 'current' ? clampRatio(currentRatio ?? 1) : PHOTO_CONFIG.ratios[aspect];
}

/**
 * 출력 픽셀 크기: 긴 변 = 품질의 longSide, 짧은 변은 비율로 반올림 (PRD §2.3 표: 4:5 → 1638 × 2048, 16:9 → 2048 × 1152, 9:16 → 1152 × 2048)
 */
export function photoOutputSize(aspect: PhotoAspect, quality: PhotoQuality, currentRatio?: number): PhotoSize {
  const L = PHOTO_CONFIG.qualities[quality].longSide; const r = frameRatio(aspect, currentRatio);
  return r >= 1 ? { width: L, height: Math.max(1, Math.round(L / r)) } : { width: Math.max(1, Math.round(L * r)), height: L };
}

/** "2048 × 1152" — 다운로드 전에 보여주는 실제 출력 크기 (언어와 무관한 문자열) */
export const sizeLabel = (s: PhotoSize): string => `${s.width} × ${s.height}`;

/** 비율마다 실제 크기 문자열 (비율 선택 목록에 같이 보인다) */
export function aspectSizeLabels(quality: PhotoQuality, currentRatio?: number): Record<PhotoAspect, string> {
  return Object.fromEntries(PHOTO_ASPECTS.map((a) => [a, sizeLabel(photoOutputSize(a, quality, currentRatio))])) as Record<PhotoAspect, string>;
}

/** 품질 목록 (켜진 것만 = 사용자가 고를 수 있는 것) */
export const enabledQualities = (): PhotoQuality[] => PHOTO_QUALITIES.filter((q) => PHOTO_CONFIG.qualities[q].enabled);

/**
 * 촬영 영역: 뷰어 캔버스(css px) 안에서 프레임 비율로 찍히는 가운데 사각형 — 가능한 한 크게 (캔버스를 넘지 않는다). 'current'면 캔버스 전체.
 * px = 캔버스 좌표, rect = 0..1 비율 (오버레이 · 마스크가 그린다). 비율이 캔버스보다 넓으면 위 · 아래가, 좁으면 좌 · 우가 가려진다
 */
export function captureRegion(canvas: PhotoSize, aspect: PhotoAspect, ratio?: number): { px: { x: number; y: number; w: number; h: number }; rect: { x: number; y: number; w: number; h: number } } {
  const cw = Math.max(1, canvas.width), ch = Math.max(1, canvas.height);
  const r = aspect === 'current' ? cw / ch : frameRatio(aspect, ratio);
  let w = cw, h = cw / r;
  if (h > ch) { h = ch; w = ch * r; }
  const px = { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
  return { px, rect: { x: px.x / cw, y: px.y / ch, w: px.w / cw, h: px.h / ch } };
}

/**
 * 촬영 영역에서 실제로 보이는 세로 시야각: 뷰어의 세로 시야각 fovDeg는 캔버스 전체 높이에 대한 값이라 영역 높이가 작으면 시야각도 작다 (tan 비례).
 * 오프스크린 출력은 이 시야각으로 영역 비율의 화면을 그리면 미리보기의 마스크 안쪽과 같은 구도가 된다
 */
export function regionFovDeg(fovDeg: number, canvasHeight: number, regionHeight: number): number {
  const k = Math.max(1e-6, Math.min(1, regionHeight / Math.max(1, canvasHeight)));
  return (2 * Math.atan(Math.tan((fovDeg * Math.PI) / 360) * k) * 180) / Math.PI;
}

/** regionFovDeg의 반대: 촬영 영역의 세로 시야각(= ShotSnapshot의 fovDeg)에서 뷰어 캔버스 전체 높이에 대한 시야각을 구한다 (뷰어 setCamera.fov) */
export function canvasFovDeg(regionFov: number, canvasHeight: number, regionHeight: number): number {
  const k = Math.max(1, Math.max(1, canvasHeight) / Math.max(1e-6, regionHeight));
  return (2 * Math.atan(Math.tan((regionFov * Math.PI) / 360) * k) * 180) / Math.PI;
}

export type DeviceCaps = { /** 렌더 · 캔버스 한 변의 상한 (gl.MAX_TEXTURE_SIZE · MAX_RENDERBUFFER_SIZE 중 작은 것) */ maxSide?: number; /** 캔버스 전체 화소 상한 (iOS 약 16.7MP) */ maxPixels?: number };
export type OutputCheck = { ok: true } | { ok: false; reason: 'side' | 'pixels'; /** 사용자 동의를 받아 권할 수 있는 같은 비율의 더 낮은 품질. 없으면 null */ suggest: PhotoQuality | null };

/**
 * 기기 한도 점검 (PRD §2.3: 2,048px에 실패하면 같은 비율의 1,024px 재시도를 제안한다 — 사용자 동의 없이 품질을 바꾸지 않는다).
 * 켜진 품질 중 더 낮고 한도에 맞는 첫 것을 suggest로 돌려준다. 한도를 모르면 설정의 보수적 기본값 (측정 전 TBD)
 */
export function checkOutput(aspect: PhotoAspect, quality: PhotoQuality, caps: DeviceCaps = {}, currentRatio?: number): OutputCheck {
  const maxSide = caps.maxSide ?? PHOTO_CONFIG.device.defaultMaxSide, maxPixels = caps.maxPixels ?? PHOTO_CONFIG.device.defaultMaxPixels;
  const verdict = (q: PhotoQuality): 'side' | 'pixels' | null => {
    const s = photoOutputSize(aspect, q, currentRatio);
    return Math.max(s.width, s.height) > maxSide ? 'side' : s.width * s.height > maxPixels ? 'pixels' : null;
  };
  const reason = verdict(quality); if (!reason) return { ok: true };
  const order = enabledQualities().sort((a, b) => PHOTO_CONFIG.qualities[b].longSide - PHOTO_CONFIG.qualities[a].longSide);
  const lower = order.filter((q) => PHOTO_CONFIG.qualities[q].longSide < PHOTO_CONFIG.qualities[quality].longSide);
  return { ok: false, reason, suggest: lower.find((q) => verdict(q) === null) ?? null };
}
