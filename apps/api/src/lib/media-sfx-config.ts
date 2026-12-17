// 이벤트 효과음(S8)의 일정 쪽 고정값 — 어떤 소리를 언제 얼마나 세게 낼지 (웹의 합성기 값은 apps/web/src/lib/media/sfx-config.ts).
// 모든 숫자는 TBD(사람이 정하지 않은 임시값)이고 귀로 듣고 정한다. 컴포넌트나 로직에 박지 않고 여기에만 둔다. 의존성 없는 파일이다 (media-scene이 읽는다)
import type { TransitionKind, TransitionType } from './media-scene/schema';

export const SFX_KINDS = ['click', 'impact', 'whoosh', 'final-click'] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

export const SFX_CONFIG = {
  /** 효과음 기본: 프로젝트에 direction.sfx가 없고 템플릿 defaults.sfx도 없을 때. 꺼짐 = 예전 프로젝트와 내보내기는 소리가 그대로다 */
  defaultOn: false,
  /** direction.sfx.volume이 없을 때의 음량 (0..1) */
  defaultVolume: 0.8,
  /**
   * 소리 한 번이 울리는 길이 (초) — 최대 동시 개수를 셀 때 쓰고, 합성기도 이 길이만큼만 소리를 만든다 (whoosh는 전환 길이를 따르되 min..max 안에서).
   * 합성기의 나머지 값(주파수 · 감쇠)은 웹 sfx-config
   */
  ring: { click: 0.12, 'final-click': 0.45, impact: 0.8, whoosh: { min: 0.3, max: 1.2 } },
  /** 부품 결합음 (click · final-click) */
  click: {
    /** 같은 소리끼리 최소 간격 (초). 더 촘촘히 붙는 부품은 한 소리로 묶는다 (묶인 부품 수만큼 세게) */
    minGapS: 0.07,
    /** 조립 장면 하나에서 낼 최대 결합음 수 — 부품이 많으면 간격을 (조립 길이 ÷ 이 수)까지 넓혀 솎아 낸다 */
    maxPerAssembly: 40,
    /** 결합음 세기 = base × (1 + perDoubling × log2(묶인 부품 수)), 위로 max */
    gain: { base: 0.5, perDoubling: 0.12, max: 0.9 },
    /** final-click(마지막 부품이 붙는 소리)은 위 세기에 이 배율 */
    finalBoost: 1.15,
  },
  whoosh: {
    minGapS: 0.5,
    /** 휙 소리를 낼 전환: type 또는 kind (fade · cross-dissolve는 조용히 넘어간다) */
    transitions: { types: ['slide', 'zoom'] as readonly TransitionType[], kinds: ['wipe', 'push'] as readonly TransitionKind[] },
    gain: 0.45,
  },
  impact: {
    minGapS: 0.4,
    /** 임팩트를 내는 전환 kind — 템플릿이 장면 전환을 flash로 두면 그 절정(전환의 가운데)에서 쿵 소리가 난다. 따로 저장하는 값이 없다 */
    transitionKinds: ['flash'] as readonly TransitionKind[],
    gain: 0.8,
  },
  /** 한꺼번에 울리는 소리의 최대 수 (ring 길이로 겹침을 센다). 넘으면 약한 것부터 뺀다 (final-click은 남긴다) */
  maxConcurrent: 6,
  /** 영상 하나에 담는 소리의 최대 수 (넘으면 약한 것부터) */
  maxTotal: 160,
  /** 좌우 퍼짐: 소리마다 프레임에서 정한 pan(−1..1)의 크기 */
  panMax: 0.25,
} as const;
