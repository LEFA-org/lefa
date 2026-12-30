// 선택형 3D 스토리 (STORY_3D_ENABLED): 저장 모양과 한도. 화면과 서버가 함께 쓴다.
// 새 테이블 없이 work_stories.draft · published JSON에 담는다. 파서는 lib/story-config, 편집은 lib/story-space, 버전 검증은 lib/story-space-verify.
// 제목 · 설명 · 대체 설명의 길이는 STORY_LIMITS(pointTitle · pointText · alt)를 사진 장면과 같이 쓴다.

export type Vec3 = [number, number, number];
/** 뷰어 ViewState를 펼친 모양. ortho = 직교 투영의 확대율 (null = 원근) */
export type SceneCamera = { position: Vec3; target: Vec3; fov: number; roll: number; ortho: number | null };
export type SpaceStyle = { color: string | null; outline: boolean; dim: number };
export type SpaceCapture = { mediaId: string; revisionId: string };
export type SpacePoint = {
  /** randomUUID. 다시 쓰거나 바꾸지 않는다 (댓글이 가리킨다) */
  id: string;
  category: 'detail' | 'story';
  title: string; description: string; alt: string;
  /** 장면 비공개 */
  hidden: boolean;
  /** partIds: [] = 시점만 */
  source: { revisionId: string; partIds: string[] };
  view: SceneCamera;
  style: SpaceStyle;
  capture: SpaceCapture | null;
  /** capture = 작가가 "기존 캡처 사용"을 고름 */
  use: 'live' | 'capture';
  /** 게시본에만: 게시 때의 검증 결과. 초안의 source · use는 그대로 둔다 */
  gate?: 'live' | 'capture';
};
export type SpaceStep = { pointId: string; holdMs: number; transitionMs: number };
export type SpaceTour = { enabled: boolean; start: SceneCamera | null; steps: SpaceStep[] };
/** StoryDoc에 더하는 칸. 비었으면 키를 만들지 않는다 (옛 문서는 그대로). model은 게시본에만 */
export type StoryDocAdd = { points?: SpacePoint[]; tour?: SpaceTour; display3d?: 'live'; model?: { revisionId: string } };
export type PointStatus = {
  pointId: string; status: 'ok' | 'changed' | 'broken';
  /** 캡처를 찍은 버전이 대상 버전과 다르다 — 재촬영을 권할 뿐 막지 않는다 */
  captureStale: boolean;
  reason?: 'removed' | 'replaced' | 'moved' | 'recolored' | 'no_stable_id' | 'no_model';
  partIds?: string[];
};

/** 전부 임시값(TBD — 주인이 정한다) */
export const STORY_SPACE_LIMITS = {
  /** 작품당 새 포인트 */
  points: 24,
  /** 포인트당 부품 */
  parts: 200,
  /** 블록당 장면 (사진 장면 + 연결한 포인트) */
  blockScenes: 12,
  holdMs: [2000, 30_000], holdDefaultMs: 8000,
  transitionMs: [0, 5000], transitionDefaultMs: 800,
  dim: [0, 0.9], dimDefault: 0.6,
  /** 카메라 좌표의 절댓값 상한 · 화각 · 기울기 */
  coord: 1e6, fov: [5, 100], roll: 180,
  /** 캡처: 긴 변(px) · 크기 · 한 사람 [번, 창 ms] */
  captureEdge: 1600, captureBytes: 4 * 1024 * 1024, captureUpload: [120, 3_600_000],
  /** 아무 데서도 안 쓰는 캡처를 게시 뒤에 지우기까지 남겨 두는 시간 */
  captureKeepHours: 24,
  /** 작품당 저장해 두는 캡처 수 (쓰는 것 · 아직 안 지운 것 모두) */
  capturesPerWork: 100,
} as const; // TBD

/** 편집 화면의 고르는 값 (ms). 저장은 STORY_SPACE_LIMITS 범위 안이면 된다 — 다른 값이 저장돼 있으면 그 값도 함께 보여 준다 */
export const SCENE_PRESETS = {
  holdMs: [4000, 8000, 10_000], holdDefaultMs: STORY_SPACE_LIMITS.holdDefaultMs,
  transitionMs: [400, 800, 1600],
  /** 강조 색 (null = 부품의 원래 색). 이름은 화면의 번역 키 */
  colors: [[null, 'Original color'], ['#ff7a1a', 'Orange'], ['#2f7bff', 'Blue'], ['#1fa463', 'Green'], ['#ffffff', 'White']],
  /** 캡처의 화면비 (가로 / 세로) · 크기(px) · 바탕색 */
  captureAspect: 4 / 3, captureSize: { width: 1600, height: 1200 }, captureBackground: '#e9e7e3',
} as const; // TBD

/** 방문자에게 나가는 장면 (허용 목록). live가 없으면 캡처만 — 버전 · 부품 · 카메라를 보내지 않는다. 캡처 파일은 story.files[captureId] */
export type PublicPoint = {
  id: string; category: SpacePoint['category']; title: string; description: string; alt: string; captureId: string;
  live?: { partIds: string[]; view: SceneCamera; style: SpaceStyle };
};
/** model과 tour.start는 live인 장면이 있을 때만 */
export type PublicSpace = { points: PublicPoint[]; model?: { revisionId: string }; tour?: { start?: SceneCamera; steps: SpaceStep[] } };
/** 3D를 만들 때의 대상 버전 (게시하면 쓸 버전) */
export type SpaceTarget = { revisionId: string; number: number };
/** 게시 확인: 장면마다 어떻게 나가는지. omitted = 아예 안 나가는 까닭 */
export type SpaceSceneReport = {
  pointId: string; title: string; out: 'live' | 'capture' | 'omitted';
  omitted?: 'hidden' | 'no_capture' | 'hidden_block';
  status: PointStatus['status']; reason?: PointStatus['reason'];
};
export type SpacePublishReport = {
  scenes: SpaceSceneReport[];
  /** 작가가 고른 공개 방식 (capture = 캡처만) */
  display3d: 'live' | 'capture';
  /** 게시하면 적용될 '3D 모델 보기' 설정 */
  viewModel: 'everyone' | 'followers' | 'nobody';
  target: SpaceTarget | null;
  /** 게시본에 담길 투어의 장면 수 (0 = 투어 없음) */
  tour: number;
};

/** 새 포인트에 남긴 감상의 comments.story_block_id (블록 id 모양과 겹치지 않는다) */
export const SPACE_BLOCK_ID = '@point';
