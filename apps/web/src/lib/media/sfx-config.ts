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
  jitter: 0.22,
  /** 흰 잡음 조각 하나의 길이 (초) — 모든 소리가 이 조각의 다른 자리를 잘라 쓴다 (고정 seed라 늘 같다) */
  noiseSeconds: 2,
  noiseSeed: 0x5eed,

  /** 짧은 플라스틱 "딱": 고주파 잡음 한 번 + 짧게 감쇠하는 음 둘 + 낮은 몸통 */
  click: {
    noise: { highpassHz: 1400, decayS: 0.02, level: 0.55 },
    tone: { hz: 1500, partial: 1.7, decayS: 0.022, level: 0.16, partialLevel: 0.05 },
    body: { hz: 420, decayS: 0.035, level: 0.5 },
  },
  /** 마지막 부품: click + 약한 공명 (두 음이 천천히 사라진다) */
  finalClick: {
    ping: [{ hz: 780, decayS: 0.14, level: 0.1 }, { hz: 1170, decayS: 0.09, level: 0.04 }],
  },
  /** 임팩트: 낮은 쿵(주파수가 빠르게 내려간다) + 잡음 꼬리(저역 통과가 닫힌다) + 맨 앞 짧은 딱 */
  impact: {
    thump: { fromHz: 110, toHz: 48, sweepS: 0.12, decayS: 0.4, level: 0.8 },
    tail: { lowpassFromHz: 700, lowpassToHz: 160, decayS: 0.5, level: 0.3 },
    snap: { decayS: 0.014, level: 0.2, highpassHz: 900 },
  },
  /** 휙: 잡음을 거르는 대역이 올라가며 지나가고, 소리는 종 모양으로 커졌다 작아진다 (길이 = 전환 길이) */
  whoosh: { fromHz: 300, toHz: 2200, q: 0.5, peakAt: 0.45, level: 0.5 },
} as const;
