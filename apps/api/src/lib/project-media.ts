// 프로젝트 사진 · 표지 · 설명서 PDF · 초안 게시물 — Studio 액션, 외부 가져오기, Litor API가 같이 쓴다.
// 주인 확인은 부르는 쪽이 한다 (여기 함수는 ownerId를 믿는다)
import { eq, max, sql } from 'drizzle-orm';
import { postMedia, posts, projectMedia, projects } from '@lefa/db';
import { db } from './db';
import { savePdf, type SaveResult } from './media';

/** 프로젝트 하나의 갤러리 사진 한도 (06-05) — 직접 올리기 · Litor 모두 */
export const MAX_GALLERY = 100;
export async function galleryRoom(projectId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(projectMedia).where(eq(projectMedia.projectId, projectId));
  return Math.max(0, MAX_GALLERY - (r?.n ?? 0));
}
export const galleryFull = (room: number, adding: number) => adding > room ? (room ? `This project has room for ${room} more photo${room === 1 ? '' : 's'} (up to ${MAX_GALLERY}).` : `This project already has ${MAX_GALLERY} photos. Remove some to add more.`) : null;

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
export async function insertDraftPost(authorId: string, post: { kind: 'progress' | 'showcase' | 'general'; body: string; projectId: string | null; createdAt?: Date | null }, mediaIds: string[], tx: Pick<typeof db, 'insert'> = db): Promise<string> {
  const [p] = await tx.insert(posts).values({ authorId, kind: post.kind, body: post.body.slice(0, 10_000), projectId: post.projectId, visibility: 'draft', ...(post.createdAt ? { createdAt: post.createdAt } : {}) }).returning({ id: posts.id });
  for (const [position, mediaId] of mediaIds.entries()) await tx.insert(postMedia).values({ postId: p!.id, mediaId, position });
  return p!.id;
}
