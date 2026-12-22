// Cinematic Assembly (slug cinematic-assembly)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/cinematic-assembly · assembly-sequence)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만)
import type { LightingPreset, MediaBackground } from './media-scene/schema';

/** 등록부 · 갤러리 · 점검이 같이 읽는 템플릿 이름 (template-registry와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const CAS_SLUG = 'cinematic-assembly' as const;

/** 하이라이트 세기 (Make it yours: 약 · 보통 · 강 — direction.motion.feel처럼 사람이 고른 값만 저장하고, 기본은 저장하지 않는다) */
export const CAS_SPOTLIGHT_LEVELS = ['soft', 'normal', 'strong'] as const;
export type CasSpotlightLevel = (typeof CAS_SPOTLIGHT_LEVELS)[number];
export const CAS_DEFAULT_SPOTLIGHT: CasSpotlightLevel = 'normal';
export const isCasSpotlightLevel = (v: unknown): v is CasSpotlightLevel => (CAS_SPOTLIGHT_LEVELS as readonly unknown[]).includes(v);
/** 카메라 거리 (Make it yours: 보통 · 가까이) */
export const CAS_CAMERA_LEVELS = ['normal', 'close'] as const;
export type CasCameraLevel = (typeof CAS_CAMERA_LEVELS)[number];
export const CAS_DEFAULT_CAMERA: CasCameraLevel = 'normal';
export const isCasCameraLevel = (v: unknown): v is CasCameraLevel => (CAS_CAMERA_LEVELS as readonly unknown[]).includes(v);

export const CAS_CONFIG = {
  /** 밝은 스튜디오 배경 (MEDIA_BACKGROUNDS 안에서 — 사진 배경은 Environment 필드가 얹는다) · 빛 · 가장자리 비네트. 어두운 배경(studio_dark) + 극적 조명은 부품이 칙칙해 보여 밝은 배경 + 스튜디오 3점 조명으로 바꿨다 (2026-12-22 프레임 비교) */
  background: 'studio_light' as MediaBackground,
  lighting: { preset: 'studio-3-point' as LightingPreset, intensity: 1, azimuthDeg: 40 },
  post: { vignette: 0.3 },
  /** 빛이 천천히 쓸고 간다 (방위 도): 조립 구간 · 공개 구간 */
  lightSweep: { assembly: [28, 56] as [number, number], reveal: [56, 22] as [number, number], warmth: 0.12 },
  fov: 32,
  /** 9:16 글자 없는 장면(Hook · Assembly)의 모델 자리 (화면 비율 0..1): 안전영역의 아래 UI 띠(35%)를 일부 써서 위로 쏠리지 않게 가운데에 (화면 밖으로는 나가지 않는다 — 점검 model_clipped). TBD */
  region916: { x: 0.04, y: 0.14, w: 0.92, h: 0.64 },
  /**
   * 길이 (초). card = 갤러리 카드에 적는 길이(실제는 모델이 정한다). hook = 완성 모델의 특징 부분 매크로 · reveal = 물러나며 완성 모델을 공개하고 엔딩 카드가 얹히는 곳 (엔딩 카드 목표 길이 이상).
   * 자동(auto) 길이의 조립 구간 = base + 조립 단위(그룹) 수 × perGroup, [min, max]로 자른다. 전체 상한은 SCENE_LIMITS.maxTotalSeconds를 읽는다 (여기에 적지 않는다)
   */
  seconds: { card: 24, hook: 1.8, reveal: 4.2 },
  auto: { assemblyBase: 6, perGroup: 2.3, assemblyMin: 8, assemblyMax: 36 },
  /** 목표 길이를 줄여 맞출 때 장면 구간(hook · reveal)이 가져갈 수 있는 가장 작은 비율 (조립 구간이 이보다 적게 남지 않게) */
  targetFloor: { hookShare: 0.05, revealShare: 0.14 },
  /**
   * 조립 단위(그룹): 카메라 구도의 단위이고 박자의 단위다. 순서는 늘 이미 정해진 순서(사람 지정 → 실제 Step → 서브모델 → 공간 추정)이고 이웃한 부품끼리만 묶는다.
   * max = 그룹 수 상한 (fullBuild는 쓰지 않는다) · minSeconds = 그룹 하나가 가질 가장 짧은 시간 · spatial = 단계 · 서브모델이 없는 모델을 위쪽에서부터 몇 칸으로 나눌지(위쪽 한도)
   */
  /** 박자의 속도: 처음 천천히 → 끝에서 endSpeed배 빠르게 (그룹 시간 ÷ 배속) */
  pace: { endSpeed: 1.7 },
  groups: { max: 12, minSeconds: 1.4, minParts: 1, spatialMax: 8, weightPower: 0.55 },
  /**
   * 박자: 그룹 안에서 중요한 부품(처음 나오는 종류 · 큰 부품 · 서브모델의 마지막)은 따로 느리고 크게(feature), 나머지 반복되는 작은 부품은 빠르게 한꺼번에(burst).
   * featuresPerGroup = 그룹 하나에서 따로 나오는 부품 수의 위쪽 끝 · featureSeconds = feature 하나가 날아오는 시간 · burstMinSeconds = burst가 가질 가장 짧은 시간 ·
   * importance = 부품 점수의 가중치(처음 나오는 종류 · 큰 부품 · 서브모델의 끝) · minPartsToSplit = 그룹 부품이 이보다 적으면 모두 feature 없이 하나의 흐름
   */
  beats: { featuresPerGroup: 2, featureSeconds: 0.85, burstMinSeconds: 0.5, importance: { firstKind: 1, size: 0.8, submodelEnd: 0.9 }, minPartsToSplit: 4, fullBuildMinPartSeconds: 0.14 },
  /** 부품 비행: 시작 거리(모델 대각선의 비율 — 자리 바로 위에서 짧게) · 곡선(오버슈트 없음) · 호 · 동시에 나는 부품 수 상한 */
  flight: { feature: { distanceFit: 0.26, curve: 'expo-out' as const, bulge: 0.1 }, burst: { distanceFit: 0.2, curve: 'ease-out' as const, flightSeconds: 0.8, minFall: 0.25, maxFall: 0.5 }, maxMovingParts: 90 },
  /** 하이라이트: dim = 나머지 부품이 어두워지는 정도 · strength = 레벨별 세기 · lead = 비행 앞(초) · hold = 도착 뒤(초)에 부드럽게 오르내린다 */
  spotlight: { dim: 0.12, strength: { soft: 0.55, normal: 0.8, strong: 1 } as Record<CasSpotlightLevel, number>, leadSeconds: 0.25, holdSeconds: 0.5 },
  /**
   * 카메라 (조립 구간). 구도(shot)는 그룹에서 모은다: 이웃한 그룹의 부품 상자가 합쳐도 모델 대각선의 mergeDiag 이하이고 구도 시간이 minHoldSeconds 이상이 되도록 묶는다 (구도 수 ≪ 부품 수).
   * 중요한 순간(macroMax개)에만 가까운 구도(macro)로 바꾼다. fill = 안전영역을 채우는 비율 · pad = 부품 상자에 더하는 여유 (모델 대각선의 비율) ·
   * drift = 구도를 유지하는 동안 천천히 도는 각(도) · travelSeconds = 구도 사이를 부드럽게 옮겨 가는 시간 · elevationDeg = 구도 종류별 높이 ·
   * yawStepDeg = 방위 후보 간격 · yawJumpPenalty = 앞 구도에서 크게 돌아간 방위에 주는 감점(도당) · insideGapMm = 카메라가 모델 상자 밖에 있어야 하는 틈
   */
  camera: {
    fill: { wide: 0.86, follow: 0.74, macro: 0.5 }, closeFillBoost: 1.15, minBoxFrac: 0.2, mergeDiag: 0.55, minHoldSeconds: 1.6, macroMax: 3, macroSeconds: 1.4,
    pad: 0.06, driftDeg: 22, travelSeconds: 0.9, elevationDeg: { wide: 20, follow: 26, macro: 16, top: 62 }, yawStepDeg: 30, yawJumpPenalty: 0.02, insideGapMm: 40,
    occlusion: { sampleParts: 24, sampleBoxes: 700, weight: 1.4 }, heroYawBias: 0.002, topEvery: 3,
    /** 구도의 방위는 영상 처음 → 끝에서 이 각(영웅 방위 기준, 도)을 천천히 지나간다: 카메라가 모델 둘레를 한 번에 돌지 않고 조금씩 옮겨 간다 · 목표 방위에서 벗어난 만큼의 감점(도당) · 높이가 크게 바뀌는 것의 감점(도당) */
    yawSweepDeg: [-50, 85] as [number, number], yawTargetPenalty: 0.02, elevJumpPenalty: 0.012,
  },
  /** 초점 (Focus Pull): 조리개 0..1 · 초점은 지금 조립 중인 구도의 가운데로 옮겨 간다 */
  lens: { aperture: 0.55 },
  /** Hook(완성 모델의 특징 부분 매크로) · Reveal(물러나며 완성 모델 3/4 공개)의 카메라 */
  hook: { fill: 0.55, push: 0.14, turnDeg: 18, elevationDeg: 14 },
  reveal: { fill: 0.80, elevationFrom: 12, elevationTo: 18, turnDeg: -30, pullFill: 0.74 },
};
