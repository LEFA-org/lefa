// Media Lab Fine-tune 슬라이스 D · 전환 고르기(Transition in)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// 기준: ~/Downloads/LEFA_finetune_design_D.md §3 · §7. TBD = 사람이 정하지 않은 임시값
export const TRANSITION_CONFIG = {
  /** 고르기 칩의 순서 (TBD). 방향이 있는 것은 DIRECTIONAL. Blur whip은 Safari의 캔버스 filter 문제로 1차에서 뺐다 (설계 §6 위험 2 · §7-1) */
  choices: ['cut', 'fade', 'cross-dissolve', 'slide', 'zoom', 'wipe', 'push', 'flash'] as const,
  /** 새 장면이 들어오는 쪽을 고를 수 있는 효과 */
  directional: ['slide', 'wipe', 'push'] as const,
  /** 효과 그림 칩이 보여 주는 진행도 (절반쯤 진행한 모습) */
  chipProgress: 0.5,
  /** 길이 슬라이더: 가장 짧은 길이 · 눈금 (초). 타임라인 블록 끌기도 같은 눈금 (TBD) */
  minSeconds: 0.1,
  stepSeconds: 0.05,
  /** 블록을 고르고 ←/→ 한 번 · Shift+←/→ 한 번 (초, TBD) */
  keyStepSeconds: 0.05,
  keyBigStepSeconds: 0.25,
  /** 길이 한도에 더하는 규칙: 이웃한 두 장면 중 짧은 쪽의 이 몫까지 (장면이 통째로 가려지지 않게. 1이면 이 규칙을 끈다 — TBD) */
  maxShareOfShorterScene: 0.5,
  /** Preview 단추가 전환을 한 번 재생하는 앞뒤 여유 (초, TBD) */
  previewLeadSeconds: 0.5,
} as const;
