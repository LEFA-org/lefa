// Build Story (템플릿 개편 S14, slug build-story)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/build-story)과 카메라(build-follow)도 읽으니 의존성이 없는 파일로 둔다

/** 점검 · 갤러리가 같이 읽는 템플릿 이름 (등록부와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const STORY_SLUG = 'build-story' as const;

export const STORY_CONFIG = {
  /**
   * 총 길이 (초) · Intro(완성 모델 한 번 보여 주기) · Outro(완성 모델로 돌아와 엔딩 카드 자리 — 엔딩 카드 목표 길이 2.5초 이상). 나머지가 Build.
   * 총 길이가 다르면 Build가 늘고 줄어든다 (Intro · Outro는 길이 한도 안에서 그대로)
   */
  seconds: { total: 25, intro: 2.5, outro: 3.5 },
  /**
   * 단계 묶음 (많은 단계를 25초에 넣는 압축): 묶음 수의 위쪽 끝(max) · 묶음 하나가 가질 가장 짧은 시간(minSeconds — 단계가 이보다 촘촘하면 이웃한 단계를 묶는다).
   * 묶음은 이웃한 단계끼리만 묶는다 (순서는 늘 실제 단계 순서). 묶음이 쓰는 시간 ∝ 부품 수 ^ weightPower (부품이 많은 묶음에 더 오래, 0 = 모두 같은 시간)
   */
  groups: { max: 48, minSeconds: 0.4, weightPower: 0.5 },
  /** 부품이 날아오는 가장 긴 시간(초 — 묶음 시간이 이보다 길면 묶음의 끝에서 이만큼만 난다) · 거리 (모델 상자 대각선의 비율 — 가까이서 살짝 내려앉는다, Satisfying Build보다 훨씬 작다) · 곡선 */
  flight: { maxSeconds: 1.1, distanceFit: 0.22, curve: 'ease-out' as const },
  /**
   * 부품 묶음에서 동시에 나는 부품 수 상한(Feel이 정한 값에 곱하는 크기 등급별 배율). Feel의 속도 편차(speedVar)는 쓰지 않는다 — 안정적인 연출
   */
  capScale: { small: 1, medium: 1, large: 0.85 },
  /** 단계가 이보다 많으면 묶음 트랙의 대상 id 목록이 스냅샷 크기 한도에 닿는다 (EDITOR_CONFIG.maxSnapshotBytes) — 그때는 묶음 없이 모델 전체를 한 번에 (구간 리듬 없이) */
  maxTargetIds: 9000,
  /**
   * 카메라: 초당 도는 각도(턴테이블 기본 6°보다 느리다 — 안정적) · 고도 · 시야각 ·
   * stepFocus = 현재 놓이는 부품 쪽으로 바라보는 점을 옮기는 정도 (0 = 놓인 부품 전체의 가운데, 1 = 지금 놓이는 부품의 가운데) · focusWindowSeconds = "지금 놓이는" 부품을 세는 앞 · 뒤 시간
   */
  camera: { degPerSecond: 3.5, elevationDeg: 22, fov: 35, fill: 0.8, /* 모델이 자리를 채우는 비율 — 제목 · 만든 이 줄 위에 여백이 남게 세 장면 모두 같은 값 (TBD) */ stepFocus: 0.55, focusWindowSeconds: 0.7 },
  /** 단계 표시 ("Step 12 / 187"): 묶음마다 마지막 단계 번호를 보인다. 모양은 'of' = "12 / 187" 앞에 Step을 붙인 글자는 화면이 만든다 (text step-number) */
  stepLabel: { style: 'step-of' as const },
  /** 이전 부품 반투명 (선택, 기본 꺼짐): 새 묶음이 놓이기 시작하면 앞 묶음의 부품이 이 투명도까지 흐려진다. 단계가 이보다 많으면 키프레임이 폭증해서 끄고 이유를 보인다 */
  fade: { opacity: 0.35, fadeSeconds: 0.4, maxSteps: 400 },
  /** 서브모델 완성 시점에서 잠깐 멈춤 (선택, 기본 꺼짐): 멈춤 길이(초, TBD) · 멈춤 수의 위쪽 끝 (부품이 많은 서브모델부터) · 서브모델이 이 수 이상일 때만 */
  pause: { seconds: 0.9, max: 4, minSubmodels: 2 },
  /** 처음 모습의 선택 값 기본 (사람이 고르기 전 — 저장은 사람이 고른 값만) */
  defaults: { stepLabel: false, fadePrevious: false, pauseAtSubmodels: false },
} as const;
