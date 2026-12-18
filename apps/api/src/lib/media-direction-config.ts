// 영상 연출(구도 · 정면 · 카메라 움직임)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// 기준: LEFA_Video_Creative_Direction.md 3장 · 5A장 · 6장, 계획 LEFA_Video_Direction_Plan.md 3.1 · 3.2. TBD = 사람이 정하지 않은 임시값
export const DIRECTION_CONFIG = {
  /** 영웅(3/4) 각도 = 정면 + 이 값 (도, 세로축 둘레 · orbit 방위각과 같은 방향). 정면을 고르지 않았으면 정면 = 0 → 예전 시작 각도(35°)와 같다. TBD */
  heroOffsetDeg: 35,
  /**
   * 전체 컷에서 모델을 투영한 윤곽이 채우는 비율 — 안전영역의 가로 · 세로 중 모델이 먼저 닿는 쪽 기준 (문서의 "긴 쪽 70~85%"를 모델이 잘리지 않는 쪽으로 읽었다).
   * 윤곽(부품 위치로 잰 바깥 점 — camera.ts withSilhouette)으로 재면서 목표를 0.8 → 0.9로 올렸다: 상자 꼭짓점으로 재던 때의 0.8은 실제 모델이 9:16 가로 40%대(안전영역의 약 55%)로 그려져 작았고,
   * 도는 장면은 가장 넓게 보이는 방향에서 맞추니 나머지 방향은 더 작다. 0.9로 재면 9:16에서 모델 가로가 화면의 50 ~ 70%.
   * target으로 맞추고 경로 어디서도 넘지 않게 거리를 잡는다. 글자를 피한 자리가 좁으면 그 자리의 regionMax까지만. min은 점검 · 측정의 아래 기준. TBD
   */
  fill: { min: 0.7, target: 0.9, max: 0.95, regionMax: 0.95 },
  /** 글자 상자와 모델 자리 사이의 틈 (화면 높이 · 너비에 대한 비율). TBD */
  textGap: 0.015,
  /** 모델 자리가 이보다 좁아지면(안전영역 대비 가로 · 세로) 글자를 피하지 않고 안전영역 전체를 쓴다 — 글자가 화면 가운데를 덮은 경우. TBD */
  minRegionFraction: 0.35,
  /** 새 템플릿의 orbit: 초당 각도, 장면 하나의 최소 · 최대 (도). 문서: 2~4초에 15~35°. TBD */
  orbit: { degPerSecond: 6, minDeg: 15, maxDeg: 60 },
  /** 마지막 장면의 기본: 영웅 각도에서 반대쪽 3/4까지 (= 2 × heroOffsetDeg), ease-in-out. 360° 회전은 쓰지 않는다. TBD */
  finalTurnDeg: 70,
  /**
   * 턴테이블 (조립 미리보기 · 설명서 홍보 — media-scene/turntable.ts): 모델 장면이 컷마다 다시 시작하지 않고 영상 처음부터 끝까지 같은 빠르기로 도는 하나의 회전.
   * degPerSecond = 초당 각도 (장면마다 이징 없이 이어진다 — 영상 한 편에 길이 × 이 값만큼, 가운데가 영웅 각도), elevationDeg = 내내 같은 카메라 고도 (위에서 조금 내려다본다). TBD
   */
  turntable: { degPerSecond: 6, elevationDeg: 24 },
  /**
   * 조립 컷의 카메라 따라가기 (media-scene/build-follow.ts): 조립 미리보기의 조립 컷(턴테이블로 이어진 장면 중 build-step 조립이 있는 것)은 완성 모델 전체가 아니라 지금까지 놓인 부품에 맞춰
   * 거리를 정한다 — 바닥만 있는 컷에서 모델이 화면의 10 ~ 20%로 작게 떠 있던 것을, 부품이 놓이는 만큼 카메라가 서서히 물러나게 (거리 = 턴테이블 거리 × 비율, 비율 ≤ 1).
   * sampleSeconds = 비율을 재는 간격 (그 사이에 키프레임을 하나씩 둔다 — 짧을수록 보간이 곡선에 가깝다), maxChangePerSecond = 거리가 초당 이만큼(비율)보다 빨리 변하지 않게 (앞 · 뒤로 번져 미리 물러난다 — 부품이 화면 밖으로 나가지 않는다),
   * minDistanceRatio = 비율의 아래 끝 (1 = 따라가지 않는다). 완성 컷에서 바닥 컷으로 넘어가는 하드컷의 크기 차이를 줄인다.
   * smoothSeconds = 바라보는 점(놓인 부품 윤곽의 가운데)을 번지게 하는 폭 (삼각 평균 두 번, 앞 · 뒤 이 초만큼), zoomSmoothSeconds = 거리 비율을 번지게 하는 폭 (길수록 매끄럽지만 일찍 물러나 앞 컷이 작아진다 — 프레임마다 속도가 뚝뚝 바뀌어 미끄럽지 않던 것을 잡는다). 모두 TBD
   */
  buildFollow: { sampleSeconds: 0.1, maxChangePerSecond: 0.2, minDistanceRatio: 0.6, smoothSeconds: 1.5, zoomSmoothSeconds: 0.7 },
  /** 영웅 장면의 작은 dolly-in (거리 비율). 문서: 5~12%. TBD */
  push: { min: 0.05, max: 0.12, hero: 0.08, detail: 0.1 },
  /**
   * 윤곽 맞춤 (camera.ts withSilhouette · fitToBox): 상자 여덟 꼭짓점은 3/4 각도에서 모델보다 훨씬 넓게 투영된다 (샘플 Gingerbread House 9:16: 상자 가로 63% · 실제 모델 42%).
   * 그래서 부품 위치(원점)의 바깥 점들로 맞춘다. 여유 = 부품이 원점 밖으로 뻗은 만큼(상자 면과 가장 바깥 원점의 간격, 축마다 · 상한 없음 — 큰 베이스플레이트 · 한쪽 끝이 원점인 긴 부품이 잘리지 않게), 최소 상자 반지름의 padFraction. directions = 바깥 점을 고르는 방향 수.
   * "모델이 잘린다" 점검(boxInView)도 같은 점들로 본다 — 윤곽 밖 상자 귀퉁이가 화면을 벗어났다고 경고하지 않게. 진짜 잘림은 브라우저가 그린 픽셀로 따로 본다 (quality.ts modelEdges). TBD
   */
  hull: { padFraction: 0.05, directions: 96 },
  /**
   * 바닥 그림자 (뷰어 ShadowMaterial): 빛은 카메라를 따라 돌아 그림자는 늘 화면의 같은 쪽으로 길게 눕는다 (키 라이트 방향 반대, 길이 = 높이 / tan(빛 고도)).
   * 모델 가운데에 맞추면 긴 그림자가 그 쪽 가장자리에서 잘리니, 그림자 끝(길이는 모델 상자 반지름의 reach배까지만 셈한다)까지 넣은 가로 폭의 가운데가 자리 가운데에 오도록
   * 모델을 반대쪽으로 옮긴다 — 최대 maxShift(화면 가로 비율)까지, 모델은 안전영역 안에 있는 채로. TBD
   */
  shadow: { reach: 0.6, maxShift: 0.1 },
  /**
   * 카메라 호 (media-scene/camera-arc.ts — 렌더 기초): 돌기만 하던 orbit의 고도와 거리가 시간에 따라 완만하게 변한다 (코사인 · ease-in-out).
   * turntable (조립 미리보기 · 설명서 홍보): 영상 전체에서 한 바퀴 — 고도 = 기본 고도 ± elevationDeg (낮게 시작해 가운데에서 높아졌다 돌아온다), 거리 = 맞춤 거리 × (1 ~ 1 + distance) (처음 · 끝은 맞춤 거리 — 가장 크게 보이고, 가운데에서 가장 물러난다), cycles = 영상 한 편에 도는 호의 수.
   * scene (쇼케이스처럼 장면마다 따로 도는 orbit): 장면 안에서 고도가 elevationDeg만큼 올랐다 내려오고, 거리는 맞춤 거리 × (1 + push)에서 시작해 맞춤 거리로 다가온다.
   * 거리 곱은 늘 ≥ 1이라 모델이 채우는 비율의 목표 · 상한을 넘지 않는다. 모두 TBD
   */
  arc: { turntable: { elevationDeg: 6, distance: 0.07, cycles: 1 }, scene: { elevationDeg: 5, push: 0.06 } },
  /**
   * 빛 따라가기 (media-scene/light-follow.ts): 빛은 카메라 기준이라 카메라가 모델을 돌아도 늘 같은 쪽이 밝았다 — 영웅 각도에서 카메라가 벗어난 만큼 빛을 되돌려 월드에 가깝게 고정한다.
   * 벗어남이 freeDeg까지는 완전히 고정(턴테이블이 도는 ±60° 안), 그 너머는 maxDeg로 눌러 붙는다 — 뒤 · 옆에서 볼 때 면이 새까매지지 않게. 영웅 각도에서는 이동이 0. TBD
   */
  lightFollow: { freeDeg: 70, maxDeg: 110 },
  /**
   * 바닥 그림자 (어두운 배경의 접촉 그림자): 어두운 배경(studio_dark · brick_red)에서는 바닥 그림자가 배경에 묻혀 모델이 떠 보였다.
   * surface = 뷰어 바닥(ShadowMaterial)의 불투명도 · 색 — 밝은 배경은 예전 그대로(0.22 · #1b1d22), 어두운 배경은 검정에 가깝게 더 짙게.
   * ellipse = 화면에 그리는 접촉 타원(web lib/media/render.ts paintFloorShadow)의 가운데 alpha (밝은 · 어두운 배경), core = 어두운 배경에서 모델 바로 아래에 얹는 작고 짙은 한 겹 (alpha, 타원 반지름에 대한 크기 비율),
   * ramp = 조립 장면에서 놓인 부품 비율이 이만큼이 될 때까지 접촉 타원이 서서히 나타난다 (부품이 하나도 없는 처음 프레임에 그림자 덩어리만 허공에 떠 있지 않게). 모두 TBD
   */
  floor: { surface: { light: { opacity: 0.22, color: '#1b1d22' }, dark: { opacity: 0.34, color: '#000000' } }, ellipse: { light: 0.22, dark: 0.55 }, core: { alpha: 0.7, size: 0.5 }, ramp: 0.5 },
  /**
   * 세로 구도 (camera.ts fitToBox): 글자를 피한 모델 자리(region)에 세로 여유가 있으면 모델을 자리 가운데가 아니라 여유의 절반 × lowerBias만큼 아래쪽으로 — 안전영역 아래 SNS 가림 띠(9:16은 35%)가 비어 보이는 것을 덜고,
   * 모델은 늘 자리 안이라 글자와의 틈(textGap)과 안전영역은 그대로다. 0 = 가운데. 디테일(focus) 컷과 조립 컷(build-follow)에는 쓰지 않는다. TBD
   */
  vertical: { lowerBias: 0.45 },
  /** 도는 경로(orbit · top · fly-through)의 키프레임 (camera.ts fittedKeyframes): 촘촘히(아래) 뽑은 경로에서 듬성한 키프레임을 고른다 — 한 바퀴당 perTurn개(+2) 이내, 곡선과 거리의 fitTolerance 안 (sparseSmooth). 촘촘한 쪽: 가장 빠른 곳에서 키프레임 사이 방위 변화 ≤ maxStepDeg, 키프레임마다 도는 속도(°/프레임)가 바뀌는 만큼 ≤ maxRateStepDeg, 사이 프레임 ≤ maxGapFrames. 거리는 방위각 sampleDeg마다 재서 앞뒤 smoothDeg로 넓힌 뒤 평균, 바라보는 점 · 풀리지 않은 고도는 앞뒤 smoothTargetDeg 안에서 삼각 가중 평균. TBD */
  orbitKeys: { maxStepDeg: 5, maxRateStepDeg: 0.06, maxGapFrames: 12, sampleDeg: 2, smoothDeg: 5, smoothTargetDeg: 9, perTurn: 6, refinePasses: 3, minKeys: 5, fitTolerance: 0.0012, cacheSize: 200 },
  /** 템플릿 분해 장면: 부품이 나가는 거리를 모델 상자 대각선의 이 비율까지로 (24스터드와 견줘 짧은 쪽) — 작은 모델이 점처럼 작아지지 않게. TBD */
  explodeFit: 0.35,
  /** 글자-모델 겹침 재기(composition textModelOverlaps — 경고는 하지 않는다, 글자는 모델 위에 있어도 된다): 장면마다 보는 프레임 수 (최대), 겹친 넓이가 글자 상자의 이 비율을 넘으면 겹친 것으로 본다. TBD */
  overlap: { samplesPerScene: 8, minFraction: 0.02 },
  /**
   * 조립 애니메이션 (evaluate.ts). part = 부품 단위: 부품 하나가 날아와 붙는 시간 (트랙 길이에 대한 비율 — 예전 값 그대로).
   * submodel = 서브모델 단위 ("차곡차곡" — 서브모델이 하나씩 차례로): 서브모델마다 구간을 주고 그 안에서 부품이 이어서 붙는다.
   *  - weightPower: 구간 길이 ∝ 부품 수의 이 거듭제곱 (1 = 부품 수 그대로 — 작은 서브모델이 한 프레임에 지나간다, 0 = 모두 같은 길이)
   *  - overlap: 이웃한 두 서브모델이 겹치는 길이 = 짧은 쪽 구간의 이 비율. 0.5 이하면 한 순간에 날아오는 서브모델이 둘을 넘지 않는다
   *  - fall: 부품 하나가 날아오는 시간 = 그 서브모델 구간의 이 비율, maxFall(트랙 길이 비율)까지 — 부품이 많은 큰 서브모델도 부품이 너무 느리지 않게. TBD
   */
  assembly: { fall: { part: 0.25 }, submodel: { weightPower: 0.5, overlap: 0.4, fall: 0.5, maxFall: 0.12 } },
} as const;

// ── 스타일 (계획 3.3, 문서 4장): 목적(템플릿)과 따로, 조명 · 배경 · 글자 · 카메라 · 컷 리듬을 함께 바꾸는 규칙 세트. 이름 · 설명 · 적용은 media-scene/style.ts
/** 스타일 slug (스냅샷 direction.style에 저장되는 값). 이름은 문서의 영어 여섯 개 그대로 (계획 6장 결정 7 — 기본값) */
export const STYLE_SLUGS = ['premium-product', 'architectural-gallery', 'engineering-showcase', 'playful-build', 'cinematic-diorama', 'instruction-preview'] as const;
export type StyleSlug = (typeof STYLE_SLUGS)[number];
type StyleNumbers = {
  /** 배경 프리셋 (MEDIA_BACKGROUNDS) · 조명 프리셋 (lighting.ts) · 밝기 · 키 라이트 방향 (도, 카메라 기준) */
  background: 'studio_light' | 'studio_dark' | 'warm_paper' | 'brick_red' | 'sky' | 'sunny';
  lighting: { preset: 'studio-3-point' | 'soft' | 'top' | 'dramatic' | 'flat'; intensity: number; azimuthDeg: number };
  /** 글자 크기(짧은 변 1080 기준 px) · 굵기. 제목 64–96, 둘째 줄 · 세부 32–48 (문서 3장). 제목 굵기는 브랜드 규칙(brand.ts)과 맞춰 늘 700 */
  text: { title: { size: number; weight: 700 }; sub: { size: number; weight: 400 | 500 }; detail: { size: number; weight: 400 | 500 } };
  /** 카메라: orbit 각도 배수 (초당 도), dolly · zoom 밀기 배수, 고도 더하기 (도), 모델이 안전영역을 채우는 비율 (DIRECTION_CONFIG.fill 0.70–0.85 안) */
  camera: { orbit: number; push: number; elevationDeg: number; fill: number };
  /** 컷 리듬: 분위기 장면(템플릿에서 모델이 움직이는 조립 · 분해 장면 — style.ts MOOD_SCENES) 길이의 무게, 정보 장면 = 1. 전체 길이 · 장면 최소 길이는 그대로 */
  moodWeight: number;
  /** 마지막 장면으로 들어가는 짧은 디졸브 (초). null = 모두 하드 컷 */
  lastDissolveS: number | null;
};
/** 스타일 숫자. 모두 TBD — 사람이 보고 정하지 않은 첫 값 */
export const STYLE_CONFIG: {
  styles: Record<StyleSlug, StyleNumbers>;
  /** 작품으로 스타일 고르기 (suggestStyle): 부품 수가 이보다 적으면 "작은 작품", 이 이상이면 "큰 작품" */
  suggest: { smallParts: number; largeParts: number };
  /** 장면 길이가 스타일(또는 템플릿)이 정한 값에서 이 프레임 수 안이면 "손대지 않은 길이"로 본다 (전체 길이 바꾸기의 반올림) */
  lengthToleranceFrames: number;
  /**
   * 두 스타일이 서로 달라 보이는 그림 거리의 최소 (E2E 100의 측정: 샘플 Gingerbread House 16:9의 첫 · 마지막 프레임을 64×36 칸 평균으로 줄여
   * 픽셀마다 RGB 거리 / (255·√3)의 평균). 예전 값은 None · Premium Product 0.025, Architectural · Instruction 0.030, Premium · Cinematic 0.046이었다.
   * 배경이 같은 두 스타일은 모델 자리(화면의 약 1/5)만 달라 0.07 안팎이 위 끝이다 — 렌더 차이를 견디게 지금 가장 가까운 쌍(0.062)보다 조금 낮게. TBD
   */
  minPairDistance: number;
  /**
   * 브라우저 없이 보는 규칙 비교 (media-style 테스트): 배경도 조명 프리셋도 같은 두 스타일은 (빛 방향 · 밝기 · orbit 배수 · 고도)를 scale로 나눈
   * 거리가 min 이상이어야 한다. 예전 Premium Product와 None은 0.8이었다. TBD
   */
  ruleDistance: { min: number; scale: { azimuthDeg: number; intensity: number; orbit: number; elevationDeg: number } };
} = {
  suggest: { smallParts: 300, largeParts: 2000 },
  lengthToleranceFrames: 2,
  minPairDistance: 0.055,
  ruleDistance: { min: 1, scale: { azimuthDeg: 60, intensity: 0.3, orbit: 0.5, elevationDeg: 8 } },
  styles: {
  // 느린 orbit, 어두운 스튜디오, 림라이트: 키 라이트를 왼쪽 앞에 세게 두어 림(키 + 150°)이 오른쪽 뒤에서 테두리를 그린다 (None의 빛과 반대쪽). 낮은 카메라, 큰 모델 · 큰 제목
  'premium-product': {
    background: 'studio_dark', lighting: { preset: 'studio-3-point', intensity: 1.6, azimuthDeg: -40 },
    text: { title: { size: 96, weight: 700 }, sub: { size: 36, weight: 400 }, detail: { size: 36, weight: 400 } },
    camera: { orbit: 0.4, push: 0.6, elevationDeg: -14, fill: 0.85 }, moodWeight: 0.9, lastDissolveS: null,
  },
  // 정면 · 사선, 수직을 지키는 낮은 고도, 부드러운 주광 (앞에서), 거의 돌지 않는 카메라, 중간 제목
  'architectural-gallery': {
    background: 'studio_light', lighting: { preset: 'soft', intensity: 1, azimuthDeg: 0 },
    text: { title: { size: 76, weight: 700 }, sub: { size: 36, weight: 400 }, detail: { size: 38, weight: 400 } },
    camera: { orbit: 0.4, push: 0.8, elevationDeg: -10, fill: 0.8 }, moodWeight: 0.85, lastDissolveS: null,
  },
  // 정적인 측면, 고른 빛, 수치(세부)를 크게
  'engineering-showcase': {
    background: 'sky', lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: -20 },
    text: { title: { size: 68, weight: 700 }, sub: { size: 34, weight: 500 }, detail: { size: 44, weight: 500 } },
    camera: { orbit: 0.35, push: 1.3, elevationDeg: -4, fill: 0.84 }, moodWeight: 1.15, lastDissolveS: null,
  },
  // 밝은 색 배경(햇살 — 벽돌 빨강은 너무 붉었다), 빠른 컷, 절제된 경쾌한 움직임, 큰 제목
  'playful-build': {
    background: 'sunny', lighting: { preset: 'soft', intensity: 1.2, azimuthDeg: 35 },
    text: { title: { size: 84, weight: 700 }, sub: { size: 40, weight: 500 }, detail: { size: 40, weight: 500 } },
    camera: { orbit: 1.3, push: 1.2, elevationDeg: 6, fill: 0.84 }, moodWeight: 0.75, lastDissolveS: null,
  },
  // 깊이감 있는 옆빛(dramatic), 높은 카메라와 넓은 밀기로 규모 대비, 작은 모델 · 작은 제목, 길어진 reveal, 마지막 장면만 짧은 디졸브
  'cinematic-diorama': {
    background: 'studio_dark', lighting: { preset: 'dramatic', intensity: 1.3, azimuthDeg: 45 },
    text: { title: { size: 64, weight: 700 }, sub: { size: 34, weight: 400 }, detail: { size: 34, weight: 400 } },
    camera: { orbit: 0.6, push: 1.4, elevationDeg: 18, fill: 0.78 }, moodWeight: 1.3, lastDissolveS: 0.5,
  },
  // 단계별 · 안정적 시점(거의 돌지 않고 밀지 않는다, 위에서 조금 더), 색이 그대로 보이는 고른 빛, 크림색 종이 배경, 작고 또렷한 제목 · 큰 정보
  'instruction-preview': {
    background: 'warm_paper', lighting: { preset: 'flat', intensity: 1, azimuthDeg: 0 },
    text: { title: { size: 64, weight: 700 }, sub: { size: 44, weight: 500 }, detail: { size: 48, weight: 500 } },
    camera: { orbit: 0.25, push: 0.25, elevationDeg: 16, fill: 0.8 }, moodWeight: 1.1, lastDissolveS: null,
  },
  },
};
/**
 * 디렉터 (계획 3.2 — media-scene/director.ts): 샷 계획 · 관심 영역(디테일) 고르기 · focus 카메라. 모두 TBD — 사람이 정하지 않은 임시값.
 * 레시피의 초는 문서 5장 그대로(A 18 · D 15 · E 25 · C 22초)이고 director.ts에 있다 — 길이가 다르면 같은 비율로 늘이고 줄인다
 */
export const DIRECTOR_CONFIG = {
  /** 전체 컷의 orbit: 초당 각도, 컷 하나의 최소 · 최대 (도). 문서: 2~4초에 15~35° */
  orbit: { degPerSecond: 7, minDeg: 15, maxDeg: 35 },
  /**
   * focus(디테일) 카메라: 컷 동안 도는 각 (도, 문서 15~35°)과 밀고 들어가는 정도 (5~12%). fill = 가장 가까운 끝에서 묶음이 안전영역을 채우는 비율 —
   * 멀리서 시작하는 첫 프레임도 fill.min(0.70) 아래로 내려가지 않게 전체 컷 목표(0.80)보다 조금 크게
   */
  focus: { degPerSecond: 7, minDeg: 15, maxDeg: 35, push: 0.08, elevationDeg: 22, fill: 0.83,
    /** 고도를 올려도 카메라가 모델 상자 안이면 묶음 상자를 이 배수로 넓혀(물러나) 본다 — 큰 모델 가운데쯤의 작은 묶음. TBD */
    growBox: [1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32] },
  /**
   * 부품 묶음 상자는 부품 원점으로 잰다 — 부품 크기만큼 넓힌다 (mm, 1.5스터드쯤 · 작은 모델은 모델 대각선의 padFraction까지).
   * 작은 묶음(원점이 몇 스터드 안에 모인 것)은 그 묶음 크기의 groupPadShare까지만, 적어도 groupPadMinMm (반 스터드 — 원점에서 부품 가장자리까지) — 12mm 여백이 작은 묶음 상자를 두 배로 키워
   * 디테일이 화면의 1/4 안팎으로 작게 보였다 (Gingerbread의 Lorry · Train). TBD
   */
  groupPadMm: 12, padFraction: 0.05, groupPadShare: 0.25, groupPadMinMm: 4,
  /** 디테일 후보: 이보다 부품이 적거나, 모델의 이 비율보다 많거나, 묶음 상자 대각선이 모델의 이 비율보다 크거나, 가시성(알 때)이 이보다 낮으면(안에 숨은 부품) 디테일이 아니다 */
  candidate: { minParts: 3, maxShare: 0.4, maxSize: 0.6, minVisibility: 0.2 },
  /** 조립 단계 묶음은 서로 가까운 부품끼리 나눈다: 원점 사이가 모델 대각선의 이 비율 안이면 같은 곳 */
  clusterGap: 0.15,
  /** 점수의 무게 (합 1): 바깥쪽(실루엣 — analysis.json 가시성, 없으면 가운데에서 떨어진 정도) · 높이 끝 · 색 대비(모델의 주된 색과) · 부품 밀도 */
  weights: { outer: 0.35, height: 0.2, contrast: 0.25, density: 0.2 },
  /** 고른 디테일끼리 떨어진 거리의 최소 (모델 상자 대각선에 대한 비율) */
  minSeparation: 0.25,
  /** 디테일을 정면 쪽 3/4에서 보는 경우: 묶음이 모델 가운데에서 가로로 이 비율(모델 폭의)보다 가까울 때 */
  centreYawFraction: 0.1,
  /** 카메라가 모델 상자 안으로 들어가면 고도를 이만큼씩 올려 본다 (도, 최대) */
  liftDeg: { step: 12, max: 70 },
  /** 마지막 컷(엔딩)의 짧은 dolly-in */
  endingPush: 0.05,
} as const;

/**
 * 모델 투어 (템플릿 통합 B — media-scene/director tourBeats · media-scene/tour): 예전 Hero Reveal · Detail Shorts · Gallery Walk를 합친 템플릿. 모두 TBD — 사람이 정하지 않은 임시값.
 *  - closeUps: 클로즈업 수의 범위와 처음 값 (Close-ups 스테퍼). 후보 묶음이 적으면 그 수까지만
 *  - detailSeconds: 배치마다 클로즈업 한 컷의 길이 비율 (초 — 전체 길이는 길이 칩이 정하고 planShots가 같은 비율로 나눈다)
 *  - walk: Auto 배치 규칙 — 모델의 가로 · 세로 발자국이 모두 높이의 minFootprintToHeight배 이상이고 부품이 minParts개 이상이면 Walk(건물 · 디오라마), 아니면 Compact.
 *    Gingerbread House(312 × 242 mm, 높이 211 mm, 1,461개)는 Walk, Sample Car · Voltron(높이가 발자국보다 큼)은 Compact
 */
export const TOUR_CONFIG = {
  closeUps: { min: 1, max: 3, auto: 2 },
  detailSeconds: { compact: 3, walk: 4 },
  walk: { minFootprintToHeight: 1, minParts: 500 },
} as const;

/**
 * Quick "Camera path" (편집기 D9 · ED13~ED17 — media-scene/camera-path.ts): 사람이 고른 From(방향 · 높이)을 각도로. 모두 TBD — 사람이 정하지 않은 임시값.
 * 방향 = 정면(direction.frontYawDeg, 고르지 않았으면 0)에서 돈 방위각 — 위에서 본 십자 그대로: 앞 0 · 오른쪽 90 · 뒤 180 · 왼쪽 -90 (정면에서 보아 화면 오른쪽 = 모델 +x 쪽).
 * 높이 = 카메라 고도 (도). 카메라는 바닥 밑으로 내려가지 않는다 (주인 결정 2026-12-11) — below는 예전 프로젝트에 남은 값이라 바닥 높이(0°)로 읽는다 (예전 −8°). 새 화면에는 이 고르기가 없다
 */
export const CAMERA_PATH_CONFIG = {
  sideDeg: { front: 0, right: 90, back: 180, left: -90 },
  heightDeg: { above: 32, level: 8, below: 0 },
  /** 사람 값의 점검 ("Needs a look" — 그 컷은 Auto로 돈다): 카메라가 모델 상자 겉면에서 이만큼(mm) 안쪽이면 (director focusOptions의 1mm와 같다), 맞출 상자가 안전영역 밖으로 이만큼(화면 비율) 넘으면 */
  insideGapMm: 1, offFrameTolerance: 0.02,
  /** 점검하는 자세 수 (컷 처음 ~ 끝을 고르게) */
  samples: 13,
} as const;

/**
 * Quick "Camera" (편집기 D10 · CAM01~07 · CAMM01~04 — media-scene/camera-view.ts): 컷마다 시작 · 끝 시점을 사람이 정한다. 모두 TBD — 사람이 정하지 않은 임시값.
 * 크기 = 모델(또는 고른 디테일)이 화면 가로에서 차지하는 비율 (0.7 = 70%). 화면 = 출력 전체 (안전영역이 아니다 — 사람이 보는 그대로)
 */
export const CAMERA_VIEW_CONFIG = {
  /** "Model size in frame" Small · Medium · Large = 화면 가로의 이 비율. 키 큰 모델은 Fill the frame 한계(fillFrame)에서 멈춘다. TBD */
  sizes: { small: 0.5, medium: 0.7, large: 0.9 },
  /** "Model looks small?" 안내: 가로 · 세로 점유율이 둘 다 이보다 작을 때. TBD */
  smallHint: 0.55,
  /**
   * Fill the frame: 모델 윤곽이 화면 가로 또는 세로의 이 비율에 먼저 닿을 때까지 키운다 (키 큰 모델은 세로가 먼저). 위 · 아래는 글자 띠가 있어 가로보다 조금 덜. TBD
   */
  fillFrame: { width: 0.9, height: 0.8 },
  /** 범위: 방향 각(도, 정면 0 · 오른쪽 +), 높이(카메라 고도, 도 — 최소 0 = 바닥 높이, 그 밑으로는 못 내린다), 크기(화면 가로 비율). TBD */
  angle: { min: -180, max: 180 },
  height: { min: 0, max: 80 },
  size: { min: 0.15, max: 1.6 },
  /** 옮기기(오른쪽 끌기 · Shift + 끌기 · 두 손가락)의 최대: 모델 가운데가 자리 가운데에서 화면의 이 비율까지. TBD */
  panMax: 0.35,
  /** "Zoom to a detail"을 고르면 그 디테일이 화면 가로의 이 비율. TBD */
  detailSize: 0.6,
  /** 시작 · 끝 사이 키프레임 간격 (도는 각) — camera.ts 상자 맞춤 경로와 같은 10° */
  keyEveryDeg: 10,
  /**
   * 키 큰 모델의 Auto 구도 (CAM06b "Tall model · height is the limit"): 9:16 안전영역은 화면 높이의 51%뿐이라 키 큰 모델(Voltron 가로 29% · 세로 31%)은 세로가 먼저 닿아 작게 그려진다.
   * 모델을 투영한 가로 : 세로가 tallAspect보다 작으면 모델 자리(글자를 피한 곳)를 위 · 아래로 화면의 extendTop · extendBottom만큼 넓혀 맞춘다 (글자는 그대로 피한다). TBD
   */
  tall: { aspect: 0.8, extendTop: 0.07, extendBottom: 0.12 },
  /**
   * "The model reaches outside the Reels safe area" 안내 (안내만 — 구도도 내보내기도 막지 않는다): 9:16에서 모델 전체 시점의 상자가 안전영역을 이 비율(화면 대비)보다 더 넘을 때만. 키 큰 모델의 Auto는 위 · 아래로 넓혀 맞춰 이 안내가 뜰 수 있다. TBD
   */
  outsideSafeTolerance: 0.01,
} as const;

/**
 * Quick "Camera" 직접 조작 (media-scene/camera-orbit.ts — three.js OrbitControls의 기본 느낌: 모델 둘레를 반지름 그대로 돌고, 휠 · 핀치는 반지름, 오른쪽 끌기는 옮기기, 놓은 뒤에도 움직임이 서서히 멎는다).
 * 모두 TBD — 사람이 정하지 않은 임시값
 */
export const CAMERA_ORBIT_CONFIG = {
  /** 끌기: 미리보기 높이만큼 끌면 이 도수만큼 돈다. 가로 · 세로가 같은 속도 (OrbitControls는 2π / 높이) */
  rotateDegPerHeight: 360,
  /** 휠 100px = 반지름 × 이 값 (OrbitControls zoomSpeed 1 = 0.95). 트랙패드 두 손가락 벌리기(ctrl + 휠)는 휠 값에 pinchBoost를 곱한다 */
  zoomBase: 0.95, pinchBoost: 10,
  /** 끄는 동안 · 놓은 뒤에 남은 움직임이 1/60초마다 줄어드는 비율 (OrbitControls dampingFactor는 0.05 — 조금 빠르게). 1 = 곧바로 (움직임 줄이기를 켠 기기) */
  damping: 0.1,
  /** 키보드: 화살표 한 번 = 도는 각(도) · +/− 한 번 = 반지름 × zoom · Shift + 화살표 한 번 = 옮기기(화면 비율) */
  key: { turnDeg: 5, zoom: 0.85, pan: 0.03 },
  /** 남은 움직임이 이보다 작으면 멈춘다: 각(도) · 반지름(ln) · 옮기기(화면 비율) */
  rest: { deg: 0.01, ln: 1e-4, pan: 1e-4 },
} as const;

/**
 * Quick "Camera" 도크 (D15 옵션 C — media-scene/camera-dock.ts · quick/CameraView.tsx CameraDock): 미리보기 바로 아래 한 줄. 모두 TBD — 사람이 정하지 않은 임시값
 * 도크 자리는 카메라 편집을 여는 순간부터 닫을 때까지 같게 비워 둔다 (안내 · 경고 · 디테일 칩이 나타나도 영상이 다시 줄지 않게)
 */
export const CAMERA_DOCK_CONFIG = {
  /** 한 번만 보이는 조작 안내를 닫았는지 (이 브라우저의 localStorage에만 — 계정 데이터가 아니다) */
  tipStorageKey: 'lefa.media.cameraTip',
  /** 데스크톱: 시작/끝 세그먼트 · 아이콘 단추 줄 높이(px) · 줄 사이 · 안내/경고/칩 한 줄 높이 · 영상과 도크 사이 · 영상 칸 가장자리와 도크 사이 ·
   *  세그먼트 칸 최소 폭 · Done 폭 · 아이콘 크기 · 누르는 단추 높이 · 안내 글 최대 줄 수 ·
   *  도크 폭(px)이 narrowPx보다 좁으면 세그먼트 줄 + (단추 셋 · Done) 줄, tinyPx보다도 좁으면 세그먼트 · 단추 셋 · Done 세 줄 (태블릿 폭의 좁은 가운데 칸) */
  desktop: { controlsPx: 52, gapPx: 8, extraRowPx: 44, aboveGapPx: 12, insetPx: 12, segMinPx: 108, donePx: 72, iconPx: 18, buttonPx: 44, narrowPx: 460, tinyPx: 188, noteLines: 2 },
  /** 폰: 시작/끝 세그먼트 줄 · 아이콘 단추 줄 · 줄 사이 · 칩 한 줄 · 칩 줄 앞 간격 · 시트 위아래 안쪽 여백 · Done 폭 · 아이콘 크기 · 영상 최소 높이 · 영상 위에 뜨는 안내 글 최대 줄 수.
   *  안내 · 경고 · 잠금 줄은 시트 안에 자리를 비우지 않고 영상 아래쪽에 겹쳐 뜬다 (시트 높이는 그대로) */
  phone: { segmentPx: 56, iconRowPx: 48, gapPx: 12, extraRowPx: 48, extraGapPx: 8, padPx: 12, donePx: 80, iconPx: 20, previewMinPx: 200, noteLines: 4 },
} as const;

// 품질 점검 (계획 3.4 · 문서 8장 — media-scene/quality.ts). 점수는 권고일 뿐 내보내기를 막지 않는다. 모두 TBD = 사람이 정하지 않은 임시값
export const CHECK_CONFIG = {
  /** 문서 8장의 배점 (내부 제안 — 유저 테스트 전). 합 100. TBD */
  weights: { visibility: 25, delivery: 20, composition: 20, editing: 15, mobile: 15, cta: 5 },
  /** 문서의 "출력 승인 기본값" — 화면에 기준으로만 보인다 (막지 않는다). TBD */
  passMark: 80,
  /** 권고만 있는 규칙이 받는 몫 (0..1). 고칠 것(rework)이 있으면 0. TBD */
  adviceShare: 0.5,
  /** 모델 잘림: 장면마다 보는 프레임 수 (처음 · 끝 포함). TBD */
  clipSamplesPerScene: 6,
  /** 읽는 시간: 화면에 있어야 하는 시간 = baseSeconds + 낱말 수 / wordsPerSecond (한중일 글자는 글자 수 / cjkCharsPerSecond). TBD */
  reading: { baseSeconds: 0.5, wordsPerSecond: 3, cjkCharsPerSecond: 6 },
  /** 글자 크기 아래 기준 (짧은 변 1080 기준 px — 문서 3장: 제목 64~96, 보조 32~48). TBD */
  textSize: { headline: 64, secondary: 32 },
  /** 글자 · 배경 명암비 (WCAG: 보통 4.5, 큰 글자 3 — largeSize px 이상이면 큰 글자로 본다). TBD */
  contrast: { normal: 4.5, large: 3, largeSize: 48 },
  /** 엔딩: 마지막 장면 최소 길이 (초) · 행동 문구 최대 개수 (문서 3장 "2~3초 이상, CTA 한 개"). TBD */
  ending: { minSeconds: 2, maxCta: 1 },
  /** 컷 길이 (문서 3장: 정보 컷 2~4초, 분위기 컷 1~2초): 글자가 있는 장면이 이보다 짧거나, 글자 없는 장면(마지막 빼고)이 이보다 길면 권고. TBD */
  rhythm: { infoMinSeconds: 2, moodMaxSeconds: 4 },
  /** 조명 급변: 붙은 두 장면의 배경 밝기(상대 휘도) 차이 · 빛 세기 비가 이보다 크면 권고. TBD */
  lighting: { maxBackgroundJump: 0.45, maxIntensityRatio: 1.75 },
  /**
   * 브라우저 표본 프레임 (내보내기 화면): 최대 장수 · 너비(px) · 같은 색으로 보는 차이(0..255) · 모델이 있다고 보는 알파.
   * 모델 캔버스의 알파에는 바닥 그림자(뷰어의 ShadowMaterial, 불투명도 0.22 = 알파 56 이하 — 어두운 배경은 DIRECTION_CONFIG.floor.surface.dark, 알파 92 밑이어야 한다)도 들어 있다 — 그림자가 가장자리에 닿았다고 모델이 잘린 것으로 보면 안 되니
   * 모델은 그 위부터 — 단 Litor 투명 색(앞유리 · 캐노피, alpha 128)과 160px로 줄이며 반쯤 걸친 가장자리(약 128)는 모델로 봐야 하니 128보다 낮은 92 (그림자 56 < 92 < 투명 128). 모델이 정말 잘리면 가장자리 한 줄은 온전히 덮여 255다. TBD
   */
  sample: { maxFrames: 6, width: 160, blankTolerance: 4, alphaMin: 92 },
} as const;

// 엔딩 카드와 정직 규칙 (계획 3.5 · 문서 3장 "엔딩 2~3초 이상, CTA 한 개" · 6장 결정 1 — media-scene/ending.ts · templates.ts). 모두 TBD = 사람이 정하지 않은 임시값
export const ENDING_CONFIG = {
  /** 마지막 장면(엔딩 카드)의 길이 (초): 적어도 min, 전체 길이가 허락하면 target까지 다른 장면에서 빌린다 (장면 최소 길이는 그대로). 엔딩 글자도 적어도 min초 보인다. TBD */
  minSeconds: CHECK_CONFIG.ending.minSeconds, targetSeconds: 2.5,
  /** 작품 페이지 주소 줄의 줄 수 ("View on Lefa" 한 줄 + 주소 — 좁은 비율은 주소가 두 줄). 둘째 줄 글자 크기로. TBD */
  linkLines: 3,
  /** Quick의 "Closing line" 입력칸이 받는 글자 수 (주소 줄 자리 = 둘째 줄 크기 × linkLines줄에 들어가는 만큼 — 브랜드의 끝맺는 말 한도와 같다). TBD */
  lineMaxChars: 80,
  /** 입력칸이 받는 글자 수의 위쪽 끝 — 한도(lineMaxChars)를 넘게 써도 쓴 글은 지우지 않고 빨간 표시로 알린다 (내보내기가 막힌다). 값이 한없이 커지지 않게 한다. TBD */
  lineInputMaxChars: 240,
  /**
   * 행동 유도가 보이는 엔딩 카드에서 모델이 안전영역을 채우는 비율의 아래 기준 (점검 · 측정). 이름 · 만든 이 · 주소 줄(다섯 줄)이 아래를 차지해
   * 16:9 · 1:1에서는 DIRECTION_CONFIG.fill.min(0.70)까지 키울 수 없다 — 잰 값 0.55~0.65. TBD (사람이 보고 정할 것)
   */
  minFill: 0.5,
  /** 실제 조립 단계가 없을 때 조립 장면 대신 보이는 외관 몽타주: 컷 하나의 최대 길이 (초 — 점검의 "글자 없는 장면" 기준과 같다), 컷마다 보는 쪽 · 고도 (도). TBD */
  montage: {
    maxShotSeconds: CHECK_CONFIG.rhythm.moodMaxSeconds,
    /** yaw = 영웅 각도에서 돌리는 각 (정면 3/4 · 반대쪽 3/4 · 뒤쪽 3/4 · 영웅), elevationDeg = 고도, turn = 도는 쪽 */
    shots: [
      { yaw: -DIRECTION_CONFIG.heroOffsetDeg, elevationDeg: 8, turn: 1 },
      { yaw: -2 * DIRECTION_CONFIG.heroOffsetDeg, elevationDeg: 32, turn: -1 },
      { yaw: 180 - 2 * DIRECTION_CONFIG.heroOffsetDeg, elevationDeg: 14, turn: 1 },
      { yaw: 0, elevationDeg: 38, turn: -1 },
    ],
  },
} as const;

// 긴 제목 (편집기 D5 결정 7 — media-scene/text-measure.ts · templates.ts): 제목 자리는 같은 크기로 두 줄까지 (글자를 줄이지 않는다). 더 길면 마지막 줄 끝이 …이고 점검이 알린다
export const TITLE_CONFIG = {
  /** 제목 자리 상자의 최대 줄 수 (주인 결정 7). 한 줄로 들어가면 한 줄 높이만 쓴다 — 모델 자리를 그만큼 덜 가린다 */
  maxLines: 2,
} as const;
