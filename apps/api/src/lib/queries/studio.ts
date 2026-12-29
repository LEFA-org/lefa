import { sql } from 'drizzle-orm';
import { parsePackageFile, type PartsFile } from '@lefa/model-package';
import { previewRebase } from '@lefa/pipeline/revisions';
import { and, eq, inArray } from 'drizzle-orm';
import { projectDrafts, projects, revisions, type MediaDerivation, type RevisionUnmatched } from '@lefa/db';
import { EMPTY_STORY, mapMedia, parseStory, STORY_FILE_PREFIX, visibleStory, type StoryDoc } from '../story-config';
import { flatten, overlay, workChanges } from '../work-draft-rules';
import type { SavedCamera } from '../camera';
import type { CropRect, Rotation } from '../media-derive-config';
import { isUuid } from '../analytics-events';
import { db } from '../db';
import { singleFlight } from '../shared-state';
import { exists, mediaUrl, readText } from '../storage';
import { toneFor, type CreatorRef, type MediaRef, type ProjectVisibility } from '../view';
import { mediaJson, toMedia } from './shared';
import { liveCover } from '../published-media';
import { projectPublic, studioWork } from '../visibility';

type Row = Record<string, unknown>;
const iso = (v: unknown) => new Date(v as string).toISOString();
const creator = (r: Row, prefix = ''): CreatorRef => {
  const id = r[`${prefix}user_id`] as string;
  const avatar = r[`${prefix}avatar`] as string | null;
  return { id, handle: r[`${prefix}handle`] as string | null, displayName: r[`${prefix}display_name`] as string, avatarUrl: avatar ? mediaUrl(avatar) : null, tone: toneFor(id) };
};

export type Progress = { stage: 'submit' | 'parse' | 'convert' | 'map' | 'preview' | 'publish'; pct: number; at: string };
/** 가장 최근 버전의 상태 (변환 중 · 실패 · 준비됨) */
export type LatestRevision = { id: string; number: number; status: 'uploaded' | 'converting' | 'ready' | 'failed'; progress: Progress | null; partSelection: boolean | null; isCurrent: boolean };

export type StudioProject = {
  id: string; title: string; status: string; visibility: ProjectVisibility; kind: string; category: string; cover: string | null; updatedAt: string; current: number | null; versions: number;
  converting: number; failed: number; open: number; review: number; saves: number; latest: LatestRevision | null; currentPartCount: number | null;
  /** 작품 페이지에 보이는 판매 · 받기 링크 수 (숨긴 것 빼고) */
  links: number;
  /** 처음 공개 — 공개할 때 권리 확인이 필요하다 */
  needsRights: boolean;
};

export async function studioProjects(ownerId: string): Promise<StudioProject[]> {
  const rows = await db.execute(sql`
    select pr.id, pr.title, pr.status, pr.visibility, pr.kind, pr.category, pr.updated_at, (pr.rights is null and pr.published_at is null) as needs_rights, (select storage_key from media where id = pr.cover_media_id) as cover,
      (select number from revisions where id = pr.current_revision_id) as current,
      (select part_count from revisions where id = pr.current_revision_id) as current_parts,
      (select count(*)::int from revisions where project_id = pr.id) as versions,
      (select count(*)::int from revisions where project_id = pr.id and status in ('uploaded', 'converting')) as converting,
      (select count(*)::int from revisions where project_id = pr.id and status = 'failed') as failed,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id where rv.project_id = pr.id and a.status = 'open') as open,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id where rv.project_id = pr.id and a.status = 'needs_review') as review,
      (select count(*)::int from saves where target_kind = 'project' and target_id = pr.id) as saves,
      (select count(*)::int from external_links el where el.project_id = pr.id and el.hidden_at is null) as links,
      (select jsonb_build_object('id', rv.id, 'number', rv.number, 'status', rv.status, 'progress', rv.progress, 'partSelection', rv.capabilities->'partSelection', 'isCurrent', rv.id = pr.current_revision_id)
        from revisions rv where rv.project_id = pr.id order by rv.number desc limit 1) as latest
    from projects pr where pr.owner_id = ${ownerId} and ${studioWork()} order by pr.updated_at desc`) as unknown as Row[];
  return rows.map((r) => ({
    id: r.id as string, title: r.title as string, status: r.status as string, visibility: r.visibility as ProjectVisibility, kind: r.kind as string, category: r.category as string, cover: r.cover ? mediaUrl(r.cover as string) : null,
    updatedAt: iso(r.updated_at), current: r.current as number | null, versions: r.versions as number, converting: r.converting as number, failed: r.failed as number,
    open: r.open as number, review: r.review as number, saves: r.saves as number, links: r.links as number, latest: (r.latest as LatestRevision | null) ?? null, currentPartCount: r.current_parts as number | null, needsRights: r.needs_rights as boolean,
  }));
}

// ── 작품 목록 (S01, CREATOR_SPACE_ENABLED): 초안을 덧씌운 값 · "수정 중" · 방문자에게 보이는 것 · 마지막 작업. 작품 수와 상관없이 쿼리 수가 같다
export type WorkArea = 'basic' | 'story' | 'journal' | 'photos' | 'model' | 'publish' | 'archive';
export type WorkListItem = StudioProject & {
  method: string | null;
  /** 게시 중인 작품의 "바뀐 것 N개" (0이면 게시본 그대로) */
  changes: number;
  /** 방문자에게 보이는 것: 지금 화면 그대로 · 지난 게시본 · 링크로 보기 · 나만 */
  visitor: 'same' | 'older' | 'link' | 'private';
  linkOnly: boolean; publishedDate: string | null; last: { area: WorkArea; at: string }; photos: number; firstPhoto: string | null;
};

const storyOf = (c: unknown): StoryDoc => { const p = parseStory(c); return p.ok ? p.story : EMPTY_STORY; };
/** 탭 · 저장 구역 이름(project_drafts.edit_area) → 마지막 작업 */
const areaOf = (a: string): WorkArea => (a === 'journal' || a === 'story' ? a : a === '3d' || a === 'model' ? 'model' : a === 'photos' || a === 'showcase' ? 'photos' : 'basic');
/** 같은 저장에서 찍힌 시각의 차이 (앱 시계 · DB 시계) */
const SAME_MOMENT = 10_000;

export async function studioWorkList(ownerId: string): Promise<WorkListItem[]> {
  const list = await studioProjects(ownerId);
  if (!list.length) return [];
  const extras = await db.execute(sql`select pr.id, (pr.hidden_at is not null) as hidden,
      pr.cover_media_id is distinct from pr.published_cover_media_id as cover_changed,
      coalesce((select array_agg(media_id order by position, media_id) from project_media where project_id = pr.id), '{}')
        <> coalesce((select array_agg(media_id order by position, media_id) from project_media_published where project_id = pr.id), '{}') as photos_changed,
      exists(select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.media_id is distinct from ip.published_media_id) as pdf_changed,
      (select count(*)::int from project_media where project_id = pr.id) as photos,
      (select m.storage_key from project_media pm join media m on m.id = pm.media_id where pm.project_id = pr.id order by pm.position limit 1) as first_photo,
      (select max(m.created_at) from project_media pm join media m on m.id = pm.media_id where pm.project_id = pr.id) as photo_at,
      (select max(created_at) from revisions where project_id = pr.id) as model_at,
      (select max(updated_at) from journal_entries where project_id = pr.id) as journal_at
    from projects pr where pr.owner_id = ${ownerId} and ${studioWork()}`) as unknown as Row[];
  const rows = await db.select({ p: projects, d: projectDrafts }).from(projects).leftJoin(projectDrafts, eq(projectDrafts.projectId, projects.id)).where(and(eq(projects.ownerId, ownerId), studioWork('projects')));
  const stories = await db.execute(sql`select s.work_id, s.draft, s.published, to_jsonb(s.published_media_ids) as copies, s.updated_at
    from work_stories s join projects pr on pr.id = s.work_id where pr.owner_id = ${ownerId} and ${studioWork()}`) as unknown as { work_id: string; draft: unknown; published: unknown; copies: string[]; updated_at: string }[];
  // 게시본이 위치 정보를 지운 사본을 가리키면 원본 id로 되돌려 견준다 (lib/story storyDiffers와 같은 규칙 — 작품마다 묻지 않고 한 번에)
  const copyIds = stories.flatMap((s) => s.copies);
  const copies = copyIds.length ? await db.execute(sql`select id, source_media_id as source from media where owner_id = ${ownerId} and id in (${sql.join(copyIds.map((i) => sql`${i}`), sql`, `)})
      and source_media_id is not null and storage_key like ${`media/${ownerId}/${STORY_FILE_PREFIX}%`}`) as unknown as { id: string; source: string }[] : [];
  const original = new Map(copies.map((c) => [c.id, c.source]));

  const extra = new Map(extras.map((r) => [r.id as string, r]));
  const full = new Map(rows.map((r) => [r.p.id, r]));
  const story = new Map(stories.map((s) => [s.work_id, s]));
  const views = new Map(rows.map(({ p, d }) => [p.id, overlay(flatten(p), d?.patch ?? {}, d?.base ?? {})]));
  // 게시하면 바뀔 3D 버전의 번호
  const pending = [...views.values()].filter((o) => o.changed.includes('currentRevisionId')).map((o) => o.values.currentRevisionId as string);
  const numbers = new Map(pending.length ? (await db.select({ id: revisions.id, number: revisions.number }).from(revisions)
    .where(and(inArray(revisions.id, pending), eq(revisions.status, 'ready')))).map((r) => [r.id, r.number]) : []);

  return list.map((w) => {
    const x = extra.get(w.id)!; const { p, d } = full.get(w.id)!; const o = views.get(w.id)!; const s = story.get(w.id);
    const published = w.status === 'published';
    let state: 'none' | 'changed' | 'new' = 'none';
    if (published && s) {
      const shown = visibleStory(storyOf(s.draft));
      if (s.published) state = JSON.stringify(mapMedia(storyOf(s.published), (i) => original.get(i) ?? i)) !== JSON.stringify(shown) ? 'changed' : 'none';
      else if (shown.blocks.length) state = 'new';
    }
    const changes = published ? workChanges({ changed: o.changed, media: { cover: !!x.cover_changed, photos: !!x.photos_changed, pdf: !!x.pdf_changed }, story: state }).length : 0;
    const publishedDate = (p.contentPublishedAt ?? p.publishedAt)?.toISOString() ?? null;
    const visitor = !published || x.hidden || w.visibility === 'private' ? 'private' : changes ? 'older' : w.visibility === 'unlisted' ? 'link' : 'same';
    const pendingNumber = o.changed.includes('currentRevisionId') ? numbers.get(o.values.currentRevisionId as string) : undefined;
    return {
      ...w, title: o.values.title as string, category: o.values.category as string, kind: o.values.kind as string, method: o.values.productionMethod as string | null,
      current: pendingNumber ?? w.current, changes, visitor, linkOnly: published && w.visibility === 'unlisted', publishedDate,
      last: lastWork({ status: w.status, updated: w.updatedAt, published: published && !changes ? publishedDate : null,
        areas: [['story', s?.updated_at], ['journal', x.journal_at], ['photos', x.photo_at], ['model', x.model_at], [areaOf(d?.editArea ?? ''), d?.updatedAt]] }),
      photos: x.photos as number, firstPhoto: x.first_photo ? mediaUrl(x.first_photo as string) : null,
    };
  });
}

/** 마지막 작업: 어디를 언제. 게시본 그대로이고 게시한 뒤로 손대지 않았으면(published) '게시' */
export function lastWork(w: { status: string; updated: string; published: string | null; areas: [WorkArea, unknown][] }): { area: WorkArea; at: string } {
  if (w.status === 'archived') return { area: 'archive', at: w.updated };
  let area: WorkArea = 'basic'; let at = 0;
  for (const [a, v] of w.areas) { const n = v ? new Date(v as string).getTime() : 0; if (n > at) { at = n; area = a; } }
  const whole = new Date(w.updated).getTime(); // 작품 줄 자체를 고친 때
  if (whole - at > SAME_MOMENT) { at = whole; area = 'basic'; }
  const published = w.published ? new Date(w.published).getTime() : 0;
  if (published && at - published <= SAME_MOMENT) { at = published; area = 'publish'; }
  return { area, at: new Date(at).toISOString() };
}

export type StudioPost = {
  id: string; kind: string; body: string; visibility: string; createdAt: string; editedAt: string | null; projectId: string | null; project: string | null; thumb: string | null;
  likes: number; comments: number; revision: number | null; pins: number; hidden: boolean;
};

export async function studioPosts(authorId: string): Promise<StudioPost[]> {
  const rows = await db.execute(sql`
    select po.id, po.kind, po.body, po.visibility, po.created_at, po.edited_at, po.project_id, pr.title as project, rv.number as revision, (po.hidden_at is not null) as hidden,
      (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1) as thumb,
      (select count(*)::int from likes where post_id = po.id) as likes,
      (select count(*)::int from comments where target_kind = 'post' and target_id = po.id and deleted_at is null) as comments,
      (select count(*)::int from annotations a join comments c on c.id = a.comment_id where a.origin_post_id = po.id and c.deleted_at is null) as pins
    from posts po left join projects pr on pr.id = po.project_id left join revisions rv on rv.id = po.revision_id
    where po.author_id = ${authorId} order by coalesce(po.edited_at, po.created_at) desc`) as unknown as Row[];
  return rows.map((r) => ({
    id: r.id as string, kind: r.kind as string, body: r.body as string, visibility: r.visibility as string, createdAt: iso(r.created_at), editedAt: r.edited_at ? iso(r.edited_at) : null,
    projectId: r.project_id as string | null, project: r.project as string | null, thumb: r.thumb ? mediaUrl(r.thumb as string) : null,
    likes: r.likes as number, comments: r.comments as number, revision: r.revision as number | null, pins: r.pins as number, hidden: !!r.hidden,
  }));
}

export type BuildLogRow = { id: string; title: string; visibility: string; hidden: boolean; at: string; thumb: string | null };
/**
 * 작품 화면 개요 탭의 제작 기록 카드 (D23): 이 작품에 연결한 내 progress 게시물의 최근 rows개와 전체 수.
 * 기준은 studioPosts(= /studio/posts?project=&type=progress 목록)와 같다 — 초안 · 나만 보기도 세고, 순서는 고친 날 · 만든 날 최신순.
 * 공개 작품 페이지의 Build Log(postsForProject)는 종류를 가리지 않고 공개 글만 보여 주므로 따로 둔다.
 */
export async function buildLogFor(ownerId: string, projectId: string, rows: number): Promise<{ total: number; rows: BuildLogRow[] }> {
  const list = await db.execute(sql`
    select po.id, po.body, po.visibility, (po.hidden_at is not null) as hidden, coalesce(po.edited_at, po.created_at) as at,
      (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1) as thumb,
      count(*) over ()::int as total
    from posts po where po.author_id = ${ownerId} and po.project_id = ${projectId} and po.kind = 'progress'
    order by coalesce(po.edited_at, po.created_at) desc, po.id limit ${rows}`) as unknown as Row[];
  if (list.length) return { total: list[0]!.total as number, rows: list.map((r) => ({ id: r.id as string, title: (r.body as string).split('\n')[0]!.trim(), visibility: r.visibility as string, hidden: !!r.hidden, at: iso(r.at), thumb: r.thumb ? mediaUrl(r.thumb as string) : null })) };
  return { total: 0, rows: [] };
}

// ── 부품 이름 (핀이 가리키는 부품 · 색). parts.json을 한 번만 읽는다
const partsCache = new Map<string, PartsFile | null>(); // 값만 둔다 (Promise는 요청 사이에 나누지 않는다 — Workers). 읽는 중인 것은 partsFlight가 요청 안에서만 하나로 묶는다
const partsFlight = singleFlight<PartsFile | null>('studio-parts');
function partsFor(packageKey: string): Promise<PartsFile | null> {
  if (partsCache.has(packageKey)) return Promise.resolve(partsCache.get(packageKey)!);
  return partsFlight(packageKey, async () => {
    const value = await readText(`${packageKey}/parts.json`).then((t) => parsePackageFile('parts', JSON.parse(t))).catch(() => null);
    partsCache.set(packageKey, value);
    if (partsCache.size > 50) partsCache.delete(partsCache.keys().next().value!);
    return value;
  });
}
/** 'Technic Beam 7 · Black' — 패키지에서 부품을 못 찾으면 null */
export async function partLabel(packageKey: string | null, partId: string | null): Promise<string | null> {
  if (!packageKey || !partId) return null;
  const parts = await partsFor(packageKey);
  const i = parts?.instances.find((x) => x.id === partId);
  if (!parts || !i) return null;
  const color = parts.colors.find((c) => c.code === i.color);
  return [parts.parts[i.part]?.name, color?.name].filter(Boolean).join(' · ');
}

export type FeedbackItem = {
  commentId: string; number: number; status: 'open' | 'resolved' | 'needs_review'; body: string; createdAt: string; author: CreatorRef;
  projectId: string; projectTitle: string; targetKind: 'post' | 'project'; targetId: string; postTitle: string | null; revision: number; revisionId: string;
  partName: string | null; rebase: { reason: string } | null; replies: number;
};
export type FeedbackFilter = { status?: string; projectId?: string; postId?: string; revision?: number; author?: string; days?: number };

/** 내 프로젝트들에 달린 3D 주석 (프로젝트 피드백 + 내 게시물에 달린 것) */
export async function feedback(ownerId: string, f: FeedbackFilter = {}): Promise<FeedbackItem[]> {
  const rows = await db.execute(sql`
    select a.comment_id, a.number, a.status, a.rebase, u64_text(a.part_id) as part_id, c.body, c.created_at, c.target_kind, c.target_id, rv.id as revision_id, rv.number as revision, rv.package_key,
      pr.id as project_id, pr.title as project_title, (select left(body, 80) from posts where id = c.target_id and c.target_kind = 'post') as post_title,
      p.user_id, p.handle, p.display_name, (select storage_key from media where id = p.avatar_media_id) as avatar,
      (select count(*)::int from comments r where r.parent_id = c.id and r.deleted_at is null) as replies
    from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id
      join profiles p on p.user_id = c.author_id
    where pr.owner_id = ${ownerId} and ${studioWork()} and c.deleted_at is null and c.hidden_at is null
      ${f.status ? sql`and a.status = ${f.status}` : sql``} ${f.projectId ? sql`and pr.id = ${f.projectId}` : sql``}
      ${f.postId === 'project' ? sql`and c.target_kind = 'project'` : f.postId ? sql`and c.target_kind = 'post' and c.target_id = ${f.postId}` : sql``}
      ${f.revision ? sql`and rv.number = ${f.revision}` : sql``} ${f.author === 'others' ? sql`and c.author_id <> ${ownerId}` : f.author === 'me' ? sql`and c.author_id = ${ownerId}` : sql``}
      ${f.days ? sql`and c.created_at > now() - make_interval(days => ${f.days})` : sql``}
    order by case a.status when 'needs_review' then 0 when 'open' then 1 else 2 end, c.created_at desc limit 200`) as unknown as Row[];
  return Promise.all(rows.map(async (r) => ({
    commentId: r.comment_id as string, number: r.number as number, status: r.status as FeedbackItem['status'], body: r.body as string, createdAt: iso(r.created_at), author: creator(r),
    projectId: r.project_id as string, projectTitle: r.project_title as string, targetKind: r.target_kind as 'post' | 'project', targetId: r.target_id as string, postTitle: r.post_title as string | null,
    revision: r.revision as number, revisionId: r.revision_id as string, partName: await partLabel(r.package_key as string | null, r.part_id as string | null),
    rebase: r.rebase as { reason: string } | null, replies: r.replies as number,
  })));
}

/** 상태별 개수 (필터 탭) */
export async function feedbackCounts(ownerId: string): Promise<Record<'all' | 'open' | 'needs_review' | 'resolved', number>> {
  const rows = await db.execute(sql`select a.status, count(*)::int as n from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id
    join projects pr on pr.id = rv.project_id where pr.owner_id = ${ownerId} and ${studioWork()} and c.deleted_at is null and c.hidden_at is null group by a.status`) as unknown as { status: string; n: number }[];
  const m = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return { all: (m.open ?? 0) + (m.needs_review ?? 0) + (m.resolved ?? 0), open: m.open ?? 0, needs_review: m.needs_review ?? 0, resolved: m.resolved ?? 0 };
}

export type ThreadReply = { id: string; body: string; createdAt: string; author: CreatorRef; mine: boolean };
/** 피드백 하나의 답글 (오래된 것부터) */
export async function feedbackReplies(ownerId: string, commentId: string): Promise<ThreadReply[]> {
  const rows = await db.execute(sql`select r.id, r.body, r.created_at, p.user_id, p.handle, p.display_name, (select storage_key from media where id = p.avatar_media_id) as avatar
    from comments r join profiles p on p.user_id = r.author_id where r.parent_id = ${commentId} and r.deleted_at is null order by r.created_at`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, body: r.body as string, createdAt: iso(r.created_at), author: creator(r), mine: r.user_id === ownerId }));
}

/** 피드백 필터에 쓰는 내 게시물 (3D가 붙은 것만) */
export async function postsWith3d(ownerId: string): Promise<{ id: string; title: string }[]> {
  const rows = await db.execute(sql`select id, left(body, 60) as title from posts where author_id = ${ownerId} and revision_id is not null order by created_at desc limit 50`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: (r.title as string) || 'Untitled post' }));
}

export async function studioStats(ownerId: string) {
  const [r] = await db.execute(sql`select
      (select count(*)::int from projects where owner_id = ${ownerId} and ${studioWork('projects')}) as projects,
      (select count(*)::int from projects where owner_id = ${ownerId} and status = 'published') as published,
      (select count(*)::int from posts where author_id = ${ownerId}) as posts,
      (select count(*)::int from follows where followee_id = ${ownerId}) as followers,
      (select count(*)::int from follows where followee_id = ${ownerId} and created_at > now() - interval '7 days') as followers7,
      (select count(*)::int from likes l join posts po on po.id = l.post_id where po.author_id = ${ownerId} and l.created_at > now() - interval '30 days') as likes30,
      (select count(*)::int from projects where owner_id = ${ownerId} and status = 'draft' and ${studioWork('projects')}) as draft_projects,
      (select count(*)::int from posts where author_id = ${ownerId} and visibility = 'draft') as draft_posts,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id where pr.owner_id = ${ownerId} and a.status = 'open') as open,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id where pr.owner_id = ${ownerId} and a.status = 'needs_review') as review,
      (select count(*)::int from notifications where user_id = ${ownerId} and read_at is null) as unread`) as unknown as Row[];
  return r as { projects: number; published: number; posts: number; followers: number; followers7: number; likes30: number; draft_projects: number; draft_posts: number; open: number; review: number; unread: number };
}

export type Conversion = {
  revisionId: string; projectId: string; projectTitle: string; number: number; fileName: string; status: 'uploaded' | 'converting' | 'failed' | 'ready';
  progress: Progress | null; createdAt: string; failure: { step: string; message: string } | null;
};
/** 지금 변환 중인 (또는 방금 실패한) 버전 하나 — 대시보드 카드 */
export async function currentConversion(ownerId: string): Promise<Conversion | null> {
  const [r] = await db.execute(sql`select rv.id, rv.number, rv.status, rv.progress, rv.created_at, rv.failure, rv.source_file_name, pr.id as project_id, pr.title
    from revisions rv join projects pr on pr.id = rv.project_id
    where pr.owner_id = ${ownerId} and ${studioWork()} and (rv.status in ('uploaded', 'converting') or (rv.status = 'failed' and rv.created_at > now() - interval '1 day'))
    order by rv.created_at desc limit 1`) as unknown as Row[];
  if (!r) return null;
  return { revisionId: r.id as string, projectId: r.project_id as string, projectTitle: r.title as string, number: r.number as number, fileName: r.source_file_name as string,
    status: r.status as Conversion['status'], progress: r.progress as Progress | null, createdAt: iso(r.created_at), failure: r.failure as Conversion['failure'] };
}

export type WorkItem = { kind: 'project' | 'post'; id: string; title: string; status: string; detail: string; thumb: string | null; updatedAt: string };
/** 이어서 할 것: 최근 손댄 프로젝트와 임시 저장한 게시물 */
export async function continueWorking(ownerId: string): Promise<WorkItem[]> {
  const rows = await db.execute(sql`
    (select 'project' as kind, pr.id, pr.title, pr.status::text as status, pr.updated_at as at, (select storage_key from media where id = pr.cover_media_id) as thumb,
      (select case when rv.status in ('uploaded', 'converting') then 'v' || rv.number || ' converting' when rv.status = 'failed' then 'v' || rv.number || ' failed' else null end
        from revisions rv where rv.project_id = pr.id order by rv.number desc limit 1) as detail
      from projects pr where pr.owner_id = ${ownerId} and pr.status <> 'archived' and ${studioWork()} order by pr.updated_at desc limit 3)
    union all
    (select 'post', po.id, left(po.body, 80), po.visibility::text, coalesce(po.edited_at, po.created_at), (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1),
      initcap(po.kind::text) from posts po where po.author_id = ${ownerId} and po.visibility = 'draft' order by po.created_at desc limit 3)
    order by at desc limit 4`) as unknown as Row[];
  return rows.map((r) => ({ kind: r.kind as 'project' | 'post', id: r.id as string, title: (r.title as string) || 'Untitled post', status: r.status as string,
    detail: (r.detail as string | null) ?? '', thumb: r.thumb ? mediaUrl(r.thumb as string) : null, updatedAt: iso(r.at) }));
}

// ── 모델 버전 화면
export type VersionRow = {
  id: string; number: number; label: string; status: 'uploaded' | 'converting' | 'ready' | 'failed'; isCurrent: boolean; createdAt: string; fileName: string; fileBytes: number | null;
  partCount: number | null; capabilities: { view3d: boolean; partSelection: boolean; poses: boolean; steps?: boolean } | null; failure: { step: string; message: string; detail?: unknown } | null;
  progress: Progress | null; pins: number; review: number;
  /** 기본 시점 (05-06) · 맞추지 못한 부품 (05-07, null이면 알 수 없음) */
  camera: SavedCamera | null; unmatched: RevisionUnmatched | null;
};
export type Impact = { candidate: number; follow: number; review: (FeedbackItem & { reason: string })[]; stay: number; stayVersions: number[]; ready: boolean };

export async function versionsFor(ownerId: string, projectId: string) {
  if (!/^[0-9a-f-]{36}$/.test(projectId)) return null;
  const [p] = await db.execute(sql`select pr.id, pr.title, pr.status, pr.current_revision_id, (select storage_key from media where id = pr.cover_media_id) as cover from projects pr where pr.id = ${projectId} and pr.owner_id = ${ownerId}`) as unknown as Row[];
  if (!p) return null;
  const rows = await db.execute(sql`select rv.*, (select count(*)::int from annotations a join comments c on c.id = a.comment_id where a.revision_id = rv.id and c.deleted_at is null) as pins,
      (select count(*)::int from annotations a join comments c on c.id = a.comment_id where a.revision_id = rv.id and c.deleted_at is null and a.status = 'needs_review') as review
    from revisions rv where rv.project_id = ${projectId} order by rv.number desc`) as unknown as Row[];
  const versions: VersionRow[] = await Promise.all(rows.map(async (r) => ({
    id: r.id as string, number: r.number as number, label: r.label as string, status: r.status as VersionRow['status'], isCurrent: r.id === p.current_revision_id, createdAt: iso(r.created_at),
    fileName: r.source_file_name as string, fileBytes: await exists(r.source_file_key as string), partCount: r.part_count as number | null,
    capabilities: r.capabilities as VersionRow['capabilities'], failure: r.failure as VersionRow['failure'], progress: r.progress as Progress | null, pins: r.pins as number, review: r.review as number,
    camera: (r.camera as SavedCamera | null) ?? null, unmatched: (r.unmatched as RevisionUnmatched | null) ?? null,
  })));
  const current = versions.find((v) => v.isCurrent) ?? null;
  // 현재보다 새 버전 (올리는 중이거나 아직 현재로 안 정한 것) — 그 버전이 현재가 되면 핀이 어떻게 되는지
  const candidate = versions.find((v) => (!current || v.number > current.number) && v.status !== 'failed') ?? null;
  let impact: Impact | null = null;
  if (candidate && current) {
    const pre = await previewRebase(db, projectId, candidate.id);
    const items = pre.review.length ? await feedback(ownerId, { projectId }) : [];
    const review = pre.review.map((x) => ({ ...items.find((i) => i.commentId === x.commentId)!, reason: x.reason })).filter((x) => x.commentId);
    const old = versions.filter((v) => v.number < current.number && v.pins > 0);
    impact = { candidate: candidate.number, follow: pre.follow, review, stay: old.reduce((n, v) => n + v.pins, 0), stayVersions: old.map((v) => v.number).reverse(), ready: pre.ready };
  }
  return { project: { id: p.id as string, title: p.title as string, status: p.status as string, cover: p.cover ? mediaUrl(p.cover as string) : null }, versions, current, candidate, impact };
}

/** 프로젝트에 직접 올린 사진만 (게시물 사진 제외) */
/**
 * 고치는 쪽 갤러리의 한 장 (주인만 보는 Studio 화면). mime = 다듬은 파일의 형식을 정한다(PNG는 PNG).
 * original = 다듬은 사진(media.source_media_id, 0064)이면 그 최초 원본 — 빠른 편집은 늘 이 원본에서 다시 자르고, 있을 때만 "Restore original"이 보인다.
 * crop = 그때의 모양 · 위치 · 돌림 (다시 열면 이어서). 공개 응답(mediaJson)에는 이 칸들이 없다
 */
export type StudioPhoto = MediaRef & { mime: string; original: { id: string; url: string; mime: string } | null; crop: { crop: CropRect; rotate: Rotation } | null };
export async function projectPhotos(projectId: string): Promise<StudioPhoto[]> {
  const rows = await db.execute(sql`select ${mediaJson(sql`pm.media_id`)} as m, me.mime, me.derivation,
      case when o.id is not null then jsonb_build_object('id', o.id, 'key', o.storage_key, 'mime', o.mime) end as original
    from project_media pm join media me on me.id = pm.media_id left join media o on o.id = me.source_media_id and o.owner_id = me.owner_id
    where pm.project_id = ${projectId} order by pm.position`) as unknown as { m: Parameters<typeof toMedia>[0]; mime: string; derivation: MediaDerivation | null; original: { id: string; key: string; mime: string } | null }[];
  return rows.filter((r) => r.m).map((r) => ({
    ...toMedia(r.m)!, mime: r.mime,
    original: r.original ? { id: r.original.id, url: mediaUrl(r.original.key), mime: r.original.mime } : null,
    crop: r.original && r.derivation?.kind === 'crop' ? { crop: r.derivation.crop, rotate: r.derivation.rotate as Rotation } : null,
  }));
}

/** 편집 화면 오른쪽: 3D 댓글 수 · 설명서 PDF · 원본 파일 크기 */
export async function projectEditExtras(projectId: string) {
  const [r] = await db.execute(sql`select
      (select count(*)::int from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id where rv.project_id = ${projectId} and c.deleted_at is null and a.status = 'open') as open_pins,
      (select ${mediaJson(sql`pr.cover_media_id`)} from projects pr where pr.id = ${projectId}) as cover`) as unknown as Row[];
  // 표지는 고치는 쪽 (공개된 프로젝트면 아직 공개 안 됐을 수 있다)
  return { openPins: (r?.open_pins as number) ?? 0, pdfs: await studioPdfs(projectId), draftCover: toMedia(r?.cover as Parameters<typeof toMedia>[0]) };
}

export type StudioPdf = { revisionId: string | null; number: number | null; isCurrent: boolean; url: string | null; bytes: number; retired: boolean; pending: 'new' | 'replaced' | 'removed' | null; live: boolean };
/** 이 프로젝트의 설명서 PDF들 (버전마다 하나, 10-06) — 고치는 쪽 기준, 남에게 아직 안 보이는 고침은 pending */
export async function studioPdfs(projectId: string): Promise<StudioPdf[]> {
  const rows = await db.execute(sql`select ip.revision_id, rv.number, (rv.id is not null and rv.id = pr.current_revision_id) as is_current, ip.retired_at, ip.media_id, ip.published_media_id,
      mw.storage_key as key, coalesce(mw.bytes, mp.bytes) as bytes, mp.storage_key as pub_key
    from instruction_pdfs ip join projects pr on pr.id = ip.project_id left join revisions rv on rv.id = ip.revision_id
      left join media mw on mw.id = ip.media_id left join media mp on mp.id = ip.published_media_id
    where ip.project_id = ${projectId} order by rv.number desc nulls last`) as unknown as Row[];
  return rows.map((r) => ({
    revisionId: r.revision_id as string | null, number: r.number as number | null, isCurrent: !!r.is_current, url: r.key ? mediaUrl(r.key as string) : null, bytes: Number(r.bytes ?? 0), retired: !!r.retired_at,
    pending: r.media_id === r.published_media_id ? null : !r.media_id ? 'removed' : r.published_media_id ? 'replaced' : 'new', live: !!r.published_media_id,
  }));
}

/** 게시물 편집에 쓰는 내 프로젝트 · 버전 목록 (준비된 버전만 붙일 수 있다) */
export async function projectsForPosts(ownerId: string) {
  const rows = await db.execute(sql`select pr.id, pr.title, pr.current_revision_id,
      coalesce((select jsonb_agg(jsonb_build_object('id', rv.id, 'number', rv.number, 'label', rv.label, 'partCount', rv.part_count, 'isCurrent', rv.id = pr.current_revision_id) order by rv.number desc)
        from revisions rv where rv.project_id = pr.id and rv.status = 'ready'), '[]') as versions,
      (select storage_key from media where id = pr.cover_media_id) as cover
    from projects pr where pr.owner_id = ${ownerId} and ${studioWork()} order by pr.updated_at desc`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, cover: r.cover ? mediaUrl(r.cover as string) : null,
    versions: r.versions as { id: string; number: number; label: string; partCount: number | null; isCurrent: boolean }[], has3d: !!r.current_revision_id }));
}

/** 새 글에 미리 붙일 내 media (Media Lab 결과로 글쓰기): 내 것 · 이미지 · 영상만, 아니면 null (남의 것 · 없는 것 · 음원 · 문서) */
export async function ownMediaForPost(ownerId: string, id: unknown) {
  if (!isUuid(id)) return null; // uuid 모양이 아닌 값은 DB에 넣지 않는다 (uuid 열이라 500이 난다)
  const [r] = await db.execute(sql`select ${mediaJson(sql`x.id`)} as m from media x where x.id = ${id} and x.owner_id = ${ownerId} and x.kind in ('image', 'render', 'video')`) as unknown as Row[];
  return toMedia(r?.m as Parameters<typeof toMedia>[0]);
}

export async function postForEdit(authorId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await db.execute(sql`select po.id, po.kind, po.body, po.visibility, po.project_id, po.revision_id, po.preset,
      coalesce((select jsonb_agg(${mediaJson(sql`pm.media_id`)} order by pm.position) from post_media pm where pm.post_id = po.id), '[]') as media,
      (select ${mediaJson(sql`(po.preset->>'posterMediaId')::uuid`)}) as poster
    from posts po where po.id = ${id} and po.author_id = ${authorId}`) as unknown as Row[];
  if (!r) return null;
  return { id: r.id as string, kind: r.kind as string, body: r.body as string, visibility: r.visibility as string, projectId: r.project_id as string | null,
    revisionId: r.revision_id as string | null, with3d: !!r.revision_id, preset: (r.preset as PostPreset | null) ?? null, poster: toMedia(r.poster as Parameters<typeof toMedia>[0]),
    media: (r.media as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean) };
}
export type PostPreset = {
  camera?: { position: [number, number, number]; target: [number, number, number]; fov: number }; posterMediaId?: string;
  background?: 'studio_light' | 'studio_dark' | 'transparent'; allowAnnotations: boolean; showPartInfo: boolean;
};

/** Studio 첫 화면 (D1 · S01): 첫 작품의 이름 · 분류 · 표지 — 변환을 기다리는 동안 할 일 */
export type FirstWork = { id: string; title: string; category: string; cover: boolean };
export async function firstWork(projectId: string | null): Promise<FirstWork | null> {
  if (!projectId) return null;
  const [r] = await db.execute(sql`select id, title, category, cover_media_id is not null as cover from projects where id = ${projectId}`) as unknown as Row[];
  return r ? { id: r.id as string, title: r.title as string, category: r.category as string, cover: r.cover as boolean } : null;
}

/** "What visitors will see": 다른 사람의 공개 작품 중 표지가 있는 둘 (많이 저장된 것부터). 없으면 빈 목록 — 화면이 그 칸을 뺀다 */
export type SampleWork = { id: string; title: string; cover: string; by: string };
export async function sampleWorks(viewerId: string): Promise<SampleWork[]> {
  const rows = await db.execute(sql`
    select pr.id, pr.title, m.storage_key as cover, p.display_name as by from projects pr
      join media m on m.id = ${liveCover()} join profiles p on p.user_id = pr.owner_id
    where ${projectPublic()} and pr.owner_id <> ${viewerId}
    order by (select count(*) from saves s where s.target_kind = 'project' and s.target_id = pr.id) desc, pr.published_at desc limit 2`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, cover: mediaUrl(r.cover as string), by: r.by as string }));
}

