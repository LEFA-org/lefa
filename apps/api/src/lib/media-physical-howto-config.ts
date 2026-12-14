// Media Lab 실물 창작자 "How to shoot" 안내 (D19) 의 고정값과 순수 규칙. 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// TBD = 사람이 정하지 않은 임시값. 연구 문서(LEFA_media_shooting_guide_research.md)가 [추정]으로 표시한 숫자가 많아서 안내 글은 "tips, not rules"로만 쓴다.
// 안내 글에 들어가는 숫자는 영어 문장의 {자리표시}로 비워 두고, 값은 모두 여기서 채운다 — 컴포넌트에 숫자를 박지 않는다
import { MEDIA_CONFIG, type MediaAspect } from './media-config';
import { PHYSICAL_CONFIG, type PhysicalSpeed } from './media-physical-p1-config';
import { P2_CONFIG } from './media-physical-p2-config';
import { P3_CONFIG } from './media-physical-p3-config';

export type Range = readonly [from: number, to: number];

export const HOWTO_CONFIG = {
  /** 이 브라우저의 localStorage에만 두는 표시 둘 (계정 · 서버 데이터가 아니다). 한 줄 팁을 닫았는지 · 마지막으로 본 템플릿 */
  storage: { tipHidden: 'lefa.media.shootTip.hidden', lastGuide: 'lefa.media.shootGuide.last' },
  /** Build Timelapse. 사진을 찍는 간격(분) · 전체 사진 수 · 사진 장수 표의 줄(긴 빌드 시간(시간) · 그때의 간격(분) · 며칠 걸리는 빌드의 한 번 촬영 장수 · 영상 길이(초)). TBD */
  timelapse: {
    everyMin: [10, 20] as Range, totalPhotos: [20, 40] as Range,
    table: { longBuildHours: [2, 3] as Range, longBuildEveryMin: [5, 10] as Range, perSession: [1, 3] as Range, videoSeconds: [10, 15] as readonly number[] },
  },
  /** Detail Reveal. 보여 줄 곳 수(위쪽 끝은 앱의 점 한도) · 전체 사진에서 모델이 채우는 높이(%). TBD */
  detail: { points: [1, P2_CONFIG.focus.maxPoints] as Range, modelPct: 70 },
  /** Final Brick. 영상 길이(초) · 마지막 부품 전(초) · 후(초) · LEFA가 빠르게 하는 배속 · 마지막 단계 사진 수 · 턴테이블 길이(초). TBD */
  finalBrick: { clipS: [10, 20] as Range, beforeS: [2, 3] as Range, afterS: 2, speedX: [2, 4] as Range, lastPhotos: [3, P2_CONFIG.finalBrick.lastPhotos] as Range, turntableS: [10, 15] as Range },
  /** Technique Tutorial. 사진에서 모델이 차지하는 비율(%). TBD · 사진 수의 위쪽 끝은 앱의 단계 한도 (부품 사진 · 클로즈업 · 결과도 한 단계씩 쓴다) */
  tutorial: { modelPct: 70, maxPhotos: P3_CONFIG.steps.max },
  /** Photo carousel. 클로즈업 수. TBD */
  carousel: { closeUps: [2, 4] as Range, /** 안내가 권하는 비율 (앱의 캐러셀 비율과 같다) */ aspects: P3_CONFIG.carousel.aspects, cover: P3_CONFIG.carousel.defaultAspect },
} as const;

/** 그림의 안전영역 띠: 앱이 쓰는 9:16 안전영역 표(MEDIA_CONFIG.safeZone)를 화면 비율로. 14/35/6은 제3자 자료의 값이라 Meta에 확인하기 전까지 TBD — 이 표 하나를 바꾸면 그림도 따라간다 */
export function safeZoneFractions(aspect: MediaAspect = '9:16'): { top: number; bottom: number; side: number } {
  const [w, h] = MEDIA_CONFIG.image.size[aspect]; const z = MEDIA_CONFIG.safeZone[aspect];
  return { top: z.top / h, bottom: z.bottom / h, side: Math.max(z.left, z.right) / w };
}

/**
 * Timelapse 사진 장수 표: n초 영상에 사진이 대략 몇 장 드는가 = (영상 길이 − Open − 마지막 사진 멈춤) ÷ 사진 한 장의 시간 (P1의 Speed, 안내는 Medium 기준).
 * 5의 배수로 어림한다 — "About 20 photos"
 */
export function photosForVideo(videoS: number, speed: PhysicalSpeed = 'medium'): number {
  const timelapseS = Math.max(0, videoS - PHYSICAL_CONFIG.openS - PHYSICAL_CONFIG.holdLastS);
  return Math.round(timelapseS / PHYSICAL_CONFIG.speeds[speed] / 5) * 5;
}

/** 한 줄 팁을 보일 것인가: 닫았다고 적힌 것('1')만 숨긴다. 읽지 못했거나(null) 다른 값이면 보인다 */
export const shootTipVisible = (stored: string | null | undefined): boolean => stored !== '1';
export const SHOOT_TIP_HIDDEN = '1';
