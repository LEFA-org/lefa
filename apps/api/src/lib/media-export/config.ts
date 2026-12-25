// Media Lab v2 내보내기 숫자 (ML-025 · PRD 5). 웹도 이 파일을 그대로 읽는다 — 서버 전용 import 금지 (lib/order.ts처럼).
// placeholder: true가 붙은 값은 아직 사람이 정하지 않은 임시값이다 (PRD 5 "수치는 제안 목표이며 실측값이 아니다"). 정해지면 이 파일만 바꾼다
import { MEDIA_CONFIG, type MediaAspect } from '../media-config';
import { LENGTH_CONFIG, maxTotalSecondsFor } from '../media-length-config';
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
  /** 영상 최대 길이 (초). 넘으면 막는다 — 장면 그래프의 한도(SCENE_LIMITS.maxTotalSeconds)와 같은 값 하나 (media-length-config). TBD */
  maxSeconds: LENGTH_CONFIG.maxTotalSeconds as number,
  /** 조립 템플릿의 영상 최대 길이 (초) — 조립만 더 길다 (media-length-config의 assemblyMaxTotalSeconds). 템플릿별 값은 exportMaxSecondsFor */
  maxSecondsAssembly: LENGTH_CONFIG.assemblyMaxTotalSeconds as number,
  /** 영상 최소 길이 (초). 이보다 짧으면 막는다 */
  minSeconds: 1,
  /** 예상 파일 크기 (MB). 넘으면 경고만 — 예상치라 막지 않는다 (지금 어림으로 1080p 9:16 47초 남짓부터 — 20초는 13 MB · 60초는 39 MB · 180초는 117 MB · 360초는 234 MB · 한도 600초는 390 MB — 내보내기는 파일 전체를 메모리에 만든다(BufferTarget), 휴대폰에서는 무거울 수 있다). TBD */
  warnAboveMB: 30,
  /** 느린 기기까지 본 시간 어림(ESTIMATE_HEURISTIC slow)이 이보다 길면 내보내기 점검이 "오래 걸려요"를 알린다 — 막지 않는다. 제작 단계가 아니라 내보내기 단계의 안내다. TBD */
  warnRenderSeconds: 60,
} as const;

/** 이 템플릿의 영상 내보내기 최대 길이 (초) — 장면 그래프의 한도와 같다 (조립만 더 길다) */
export const exportMaxSecondsFor = (templateSlug?: string | null): number => maxTotalSecondsFor(templateSlug);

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
 * 크기는 같은 길이에서도 3배쯤 달라 "About"만 말한다. 파일 크기 어림 = 길이(초) × 내보내기가 거는 목표 비트레이트 × fill (아래 bitrate).
 * 목표 비트레이트는 내보내기(web lib/media/scene-render.ts CanvasSource, bitrate: QUALITY_HIGH)와 같은 식이다 — mediabunny 1.66 computeVideoBitrate: 3 Mbps × (픽셀 / 1920×1080)^0.95 × 품질 계수(high = 0.3·e^(2.5538·0.75) = 2.0368) × 코덱 계수(H.264 = 1).
 * 1080p 9:16은 6.1 Mbps, 720p 9:16은 2.8 Mbps. 실제 파일은 VBR이라 장면이 단순하면 이보다 작고(샘플 2.2 Mbps = 0.36배), 복잡하면 조금 크다 (720p 샘플 3.0 Mbps = 1.06배).
 * fill은 그 평균쪽으로 맞춘 값이다. TBD — 다른 기기 · 브라우저 · 작품에서 더 재면 바꾼다
 */
export const ESTIMATE_HEURISTIC = {
  placeholder: true,
  /** 파일 크기 어림에 쓰는 목표 비트레이트 (내보내기와 같은 식 — 위 설명) */
  bitrate: {
    /** 기준 크기(referencePixels)에서 H.264 비트 / 초 */
    referenceBps: 3_000_000,
    referencePixels: 1920 * 1080,
    /** 픽셀 수에 따른 증가 지수 (선형보다 조금 느리다) */
    pixelExponent: 0.95,
    /** QUALITY_HIGH 계수 */
    qualityFactor: 2.0368,
    /** 목표 대비 실제 파일 비율 어림 (VBR) */
    fill: 0.85,
  },
  /** 메가픽셀 프레임 하나를 그리고 인코딩하는 ms: typical = 측정(최근 노트북), slow = 3배쯤 느린 기기 */
  msPerMegapixelFrame: { typical: 2.5, slow: 8 },
  /** 모델 불러오기 · 파일 마무리에 드는 고정 초: typical = 측정, slow = 느린 기기 */
  fixedSeconds: { typical: 3, slow: 5 },
} as const;
