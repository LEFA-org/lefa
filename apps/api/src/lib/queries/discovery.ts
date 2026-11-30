import { projectPublic } from './shared';
import { sql } from 'drizzle-orm';
import { db } from '../db';

export async function trendingTags(limit = 9): Promise<string[]> {
  const rows = await db.execute(sql`select t as tag, count(*) as n from projects pr, unnest(pr.tags) t where ${projectPublic()} group by t order by n desc, t limit ${limit}`) as unknown as { tag: string }[];
  return rows.map((r) => r.tag);
}

/** 검색어가 들어간 태그 — 많이 쓰인 순 */
export async function matchingTags(q: string, limit = 4): Promise<string[]> {
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.execute(sql`select t as tag, count(*) as n from projects pr, unnest(pr.tags) t where ${projectPublic()} and t ilike ${like} group by t order by n desc, t limit ${limit}`) as unknown as { tag: string }[];
  return rows.map((r) => r.tag);
}
