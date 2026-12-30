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
  holdMs: [2000, 30_000], holdDefaultMs: 6000,
  transitionMs: [0, 5000], transitionDefaultMs: 800,
  dim: [0, 0.9], dimDefault: 0.6,
  /** 카메라 좌표의 절댓값 상한 · 화각 · 기울기 */
  coord: 1e6, fov: [5, 100], roll: 180,
  /** 캡처: 긴 변(px) · 크기 · 한 사람 [번, 창 ms] */
  captureEdge: 1600, captureBytes: 4 * 1024 * 1024, captureUpload: [120, 3_600_000],
} as const; // TBD

/** 새 포인트에 남긴 감상의 comments.story_block_id (블록 id 모양과 겹치지 않는다) */
export const SPACE_BLOCK_ID = '@point';
