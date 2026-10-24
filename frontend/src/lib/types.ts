// API response shapes (backend/src/routes/*). Keep in sync with the backend mappers.

export interface Me {
  user: { id: string; email: string; displayName: string };
  profile: { handle: string; bio: string; avatarAssetId: string | null };
  roles: string[];
}

export type Lifecycle = 'draft' | 'active' | 'archived' | 'restricted' | 'removed';

export interface Creation {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  summary: string;
  category: string;
  buildStatus: 'wip' | 'completed';
  visibility: 'private' | 'unlisted' | 'public';
  lifecycleStatus: Lifecycle;
  saleMode: 'none' | 'paid';
  featuredAt: string | null;
  coverAssetId: string | null;
  coverUrl: string | null;
  coverThumbUrl: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  owner?: { id: string; handle: string; displayName: string };
  likeCount?: number;
  tags?: string[];
  /** A published release exists (S2). Cards show "만들 수 있는 작품" only when true. */
  buildable?: boolean;
  releaseCount?: number;
  rightsCount?: number;
  mediaCount?: number;
}

export interface MediaItem {
  id: string; assetId: string; sortOrder: number; caption: string; altText: string;
  thumbUrl: string; url: string; originalUrl: string;
}

export interface Release {
  id: string;
  creationId: string;
  version: string;
  status: 'draft' | 'in_review' | 'published' | 'paused' | 'removed';
  changelog: string;
  manifest: Record<string, unknown>;
  createdAt: string;
  publishedAt: string | null;
}

export interface RightsSummary {
  id: string;
  rightsType: string;
  scope: Record<string, boolean>;
  territory: string;
  validUntil: string | null;
  reviewState: string;
  reviewNote?: string | null;
  updatedAt: string;
}

export type PriceStatus = 'confirmed' | 'estimated' | 'unknown';

export type ReadinessKind = 'file_integrity' | 'bom_accuracy' | 'instructions_consistency' | 'physical_build' | 'rights_scope' | 'purchase_availability';
export interface ReadinessCheck {
  kind: ReadinessKind; state: string; notes?: string; details?: Record<string, unknown>;
  source: 'system' | 'creator' | 'staff'; reviewed: boolean; checkedAt?: string; evidenceAssetId?: string | null;
}

export interface BuildInfo {
  available: boolean;
  reason: string | null;
  releaseId: string | null;
  version: string | null;
  readiness: Array<Pick<ReadinessCheck, 'kind' | 'state' | 'source' | 'reviewed'>>;
}

export interface CreationDetail {
  creation: Creation;
  viewer: { isOwner: boolean; isStaff: boolean; canEdit: boolean; liked: boolean; saved: boolean; following: boolean };
  media: MediaItem[];
  counts: { likes: number; comments: number; buildLog: number };
  editorial: Array<{ slug: string; title: string }>;
  releases: Release[];
  rights?: RightsSummary[];
  build: BuildInfo;
  pricing: Record<'instructions' | 'parts' | 'shipping', { status: PriceStatus; amount?: number; currency?: string }>;
}

export interface Comment {
  id: string; parentId: string | null; state: 'visible' | 'deleted' | 'hidden' | 'held' | 'removed';
  createdAt: string; editedAt: string | null; body: string | null;
  author: { id: string; handle: string; displayName: string } | null;
  canEdit: boolean; canDelete: boolean; canHide: boolean;
  replies?: Comment[];
}

export interface BuildLogEntry {
  id: string; creationId: string; releaseId: string | null; title: string; body: string;
  assetId: string | null; imageUrl: string | null; thumbUrl: string | null; happenedAt: string; createdAt: string;
  creation?: { slug: string; title: string };
}

export interface CreatorProfile {
  creator: { id: string; handle: string; displayName: string; bio: string; links: Array<{ label: string; url: string }>; avatarUrl: string | null };
  counts: { followers: number; following: number; creations: number };
  viewer: { isSelf: boolean; following: boolean };
  pinned: Creation | null;
  creations: Creation[];
  buildLogs: BuildLogEntry[];
}

export interface Notification {
  id: string; kind: 'new_creation' | 'comment' | 'reply' | 'new_follower'; createdAt: string; readAt: string | null; commentId: string | null;
  actor: { handle: string; displayName: string } | null;
  creation: { slug: string; title: string } | null;
}

export interface Article {
  id: string; slug: string; title: string; summary: string; body?: string; state: 'draft' | 'published' | 'archived';
  heroAssetId: string | null; heroUrl: string | null; publishedAt: string | null; updatedAt: string;
  editor?: { handle: string; displayName: string };
}

export interface BomRow {
  id?: string; partId: string; colorId: number; quantity: number; optional: boolean; notes: string; source?: string;
  partName: string | null; colorName: string | null; colorRgb?: string | null;
  known: { part: boolean; color: boolean };
}

export interface ReleaseDetail {
  release: Release;
  creation: { id: string; slug: string; title: string };
  viewer: { canEdit: boolean; isStaff: boolean };
  permissions: { downloadInstructions: boolean; view3d: boolean };
  instructions: Array<{ id: string; assetId: string; format: 'pdf' | 'image'; pageCount: number; sortOrder: number; filename: string; byteSize: number; fileUrl: string | null; previewUrl: string | null }>;
  model: null | {
    id: string; format: 'ldr' | 'mpd' | 'io'; filename: string; parseState: 'pending' | 'parsed' | 'failed' | 'unsupported'; parseError: string | null;
    stats: { totalParts?: number; uniqueParts?: number; steps?: number; extentLdu?: [number, number, number] | null; submodels?: number; packedFiles?: number; missingLibraryFiles?: string[] };
    viewer: string | null;
  };
  bom: { rows: BomRow[]; summary: { lines: number; required: number; optional: number; unknown: number } };
  readiness: ReadinessCheck[];
  previousReleaseId: string | null;
  diff: ReleaseDiff | null;
}

export interface ReleaseDiff {
  from: string; to: string;
  bom: { added: Array<{ partId: string; colorId: number; quantity: number }>; removed: Array<{ partId: string; colorId: number; quantity: number }>; changed: Array<{ partId: string; colorId: number; from: number; to: number }>; identical: boolean };
  instructions: { changed: boolean; pagesBefore: number; pagesAfter: number };
  model: { changed: boolean; before: boolean; after: boolean };
}

export interface CaseItem {
  id: string;
  caseNumber: string;
  objectType: string;
  objectId: string | null;
  objectUrl?: string | null;
  reason: string;
  details?: string;
  status: string;
  statusLabel: string;
  respondentStatement?: string | null;
  respondentSubmittedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}
