// 화면이 쓰는 모양 (서버 → 클라이언트로 넘어가므로 직렬화 가능한 값만)
export type Tone = 'neutral' | 'brand' | 'success' | 'info';
export type CreatorRef = { id: string; handle: string | null; displayName: string; avatarUrl: string | null; tone: Tone };
export type MediaRef = { id: string; url: string; width: number | null; height: number | null; kind: string; credit: string | null; durationS?: number | null };
export type Capabilities = { view3d: boolean; partSelection: boolean; poses: boolean };
export type RevisionRef = { id: string; number: number; label: string; status: 'uploaded' | 'converting' | 'ready' | 'failed'; capabilities: Capabilities | null; isCurrent: boolean };
export type ProjectCardData = {
  id: string; title: string; category: string; kind: 'showcase' | 'buildable'; cover: MediaRef | null; owner: CreatorRef;
  has3d: boolean; saved: boolean; status: string; updatedAt: string;
};
export type FeedPostData = {
  id: string; kind: 'progress' | 'showcase' | 'general'; body: string; createdAt: string; editedAt: string | null;
  /** 다른 곳에서 가져온 글: 원래 올린 곳 · 날짜 (createdAt은 Lefa에 만든 때) */
  origin: { provider: 'instagram' | 'flickr' | 'rebrickable' | 'url'; url: string | null; postedAt: string | null; account: string | null } | null;
  author: CreatorRef; media: MediaRef[];
  project: { id: string; title: string; kind: 'showcase' | 'buildable'; cover: MediaRef | null; partCount: number | null } | null;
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
};
