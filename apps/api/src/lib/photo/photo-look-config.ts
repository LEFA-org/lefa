// Photo Mode (촬영) 고정값: 이름 목록과 숫자를 모두 여기 한 곳에 둔다. 웹 · 뷰어도 이 파일을 읽는다 — DB · node 모듈 금지.
// TBD = 사람이 정하지 않은 임시값 (PRD v1 §2.2 · §2.3). 컴포넌트 · 순수 함수에 숫자를 박지 않는다. 정해지면 이 파일만 바꾼다.
// 환경 4종의 실제 값은 실제 샘플(Gingerbread House 외 2~3개)로 나란히 비교한 뒤 주인이 확정한다.
import type { LightingPreset } from '../media-scene/schema';
import type { MediaBackground } from '../media-config';

/** 촬영 환경 4종 (PM-05) */
export const PHOTO_ENVIRONMENTS = ['bright_studio', 'dark_studio', 'soft_daylight', 'solid'] as const;
export type PhotoEnvironment = (typeof PHOTO_ENVIRONMENTS)[number];
/** 브릭 표현 (PM-06): Realistic = 지금 그대로 (뷰어 Quality 'realistic'), Clean = 지금의 standard (광택 끔 · 반사 약하게) */
export const PHOTO_MATERIALS = ['realistic', 'clean'] as const;
export type PhotoMaterial = (typeof PHOTO_MATERIALS)[number];
/** 프레임 비율 (PM-07): 현재 화면 + 고정 4종 */
export const PHOTO_ASPECTS = ['current', '1:1', '4:5', '16:9', '9:16'] as const;
export type PhotoAspect = (typeof PHOTO_ASPECTS)[number];
export type PhotoFixedAspect = Exclude<PhotoAspect, 'current'>;
/** 출력 품질: default = 긴 변 2048, light = 1024, high = 3840 (기기 검증 전이라 꺼 둔다) */
export const PHOTO_QUALITIES = ['default', 'light', 'high'] as const;
export type PhotoQuality = (typeof PHOTO_QUALITIES)[number];
/** 렌즈 3종 (PM-03) — 원근 카메라에서만 */
export const PHOTO_LENSES = ['wide', 'standard', 'tele'] as const;
export type PhotoLens = (typeof PHOTO_LENSES)[number];
/** 단색 환경의 배경: P0는 영상 호환(MediaBackground)을 지키려 기존 배경 3종으로 시작한다 (자유 색은 P1) */
export const PHOTO_SOLIDS = ['warm_paper', 'sunny', 'brick_red'] as const satisfies readonly MediaBackground[];
export type PhotoSolid = (typeof PHOTO_SOLIDS)[number];
/** 추천 구도 6종 (PM-02): 처음 3개 + 더보기 3개 */
export const PHOTO_COMPOSITIONS = ['three_quarter', 'low', 'side', 'top', 'back', 'isometric'] as const;
export type PhotoComposition = (typeof PHOTO_COMPOSITIONS)[number];

type EnvSpec = { background: MediaBackground | null; lighting: { preset: LightingPreset; intensity: number; azimuthDeg: number } };

export const PHOTO_CONFIG = {
  /** 렌더러 판 이름 — ShotSnapshot.renderer. 그림이 달라지는 변경(조명 · 재질 · 합성)이 있으면 올린다 */
  rendererVersion: 'photo-r1',
  /** 환경 4종 → 기존 Media Lab 배경 · 조명 (영상과 호환되는 범위). background가 null이면 단색(solid)에서 고른 배경. 모두 TBD */
  environments: {
    bright_studio: { background: 'studio_light', lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } },
    dark_studio: { background: 'studio_dark', lighting: { preset: 'dramatic', intensity: 1, azimuthDeg: 0 } },
    soft_daylight: { background: 'sky', lighting: { preset: 'soft', intensity: 1, azimuthDeg: -60 } },
    solid: { background: null, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } },
  } as Record<PhotoEnvironment, EnvSpec>,
  /** 단색의 처음 색 (TBD) */
  defaultSolid: 'warm_paper' as PhotoSolid,
  /** 바닥 그림자의 처음 상태 (투명 배경이 켜지면 잠긴다 — 값은 보관해 두었다가 해제하면 복구한다) */
  defaultShadow: true,
  defaultMaterial: 'realistic' as PhotoMaterial,
  /** 밝기 · 빛 방향의 범위 = Media Lab 조명 범위 (LIGHTING_LIMITS와 같다 — 영상에서 재현되는 범위) */
  lighting: { intensity: { min: 0.2, max: 2 }, azimuthDeg: { min: -180, max: 180 } },
  /** 렌즈 3종: 가로가 아닌 세로 시야각 (도). 표준 = 뷰어의 기본(40). TBD */
  lenses: { wide: { fovDeg: 70 }, standard: { fovDeg: 40 }, tele: { fovDeg: 20 } } as Record<PhotoLens, { fovDeg: number }>,
  /** 원근 시야각의 허용 범위 = 뷰어 setCamera가 받는 범위 */
  fovDeg: { min: 10, max: 100 },
  /** 직교 카메라: 화면에 보이는 세로 길이(mm)의 범위 */
  orthoHeight: { min: 1, max: 100000 },
  /** 카메라 좌표 · 거리 한도 (mm) */
  coordMax: 1e6,
  minTargetDistance: 1e-3,
  /** 고정 비율 4종 (PRD §2.3 표) — 가로 : 세로 */
  ratios: { '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9, '9:16': 9 / 16 } as Record<PhotoFixedAspect, number>,
  /** "현재 화면" 비율의 허용 범위 (뷰어 장면 영역의 가로 / 세로). TBD */
  currentRatio: { min: 0.4, max: 2.5 },
  /** 품질 → 긴 변 px (PRD §2.3 기준값). high는 기기 검증 전까지 enabled false (TBD) */
  qualities: { default: { longSide: 2048, enabled: true }, light: { longSide: 1024, enabled: true }, high: { longSide: 3840, enabled: false } } as Record<PhotoQuality, { longSide: number; enabled: boolean }>,
  /** 기기 한도 점검에서 쓰는 보수적 기본값 (측정 전 TBD): 한 변 · 전체 화소 상한 */
  device: { defaultMaxSide: 4096, defaultMaxPixels: 16_000_000 },
  /** 정면 (카메라 방위 기준: 0° = +z 쪽에서 보는 면 = viewDir 방위). 정보가 없을 때의 모델 기본 축 (TBD) */
  defaultFrontYawDeg: 0,
  /** 문자열 길이 한도 */
  idMax: 128,
  /** 구도 추천 (PM-02) */
  compose: {
    /** 전경에서 각 변에 남기는 여백 (프레임 변의 비율). 목표값과 검사 하한을 따로 둔다 (PRD §2.1-4: 최소 5%). TBD */
    fitMargin: 0.06,
    minMargin: 0.05,
    /** 후보 6종: 정면에서 얼마나 돌아가고(azOffsetDeg) 몇 도 높이에서 보는가(elevationDeg). 등각은 직교. TBD */
    views: {
      three_quarter: { azOffsetDeg: 35, elevationDeg: 12, projection: 'perspective' },
      low: { azOffsetDeg: 25, elevationDeg: -5, projection: 'perspective' },
      side: { azOffsetDeg: 90, elevationDeg: 4, projection: 'perspective' },
      top: { azOffsetDeg: 0, elevationDeg: 70, projection: 'perspective' },
      back: { azOffsetDeg: 180, elevationDeg: 10, projection: 'perspective' },
      isometric: { azOffsetDeg: 45, elevationDeg: 35.264, projection: 'orthographic' },
    } as Record<PhotoComposition, { azOffsetDeg: number; elevationDeg: number; projection: 'perspective' | 'orthographic' }>,
    /** 처음 렌더하는 후보 수 (나머지는 요청 시) */
    initialCount: 3,
    /** 현재 시점과 이 각도 안이면 "거의 같은 구도"로 보고 뒤로 보낸다 (도) */
    similarAngleDeg: 12,
    /** 낮은 시점이 바닥 밑으로 내려가지 않게: 카메라 높이의 바닥 여유 (모델 대각선의 비율) */
    floorClearanceFrac: 0.02,
    /** 이 고도(도) 이상으로 내려다보면 "수직 시선"으로 보고 정면을 현재 방향에서 못 읽는다 */
    verticalViewDeg: 80,
  },
  /** 접사 (PM-04): 선택한 부품이 프레임 짧은 쪽을 채우는 비율 · 더 가까이 갈 수 없는 거리(mm) · 부품 대각선 대비 최소 거리. TBD */
  closeUp: { fill: 0.6, minDistanceMm: 8 },
  /** 전체 보기 (현재 방향 유지 + 맞춤)의 여백 */
  frameAllMargin: 0.06,
} as const;

/**
 * 배경을 칠하는 모양 (뷰어가 촬영 PNG의 배경을 직접 칠한다 — PRD D2). 색은 apps/web/src/lib/media/labels.ts BACKGROUNDS와 같은 값이다 (영상과 같은 배경색) — 한쪽만 고치지 않는다.
 * radial은 가운데 위(0.42)에서 퍼지는 원형 (labels.ts radial과 같다), linear는 위에서 아래
 */
export type PhotoPaint = { type: 'transparent' } | { type: 'solid'; color: string } | { type: 'linear'; top: string; bottom: string } | { type: 'radial'; inner: string; outer: string };
export const PHOTO_BACKGROUND_PAINT: Record<MediaBackground, PhotoPaint> = {
  studio_light: { type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' },
  studio_dark: { type: 'radial', inner: '#34343a', outer: '#0c0c0e' },
  warm_paper: { type: 'solid', color: '#f1e8d6' },
  brick_red: { type: 'linear', top: '#cf3a2c', bottom: '#8e1d16' },
  sky: { type: 'linear', top: '#eef4fb', bottom: '#b8cbe4' },
  sunny: { type: 'linear', top: '#ffd45c', bottom: '#fff1cc' },
  transparent: { type: 'transparent' },
};
/** 저장하는 ShotSnapshot JSON의 크기 상한 (바이트). 알 수 없는 필드를 거절하니 정상 값은 1KB 안쪽이다 — 방어용 (TBD) */
export const SHOT_SNAPSHOT_MAX_BYTES = 4096;

/** 고정 비율의 가로 : 세로 */
export const photoRatioOf = (aspect: PhotoFixedAspect): number => PHOTO_CONFIG.ratios[aspect];
export const isPhotoEnvironment = (v: unknown): v is PhotoEnvironment => typeof v === 'string' && (PHOTO_ENVIRONMENTS as readonly string[]).includes(v);
