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
  id: string; kind: 'new_creation' | 'comment' | 'reply' | 'new_follower' | 'build_issue' | 'issue_update' | 'release_update' | 'build_review';
  createdAt: string; readAt: string | null; commentId: string | null; refId: string | null;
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

// ---------------------------------------------------------------- S3 Smart Parts
export interface Price { status: PriceStatus; amount?: number; currency?: string; knownAmount?: number }

export interface PartIdentifier { namespace: string; code: string; confidence: 'exact' | 'probable' | 'unverified'; source?: string }
export interface PartSummary { id: string; name: string; category: string; usedIn: number; identifiers: PartIdentifier[] }
export interface PartDetail {
  part: { id: string; name: string; category: string; source: string };
  identifiers: PartIdentifier[];
  colors: Array<{ colorId: number; name: string | null; rgb: string | null; quantity: number; works: number }>;
  usedIn: Array<{ id: string; slug: string; title: string; version: string; coverThumbUrl: string | null }>;
  owned: Array<{ colorId: number; colorName: string | null; colorRgb: string | null; condition: OwnedCondition; allocation: OwnedAllocation; quantity: number }> | null;
}
export interface Color { id: number; name: string; rgb: string; isTrans: boolean }

export type OwnedCondition = 'new' | 'used' | 'damaged';
export type OwnedAllocation = 'free' | 'in_set' | 'lent';
export interface CollectionSummary { id: string; name: string; visibility: 'private'; lines: number; pieces: number; updatedAt: string }
export interface CollectionLine {
  id: string; partId: string; colorId: number; quantity: number; condition: OwnedCondition; allocation: OwnedAllocation; notes: string;
  partName: string | null; colorName: string | null; colorRgb: string | null; known: { part: boolean; color: boolean };
}
export interface CollectionDetail {
  collection: { id: string; name: string; visibility: string; updatedAt: string };
  lines: CollectionLine[];
  summary: { lines: number; pieces: number; unknown: number };
}

export type Strategy = 'total_cost' | 'fewest_sellers';
export interface PrepareRequest {
  owned: 'none' | 'collections'; collectionIds?: string[];
  conditions: OwnedCondition[]; allocations: OwnedAllocation[];
  includeOptional: boolean; allowAlternatives: boolean; region: string; strategy: Strategy;
}
export interface Allocation { sellerId: string; sellerName: string; qty: number; stale: boolean; unitPrice: Price }
export interface PrepareLine {
  partId: string; colorId: number; optional: boolean; known: boolean; required: number; owned: number; needed: number;
  partName: string | null; colorName: string | null; colorRgb: string | null;
  viaAlternatives: Array<{ partId: string; colorId: number; qty: number; kind: string; partName: string | null; colorName: string | null }>;
  allocations: Allocation[];
}
export interface QuoteSeller {
  id: string; name: string; website: string | null; isDemo: boolean; lines: number; qty: number;
  subtotal: Price; shipping: Price; minOrderMinor: number | null; minOrderMet: boolean | null; stale: boolean;
}
export interface QuoteView {
  strategy: Strategy; unfilledQty: number; unfilledLines: number; splitLines: number; sellerCount: number;
  warnings: string[]; snapshotAt: string | null; comparable: boolean; parts: Price; shipping: Price; total: Price; sellers: QuoteSeller[];
}
export interface Costs { instructions: Price; parts: Price; shipping: Price; total: Price; instructionsLabel: string }
export interface Preparation {
  release: { id: string; version: string; status: string; creation: { id: string; slug: string; title: string } };
  newerRelease: { id: string; version: string } | null;
  preferences: PrepareRequest & { currency: string };
  collections: Array<{ id: string; name: string }>;
  status: 'ready' | 'short' | 'uncertain';
  totals: { required: number; covered: number; needed: number; coverageRatio: number; unknownLines: number; optionalSkipped: number };
  lines: PrepareLine[];
  suggestions: Array<{ fromPartId: string; fromColorId: number; toPartId: string; toColorId: number; kind: string; structural: boolean; notes: string; reason: 'not_allowed' | 'needs_creator_approval' }>;
  quote: QuoteView;
  compare: Array<{ strategy: Strategy; sellerCount: number; unfilledQty: number; total: Price; parts: Price; comparable: boolean; warnings: string[] }>;
  costs: Costs;
}

export type ChecklistStatus = 'todo' | 'ordered' | 'received' | 'skipped';
export interface PlanLine {
  id: string; partId: string; colorId: number; partName: string | null; colorName: string | null; colorRgb: string | null;
  optional: boolean; known: boolean; required: number; owned: number; alt: number; needed: number; covered: number;
  quoteState: PriceStatus; alternatives: Array<{ partId: string; colorId: number; qty: number; kind: string }>;
  allocations: Allocation[];
  checklist: { status: ChecklistStatus; note: string; updatedAt: string } | null;
}
export interface PlanDetail {
  plan: { id: string; title: string; status: 'active' | 'completed' | 'archived'; strategy: Strategy; region: string; currency: string; preferences: PrepareRequest; snapshotAt: string; createdAt: string; updatedAt: string };
  release: { id: string; version: string; status: string; creation: { id: string; slug: string; title: string } };
  newerRelease: { id: string; version: string } | null;
  summary: { status: Preparation['status']; totals: Preparation['totals']; costs: Costs; quote: QuoteView; collections: Array<{ id: string; name: string }> };
  lines: PlanLine[];
}
export interface PlanSummary {
  id: string; title: string; status: string; strategy: Strategy; snapshotAt: string; updatedAt: string;
  readiness: Preparation['status']; toBuy: number; checklist: { items: number; done: number }; total: Price | null;
  release: { id: string; version: string; status: string; creation: { slug: string; title: string; coverThumbUrl: string | null } } | null;
}
export interface PartAlternative {
  id?: string; fromPartId: string; fromColorId: number; toPartId: string; toColorId: number;
  kind: 'same_mold' | 'color_variant' | 'different_part'; structural: boolean; creatorApproved: boolean; notes: string;
}

// ---------------------------------------------------------------- S4 Build Experience
export type SessionStatus = 'not_started' | 'in_progress' | 'paused' | 'completed';
export interface BuildSession {
  id: string; status: SessionStatus; blocked: boolean; lastPage: number; revision: number; planId: string | null;
  supersededBy: string | null; startedAt: string; updatedAt: string; completedAt: string | null;
}
export interface BuildReview {
  id: string; accuracy: number; difficulty: number; buildMinutes: number | null; comment: string; visibility: 'public' | 'private';
  tagCreator: boolean; state: 'visible' | 'held' | 'removed'; createdAt: string; photoUrl: string | null; photoThumbUrl: string | null;
  version?: string; author?: { handle: string; displayName: string };
}
export interface PageFile { id: string; format: 'pdf' | 'image'; pageCount: number; firstPage: number; filename: string; byteSize: number; fileUrl: string | null }
export interface ReleaseUpdate { releaseId: string; version: string; severity: 'minor' | 'important'; reason: string; publishedAt: string | null; diff: ReleaseDiff }
export interface BuildSessionDetail {
  session: BuildSession;
  release: { id: string; version: string; status: string; creation: { id: string; slug: string; title: string; ownerHandle: string } };
  access: { ok: boolean; reason: string | null };
  pages: { total: number; files: PageFile[] };
  progress: { done: string[]; percent: number };
  notes: Array<{ id: string; page: number; kind: 'note' | 'bookmark'; content: string; updatedAt: string }>;
  issues: Array<{ id: string; page: number; category: IssueCategory; status: IssueStatus; createdAt: string; answered: boolean }>;
  review: BuildReview | null;
  updates: ReleaseUpdate[];
  stepGraph: null;
}
export interface BuildSessionSummary extends BuildSession {
  reviewed: boolean;
  progress: { done: number; total: number; percent: number };
  release: { id: string; version: string; status: string; hasNewer: boolean };
  creation: { id: string; slug: string; title: string; coverThumbUrl: string | null };
}
export type IssueCategory = 'missing_part' | 'instruction_error' | 'unstable_build' | 'hard_to_read' | 'other';
export type IssueStatus = 'open' | 'acknowledged' | 'resolved' | 'wont_fix';
export interface BuildIssue {
  id: string; category: IssueCategory; description: string; page: number; filePage: number;
  file: { id: string; filename: string | null }; release: { id: string; version: string }; creation: { id: string; slug: string; title: string };
  status: IssueStatus; visibility: 'private' | 'public'; blocking: boolean; creatorResponse: string | null;
  escalatedAt: string | null; hidden: boolean; createdAt: string; updatedAt: string; photoUrl: string | null;
  reporter: { handle: string } | null; viewerRole: 'reporter' | 'creator' | 'staff' | 'public';
}
export interface IssueEvent { id: number; state: string; comment: string; createdAt: string; actor: { handle: string } | null }
export interface Faq { id: string; question: string; answer: string }
