// Media Lab v2 편집기(MLE01 · MLM03)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// 장면 길이 한도(최소 0.5 s · 최대 media-length-config의 한도)는 media-scene/schema의 SCENE_LIMITS, 안전영역은 media-scene/text. 여기는 저장 · 화면 값만. TBD = 사람이 정하지 않은 임시값
export const EDITOR_CONFIG = {
  /** 마지막 편집 뒤 이만큼 조용하면 저장한다 (ms). TBD */
  autosaveMs: 1_500,
  /** 저장이 실패하면 이 간격으로 다시 해 본다 (ms, 늘어난다). TBD */
  retryMs: [2_000, 5_000, 15_000, 30_000] as readonly number[],
  /** 저장하는 장면 그래프의 최대 크기 (JSON 바이트). TBD */
  maxSnapshotBytes: 1_000_000,
  /** 이보다 좁으면 휴대폰 편집기 (MLM03 — 아래 시트, 타임라인 대신 장면 줄). px */
  phoneMaxWidth: 760,
  /** 타임라인 확대 (픽셀 / 초): 처음 · 최소 · 최대 */
  zoom: { initial: 48, min: 12, max: 240 },
  /** 장면 길이 고르기 (초) — 휴대폰 · Inspector 목록. 범위 밖 값은 SCENE_LIMITS가 막는다 */
  lengthChoices: [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20] as readonly number[],
  /** 화살표 키로 재생 헤드를 옮기는 칸 (Shift = 1초) */
  nudgeFrames: 1,
  /** 타임라인 (슬라이스 A): 줄 머리 너비 (px — 이름 + 잠금 · 숨김 단추 둘이 들어가려면 112보다 넓어야 한다). TBD · 잠긴 클립을 끌었을 때 안내가 떠 있는 시간 (ms) */
  timeline: { headWidth: 192, lockHintMs: 2_500 },
} as const;

// 편집기 D5 썸네일 (web lib/media/thumbs): 템플릿 갤러리 · 장면 띠의 작은 정지 그림
export const THUMB_CONFIG = {
  /** 짧은 변 (px): 템플릿 카드 (16:9면 320 × 180) · 장면 띠 (160 × 90). TBD */
  templateShort: 180, sceneShort: 90,
  /** 메모리에 두는 그림 수 (넘으면 가장 오래 안 쓴 것부터 버린다). TBD */
  cacheSize: 64,
  /** 동시에 그리는 수 — 갤러리 8개가 화면을 멈추지 않게. TBD */
  concurrency: 2,
  /** 그림 형식 · 품질 (배경이 늘 있어 JPEG). TBD */
  type: 'image/jpeg', quality: 0.86,
} as const;
