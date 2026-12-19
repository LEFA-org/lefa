// Photo Mode 촬영 결과를 계정에 보관하는 한도 (S-B · 0066). 숫자는 모두 여기 — 웹도 이 파일을 그대로 읽는다 (DB · node 모듈 없음).
// 월 이미지 한도(media_image_monthly)에는 포함하지 않는다 (주인 결정: 서버가 그리지 않는다) — 작품당 보관 수 · 올리기 속도 · 파일 크기만 막는다.
// "TBD"가 붙은 값은 아직 사람이 정하지 않은 권장값이다. 정해지면 이 파일만 바꾼다. 배포 · E2E에서 바꿀 때는 env(PHOTO_RESULTS_*)로 — lib/photo-results의 photoLimits()
export const PHOTO_RESULTS_CONFIG = {
  /** 작품 하나에 보관할 수 있는 촬영 결과 수 (갤러리에 쓴 것도 포함 — 쓰고 있는 결과는 지울 수 없다). TBD (권장 60장) */
  maxPerWork: 60,
  /** 파일 하나의 최대 크기 — 갤러리 사진 한도(lib/media MAX_IMAGE_BYTES)와 같다. 넘으면 서버는 줄이지 않고 retryLongSide로 다시 찍도록 안내한다 */
  maxBytes: 20 * 1024 * 1024,
  /** 긴 변 최대 (px). PRD 기본은 2,048 — 그 위로 키울 때의 여유. TBD (권장 4096) */
  maxLongSide: 4096,
  /** 20 MB를 넘었을 때 다시 찍기를 안내하는 긴 변 (px, PRD 2.3의 1,024px 재시도). 사용자 동의 없이 품질을 바꾸지 않는다 */
  retryLongSide: 1024,
  /** 올리기 속도: 한 사람이 이 시간 안에 (rate_hits). 같은 요청 id의 다시 보내기는 세지 않는다. TBD */
  savesPerWindow: 60,
  saveWindowMs: 3_600_000,
  /** 작품에 한 번에 더할 수 있는 결과 수 ("N장 추가") */
  maxApplyBatch: 12,
  /** 촬영 설정(ShotSnapshot)을 JSON으로 적은 길이의 상한 (byte) */
  maxSnapshotBytes: 16 * 1024,
  /** 목록 한 번에 돌려줄 결과 수 (maxPerWork보다 크지 않게) */
  listLimit: 100,
} as const;

export type PhotoLimits = { maxPerWork: number; maxBytes: number; maxLongSide: number; retryLongSide: number; savesPerWindow: number; saveWindowMs: number; maxApplyBatch: number; maxSnapshotBytes: number; listLimit: number };

/** 저장 요청 id: 브라우저가 촬영 때 만든다 (저장 재시도는 같은 id) — Idempotency-Key와 같은 글자 */
export const REQUEST_ID = /^[\w.-]{8,200}$/;

/** 20 MB를 넘은 파일에 다시 찍기를 안내할 긴 변 — 이미 그보다 작으면 줄여도 소용없으니 null */
export const retrySide = (width: number, height: number, retry: number = PHOTO_RESULTS_CONFIG.retryLongSide): number | null => (Math.max(width, height) > retry ? retry : null);

/**
 * 촬영 사진 → Media Lab 이미지 프로젝트 (D30 · lib/photo-image-project). 순수 값 — 웹도 읽는다. 사람이 정하지 않은 값은 TBD.
 * 재현 실험(pml-a 보고)의 결론에 따라 rebuild를 기본으로 둘지 정한다: rebuildDefault = false면 모든 촬영이 backdrop(원본 PNG를 배경 사진으로)으로 시작한다.
 */
export const PHOTO_IMAGE_PROJECT_CONFIG = {
  /** 다시 그리기(rebuild)로 시작할 수 있나. false면 늘 backdrop. TBD — 재현 실험 결과로 켠다 */
  rebuildDefault: true,
  /** 이미지 프로젝트 이름은 작품 제목 그대로 (번역 키가 필요 없다). 제목이 비면 이 이름 */
  fallbackTitle: 'Photo',
  /** 같은 사람이 한 시간에 이미지 프로젝트를 만들 수 있는 횟수 (같은 요청 id의 다시 보내기는 세지 않는다). TBD */
  createsPerWindow: 30,
  createWindowMs: 3_600_000,
} as const;
export type PhotoSourceMode = 'rebuild' | 'backdrop';
export type PhotoSourceReason = 'model_changed' | 'unavailable' | 'not_reproducible';
