// 쓰기 전에 보는 공통 규칙 — 볼 수 있는 대상에만 댓글 · 좋아요 · 저장을 남긴다. 웹 액션과 Litor API가 같이 쓴다
// (읽기 쿼리의 postVisible · projectVisible · blockedBetween과 같은 기준)
import { sql } from 'drizzle-orm';
import type { ProjectPermissions } from '@lefa/db';
import { db } from './db';
import { blockedBetween, postVisible, projectVisible } from './queries/shared';

export type TargetKind = 'post' | 'project';
export type Target = { ownerId: string; allowComments: boolean };

/** viewerId가 볼 수 있으면 대상의 주인과 댓글 허용 여부. 없거나 · 비공개거나 · 서로 차단했으면 null */
export async function visibleTarget(viewerId: string, kind: TargetKind, id: string): Promise<Target | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (kind === 'post') {
    const [r] = await db.execute(sql`select po.author_id from posts po where po.id = ${id} and ${postVisible(viewerId)}`) as unknown as { author_id: string }[];
    return r ? { ownerId: r.author_id, allowComments: true } : null;
  }
  const [r] = await db.execute(sql`select pr.owner_id, pr.permissions from projects pr where pr.id = ${id} and ${projectVisible(viewerId)} and not ${blockedBetween(viewerId, sql`pr.owner_id`)}`) as unknown as { owner_id: string; permissions: ProjectPermissions | null }[];
  return r ? { ownerId: r.owner_id, allowComments: r.permissions?.allowComments !== false } : null;
}

/** 둘 중 한 사람이 다른 사람을 차단했는지 */
export async function isBlocked(a: string, b: string): Promise<boolean> {
  const [r] = await db.execute(sql`select ${blockedBetween(a, sql`${b}::uuid`)} as blocked`) as unknown as { blocked: boolean }[];
  return !!r?.blocked;
}

/** 1분에 댓글 10개까지 (도배 막기) */
export const COMMENT_LIMIT = { perMinute: 10 };
export async function commentingTooFast(authorId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select count(*)::int as n from comments where author_id = ${authorId} and created_at > now() - interval '1 minute'`) as unknown as { n: number }[];
  return (r?.n ?? 0) >= COMMENT_LIMIT.perMinute;
}
