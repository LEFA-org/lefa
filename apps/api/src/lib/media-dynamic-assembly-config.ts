// Dynamic Assembly (slug dynamic-assembly)의 고정값 · 시퀀스 선택 규칙. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 한 영상에서 장면마다 다른 조립 시퀀스를 쓰는 조합. 어떤 시퀀스를 쓸지는 모델의 모습(서브모델 · 조립 단계 · 부품 수)과 "지금 레지스트리에 있는 종류"로 정한다 — 규칙은 이 데이터뿐이다.
// 장면 엔진(media-scene/dynamic-assembly)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만).

/** 등록부 · 갤러리 · 점검이 같이 읽는 템플릿 이름 (template-registry와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const DYA_SLUG = 'dynamic-assembly' as const;

/** 선택 규칙이 보는 모델의 모습 (media-scene/dynamic-assembly modelShape가 만든다) */
export type DynamicShape = { parts: number; submodels: number; steps: number; hasSteps: boolean; layers: number };
/** 조건: 모두 맞아야 쓴다 (없는 조건은 통과). 모델 모습만 읽는다 */
export type DynamicWhen = { minParts?: number; minSubmodels?: number; maxSubmodels?: number; hasSteps?: boolean; minSteps?: number; minLayers?: number };
/** 자리(구간) 하나: prefer = 앞에 있는 것부터 보고 조건에 맞고 레지스트리에 있는 첫 종류를 쓴다 (모두 없으면 fallback). share = 조립 부품에서 이 구간이 맡는 비율 · minSeconds = 구간이 가질 가장 짧은 시간 */
export type DynamicSlot = { id: 'opening' | 'middle' | 'finale'; prefer: { kind: string; when?: DynamicWhen }[]; fallback: string; share: number; minSeconds: number; /** 이 구간에 걸 설정 (SequenceSettings 중 걸러져 쓰인다) */ settings?: Record<string, unknown> };

export const DYA_CONFIG = {
  /**
   * 구간 목록 (순서대로 조립). 레지스트리에 없는 종류 · 조건이 안 맞는 종류는 건너뛴다.
   * 2026-12-22 (주인): 다이내믹 조립은 "겉모습에 맞춘 조립"이 아니라 "속을 쌓아 가는 조립"이다 — 구간 순서는 늘 조립 순서(실제 단계 → 서브모델 → 아래에서 위 · 안쪽에서 바깥, sequential structuralOrder) 그대로이고,
   * 구간마다 그 순서를 지키는 모듈만 쓴다: 단계가 있으면 Sequential(단계 순서) · 단계가 없으면 Layer(아래층부터, 층 안은 안쪽부터).
   * 겉모습 · 퍼짐이 정하는 모듈(Exploded · Wave · Directional)과 모델 밖에서 덩어리를 지어 날려 오는 Submodel(덩어리가 화면 밖까지 퍼졌다)은 쓰지 않는다. 하이라이트(부품이 밝아진다)도 걸지 않는다
   */
  slots: [
    { id: 'opening', share: 0.4, minSeconds: 3, fallback: 'sequential', prefer: [{ kind: 'sequential', when: { hasSteps: true } }, { kind: 'layer', when: { hasSteps: false, minLayers: 3 } }] },
    { id: 'middle', share: 0.4, minSeconds: 3, fallback: 'sequential', prefer: [{ kind: 'sequential', when: { hasSteps: true } }, { kind: 'layer', when: { hasSteps: false, minLayers: 3 } }] },
    // 끝: 순서 그대로의 마지막 몇 개 부품을 느리게 (Sequential — 하이라이트 없이)
    { id: 'finale', share: 0.2, minSeconds: 2.4, fallback: 'sequential', prefer: [{ kind: 'sequential' }] },
  ] satisfies DynamicSlot[],
  /** 구간 수 줄이기: 조립할 부품이 (구간 수 × minPartsPerSlot)보다 적거나 시간이 모자라면 dropOrder의 앞에서부터 구간을 뺀다 (구간이 하나면 시퀀스 하나로 이어진다 — finale의 하이라이트는 걸지 않는다) */
  minPartsPerSlot: 3, dropOrder: ['middle', 'opening'] as const,
  /** 구도: 한 구간이 가진 구도 시간이 이보다 짧으면 구간을 줄인다는 뜻은 아니고, 구간 길이의 아래 끝은 slots[].minSeconds다 */
  /** 마지막(finale) 구간의 부품 수: 조립 순서의 마지막 이만큼 (전체의 비율과 [min, max] 중 큰 쪽이 아닌 비율을 [min, max]로 자른 값) */
  finale: { share: 0.12, min: 1, max: 8 },
  /** 길이 (초). card = 갤러리 카드에 적는 길이. hook · reveal은 Cinematic Assembly와 같다. 자동 길이 = base + 구간 수 × perSlot, [min, max]로 자른다 */
  seconds: { card: 28, hook: 1.6, reveal: 4.2 },
  auto: { assemblyBase: 3, perSlot: 5, assemblyMin: 9, assemblyMax: 42 },
  targetFloor: { hookShare: 0.05, revealShare: 0.12 },
  /** Full Build: 부품 하나에 필요한 가장 짧은 시간(초) — 구간 합이 이만큼 늘어난다 */
  fullBuild: { minPartSeconds: 0.14 },
  /** 장면 안 구도: 구간마다 끝 방위를 이만큼(도, 영웅 방위 기준) 비켜 두어 컷마다 다른 쪽에서 본다 · elevationDeg = 조립 장면의 시작 높이(도) */
  camera: { yawStepDeg: 28, fill: 0.74, elevationDeg: 20 },
  hook: { fill: 0.55, push: 0.14, turnDeg: 18, elevationDeg: 14 },
  reveal: { fill: 0.80, elevationFrom: 12, turnDeg: -30, pullFill: 0.74 },
  lightSweep: { assembly: [28, 56] as [number, number], reveal: [56, 22] as [number, number], warmth: 0.12 },
} as const;
