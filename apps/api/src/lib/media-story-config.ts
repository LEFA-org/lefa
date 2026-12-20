// Build Story (템플릿 개편 S14, slug build-story)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/build-story)과 카메라(build-follow)도 읽으니 의존성이 없는 파일로 둔다

/** 점검 · 갤러리가 같이 읽는 템플릿 이름 (등록부와 같아야 한다 — media-tplmerge 테스트가 본다) */
export const STORY_SLUG = 'build-story' as const;

/**
 * Variant (direction.motion.variant에 저장되는 이름, 화면은 t()): classic = 지금까지의 Build Story (저장값이 없으면 이것) · diorama = 서브모델(서브어셈블리) 단위로 그 자리에서 자라는
 * 야외 디오라마 연출 (아래 STORY_CONFIG.diorama). classic은 저장하지 않는다 — 기본 모습은 이 Variant를 더하기 전과 한 비트도 다르지 않다
 */
export const STORY_VARIANTS = ['classic', 'diorama'] as const;
export type StoryVariant = (typeof STORY_VARIANTS)[number];
export const STORY_DEFAULT_VARIANT: StoryVariant = 'classic';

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
  /**
   * Diorama Variant (인스타 조립 영상 느낌 — 야외 디오라마에서 서브어셈블리가 하나씩 자란다). 숫자는 모두 TBD(눈으로 맞출 값).
   *  - seconds: 총 길이(classic 25초보다 길다) · Intro(완성 모델 짧게 — 제목) · Outro(완성 모델이 시작 구도로 돌아온다 + 엔딩 카드 자리). 나머지가 Build
   *  - background · lighting · warmth: 따뜻한 낮 (배경은 MEDIA_BACKGROUNDS 안에서 — 모래 · 풀밭 바닥은 렌더러에 없다) · post: 가장자리를 살짝 눌러 시선을 모은다 (비네트만 — 그레인은 끈다)
   *  - segments: 서브어셈블리 묶음. 서브모델이 바뀌는 곳이 경계 (같은 서브모델이 이어지는 단계끼리 한 묶음) — 너무 작은 묶음은 이웃과 합치고 max개 이하로.
   *    서브모델로 나눌 수 없으면(서브모델이 거의 없다) fallback개로 부품 수가 같게 나눈다. minShare = 한 묶음이 가져야 할 가장 작은 부품 비율
   *  - pace: 처음 천천히 → 점점 빠르게. 묶음 시간 ÷ (startSpeed → endSpeed로 늘어나는 배속)
   *  - rest: 서브어셈블리가 끝난 뒤 아무 부품도 오지 않는 쉼 (이 동안 카메라가 물러나 지금까지 놓인 것을 보여 준다)
   *  - flight: 부품이 위에서 떨어지는 거리 · 시간 · 곡선 (classic보다 크게 — 가볍게 떨어져 짧게 안착)
   *  - camera: 한 바퀴(360°)를 영상 전체에 고르게 — 처음 · 끝 방위가 같다. minRatio = 가장 가까이 갈 때의 거리 비율(완성 모델 거리 대비) · maxRatio = 놓인 부품 전체를 담으려고 완성 모델 거리보다 더 물러날 수 있는 한도 · frameMargin = 다가가도 이미 놓인 부품이 화면 가장자리에서 떨어져 있어야 하는 비율(음수 = 그만큼 잘려도 된다 — 지금 놓이는 부품만 온전하면 된다) · recentSeconds = 서브어셈블리 안에서도 최근 이만큼 놓인 부품 둘레로 좁혀 따라간다 · region = 9:16에서 Build 장면의 모델 자리(화면 비율 0..1 — 안전영역 아래 UI 띠까지 써서 모델이 화면 가운데, 약 45%에 크게 오게) ·
   *    restSeconds = 이보다 긴 쉼(= 서브어셈블리의 경계)에서만 물러난다 · smoothSeconds = 바라보는 점을 번지게 하는 폭 · zoomSmoothSeconds = 거리 비율을 번지게 하는 폭 · maxChangePerSecond = 거리 비율이 변하는 가장 빠른 속도
   *  - lens: 피사계 심도(Build 장면에만, 초점은 카메라가 바라보는 곳). 배경은 한 장의 그림이라 흐려지지 않는다 — 모델 앞 · 뒤 부품만 흐려진다
   *  - credit: Build 장면 아래의 작은 크레딧 줄(만든 이) — 위쪽 자리는 단계 표시가 쓴다 (작품 이름은 처음 · 끝 장면)
   */
  diorama: {
    seconds: { total: 30, intro: 1.2, outro: 3.5 },
    background: 'sunny' as const,
    lighting: { preset: 'studio-3-point' as const, intensity: 1.1, azimuthDeg: 55, warmth: 0.3 },
    post: { vignette: 0.25 },
    segments: { max: 8, min: 3, fallback: 4, minShare: 0.06 },
    pace: { startSpeed: 1, endSpeed: 2.4 },
    rest: { seconds: 1.0 },
    flight: { maxSeconds: 2.2, distanceFit: 0.32, curve: 'quint-out' as const },
    camera: { totalTurnDeg: 360, startYawDeg: 0, elevationDeg: 32, fov: 32, fill: 0.95, stepFocus: 1, stepZoom: 1, minRatio: 0.3, frameMargin: -0.12, maxRatio: 1.8, recentSeconds: 1.4,
      region: { x: -0.04, y: 0.17, w: 1.08, h: 0.6 }, restSeconds: 0.7, smoothSeconds: 0.7, zoomSmoothSeconds: 0.35, maxChangePerSecond: 1.6 },
    lens: { aperture: 0.75 },
  },
} as const;
