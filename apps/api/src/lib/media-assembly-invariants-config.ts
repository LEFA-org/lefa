// 조립 불변식의 한도 (2026-12-22 조립 근본 수정 — test/media-asm-invariants가 읽는다). 숫자는 모두 TBD(사람이 정하지 않은 첫 값): 고친 뒤 측정값보다 조금 넉넉하고, 고치기 전 값은 확실히 넘는 자리에 두었다.
// 고치기 전(origin/main 038e15c8) → 고친 뒤 측정값은 각 줄의 주석. 테스트를 통과시키려고 이 값을 느슨하게 하지 않는다 — 넘으면 원인을 고친다.

export const ASM_INVARIANTS = {
  /**
   * 관통: 움직이는 부품의 (줄인) 상자가 다른 보이는 부품(놓인 부품 · 분해 자리에 떠 있는 부품)의 상자를 최종 자리의 겹침보다 더 파고든 부피 ÷ 움직이는 부품 상자 부피.
   * overlapFrac 넘게 파고든 적이 있는 부품의 비율 ≤ partsFrac · 가장 깊이 파고든 비율 ≤ volMax
   * (Gingerbread House Exploded: 15.7% · 0.98 → 0.8% · 0.37, Dynamic: 6.5% · 0.68 → 0.1% · 0.32)
   */
  penetration: { overlapFrac: 0.02, partsFrac: 0.015, volMax: 0.45 },
  /**
   * 퍼짐: 부품 오프셋의 가장 긴 길이 ÷ 모델 대각선 — 일반 조립(Dynamic · 쇼케이스 Build) ≤ flightDiag, 분해 자리에서 모이는 Exploded ≤ explodeDiag ·
   * 움직이는 부품 표본 중 화면(가장자리 offscreenMargin 여유) 밖으로 나간 비율 ≤ offscreenFrac
   * (Exploded 1.1 → 0.5, Dynamic 0.68 → 0.2, 쇼케이스 Build 2.2 → 0.2 · 화면 밖 최대 31.7% → 0.7%)
   */
  spread: { flightDiag: 0.25, explodeDiag: 0.55, offscreenFrac: 0.02, offscreenMargin: 0.02 },
  /**
   * 순서 (Dynamic): 단계가 없는 모델 — 도착 순위와 높이의 순위 상관 ≥ heightRho · 같은 층(아래 면 높이 layerMm) 안에서 도착 순위와 가로 중심 거리의 순위 상관 ≥ innerRho (안쪽 먼저).
   * 단계가 있는 모델 — 도착 순위와 단계 번호의 순위 상관 ≥ stepRho (실제 순서를 지킨다)
   */
  order: { heightRho: 0.9, innerRho: 0.3, stepRho: 0.95, layerMm: 3.2 },
  /** 막혀 날아오지 못하고 제자리에 나타나는 부품의 비율 위 끝 (불투명하게 — 비치지 않는다). Gingerbread 실제 단계 순서 Dynamic 8.3% */
  pop: { partsFrac: 0.1 },
} as const;
