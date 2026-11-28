import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '../db';

export async function trendingTags(limit = 9): Promise<string[]> {
  const rows = await db.execute(sql`select t as tag, count(*) as n from projects pr, unnest(pr.tags) t where pr.status = 'published' group by t order by n desc, t limit ${limit}`) as unknown as { tag: string }[];
  return rows.map((r) => r.tag);
}
