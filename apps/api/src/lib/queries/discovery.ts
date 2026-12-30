import { projectPublic, suspended } from './shared';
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

/**
 * 오타 교정 (03-03): 검색어의 낱말마다, 공개 작품의 제목 · 분류 · 태그와 창작자 핸들에 나오는 낱말 중 가장 비슷한 것으로 바꾼다 (pg_trgm similarity ≥ 0.3).
 * 그대로 있는 낱말 · 두 글자 이하는 두고, 바꾼 것이 없으면 null
 */
export async function spellingSuggestion(q: string): Promise<string | null> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const vocab = sql`select distinct lower(w) as w from (
      select regexp_split_to_table(pr.title || ' ' || pr.category || ' ' || array_to_string(pr.tags, ' '), '[^[:alnum:]]+') as w from projects pr where ${projectPublic()}
      union all select p.handle from profiles p where p.handle is not null and not p.public_hold and not ${suspended(sql`p.user_id`)}) v where length(w) >= 3`;
  let changed = false; const out: string[] = [];
  for (const w of words) {
    if (w.length < 3) { out.push(w); continue; }
    const [hit] = await db.execute(sql`with v as (${vocab}) select w from v where w = ${w} or similarity(w, ${w}) >= 0.3
      order by (w = ${w}) desc, similarity(w, ${w}) desc, length(w) limit 1`) as unknown as { w: string }[];
    if (hit && hit.w !== w) { out.push(hit.w); changed = true; } else out.push(w);
  }
  return changed ? out.join(' ') : null;
}
