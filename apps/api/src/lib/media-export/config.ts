// Media Lab v2 내보내기 숫자 (ML-025 · PRD 5). 웹도 이 파일을 그대로 읽는다 — 서버 전용 import 금지 (lib/order.ts처럼).
// placeholder: true가 붙은 값은 아직 사람이 정하지 않은 임시값이다 (PRD 5 "수치는 제안 목표이며 실측값이 아니다"). 정해지면 이 파일만 바꾼다
import { MEDIA_CONFIG, type MediaAspect } from '../media-config';
import { outputSize, type Size } from '../media-layout';
import { SAFE_ZONE_PX } from '../media-scene/text';

/** 화질 — 짧은 변 기준. 1080p · 720p는 MEDIA_CONFIG.video.shortSide · smallerShortSide (지금 회전 영상과 같은 크기) */
export const EXPORT_QUALITIES = ['720p', '1080p'] as const;
export type ExportQuality = (typeof EXPORT_QUALITIES)[number];
/** 초당 프레임 (MLX01 "24 fps · 30 fps") */
export const EXPORT_FPS = [24, 30] as const;
export type ExportFps = (typeof EXPORT_FPS)[number];
export const DEFAULT_EXPORT = { quality: '1080p' as ExportQuality, fps: MEDIA_CONFIG.video.fps as ExportFps };

/** 이 비율 · 화질의 영상 크기 (px). 지금 회전 영상과 같은 계산 (lib/media-layout outputSize) */
export const exportSize = (aspect: MediaAspect, quality: ExportQuality): Size => outputSize('video', aspect, quality === '720p');

/** 내보내기 한도. TBD — 실제 지원 한도는 테스트로 정한다 (PRD 5) */
export const EXPORT_LIMITS = {
  placeholder: true,
  /** 영상 최대 길이 (초). 넘으면 막는다. PRD의 20초 템플릿보다 넉넉히 */
  maxSeconds: 60,
  /** 영상 최소 길이 (초). 이보다 짧으면 막는다 */
  minSeconds: 1,
  /** 예상 파일 크기 (MB). 넘으면 경고만 — 예상치라 막지 않는다 (지금 어림으로 1080p 9:16 47초 남짓 · 60초는 51 MB) */
  warnAboveMB: 40,
} as const;

/**
 * SNS 앱이 버튼 · 캡션으로 가리는 가장자리 (화면 비율, 0 ~ 1). TBD — 앱마다 다르고 자주 바뀐다.
 * 값은 장면의 안전영역(media-scene/text SAFE_ZONE_PX)에서 바로 계산한다 — 템플릿 · Quick Create · 편집기 Fix가 놓는 선과 점검의 선이 하나여야
 * "Fix"를 눌러도 경고가 남는 일이 없다. 세로(9:16)는 Reels · Shorts · TikTok이 위(계정줄) · 아래(캡션) · 오른쪽(버튼)을 덮는다
 */
export type Insets = { top: number; right: number; bottom: number; left: number };
const insetsOf = (a: MediaAspect): Insets => { const [w, h] = MEDIA_CONFIG.image.size[a]; const z = SAFE_ZONE_PX[a]; return { top: z.top / h, right: z.right / w, bottom: z.bottom / h, left: z.left / w }; };
export const SNS_SAFE_ZONES: { placeholder: true } & Record<MediaAspect, Insets> = {
  placeholder: true,
  '9:16': insetsOf('9:16'), '4:5': insetsOf('4:5'), '1:1': insetsOf('1:1'), '16:9': insetsOf('16:9'),
};

/**
 * 예상 시간 · 크기의 어림 상수. 측정값이 아니다 — basis: 'estimate'로만 보인다.
 * 근거: docs/media-lab-spike.md의 회전 영상(1080×1920 · 150프레임 · H.264 QUALITY_HIGH)이 GPU 노트북에서 0.7 ~ 0.9초, 4.3 ~ 8.3MB.
 * v2 장면(여러 장면 · 글자 · 사진 · 오디오)은 더 무겁다고 보고 시간은 넉넉히 잡았다. 실제 v2 측정이 나오면 바꾼다
 */
export const ESTIMATE_HEURISTIC = {
  placeholder: true,
  /** 인코딩된 비트 / 픽셀 / 프레임. 측정(2026-12): MP4 9:16 · 1:1 · 16:9를 720p · 1080p로 10초 = 2.0 ~ 7.6 MB → 0.11 (스파이크 0.10 ~ 0.21) */
  bitsPerPixel: 0.11,
  /** 최근 노트북에서 메가픽셀 프레임 하나를 그리고 인코딩하는 ms (스파이크 ≈ 3 ~ 4ms의 약 5배) */
  msPerMegapixelFrame: 20,
  /** 모델 불러오기 · 파일 마무리에 드는 고정 초 */
  fixedSeconds: 5,
} as const;
