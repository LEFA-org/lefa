import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import { mediaUrl } from '../storage';
import { toneFor, type CreatorRef } from '../view';

type Row = Record<string, unknown>;

export type StudioProject = { id: string; title: string; status: string; kind: string; category: string; cover: string | null; updatedAt: string; current: number | null; versions: number; converting: number; failed: number; open: number; review: number; saves: number };

export async function studioProjects(ownerId: string): Promise<StudioProject[]> {
  const rows = await db.execute(sql`
    select pr.id, pr.title, pr.status, pr.kind, pr.category, pr.updated_at, (select storage_key from media where id = pr.cover_media_id) as cover,
      (select number from revisions where id = pr.current_revision_id) as current,
      (select count(*)::int from revisions where project_id = pr.id) as versions,
      (select count(*)::int from revisions where project_id = pr.id and status in ('uploaded', 'converting')) as converting,
      (select count(*)::int from revisions where project_id = pr.id and status = 'failed') as failed,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id where rv.project_id = pr.id and a.status = 'open') as open,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id where rv.project_id = pr.id and a.status = 'needs_review') as review,
      (select count(*)::int from saves where target_kind = 'project' and target_id = pr.id) as saves
    from projects pr where pr.owner_id = ${ownerId} order by pr.updated_at desc`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, status: r.status as string, kind: r.kind as string, category: r.category as string, cover: r.cover ? mediaUrl(r.cover as string) : null,
    updatedAt: new Date(r.updated_at as string).toISOString(), current: r.current as number | null, versions: r.versions as number, converting: r.converting as number, failed: r.failed as number, open: r.open as number, review: r.review as number, saves: r.saves as number }));
}

export type StudioPost = { id: string; kind: string; body: string; visibility: string; createdAt: string; project: string | null; thumb: string | null; likes: number; comments: number };

export async function studioPosts(authorId: string): Promise<StudioPost[]> {
  const rows = await db.execute(sql`
    select po.id, po.kind, po.body, po.visibility, po.created_at, pr.title as project,
      (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1) as thumb,
      (select count(*)::int from likes where post_id = po.id) as likes,
      (select count(*)::int from comments where target_kind = 'post' and target_id = po.id and deleted_at is null) as comments
    from posts po left join projects pr on pr.id = po.project_id where po.author_id = ${authorId} order by po.created_at desc`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, kind: r.kind as string, body: r.body as string, visibility: r.visibility as string, createdAt: new Date(r.created_at as string).toISOString(),
    project: r.project as string | null, thumb: r.thumb ? mediaUrl(r.thumb as string) : null, likes: r.likes as number, comments: r.comments as number }));
}

export type FeedbackItem = {
  commentId: string; number: number; status: 'open' | 'resolved' | 'needs_review'; body: string; createdAt: string; author: CreatorRef;
  projectId: string; projectTitle: string; targetKind: 'post' | 'project'; targetId: string; revision: number; partName: string | null; rebase: { reason: string } | null; replies: number;
};

/** 내 프로젝트들에 달린 3D 주석 (프로젝트 피드백 + 내 게시물에 달린 것) */
export async function feedback(ownerId: string, status?: string, projectId?: string): Promise<FeedbackItem[]> {
  const rows = await db.execute(sql`
    select a.comment_id, a.number, a.status, a.rebase, c.body, c.created_at, c.target_kind, c.target_id, rv.number as revision, pr.id as project_id, pr.title as project_title,
      p.user_id as author_id, p.handle, p.display_name, (select storage_key from media where id = p.avatar_media_id) as avatar,
      (select count(*)::int from comments r where r.parent_id = c.id and r.deleted_at is null) as replies
    from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id
      join profiles p on p.user_id = c.author_id
    where pr.owner_id = ${ownerId} and c.deleted_at is null
      ${status ? sql`and a.status = ${status}` : sql``} ${projectId ? sql`and pr.id = ${projectId}` : sql``}
    order by case a.status when 'needs_review' then 0 when 'open' then 1 else 2 end, c.created_at desc limit 200`) as unknown as Row[];
  return rows.map((r) => ({
    commentId: r.comment_id as string, number: r.number as number, status: r.status as FeedbackItem['status'], body: r.body as string, createdAt: new Date(r.created_at as string).toISOString(),
    author: { id: r.author_id as string, handle: r.handle as string | null, displayName: r.display_name as string, avatarUrl: r.avatar ? mediaUrl(r.avatar as string) : null, tone: toneFor(r.author_id as string) },
    projectId: r.project_id as string, projectTitle: r.project_title as string, targetKind: r.target_kind as 'post' | 'project', targetId: r.target_id as string, revision: r.revision as number,
    partName: null, rebase: r.rebase as { reason: string } | null, replies: r.replies as number,
  }));
}

export async function studioStats(ownerId: string) {
  const [r] = await db.execute(sql`select
      (select count(*)::int from projects where owner_id = ${ownerId}) as projects,
      (select count(*)::int from projects where owner_id = ${ownerId} and status = 'published') as published,
      (select count(*)::int from posts where author_id = ${ownerId}) as posts,
      (select count(*)::int from follows where followee_id = ${ownerId}) as followers,
      (select count(*)::int from likes l join posts po on po.id = l.post_id where po.author_id = ${ownerId} and l.created_at > now() - interval '30 days') as likes30,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id where pr.owner_id = ${ownerId} and a.status = 'open') as open,
      (select count(*)::int from annotations a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id where pr.owner_id = ${ownerId} and a.status = 'needs_review') as review`) as unknown as Row[];
  return r as { projects: number; published: number; posts: number; followers: number; likes30: number; open: number; review: number };
}

import type { MediaRef } from '../view';
import { mediaJson, toMedia } from './shared';

/** 프로젝트에 직접 올린 사진만 (게시물 사진 제외) */
export async function projectPhotos(projectId: string): Promise<MediaRef[]> {
  const rows = await db.execute(sql`select ${mediaJson(sql`pm.media_id`)} as m from project_media pm where pm.project_id = ${projectId} order by pm.position`) as unknown as { m: Parameters<typeof toMedia>[0] }[];
  return rows.map((r) => toMedia(r.m)!).filter(Boolean);
}

export async function postForEdit(authorId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await db.execute(sql`select po.id, po.kind, po.body, po.visibility, po.project_id, po.revision_id,
      coalesce((select jsonb_agg(${mediaJson(sql`pm.media_id`)} order by pm.position) from post_media pm where pm.post_id = po.id), '[]') as media
    from posts po where po.id = ${id} and po.author_id = ${authorId}`) as unknown as Record<string, unknown>[];
  if (!r) return null;
  return { id: r.id as string, kind: r.kind as string, body: r.body as string, visibility: r.visibility as string, projectId: r.project_id as string | null, with3d: !!r.revision_id,
    media: (r.media as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean) };
}
