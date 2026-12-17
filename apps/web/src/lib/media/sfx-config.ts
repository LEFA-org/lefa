// 이벤트 효과음 합성기(S8)의 고정값 — 소리마다 주파수 · 감쇠 · 세기. 전부 TBD(귀로 듣고 정한 값이 아니라 처음 잡은 임시값)이고 합성 코드(sfx-synth)에 박지 않고 여기에만 둔다.
// 일정(언제 · 얼마나 세게)은 @api/lib/media-sfx-config. 합성은 브라우저의 Web Audio만 쓰고 샘플 파일은 없다 (계약 9장: 합성, 라이선스 · 번들 증가 0)

export const SFX_SYNTH = {
  /** 내보내기 · wav 렌더 표본 속도 (믹스와 같은 값) */
  sampleRate: 48000,
  /** 합성 소리의 위 한계 (선형, 0.89 ≈ −1 dBFS): 이 값 위로는 부드럽게 눌러 클리핑하지 않는다 */
  ceiling: 0.89,
  /** 눌러 주는 곡선의 기울기 (클수록 센 소리가 일찍 눌린다) */
  drive: 1.5,
  /** 소리마다 주파수 · 길이를 seed로 흔드는 폭 (±비율) — 같은 소리가 기계처럼 반복되지 않게 */
  jitter: 0.12,
  /** 흰 잡음 조각 하나의 길이 (초) — 모든 소리가 이 조각의 다른 자리를 잘라 쓴다 (고정 seed라 늘 같다) */
  noiseSeconds: 2,
  noiseSeed: 0x5eed,

  /** 짧은 플라스틱 "딱": 고주파 잡음 한 번 + 짧게 감쇠하는 음 둘 + 낮은 몸통 */
  click: {
    noise: { highpassHz: 3200, decayS: 0.012, level: 0.9 },
    tone: { hz: 2300, partial: 2.6, decayS: 0.03, level: 0.35, partialLevel: 0.15 },
    body: { hz: 900, decayS: 0.02, level: 0.25 },
  },
  /** 마지막 부품: click + 약한 공명 (두 음이 천천히 사라진다) */
  finalClick: {
    ping: [{ hz: 1250, decayS: 0.32, level: 0.25 }, { hz: 1870, decayS: 0.22, level: 0.12 }],
  },
  /** 임팩트: 낮은 쿵(주파수가 빠르게 내려간다) + 잡음 꼬리(저역 통과가 닫힌다) + 맨 앞 짧은 딱 */
  impact: {
    thump: { fromHz: 140, toHz: 42, sweepS: 0.18, decayS: 0.55, level: 1 },
    tail: { lowpassFromHz: 1200, lowpassToHz: 200, decayS: 0.65, level: 0.5 },
    snap: { decayS: 0.01, level: 0.4, highpassHz: 1800 },
  },
  /** 휙: 잡음을 거르는 대역이 올라가며 지나가고, 소리는 종 모양으로 커졌다 작아진다 (길이 = 전환 길이) */
  whoosh: { fromHz: 500, toHz: 4000, q: 0.9, peakAt: 0.4, level: 0.9 },
} as const;
