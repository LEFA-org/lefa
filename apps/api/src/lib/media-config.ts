// Media Lab 숫자를 모두 여기 한 곳에 둔다 (S2 · MED-01 ~ 07 · GLB-07). 웹도 이 파일을 그대로 읽는다 — DB · node 모듈을 들이지 않는다.
// "TBD"가 붙은 값은 아직 사람이 정하지 않은 임시값이다 (LEFA_D2_D3_Review "임시값", docs/media-lab-spike.md의 측정이 근거).
// 정해지면 이 파일만 바꾼다. 무료 한도 · 로그인 없는 샘플 횟수는 founding-config(혜택과 같은 곳)에 있고, 한도는 lib/media-limits.ts를 거쳐 읽는다
import { FREE_LIMITS, SIGNED_OUT_SAMPLE_TRIES_PER_DAY } from './founding-config';
import { creditLine } from './licenses';

export const MEDIA_ASPECTS = ['1:1', '4:5', '9:16', '16:9'] as const;
export type MediaAspect = (typeof MEDIA_ASPECTS)[number];
export const MEDIA_KINDS = ['image', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
/** 배경 프리셋 (MO02). 이름 · 색은 첫 안이다 — 색은 웹의 lib/media/render.ts */
export const MEDIA_BACKGROUNDS = ['studio_light', 'studio_dark', 'warm_paper', 'brick_red', 'sky', 'sunny', 'transparent'] as const;
export type MediaBackground = (typeof MEDIA_BACKGROUNDS)[number];
export const MEDIA_FORMATS = ['png', 'jpg', 'mp4', 'webm'] as const;
export type MediaFormat = (typeof MEDIA_FORMATS)[number];
export const MEDIA_SPEEDS = ['slow', 'medium', 'fast'] as const;
export type MediaSpeed = (typeof MEDIA_SPEEDS)[number];
export const TEXT_POSITIONS = ['bottom_left', 'top_left', 'bottom_center'] as const;
export type TextPosition = (typeof TEXT_POSITIONS)[number];

export const MEDIA_CONFIG = {
  image: {
    /** 이미지 파일 크기 (px) — 프레임 MO01 그대로 (1080 폭, 16:9만 1920 폭) */
    size: { '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920], '16:9': [1920, 1080] } as Record<MediaAspect, readonly [number, number]>,
    jpgQuality: 0.92,
  },
  video: {
    /** 짧은 변 px. TBD — 사전 시험에서 1080(9:16 → 1080×1920)이 데스크톱에서 실시간보다 빨랐다. "Try a smaller size"는 smaller */
    shortSide: 1080,
    smallerShortSide: 720,
    /** 초당 프레임. TBD */
    fps: 30,
    /** 한 바퀴에 걸리는 초 = 영상 길이. TBD (프레임의 "[N] s") */
    turnSeconds: { slow: 8, medium: 5, fast: 3 } as Record<MediaSpeed, number>,
  },
  /** 무료 계정의 한 달 한도 — 값은 founding-config의 FREE_LIMITS (프레임의 "[N] videos and [N] images a month") */
  free: { videosPerMonth: FREE_LIMITS.media_video_monthly.limit, imagesPerMonth: FREE_LIMITS.media_image_monthly.limit },
  sample: {
    /** 로그인 없이 샘플로 해 보는 횟수: 한 곳(IP, 로그인했으면 계정)에서 하루 (UTC). 값은 founding-config */
    triesPerDay: SIGNED_OUT_SAMPLE_TRIES_PER_DAY,
    /** 샘플이 되는 작품: 이 핸들의 계정이 공개한, 3D 모델이 있는 작품. TBD — 창작자 동의를 받은 작품을 넣는 방법은 정하지 않았다 */
    ownerHandles: ['samples'] as readonly string[],
    /**
     * 샘플 작품의 원작자 표기 — 작품 제목으로 찾는다. 샘플로 만든 이미지 · 영상에 "by {계정}" 아래 둘째 줄로 늘 들어가고, 샘플 고르는 화면에도 보인다.
     * 번역하지 않는 데이터다 (출처 · 라이선스 표기). 근거: apps/worker/seed/CREDITS.md
     */
    credits: {
      'Gingerbread House': creditLine('Model', 'Orion Pobursky', 'CC BY 2.0'),
      Voltron: creditLine('Model', 'Orion Pobursky', 'CC BY 2.0'),
      'Sample Car': creditLine('Model', 'James Jessiman', 'LDraw sample model'),
    } as Readonly<Record<string, string>>,
    /**
     * 원작자 표기 줄 (끌 수 없다): 안전영역 아래 끝 안쪽에 앉는다 — 줄 높이(sizePx × 1.3) + 위 간격(gapPx)만큼 안전영역 안을 차지하고,
     * 그 띠에 걸리는 글자는 띠 위로 올라간다 (media-scene/credit). 짧은 변 1080 기준 px. TBD (사람이 보고 정할 것)
     */
    creditBand: { sizePx: 24, gapPx: 8 },
  },
  /** 결과 파일은 서버에 올리지 않는다 — 만든 기기의 브라우저 저장소에 이 날수만큼 둔다. TBD (MED-12 라이브러리는 미정) */
  keepDays: 7,
  /** 한 사람이 동시에 만드는 수 (MED19 "One video at a time") */
  activeJobsPerUser: 1,
  /** 만드는 동안 브라우저가 알리는 간격 · 이만큼 소식이 없으면 끊긴 것으로 본다 (탭을 닫았거나 기기가 잠들었다 — 한도에 세지 않는다) */
  heartbeatMs: 5_000,
  staleAfterMs: 60_000,
  /** 이보다 부품이 많으면 "This model is large" 안내 (MED19) */
  largeModelParts: 2_000,
  /** 글자는 가장자리에서 짧은 변 1080 기준 64px 안쪽 (MO01 "Safe area") */
  safeArea: 64,
  /**
   * SNS 화면이 가리는 자리 (출력 px — image.size 기준). TBD: 오가닉 릴스의 공식 값은 확인하지 못했다.
   * 9:16은 Meta 광고 가이드의 릴스 안전영역(위 14% · 아래 35% · 좌우 6%)에 맞춘다 — 설계 ED26: 안전 사각형 x 65→1015 · y 269→1248 (950 × 979 px).
   * 16:9는 재생 막대, 나머지는 기본 여백(safeArea). 장면 · 점검(media-export) · Quick의 Safe zone 선이 모두 이 표 하나를 읽는다
   */
  safeZone: {
    '9:16': { top: 269, bottom: 672, left: 65, right: 65 },
    '4:5': { top: 64, bottom: 64, left: 64, right: 64 },
    '1:1': { top: 64, bottom: 64, left: 64, right: 64 },
    '16:9': { top: 64, bottom: 140, left: 64, right: 64 },
  } as Record<MediaAspect, { top: number; bottom: number; left: number; right: number }>,
  /**
   * 안전영역을 바꾸기 전의 값 (2026-12-10 이전). 글자 상자는 스냅샷에 저장돼서, 그때 만든 프로젝트의 템플릿 글자는 이 선 기준 자리에 있다 —
   * 불러올 때 새 안전영역 자리로 옮긴다 (media-scene/legacy-zone). 사람이 옮긴 글자는 그대로
   */
  safeZoneLegacy: { '9:16': { top: 220, bottom: 400, left: 64, right: 160 } } as Partial<Record<MediaAspect, { top: number; bottom: number; left: number; right: number }>>,
} as const;

/** 샘플 작품의 원작자 표기 (없으면 null) */
export const sampleCredit = (title: string | null | undefined): string | null => (title && Object.hasOwn(MEDIA_CONFIG.sample.credits, title) ? MEDIA_CONFIG.sample.credits[title]! : null);

export const isAspect = (v: unknown): v is MediaAspect => typeof v === 'string' && (MEDIA_ASPECTS as readonly string[]).includes(v);
export const isKind = (v: unknown): v is MediaKind => v === 'image' || v === 'video';
export const isFormat = (v: unknown): v is MediaFormat => typeof v === 'string' && (MEDIA_FORMATS as readonly string[]).includes(v);
/** 이 종류에 맞는 형식인지 (이미지는 PNG · JPG, 영상은 MP4 · WebM) */
export const formatFits = (kind: MediaKind, f: MediaFormat) => (kind === 'image' ? f === 'png' || f === 'jpg' : f === 'mp4' || f === 'webm');
