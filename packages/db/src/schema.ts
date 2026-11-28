// LEFA 데이터 모델 (IA V3). 3D와 관련된 모든 참조는 리비전 + 안정 부품 ID(Litor PartInstanceId)로 한다.
import { sql } from 'drizzle-orm';
import {
  bigint, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ── 사람
export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_key').on(sql`lower(${t.email})`)]);

export const sessions = pgTable('sessions', {
  // 토큰 원문은 쿠키에만 있다. DB에는 sha256만
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const profiles = pgTable('profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  // 핸들은 첫 게시 때 정한다 (가입 단계를 줄이려고) — 그 전에는 null
  handle: text('handle'),
  displayName: text('display_name').notNull(),
  bio: text('bio').notNull().default(''),
  location: text('location').notNull().default(''),
  links: jsonb('links').$type<string[]>().notNull().default([]),
  avatarMediaId: uuid('avatar_media_id'),
  coverMediaId: uuid('cover_media_id'),
}, (t) => [uniqueIndex('profiles_handle_key').on(sql`lower(${t.handle})`)]);

export const follows = pgTable('follows', {
  followerId: uuid('follower_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  followeeId: uuid('followee_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index('follows_followee_idx').on(t.followeeId)]);

// ── 파일
export const mediaKind = pgEnum('media_kind', ['image', 'video', 'render', 'snapshot']);
export const media = pgTable('media', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: mediaKind('kind').notNull(),
  storageKey: text('storage_key').notNull(),
  mime: text('mime').notNull(),
  width: integer('width'),
  height: integer('height'),
  bytes: bigint('bytes', { mode: 'number' }).notNull(),
  // CC BY 등 표기가 필요한 자료의 출처 (화면에 그대로 보인다)
  credit: text('credit'),
  createdAt: createdAt(),
});

// ── 작품 (Project) · 모델 버전 (Revision)
export const projectStatus = pgEnum('project_status', ['draft', 'published', 'private', 'archived']);
// Buildable = 설명서와 부품 목록이 있다
export const projectKind = pgEnum('project_kind', ['showcase', 'buildable']);

export type ProjectPermissions = {
  viewModel: 'everyone' | 'followers' | 'nobody';
  viewParts: 'everyone' | 'followers' | 'nobody';
  // 원본 파일 재배포는 모델 보기와 별개
  sourceFile: 'not_shared' | 'everyone';
  allowDownloads: boolean;
  allowComments: boolean;
  allow3dComments: boolean;
  license: string;
};

export const DEFAULT_PERMISSIONS: ProjectPermissions = { viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: false, allowComments: true, allow3dComments: true, license: 'All rights reserved' };

export const projects = pgTable('projects', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  status: projectStatus('status').notNull().default('draft'),
  kind: projectKind('kind').notNull().default('showcase'),
  coverMediaId: uuid('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
  // 대표 버전 — 3D Model 탭이 기본으로 보여주는 것
  currentRevisionId: uuid('current_revision_id'),
  permissions: jsonb('permissions').$type<ProjectPermissions>().notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('projects_owner_slug_key').on(t.ownerId, t.slug), index('projects_status_idx').on(t.status, t.publishedAt)]);

export const projectMedia = pgTable('project_media', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
}, (t) => [primaryKey({ columns: [t.projectId, t.mediaId] })]);

export const revisionStatus = pgEnum('revision_status', ['uploaded', 'converting', 'ready', 'failed']);
export const revisionSource = pgEnum('revision_source', ['web_upload', 'litor']);

// 과거 버전은 덮어쓰지 않는다 — 댓글이 붙은 불변 스냅샷
export const revisions = pgTable('revisions', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  label: text('label').notNull().default(''),
  source: revisionSource('source').notNull(),
  sourceFileKey: text('source_file_key').notNull(),
  sourceFileName: text('source_file_name').notNull(),
  status: revisionStatus('status').notNull().default('uploaded'),
  // 변환이 끝나면: 패키지 위치와 manifest 요약
  packageKey: text('package_key'),
  modelHash: text('model_hash'),
  schemaVersion: text('schema_version'),
  partCount: integer('part_count'),
  // 변환 결과가 정한다 — 3D 보기 · 부품 선택 · 포즈 가능 여부
  capabilities: jsonb('capabilities').$type<{ view3d: boolean; partSelection: boolean; poses: boolean }>(),
  failure: jsonb('failure').$type<{ step: string; message: string; detail?: unknown }>(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('revisions_project_number_key').on(t.projectId, t.number)]);

// ── 게시물 (Post)
export const postKind = pgEnum('post_kind', ['progress', 'showcase', 'general']);
export const visibility = pgEnum('visibility', ['public', 'followers', 'private', 'draft']);

export type ThreeDPreset = {
  camera?: { position: [number, number, number]; target: [number, number, number]; fov: number };
  posterMediaId?: string;
  background?: 'studio_light' | 'studio_dark' | 'transparent';
  poseId?: string;
  allowAnnotations: boolean;
  showPartInfo: boolean;
};

export const posts = pgTable('posts', {
  id: id(),
  authorId: uuid('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: postKind('kind').notNull(),
  body: text('body').notNull().default(''),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  // 게시물에 붙인 3D는 특정 버전에 고정된다
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  preset: jsonb('preset').$type<ThreeDPreset>(),
  visibility: visibility('visibility').notNull().default('public'),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('posts_author_idx').on(t.authorId, t.createdAt), index('posts_feed_idx').on(t.visibility, t.createdAt)]);

export const postMedia = pgTable('post_media', {
  postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
}, (t) => [primaryKey({ columns: [t.postId, t.mediaId] })]);

// ── 반응
export const targetKind = pgEnum('target_kind', ['post', 'project']);

export const likes = pgTable('likes', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.postId] })]);

export const saves = pgTable('saves', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetKind: targetKind('target_kind').notNull(),
  targetId: uuid('target_id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.targetKind, t.targetId] })]);

// ── 댓글 · 3D 위치 댓글
export const comments = pgTable('comments', {
  id: id(),
  authorId: uuid('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetKind: targetKind('target_kind').notNull(),
  targetId: uuid('target_id').notNull(),
  // 스레드: 답글은 루트 댓글을 가리킨다 (한 단계)
  parentId: uuid('parent_id'),
  body: text('body').notNull(),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('comments_target_idx').on(t.targetKind, t.targetId, t.createdAt), index('comments_parent_idx').on(t.parentId)]);

/** 주석을 새 버전으로 옮길 때의 결과. carried 말고는 작성자가 확인해야 한다 */
export type RebaseReason = 'carried' | 'removed' | 'replaced' | 'moved' | 'recolored' | 'no_stable_id';

export const anchorKind = pgEnum('anchor_kind', ['part', 'surface', 'connection']);
export const annotationStatus = pgEnum('annotation_status', ['open', 'resolved', 'needs_review']);

export type Vec3 = [number, number, number];

// 위치 댓글 = 루트 댓글 + 앵커. 화면 좌표가 아니라 (리비전, 안정 부품 ID, 부품 로컬 좌표)로 저장해서
// 포즈를 바꿔도, 새 버전이 나와도 핀이 부품을 따라간다
export const annotations = pgTable('annotations', {
  commentId: uuid('comment_id').primaryKey().references(() => comments.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').notNull().references(() => revisions.id, { onDelete: 'cascade' }),
  // 같은 대상 안에서의 핀 번호 (1부터)
  number: integer('number').notNull(),
  anchorKind: anchorKind('anchor_kind').notNull(),
  // Litor PartInstanceId (u64). surface 앵커이고 부품을 모르면 null
  partId: bigint('part_id', { mode: 'bigint' }),
  // connection 앵커의 상대 부품
  otherPartId: bigint('other_part_id', { mode: 'bigint' }),
  // partId가 있으면 그 부품의 로컬 좌표, 없으면 모델 좌표 (mm)
  localPoint: real('local_point').array().$type<Vec3>().notNull(),
  localNormal: real('local_normal').array().$type<Vec3>(),
  // 포즈 댓글: 저장된 포즈 id 또는 관절 각도 스냅샷 ("a:b" → [turn, lift, roll])
  pose: jsonb('pose').$type<{ poseId?: string; joints?: Record<string, Vec3> }>(),
  camera: jsonb('camera').$type<{ position: Vec3; target: Vec3; fov: number }>().notNull(),
  status: annotationStatus('status').notNull().default('open'),
  // 새 버전으로 옮겼을 때의 기록 (needs_review 사유)
  rebase: jsonb('rebase').$type<{ fromRevisionId: string; reason: RebaseReason }>(),
  resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => [index('annotations_revision_idx').on(t.revisionId), index('annotations_part_idx').on(t.revisionId, t.partId)]);

// ── 알림
export const notificationKind = pgEnum('notification_kind', ['like', 'comment', 'annotation', 'reply', 'resolved', 'follow', 'project_update']);
export const notifications = pgTable('notifications', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: notificationKind('kind').notNull(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  targetKind: targetKind('target_kind'),
  targetId: uuid('target_id'),
  // 클릭 → 대상 열기 → 지정 버전 로드 → 핀 선택에 필요한 것
  data: jsonb('data').$type<{ commentId?: string; pin?: number; revisionId?: string; excerpt?: string }>().notNull().default({}),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)]);


// ── 작업 큐 (모델 변환 · 알림 팬아웃). Postgres 하나로 — SKIP LOCKED로 집는다
export const jobStatus = pgEnum('job_status', ['queued', 'running', 'done', 'failed']);
export const jobs = pgTable('jobs', {
  id: id(),
  kind: text('kind').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  status: jobStatus('status').notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  error: text('error'),
  createdAt: createdAt(),
}, (t) => [index('jobs_queue_idx').on(t.status, t.runAfter)]);

// 비밀번호 재설정 — 토큰 원문은 메일에만, DB에는 sha256
export const passwordResets = pgTable('password_resets', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: createdAt(),
});

// Litor 같은 도구가 쓰는 개인 토큰 — 원문은 만들 때 한 번만 보여 주고, DB에는 sha256
export const apiTokens = pgTable('api_tokens', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('api_tokens_user_idx').on(t.userId)]);

// ── 부품 (M0: 내 부품 · Wanted List). 부품은 LDraw 번호, 색은 LDraw 색 코드로 저장한다 — 3D 패키지의 parts.json과 같은 기준
export const partCondition = pgEnum('part_condition', ['new', 'used']);
// 내 부품. 같은 부품 · 색 · 상태는 한 줄. needsCheck가 있으면 확실히 짝지을 수 없어 "Build this" 계산에서 뺀다
export const inventoryItems = pgTable('inventory_items', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  condition: partCondition('condition').notNull().default('new'),
  qty: integer('qty').notNull(),
  source: text('source').notNull(), // 'bricklink' | 'rebrickable' | 'project' | 'manual' | 'wanted'
  sourceRef: text('source_ref'),    // 원래 번호(BrickLink ID 등) 또는 프로젝트 이름
  needsCheck: text('needs_check'),  // 왜 확인이 필요한지
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('inventory_user_part_key').on(t.userId, t.part, t.color, t.condition)]);

export const wantedLists = pgTable('wanted_lists', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('wanted_lists_owner_idx').on(t.ownerId, t.updatedAt)]);

export const wantedLines = pgTable('wanted_lines', {
  listId: uuid('list_id').notNull().references(() => wantedLists.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  qty: integer('qty').notNull(),
  received: integer('received').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.listId, t.part, t.color] })]);
