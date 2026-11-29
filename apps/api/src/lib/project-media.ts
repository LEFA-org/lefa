// 프로젝트 사진 · 표지 · 설명서 PDF · 초안 게시물 — Studio 액션, 외부 가져오기, Litor API가 같이 쓴다.
// 주인 확인은 부르는 쪽이 한다 (여기 함수는 ownerId를 믿는다)
import { eq, max } from 'drizzle-orm';
import { postMedia, posts, projectMedia, projects } from '@lefa/db';
import { db } from './db';
import { savePdf, type SaveResult } from './media';

/** 갤러리 끝에 붙인다. asCover면 첫 장이 표지, 표지가 없던 프로젝트도 첫 장이 표지가 된다. 표지가 된 id를 돌려준다 */
export async function appendToGallery(project: { id: string; coverMediaId: string | null }, mediaIds: string[], asCover = false): Promise<string | null> {
  if (!mediaIds.length) return null;
  const [{ n }] = await db.select({ n: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, project.id)) as [{ n: number | null }];
  let pos = (n ?? -1) + 1;
  for (const mediaId of mediaIds) await db.insert(projectMedia).values({ projectId: project.id, mediaId, position: pos++ });
  if (!asCover && project.coverMediaId) return null;
  await db.update(projects).set({ coverMediaId: mediaIds[0]!, updatedAt: new Date() }).where(eq(projects.id, project.id));
  return mediaIds[0]!;
}

/** 설명서 PDF (프로젝트에 하나 — 새로 올리면 바뀐다). 프로젝트 종류(kind)는 그대로 둔다 */
export async function setInstructions(ownerId: string, projectId: string, file: File): Promise<SaveResult> {
  const r = await savePdf(ownerId, file);
  if (!r.ok) return r;
  await db.update(projects).set({ instructionsMediaId: r.id, updatedAt: new Date() }).where(eq(projects.id, projectId));
  return r;
}

/** 초안 게시물 (visibility: draft) — 사진은 받은 순서대로 0부터 */
export async function insertDraftPost(authorId: string, post: { kind: 'progress' | 'showcase' | 'general'; body: string; projectId: string | null; createdAt?: Date | null }, mediaIds: string[]): Promise<string> {
  const [p] = await db.insert(posts).values({ authorId, kind: post.kind, body: post.body.slice(0, 10_000), projectId: post.projectId, visibility: 'draft', ...(post.createdAt ? { createdAt: post.createdAt } : {}) }).returning({ id: posts.id });
  for (const [position, mediaId] of mediaIds.entries()) await db.insert(postMedia).values({ postId: p!.id, mediaId, position });
  return p!.id;
}
