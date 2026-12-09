// 화면이 쓰는 모양 (서버 → 클라이언트로 넘어가므로 직렬화 가능한 값만)
export type Tone = 'neutral' | 'brand' | 'success' | 'info';
/** founding: Founding Creator 배지 (S2 · FND-03) — 프로필 머리 · 작품 페이지 · 작품 카드만 그린다 (댓글 · 알림에는 그리지 않는다) */
export type CreatorRef = { id: string; handle: string | null; displayName: string; avatarUrl: string | null; tone: Tone; founding?: boolean };
/** poster: 동영상의 첫 화면 이미지 (올릴 때 브라우저가 그린 것, 0052) — 없으면 영상의 첫 장면을 쓴다 */
export type MediaRef = { id: string; url: string; width: number | null; height: number | null; kind: string; credit: string | null; durationS?: number | null; poster?: string | null };
/** 공개했을 때 누가 찾을 수 있는지 (projects.visibility) */
export type ProjectVisibility = 'public' | 'unlisted' | 'private';
export type Capabilities = { view3d: boolean; partSelection: boolean; poses: boolean };
export type RevisionRef = {
  id: string; number: number; label: string; status: 'uploaded' | 'converting' | 'ready' | 'failed'; capabilities: Capabilities | null; isCurrent: boolean;
  /** 처음 보이는 시점 (05-06): 게시물이면 게시물 프리셋, 없으면 버전의 기본 시점. 화면이 모델 크기에 맞는지 다시 확인한다 */
  camera?: { position: [number, number, number]; target: [number, number, number]; fov: number } | null;
};
export type ProjectCardData = {
  id: string; title: string; category: string; kind: 'showcase' | 'buildable'; cover: MediaRef | null; owner: CreatorRef;
  has3d: boolean; saved: boolean; status: string; visibility: ProjectVisibility; updatedAt: string;
};
export type FeedPostData = {
  id: string; kind: 'progress' | 'showcase' | 'general'; body: string; createdAt: string; editedAt: string | null;
  /** 다른 곳에서 가져온 글: 원래 올린 곳 · 날짜 (createdAt은 Lefa에 만든 때) */
  origin: { provider: 'instagram' | 'flickr' | 'rebrickable' | 'url'; url: string | null; postedAt: string | null; account: string | null } | null;
  author: CreatorRef; media: MediaRef[];
  /** edges: 작품 주인이 정한 방문자용 테두리 (없으면 얇게) — 게시물의 3D 화면이 처음 보여 주는 단계 */
  project: { id: string; title: string; kind: 'showcase' | 'buildable'; cover: MediaRef | null; partCount: number | null; edges?: 'off' | 'thin' | 'bold' } | null;
  revision: RevisionRef | null; has3d: boolean;
  likes: number; comments: number; liked: boolean; saved: boolean; authorFollowed: boolean;
  topComment: { author: string; body: string } | null;
};

const TONES: Tone[] = ['brand', 'info', 'success', 'neutral'];
export function toneFor(id: string): Tone {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}

export function profileHref(c: Pick<CreatorRef, 'handle' | 'id'>): string {
  return c.handle ? `/@${c.handle}` : `/u/~${c.id}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

/** 로그인한 사람을 다른 사람과 같은 모양으로 (아바타 색 · 사진이 어디서나 같게) */
export function viewerRef(v: { id: string; handle: string | null; displayName: string; avatarKey: string | null }): CreatorRef {
  return { id: v.id, handle: v.handle, displayName: v.displayName, avatarUrl: v.avatarKey ? `/files/${v.avatarKey}` : null, tone: toneFor(v.id) };
}

/** 1 follower · 2 followers */
export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n.toLocaleString('en')} ${n === 1 ? word : many}`;
}

export function compact(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : String(n);
}

export type Vec3 = [number, number, number];
/** 3D 화면에 찍히는 주석 핀 하나 */
export type StagePin = {
  commentId: string; number: number; partId: string; localPoint: Vec3; status: 'open' | 'resolved' | 'needs_review';
  camera: { position: Vec3; target: Vec3; fov: number }; pose: { poseId?: string; joints?: Record<string, Vec3> } | null;
  author: string; body: string;
  /** 스레드에 답한 핀이면 그 스레드 (05-08) · 지금 보는 사람이 쓴 것 · 고친 적 있음 */
  replyTo?: { number: number | null; author: string } | null; mine?: boolean; edited?: boolean;
};
