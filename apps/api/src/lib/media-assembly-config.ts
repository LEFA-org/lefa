// "조립" 템플릿(slug assembly, 조립 재설계 S2 — 플래그 MEDIA_ASSEMBLY_V1)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/assembly)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만).
// 스타일(조립 스타일)은 direction.motion.variant에 저장한다: 기본(guided)은 저장하지 않는다 (Build Story의 classic과 같은 관례 — 예전 스냅샷과 같은 모양).

/** 등록부 · 갤러리 · 점검이 같이 읽는 템플릿 이름 (template-registry와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const ASM_SLUG = 'assembly' as const;

/** 조립 스타일: guided = 설명서처럼(기본) · exploded = 퍼져서 모이기(바닥에 펼쳐 두고 옆에서 조립 — 2026-12-24 재설계). 빠르게 감기 · 펼쳐 놓고 조립은 뒤의 조각이 더한다 (이 목록에 값을 더하고 아래 ASM_STYLE_NAMES · DESCS와 레지스트리 한 줄) */
export const ASM_STYLES = ['guided', 'exploded'] as const;
export type AsmStyle = (typeof ASM_STYLES)[number];
export const ASM_DEFAULT_STYLE: AsmStyle = 'guided';
export const isAsmStyle = (v: unknown): v is AsmStyle => (ASM_STYLES as readonly unknown[]).includes(v);
/** 저장된 값 → 스타일 (없거나 모르는 값 — 다른 템플릿의 Variant 이름 포함 — 은 기본) */
export const asmStyleFrom = (v: unknown): AsmStyle => (isAsmStyle(v) ? v : ASM_DEFAULT_STYLE);

/** 화면 이름 · 한 줄 설명 (영어 문장이 번역 키 — apps/web/src/i18n/{ko,ja}/media-assembly.ts) */
export const ASM_STYLE_NAMES: Readonly<Record<AsmStyle, string>> = { guided: 'By the manual', exploded: 'Spread and gather' };
export const ASM_STYLE_DESCS: Readonly<Record<AsmStyle, string>> = {
  guided: 'One step at a time, the key parts one by one.',
  exploded: 'Every part is laid out on the floor, then built up beside it.',
};

/**
 * 조립 속도 슬라이더 (설계 4.1 — SequenceSettings.speed에 저장하는 배율, 1 = 저장하지 않는다). Auto = 조립 구간 = 자연 길이 ÷ 속도 · Manual = 장면 안에서 조립이 먼저 끝난다(1 미만은 효과가 없어 못 고른다) · Target = 길이가 속도를 정한다.
 * min · max · step은 시퀀스 모듈의 speed 범위(ASEQ_RANGES) 안이어야 한다. 모두 TBD
 */
export const ASM_PACE = { min: 0.25, max: 2, step: 0.25, default: 1 } as const; // min 0.5 → 0.25 (TBD 2026-12-25 주인 결정 — 놓는 속도를 사용자가 정한다. 1 미만은 간격과 비행이 함께 느려진다)

export const ASM_CONFIG = {
  pace: {
    ...ASM_PACE,
    /** 빠르게 해도 조립 구간은 이보다 짧아지지 않는다 (초 — 자연 길이가 이보다 짧으면 자연 길이). 작은 모델에서 부품이 날 시간이 모자라 조립이 사라지지 않게 */
    minAssemblySeconds: 4,
    /**
     * "설명서처럼"에서 부품이 서로 뚫지 않는 빠르기의 위쪽 (조립 구간 1초에 놓는 부품 수, TBD). 슬라이더의 빠른 쪽 끝과 Target 경고가 읽는다.
     * 2026-12-24 실측(M1 = 관통 부품이 움직인 부품의 0.5% 이하): Gingerbread 1461은 초당 21.5개(2×)에서 단계 없는 파일이 9개로 넘고, 초당 24개를 넘으면 두 파일 모두 11~34개.
     * 18.8개(1.75×)까지는 2~3개. cube 178 · big 5000(합성 격자)은 어느 속도에서도 0이라 값을 정하지 못한다
     */
    maxPartsPerSecond: 21,
  },
  /**
   * 길이 (초). card = 갤러리 카드에 적는 길이(실제는 모델이 정한다). hook = 완성 모델의 특징 부분 매크로 · reveal = 물러나며 완성 모델을 공개하고 엔딩 카드가 얹히는 곳.
   * "퍼져서 모이기"는 Exploded Assembly의 값(media-exploded-assembly-config)을 그대로 쓴다 — 이 값은 "설명서처럼"의 것
   */
  seconds: { card: 20, hook: 1.6, reveal: 4.2 },
  /** "설명서처럼"의 자동(auto) 길이는 guided 모듈의 자연 길이(media-assembly-guided-config). 여기 값은 모델 정보가 없을 때의 조립 구간 (초) */
  auto: { noModelSeconds: 8.2 },
  /** 목표 길이를 줄여 맞출 때 장면 구간(hook · reveal)이 가져갈 수 있는 가장 작은 비율 */
  targetFloor: { hookShare: 0.05, revealShare: 0.14 },
  /** 단계 없는 모델의 대체 조립 트랙: 부품이 떨어지는 거리를 모델 크기의 몇 배로 (TBD) */
  fallbackFlight: { distanceFit: 0.16 },
  /** 장면 안 구도 (Dynamic Assembly의 한 구간과 같은 톤): 조립 장면의 시작 채움 · 높이 · 도는 각 / Hook · Reveal */
  camera: { fill: 0.74, elevationDeg: 20, turnDeg: 40 },
  hook: { fill: 0.55, push: 0.14, turnDeg: 18, elevationDeg: 14 },
  reveal: { fill: 0.80, elevationFrom: 12, turnDeg: -30 },
  /**
   * "설명서처럼"의 마무리 (2026-12-25 주인: "등장이 아닌 잘 중간에 맞춰 마무리") — 모두 TBD. Reveal의 처음 자세는 조립의 끝 자세와 같고(같은 모델 자리 · 방위 · 높이 · 채움),
   * holdSeconds 뒤 settleSeconds 동안 글자를 피한 자리의 완성 모습으로 부드럽게 옮겨 간 다음, 남은 시간은 driftDeg만큼만 아주 천천히 돈다 (멈춘 그림으로 굳지 않게).
   * Reveal이 짧으면 두 시간 모두 장면 길이의 holdShare · settleShare 안으로 줄인다. 이 모양을 못 만들 만큼 짧으면(minFrames 미만) 예전 orbit Reveal 그대로
   */
  guidedEnd: { holdSeconds: 0.25, settleSeconds: 1.3, driftDeg: -6, holdShare: 0.1, settleShare: 0.4, minFrames: 8 },
  /** 조명이 천천히 쓸고 간다 (방위 도): 조립 구간 · 공개 구간 */
  lightSweep: { assembly: [28, 56] as [number, number], reveal: [56, 22] as [number, number], warmth: 0.12 },
} as const;

/**
 * 플래그(MEDIA_ASSEMBLY_V1)가 켜졌을 때 새 프로젝트 선택에서 숨기는 옛 3D 템플릿 (저장된 프로젝트는 열리고 저장되고 내보내진다 — 숨기기만, 별칭 이전은 마지막 조각).
 * 사진 · 이미지 템플릿과 모델 투어(hero-reveal)는 건드리지 않는다. cinematic-reveal(쇼케이스)은 사진만인 프로젝트의 기본 템플릿이라 3D 프로젝트의 목록에서만 숨긴다
 */
export const ASM_HIDDEN_3D: readonly string[] = [
  'cinematic-reveal', 'exploded-assembly', 'dynamic-assembly', 'assembly-preview',
  'exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit',
];
/** 플래그가 켜졌을 때 3D 구역의 카드 순서: 조립이 첫 번째, 모델 투어가 둘째 */
export const ASM_CARD_ORDER: readonly string[] = [ASM_SLUG, 'hero-reveal'];

/** 저장 · 입력값 → 쓸 수 있는 속도 (모르는 값은 1, 범위 밖은 끝값) */
export const asmSpeedFrom = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(ASM_PACE.max, Math.max(ASM_PACE.min, v)) : ASM_PACE.default);
