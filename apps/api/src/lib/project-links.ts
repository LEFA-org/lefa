// 프로젝트 링크 · 영상 저장 (06-22) — Studio 편집 · Import "Link one post"가 같이 쓴다. 주인 확인은 부르는 쪽이 한다
import { eq, sql } from 'drizzle-orm';
import { projectSources } from '@lefa/db';
import { db } from './db';
import type { LinkInfo } from './links';

export const MAX_LINKS = 20;
type Tx = Pick<typeof db, 'insert' | 'select'>;

/** 확인한 링크를 프로젝트에 붙인다. 같은 주소가 이미 있으면 거절 */
export async function saveLink(projectId: string, link: { info: LinkInfo; title: string }, tx: Tx = db): Promise<{ id: string } | { error: string }> {
  const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(projectSources).where(eq(projectSources.projectId, projectId));
  if (n >= MAX_LINKS) return { error: `A project can have up to ${MAX_LINKS} links.` };
  const [row] = await tx.insert(projectSources).values({ projectId, provider: link.info.provider, url: link.info.url, title: link.title, embed: link.info.embed })
    .onConflictDoNothing().returning({ id: projectSources.id });
  return row ?? { error: 'This link is already on the project.' };
}
