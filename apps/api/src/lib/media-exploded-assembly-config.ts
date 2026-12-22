// Exploded Assembly (slug exploded-assembly)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/exploded-assembly)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만).
// 조립 구간의 박자(분해 상태 머묾 · 묶음 · 결합)는 Exploded 시퀀스 모듈(media-assembly-sequence-config ASEQ_CONFIG)이 정하고, 이 파일은 장면 구성 · 길이 · Make it yours의 선택지만 가진다.

/** 등록부 · 갤러리 · 점검이 같이 읽는 템플릿 이름 (template-registry와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const EXA_SLUG = 'exploded-assembly' as const;

/** 분해 거리 (Make it yours: 가깝게 · 보통 · 멀리). 보통은 저장하지 않는다 — 사람이 고른 값만 direction.motion.explode에 남는다 */
export const EXA_DISTANCE_LEVELS = ['near', 'normal', 'far'] as const;
export type ExplodeLevel = (typeof EXA_DISTANCE_LEVELS)[number];
export const EXA_DEFAULT_DISTANCE: ExplodeLevel = 'normal';
export const isExplodeLevel = (v: unknown): v is ExplodeLevel => (EXA_DISTANCE_LEVELS as readonly unknown[]).includes(v);

export const EXA_CONFIG = {
  /** 레벨별 분해 간격 배수 (SequenceSettings.distance — 1 = 기본 간격). TBD */
  distance: { near: 0.6, normal: 1, far: 1.6 } as Record<ExplodeLevel, number>,
  /**
   * 길이 (초). card = 갤러리 카드에 적는 길이(실제는 모델이 정한다). hook = 완성 모델의 특징 부분 매크로 · reveal = 물러나며 완성 모델을 공개하고 엔딩 카드가 얹히는 곳 (엔딩 카드 목표 길이 이상) ·
   * reverseReveal = "분해로 끝내기"를 켰을 때의 공개 구간 (완성 모델을 잠깐 보여 준 뒤 다시 흩어진다 — 엔딩 카드가 그 위에 얹힌다)
   */
  seconds: { card: 20, hook: 1.6, reveal: 4.2, reverseReveal: 7 },
  /** 자동(auto) 길이의 조립 구간 = base + 묶음 수 × perGroup, [min, max]로 자른다 (묶음 수는 Exploded 모듈의 묶음 상한과 같은 규칙). 전체 상한은 SCENE_LIMITS.maxTotalSeconds를 읽는다 */
  auto: { assemblyBase: 4, perGroup: 1.6, assemblyMin: 6, assemblyMax: 24 },
  /** 목표 길이를 줄여 맞출 때 장면 구간(hook · reveal)이 가져갈 수 있는 가장 작은 비율 */
  targetFloor: { hookShare: 0.05, revealShare: 0.14 },
  /** Full Build(모든 부품을 개별로): 묶음 안 부품 시간차를 이 값으로 (1에 가까울수록 하나씩 차례로) · 부품 하나에 필요한 가장 짧은 시간(초) */
  fullBuild: { stagger: 0.95, minPartSeconds: 0.14 },
  /** 장면 안 구도: Hook (완성 모델의 특징 부분에 바싹) · Reveal (물러나며 영웅 3/4 — Cinematic Assembly와 같은 톤) */
  hook: { fill: 0.55, push: 0.14, turnDeg: 18, elevationDeg: 14 },
  reveal: { fill: 0.80, elevationFrom: 12, turnDeg: -30, pullFill: 0.74 },
  /** 조명이 천천히 쓸고 간다 (방위 도): 조립 구간 · 공개 구간 */
  lightSweep: { assembly: [30, 58] as [number, number], reveal: [58, 24] as [number, number], warmth: 0.12 },
} as const;
