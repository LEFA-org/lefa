// 전시 구성(S03)에서 바로 고치는 것: 대표 이미지에 고를 작품 사진 · 시리즈 연결 (CREATOR_SPACE_ENABLED). 주인만.
//  - 대표 이미지는 작업실과 같은 액션(setCover · addProjectPhotos · cropProjectPhoto)이 고치는 쪽에 쓴다 — 게시한 작품은 게시 확인을 거친다
//  - 시리즈 연결 · 해제는 게시 확인 없이 바로 저장한다 (시리즈 편집 A04와 같다). 연결한 작품은 맨 뒤
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { db } from './db';
import { ownedWork } from './media-projects';
import { projectPhotos, type StudioPhoto } from './queries/studio';
import { saveSeries } from './series';
import { mediaUrl } from './storage';
import type { CreatorVisibility } from '@lefa/db';

export type SeriesChoice = {
  id: string; title: string; visibility: CreatorVisibility; count: number;
  /** 이 작품이 몇 번째인지. 연결하지 않았으면 null */
  position: number | null;
  cover: string | null;
};
export type StoryEdit = {
  /** 이 작품 갤러리의 사진 (동영상은 대표 이미지가 될 수 없다) */
  photos: StudioPhoto[];
  coverId: string | null;
  /** 게시한 작품의 대표 이미지를 바꾸고 아직 게시 확인을 하지 않았다 */
  coverPending: boolean;
  series: SeriesChoice[];
};

async function seriesChoices(userId: string, workId: string): Promise<SeriesChoice[]> {
  const rows = await db.execute(sql`select s.id, s.title, s.visibility,
      (select count(*)::int from series_works w join projects p on p.id = w.project_id where w.series_id = s.id and p.owner_id = s.owner_id) as count,
      (select x.n::int from (select w.project_id, row_number() over (order by w.position, w.project_id) as n from series_works w
         join projects p on p.id = w.project_id where w.series_id = s.id and p.owner_id = s.owner_id) x where x.project_id = ${workId}) as position,
      coalesce(
        (select m.storage_key from media m where m.id = s.cover_media_id and m.owner_id = s.owner_id),
        (select m.storage_key from series_works w join projects p on p.id = w.project_id join media m on m.id = coalesce(p.published_cover_media_id, p.cover_media_id)
           where w.series_id = s.id and p.owner_id = s.owner_id order by w.position limit 1)
      ) as cover
    from series s where s.owner_id = ${userId} order by s.created_at, s.id`) as unknown as (Omit<SeriesChoice, 'cover'> & { cover: string | null })[];
  return rows.map((r) => ({ ...r, cover: r.cover ? mediaUrl(r.cover) : null }));
}

/** 부르는 쪽(로더)이 주인인지 먼저 본다 */
export async function storyEdit(userId: string, workId: string): Promise<StoryEdit> {
  const [w] = await db.execute(sql`select cover_media_id as cover, (status = 'published' and cover_media_id is distinct from published_cover_media_id) as pending
    from projects where id = ${workId} and owner_id = ${userId}`) as unknown as { cover: string | null; pending: boolean }[];
  const [photos, series] = await Promise.all([projectPhotos(workId), seriesChoices(userId, workId)]);
  return { photos: photos.filter((p) => !p.mime.startsWith('video/')), coverId: w?.cover ?? null, coverPending: !!w?.pending, series };
}

export type LinkResult = { ok: true } | { error: string } | 'missing';

/** 시리즈에 연결(맨 뒤) · 해제. 내 작품 · 내 시리즈가 아니면 'missing' */
export async function linkSeries(userId: string, workId: unknown, seriesId: unknown, on: unknown): Promise<LinkResult> {
  if (!isUuid(workId) || !isUuid(seriesId) || !(await ownedWork(userId, workId))) return 'missing';
  return db.transaction(async (tx): Promise<LinkResult> => {
    // 시리즈 줄을 잠근다: 두 번 눌러도, 시리즈 편집과 겹쳐도 자리가 어긋나지 않는다
    const [s] = await tx.execute(sql`select id from series where id = ${seriesId} and owner_id = ${userId} for update`) as unknown as { id: string }[];
    if (!s) return 'missing';
    if (on === true) {
      const [n] = await tx.execute(sql`select count(*)::int as n, coalesce(max(position), -1)::int as last, coalesce(bool_or(project_id = ${workId}), false) as linked
        from series_works where series_id = ${seriesId}`) as unknown as { n: number; last: number; linked: boolean }[];
      if (n!.linked) return { ok: true };
      if (n!.n >= CREATOR_SPACE_LIMITS.series.works) return { error: 'Too many works.' };
      await tx.execute(sql`insert into series_works (series_id, project_id, position) values (${seriesId}, ${workId}, ${n!.last + 1})`);
    } else {
      const gone = await tx.execute(sql`delete from series_works where series_id = ${seriesId} and project_id = ${workId} returning 1`) as unknown as unknown[];
      if (!gone.length) return { ok: true };
    }
    // 판을 올린다: 열어 둔 시리즈 편집 화면이 옛 작품 목록으로 덮어쓰지 않게
    await tx.execute(sql`update series set updated_at = now() where id = ${seriesId}`);
    return { ok: true };
  });
}

/** 새 시리즈를 만들고 이 작품을 담는다. 검증 · 한도는 시리즈 저장과 같다 */
export async function createLinkedSeries(userId: string, workId: unknown, title: unknown, visibility: unknown): Promise<LinkResult> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return 'missing';
  const form = new FormData();
  form.set('title', String(title ?? ''));
  form.set('visibility', String(visibility ?? ''));
  form.set('works', JSON.stringify([{ id: workId, note: '' }]));
  const r = await saveSeries(userId, form);
  return r === 'missing' || 'error' in r ? r : { ok: true };
}
