// 프로젝트를 만들고 공개 상태를 바꾸는 규칙 — Studio · 가져오기 · Litor API가 같이 쓴다
import { and, eq, sql } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { db } from './db';

export const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';

/** 그 사람의 프로젝트 사이에서 겹치지 않는 주소 이름 */
export async function uniqueSlug(ownerId: string, title: string): Promise<string> {
  const slug = slugify(title);
  const taken = await db.select({ s: projects.slug }).from(projects).where(and(eq(projects.ownerId, ownerId), sql`${projects.slug} like ${slug + '%'}`));
  return taken.some((t) => t.s === slug) ? `${slug}-${taken.length + 1}` : slug;
}

type Status = (typeof projects.$inferSelect)['status'];

/** 상태를 바꿀 때 함께 바뀌는 값: 처음 공개할 때만 publishedAt을 남긴다 */
export function statusChange(p: { publishedAt: Date | null }, status: Status) {
  return { status, publishedAt: status === 'published' ? (p.publishedAt ?? new Date()) : p.publishedAt, updatedAt: new Date() };
}
