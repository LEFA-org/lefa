// Detail Edit (템플릿 개편 S12, slug detail-edit)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/detail-edit)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다

/** 점검 · 갤러리가 같이 읽는 템플릿 이름 (등록부와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const DETAIL_SLUG = 'detail-edit' as const;

/** 장면 역할 — 컷 구성: Hook(완성 모델 순간 노출) → Detail 1~3(클로즈업) → Side pass(옆면 통과) → Descent(위에서 내려옴) → Reveal(전체 공개) → Loop back(첫 프레임으로 이어짐) */
export const DETAIL_ROLES = ['hook', 'detail', 'side', 'descent', 'reveal', 'link'] as const;
export type DetailRole = (typeof DETAIL_ROLES)[number];

export const DETAIL_CONFIG = {
  /**
   * 기본 길이 (초): 컷마다 이 길이로 나눈다 — 합 9. detail은 컷 하나의 길이 (최대 maxDetails개).
   * 컷 길이는 박자 격자(beat)에 맞춰 반올림한다 — 아래 값은 기본 박자(120 BPM · 박자당 둘)의 격자(0.25초)에 이미 놓여 있다
   */
  seconds: { total: 9, hook: 0.5, detail: 0.75, side: 1.5, descent: 1.5, reveal: 2.25, link: 1 },
  /** 디테일 컷 수의 위쪽 끝 (후보가 모자라면 그만큼 전체 모델에 다가가는 컷으로 채운다 — 컷 수는 늘 같다) */
  maxDetails: 3,
  /**
   * 박자 격자 (Beat Sync): 음악에 비트가 있으면 사람이 "Cut to the beat"로 맞추고(장면 끝을 옮긴다), 템플릿은 음악이 없을 때의 기본 박자에 컷 시각을 맞춰 만든다.
   * 컷 사이 최소 길이는 SCENE_LIMITS.minSceneSeconds. bpm 120(TBD — media-tplv3-shell-config의 defaultBpm과 같은 값) · 박자 하나를 둘로 나눈 칸(perBeat 2)이 컷이 놓일 수 있는 시각이다
   */
  beat: { bpm: 120, perBeat: 2 },
  fov: 35,
  /** 모델이 안전영역을 채우는 비율 (카메라가 맞춘다) */
  fill: { hook: 0.9, side: 0.9, descent: 0.9, reveal: 0.88, link: 0.9, close: 0.83 },
  /** 카메라 고도 (도). descent는 위에서 시작해(from) Reveal의 고도로 내려온다 */
  elevationDeg: { hook: 16, detail: 14, side: 4, descentFrom: 78, reveal: 16, link: 16 },
  /**
   * Hook · Loop back의 도는 속도 (초당 도): 끝 장면(Loop back)이 방위각을 처음 장면(Hook)의 시작 방위까지 같은 속도로 줄여 와서, 마지막 프레임 다음 프레임이 곧 첫 프레임이다 (이음새 = 평소 한 칸).
   * 방향은 같은 쪽(−)으로 이어진다. Feel이 도는 각을 곱하면 이 이음새는 그만큼 어긋난다 (기본 Feel에서만 정확)
   */
  loopDegPerSec: 14,
  /** 카메라 움직임 (도 · 비율). 영웅 각도에서 yaw = 장면 시작 방위. 정면 = −heroOffset, 옆 = 정면 + 90 */
  turn: { detail: 20, side: { wide: 70, narrow: 40, wideAspect: 1.4 }, reveal: 26 },
  yaw: { hook: 0, reveal: 26 },
  /** Descent: 카메라 키 간격 (프레임) · 끝에서 Reveal의 첫 자세로 이어 붙이는 구간(장면 길이의 비율) */
  descent: { keyEvery: 3, blendShare: 0.3 },
  /** 밀고 들어가는 정도 (focus 컷 — DIRECTOR_CONFIG.focus.push와 같은 범위) */
  push: { detail: 0.1 },
  /** Whip Pan: 컷 사이를 가로로 훑는 전환 (push) 길이 (초). 한 영상의 전환은 이 하나뿐이다 */
  whip: { seconds: 0.2 },
  /** 효과음: 템플릿 기본 켬 (Whip Pan의 push 전환에 whoosh) */
  sfx: true,
} as const;
