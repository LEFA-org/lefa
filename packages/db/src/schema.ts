// LEFA 데이터 모델 (IA V3). 3D와 관련된 모든 참조는 리비전 + 안정 부품 ID(Litor PartInstanceId)로 한다.
import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, customType, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid, type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/**
 * Litor PartInstanceId (u64)를 Postgres bigint(부호 있는 i64)에 2의 보수로 담는다: 2^63 이상은 음수로 저장되고 읽을 때 되돌린다.
 * 날 SQL에서 글로 읽을 때는 u64_text(열)을 쓴다 (마이그레이션 0026) — ::text는 2^63 이상을 음수로 쓴다
 */
const u64 = customType<{ data: bigint; driverData: string | number | bigint }>({
  dataType: () => 'bigint',
  toDriver: (v) => BigInt.asIntN(64, v).toString(),
  fromDriver: (v) => BigInt.asUintN(64, BigInt(v)),
});

/** 운영자가 숨긴 것 · 정지한 계정의 기록 (13-04). 주인에게 보이는 사유와 메시지 */
export type Moderation = { reason: string; message: string; by: string; at: string; reportIds?: string[] };
/** 프로필의 외부 링크 하나 (S1 · PTF-03): 종류 · 이름 · https 주소 */
export const PROFILE_LINK_KINDS = ['website', 'instagram', 'rebrickable', 'shop', 'social', 'other'] as const;
export type ProfileLink = { kind: (typeof PROFILE_LINK_KINDS)[number]; label: string; url: string };

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ── 사람
export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  // 'staff'는 /ops(견적 · 조달 · 배송 · 환불)를 쓴다
  role: text('role').notNull().default('member'),
  // Google로 가입 · 로그인한 사람 (OpenID sub). 비밀번호 없이 들어온 계정은 passwordHash가 쓸 수 없는 값이다
  googleSub: text('google_sub'),
  // 알림 설정 — 비어 있으면 기본값 (lib/notify-prefs.ts)
  notificationPrefs: jsonb('notification_prefs').$type<NotificationPrefs>().notNull().default({}),
  // 닫은 안내 (06-23 가입 직후 가져오기 안내 등) — 기기와 상관없이 다시 보이지 않는다
  dismissedHints: text('dismissed_hints').array().notNull().default(sql`'{}'::text[]`),
  // 이 메일을 가진 사람이 맞다고 확인된 때 (메일 링크 또는 Google). 확인 안 된 계정에는 Google을 그대로 잇지 않는다
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  // 탈퇴한 때 — 행은 주문 기록(5년 보관)이 가리키므로 남기고, 로그인 · 프로필 · 올린 것은 지운다 (lib/account-delete.ts)
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  // 정지 (13-04): 이 시각까지 로그인할 수 없고, 공개한 것이 남에게 보이지 않는다. 기록은 suspension
  suspendedUntil: timestamp('suspended_until', { withTimezone: true }),
  suspension: jsonb('suspension').$type<Moderation>(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_key').on(sql`lower(${t.email})`), uniqueIndex('users_google_sub_key').on(t.googleSub)]);

/** 알림 종류별 앱 안 · 메일 켜기, 3D 댓글 알림 세부 */
export type NotificationPrefs = {
  inApp?: Partial<Record<string, boolean>>;
  email?: Partial<Record<string, boolean>>;
  pins?: { group?: boolean; onlyQuestions?: boolean };
};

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
  // 예전에 글로 적던 곳 (나라를 고르면 지운다) — 새로는 country
  location: text('location').notNull().default(''),
  // 나라 · 지역 (ISO 3166-1 alpha-2). 프로필에 국기와 그 언어의 이름으로
  country: text('country'),
  // 이름 붙은 외부 링크, 순서대로 (S1 · PTF-03 · 06). 예전에는 글자 배열이었다 — 0044가 옮겼고, 읽는 쪽(lib/link-policy의 profileLinksFrom)은 둘 다 읽는다
  links: jsonb('links').$type<ProfileLink[]>().notNull().default([]),
  avatarMediaId: uuid('avatar_media_id'),
  coverMediaId: uuid('cover_media_id'),
  // 프로필 맨 위에 고정한 프로젝트 (순서대로, 최대 3)
  featuredProjectIds: uuid('featured_project_ids').array().notNull().default(sql`'{}'::uuid[]`),
  // 관심 분류 (가입 때 묻는다, 설정에서 바꾼다) — For you · 추천 갤러리가 이 분류를 먼저 보여 준다. 물은 적이 있는지는 interests_asked_at
  interests: text('interests').array().notNull().default(sql`'{}'::text[]`),
  interestsAskedAt: timestamp('interests_asked_at', { withTimezone: true }),
  // 가입 때 고른 쓰임: 만드는 사람(builder) · 구경하는 사람(explorer). 첫 화면과 안내를 고른다. 비공개
  role: text('role').$type<'builder' | 'explorer'>(),
  // Studio › Portfolio (PTF-06): 프로필의 작품 순서 — 최신순(recent) 또는 직접 정한 순서(custom, works_order 순, 없는 것은 앞에 최신순). 고정한 작품은 늘 맨 위
  worksSort: text('works_sort').$type<'recent' | 'custom'>().notNull().default('recent'),
  worksOrder: uuid('works_order').array().notNull().default(sql`'{}'::uuid[]`),
  // 프로필에 보이는 컬렉션 순서 (없는 것은 뒤에 최근 고친 순)
  collectionOrder: uuid('collection_order').array().notNull().default(sql`'{}'::uuid[]`),
  // 공개 보류 (0080 · CBT → OBT): 참이면 주인이 직접 풀기 전까지 남에게는 승인된 전시관 스냅샷만 보인다 (lib/service-phase syncPhase가 건다)
  publicHold: boolean('public_hold').notNull().default(false),
}, (t) => [uniqueIndex('profiles_handle_key').on(sql`lower(${t.handle})`), check('profiles_works_sort_check', sql`${t.worksSort} in ('recent', 'custom')`)]);

export const follows = pgTable('follows', {
  followerId: uuid('follower_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  followeeId: uuid('followee_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index('follows_followee_idx').on(t.followeeId)]);

// ── 파일
export const mediaKind = pgEnum('media_kind', ['image', 'video', 'render', 'snapshot', 'document', 'audio']);
export const media = pgTable('media', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: mediaKind('kind').notNull(),
  storageKey: text('storage_key').notNull(),
  mime: text('mime').notNull(),
  width: integer('width'),
  height: integer('height'),
  bytes: bigint('bytes', { mode: 'number' }).notNull(),
  // 동영상 길이 (초)
  durationS: real('duration_s'),
  // 동영상의 포스터 (첫 화면): 올릴 때 브라우저가 한 장면을 그려 함께 보낸 이미지 (0052). 서버는 영상을 다시 만들지 않는다
  posterMediaId: uuid('poster_media_id').references((): AnyPgColumn => media.id, { onDelete: 'set null' }),
  // CC BY 등 표기가 필요한 자료의 출처 (화면에 그대로 보인다)
  credit: text('credit'),
  // 다른 곳에서 가져온 사진이면 원래 올린 곳 (06-18)
  origin: jsonb('origin').$type<ImportOrigin>(),
  // 다듬기 전 "최초" 원본 (0064 · Studio IA v2): 크롭한 사진은 원본을 가리킨다 — 다시 다듬어도 사슬이 길어지지 않게 늘 최초 원본. 같은 주인만. 원본을 지우면 비워진다
  sourceMediaId: uuid('source_media_id').references((): AnyPgColumn => media.id, { onDelete: 'set null' }),
  // 어떻게 만들었나 (0064): 크롭 · 3D 시점 · Media Lab 결과 복사. 공개 응답(mediaJson · Litor v1)에는 넣지 않는다
  derivation: jsonb('derivation').$type<MediaDerivation>(),
  // 복사해 온 Media Lab 결과 (media_outputs.id, 0064) — FK 없음(결과는 기한이 지나면 지워진다). 주인마다 결과 하나 = media 하나
  outputId: uuid('output_id'),
  createdAt: createdAt(),
}, (t) => [
  index('media_storage_key_idx').on(t.storageKey), // /files/* 가 파일 경로로 찾는다
  uniqueIndex('media_owner_output_key').on(t.ownerId, t.outputId).where(sql`${t.outputId} is not null`),
  index('media_source_idx').on(t.sourceMediaId),
]);
/**
 * media.derivation (0064). crop = 방향(EXIF)을 바로잡고 rotate만큼 돌린 그림 위의 0..1 비율 (rotate → crop 순서) · view = 작품 3D 화면을 뜬 버전 ·
 * output = Media Lab 결과를 작품에 적용하며 복사한 것 (규칙은 apps/api/src/lib/media-derive.ts · media-outputs.ts applyOutputToWork)
 */
export type MediaDerivation =
  | { kind: 'crop'; crop: { x: number; y: number; w: number; h: number }; rotate: 0 | 90 | 180 | 270 }
  | { kind: 'view'; revisionId: string }
  | { kind: 'output'; outputId: string; jobId: string | null; mediaProjectId: string | null };

// ── 작품 (Project) · 모델 버전 (Revision)
export const projectStatus = pgEnum('project_status', ['draft', 'published', 'private', 'archived']);
// 공개 범위 (S1): status = 'published'일 때만 뜻이 있다. public = 목록 · 검색 · 프로필에 나온다, unlisted = 주소를 아는 사람만 (링크 공개), private = 주인만
export const PROJECT_VISIBILITIES = ['public', 'unlisted', 'private'] as const;
export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];
export const projectVisibility = pgEnum('project_visibility', PROJECT_VISIBILITIES);
// Buildable = 설명서와 부품 목록이 있다
export const projectKind = pgEnum('project_kind', ['showcase', 'buildable']);

export type ProjectPermissions = {
  viewModel: 'everyone' | 'followers' | 'nobody';
  /** viewModel을 끄기(nobody) 전이 팔로워만이었는지 — 게시 확인에서 다시 켤 때 모두에게 넓히지 않게 (PRD R19). 방문자에게는 보내지 않는다 */
  viewModelBefore?: 'followers';
  viewParts: 'everyone' | 'followers' | 'nobody';
  // 원본 파일 재배포는 모델 보기와 별개
  sourceFile: 'not_shared' | 'everyone';
  allowDownloads: boolean;
  allowComments: boolean;
  allow3dComments: boolean;
  license: string;
  // 다른 사람이 설명서대로 만들어 (출처와 함께) 보여도 되는지 (13-06). 없으면 true — 판매 권한은 따로이고 아직 없다
  allowBuilds?: boolean;
};
/** 이 작품을 만들었거나 공유할 권리가 있다는 확인 (13-06) — 웹에서 처음 공개할 때 받는다. via: 웹 편집 화면 · Litor의 Publish */
export type RightsConfirmation = { by: string; at: string; via: 'studio' | 'litor' };

/** 3D 전시 설정 (S1 · SHW-07 · D1 WE02): 공개 뷰어가 처음에 천천히 돌지(없으면 켠다) · 그 빠르기 · 배경. 기본 시점은 버전마다 (revisions.camera) */
/** edges: 방문자가 3D에서 처음 보는 테두리 (Edges for visitors). 없으면 얇게 (thin). 보는 사람이 자기 기기에서 고른 것이 이긴다 */
export type ShowcaseSettings = { autoRotate?: boolean; speed?: 'slow' | 'medium' | 'fast'; background?: 'studio_light' | 'studio_dark' | 'transparent'; edges?: 'off' | 'thin' | 'bold' };

export const DEFAULT_PERMISSIONS: ProjectPermissions = { viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: false, allowComments: true, allow3dComments: true, license: 'All rights reserved' };

/** projects.origin 값 (null = 보통 작품) */
export const PROJECT_ORIGINS = ['media_lab'] as const;
export const projects = pgTable('projects', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  status: projectStatus('status').notNull().default('draft'),
  // 공개했을 때 누가 찾을 수 있는지 (lib/visibility가 status와 함께 본다)
  visibility: projectVisibility('visibility').notNull().default('public'),
  kind: projectKind('kind').notNull().default('showcase'),
  coverMediaId: uuid('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
  // 설명서 PDF (media.kind = document)
  instructionsMediaId: uuid('instructions_media_id').references(() => media.id, { onDelete: 'set null' }),
  // 남에게 보이는 표지 · 설명서 — 공개된 프로젝트의 사진 · 표지 · 설명서 변경은 "Publish changes"(또는 Litor의 Publish)로 여기에 옮겨진다
  publishedCoverMediaId: uuid('published_cover_media_id').references(() => media.id, { onDelete: 'set null' }),
  publishedInstructionsMediaId: uuid('published_instructions_media_id').references(() => media.id, { onDelete: 'set null' }),
  // 대표 버전 — 3D Model 탭이 기본으로 보여주는 것
  currentRevisionId: uuid('current_revision_id'),
  permissions: jsonb('permissions').$type<ProjectPermissions>().notNull(),
  showcase: jsonb('showcase').$type<ShowcaseSettings>().notNull().default({}),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  rights: jsonb('rights').$type<RightsConfirmation>(),
  // 운영자가 숨겼으면 (13-04): 주인 말고는 아무 데서도 보이지 않는다. 사유 · 메시지는 moderation
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  moderation: jsonb('moderation').$type<Moderation>(),
  // 어디서 생긴 작품인지 (0058). null = 보통 작품. 'media_lab' = Media Lab 새 프로젝트에서 올린 모델 파일을 담는 숨은 비공개 초안 —
  // Studio 목록 · 대시보드 · 프로필 · Litor 목록 어디에도 나오지 않고(visibility의 studioWork), 공개할 수 없다(아래 CHECK)
  origin: text('origin').$type<(typeof PROJECT_ORIGINS)[number]>(),
  // 탐색 · 검색의 거르기 (0077). 만든 사람이 적지 않았으면 null · 빈 목록. 주제 목록은 apps/api lib/creator-space-config (WORK_TOPICS)
  productionMethod: text('production_method').$type<'physical' | 'digital' | 'hybrid'>(),
  topics: text('topics').array().notNull().default(sql`'{}'::text[]`),
  designDiffNote: text('design_diff_note').notNull().default(''), // 설계(설명서 · 부품 목록)와 만든 것이 다른 점
  // 0078: "설계 참고용" 표시 · 지금 게시본의 글이 공개된 때 (null이면 publishedAt)
  designReference: boolean('design_reference').notNull().default(false),
  contentPublishedAt: timestamp('content_published_at', { withTimezone: true }),
  // 공개 보류 (0080 · CBT → OBT): 참이면 status · visibility가 공개여도 주인 말고는 보이지 않는다 (lib/visibility). 게시 · 공개 범위 변경은 이 값을 풀지 않는다
  publicHold: boolean('public_hold').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('projects_owner_slug_key').on(t.ownerId, t.slug), index('projects_status_idx').on(t.status, t.publishedAt),
  check('projects_origin_check', sql`${t.origin} is null or ${t.origin} in (${sql.raw(PROJECT_ORIGINS.map((k) => `'${k}'`).join(', '))})`),
  check('projects_media_lab_unpublished', sql`${t.origin} is null or (${t.status} <> 'published' and ${t.publishedAt} is null)`),
  check('projects_production_method_check', sql`${t.productionMethod} is null or ${t.productionMethod} in ('physical', 'digital', 'hybrid')`)]);

export const projectMedia = pgTable('project_media', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
}, (t) => [primaryKey({ columns: [t.projectId, t.mediaId] })]);

// 남에게 보이는 갤러리 (project_media는 Studio에서 고치는 쪽). 공개된 적 없는 프로젝트는 비어 있다
export const projectMediaPublished = pgTable('project_media_published', {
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
  capabilities: jsonb('capabilities').$type<{ view3d: boolean; partSelection: boolean; poses: boolean; steps?: boolean }>(),
  // 맞추지 못한 부품 (05-07, manifest.unmatched): 그려지지 않은 인스턴스 수 · 처음 몇 개의 ID와 라이브러리가 모르는 부품. null이면 그 정보가 없는 예전 변환본 — 0으로 보지 않는다
  unmatched: jsonb('unmatched').$type<RevisionUnmatched>(),
  // 기본 카메라 (05-06): 주인이 정한 처음 보이는 시점. 없으면 모델 크기로 정한 기본 시점
  camera: jsonb('camera').$type<{ position: [number, number, number]; target: [number, number, number]; fov: number }>(),
  failure: jsonb('failure').$type<{ step: string; message: string; detail?: unknown }>(),
  // 변환 진행: 단계와 퍼센트 (워커가 갱신한다)
  progress: jsonb('progress').$type<{ stage: 'submit' | 'parse' | 'convert' | 'map' | 'preview' | 'publish'; pct: number; at: string }>(),
  // 남에게 보인 적이 있는 버전 (현재 버전이 됐거나 공개 게시물에 붙었을 때). 공개 프로젝트라도 이게 없으면 주인만 본다
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('revisions_project_number_key').on(t.projectId, t.number)]);

export type RevisionUnmatched = { undrawn: number; undrawnIds: string[]; skipped: { designation: string; count: number }[] };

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
  // 다른 곳에서 가져온 글이면 원래 올린 곳과 날짜 (06-18). createdAt은 Lefa에 만든 때 — 둘을 섞지 않는다
  origin: jsonb('origin').$type<ImportOrigin>(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  moderation: jsonb('moderation').$type<Moderation>(),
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
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  moderation: jsonb('moderation').$type<Moderation>(),
  // 스토리 쇼케이스의 장면 감상 (0076): 어느 블록 · 관람 포인트에 남겼는지 (work_stories의 블록 id). 보통 댓글은 둘 다 null
  storyBlockId: text('story_block_id'),
  pointId: text('point_id'),
  createdAt: createdAt(),
}, (t) => [index('comments_target_idx').on(t.targetKind, t.targetId, t.createdAt), index('comments_parent_idx').on(t.parentId)]);

// 댓글 좋아요 (답글 포함). 정렬의 "Top comments"가 이 수를 쓴다
export const commentLikes = pgTable('comment_likes', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  commentId: uuid('comment_id').notNull().references(() => comments.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.commentId] }), index('comment_likes_comment_idx').on(t.commentId)]);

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
  partId: u64('part_id'),
  // connection 앵커의 상대 부품
  otherPartId: u64('other_part_id'),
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
  // 3D 댓글은 늘 프로젝트(모델)에 달린다 — 게시물의 3D 화면에서 달았으면 그 게시물 (출처로 보여 준다)
  originPostId: uuid('origin_post_id').references(() => posts.id, { onDelete: 'set null' }),
}, (t) => [index('annotations_revision_idx').on(t.revisionId), index('annotations_part_idx').on(t.revisionId, t.partId)]);

/** Founding 신청 · 혜택 알림이 담는 것 (S2 · FND-02 · 04): 무슨 일인지와 Lefa가 쓴 말 (누가 정했는지는 담지 않는다) */
export type FoundingNotice = { action: 'received' | 'approved' | 'rejected' | 'duplicate' | 'granted' | 'revoked'; message?: string; applyAgainAfter?: string; kind?: string; limit?: number | null; endsAt?: string | null };
// 설명서 신고 · 완성 기록 알림이 담는 것 (guide)
export type GuideNotice = { reportId?: string; buildId?: string; reportKind?: string; step?: number | null; pdfPage?: number | null; revision?: number | null; status?: string; note?: string };
// ── 알림
export const notificationKind = pgEnum('notification_kind', ['like', 'comment', 'annotation', 'reply', 'resolved', 'follow', 'project_update', 'quote_ready', 'quote_rejected', 'import_done', 'import_failed', 'comment_like', 'moderation', 'support', 'instructions_report', 'instructions_report_update', 'build_record', 'founding', 'feedback']); // guide: 설명서 신고 · 완성 기록 · S2: Founding 신청 결과 · 혜택
export const notifications = pgTable('notifications', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: notificationKind('kind').notNull(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  targetKind: targetKind('target_kind'),
  targetId: uuid('target_id'),
  // 클릭 → 대상 열기 → 지정 버전 로드 → 핀 선택에 필요한 것
  // 견적 알림(quote_ready · quote_rejected)은 대상 대신 quoteId · listId · 금액을 담는다
  data: jsonb('data').$type<{ feedbackId?: string; feedbackStatus?: string; supportId?: string; moderation?: { action: 'hidden' | 'restored' | 'suspended' | 'unsuspended' | 'appeal_rejected'; kind: 'post' | 'project' | 'comment' | 'user' | 'build' | 'link'; title: string; reason?: string; message?: string; until?: string }; commentId?: string; pin?: number; revisionId?: string; excerpt?: string; quoteId?: string; listId?: string; listName?: string; totalKrw?: number; options?: number; jobId?: string; jobTitle?: string; projects?: number; posts?: number; failed?: number; publicPosts?: number; guide?: GuideNotice; founding?: FoundingNotice }>().notNull().default({}),
  readAt: timestamp('read_at', { withTimezone: true }),
  // 메일로 보냈으면 그 시각 (메일 알림을 켠 사람만)
  emailedAt: timestamp('emailed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)]);

// ── 컬렉션 (03-10): 저장한 프로젝트를 이름 있는 묶음으로. 기본 비공개 · 공개면 프로필에. 지워도 저장은 남는다, 저장을 풀면 모든 컬렉션에서 빠진다
export const collections = pgTable('collections', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  visibility: text('visibility').$type<'private' | 'public'>().notNull().default('private'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('collections_owner_idx').on(t.ownerId, t.updatedAt)]);
export const collectionItems = pgTable('collection_items', {
  collectionId: uuid('collection_id').notNull().references(() => collections.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.collectionId, t.projectId] })]);

// ── 조회 (04-10): 하루에 한 사람(또는 브라우저) 한 번. visitor는 그날의 소금으로 만든 해시라 날을 넘어 이어지지 않고, IP · 브라우저 정보는 남기지 않는다
export const pageViews = pgTable('page_views', {
  targetKind: text('target_kind').$type<'post' | 'project'>().notNull(),
  targetId: uuid('target_id').notNull(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(),
  visitor: text('visitor').notNull(),
}, (t) => [primaryKey({ columns: [t.targetKind, t.targetId, t.day, t.visitor] }), index('page_views_owner_idx').on(t.ownerId, t.day)]);

// ── 고객지원 (13-11): 문의 · 답장. 운영자는 이름 · 핸들만 보고, 메일은 "Show email"로 볼 때 감사 로그에 남는다
export const supportRequests = pgTable('support_requests', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  topic: text('topic').$type<'account' | 'content' | 'litor' | 'bug' | 'other'>().notNull(),
  subject: text('subject').notNull(),
  link: text('link'),
  // open: Lefa가 답할 차례 · waiting: 문의한 사람 차례 · closed
  status: text('status').$type<'open' | 'waiting' | 'closed'>().notNull().default('open'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('support_requests_user_idx').on(t.userId, t.createdAt), index('support_requests_status_idx').on(t.status, t.updatedAt)]);
export const supportMessages = pgTable('support_messages', {
  id: id(),
  requestId: uuid('request_id').notNull().references(() => supportRequests.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  staff: boolean('staff').notNull().default(false),
  body: text('body').notNull(),
  createdAt: createdAt(),
}, (t) => [index('support_messages_request_idx').on(t.requestId, t.createdAt)]);

// ── 차단 · 신고
export const blocks = pgTable('blocks', {
  blockerId: uuid('blocker_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  blockedId: uuid('blocked_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

// 신고 (13-03): open(대기) → reviewing(누가 맡았다) → actioned(조치) · dismissed(문제없음). 같은 대상의 신고는 한 번에 처리한다. reviewed는 예전 값
export const reportStatus = pgEnum('report_status', ['open', 'reviewed', 'dismissed', 'reviewing', 'actioned']);
export const reports = pgTable('reports', {
  id: id(),
  reporterId: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // 'post' | 'project' | 'comment' | 'user'
  targetKind: text('target_kind').notNull(),
  targetId: uuid('target_id').notNull(),
  reason: text('reason').notNull(),
  note: text('note').notNull().default(''),
  status: reportStatus('status').notNull().default('open'),
  assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('reports_reporter_idx').on(t.reporterId, t.createdAt), index('reports_target_idx').on(t.targetKind, t.targetId, t.status)]);

// 이의 제기 (13-04): 숨긴 것 · 정지마다 한 번. hiddenAt은 그때의 결정 (다시 숨기면 다시 할 수 있다)
export const appeals = pgTable('appeals', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetKind: text('target_kind').$type<'post' | 'project' | 'comment' | 'user' | 'build' | 'link'>().notNull(), // guide: build 추가 · S1: link (외부 링크)
  targetId: uuid('target_id').notNull(),
  decisionAt: timestamp('decision_at', { withTimezone: true }).notNull(),
  body: text('body').notNull(),
  status: text('status').$type<'open' | 'accepted' | 'rejected'>().notNull().default('open'),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('appeals_decision_key').on(t.targetKind, t.targetId, t.decisionAt)]);

// 감사 로그 (13-08): 누가 · 무엇을 · 어디에 · 언제. 민감 정보(메일 · 메시지 본문 · 결제 정보)는 넣지 않는다. staff만 본다
export const auditLog = pgTable('audit_log', {
  id: id(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: text('target_id').notNull(),
  data: jsonb('data').$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('audit_log_time_idx').on(t.createdAt), index('audit_log_target_idx').on(t.targetKind, t.targetId)]);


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
// 메일 주소 확인 링크 — 토큰 원문은 메일에만, DB에는 sha256만
export const emailVerifications = pgTable('email_verifications', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

// 로그인 실패 — 메일 주소마다 15분에 5번까지 (비밀번호 맞히기 막기)
export const authFailures = pgTable('auth_failures', {
  id: id(),
  email: text('email').notNull(),
  createdAt: createdAt(),
}, (t) => [index('auth_failures_email_idx').on(t.email, t.createdAt)]);

// 내 부품으로 가져온 목록의 지문 — 같은 목록을 다시 가져오면 수량이 두 배가 되니 먼저 묻는다
export const partsImports = pgTable('parts_imports', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull(),
  lines: integer('lines').notNull(),
  pieces: integer('pieces').notNull(),
  createdAt: createdAt(),
}, (t) => [index('parts_imports_user_hash_idx').on(t.userId, t.hash)]);

// Litor API 쓰기의 Idempotency-Key — 응답을 못 받고 다시 보낸 요청에 같은 결과를 돌려준다 (24시간)
export const idempotencyKeys = pgTable('idempotency_keys', {
  id: text('id').primaryKey(), // sha256(토큰 · 키)
  fingerprint: text('fingerprint').notNull(), // 메서드 · 경로 · 본문 크기 · 형식
  status: integer('status'), // 끝나기 전에는 비어 있다
  body: text('body'),
  createdAt: createdAt(),
});

// 요청 횟수 제한 (08-10): 프로세스가 여러 대여도 같은 키를 함께 센다. 하루 지난 줄은 워커 정리가 지운다
export const rateHits = pgTable('rate_hits', {
  key: text('key').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('rate_hits_key_at_idx').on(t.key, t.at)]);

// 내 데이터 내보내기 (Settings › Account & privacy) — 워커가 zip을 만들고, 7일 동안 받을 수 있다
export const dataExports = pgTable('data_exports', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('preparing'), // preparing · ready · failed
  storageKey: text('storage_key'),
  bytes: bigint('bytes', { mode: 'number' }),
  error: text('error'),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('data_exports_user_idx').on(t.userId, t.createdAt)]);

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
  // 08-09: 'full'은 읽기 · 쓰기, 'read'는 읽기만 (Litor 브라우저 연결은 늘 full)
  scope: text('scope').$type<'full' | 'read'>().notNull().default('full'),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('api_tokens_user_idx').on(t.userId)]);

// Litor 브라우저 로그인: /connect/litor에서 Connect를 누르면 만드는 일회용 코드 (5분, 한 번). 원문은 redirect_uri로만, DB에는 sha256.
// 토큰은 Litor가 코드를 바꿀 때(POST /api/litor/v1/connect/exchange) tokenName으로 만든다 — 토큰 원문은 어디에도 남지 않는다
export const connectCodes = pgTable('connect_codes', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenName: text('token_name').notNull(),
  // PKCE (S256): Litor가 code_challenge를 보냈으면 바꿀 때 code_verifier가 맞아야 한다
  challenge: text('challenge'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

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
  // 만들 때 내 부품을 이미 뺐는지 ("missing parts" 목록) — 구매 계획이 같은 부품을 두 번 빼지 않게
  ownedSubtracted: boolean('owned_subtracted').notNull().default(false),
  // 작품에서 만들 때 그 작품의 가격 기준을 복사해 둔다 (0069) — 이후 창작자가 바꿔도 이 목록의 계획은 그대로. 0070이 작품에서 만든 목록의 average를 lowest로 바꿨다. 비어 있으면(직접 만든 목록) 평균
  basis: text('basis', { enum: ['average', 'lowest'] }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('wanted_lists_owner_idx').on(t.ownerId, t.updatedAt)]);

export const wantedLines = pgTable('wanted_lines', {
  listId: uuid('list_id').notNull().references(() => wantedLists.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  qty: integer('qty').notNull(),
  received: integer('received').notNull().default(0),
  // 작품에서 만든 목록이 Studio에서 정한 것을 이어 받는다 (0069): 원래 필요한 수량(보유를 빼기 전) · 줄의 새것/중고 · 창작자가 확인한 BrickLink 번호 · 색. 비어 있으면 옛 목록처럼 계산한다
  required: integer('required'),
  // 'any' = 새것과 중고 중 싼 매물부터 (작품의 "새것과 중고 포함"에서 온 줄). 'used'는 중고만 — 0070이 있던 'used'를 모두 'any'로 바꿨고, 구매 목록 화면에서 직접 고르면 여전히 쓸 수 있다
  cond: text('cond', { enum: ['new', 'used', 'any'] }),
  blItem: text('bl_item'),
  blColor: integer('bl_color'),
}, (t) => [primaryKey({ columns: [t.listId, t.part, t.color] })]);

// ── 구매 계획 (lib/parts/optimize · plan). LEFA는 사지 않는다 — 무엇을 어떤 조건으로 사면 좋은지 계산해 BrickLink Wanted List로 넘긴다
export type PlanPrefsJson = { visible: 'new' | 'any'; hiddenAnyColor: boolean; useMyParts: boolean; strictness: 'tight' | 'normal' | 'loose'; moulds: boolean };
export type PlanSnapshotJson = {
  takenAt: string; hash: string; ownedSubtracted: boolean; revisionId: string | null;
  lines: { part: string; color: number; qty: number; cond: 'new' | 'used' | 'any' | null; bl?: { itemId: string; color: number | null } | null; full?: number | null }[];
  /** 작품에서 복사한 가격 기준 (이후 창작자가 바꿔도 이 계획은 그대로) · 내 부품 목록의 지문 (재고가 바뀌면 계획이 오래됐다고 말한다). 옛 계획은 없다 */
  basis?: 'average' | 'lowest'; inventoryVersion?: string;
  left: { part: string; color: number; qty: number; why: 'excluded' | 'received' }[];
  owned: { part: string; color: number; qty: number; needsCheck: string | null }[];
};
export const wantedPlans = pgTable('wanted_plans', {
  id: id(),
  listId: uuid('list_id').notNull().references(() => wantedLists.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  prefs: jsonb('prefs').$type<PlanPrefsJson>().notNull(),
  currency: text('currency').notNull(),
  status: text('status').$type<'queued' | 'running' | 'ready' | 'failed'>().notNull().default('queued'),
  // 시세를 묻는 중: 물은 수 · 물을 수
  progress: jsonb('progress').$type<{ asked: number; total: number; /** 판매자 인지 2단계(wanted_optimize_sellers)가 도는 동안: 어느 단계인가 */ phase?: 'sellers' | 'shipping' | 'solve' }>(),
  plan: jsonb('plan'),
  // 시세 출처와 가장 오래된 시세의 시각 (화면에 "n시간 전 시세"로)
  market: jsonb('market').$type<{ source: string; oldest: string | null; newest?: string | null; skipped: number; fx?: { date: string | null; from: 'ecb' | 'builtin'; rate?: number }; /** D38 S3: 계획이 읽은 시세 그대로 (lib/parts/market-snap) — 절약 제안을 같은 시세 · 환율로 다시 계산한다. 화면으로는 내보내지 않는다 */ snap?: unknown; /** 판매자 인지 계획(S3): 받은 판매자 lot · 배송 조건 원자료 (lib/parts/seller-plans-job). 풀이는 이것으로 다시 돌린다 */ sellers?: unknown }>(), // plan: newest · fx.rate
  // plan: 계획을 누른 순간의 입력(편집 반영한 줄 · 내 부품 · 해시) — 결과와 내보내기가 항상 이 입력과 맞는다. 옛 계획은 null
  snapshot: jsonb('snapshot').$type<PlanSnapshotJson>(),
  error: text('error'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('wanted_plans_list_idx').on(t.listId, t.createdAt)]);

// 시세 캐시 — 사용자끼리 같이 쓴다 (BrickLink 호출은 하루 한도가 있다). quote가 null이면 물어봤는데 파는 곳이 없다
export const marketQuotes = pgTable('market_quotes', {
  source: text('source').notNull(),
  itemId: text('item_id').notNull(),
  color: integer('color').notNull(),
  condition: text('condition').$type<'N' | 'U'>().notNull(),
  currency: text('currency').notNull(),
  quote: jsonb('quote').$type<{ unit: number; min: number | null; qty: number; lots: number; ladder?: [number, number][]; detail?: { status: 'ok' | 'empty' | 'failed' | 'limited'; retryAt?: string } } | null>(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.source, t.itemId, t.color, t.condition, t.currency] })]);
export const marketColors = pgTable('market_colors', {
  source: text('source').notNull(),
  itemId: text('item_id').notNull(),
  colors: jsonb('colors').$type<{ color: number; qty: number }[]>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.source, t.itemId] })]);
// 환율: 1 USD가 각 통화로 얼마인지 (ECB 기준 Frankfurter, 하루 한 번). 시세는 USD로만 묻고 계획의 통화로 바꾼다
export const marketFx = pgTable('market_fx', {
  base: text('base').primaryKey(),
  date: text('date').notNull(),
  rates: jsonb('rates').$type<Record<string, number>>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});
// 하루 호출 수 (출처마다, UTC 날짜)
export const marketCalls = pgTable('market_calls', {
  source: text('source').notNull(),
  day: text('day').notNull(),
  calls: integer('calls').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.source, t.day] })]);

// ── 부품 직접판매 (docs/parts-direct-sales-prd.md). LEFA가 판매자, 공급업체는 LEFA의 매입처. 금액은 모두 KRW 정수
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const suppliers = pgTable('suppliers', {
  id: id(),
  name: text('name').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  contact: text('contact').notNull().default(''),
  leadDays: integer('lead_days').notNull().default(3),
  inboundShippingKrw: integer('inbound_shipping_krw').notNull().default(0), // 공급업체 → LEFA 집하 배송비 (발주 1건당)
  minOrderKrw: integer('min_order_krw').notNull().default(0),
  note: text('note').notNull().default(''),
  kind: text('kind').notNull().default('direct'), // 'direct' (계약 공급업체) | 'bricklink' (운영자가 BrickLink에서 직접 사는 경로 — 하나만 둔다)
  createdAt: createdAt(),
});

// 공급 제안: 공급업체 SKU를 LDraw 부품 · 색 · 상태로 명시적으로 짝지은 것. confirmed + 유효기간 안의 것만 견적에 쓴다
export const offerCertainty = pgEnum('offer_certainty', ['confirmed', 'manual_review', 'unavailable']);
export const supplierOffers = pgTable('supplier_offers', {
  id: id(),
  supplierId: uuid('supplier_id').notNull().references(() => suppliers.id, { onDelete: 'cascade' }),
  supplierSku: text('supplier_sku').notNull(),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  condition: partCondition('condition').notNull(),
  qtyAvailable: integer('qty_available').notNull(),
  costKrw: integer('cost_krw').notNull(),
  leadDays: integer('lead_days').notNull(),
  certainty: offerCertainty('certainty').notNull().default('confirmed'),
  checkedAt: ts('checked_at').notNull().defaultNow(),
  validUntil: ts('valid_until').notNull(),
}, (t) => [uniqueIndex('supplier_offers_key').on(t.supplierId, t.supplierSku, t.part, t.color, t.condition), index('supplier_offers_part_idx').on(t.part, t.color)]);

export const quoteStatus = pgEnum('quote_status', ['reviewing', 'firm', 'converted', 'expired', 'rejected', 'withdrawn']);
export const purchaseQuotes = pgTable('purchase_quotes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  wantedListId: uuid('wanted_list_id').references(() => wantedLists.id, { onDelete: 'set null' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  status: quoteStatus('status').notNull().default('reviewing'),
  conditionPref: text('condition_pref').notNull().default('new'), // 'new' | 'any'
  allowPartial: boolean('allow_partial').notNull().default(false),
  buyerNote: text('buyer_note').notNull().default(''),
  staffNote: text('staff_note').notNull().default(''),
  partsKrw: integer('parts_krw'),
  shippingKrw: integer('shipping_krw'),
  totalKrw: integer('total_krw'),
  costKrw: integer('cost_krw'), // 내부: 매입 + 집하 배송
  sourcing: text('sourcing').notNull().default('suppliers'), // 'suppliers' (계약 공급처 재고로 확정 견적 하나) | 'bricklink' (제안 여러 개 중 구매자가 고른다)
  expiresAt: ts('expires_at'),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: ts('reviewed_at'),
  createdAt: createdAt(),
}, (t) => [index('purchase_quotes_user_idx').on(t.userId, t.createdAt), index('purchase_quotes_status_idx').on(t.status)]);

export const quoteLines = pgTable('quote_lines', {
  id: id(),
  quoteId: uuid('quote_id').notNull().references(() => purchaseQuotes.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  condition: partCondition('condition').notNull(),
  qtyRequested: integer('qty_requested').notNull(),
  qtyOffered: integer('qty_offered').notNull().default(0),
  sellUnitKrw: integer('sell_unit_krw'),
  status: text('status').notNull().default('pending'), // 'pending' | 'ok' | 'partial' | 'unavailable' | 'blocked'
  blockReason: text('block_reason'),
}, (t) => [check('quote_lines_qty', sql`${t.qtyOffered} >= 0 and ${t.qtyOffered} <= ${t.qtyRequested}`)]);

export const quoteAllocations = pgTable('quote_allocations', {
  id: id(),
  quoteLineId: uuid('quote_line_id').notNull().references(() => quoteLines.id, { onDelete: 'cascade' }),
  offerId: uuid('offer_id').references(() => supplierOffers.id, { onDelete: 'set null' }),
  supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
  supplierSku: text('supplier_sku').notNull(),
  qty: integer('qty').notNull(),
  unitCostKrw: integer('unit_cost_krw').notNull(),
  leadDays: integer('lead_days').notNull(),
});

// 견적 제안 (BrickLink에서 사는 견적): 싸게 · 빠르게 · 중고 포함. 운영자가 BrickLink 장바구니 금액을 넣고, 구매자가 하나를 골라 결제한다
export const quoteOptionKey = pgEnum('quote_option_key', ['cheap', 'fast', 'used']);
export const quoteOptions = pgTable('quote_options', {
  id: id(),
  quoteId: uuid('quote_id').notNull().references(() => purchaseQuotes.id, { onDelete: 'cascade' }),
  key: quoteOptionKey('key').notNull(),
  included: boolean('included').notNull().default(true),
  cartKrw: integer('cart_krw').notNull().default(0), // BrickLink 장바구니 금액 (원화로)
  inboundKrw: integer('inbound_krw').notNull().default(0), // 상점 → LEFA 배송비
  leadDays: integer('lead_days').notNull().default(14), // LEFA에 도착할 때까지
  partsKrw: integer('parts_krw'),
  shippingKrw: integer('shipping_krw'),
  totalKrw: integer('total_krw'),
  costKrw: integer('cost_krw'),
}, (t) => [uniqueIndex('quote_options_key').on(t.quoteId, t.key)]);

// 제안마다 들어가는 줄. 줄이 없으면 그 제안에는 그 부품이 없다
export const quoteOptionLines = pgTable('quote_option_lines', {
  optionId: uuid('option_id').notNull().references(() => quoteOptions.id, { onDelete: 'cascade' }),
  quoteLineId: uuid('quote_line_id').notNull().references(() => quoteLines.id, { onDelete: 'cascade' }),
  condition: partCondition('condition').notNull().default('new'),
  sellUnitKrw: integer('sell_unit_krw'),
  unitCostKrw: integer('unit_cost_krw'),
}, (t) => [primaryKey({ columns: [t.optionId, t.quoteLineId] })]);

// BrickLink 시세 (Price Guide, 판매 중인 재고의 수량 가중 평균, 원화). 제안의 줄 가격을 나누는 비율로만 쓴다
export const marketPrices = pgTable('market_prices', {
  part: text('part').notNull(),
  color: integer('color').notNull(),
  condition: partCondition('condition').notNull(),
  avgKrw: integer('avg_krw'), // 판매 중인 것이 없으면 null
  lots: integer('lots').notNull().default(0),
  qty: integer('qty').notNull().default(0),
  fetchedAt: ts('fetched_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.part, t.color, t.condition] })]);

export const orderState = pgEnum('order_state', ['awaiting_payment', 'paid', 'procuring', 'receiving', 'packing', 'shipped', 'delivered', 'completed', 'cancelled', 'procurement_exception']);
export const customerOrders = pgTable('customer_orders', {
  id: id(),
  orderNo: text('order_no').notNull(),
  buyerId: uuid('buyer_id').notNull().references(() => users.id),
  quoteId: uuid('quote_id').notNull().references(() => purchaseQuotes.id),
  state: orderState('state').notNull().default('awaiting_payment'),
  partsKrw: integer('parts_krw').notNull(),
  shippingKrw: integer('shipping_krw').notNull(),
  totalKrw: integer('total_krw').notNull(),
  termsVersion: text('terms_version').notNull(),
  seller: jsonb('seller').$type<Record<string, string>>().notNull(), // 주문 시점의 판매자 표시 정보
  shipName: text('ship_name').notNull(),
  shipPhone: text('ship_phone').notNull(),
  shipAddress: text('ship_address').notNull(),
  optionKey: quoteOptionKey('option_key'), // 제안 견적에서 고른 것 (없으면 계약 공급처 견적)
  leadDays: integer('lead_days'),
  createdAt: createdAt(),
  paidAt: ts('paid_at'),
}, (t) => [uniqueIndex('customer_orders_no_key').on(t.orderNo), uniqueIndex('customer_orders_quote_key').on(t.quoteId), index('customer_orders_buyer_idx').on(t.buyerId, t.createdAt)]);

// 주문 품목 — 결제 시점의 스냅샷. 이후 모델이 바뀌어도 고치지 않는다
export const orderLines = pgTable('order_lines', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  condition: partCondition('condition').notNull(),
  qty: integer('qty').notNull(),
  unitKrw: integer('unit_krw').notNull(),
  qtyCancelled: integer('qty_cancelled').notNull().default(0),
  qtyAddedToParts: integer('qty_added_to_parts').notNull().default(0),
}, (t) => [check('order_lines_qty', sql`${t.qtyCancelled} >= 0 and ${t.qtyCancelled} <= ${t.qty} and ${t.qtyAddedToParts} >= 0`)]);

// 주문에 일어난 일 — 덧붙이기만 한다
export const orderEvents = pgTable('order_events', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  fromState: text('from_state'),
  toState: text('to_state'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('order_events_order_idx').on(t.orderId, t.createdAt)]);

export const payments = pgTable('payments', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id),
  provider: text('provider').notNull(),
  providerKey: text('provider_key'),
  idempotencyKey: text('idempotency_key').notNull(),
  amountKrw: integer('amount_krw').notNull(),
  state: text('state').notNull().default('ready'), // 'ready' | 'approved' | 'failed'
  approvedAt: ts('approved_at'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('payments_idem_key').on(t.idempotencyKey), uniqueIndex('payments_provider_key').on(t.provider, t.providerKey)]);

export const paymentEvents = pgTable('payment_events', {
  id: id(),
  providerEventId: text('provider_event_id').notNull(),
  orderId: uuid('order_id').references(() => customerOrders.id),
  kind: text('kind').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  occurredAt: ts('occurred_at').notNull(),
  processedAt: ts('processed_at'),
}, (t) => [uniqueIndex('payment_events_provider_key').on(t.providerEventId)]);

export const refunds = pgTable('refunds', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id),
  paymentId: uuid('payment_id').notNull().references(() => payments.id),
  amountKrw: integer('amount_krw').notNull(),
  reason: text('reason').notNull(),
  lines: jsonb('lines').$type<{ orderLineId: string; qty: number }[]>().notNull().default([]),
  state: text('state').notNull().default('pending'), // 'pending' | 'done' | 'failed'
  idempotencyKey: text('idempotency_key').notNull(),
  providerRefundId: text('provider_refund_id'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('refunds_idem_key').on(t.idempotencyKey)]);

export const procurementStatus = pgEnum('procurement_status', ['draft', 'placed', 'acknowledged', 'received', 'closed', 'rejected', 'cancelled']);
export const procurementOrders = pgTable('procurement_orders', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id),
  supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
  status: procurementStatus('status').notNull().default('draft'),
  supplierRef: text('supplier_ref'),
  costKrw: integer('cost_krw').notNull(),
  createdAt: createdAt(),
  placedAt: ts('placed_at'),
}, (t) => [uniqueIndex('procurement_orders_once_key').on(t.orderId, t.supplierId)]);

export const procurementLines = pgTable('procurement_lines', {
  id: id(),
  procurementOrderId: uuid('procurement_order_id').notNull().references(() => procurementOrders.id, { onDelete: 'cascade' }),
  orderLineId: uuid('order_line_id').notNull().references(() => orderLines.id),
  supplierSku: text('supplier_sku').notNull(),
  qty: integer('qty').notNull(),
  unitCostKrw: integer('unit_cost_krw').notNull(),
  receivedQty: integer('received_qty').notNull().default(0), // 검수를 통과한 수량
  defectQty: integer('defect_qty').notNull().default(0),
  inspected: boolean('inspected').notNull().default(false),
}, (t) => [check('procurement_lines_qty', sql`${t.receivedQty} >= 0 and ${t.receivedQty} <= ${t.qty} and ${t.defectQty} >= 0`)]);

export const shipments = pgTable('shipments', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => customerOrders.id),
  carrier: text('carrier').notNull(),
  trackingNo: text('tracking_no').notNull(),
  status: text('status').notNull().default('shipped'), // 'shipped' | 'delivered'
  shippedAt: ts('shipped_at').notNull().defaultNow(),
  deliveredAt: ts('delivered_at'),
});

export const shipmentLines = pgTable('shipment_lines', {
  shipmentId: uuid('shipment_id').notNull().references(() => shipments.id, { onDelete: 'cascade' }),
  orderLineId: uuid('order_line_id').notNull().references(() => orderLines.id),
  qty: integer('qty').notNull(),
}, (t) => [primaryKey({ columns: [t.shipmentId, t.orderLineId] })]);

// ── 외부 콘텐츠 가져오기 (Studio › Import). 가져오기 → 초안 만들기 → 공개를 나눈다 — 공개는 사용자가 Studio에서 직접
export const importSource = pgEnum('import_source', ['instagram', 'files', 'flickr', 'rebrickable', 'url']);
// created(파일 기다림) → fetching(수집) → ready(고르기 · 묶기 · 검토) → processing(초안 만들기) → complete | partial | failed | cancelled
export const importStatus = pgEnum('import_status', ['created', 'fetching', 'ready', 'processing', 'complete', 'partial', 'failed', 'cancelled']);
/** AI 제안 작업 상태 (06-13 · 14 · 15) — at은 끝난 때(화면이 새 결과를 알아본다) */
export type ImportAiState = { step: 'classify' | 'organize'; status: 'running' | 'done' | 'failed'; at: string; error?: string | null; groups?: number; grouped?: number; unsure?: number };
/** 항목 하나의 AI 판단: lego가 null이면 확실하지 않음 */
export type ImportItemAi = { lego: boolean | null; confidence: number; stage: 'finished' | 'wip' | 'other' };
export type ImportStats = { ai?: ImportAiState; found?: number; fetchFailed?: number; duplicates?: number; projects?: number; posts?: number; images?: number; failed?: number; progress?: number; stage?: string; archives?: string[]; account?: string | null; tempCleared?: boolean;
  /** 검토(IMP-06)에서 고친 묶음의 원본 출처 — 묶음 id → 정리한 https 주소, null이면 뺐다. 없는 묶음은 기본값(첫 게시물 · 계정 주소) */
  sources?: Record<string, string | null> };

export const importJobs = pgTable('import_jobs', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  source: importSource('source').notNull(),
  title: text('title').notNull(),
  status: importStatus('status').notNull().default('created'),
  // 사용자가 마지막으로 머문 단계 — 이어서 하기
  step: text('step').notNull().default('select'), // 'select' | 'organize' | 'review'
  // 이 프로젝트에 더하려고 시작한 가져오기 (Project Editor › Import to this project)
  targetProjectId: uuid('target_project_id').references(() => projects.id, { onDelete: 'set null' }),
  stats: jsonb('stats').$type<ImportStats>().notNull().default({}),
  error: text('error'),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  completedAt: ts('completed_at'),
}, (t) => [index('import_jobs_user_idx').on(t.userId, t.createdAt)]);

/** 가져온 글 · 사진의 원래 출처 — postedAt은 원래 올린 날짜(ISO), Lefa 날짜가 아니다 */
export type ImportOrigin = { provider: 'instagram' | 'files' | 'flickr' | 'rebrickable' | 'url'; externalId: string; url: string | null; postedAt: string | null; account: string | null };
export type ImportMedia = { key: string; mime: string; width: number | null; height: number | null; bytes: number; durationS?: number | null };
// 'cover'는 예전 작업에만 남아 있다 (표지는 묶음의 coverKey로 고른다) · 'post'는 항목 하나가 프로젝트의 게시물 초안도 된다
export const importItemRole = pgEnum('import_item_role', ['cover', 'gallery', 'build_log', 'post']);

/** 외부 게시물(또는 올린 사진) 하나 — 가져오기의 원본 단위 */
// 가져온 적 있는 원본 (사람마다 외부 ID · 파일 해시) — 가져오기 기록을 지워도 다음에 중복으로 알아본다 (06-11)
export const importSeen = pgTable('import_seen', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  externalId: text('external_id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.externalId] })]);

export const importItems = pgTable('import_items', {
  id: id(),
  jobId: uuid('job_id').notNull().references(() => importJobs.id, { onDelete: 'cascade' }),
  // 같은 원본을 두 번 가져오지 않게 (사용자 단위로 비교)
  externalId: text('external_id').notNull(),
  caption: text('caption').notNull().default(''),
  takenAt: ts('taken_at'),
  sourceUrl: text('source_url'),
  // 압축에서 꺼낸 임시 파일 (storage key)
  media: jsonb('media').$type<ImportMedia[]>().notNull().default([]),
  folder: text('folder'), // 폴더째 올린 사진은 폴더 이름으로 미리 묶는다
  selected: boolean('selected').notNull().default(true),
  ai: jsonb('ai').$type<ImportItemAi>(),
  groupId: uuid('group_id'),
  role: importItemRole('role').notNull().default('gallery'),
  // 제작 기록으로 쓰는 게시물의 사진을 프로젝트 갤러리에도 넣는가 (role이 build_log일 때만 뜻이 있다)
  alsoGallery: boolean('also_gallery').notNull().default(true),
  // 표지 · 갤러리 게시물도 제작 기록 글에 함께 넣는가 (표지로 정해도 제작 기록이 될 수 있다)
  alsoBuildLog: boolean('also_build_log').notNull().default(false),
  position: integer('position').notNull().default(0),
  // 'ok' | 'failed' | 'imported'
  status: text('status').notNull().default('ok'),
  error: text('error'),
  // 만들어진 것 (게시물로 들어갔으면 postId)
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
}, (t) => [index('import_items_job_idx').on(t.jobId, t.position), index('import_items_external_idx').on(t.externalId)]);

/** 하나의 LEFA 작품(또는 게시물)이 될 묶음 */
export const importGroups = pgTable('import_groups', {
  id: id(),
  jobId: uuid('job_id').notNull().references(() => importJobs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  // 'project' 새 프로젝트 · 'post' 일반 게시물 · 'existing' 기존 프로젝트에 더하기
  mode: text('mode').notNull().default('project'),
  // (안 쓴다 — 게시물은 이제 항목의 role 'post'로 만든다. 예전 작업의 열만 남겨 둔다)
  postEach: boolean('post_each').notNull().default(true),
  targetProjectId: uuid('target_project_id').references(() => projects.id, { onDelete: 'set null' }),
  coverKey: text('cover_key'),
  suggested: boolean('suggested').notNull().default(false),
  // AI가 제안한 묶음 (제목 · 태그 · 역할도 AI)
  ai: boolean('ai').notNull().default(false),
  position: integer('position').notNull().default(0),
  // 'pending' | 'done' | 'failed'
  status: text('status').notNull().default('pending'),
  error: text('error'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
}, (t) => [index('import_groups_job_idx').on(t.jobId, t.position)]);

/** 유튜브 · 비메오는 공식 플레이어로 프로젝트 페이지에서 튼다 (영상은 복제하지 않는다) */
export type LinkEmbed = { kind: 'youtube' | 'vimeo'; id: string };
/** 프로젝트의 원본 출처 · 링크 — 공개 화면의 "Original sources" · "Videos" (06-18 · 06-22). url은 정규화한 주소 */
export const projectSources = pgTable('project_sources', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  provider: importSource('provider').notNull(),
  url: text('url'),
  label: text('label').notNull().default(''),
  // 링크 페이지의 제목 (og:title · <title> · oEmbed) — 없으면 빈 칸
  title: text('title').notNull().default(''),
  embed: jsonb('embed').$type<LinkEmbed>(),
  sharedAt: ts('shared_at'),
  createdAt: createdAt(),
}, (t) => [index('project_sources_project_idx').on(t.projectId), uniqueIndex('project_sources_url_idx').on(t.projectId, t.url).where(sql`${t.url} is not null`)]);

// ── parts ──
/** 09-06 Choose a Color: 색을 정할 수 없는 BOM 줄(본색 16 · 모르는 색 · BrickLink에 없는 색)에 사용자가 고른 색.
 *  사용자 + 버전 + 줄(부품 · 원래 색)마다 하나. 원본 모델과 BOM은 건드리지 않는다 — 비교 · 내보내기 · Wanted List를 만들 때만 이 색으로 바꿔 본다 */
export const bomColorChoices = pgTable('bom_color_choices', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').notNull().references(() => revisions.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),         // BOM 줄의 부품 번호(소문자)
  color: integer('color').notNull(),    // BOM 줄의 원래 LDraw 색 코드
  chosenColor: integer('chosen_color').notNull(), // 사용자가 고른 LDraw 색 코드
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.revisionId, t.part, t.color] })]);

// ── build ──
// 조립 진행 (10-02): 사람 × 버전마다 지금 단계. 버전이 다르면 진행도 다르다 — v1의 진행은 v2에 쓰이지 않는다. total은 저장할 때의 단계 수 (다른 버전의 패키지를 읽지 않고 "3 of 8"을 말하려고)
export const buildProgress = pgTable('build_progress', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').notNull().references(() => revisions.id, { onDelete: 'cascade' }),
  step: integer('step').notNull().default(1),
  total: integer('total').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.revisionId] }), index('build_progress_user_idx').on(t.userId, t.updatedAt)]);

// 단계 이미지 (10-04): 만든 사람이 버전의 단계마다 붙이는 그림 (선택). step은 모델의 단계 번호(parts.json의 instance.step). 없으면 3D 단계가 그대로 보인다
export const revisionStepImages = pgTable('revision_step_images', {
  revisionId: uuid('revision_id').notNull().references(() => revisions.id, { onDelete: 'cascade' }),
  step: integer('step').notNull(),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.revisionId, t.step] })]);

// ── plan ── 구매 계획 (09-07~11): 사용자의 줄 편집 · 대체 부품 승인. 원래 Wanted List 줄 · 크리에이터의 BOM은 바꾸지 않는다
export const wantedLineEdits = pgTable('wanted_line_edits', {
  listId: uuid('list_id').notNull().references(() => wantedLists.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  excluded: boolean('excluded').notNull().default(false),
  // 계획에 쓸 수량 (null이면 아직 받지 않은 만큼 그대로)
  qty: integer('qty'),
  // 줄마다 조건 (null이면 계획의 기본)
  condition: text('condition').$type<'new' | 'used' | 'any'>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.listId, t.part, t.color] })]);

// 승인한 대체 부품: 줄(+보이는/안 보이는 자리)마다 하나. altId는 계획이 낸 제안의 번호(품목:색). D38 S3: kind 'condition'은 보이는 자리를 중고로(altId 'used'), altId가 'keep:…'이면 "원본 유지"로 내려 둔 제안이다 (승인이 아니다)
export const wantedSubstitutions = pgTable('wanted_substitutions', {
  listId: uuid('list_id').notNull().references(() => wantedLists.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  hidden: boolean('hidden').notNull().default(false),
  altId: text('alt_id').notNull(),
  kind: text('kind').$type<'mould' | 'alias' | 'colour' | 'condition'>().notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.listId, t.part, t.color, t.hidden] }), index('wanted_substitutions_owner_idx').on(t.ownerId)]);

// ── guide ──
// 설명서 PDF는 모델의 한 버전(revision)을 위해 만든 것이다 (10-06). 프로젝트에 하나가 아니라 버전마다 하나 — 다른 버전의 PDF를 말없이 내주지 않는다.
// media_id는 고치는 쪽(Studio), published_media_id는 남에게 보이는 쪽 ("Publish changes"가 옮긴다 — 사진 · 표지와 같은 규칙).
// retired_at: 만든 사람이 이 버전의 PDF를 내렸다 — 바로 남에게 안 보이고 내려받을 수도 없다. revision_id가 없으면 모델이 없는 프로젝트의 PDF
export const instructionPdfs = pgTable('instruction_pdfs', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
  publishedMediaId: uuid('published_media_id').references(() => media.id, { onDelete: 'set null' }),
  retiredAt: timestamp('retired_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('instruction_pdfs_revision_key').on(t.projectId, t.revisionId).where(sql`${t.revisionId} is not null`),
  uniqueIndex('instruction_pdfs_unversioned_key').on(t.projectId).where(sql`${t.revisionId} is null`),
]);

// 설명서 오류 신고 (10-07): 어느 버전의 어디(단계 · PDF 쪽)가 문제인지와 처리 상태를 남긴다. 운영 신고(reports)와 달리 만든 사람에게 간다
export const instructionReportKind = pgEnum('instruction_report_kind', ['wrong_part', 'missing_step', 'wrong_color', 'unclear', 'other']);
export const instructionReportStatus = pgEnum('instruction_report_status', ['open', 'acknowledged', 'fixed', 'declined']);
export const instructionReports = pgTable('instruction_reports', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'cascade' }),
  reporterId: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: instructionReportKind('kind').notNull(),
  // 3D 단계 번호 · PDF 쪽 번호 (둘 다 없을 수 있다 — 설명서 전체에 대한 말)
  step: integer('step'),
  pdfPage: integer('pdf_page'),
  // 신고한 때의 PDF (쪽 번호가 그 파일 기준이다)
  pdfMediaId: uuid('pdf_media_id').references(() => media.id, { onDelete: 'set null' }),
  body: text('body').notNull().default(''),
  status: instructionReportStatus('status').notNull().default('open'),
  // 만든 사람이 남기는 말 — 신고한 사람이 본다
  creatorNote: text('creator_note').notNull().default(''),
  handledAt: timestamp('handled_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('instruction_reports_project_idx').on(t.projectId, t.status, t.createdAt), index('instruction_reports_reporter_idx').on(t.reporterId, t.createdAt)]);

// 완성 기록 "I built this" (10-08): 만든 사람의 원작과 따로. 한 사람이 프로젝트에 하나, 공개 여부는 쓴 사람이 고른다. 숨김 · 정지는 댓글과 같은 규칙 (hidden_at · moderation)
export const buildRecords = pgTable('build_records', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  review: text('review').notNull().default(''),
  isPublic: boolean('is_public').notNull().default(false),
  // 만든 사람에게 알린 시각 (공개가 될 때 한 번만)
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  moderation: jsonb('moderation').$type<Moderation>(),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('build_records_project_user_key').on(t.projectId, t.userId), index('build_records_public_idx').on(t.projectId, t.isPublic, t.createdAt)]);
export const buildRecordMedia = pgTable('build_record_media', {
  recordId: uuid('record_id').notNull().references(() => buildRecords.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
}, (t) => [primaryKey({ columns: [t.recordId, t.mediaId] })]);

// ── 분석 이벤트 (S0): 자체 수집, 제3자 도구 없음. IP · 브라우저 정보는 저장하지 않는다 — visitor는 그날의 소금으로 만든 해시라 날을 넘어 이어지지 않는다 (page_views와 같은 방식)
// 종류 목록은 여기 한 곳(DB 제약도 이 목록에서 만든다). 새 종류를 넣으려면 이 목록과 마이그레이션(제약 교체)이 함께 바뀐다
export const ANALYTICS_EVENT_KINDS = [
  'landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded',
  'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view',
  'post_view', 'parts_viewed', // S3 · Analytics: 게시물을 연 방문자, 작품의 Parts 탭을 연 방문자 (둘 다 하루 한 사람 한 번)
  'invite_opened', // S3 · FND-06: 초대 링크(/i/:code)를 연 방문자 — 링크(link_id)마다 하루 한 사람 한 번
  // Media Lab 퍼널 (0059 · PRD 6 · E-01 ~ 08 · E-15): 창작자 본인이 한 일 — 서버가 일이 끝난 자리에서, 브라우저에만 있는 것(열기 · 다시 열기 · 미리보기 재생 · 들어온 곳)만 브라우저가.
  // media_rendered는 예전 이름 (0059부터 서버는 render_succeeded를 남긴다 — 지난 행은 그대로, 퍼널이 둘을 같이 센다)
  'media_opened', 'media_entry_clicked', 'media_project_created', 'asset_imported', 'template_applied', 'preview_played',
  'render_requested', 'render_succeeded', 'render_failed', 'project_reopened', 'media_project_archived',
  // Photo Mode (0066 · PRD 6): 창작자 본인이 한 일 — 서버가 일이 끝난 자리에서(result_saved · photo_applied), 브라우저에만 있는 것(나머지 여섯)은 브라우저가. 작품 id만 대상으로, 작품명 · 이미지 내용은 남기지 않는다
  'photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'result_saved', 'photo_applied', 'photo_downloaded', 'photo_failed',
  // Photo Mode → Media Lab 이미지 (0067 · D30): 촬영한 사진으로 이미지 프로젝트를 만들었다 / 편집기에서 다시 촬영해 바꿨다. 서버가 일이 끝난 자리에서 남긴다. 작품 id만 대상으로, 이미지 · 제목 · 작품명은 남기지 않는다
  'photo_to_medialab', 'photo_reshoot_from_editor',
  // Media Lab 제작 흐름 (0074 · PRD v3.1 6절 CBT): 익명 세션 · 자료 종류 · 형식 · 경과 시간 · 오류 코드만 — 계정(owner_id) · 대상 · 파일명 · 설명 원문은 남기지 않는다
  'assets_selected', 'preview_ready', 'point_added', 'format_copied', 'export_finished', 'export_failed', 'publish_confirmed',
  // CBT → OBT (0080): 승인된 작품을 연 방문자 · 대기 신청 창을 연 방문자(둘 다 하루 한 번), 신청이 새로 생김 · 철회됨. 이메일 · 토큰 · 전체 주소는 남기지 않는다
  'public_work_view', 'waitlist_open', 'waitlist_created', 'waitlist_cancelled',
] as const;
/** 제작 흐름 이벤트 (0074): material · format · elapsed_ms는 이 종류만 채운다 */
export const MEDIA_FLOW_EVENT_KINDS = ['assets_selected', 'preview_ready', 'point_added', 'format_copied', 'export_finished', 'export_failed', 'publish_confirmed'] as const satisfies readonly (typeof ANALYTICS_EVENT_KINDS)[number][];
/** 자료 종류 (media_projects.source_kind와 같다) */
export const ANALYTICS_MATERIALS = ['work', 'upload', 'photos', 'sample'] as const;
export type AnalyticsMaterial = (typeof ANALYTICS_MATERIALS)[number];
export const ANALYTICS_FORMATS = ['video', 'photo', 'card-news', 'web-tour'] as const;
export type AnalyticsFormat = (typeof ANALYTICS_FORMATS)[number];
/** Media Lab에서 창작자 본인이 한 일 (내 데이터 내보내기의 mediaLabActivity) */
export const MEDIA_LAB_EVENT_KINDS = ['media_rendered', 'media_downloaded', 'media_opened', 'media_entry_clicked', 'media_project_created', 'asset_imported', 'template_applied', 'preview_played',
  'render_requested', 'render_succeeded', 'render_failed', 'project_reopened', 'media_project_archived'] as const satisfies readonly (typeof ANALYTICS_EVENT_KINDS)[number][];
/** Photo Mode에서 창작자 본인이 한 일 (내 데이터 내려받기의 photoActivity · 계정 지우기) */
export const PHOTO_EVENT_KINDS = ['photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'result_saved', 'photo_applied', 'photo_downloaded', 'photo_failed', 'photo_to_medialab', 'photo_reshoot_from_editor'] as const satisfies readonly (typeof ANALYTICS_EVENT_KINDS)[number][];
/** 한 사람이 같은 대상을 그날 한 번만 남기는 종류 (조회류). 아래 유일 인덱스와 마이그레이션 0049 · 0051이 이 목록을 쓴다 */
export const ANALYTICS_DAILY_ONCE_KINDS = ['landing_view', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened', 'media_opened', 'preview_played', 'project_reopened', 'public_work_view', 'waitlist_open'] as const;
export type AnalyticsEventKind = (typeof ANALYTICS_EVENT_KINDS)[number];
/** media_project: Media Lab v2 프로젝트 (media_projects.id — 0059, 대상 종류는 DB 제약이 없다) */
export const ANALYTICS_TARGET_KINDS = ['project', 'post', 'profile', 'media_project'] as const;
/** 렌더 이벤트의 기기 · 브라우저 묶음 (0059 · N-13): 기기 3 × 브라우저 6 — 브라우저 정보 원문 · 버전은 남기지 않는다 */
export const ANALYTICS_DEVICES = ['desktop', 'phone', 'tablet'] as const;
export const ANALYTICS_BROWSERS = ['chrome', 'safari', 'firefox', 'edge', 'samsung', 'other'] as const;
export const ANALYTICS_CLIENTS = ANALYTICS_DEVICES.flatMap((d) => ANALYTICS_BROWSERS.map((b) => `${d}-${b}` as const));
export type AnalyticsClient = (typeof ANALYTICS_CLIENTS)[number];
export type AnalyticsTargetKind = (typeof ANALYTICS_TARGET_KINDS)[number];
export const analyticsEvents = pgTable('analytics_events', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  kind: text('kind').$type<AnalyticsEventKind>().notNull(),
  targetKind: text('target_kind').$type<AnalyticsTargetKind>(),
  targetId: uuid('target_id'), // 지워진 대상에도 숫자는 남도록 FK 없음
  // 이 이벤트가 누구의 것에 관한 것인지 (창작자). 계정을 지우면 함께 지운다
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // UTC YYYY-MM-DD
  visitor: text('visitor'), // 그날의 소금으로 만든 익명 해시 (서버가 직접 남기는 이벤트는 없을 수 있다)
  source: text('source'), // 정리한 유입처: utm_source > referrer 호스트 > 'direct'. null = 알 수 없음(미확인 유입)
  medium: text('medium'),
  campaign: text('campaign'),
  country: text('country'), // ISO-2 (CF-IPCountry), 모르면 null
  detail: text('detail'), // 짧은 보충: 외부 링크는 도착지 호스트, 공유는 방법, 내보내기는 형식
  // 작품 외부 링크를 누른 것이면 그 링크 (S3 · 링크별 · 기간별 클릭), invite_opened면 그 초대 링크(invite_links.id). 링크를 지워도 숫자는 남도록 FK 없음 — external_links.clicks는 누적 그대로
  linkId: uuid('link_id'), // 렌더 이벤트(render_*)면 그 작업(media_jobs.id, 0059) — 걸린 시간을 읽는다
  client: text('client').$type<AnalyticsClient>(), // 렌더 · 미리보기 이벤트의 기기 · 브라우저 묶음 (0059, ANALYTICS_CLIENTS). 그 밖은 null
  material: text('material').$type<AnalyticsMaterial>(), // 제작 흐름 이벤트(0074)만
  format: text('format').$type<AnalyticsFormat>(),
  elapsedMs: integer('elapsed_ms'),
  content: text('content'), // utm_content (0080)
  createdAt: createdAt(),
}, (t) => [
  check('analytics_events_material_check', sql`${t.material} is null or ${t.material} in (${sql.raw(ANALYTICS_MATERIALS.map((k) => `'${k}'`).join(', '))})`),
  check('analytics_events_format_check', sql`${t.format} is null or ${t.format} in (${sql.raw(ANALYTICS_FORMATS.map((k) => `'${k}'`).join(', '))})`),
  check('analytics_events_elapsed_check', sql`${t.elapsedMs} is null or ${t.elapsedMs} >= 0`),
  check('analytics_events_client_check', sql`${t.client} is null or ${t.client} in (${sql.raw(ANALYTICS_CLIENTS.map((k) => `'${k}'`).join(', '))})`),
  check('analytics_events_kind_check', sql`${t.kind} in (${sql.raw(ANALYTICS_EVENT_KINDS.map((k) => `'${k}'`).join(', '))})`),
  index('analytics_events_owner_day_idx').on(t.ownerId, t.day, t.kind),
  index('analytics_events_kind_day_idx').on(t.kind, t.day),
  index('analytics_events_target_idx').on(t.targetKind, t.targetId, t.day),
  // 조회류는 한 사람이 그날 한 번 (page_views의 기본키와 같은 뜻). visitor가 없으면 거르지 않는다. 초대 링크는 링크마다 (0051에서 link_id를 더했다 — 다른 종류는 link_id가 없어 그대로)
  uniqueIndex('analytics_events_daily_once_idx').on(t.kind, t.day, t.visitor, sql`coalesce(${t.targetId}, '00000000-0000-0000-0000-000000000000'::uuid)`, sql`coalesce(${t.linkId}, '00000000-0000-0000-0000-000000000000'::uuid)`)
    .where(sql`${t.kind} in (${sql.raw(ANALYTICS_DAILY_ONCE_KINDS.map((k) => `'${k}'`).join(', '))}) and ${t.visitor} is not null`),
]);

// ── 외부 링크 (S1 · EXT-01 ~ 07): 작품을 받거나 살 수 있는 다른 곳 (Rebrickable · Gumroad …). 판매는 LEFA 밖에서 — 우리는 링크만 건다.
// 누르면 /out/:id를 거쳐 세고(clicks · analytics_events) 넘긴다. 주소 규칙은 apps/api/src/lib/link-policy.ts 한 곳
export const EXTERNAL_LINK_KINDS = ['free', 'paid', 'other'] as const; // 무료 받기 · 유료 · 그 밖 (팔지 않음)
export type ExternalLinkKind = (typeof EXTERNAL_LINK_KINDS)[number];
export const EXTERNAL_LINK_SALE_STATUSES = ['available', 'sold_out', 'not_for_sale'] as const;
export type ExternalLinkSaleStatus = (typeof EXTERNAL_LINK_SALE_STATUSES)[number];
export const externalLinks = pgTable('external_links', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<ExternalLinkKind>().notNull(),
  label: text('label').notNull(), // 창작자가 붙인 이름 (Gumroad · Rebrickable …)
  url: text('url').notNull(), // 정리한 https 주소
  saleStatus: text('sale_status').$type<ExternalLinkSaleStatus>().notNull().default('available'),
  position: integer('position').notNull().default(0),
  // 사람이 누른 횟수 (봇 · 주인 본인 제외 — recordEvent가 남긴 것만 센다)
  clicks: integer('clicks').notNull().default(0),
  // 운영자가 숨겼으면 (EXT-07): 공개 페이지 · /out에서 빠진다. 주인은 Studio에서 사유를 본다
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  moderation: jsonb('moderation').$type<Moderation>(),
  createdAt: createdAt(),
}, (t) => [
  check('external_links_kind_check', sql`${t.kind} in (${sql.raw(EXTERNAL_LINK_KINDS.map((k) => `'${k}'`).join(', '))})`),
  check('external_links_sale_status_check', sql`${t.saleStatus} in (${sql.raw(EXTERNAL_LINK_SALE_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  index('external_links_project_idx').on(t.projectId, t.position),
]);

// ── Founding Creators · 혜택 · 피드백 (S2 · FND-01 ~ 05). 숫자(한도 · 기간 · 자리 수)는 여기 말고 apps/api/src/lib/founding-config.ts 한 곳
// 신청 (FND-02): received → approved · rejected · duplicate, 또는 신청한 사람이 withdrawn. 한 계정에 열린(received) 신청은 하나
export const CREATOR_APPLICATION_STATUSES = ['received', 'approved', 'rejected', 'duplicate', 'withdrawn'] as const;
export type CreatorApplicationStatus = (typeof CREATOR_APPLICATION_STATUSES)[number];
export const creatorApplications = pgTable('creator_applications', {
  id: id(),
  // 화면에 보이는 번호 (A-0142)
  number: integer('number').notNull().generatedAlwaysAsIdentity(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  round: integer('round').notNull(),
  status: text('status').$type<CreatorApplicationStatus>().notNull().default('received'),
  builds: text('builds').array().notNull().default(sql`'{}'::text[]`), // 만드는 것 (분류 이름)
  links: text('links').array().notNull().default(sql`'{}'::text[]`), // https 주소, 정리한 것
  workIds: uuid('work_ids').array().notNull().default(sql`'{}'::uuid[]`), // 보여 줄 Lefa 작품
  message: text('message').notNull().default(''),
  ownBuilds: boolean('own_builds').notNull().default(false),
  emailNews: boolean('email_news').notNull().default(false),
  assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  reason: text('reason'), // 반려 · 중복 사유 코드 (기록용 — 신청한 사람에게는 보이지 않는다)
  messageToApplicant: text('message_to_applicant'), // 알림 · 메일 · 신청 화면에 그대로
  applyAgainAfter: timestamp('apply_again_after', { withTimezone: true }), // 반려된 사람이 이 날부터 다시 신청한다
  duplicateOf: uuid('duplicate_of'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('creator_applications_status_check', sql`${t.status} in (${sql.raw(CREATOR_APPLICATION_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  uniqueIndex('creator_applications_number_key').on(t.number),
  index('creator_applications_user_idx').on(t.userId, t.createdAt),
  index('creator_applications_status_idx').on(t.status, t.createdAt),
  // 한 계정에 열린 신청은 하나 (동시에 두 번 눌러도)
  uniqueIndex('creator_applications_open_key').on(t.userId).where(sql`${t.status} = 'received'`),
]);

// 라운드 (FND-01): 자리 수는 설정에서, 닫은 때만 여기. 다음 라운드 알림을 바라는 사람은 founding_watchers
export const foundingRounds = pgTable('founding_rounds', {
  round: integer('round').primaryKey(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
});
export const foundingWatchers = pgTable('founding_watchers', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
});

// 혜택 (FND-04): 계정마다 종류 하나의 한도 · 기간. 살아 있는 것(시작했고 · 끝나지 않았고 · 거두지 않은 것)이 그 종류의 무료 한도를 대신한다 — 더하지 않는다.
// 계산은 apps/api/src/lib/entitlements.ts 한 곳. founding_badge는 세지 않는 혜택 (limit · period 없음) — 살아 있으면 배지가 보인다
// invite_links (S3 · FND-06): 한 번에 돌릴 수 있는 초대 링크 수 — 기간이 아니라 "지금 켜 둔 것"을 센다 (lib/invites)
export const ENTITLEMENT_KINDS = ['media_video_monthly', 'media_image_monthly', 'founding_badge', 'invite_links'] as const;
export type EntitlementKind = (typeof ENTITLEMENT_KINDS)[number];
export const ENTITLEMENT_SOURCES = ['free', 'founding', 'grant'] as const;
export type EntitlementSource = (typeof ENTITLEMENT_SOURCES)[number];
export const entitlements = pgTable('entitlements', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<EntitlementKind>().notNull(),
  limit: integer('limit'), // 기간 안에 쓸 수 있는 수 (세지 않는 것은 null)
  period: text('period').$type<'month' | 'once'>(), // month: 달마다 (UTC 1일), once: 시작 ~ 끝 동안 한 번
  source: text('source').$type<EntitlementSource>().notNull(),
  applicationId: uuid('application_id').references(() => creatorApplications.id, { onDelete: 'set null' }),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
  endsAt: timestamp('ends_at', { withTimezone: true }), // 없으면 끝나지 않는다
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
  revokeReason: text('revoke_reason'), // 기록용 사유 코드
  revokeMessage: text('revoke_message'), // 주인에게 보이는 말
  note: text('note').notNull().default(''), // 준 까닭 (Ops가 적는다)
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  check('entitlements_kind_check', sql`${t.kind} in (${sql.raw(ENTITLEMENT_KINDS.map((k) => `'${k}'`).join(', '))})`),
  check('entitlements_source_check', sql`${t.source} in (${sql.raw(ENTITLEMENT_SOURCES.map((k) => `'${k}'`).join(', '))})`),
  check('entitlements_period_check', sql`${t.period} is null or ${t.period} in ('month', 'once')`),
  check('entitlements_limit_check', sql`${t.limit} is null or ${t.limit} >= 0`),
  index('entitlements_user_kind_idx').on(t.userId, t.kind),
  index('entitlements_created_idx').on(t.createdAt),
]);

// Settings › Help › Send feedback (FND-05): 창작자가 Lefa에 보내는 의견. 답장을 약속하지 않는다 — 상태는 sent · read 뿐
export const CREATOR_FEEDBACK_KINDS = ['idea', 'broken', 'missing', 'other'] as const;
export type CreatorFeedbackKind = (typeof CREATOR_FEEDBACK_KINDS)[number];
export const creatorFeedback = pgTable('creator_feedback', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<CreatorFeedbackKind>().notNull(),
  message: text('message').notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  screenshotMediaId: uuid('screenshot_media_id').references(() => media.id, { onDelete: 'set null' }),
  mayEmail: boolean('may_email').notNull().default(false),
  status: text('status').$type<'sent' | 'read'>().notNull().default('sent'),
  readBy: uuid('read_by').references(() => users.id, { onDelete: 'set null' }),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  check('creator_feedback_kind_check', sql`${t.kind} in (${sql.raw(CREATOR_FEEDBACK_KINDS.map((k) => `'${k}'`).join(', '))})`),
  check('creator_feedback_status_check', sql`${t.status} in ('sent', 'read')`),
  index('creator_feedback_user_idx').on(t.userId, t.createdAt),
  index('creator_feedback_status_idx').on(t.status, t.createdAt),
]);

// ── 피드백 (CBT와 정식 출시 뒤 모두): 사용자가 보낸 것, 운영자의 답변 · 상태. 사용자는 자기 것만 본다. 규칙은 apps/api/src/lib/user-feedback.ts
// 값 목록은 user-feedback-config(웹 · API 공용) — DB는 text + check
export const feedbacks = pgTable('feedbacks', {
  id: id(),
  // null = 로그인하지 않고 보낸 것. 아무도 '내 것'으로 열 수 없고 운영자만 본다
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  category: text('category').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  // 선택 칸: 기대한 결과 · 실제 결과 · 재현 경로
  expected: text('expected').notNull().default(''),
  actual: text('actual').notNull().default(''),
  steps: text('steps').notNull().default(''),
  status: text('status').notNull().default('received'),
  priority: text('priority').notNull().default('normal'),
  context: jsonb('context').$type<Record<string, unknown>>().notNull().default({}),
  // 같은 작성 내용을 다시 보내도 한 건 (실패 뒤 재시도 · 두 번 누르기)
  clientKey: uuid('client_key'),
  // 마지막으로 말한 쪽 — 운영 목록의 '새 답' 표시
  lastActor: text('last_actor').$type<'user' | 'staff'>().notNull().default('user'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('feedbacks_type_check', sql`${t.type} in ('bug', 'usability', 'feature', 'media', 'quality', 'expression', 'security', 'other')`),
  check('feedbacks_status_check', sql`${t.status} in ('received', 'reviewing', 'in_progress', 'done', 'deferred', 'declined')`),
  check('feedbacks_priority_check', sql`${t.priority} in ('low', 'normal', 'high', 'urgent')`),
  uniqueIndex('feedbacks_client_key_idx').on(t.userId, t.clientKey),
  // user_id가 null이면 위 색인은 겹침을 막지 못한다
  uniqueIndex('feedbacks_anon_client_key_idx').on(t.clientKey).where(sql`${t.userId} is null`),
  index('feedbacks_user_idx').on(t.userId, t.createdAt),
  index('feedbacks_status_idx').on(t.status, t.updatedAt),
]);
export const feedbackComments = pgTable('feedback_comments', {
  id: id(),
  feedbackId: uuid('feedback_id').notNull().references(() => feedbacks.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  content: text('content').notNull(),
  kind: text('kind').notNull().default('comment'),
  staff: boolean('staff').notNull().default(false),
  isInternal: boolean('is_internal').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index('feedback_comments_idx').on(t.feedbackId, t.createdAt)]);
export const feedbackAttachments = pgTable('feedback_attachments', {
  id: id(),
  feedbackId: uuid('feedback_id').notNull().references(() => feedbacks.id, { onDelete: 'cascade' }),
  commentId: uuid('comment_id').references(() => feedbackComments.id, { onDelete: 'cascade' }),
  uploaderId: uuid('uploader_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  filePath: text('file_path').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  createdAt: createdAt(),
}, (t) => [index('feedback_attachments_idx').on(t.feedbackId)]);
export const feedbackReferences = pgTable('feedback_references', {
  id: id(),
  feedbackId: uuid('feedback_id').notNull().references(() => feedbacks.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
}, (t) => [index('feedback_references_idx').on(t.feedbackId)]);
export const feedbackStatusHistory = pgTable('feedback_status_history', {
  id: id(),
  feedbackId: uuid('feedback_id').notNull().references(() => feedbacks.id, { onDelete: 'cascade' }),
  previousStatus: text('previous_status').notNull(),
  newStatus: text('new_status').notNull(),
  changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('feedback_status_history_idx').on(t.feedbackId, t.createdAt)]);

// ── Media Lab 작업 (S2 · MED-01 ~ 07): 브라우저가 이미지 · 회전 영상을 만들기 전에 서버에 자리를 잡고(한도 확인) 끝나면 알린다.
// 파일은 서버에 두지 않는다(만든 기기의 브라우저에만) — 이 표는 목록 · 이번 달 사용량 · 상태만. 한도 규칙은 apps/api/src/lib/media-jobs.ts
// 사용량에 세는 것: ready, 그리고 소식이 끊기지 않은 rendering. failed · cancelled · interrupted는 세지 않는다
export const MEDIA_JOB_STATUSES = ['rendering', 'ready', 'failed', 'cancelled', 'interrupted'] as const;
export type MediaJobStatus = (typeof MEDIA_JOB_STATUSES)[number];
export const mediaJobs = pgTable('media_jobs', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // 작품을 지워도 이번 달 사용량은 남는다
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  kind: text('kind').$type<'image' | 'video'>().notNull(),
  format: text('format').notNull(), // png · jpg · mp4 · webm (끝날 때 실제 형식으로)
  aspect: text('aspect').notNull(), // 1:1 · 4:5 · 9:16 · 16:9
  // 같은 설정으로 다시 만들기(Try again · Make another)에 쓰는 화면 설정: 배경 · 글자 · 카메라 · 속도 · 방향 · 크기
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').$type<MediaJobStatus>().notNull().default('rendering'),
  // 작업을 연 브라우저만 아는 값의 해시 — 끝 · 실패 · 진행 알림은 이것이 있어야 한다 (원문은 저장하지 않는다)
  tokenHash: text('token_hash').notNull(),
  progress: integer('progress').notNull().default(0), // 0 ~ 100
  error: text('error'),
  width: integer('width'),
  height: integer('height'),
  bytes: integer('bytes'),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  // Media Lab v2 프로젝트에서 시작한 작업 (0054) — 프로젝트를 지워도 이번 달 사용량은 남는다
  mediaProjectId: uuid('media_project_id').references((): AnyPgColumn => mediaProjects.id, { onDelete: 'set null' }),
  // Media Lab v2 내보내기가 그린 프로젝트 스냅샷 그대로 (0061 · API-08 · D-06) — Try again은 이것으로 다시 그린다 (프로젝트가 바뀌어도). 예전 작업 · 회전 영상은 null
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>(),
  // 위 스냅샷 JSON의 sha256 (같은 판인지 보기 · 로그용)
  snapshotHash: text('snapshot_hash'),
  createdAt: createdAt(),
}, (t) => [
  check('media_jobs_kind_check', sql`${t.kind} in ('image', 'video')`),
  check('media_jobs_status_check', sql`${t.status} in (${sql.raw(MEDIA_JOB_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  uniqueIndex('media_jobs_token_key').on(t.tokenHash),
  index('media_jobs_user_idx').on(t.userId, t.createdAt),
  index('media_jobs_media_project_idx').on(t.mediaProjectId),
]);

// ── Media Lab v2 프로젝트 (slice 1 · ML-002 · ML-005 · ML-028): 영상 · 이미지를 만드는 작업 단위. 작품(projects)과 따로 산다 — 비공개만(visibility 'private'),
// 작품에서 시작해도 작품 · 그 파일은 바꾸지 않고 "읽기 전용 복사본"으로 가리킨다: 모델은 그때의 버전을 고정(model_revision_id), 사진은 media를 가리킨다.
// 이름 바꾸기 · 작품 연결 같은 수정은 revision을 맞춰야 한다 (다르면 REVISION_CONFLICT — 덮어쓰지 않는다). 규칙은 apps/api/src/lib/media-projects.ts
export const MEDIA_PROJECT_STATUSES = ['draft', 'ready', 'archived'] as const;
export const MEDIA_PROJECT_SOURCES = ['work', 'upload', 'photos', 'sample'] as const;
export const MEDIA_PROJECT_ASPECTS = ['9:16', '16:9', '1:1', '4:5'] as const;
export const MEDIA_PROJECT_MODES = ['quick', 'advanced'] as const;
/** 프로젝트 종류 (0065): 이미지 = 정지 한 컷, 영상 = 나머지 전부 */
export const MEDIA_PROJECT_KINDS = ['image', 'video'] as const;
/** 촬영 사진에서 만든 이미지 프로젝트 (0067 · D30): rebuild = 같은 촬영 설정으로 3D 장면을 다시 그린다, backdrop = 촬영한 PNG를 배경 사진으로 쓴다. reason = backdrop으로 대체된 까닭 */
export const MEDIA_PHOTO_MODES = ['rebuild', 'backdrop'] as const;
export const MEDIA_PHOTO_REASONS = ['model_changed', 'unavailable', 'not_reproducible'] as const;
export const MEDIA_ENTRY_INTENTS = ['cover', 'gallery', 'promo'] as const;
export const MEDIA_ENTRY_ORIGINS = ['showcase', 'publish', 'media'] as const;
export type MediaProjectEntry = { intent: (typeof MEDIA_ENTRY_INTENTS)[number]; origin: (typeof MEDIA_ENTRY_ORIGINS)[number] };
export const mediaProjects = pgTable('media_projects', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  status: text('status').$type<(typeof MEDIA_PROJECT_STATUSES)[number]>().notNull().default('draft'),
  aspect: text('aspect').$type<(typeof MEDIA_PROJECT_ASPECTS)[number]>().notNull().default('9:16'),
  durationS: integer('duration_s').notNull().default(20),
  template: text('template').notNull().default('blank'), // 템플릿 slug (media-project-config의 TEMPLATES)
  sourceKind: text('source_kind').$type<(typeof MEDIA_PROJECT_SOURCES)[number]>().notNull(),
  // 연결한 내 작품 (선택). 작품을 지우면 연결만 풀린다
  workId: uuid('work_id').references(() => projects.id, { onDelete: 'set null' }),
  // 고정한 모델 버전 ("locked") — 작품에 새 버전이 와도 이 프로젝트는 이 버전을 쓴다
  modelRevisionId: uuid('model_revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  visibility: text('visibility').$type<'private'>().notNull().default('private'),
  revision: integer('revision').notNull().default(1),
  // 편집기가 저장한 장면 그래프 (media-scene ProjectSnapshot, 0055). null이면 아직 편집 전 — 템플릿으로 처음 모습을 만든다. 저장은 revision을 맞춰야 한다
  snapshot: jsonb('snapshot').$type<unknown>(),
  // 이 프로젝트를 여는 편집기 (0056): 새 프로젝트 마법사가 정하고(템플릿 → quick, 빈 프로젝트 → advanced), 편집기를 열 때마다 그것으로. null = 예전 프로젝트 (템플릿 규칙)
  mode: text('mode').$type<(typeof MEDIA_PROJECT_MODES)[number]>(),
  // 프로젝트 종류 (0065 · 이미지 모드): 만들 때 마법사 첫 단계에서 정하고 바꾸지 않는다. 기존 행은 모두 video
  kind: text('kind').$type<(typeof MEDIA_PROJECT_KINDS)[number]>().notNull().default('video'),
  // 새 프로젝트 마법사에서 고른 브랜드 프리셋 (0062, media-scene brand-data AppliedBrand) — 그때의 값 그대로. 처음 모습(initialSnapshot)이 입힌다. null = 고르지 않음
  brand: jsonb('brand').$type<unknown>(),
  // 작품에서 들어온 길 (0064 · Studio IA v2): 무엇을 만들러 왔나(intent) · 어느 탭에서 왔나(origin). 버전 비교는 model_revision_id로 한다. null = 작품 밖에서 시작
  entry: jsonb('entry').$type<MediaProjectEntry>(),
  // 촬영 사진에서 만든 이미지 (0067 · D30): 어느 촬영 결과(photo_results)에서 왔나 · 어떻게 시작했나 · 왜 backdrop인가 · 만들기 요청 id(멱등 키, 주인마다 유일).
  // 촬영 설정(ShotSnapshot)은 복사하지 않고 photo_results에서 읽는다. 결과를 지우면(작품을 지울 때) 연결만 풀린다 — 쓰는 동안은 deletePhotoResult가 IN_USE로 막는다
  photoResultId: uuid('photo_result_id').references(() => photoResults.id, { onDelete: 'set null' }),
  photoMode: text('photo_mode').$type<(typeof MEDIA_PHOTO_MODES)[number]>(),
  photoReason: text('photo_reason').$type<(typeof MEDIA_PHOTO_REASONS)[number]>(),
  photoRequestId: text('photo_request_id'),
  // "다른 형식 만들기" (0072 · Media Lab v3.1 R02): 어느 작업의 어느 저장 버전에서 관람 포인트를 복사했나 · 만들기 요청 id(멱등 키, 주인마다 유일). 원본을 지우면 연결만 풀린다
  sourceProjectId: uuid('source_project_id').references((): AnyPgColumn => mediaProjects.id, { onDelete: 'set null' }),
  sourceRevision: integer('source_revision'),
  sourceRequestId: text('source_request_id'),
  // 0075 (v3.1 R04): 새 작업은 효과음을 끈 채 시작한다. 0075 전에 만든 작업은 false (저장한 적이 없어도 템플릿 그대로)
  quietStart: boolean('quiet_start').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('media_projects_photo_check', sql`(${t.photoMode} is null or ${t.photoMode} in (${sql.raw(MEDIA_PHOTO_MODES.map((k) => `'${k}'`).join(', '))})) and (${t.photoReason} is null or ${t.photoReason} in (${sql.raw(MEDIA_PHOTO_REASONS.map((k) => `'${k}'`).join(', '))}))`),
  uniqueIndex('media_projects_photo_request_key').on(t.ownerId, t.photoRequestId).where(sql`${t.photoRequestId} is not null`),
  index('media_projects_photo_result_idx').on(t.photoResultId),
  uniqueIndex('media_projects_source_request_key').on(t.ownerId, t.sourceRequestId).where(sql`${t.sourceRequestId} is not null`),
  index('media_projects_source_project_idx').on(t.sourceProjectId),
  check('media_projects_status_check', sql`${t.status} in (${sql.raw(MEDIA_PROJECT_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  check('media_projects_source_check', sql`${t.sourceKind} in (${sql.raw(MEDIA_PROJECT_SOURCES.map((k) => `'${k}'`).join(', '))})`),
  check('media_projects_aspect_check', sql`${t.aspect} in (${sql.raw(MEDIA_PROJECT_ASPECTS.map((k) => `'${k}'`).join(', '))})`),
  check('media_projects_visibility_check', sql`${t.visibility} = 'private'`),
  check('media_projects_duration_check', sql`${t.durationS} between 1 and 600`),
  check('media_projects_mode_check', sql`${t.mode} is null or ${t.mode} in (${sql.raw(MEDIA_PROJECT_MODES.map((k) => `'${k}'`).join(', '))})`),
  check('media_projects_kind_check', sql`${t.kind} in (${sql.raw(MEDIA_PROJECT_KINDS.map((k) => `'${k}'`).join(', '))})`),
  index('media_projects_owner_idx').on(t.ownerId, t.updatedAt),
  index('media_projects_work_idx').on(t.workId),
]);

// 프로젝트의 파일: 모델(고정한 버전) · 사진 · 동영상 · 음원. 올린 파일은 media 행을 가리킨다 (meta.uploaded = 이 프로젝트에 올린 것 — 마지막 프로젝트를 지우면 파일도 지운다)
export const MEDIA_ASSET_KINDS = ['model', 'image', 'video', 'audio'] as const;
export const MEDIA_ASSET_STATUSES = ['pending', 'ready', 'failed'] as const;
export const mediaProjectAssets = pgTable('media_project_assets', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => mediaProjects.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<(typeof MEDIA_ASSET_KINDS)[number]>().notNull(),
  name: text('name').notNull(),
  bytes: bigint('bytes', { mode: 'number' }),
  mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  status: text('status').$type<(typeof MEDIA_ASSET_STATUSES)[number]>().notNull().default('pending'),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
  position: integer('position').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [
  check('media_project_assets_kind_check', sql`${t.kind} in (${sql.raw(MEDIA_ASSET_KINDS.map((k) => `'${k}'`).join(', '))})`),
  check('media_project_assets_status_check', sql`${t.status} in (${sql.raw(MEDIA_ASSET_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  index('media_project_assets_project_idx').on(t.projectId, t.position),
  index('media_project_assets_media_idx').on(t.mediaId),
]);

// ── Media Lab 결과의 계정 보관 사본 (0060 · ML-027 · API-10 · D-07): 내보낸 파일은 기본으로 만든 기기에만 있고, 주인이 "Save to my account"를 누른 것만 여기 올린다.
// 주인만 받는다 (GET /api/media/outputs/:id/download). expires_at이 지나면 워커가 줄 · 파일을 지운다. deleted_at = 주인이 지웠다(파일은 바로 지우고, 줄은 워커가 치운다).
// 프로젝트를 지워도 사본은 기한까지 남는다(media_project_id만 비운다). 한도 · 보관 일수는 apps/api/src/lib/media-outputs-config.ts, 규칙은 lib/media-outputs.ts
export const mediaOutputs = pgTable('media_outputs', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mediaProjectId: uuid('media_project_id').references(() => mediaProjects.id, { onDelete: 'set null' }),
  jobId: uuid('job_id').references(() => mediaJobs.id, { onDelete: 'set null' }),
  kind: text('kind').$type<'image' | 'video'>().notNull(),
  format: text('format').notNull(), // png · jpg · mp4 · webm (파일 머리로 확인한 것)
  aspect: text('aspect').notNull(),
  width: integer('width'),
  height: integer('height'),
  durationMs: integer('duration_ms'), // 영상만
  bytes: bigint('bytes', { mode: 'number' }).notNull(),
  // 받을 때의 파일 이름 (프로젝트 이름에서 — 프로젝트를 지워도 남는다)
  fileName: text('file_name').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  createdAt: createdAt(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  check('media_outputs_kind_check', sql`${t.kind} in ('image', 'video')`),
  check('media_outputs_bytes_check', sql`${t.bytes} > 0`),
  index('media_outputs_owner_idx').on(t.ownerId, t.createdAt),
  index('media_outputs_expires_idx').on(t.expiresAt),
  // 한 내보내기에 살아 있는 사본은 하나 (지운 뒤에는 다시 올릴 수 있다)
  uniqueIndex('media_outputs_job_key').on(t.jobId).where(sql`${t.deletedAt} is null`),
]);

// ── 웹 투어 게시 (0073 · Media Lab v3.1 R05): 작품 하나에 투어 하나. draft = 작업만 연결(공개 없음) · published = published의 사본이 공개 · unpublished = 게시 해제.
// published는 게시할 때 얼린 내용이다 — 작업을 고쳐도 바뀌지 않는다. media_ids = 공개용 사진 사본(media 행, 메타데이터 제거). /files는 게시 중이고 작품을 볼 수 있을 때만 이것을 연다
export const WEB_TOUR_STATUSES = ['draft', 'published', 'unpublished'] as const;
export type WebTourContent = {
  hash: string;
  /** source = 원본 media id (게시본과 비교할 때만 — 응답에 넣지 않는다), media = 공개용 사본 */
  images: { source: string; media: string }[];
  points: { id: string; title: string; description: string; alt?: string; image: number; focus: { cx: number; cy: number; zoom: number } | null }[];
};
export const webTours = pgTable('web_tours', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  workId: uuid('work_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  mediaProjectId: uuid('media_project_id').references(() => mediaProjects.id, { onDelete: 'set null' }),
  // 작품 화면에서 놓이는 자리. 지금은 개요의 소개 아래 하나
  position: text('position').$type<'body'>().notNull().default('body'),
  status: text('status').$type<(typeof WEB_TOUR_STATUSES)[number]>().notNull().default('draft'),
  published: jsonb('published').$type<WebTourContent>(),
  mediaIds: uuid('media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('web_tours_status_check', sql`${t.status} in (${sql.raw(WEB_TOUR_STATUSES.map((k) => `'${k}'`).join(', '))})`),
  check('web_tours_position_check', sql`${t.position} in ('body')`),
  check('web_tours_published_check', sql`(${t.status} = 'published') = (${t.published} is not null and ${t.publishedAt} is not null)`),
  uniqueIndex('web_tours_work_key').on(t.workId),
  index('web_tours_owner_idx').on(t.ownerId),
  index('web_tours_media_project_idx').on(t.mediaProjectId),
]);

// ── 브랜드 프리셋 (0062 · ML-105 · IA-14): 이름 · 로고(사진 하나, media) · 색 · 글자 모양 · 손잡이 · 끝맺는 말. 주인만 본다 — 한 사람에 BRAND_LIMITS.perUser개.
// data는 media-scene brand-data의 BrandData (저장 전에 validateBrandData). 로고 파일을 지우면 로고만 빠진다
export const brandPresets = pgTable('brand_presets', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  logoMediaId: uuid('logo_media_id').references(() => media.id, { onDelete: 'set null' }),
  position: integer('position').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('brand_presets_name_check', sql`char_length(${t.name}) between 1 and 40`),
  index('brand_presets_owner_idx').on(t.ownerId, t.position),
  index('brand_presets_logo_idx').on(t.logoMediaId),
]);

// ── Photo Mode 촬영 결과 (0066 · PRD 4 PhotoResult): 창작자가 3D 화면을 찍어 비공개로 보관한 사진 한 장 + 찍는 순간 얼린 촬영 설정(ShotSnapshot, jsonb).
// 주인만 본다. media_id = 영구 이미지(media, 저장에 성공했을 때만 행이 생긴다) — 이미지가 사라지면 null("사진 없음"). 작품에 쓰면 같은 media를 project_media가 참조한다(복사 없음).
// request_id = 저장 재시도의 멱등 키(주인마다 유일 — 같은 요청을 두 번 보내도 결과 하나). 모델은 revision_id(불변 버전)로 고정 — 버전을 지워도 사진은 남는다(null)
export const PHOTO_RESULT_SOURCES = ['manual', 'composition', 'detail'] as const; // 직접 · 추천 구도로 · 디테일(접사)로 찍었다
export type PhotoResultSource = (typeof PHOTO_RESULT_SOURCES)[number];
export const photoResults = pgTable('photo_results', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
  requestId: text('request_id').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  source: text('source').$type<PhotoResultSource>().notNull().default('manual'),
  createdAt: createdAt(),
}, (t) => [
  check('photo_results_request_check', sql`char_length(${t.requestId}) between 8 and 200`),
  check('photo_results_size_check', sql`${t.width} > 0 and ${t.height} > 0`),
  check('photo_results_source_check', sql`${t.source} in (${sql.raw(PHOTO_RESULT_SOURCES.map((s) => `'${s}'`).join(', '))})`),
  uniqueIndex('photo_results_owner_request_key').on(t.ownerId, t.requestId),
  index('photo_results_project_idx').on(t.projectId, t.createdAt),
  index('photo_results_media_idx').on(t.mediaId),
]);

// ── 부품 확인 (S3 · PT01 · PT02): 창작자가 작품의 부품 줄마다 정한 BrickLink 번호 · 색. 줄 키는 모델의 LDraw 부품 번호 + 원래 색 —
// 버전이 아니라 작품에 붙어서 Litor에서 새 버전이 와도 같은 줄이면 그대로 다시 쓰인다(모델에서 사라진 줄은 "더 이상 모델에 없음"으로 남는다). 모델 파일은 바꾸지 않는다
export const partOverrides = pgTable('part_overrides', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  part: text('part').notNull(), // 모델의 LDraw 부품 번호(소문자)
  color: integer('color').notNull(), // 모델의 LDraw 색 코드
  originalItem: text('original_item'), // 고를 때 카탈로그가 맞춘 BrickLink 번호 (없었으면 null)
  originalColor: integer('original_color'), // 그때의 BrickLink 색 번호 (없었으면 null)
  item: text('item').notNull(), // 고른 BrickLink 번호
  blColor: integer('bl_color').notNull(), // 고른 BrickLink 색 번호
  note: text('note').notNull().default(''),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.part, t.color] })]);

// 가격 계산 설정 (D37 · 0068): 작품마다 전체 상태(새것/중고) 하나 + 줄마다 따로 고른 것. 행이 없으면 새것 · 따로 고른 것 없음.
// 줄별 선택은 part_overrides에 열을 더하지 않고 따로 둔다 — 그 표의 행은 BrickLink 번호를 고른 줄에만 있고 item · bl_color가 NOT NULL이다.
// 줄 키는 part_overrides와 같다(부품 + 색, 버전이 아니라 작품에 붙는다). 행이 있으면 "창작자가 이 줄을 직접 골랐다"(전체 상태가 바뀌어도 그대로 — "전부 바꾸기"를 눌러야 지워진다)
// 작품의 가격 상태 (2026-12-22): 'new' = 새것 · 'used' = "새것과 중고 포함"(새것과 중고 매물 중 싼 것부터 채운다 — 중고만 고르는 선택지는 없다). 저장값은 그대로고 읽는 쪽이 'any'로 바꾼다 (apps/api lib/parts/price-cond)
export const PART_CONDITIONS = ['new', 'used'] as const;
export type PartCondition = (typeof PART_CONDITIONS)[number];
// basis (0069): 작품에 저장한 가격 기준(average · lowest). 0069가 이미 있던 작품 모두에 'average'를 채웠고 0070이 그것을 'lowest'로 바꿨다 — 행이 없는 작품도 기본 기준(PRICE_BASIS.default)으로 연다
export const PRICE_BASES_DB = ['average', 'lowest'] as const;
export const workPricePlans = pgTable('work_price_plans', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  cond: text('cond', { enum: PART_CONDITIONS }).notNull().default('new'),
  basis: text('basis', { enum: PRICE_BASES_DB }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check('work_price_plans_cond_check', sql`${t.cond} in ('new', 'used')`), check('work_price_plans_basis_check', sql`${t.basis} is null or ${t.basis} in ('average', 'lowest')`)]);
export const partConditions = pgTable('part_conditions', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  part: text('part').notNull(), // 모델의 LDraw 부품 번호(소문자)
  color: integer('color').notNull(), // 모델의 LDraw 색 코드
  cond: text('cond', { enum: PART_CONDITIONS }).notNull(),
  decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.part, t.color] }), check('part_conditions_cond_check', sql`${t.cond} in ('new', 'used')`)]);

// 부품 확인 기록 (PT02 "Changes to this list"): 누가 · 언제 · 무엇에서 무엇으로. 확인을 되돌려도 기록은 남는다
export const PART_OVERRIDE_ACTIONS = ['set', 'undo'] as const;
export const partOverrideEvents = pgTable('part_override_events', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  part: text('part').notNull(),
  color: integer('color').notNull(),
  action: text('action').$type<(typeof PART_OVERRIDE_ACTIONS)[number]>().notNull(),
  fromItem: text('from_item'), fromColor: integer('from_color'),
  toItem: text('to_item'), toColor: integer('to_color'),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  check('part_override_events_action_check', sql`${t.action} in (${sql.raw(PART_OVERRIDE_ACTIONS.map((k) => `'${k}'`).join(', '))})`),
  index('part_override_events_project_idx').on(t.projectId, t.createdAt),
]);

// 초대 링크 (S3 · FND-06 · Figma AN07): 창작자가 이름을 붙여 만드는 /i/:code — 아는 사람을 Lefa(내 프로필 · 공개 작품)로 부른다.
// 창작자는 숫자만 본다 (누가 가입했는지는 보이지 않는다). 규칙 · 한도는 apps/api/src/lib/invites.ts, 숫자는 founding-config의 INVITES
export const INVITE_STATUSES = ['active', 'paused', 'review'] as const; // 켜 둠 · 주인이 멈춤 · 같은 곳에서 가입이 되풀이돼 Lefa가 멈춤
export type InviteStatus = (typeof INVITE_STATUSES)[number];
export const inviteLinks = pgTable('invite_links', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  code: text('code').notNull(), // 추측할 수 없는 10자 (영문 대소문자 · 숫자). 지운 링크의 코드도 다시 쓰지 않는다
  name: text('name').notNull(),
  // 여는 곳: 작품 하나, 없으면 주인의 프로필 (작품을 지우면 프로필로)
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  status: text('status').$type<InviteStatus>().notNull().default('active'),
  repeats: integer('repeats').notNull().default(0), // 같은 브라우저 · 같은 날 되풀이된 가입 (세지 않은 것)
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 링크: 목록 · 숫자에서 빠지고, 열면 보통 방문
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('invite_links_code_key').on(t.code),
  index('invite_links_owner_idx').on(t.ownerId, t.createdAt),
  check('invite_links_status_check', sql`${t.status} in (${sql.raw(INVITE_STATUSES.map((k) => `'${k}'`).join(', '))})`),
]);
// 초대 링크로 가입한 계정 (가입 귀속). 계정 하나는 링크 하나에만. visitor는 그날의 익명 키(IP · 브라우저의 해시) — 같은 브라우저 · 같은 날은 한 번만 센다
export const inviteSignups = pgTable('invite_signups', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  inviteId: uuid('invite_id').notNull().references(() => inviteLinks.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // UTC YYYY-MM-DD
  visitor: text('visitor').notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('invite_signups_once_key').on(t.inviteId, t.day, t.visitor),
]);
// ── 거절된 Sync (PT05 "Someone was ahead" · "Not your project", docs/litor-api.md "Refused Syncs"): Litor가 받은 409 base_conflict · 404 not_found를
// 웹이 나중에 보여 줄 수 있게 마지막 하나만 남긴다. 주인만 읽는다 — 공개 화면 · Litor 응답에는 나가지 않는다. 30일 지나면 워커가 지운다.
// base_conflict는 작품마다 하나(project_id). not_found는 그 id가 남의 것인지 없는 것인지 드러내지 않으려고 작품에 붙이지 않고 보낸 계정에 하나(project_id · base · latest 없음).
// device는 요청한 토큰의 이름 그대로("Litor on …") — 새로 받는 것은 없고 IP도 남기지 않는다
export const REFUSED_SYNC_REASONS = ['base_conflict', 'not_found'] as const;
export const refusedSyncs = pgTable('refused_syncs', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  reason: text('reason').$type<(typeof REFUSED_SYNC_REASONS)[number]>().notNull(),
  base: integer('base'), // Litor가 보낸 base (base_conflict만)
  latest: integer('latest'), // 그때 가장 새 버전 번호 (base_conflict만)
  device: text('device').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('refused_syncs_reason_check', sql`${t.reason} in (${sql.raw(REFUSED_SYNC_REASONS.map((k) => `'${k}'`).join(', '))})`),
  check('refused_syncs_shape_check', sql`(${t.reason} = 'base_conflict') = (${t.projectId} is not null)`),
  uniqueIndex('refused_syncs_project_uq').on(t.projectId),
  uniqueIndex('refused_syncs_account_uq').on(t.userId).where(sql`project_id is null`),
]);

// ── 짧은 주소 (ML-106): 영상 엔딩의 "View on Lefa" 줄이 /projects/<uuid> 대신 /r/<slug>를 적는다. 작품 하나에 줄 하나(같은 작품은 늘 같은 slug).
// 작품 주인이 자기 Media Lab 프로젝트를 열 때(목록에 나오는 공개 작품일 때만) 만든다 — apps/api/src/lib/short-links.ts.
// /r/<slug>는 지금 목록에 나오는 공개 작품일 때만 작품 화면으로 302, 아니면 Page not found. 누르기 · 방문 수 · IP · 브라우저는 남기지 않는다
export const SHORT_LINK_TARGETS = ['project', 'profile', 'exhibition', 'series'] as const;
export const shortLinks = pgTable('short_links', {
  id: id(),
  slug: text('slug').notNull(),
  // 가리키는 대상 (0076). 작품이면 workId에(FK로 함께 지워진다), 그 밖에는 targetId에 — profile은 사용자 id. targetId에는 FK가 없으니 여는 쪽이 대상을 join해 확인한다
  targetKind: text('target_kind').$type<(typeof SHORT_LINK_TARGETS)[number]>().notNull().default('project'),
  targetId: uuid('target_id'),
  workId: uuid('work_id').references(() => projects.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('short_links_slug_key').on(t.slug),
  uniqueIndex('short_links_work_key').on(t.workId),
  uniqueIndex('short_links_target_key').on(t.targetKind, t.targetId),
  index('short_links_owner_idx').on(t.ownerId),
  check('short_links_target_kind_check', sql`${t.targetKind} in (${sql.raw(SHORT_LINK_TARGETS.map((k) => `'${k}'`).join(', '))})`),
  check('short_links_target_shape_check', sql`(${t.targetKind} = 'project') = (${t.workId} is not null) and (${t.targetKind} = 'project') = (${t.targetId} is null)`),
]);

// ── 창작자 공간 (0076, CREATOR_SPACE_ENABLED): 포트폴리오 · 시리즈 · 전시. 한도는 apps/api/src/lib/creator-space-config.ts
/** start = 대표작과 관람 시작점(크게 보이는 한 점), featured = 대표작 모음 */
export const PORTFOLIO_SECTION_IDS = ['start', 'intro', 'featured', 'series', 'exhibitions', 'works'] as const;
export type PortfolioContent = {
  tagline: string;
  philosophy: string;
  interests: string[];
  startPoint: { projectId: string; viewpointId?: string } | null;
  featuredIds: string[];
  /** 배열 순서 = 표시 순서 */
  sections: { id: (typeof PORTFOLIO_SECTION_IDS)[number]; hidden: boolean }[];
};
/** 게시할 때 함께 얼리는 프로필 · 공개 시리즈. 게시 뒤에 저장한 것은 다시 게시해야 방문자의 전시관에 보인다. cover = media id, works = 작품 id(차례대로) */
export type PortfolioFrozen = { name: string; bio: string; links: ProfileLink[]; series: { id: string; title: string; intro: string; cover: string | null; works: string[] }[] };
/** 사람마다 하나. published가 null이면 공개 프로필은 지금 화면 그대로 */
export const portfolios = pgTable('portfolios', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  draft: jsonb('draft').$type<PortfolioContent>().notNull(),
  published: jsonb('published').$type<PortfolioContent & { frozen?: PortfolioFrozen }>(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const CREATOR_VISIBILITIES = ['public', 'unlisted', 'private'] as const;
export type CreatorVisibility = (typeof CREATOR_VISIBILITIES)[number];
const creatorVisibilities = sql.raw(CREATOR_VISIBILITIES.map((k) => `'${k}'`).join(', '));

export type SeriesCharacter = { name: string; description: string };
export type SeriesEvent = { when: string; title: string; description: string };
/** 시리즈 (컬렉션과 별개): 주인이 순서와 설명을 붙인 작품 묶음 */
export const series = pgTable('series', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  intro: text('intro').notNull().default(''),
  coverMediaId: uuid('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
  world: text('world').notNull().default(''),
  characters: jsonb('characters').$type<SeriesCharacter[]>().notNull().default([]),
  timeline: jsonb('timeline').$type<SeriesEvent[]>().notNull().default([]),
  visibility: text('visibility').$type<CreatorVisibility>().notNull().default('private'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('series_owner_idx').on(t.ownerId),
  check('series_visibility_check', sql`${t.visibility} in (${creatorVisibilities})`),
]);
export const seriesWorks = pgTable('series_works', {
  seriesId: uuid('series_id').notNull().references(() => series.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  note: text('note').notNull().default(''),
}, (t) => [primaryKey({ columns: [t.seriesId, t.projectId] }), index('series_works_project_idx').on(t.projectId)]);

export const EXHIBITION_MODES = ['record', 'page'] as const;
export const EXHIBITION_ENDED_BEHAVIORS = ['keep', 'notice'] as const;
export type ExhibitionLink = { label: string; url: string };
export const exhibitions = pgTable('exhibitions', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  startsOn: date('starts_on'),
  endsOn: date('ends_on'),
  venue: text('venue').notNull().default(''),
  role: text('role').notNull().default(''),
  intro: text('intro').notNull().default(''),
  links: jsonb('links').$type<ExhibitionLink[]>().notNull().default([]),
  photoMediaIds: uuid('photo_media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  mode: text('mode').$type<(typeof EXHIBITION_MODES)[number]>().notNull().default('record'),
  visibility: text('visibility').$type<CreatorVisibility>().notNull().default('private'),
  endedBehavior: text('ended_behavior').$type<(typeof EXHIBITION_ENDED_BEHAVIORS)[number]>().notNull().default('keep'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('exhibitions_owner_idx').on(t.ownerId),
  check('exhibitions_mode_check', sql`${t.mode} in (${sql.raw(EXHIBITION_MODES.map((k) => `'${k}'`).join(', '))})`),
  check('exhibitions_visibility_check', sql`${t.visibility} in (${creatorVisibilities})`),
  check('exhibitions_ended_behavior_check', sql`${t.endedBehavior} in (${sql.raw(EXHIBITION_ENDED_BEHAVIORS.map((k) => `'${k}'`).join(', '))})`),
]);
export const exhibits = pgTable('exhibits', {
  exhibitionId: uuid('exhibition_id').notNull().references(() => exhibitions.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  labelText: text('label_text').notNull().default(''),
}, (t) => [primaryKey({ columns: [t.exhibitionId, t.projectId] }), index('exhibits_project_idx').on(t.projectId)]);

// ── 스토리 쇼케이스 (0076, CREATOR_SPACE_ENABLED): 작품마다 하나
export const STORY_BLOCK_TYPES = ['statement', 'scene', 'detail', 'technique', 'journal', 'compare', 'video', 'related'] as const;
/** id는 만들 때 정하고 바꾸지 않는다 (댓글의 storyBlockId가 가리킨다). data의 자료는 media id · 관람 포인트 id로만 참조한다 (주소 · 파일 키를 담지 않는다) */
export type StoryBlock = { id: string; type: (typeof STORY_BLOCK_TYPES)[number]; hidden: boolean; data: Record<string, unknown> };
/** 배열 순서 = 표시 순서. points · tour · display3d · model은 선택형 3D 칸 (비었으면 키가 없다, model은 게시본에만). 안쪽 모양은 apps/api lib/story-space-config */
export type StoryContent = {
  blocks: StoryBlock[]; tourHidden?: boolean;
  points?: Record<string, unknown>[]; tour?: Record<string, unknown>; display3d?: 'live'; model?: { revisionId: string };
};
export const workStories = pgTable('work_stories', {
  workId: uuid('work_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  draft: jsonb('draft').$type<StoryContent>().notNull(),
  version: integer('version').notNull(),
  published: jsonb('published').$type<StoryContent>(),
  /** published가 쓰는 media — 파일 정리(lib/media-derive inUse)가 이 목록을 보고 지우지 않는다. 게시할 때 채운다 */
  publishedMediaIds: uuid('published_media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 작업실 (0078). 게시 중인 작품의 글 · 설정 수정은 projects에 바로 쓰지 않고 여기에 덧씌운다 (apps/api lib/work-draft).
// patch = 고친 값(평평한 키), base = 그 키를 처음 고칠 때의 projects 값 — 그사이 projects가 바뀌었으면 그 키의 patch는 버린다
export const projectDrafts = pgTable('project_drafts', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  patch: jsonb('patch').$type<Record<string, unknown>>().notNull().default({}),
  base: jsonb('base').$type<Record<string, unknown>>().notNull().default({}),
  editArea: text('edit_area').notNull().default(''), // 마지막으로 고친 탭
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const JOURNAL_STAGES = ['idea', 'scale', 'build', 'change', 'expression', 'done'] as const;
// 제작 일지 (0078): 주인만 보는 기록. 남에게 나가는 것은 excerpt_*를 작품의 스토리에 넣어 게시한 사본뿐이다 — 이 표를 읽는 공개 쿼리는 만들지 않는다
export const journalEntries = pgTable('journal_entries', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default(''),
  madeOn: date('made_on'),
  stage: text('stage').$type<(typeof JOURNAL_STAGES)[number]>(),
  body: text('body').notNull().default(''),
  privateMemo: text('private_memo').notNull().default(''),
  mediaIds: uuid('media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  revisionId: uuid('revision_id').references(() => revisions.id, { onDelete: 'set null' }),
  position: integer('position').notNull(),
  excerptText: text('excerpt_text').notNull().default(''),
  excerptMediaIds: uuid('excerpt_media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  selected: boolean('selected').notNull().default(false),
  sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }).notNull().defaultNow(),
  excerptCheckedAt: timestamp('excerpt_checked_at', { withTimezone: true }),
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('journal_entries_project_idx').on(t.projectId, t.position),
  check('journal_entries_stage_check', sql`${t.stage} is null or ${t.stage} in (${sql.raw(JOURNAL_STAGES.map((k) => `'${k}'`).join(', '))})`)]);

// ── CBT 접근 분리 · OBT 사전 신청 (0080). 검토 · 권한 이력은 audit_log를 쓴다
const oneOf = (values: readonly string[]) => sql.raw(values.map((k) => `'${k}'`).join(', '));
const time = (name: string) => timestamp(name, { withTimezone: true });
const userRef = (name: string) => uuid(name).references(() => users.id, { onDelete: 'set null' });

/** CBT 참여 권한. 계정(user_id)에 주거나, 가입 전이면 메일(email_key = trim + 소문자)에 주고 확인된 계정이 생기면 user_id를 채운다 */
export const CBT_ACCESS_STATUSES = ['active', 'revoked'] as const;
export const cbtAccess = pgTable('cbt_access', {
  id: id(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  emailKey: text('email_key'),
  status: text('status').$type<(typeof CBT_ACCESS_STATUSES)[number]>().notNull().default('active'),
  grantedBy: userRef('granted_by'),
  grantedAt: time('granted_at').notNull().defaultNow(),
  claimedAt: time('claimed_at'),
  revokedBy: userRef('revoked_by'),
  revokedAt: time('revoked_at'),
  note: text('note').notNull().default(''),
}, (t) => [
  uniqueIndex('cbt_access_active_user_key').on(t.userId).where(sql`${t.status} = 'active'`),
  uniqueIndex('cbt_access_active_email_key').on(t.emailKey).where(sql`${t.status} = 'active'`),
  check('cbt_access_who_check', sql`${t.userId} is not null or ${t.emailKey} is not null`),
  check('cbt_access_email_key_check', sql`${t.emailKey} = lower(btrim(${t.emailKey}))`),
  check('cbt_access_status_check', sql`${t.status} in (${oneOf(CBT_ACCESS_STATUSES)})`),
]);

/** 공개 승인 (작품 · 전시관). 얼린 것은 snapshot, 그 스냅샷이 내보내는 파일은 media_ids. 대상이 지워져도 이력은 남는다 (target_id에 FK 없음) */
export const PUBLICATION_TARGET_KINDS = ['work', 'creator'] as const;
export const PUBLICATION_STATUSES = ['pending', 'approved', 'rejected', 'cancelled', 'withdrawn', 'superseded'] as const;
export const publications = pgTable('publications', {
  id: id(),
  targetKind: text('target_kind').$type<(typeof PUBLICATION_TARGET_KINDS)[number]>().notNull(),
  targetId: uuid('target_id').notNull(), // work = projects.id · creator = users.id
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').$type<(typeof PUBLICATION_STATUSES)[number]>().notNull().default('pending'),
  revisionId: uuid('revision_id'),
  selection: jsonb('selection').$type<Record<string, unknown>>().notNull().default({}),
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull().default({}),
  mediaIds: uuid('media_ids').array().notNull().default(sql`'{}'::uuid[]`),
  consent: jsonb('consent').$type<Record<string, unknown>>().notNull().default({}),
  submittedAt: time('submitted_at').notNull().defaultNow(),
  reviewedBy: userRef('reviewed_by'),
  reviewedAt: time('reviewed_at'),
  rejectReason: text('reject_reason'),
  // 주인이 취소 · 철회하거나 운영자가 내린 때. syncPhase는 submitted_at · reviewed_at · withdrawn_at으로 "이번 CBT의 기록"을 가린다
  withdrawnAt: time('withdrawn_at'),
  withdrawnBy: userRef('withdrawn_by'),
  externalActionAt: time('external_action_at'),
  externalDoneAt: time('external_done_at'),
}, (t) => [
  uniqueIndex('publications_pending_key').on(t.targetKind, t.targetId).where(sql`${t.status} = 'pending'`),
  uniqueIndex('publications_approved_key').on(t.targetKind, t.targetId).where(sql`${t.status} = 'approved'`),
  index('publications_status_idx').on(t.status, t.submittedAt),
  index('publications_target_idx').on(t.targetKind, t.targetId),
  check('publications_target_check', sql`${t.targetKind} in (${oneOf(PUBLICATION_TARGET_KINDS)})`),
  check('publications_status_check', sql`${t.status} in (${oneOf(PUBLICATION_STATUSES)})`),
]);

/** OBT 사전 신청 (이메일당 한 행). 보관 기한이 지나면 email · email_hash를 비우고 expired */
export const WAITLIST_CREATOR_TYPES = ['digital', 'physical', 'both', 'viewer'] as const;
export const WAITLIST_STATUSES = ['active', 'cancelled', 'expired'] as const;
export const WAITLIST_ENTRIES = ['home', 'work', 'creator', 'direct'] as const;
export const WAITLIST_LOCALES = ['en', 'ko', 'ja'] as const; // 화면 언어 코드 (api lib/locale LOCALES)
export const waitlistSignups = pgTable('waitlist_signups', {
  id: id(),
  email: text('email'),
  emailHash: text('email_hash'), // 정규화한 메일의 sha256
  creatorType: text('creator_type').$type<(typeof WAITLIST_CREATOR_TYPES)[number]>(),
  consentVersion: text('consent_version').notNull(),
  consentedAt: time('consented_at').notNull().defaultNow(),
  status: text('status').$type<(typeof WAITLIST_STATUSES)[number]>().notNull().default('active'),
  entry: text('entry').$type<(typeof WAITLIST_ENTRIES)[number]>().notNull(),
  locale: text('locale').$type<(typeof WAITLIST_LOCALES)[number]>().notNull().default('en'), // 신청한 화면의 언어. 개방 알림은 이 언어로 보낸다
  source: text('source'),
  medium: text('medium'),
  campaign: text('campaign'),
  content: text('content'),
  createdAt: createdAt(),
  cancelledAt: time('cancelled_at'),
  expiresAt: time('expires_at').notNull(),
}, (t) => [
  uniqueIndex('waitlist_signups_email_key').on(t.emailHash),
  check('waitlist_signups_type_check', sql`${t.creatorType} is null or ${t.creatorType} in (${oneOf(WAITLIST_CREATOR_TYPES)})`),
  check('waitlist_signups_status_check', sql`${t.status} in (${oneOf(WAITLIST_STATUSES)})`),
  check('waitlist_signups_entry_check', sql`${t.entry} in (${oneOf(WAITLIST_ENTRIES)})`),
  check('waitlist_signups_locale_check', sql`${t.locale} in (${oneOf(WAITLIST_LOCALES)})`),
]);

/** 메일의 관리 링크 · 재신청 확인 링크. id는 토큰의 sha256 (원문은 메일에만), 한 번만 쓴다 */
export const WAITLIST_TOKEN_PURPOSES = ['manage', 'resubscribe'] as const;
export const waitlistTokens = pgTable('waitlist_tokens', {
  id: text('id').primaryKey(),
  signupId: uuid('signup_id').notNull().references(() => waitlistSignups.id, { onDelete: 'cascade' }),
  purpose: text('purpose').$type<(typeof WAITLIST_TOKEN_PURPOSES)[number]>().notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  expiresAt: time('expires_at').notNull(),
  usedAt: time('used_at'),
  createdAt: createdAt(),
}, (t) => [
  index('waitlist_tokens_signup_idx').on(t.signupId),
  check('waitlist_tokens_purpose_check', sql`${t.purpose} in (${oneOf(WAITLIST_TOKEN_PURPOSES)})`),
]);

/** CBT 참여 신청 (0081): 테스터가 되고 싶다는 신청을 운영자가 승인한다. 메일당 한 행(email_hash 유니크). 승인하면 cbt_access에 메일 초대를 만들고 access_id로 잇는다.
 *  OBT 알림 동의(waitlist_signups)와는 목적이 달라 표를 나눴다. 보관 기한이 지나거나 신청자가 철회하면 email · email_hash · note를 비운다 (expired · withdrawn) */
export const CBT_APPLICATION_STATUSES = ['pending', 'approved', 'rejected', 'expired', 'withdrawn'] as const;
export const cbtApplications = pgTable('cbt_applications', {
  id: id(),
  email: text('email'),
  emailHash: text('email_hash'), // 정규화한 메일의 sha256 (waitlist_signups와 같은 방식)
  creatorType: text('creator_type').$type<(typeof WAITLIST_CREATOR_TYPES)[number]>(),
  note: text('note'), // 신청자가 적은 짧은 글 (선택)
  status: text('status').$type<(typeof CBT_APPLICATION_STATUSES)[number]>().notNull().default('pending'),
  consentVersion: text('consent_version').notNull(),
  consentedAt: time('consented_at').notNull().defaultNow(),
  entry: text('entry').$type<(typeof WAITLIST_ENTRIES)[number]>().notNull(),
  locale: text('locale').$type<(typeof WAITLIST_LOCALES)[number]>().notNull().default('en'), // 신청 · 승인 · 거절 메일의 언어
  source: text('source'),
  medium: text('medium'),
  campaign: text('campaign'),
  content: text('content'),
  createdAt: createdAt(),
  expiresAt: time('expires_at').notNull(),
  decidedBy: userRef('decided_by'),
  decidedAt: time('decided_at'),
  accessId: uuid('access_id').references(() => cbtAccess.id, { onDelete: 'set null' }),
  receiptMailAt: time('receipt_mail_at'), // 접수 메일을 보낸 때 (보내지 못했으면 null)
  decisionMailAt: time('decision_mail_at'), // 승인 · 거절 메일을 보낸 때
}, (t) => [
  uniqueIndex('cbt_applications_email_key').on(t.emailHash),
  index('cbt_applications_status_idx').on(t.status, t.createdAt),
  check('cbt_applications_type_check', sql`${t.creatorType} is null or ${t.creatorType} in (${oneOf(WAITLIST_CREATOR_TYPES)})`),
  check('cbt_applications_status_check', sql`${t.status} in (${oneOf(CBT_APPLICATION_STATUSES)})`),
  check('cbt_applications_entry_check', sql`${t.entry} in (${oneOf(WAITLIST_ENTRIES)})`),
  check('cbt_applications_locale_check', sql`${t.locale} in (${oneOf(WAITLIST_LOCALES)})`),
]);

/** 신청 상태 확인 · 철회 링크. id는 토큰의 sha256 (원문은 메일에만). 만료 전에는 여러 번 열 수 있고, 철회하면 모두 지운다 */
export const cbtApplicationTokens = pgTable('cbt_application_tokens', {
  id: text('id').primaryKey(),
  applicationId: uuid('application_id').notNull().references(() => cbtApplications.id, { onDelete: 'cascade' }),
  expiresAt: time('expires_at').notNull(),
  createdAt: createdAt(),
}, (t) => [index('cbt_application_tokens_app_idx').on(t.applicationId)]);

/** 대기자 메일 발송. 종류마다 캠페인 하나 */
export const MAIL_CAMPAIGN_KINDS = ['obt_open'] as const;
export const MAIL_CAMPAIGN_STATUSES = ['draft', 'sending', 'paused', 'done'] as const;
export const mailCampaigns = pgTable('mail_campaigns', {
  id: id(),
  kind: text('kind').$type<(typeof MAIL_CAMPAIGN_KINDS)[number]>().notNull(),
  status: text('status').$type<(typeof MAIL_CAMPAIGN_STATUSES)[number]>().notNull().default('draft'),
  createdBy: userRef('created_by'),
  startedAt: time('started_at'),
  finishedAt: time('finished_at'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('mail_campaigns_kind_key').on(t.kind),
  check('mail_campaigns_kind_check', sql`${t.kind} in (${oneOf(MAIL_CAMPAIGN_KINDS)})`),
  check('mail_campaigns_status_check', sql`${t.status} in (${oneOf(MAIL_CAMPAIGN_STATUSES)})`),
]);

/** 받는 사람 한 명의 발송 상태. (campaign, signup) 유니크가 두 번 보내는 것을 막는다. unknown은 자동으로 다시 보내지 않는다 */
export const MAIL_DELIVERY_STATUSES = ['queued', 'sending', 'sent', 'failed', 'unknown', 'skipped'] as const;
export const mailDeliveries = pgTable('mail_deliveries', {
  id: id(),
  campaignId: uuid('campaign_id').notNull().references(() => mailCampaigns.id, { onDelete: 'cascade' }),
  signupId: uuid('signup_id').notNull().references(() => waitlistSignups.id, { onDelete: 'cascade' }),
  status: text('status').$type<(typeof MAIL_DELIVERY_STATUSES)[number]>().notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  attemptedAt: time('attempted_at'),
  sentAt: time('sent_at'),
  providerMessageId: text('provider_message_id'),
  errorCode: text('error_code'),
}, (t) => [
  uniqueIndex('mail_deliveries_campaign_signup_key').on(t.campaignId, t.signupId),
  index('mail_deliveries_signup_idx').on(t.signupId),
  check('mail_deliveries_status_check', sql`${t.status} in (${oneOf(MAIL_DELIVERY_STATUSES)})`),
]);

/** 서비스 단계가 바뀐 이력 (lib/service-phase). 닫힘(설정 오류)은 남기지 않는다. kept_ids는 CBT에 들어갈 때 공개 중이던 작품 */
export const SERVICE_PHASES = ['CBT', 'OBT', 'RELEASE'] as const;
export const SERVICE_PHASE_RESULTS = ['ok', 'failed', 'rolled_back'] as const;
export const servicePhaseLog = pgTable('service_phase_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(), // 순서가 곧 이력의 순서
  fromPhase: text('from_phase').$type<(typeof SERVICE_PHASES)[number]>(),
  toPhase: text('to_phase').$type<(typeof SERVICE_PHASES)[number]>().notNull(),
  keptIds: uuid('kept_ids').array().notNull().default(sql`'{}'::uuid[]`),
  observedAt: time('observed_at').notNull().defaultNow(),
  actorId: userRef('actor_id'),
  result: text('result').$type<(typeof SERVICE_PHASE_RESULTS)[number]>(),
  note: text('note').notNull().default(''),
  confirmedAt: time('confirmed_at'),
}, (t) => [
  check('service_phase_log_from_check', sql`${t.fromPhase} is null or ${t.fromPhase} in (${oneOf(SERVICE_PHASES)})`),
  check('service_phase_log_to_check', sql`${t.toPhase} in (${oneOf(SERVICE_PHASES)})`),
  check('service_phase_log_result_check', sql`${t.result} is null or ${t.result} in (${oneOf(SERVICE_PHASE_RESULTS)})`),
]);
