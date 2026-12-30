// 웹 투어 게시 (Media Lab v3.1 R05 · S02 · V01). 규칙
//  - 주인만. 남의 작업 · 작품 · 투어는 없는 것과 같다 (NOT_FOUND)
//  - 작업의 관람 포인트(snapshot.viewpoints)를 작품에 잇는 것(draft)만으로는 아무것도 공개되지 않는다
//  - 게시할 때 내용을 얼리고(published), 사진은 메타데이터를 지운 새 사본(media 행, 파일 이름 tour-…)만 공개한다. 원본 파일 · 주소 · 작업 정보는 응답에 넣지 않는다
//  - 작업을 고치거나 지워도 게시본은 그대로. 바꾸려면 다시 게시(교체) — 미리보기에서 본 내용(hash)과 같을 때만
//  - 게시 해제하면 게시본과 사본을 지운다. 브라우저는 쓸 때마다 다시 묻고 404를 받는다 (lib/revalidate). 이미 내려받아 저장한 파일은 회수하지 못한다
import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { media, type WebTourContent } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { contentError } from './content-filter';
import { rateLimited, SLOW_DOWN } from './limits';
import { flowOfProject, recordFlow } from './media-events';
import { ownedWork } from './media-projects';
import { invalidViewpointIds, validateSnapshot } from './media-scene';
import { mediaV2On } from './media-v2';
import { stripImageMetadata } from './strip-meta';
import { exists, mediaUrl, put, readBuffer, remove } from './storage';
import { diffTour, readViewpoints, TOUR_FILE_PREFIX, TOUR_PUBLISH_LIMIT, type TourDiff, type TourSourcePoint, type TourView } from './web-tour-config';

export type TourErrorCode = 'NOT_FOUND' | 'BAD_INPUT' | 'NO_WORK' | 'CHANGED' | 'RATE_LIMITED';
export type TourError = { error: string; code: TourErrorCode };
export type TourResult<T extends object = object> = ({ ok: true } & T) | TourError;

const NOT_FOUND: TourError = { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
export const NO_POINTS = 'This project has no viewpoints yet. Add viewpoints first, then make a web tour.';
export const NO_CAPTURE = 'A viewpoint has no captured view yet. Capture it in the project first.';
export const PHOTO_GONE = 'A viewpoint’s photo is missing. Choose the photo again in the project.';
export const SOURCE_GONE = 'The project this tour came from was deleted. The published tour stays as it is.';
const CHANGED: TourError = { error: 'The project changed after this preview. Check the new preview, then publish.', code: 'CHANGED' };

type File = { media: string; key: string; mime: string; width: number | null; height: number | null };
type Draft = { points: TourSourcePoint[]; files: File[]; content: WebTourContent | null; problem: string | null };
type Tour = { id: string; work_id: string; media_project_id: string | null; status: string; published: WebTourContent | null; published_at: Date | string | null; media_ids: string[] };

/** 작업이 가리키는 파일: 그 작업의 사진(자산 id 또는 media id), 아니면 내 이미지(3D 캡처). 남의 파일은 고를 수 없다 */
async function fileOf(userId: string, mediaProjectId: string, ref: string): Promise<File | null> {
  if (!isUuid(ref)) return null;
  const [r] = await db.execute(sql`select m.id as media, m.storage_key as key, m.mime, m.width, m.height from media m
    left join media_project_assets a on a.media_id = m.id and a.project_id = ${mediaProjectId}
    where m.owner_id = ${userId} and m.kind in ('image', 'render', 'snapshot') and (a.id = ${ref} or m.id = ${ref}) limit 1`) as unknown as File[];
  return r ?? null;
}

async function draftOf(userId: string, mediaProjectId: string, snapshot: unknown): Promise<Draft> {
  const points = readViewpoints(snapshot);
  if (!points.length) return { points, files: [], content: null, problem: NO_POINTS };
  // 편집기 · 카드뉴스와 같은 규칙: 사진이 빠졌거나 바뀌어 "다시 지정"이 필요한 포인트가 있으면 게시하지 않는다
  const valid = validateSnapshot(snapshot);
  if (valid.ok && invalidViewpointIds(valid.snapshot).length) return { points, files: [], content: null, problem: PHOTO_GONE };
  const files: File[] = []; const out: WebTourContent['points'] = [];
  for (const p of points) {
    if (!p.file) return { points, files, content: null, problem: NO_CAPTURE };
    const f = await fileOf(userId, mediaProjectId, p.file);
    if (!f) return { points, files, content: null, problem: PHOTO_GONE };
    let image = files.findIndex((x) => x.media === f.media);
    if (image < 0) image = files.push(f) - 1;
    out.push({ id: p.id, title: p.title, description: p.description, ...(p.alt ? { alt: p.alt } : {}), image, focus: p.focus });
  }
  const images = files.map((f) => ({ source: f.media, media: f.media }));
  const hash = createHash('sha256').update(JSON.stringify([images.map((i) => i.source), out])).digest('hex');
  return { points, files, content: { hash, images, points: out }, problem: null };
}

const comparable = (c: WebTourContent) => c.points.map((p) => ({ id: p.id, title: p.title, description: p.description, alt: p.alt, file: c.images[p.image]?.source ?? null, focus: p.focus }));

async function viewOf(c: WebTourContent): Promise<TourView> {
  const ids = c.images.map((i) => i.media);
  const rows = await db.execute(sql`select id, storage_key from media where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`) as unknown as { id: string; storage_key: string }[];
  const key = new Map(rows.map((r) => [r.id, r.storage_key]));
  return {
    images: c.images.map((i) => ({ url: key.has(i.media) ? mediaUrl(key.get(i.media)!) : '' })),
    points: c.points.map((p) => ({ id: p.id, title: p.title, description: p.description, ...(p.alt ? { alt: p.alt } : {}), image: p.image, focus: p.focus })),
  };
}

/** 작품 화면에 보일 게시본. 작품을 볼 수 있는지는 부르는 쪽(projectById)이 먼저 본다. MEDIA_LAB_V2가 꺼져 있으면 없다 */
export async function publicTour(workId: string): Promise<TourView | null> {
  if (!mediaV2On()) return null;
  const [r] = await db.execute(sql`select published from web_tours where work_id = ${workId} and status = 'published'`) as unknown as { published: WebTourContent }[];
  return r ? viewOf(r.published) : null;
}

async function ownProject(userId: string, id: unknown): Promise<{ id: string; title: string; work_id: string | null; snapshot: unknown; updated_at: Date | string } | null> {
  if (!isUuid(id)) return null;
  const [r] = await db.execute(sql`select id, title, work_id, snapshot, updated_at from media_projects where id = ${id} and owner_id = ${userId}`) as unknown as { id: string; title: string; work_id: string | null; snapshot: unknown; updated_at: Date | string }[];
  return r ?? null;
}

const TOUR = sql`id, work_id, media_project_id, status, published, published_at, media_ids`;
/** 작품 주인의 투어 (작품이 내 것일 때만) */
async function tourOfWork(userId: string, workId: unknown): Promise<Tour | null> {
  if (!isUuid(workId)) return null;
  const [r] = await db.execute(sql`select ${TOUR} from web_tours where work_id = ${workId} and owner_id = ${userId}`) as unknown as Tour[];
  return r ?? null;
}

/** 작업 화면의 "Web tour" 칸: 포인트 수 · 막힌 이유 · 이미 이은 작품 */
export async function tourPanel(userId: string, mediaProjectId: string) {
  const mp = await ownProject(userId, mediaProjectId);
  if (!mp) return null;
  const draft = await draftOf(userId, mp.id, mp.snapshot);
  const rows = await db.execute(sql`select w.work_id, pr.title, w.status, w.published from web_tours w join projects pr on pr.id = w.work_id and pr.owner_id = ${userId}
    where w.media_project_id = ${mp.id} and w.owner_id = ${userId} order by w.updated_at desc`) as unknown as { work_id: string; title: string; status: string; published: WebTourContent | null }[];
  return {
    points: draft.points.length, problem: draft.problem,
    tours: rows.map((r) => ({ workId: r.work_id, workTitle: r.title, status: r.status, differs: r.status === 'published' && !!draft.content && r.published?.hash !== draft.content.hash })),
  };
}

/** "작품에 웹 투어 넣기": 작업을 작품에 잇는다 (공개하지 않는다). workId가 없으면 작업에 연결한 작품 */
export async function linkTour(userId: string, mediaProjectId: string, workId?: string | null): Promise<TourResult<{ workId: string }>> {
  const mp = await ownProject(userId, mediaProjectId);
  if (!mp) return NOT_FOUND;
  const wanted = workId ?? mp.work_id;
  if (!wanted) return { error: 'Choose one of your works first.', code: 'NO_WORK' };
  const work = await ownedWork(userId, wanted);
  if (!work) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
  if (!readViewpoints(mp.snapshot).length) return { error: NO_POINTS, code: 'BAD_INPUT' };
  const before = await tourOfWork(userId, work.id);
  // 게시 중인 투어가 있으면 게시본은 그대로 두고 연결한 작업만 바꾼다 — 교체는 미리보기에서
  await db.execute(sql`insert into web_tours (owner_id, work_id, media_project_id) values (${userId}, ${work.id}, ${mp.id})
    on conflict (work_id) do update set media_project_id = excluded.media_project_id, status = case when web_tours.status = 'published' then 'published' else 'draft' end, updated_at = now()`);
  if (before?.media_project_id !== mp.id) await recordFlow(userId, 'format_copied', { material: (await flowOfProject(userId, mp.id))?.material ?? null, format: 'web-tour' });
  return { ok: true, workId: work.id };
}

export type TourStudio = {
  /** audience: 투어를 볼 수 있는 사람 — 작품의 공개 설정을 따른다 */
  work: { id: string; title: string; audience: 'public' | 'unlisted' | 'private' };
  tour: { id: string; status: string; publishedAt: string | null; source: { id: string; title: string; updatedAt: string } | null };
  draft: { hash: string; view: TourView } | null;
  problem: string | null;
  published: TourView | null;
  differs: boolean;
  diff: TourDiff | null;
};

/** 게시 전 미리보기 (S02) */
export async function tourStudio(userId: string, workId: string): Promise<TourStudio | null> {
  const work = await ownedWork(userId, workId);
  if (!work) return null;
  const tour = await tourOfWork(userId, work.id);
  if (!tour) return null;
  const [w] = await db.execute(sql`select status, visibility, hidden_at, public_hold from projects where id = ${work.id}`) as unknown as { status: string; visibility: string; hidden_at: unknown; public_hold: boolean }[];
  const mp = tour.media_project_id ? await ownProject(userId, tour.media_project_id) : null;
  const draft = mp ? await draftOf(userId, mp.id, mp.snapshot) : null;
  const published = tour.status === 'published' ? tour.published : null;
  const differs = !!published && !!draft?.content && published.hash !== draft.content.hash;
  return {
    work: { ...work, audience: w!.status !== 'published' || w!.visibility === 'private' || w!.hidden_at || w!.public_hold ? 'private' : w!.visibility === 'unlisted' ? 'unlisted' : 'public' },
    tour: { id: tour.id, status: tour.status, publishedAt: tour.published_at ? new Date(tour.published_at).toISOString() : null, source: mp ? { id: mp.id, title: mp.title, updatedAt: new Date(mp.updated_at).toISOString() } : null },
    // 미리보기는 원본 주소를 쓴다 — 주인만 볼 수 있다. 공개용 사본은 게시할 때 만든다
    draft: draft?.content ? { hash: draft.content.hash, view: await viewOf(draft.content) } : null,
    problem: mp ? draft!.problem : SOURCE_GONE,
    published: published ? await viewOf(published) : null,
    differs, diff: differs ? diffTour(comparable(published!), comparable(draft!.content!)) : null,
  };
}

/** 사본 media 행과 파일을 지운다 */
async function dropCopies(userId: string, ids: string[]) {
  if (!ids.length) return;
  const rows = await db.execute(sql`delete from media where owner_id = ${userId} and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) returning storage_key`) as unknown as { storage_key: string }[];
  for (const r of rows) await remove(r.storage_key).catch(() => {});
}

/** 게시 · 교체. expectHash = 미리보기에서 본 내용. 같은 내용을 두 번 게시해도 사본은 하나 */
export async function publishTour(userId: string, tourId: string, expectHash: string): Promise<TourResult> {
  if (!isUuid(tourId)) return NOT_FOUND;
  const [tour] = await db.execute(sql`select ${TOUR} from web_tours where id = ${tourId} and owner_id = ${userId}`) as unknown as Tour[];
  if (!tour || !(await ownedWork(userId, tour.work_id))) return NOT_FOUND;
  const mp = tour.media_project_id ? await ownProject(userId, tour.media_project_id) : null;
  if (!mp) return { error: SOURCE_GONE, code: 'BAD_INPUT' };
  const draft = await draftOf(userId, mp.id, mp.snapshot);
  if (!draft.content) return { error: draft.problem!, code: 'BAD_INPUT' };
  if (draft.content.hash !== expectHash) return CHANGED;
  if (tour.status === 'published' && tour.published?.hash === expectHash) return { ok: true };
  // 방문자에게 보이는 글이라 게시하는 자리에서 거른다
  const rude = contentError(...draft.content.points.flatMap((p) => [p.title, p.description, p.alt ?? '']));
  if (rude) return { error: rude, code: 'BAD_INPUT' };
  if (await rateLimited(`web-tour-publish:${userId}`, ...TOUR_PUBLISH_LIMIT)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };

  const keys: string[] = [];
  try {
    const copies: { file: File; key: string; bytes: number }[] = [];
    for (const f of draft.files) {
      if ((await exists(f.key)) === null) { for (const k of keys) await remove(k).catch(() => {}); return { error: PHOTO_GONE, code: 'BAD_INPUT' }; }
      const bytes = stripImageMetadata(await readBuffer(f.key), f.mime); // 위치 · 기기 정보는 사본에 남기지 않는다
      if (!bytes) { for (const k of keys) await remove(k).catch(() => {}); return { error: PHOTO_GONE, code: 'BAD_INPUT' }; } // 끝까지 읽지 못한 사진은 공개하지 않는다
      const key = `media/${userId}/${TOUR_FILE_PREFIX}${randomUUID()}.${f.key.split('.').pop()}`;
      await put(key, bytes); keys.push(key);
      copies.push({ file: f, key, bytes: bytes.length });
    }
    const old = await db.transaction(async (tx) => {
      const [now] = await tx.execute(sql`select status, published, media_ids from web_tours where id = ${tour.id} for update`) as unknown as Pick<Tour, 'status' | 'published' | 'media_ids'>[];
      if (!now) return undefined; // 그사이에 작품이 지워졌다
      if (now.status === 'published' && now.published?.hash === expectHash) return null;
      const ids: string[] = [];
      for (const c of copies) {
        const [m] = await tx.insert(media).values({ ownerId: userId, kind: 'snapshot', storageKey: c.key, mime: c.file.mime, width: c.file.width, height: c.file.height, bytes: c.bytes }).returning({ id: media.id });
        ids.push(m!.id);
      }
      const content: WebTourContent = { ...draft.content!, images: draft.content!.images.map((i, n) => ({ source: i.source, media: ids[n]! })) };
      await tx.execute(sql`update web_tours set status = 'published', published = ${JSON.stringify(content)}::jsonb, published_at = now(), updated_at = now(),
        media_ids = array[${sql.join(ids.map((i) => sql`${i}`), sql`, `)}]::uuid[] where id = ${tour.id}`);
      return now.media_ids;
    });
    if (!old) for (const k of keys) await remove(k).catch(() => {}); // 동시에 같은 것을 게시했거나 작품이 없다
    else {
      await dropCopies(userId, old);
      await recordFlow(userId, 'publish_confirmed', { material: (await flowOfProject(userId, mp.id))?.material ?? null, format: 'web-tour' });
    }
    return old === undefined ? NOT_FOUND : { ok: true };
  } catch (e) {
    for (const k of keys) await remove(k).catch(() => {});
    throw e;
  }
}

export async function unpublishTour(userId: string, tourId: string): Promise<TourResult> {
  if (!isUuid(tourId)) return NOT_FOUND;
  const old = await db.transaction(async (tx) => {
    const [t] = await tx.execute(sql`select status, media_ids from web_tours where id = ${tourId} and owner_id = ${userId} for update`) as unknown as Pick<Tour, 'status' | 'media_ids'>[];
    if (!t) return null;
    if (t.status !== 'published') return [];
    await tx.execute(sql`update web_tours set status = 'unpublished', published = null, published_at = null, media_ids = '{}', updated_at = now() where id = ${tourId}`);
    return t.media_ids;
  });
  if (old === null) return NOT_FOUND;
  await dropCopies(userId, old);
  return { ok: true };
}

/** 작품을 지우기 전에: 공개용 사본을 지운다 (줄은 작품을 따라 지워진다) */
export async function dropWorkTour(userId: string, workId: string) {
  const t = await tourOfWork(userId, workId);
  if (t) await dropCopies(userId, t.media_ids);
}
