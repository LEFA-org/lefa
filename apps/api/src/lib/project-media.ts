// 프로젝트 사진 · 표지 · 설명서 PDF · 초안 게시물 — Studio 액션, 외부 가져오기, Litor API가 같이 쓴다.
// 주인 확인은 부르는 쪽이 한다 (여기 함수는 ownerId를 믿는다)
import { and, eq, inArray, max, ne, sql } from 'drizzle-orm';
import { media, postMedia, posts, projectMedia, projects, type ImportOrigin } from '@lefa/db';
import { db } from './db';

/** 프로젝트 하나의 갤러리 사진 한도 (06-05) — 직접 올리기 · Litor 모두 */
export const MAX_GALLERY = 100;
export async function galleryRoom(projectId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(projectMedia).where(eq(projectMedia.projectId, projectId));
  return Math.max(0, MAX_GALLERY - (r?.n ?? 0));
}
export const galleryFull = (room: number, adding: number) => adding > room ? (room ? `This project has room for ${room} more photo${room === 1 ? '' : 's'} (up to ${MAX_GALLERY}).` : `This project already has ${MAX_GALLERY} photos. Remove some to add more.`) : null;

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 표지가 될 수 있는 것 (사진 · 렌더 — 동영상은 아니다) 가운데 ids 순서로 처음 것 */
export async function firstStill(ids: string[], x: Pick<typeof db, 'select'> = db): Promise<string | null> {
  if (!ids.length) return null;
  const ok = new Set((await x.select({ id: media.id }).from(media).where(and(inArray(media.id, ids), ne(media.kind, 'video')))).map((r) => r.id));
  return ids.find((id) => ok.has(id)) ?? null;
}

/**
 * 갤러리 끝에 붙인다. asCover면 첫 사진이 표지, 표지가 없던 프로젝트도 첫 사진이 표지가 된다 (동영상은 표지가 되지 않는다). 표지가 된 id를 돌려준다.
 * 작품 줄을 잠그고 같은 tx에서 position을 센다 (동시에 넣어도 자리가 겹치지 않게). 이미 든 사진은 그대로 둔다 (두 번 넣어도 한 번 — ON CONFLICT DO NOTHING). tx를 주면 그 안에서
 */
export async function appendToGallery(project: { id: string }, mediaIds: string[], asCover = false, tx?: Tx): Promise<string | null> {
  if (!mediaIds.length) return null;
  const run = async (t: Tx) => {
    const [p] = await t.execute(sql`select cover_media_id from projects where id = ${project.id} for update`) as unknown as { cover_media_id: string | null }[];
    if (!p) return null;
    const [{ n }] = await t.select({ n: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, project.id)) as [{ n: number | null }];
    let pos = (n ?? -1) + 1;
    for (const mediaId of mediaIds) {
      const added = await t.insert(projectMedia).values({ projectId: project.id, mediaId, position: pos }).onConflictDoNothing().returning({ m: projectMedia.mediaId });
      if (added.length) pos++;
    }
    if (!asCover && p.cover_media_id) return null;
    const cover = await firstStill(mediaIds, t);
    if (!cover) return null;
    await t.update(projects).set({ coverMediaId: cover, updatedAt: new Date() }).where(eq(projects.id, project.id));
    return cover;
  };
  return tx ? run(tx) : db.transaction(run);
}

/**
 * 갤러리의 사진 from을 같은 자리에서 to로 바꾼다 (크롭 적용 · 원본 복구 — Studio IA v2). 작품 줄은 부르는 쪽이 같은 tx에서 먼저 잠근다.
 * to가 이미 갤러리에 있으면 (복구하는데 원본이 남아 있으면) from만 뺀다 — PK가 부딪히지 않게. 표지는 from일 때만 to로 (where cover = from — 다른 탭이 바꾼 표지는 그대로).
 * from이 갤러리에 없으면 (다른 탭이 먼저 바꿨다) 아무것도 쓰지 않고 false → 부르는 쪽이 GALLERY_CHANGED
 */
export async function swapGalleryMedia(tx: Tx, projectId: string, from: string, to: string): Promise<boolean> {
  if (from === to) return false;
  const [have] = await tx.execute(sql`select 1 from project_media where project_id = ${projectId} and media_id = ${to}`) as unknown as unknown[];
  const moved = await tx.execute(have
    ? sql`delete from project_media where project_id = ${projectId} and media_id = ${from} returning media_id`
    : sql`update project_media set media_id = ${to} where project_id = ${projectId} and media_id = ${from} returning media_id`) as unknown as unknown[];
  if (!moved.length) return false;
  await tx.execute(sql`update projects set cover_media_id = ${to} where id = ${projectId} and cover_media_id = ${from}`);
  await tx.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
  return true;
}

// 설명서 PDF는 버전마다 하나다 (10-06) — lib/guide/pdfs
export { setInstructions } from './guide/pdfs';

/** 게시물 하나 — 기본은 초안(visibility: draft), 가져오기가 바로 공개로 올릴 때는 'public'. 사진은 받은 순서대로 0부터 */
export async function insertDraftPost(authorId: string, post: { kind: 'progress' | 'showcase' | 'general'; body: string; projectId: string | null; origin?: ImportOrigin | null; visibility?: 'draft' | 'public' }, mediaIds: string[], tx: Pick<typeof db, 'insert'> = db): Promise<string> {
  const [p] = await tx.insert(posts).values({ authorId, kind: post.kind, body: post.body.slice(0, 10_000), projectId: post.projectId, visibility: post.visibility ?? 'draft', origin: post.origin ?? null }).returning({ id: posts.id });
  for (const [position, mediaId] of mediaIds.entries()) await tx.insert(postMedia).values({ postId: p!.id, mediaId, position });
  return p!.id;
}
