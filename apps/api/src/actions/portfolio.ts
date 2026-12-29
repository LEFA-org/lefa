// 전시관 (A02): 초안 저장 · 게시 · 게시 내리기. CREATOR_SPACE_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { eq, sql } from 'drizzle-orm';
import { portfolios, type PortfolioContent } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { contentError } from '@api/lib/content-filter';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { db } from '@api/lib/db';
import { contentLimitError, normalizeContent } from '@api/lib/portfolio-content';
import { studioWork } from '@api/lib/visibility';
import { revalidatePath } from '@api/request';

export type PortfolioState = { ok?: boolean; error?: string };

/** 내 작품이 아닌 id는 버린다. 잠깐 비공개로 돌린 내 작품은 남겨 둔다 (보여 줄 때 거른다) */
async function cleaned(userId: string, raw: unknown): Promise<{ content: PortfolioContent } | { error: string }> {
  const c = normalizeContent(raw);
  const error = contentLimitError(c);
  if (error) return { error };
  const want = [...new Set([...c.featuredIds, ...(c.startPoint ? [c.startPoint.projectId] : [])])];
  const mine = new Set(want.length ? (await db.execute(sql`select pr.id from projects pr where pr.owner_id = ${userId} and pr.status <> 'archived' and ${studioWork()}
    and pr.id in (${sql.join(want.map((i) => sql`${i}::uuid`), sql`, `)})`) as unknown as { id: string }[]).map((r) => r.id) : []);
  return { content: { ...c, featuredIds: c.featuredIds.filter((i) => mine.has(i)), startPoint: c.startPoint && mine.has(c.startPoint.projectId) ? c.startPoint : null } };
}

async function write(userId: string, content: PortfolioContent, publish: boolean) {
  const set = { draft: content, updatedAt: new Date(), ...(publish ? { published: content, publishedAt: new Date() } : {}) };
  await db.insert(portfolios).values({ userId, ...set }).onConflictDoUpdate({ target: portfolios.userId, set });
}

async function save(raw: unknown, publish: boolean): Promise<PortfolioState> {
  const v = await getViewer();
  if (!v || !creatorSpaceOn()) return { error: 'Log in first.' };
  const r = await cleaned(v.id, raw);
  if ('error' in r) return r;
  if (publish) { // 방문자에게 보이는 글은 게시하는 자리에서 거른다
    const rude = contentError(r.content.tagline, r.content.philosophy, ...r.content.interests);
    if (rude) return { error: rude };
  }
  await write(v.id, r.content, publish);
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function savePortfolioDraft(content: PortfolioContent): Promise<PortfolioState> {
  return save(content, false);
}

/** 화면에 보이는 것을 그대로 게시한다 (저장이 늦게 도착해 옛 초안이 게시되지 않게 내용을 함께 받는다) */
export async function publishPortfolio(content: PortfolioContent): Promise<PortfolioState> {
  return save(content, true);
}

/** 게시를 내리면 공개 프로필은 예전 화면으로 돌아간다. 초안은 남는다 */
export async function unpublishPortfolio(): Promise<PortfolioState> {
  const v = await getViewer();
  if (!v || !creatorSpaceOn()) return { error: 'Log in first.' };
  await db.update(portfolios).set({ published: null, publishedAt: null, updatedAt: new Date() }).where(eq(portfolios.userId, v.id));
  revalidatePath('/', 'layout');
  return { ok: true };
}
