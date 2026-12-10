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
  /** 예상 파일 크기 (MB). 넘으면 경고만 — 예상치라 막지 않는다 (지금 어림으로 1080p 9:16 47초 남짓부터 — 20초는 17 MB · 60초는 51 MB) */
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
 * 측정 (2026-12-10, Chrome · M5 Mac · WebGL2 Metal · H.264, 샘플 3편 9:16 20초 600프레임 — 템플릿 그대로. 구도를 고치기 전 · 고친 뒤 둘 다):
 *   시간: 1080p 4.4 · 4.9 · 6.0 · 6.4 · 6.5 · 7.0초, 720p 4.3초 — 프레임당 2.2 ~ 3.4ms에 고정 3초 안팎.
 *   크기: 1080p 5.5 · 5.9 · 13.1 · 13.1 · 17.1 · 19.4 MB (0.035 ~ 0.125 비트/픽셀 — 장면이 단순하면 작고, 모델이 크게 · 디테일이 많이 보이면 크다), 720p 7.5 MB (0.108).
 * 시간은 휴대폰 · GPU 없는 노트북에서 훨씬 느릴 수 있어 화면에는 범위로 말한다: 아래(typical) = 위 측정에 가깝게, 위(slow) = 3배쯤 느린 기기까지. 휴대폰은 시간을 말하지 않는다 (estimate.ts localRenderNote).
 * 크기는 같은 길이에서도 3배쯤 달라 "About"만 말한다. 구도를 고친 뒤 모델이 크게 그려져 큰 작품은 17 ~ 19 MB(0.11 ~ 0.125)라, 예전 값 0.11을 그대로 둔다 (단순한 장면은 어림보다 작게 나온다). TBD — 다른 기기 · 브라우저 · 작품에서 더 재면 바꾼다
 */
export const ESTIMATE_HEURISTIC = {
  placeholder: true,
  /** 인코딩된 비트 / 픽셀 / 프레임 */
  bitsPerPixel: 0.11,
  /** 메가픽셀 프레임 하나를 그리고 인코딩하는 ms: typical = 측정(최근 노트북), slow = 3배쯤 느린 기기 */
  msPerMegapixelFrame: { typical: 2.5, slow: 8 },
  /** 모델 불러오기 · 파일 마무리에 드는 고정 초: typical = 측정, slow = 느린 기기 */
  fixedSeconds: { typical: 3, slow: 5 },
} as const;
