// 템플릿 미리보기(고르기 전에 보는 짧은 반복 재생)의 설정. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 컴포넌트나 로직에 박지 않고 여기에만 둔다.
// 미리보기는 영상 파일이 아니다: 미리보기 · 내보내기와 같은 evaluate() + paintFrame으로 화면 속에서 프레임을 계속 그린다 (lib/media/thumbs openTemplateLoop)
export const TPLPREVIEW_CONFIG = {
  /** 한 번 도는 길이(초): 템플릿이 이보다 짧으면 통째로, 길면 target 길이의 구간 하나를 고른다 (이음매 구간 선택 — tplpreview-core pickLoopWindow). TBD */
  loopSeconds: { min: 6, max: 8, target: 7 },
  /** 구간 시작 위치: 모델 장면이 이어진 부분에서 (구간 길이를 뺀 나머지 중) 이 비율만큼 들어간 곳 — 조립이 막 시작된 뒤의 움직임이 보이게. TBD */
  startBias: 0.25,
  /** 처음과 끝에서 카드 배경으로 잠깐 사라지는 길이(초): 끝 → 처음의 점프를 가린다. 반복이 원래 이어지는 템플릿(Loop)은 쓰지 않는다. TBD */
  fadeSeconds: 0.35,
  /** 초당 그리는 프레임 수 (데스크톱 · 폰). 그리는 시간이 이보다 길면 프레임을 건너뛴다 (시간은 그대로 흐른다). TBD */
  fps: { desktop: 15, phone: 10 },
  /** 캔버스의 짧은 변(px): 카드는 작게 그리고 CSS로 키운다 (폰은 더 낮게). TBD */
  short: { desktop: 240, phone: 168 },
  /** 편집기 카드 자세히(큰 자리)의 캔버스 짧은 변(px). TBD */
  detailShort: 360,
  /** 동시에 움직이는 카드 수: 공개 화면(여러 장이 보인다)과 편집기(미리보기가 따로 돌아간다). 폰은 한 장. TBD */
  maxConcurrent: { public: { desktop: 2, phone: 1 }, editor: { desktop: 1, phone: 1 } },
  /** 카드가 이만큼(0..1) 보여야 "보인다"로 센다 (IntersectionObserver threshold). TBD */
  visibleRatio: 0.35,
  /** 한 장이 몇 번 돈 뒤에 다음 카드에게 자리를 넘기는지 (공개 화면 — 보이는 카드가 차례로 움직인다). TBD */
  rotateAfterLoops: 1,
  /** 그리는 데 평균 이 시간(ms)보다 오래 걸리면 그리는 간격을 늘려 메인 스레드를 비워 둔다 (최대 maxIntervalMs). TBD */
  slowPaintMs: 45, maxIntervalMs: 200,
  /** 화면의 마지막 미리보기가 사라진 뒤 모델 뷰어(WebGL)를 닫기까지(ms) — 공개 화면에서 목록 ↔ 상세를 오갈 때 다시 불러오지 않게. TBD */
  releaseDelayMs: 2500,
  /** 폰으로 보는 기준 */
  phoneQuery: '(max-width: 640px)',
  /** 편집기 카드의 진행 막대 칸 수 (표시용) */
  barSegments: 10,
} as const;

export type LoopSurface = keyof typeof TPLPREVIEW_CONFIG.maxConcurrent;
