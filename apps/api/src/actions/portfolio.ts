// 전시관 (A02): 초안 저장 · 게시 · 게시 내리기. CREATOR_SPACE_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { and, eq, sql } from 'drizzle-orm';
import { portfolios, type PortfolioContent, type PortfolioFrozen } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { contentError } from '@api/lib/content-filter';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { STALE, unchanged } from '@api/lib/creator-works';
import { db } from '@api/lib/db';
import { freeze } from '@api/lib/portfolio-gallery';
import { contentLimitError, normalizeContent } from '@api/lib/portfolio-content';
import { studioWork } from '@api/lib/visibility';
import { revalidatePath } from '@api/request';

/** version = 저장한 뒤의 새 판, stale = 다른 탭이 먼저 저장해서 아무것도 쓰지 않았다 */
export type PortfolioState = { ok?: boolean; error?: string; version?: string; stale?: boolean };
const CONFLICT: PortfolioState = { error: STALE, stale: true };
const newVersion = { version: sql<string>`${portfolios.updatedAt}::text` };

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

/** 화면이 읽은 판(version, 저장한 적 없으면 '')이 그대로일 때만 쓴다. 쓰지 못하면 undefined */
async function write(userId: string, content: PortfolioContent, frozen: PortfolioFrozen | null, version: string) {
  const set = { draft: content, updatedAt: new Date(), ...(frozen ? { published: { ...content, frozen }, publishedAt: new Date() } : {}) };
  const [r] = version
    ? await db.update(portfolios).set(set).where(and(eq(portfolios.userId, userId), unchanged(portfolios.updatedAt, version))).returning(newVersion)
    : await db.insert(portfolios).values({ userId, ...set }).onConflictDoNothing().returning(newVersion);
  return r?.version;
}

async function save(raw: unknown, publish: boolean, version: string): Promise<PortfolioState> {
  const v = await getViewer();
  if (!v || !creatorSpaceOn()) return { error: 'Log in first.' };
  const r = await cleaned(v.id, raw);
  if ('error' in r) return r;
  if (publish) { // 방문자에게 보이는 글은 게시하는 자리에서 거른다
    const rude = contentError(r.content.tagline, r.content.philosophy, ...r.content.interests);
    if (rude) return { error: rude };
  }
  const next = await write(v.id, r.content, publish ? await freeze(v.id) : null, String(version));
  if (!next) return CONFLICT;
  revalidatePath('/', 'layout');
  return { ok: true, version: next };
}

export async function savePortfolioDraft(content: PortfolioContent, version: string): Promise<PortfolioState> {
  return save(content, false, version);
}

/** 화면에 보이는 것을 그대로 게시한다 (저장이 늦게 도착해 옛 초안이 게시되지 않게 내용을 함께 받는다) */
export async function publishPortfolio(content: PortfolioContent, version: string): Promise<PortfolioState> {
  return save(content, true, version);
}

/** 게시를 내리면 공개 프로필은 예전 화면으로 돌아간다. 초안은 남는다 */
export async function unpublishPortfolio(version: string): Promise<PortfolioState> {
  const v = await getViewer();
  if (!v || !creatorSpaceOn()) return { error: 'Log in first.' };
  const [r] = await db.update(portfolios).set({ published: null, publishedAt: null, updatedAt: new Date() }).where(and(eq(portfolios.userId, v.id), unchanged(portfolios.updatedAt, String(version)))).returning(newVersion);
  if (!r) return CONFLICT;
  revalidatePath('/', 'layout');
  return { ok: true, version: r.version };
}
