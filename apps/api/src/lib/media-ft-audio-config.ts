// Media Lab Fine-tune 슬라이스 D · 음악 줄(파형 · 볼륨 선과 점 · 페이드 손잡이)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// 기준: ~/Downloads/LEFA_finetune_design_D.md §3 · §5 · §7. TBD = 사람이 정하지 않은 임시값
export const AUDIO_KEY_CONFIG = {
  /** 볼륨 점의 최대 개수 (TBD). 처음 · 끝은 페이드라 저장하지 않으니 이 수는 저장하는 점만 센다 */
  maxPoints: 12,
  /** 이웃한 점 사이의 가장 짧은 간격 (프레임) — 두 점이 같은 프레임에 놓이지 않게 */
  minGapFrames: 1,
  /** 페이드와 점이 겹치는 구간을 직선 몇 조각으로 나눠 소리 일정에 넣나 (둘을 곱하면 굽은 선이라 — TBD) */
  blendSteps: 8,
  /** 패널의 페이드 프리셋 (초, TBD): None · Short · Long */
  fadePresets: [{ id: 'none', seconds: 0 }, { id: 'short', seconds: 1 }, { id: 'long', seconds: 3 }] as const,
  /** 점을 고르고 키보드로 고칠 때: ←/→ 한 번 (초) · ↑/↓ 한 번 (소리 크기 %) · Shift면 몇 배 (TBD) */
  nudge: { seconds: 0.1, levelPct: 5, shiftFactor: 5 },
  /** 점을 누르는 칸의 크기 (px, 손가락 44 이상) · 눈에 보이는 점 지름 */
  dot: { hitPx: 44, visiblePx: 10 },
  /** 페이드 손잡이를 누르는 칸 (px) — 클립 앞 · 뒤 자르기 손잡이와 겹치는 줄 안이라 점보다 좁다 */
  handle: { hitPx: 24, visiblePx: 12 },
  /** 선을 두 번 눌러 점을 더하는 데 걸리는 간격 (ms) — 두 번 클릭 이벤트가 없는 터치용 (TBD) */
  doubleTapMs: 350,
  /** 휴대폰 시트: 막대 높이 (px) · +/− 단추가 한 번에 바꾸는 양 (TBD) */
  phone: { barHeight: 112, barInset: 12, volumePct: 5, fadeSeconds: 0.5, pointSeconds: 0.1, pointLevelPct: 5 },
} as const;

/** 파형 (E/waveform.ts): 파일마다 봉우리 몇 개를 그리나 · 읽는 시간 예산 (비트 분석과 같은 15초) · 아주 긴 파일은 앞 이 초만 (비트 분석과 같은 90초). 모두 TBD */
export const WAVEFORM_CONFIG = {
  peaks: 2000,
  budgetMs: 15_000,
  maxSeconds: 90,
  /** 음악 줄 높이 (px) — 타임라인의 다른 줄은 34 */
  laneHeight: 72,
} as const;
