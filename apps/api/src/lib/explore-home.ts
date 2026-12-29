// 탐색 첫 화면 (E01, CREATOR_SPACE_ENABLED): 실물 · 디지털 샘플, 게시물의 감상 방식 · 다음 장면, 추천 묶음.
// 모두 지금 목록에 나오는 공개 작품(projectPublic)에서만 고르고, 데이터가 없으면 빈 값 — 화면이 그 블록을 숨긴다. 쿼리 수는 작품 수와 무관하다
import { sql, type SQL } from 'drizzle-orm';
import type { StoryContent } from '@lefa/db';
import { PRODUCTION_METHODS, WORK_TOPICS, type ProductionMethod } from './creator-space-config';
import { db } from './db';
import { today } from './exhibitions';
import { mediaV2On } from './media-v2';
import { galleryProjects } from './queries/projects';
import { mediaUrl } from './storage';
import { parseStory, POINT_TYPES, type StoryDoc, type StoryFocus } from './story-config';
import type { FeedPostData } from './view';
import { blockedBetween, projectPublic } from './visibility';

export type WorkFilters = { topic?: string; made?: ProductionMethod };
/** 주소의 topic · made. 목록 밖의 값은 버린다 */
export const workFilters = (sp: Record<string, string | undefined>): WorkFilters => ({
  topic: WORK_TOPICS.find(([v]) => v === sp.topic)?.[0],
  made: PRODUCTION_METHODS.find(([v]) => v === sp.made)?.[0],
});

export type ViewForm = 'photo' | 'video' | 'tour' | '3d';
export type Scene = { workId: string; blockId: string; pointId: string; title: string; maker: string; imageUrl: string; focus: StoryFocus | null };
export type WorkMeta = { made: ProductionMethod | null; forms: ViewForm[]; scene: Scene | null };
export type Sample = { id: string; title: string; maker: string; coverUrl: string; made: ProductionMethod; forms: ViewForm[] };
export type World = { id: string; href: string; title: string; maker: string; works: number; coverUrl: string | null };
export type Note = { workId: string; blockId: string; wip: boolean; maker: string; title: string; text: string; imageUrl: string | null };
export type OnShow = { id: string; title: string; startsOn: string | null; endsOn: string | null; venue: string; works: number; coverUrl: string | null };

const uuids = (ids: string[]) => sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
const notBlocked = (viewerId: string | null, owner: SQL) => (viewerId ? sql`not ${blockedBetween(viewerId, owner)}` : sql`true`);
const storyOf = (c: StoryContent | null): StoryDoc => { if (!c) return { blocks: [] }; const p = parseStory(c); return p.ok ? p.story : { blocks: [] }; };

/** 사진이 있는 장면 (게시본은 숨긴 블록을 담지 않는다) */
const points = (story: StoryDoc) => story.blocks.filter((b) => POINT_TYPES.includes(b.type))
  .flatMap((b) => (b.data.points ?? []).filter((p) => p.mediaId).map((p) => ({ blockId: b.id, pointId: p.id, title: p.title || b.data.title || '', mediaId: p.mediaId!, focus: p.focus })));

async function urlsOf(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.execute(sql`select id, storage_key as key from media where id in (${uuids(ids)})`) as unknown as { id: string; key: string }[];
  return new Map(rows.map((r) => [r.id, mediaUrl(r.key)]));
}

type MetaRow = { id: string; made: ProductionMethod | null; photo: boolean; has3d: boolean; tour: boolean; story: StoryContent | null; maker: string };
/** 작품 id → 제작 방식 · 감상 방식 · 첫 장면. 볼 수 없는 작품은 빠진다 */
export async function workMeta(ids: string[]): Promise<Map<string, WorkMeta>> {
  if (!ids.length) return new Map();
  const rows = await db.execute(sql`select pr.id, pr.production_method as made, pr.published_cover_media_id is not null as photo,
      exists (select 1 from revisions rv where rv.id = pr.current_revision_id and rv.status = 'ready' and coalesce((rv.capabilities->>'view3d')::boolean, false)) as has3d,
      ${mediaV2On() ? sql`exists (select 1 from web_tours w where w.work_id = pr.id and w.status = 'published')` : sql`false`} as tour,
      (select s.published from work_stories s where s.work_id = pr.id) as story,
      (select p.display_name from profiles p where p.user_id = pr.owner_id) as maker
    from projects pr where pr.id in (${uuids(ids)}) and ${projectPublic()}`) as unknown as MetaRow[];
  const first = new Map(rows.map((r) => [r.id, points(storyOf(r.story))[0]]));
  const urls = await urlsOf([...first.values()].flatMap((p) => (p ? [p.mediaId] : [])));
  return new Map(rows.map((r) => {
    const p = first.get(r.id); const url = p && urls.get(p.mediaId);
    const forms = ([['photo', r.photo], ['tour', r.tour], ['3d', r.has3d]] as const).filter(([, on]) => on).map(([f]) => f as ViewForm);
    return [r.id, { made: r.made, forms, scene: p && url ? { workId: r.id, blockId: p.blockId, pointId: p.pointId, title: p.title, maker: r.maker, imageUrl: url, focus: p.focus } : null }];
  }));
}

/** 게시물 id → 그 게시물에 딸린 작품의 정보. 동영상이 붙은 게시물은 '영상'도 */
export async function postExtras(posts: FeedPostData[]): Promise<Record<string, WorkMeta>> {
  const meta = await workMeta([...new Set(posts.flatMap((p) => (p.project ? [p.project.id] : [])))]);
  const out: Record<string, WorkMeta> = {};
  for (const p of posts) {
    const m = p.project && meta.get(p.project.id);
    if (m) out[p.id] = p.media.some((x) => x.kind === 'video') ? { ...m, forms: [...m.forms, 'video'] } : m;
  }
  return out;
}

/** 첫 방문 소개의 실물 · 디지털 작품 하나씩 (실제 공개 작품에서. 없으면 그 자리는 없다) */
export async function heroSamples(viewerId: string | null): Promise<Sample[]> {
  const picked = (await Promise.all((['physical', 'digital'] as const).map(async (made) => {
    const { items } = await galleryProjects(viewerId, { made, sort: 'recommended' }, 12);
    const p = items.find((x) => x.cover);
    return p ? { id: p.id, title: p.title, maker: p.owner.displayName, coverUrl: p.cover!.url, made } : null;
  }))).filter((x) => x !== null);
  const meta = await workMeta(picked.map((p) => p.id));
  return picked.map((p) => ({ ...p, forms: meta.get(p.id)?.forms ?? [] }));
}

type StoryRow = { id: string; story: StoryContent; maker: string; wip: boolean };
/** 작가가 고른 장면 셋 · 만든 이야기 둘. avoid(피드 위쪽에 이미 보이는 작품)는 뒤로 미룬다 */
async function storyPicks(viewerId: string | null, avoid: string[]): Promise<{ scenes: Scene[]; notes: Note[] }> {
  const rows = await db.execute(sql`select pr.id, s.published as story, p.display_name as maker, 'wip' = any(pr.topics) as wip
    from work_stories s join projects pr on pr.id = s.work_id join profiles p on p.user_id = pr.owner_id
    where s.published is not null and ${projectPublic()} and ${notBlocked(viewerId, sql`pr.owner_id`)}
      and (select count(*) from reports r where r.target_kind = 'project' and r.target_id = pr.id and r.status in ('open', 'reviewing')) < 3
    order by ${avoid.length ? sql`pr.id in (${uuids(avoid)}),` : sql``} s.published_at desc limit 24`) as unknown as StoryRow[];
  const stories = rows.map((r) => ({ ...r, doc: storyOf(r.story) }));
  // 작품마다 하나씩 돌아가며 — 작품이 모자라면 같은 작품의 다음 장면
  const pools = stories.map((r) => points(r.doc).map((p) => ({ ...p, workId: r.id, maker: r.maker }))).filter((x) => x.length);
  const scenes = [0, 1, 2].flatMap((i) => pools.flatMap((x) => (x[i] ? [x[i]!] : []))).slice(0, 3);
  // 만든 이야기: 작품마다 공개한 제작 일지의 마지막 기록, 없으면 '구조와 기법' 블록
  const notes = stories.flatMap((r) => {
    const journal = r.doc.blocks.find((b) => b.type === 'journal' && b.data.entries?.some((e) => e.title || e.text));
    const e = journal?.data.entries!.filter((x) => x.title || x.text).at(-1);
    const tech = r.doc.blocks.find((b) => b.type === 'technique' && b.data.title && b.data.text);
    const n = journal && e ? { blockId: journal.id, title: e.title || e.text, text: e.title ? e.text : '', mediaId: e.mediaId }
      : tech ? { blockId: tech.id, title: tech.data.title!, text: tech.data.text!, mediaId: tech.data.points?.find((p) => p.mediaId)?.mediaId ?? null } : null;
    return n ? [{ ...n, workId: r.id, wip: r.wip, maker: r.maker }] : [];
  }).slice(0, 2);
  const urls = await urlsOf([...new Set([...scenes.map((s) => s.mediaId), ...notes.flatMap((n) => (n.mediaId ? [n.mediaId] : []))])]);
  return {
    scenes: scenes.flatMap(({ mediaId, ...s }) => (urls.has(mediaId) ? [{ ...s, imageUrl: urls.get(mediaId)! }] : [])),
    notes: notes.map(({ mediaId, ...n }) => ({ ...n, imageUrl: (mediaId && urls.get(mediaId)) || null })),
  };
}

/** 공개 시리즈 (담긴 공개 작품이 있는 것만) */
async function worlds(viewerId: string | null): Promise<World[]> {
  const rows = await db.execute(sql`select s.id, s.title, s.owner_id, p.handle, p.display_name as maker, count(*)::int as works,
      (select m.storage_key from media m where m.id = s.cover_media_id and m.owner_id = s.owner_id) as cover,
      (array_agg(wc.storage_key order by w.position) filter (where wc.storage_key is not null))[1] as work_cover
    from series s join profiles p on p.user_id = s.owner_id join series_works w on w.series_id = s.id
    join projects pr on pr.id = w.project_id and pr.owner_id = s.owner_id left join media wc on wc.id = pr.published_cover_media_id
    where s.visibility = 'public' and ${projectPublic()} and ${notBlocked(viewerId, sql`s.owner_id`)}
    group by s.id, p.user_id order by s.updated_at desc limit 2`) as unknown as { id: string; title: string; owner_id: string; handle: string | null; maker: string; works: number; cover: string | null; work_cover: string | null }[];
  return rows.map((r) => {
    const key = r.cover ?? r.work_cover;
    return { id: r.id, href: `${r.handle ? `/@${r.handle}` : `/u/~${r.owner_id}`}/series/${r.id}`, title: r.title, maker: r.maker, works: r.works, coverUrl: key ? mediaUrl(key) : null };
  });
}

/** 지금 진행 중인 공개 전시 하나 */
async function onShow(viewerId: string | null): Promise<OnShow | null> {
  const day = today();
  const [r] = await db.execute(sql`select e.id, e.title, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.venue, count(*)::int as works,
      (select m.storage_key from media m where m.id = e.photo_media_ids[1] and m.owner_id = e.owner_id) as photo,
      (array_agg(wc.storage_key order by x.position) filter (where wc.storage_key is not null))[1] as work_cover
    from exhibitions e join exhibits x on x.exhibition_id = e.id
    join projects pr on pr.id = x.project_id and pr.owner_id = e.owner_id left join media wc on wc.id = pr.published_cover_media_id
    where e.mode = 'page' and e.visibility = 'public' and (e.starts_on is not null or e.ends_on is not null)
      and (e.starts_on is null or e.starts_on <= ${day}::date) and (e.ends_on is null or e.ends_on >= ${day}::date)
      and ${projectPublic()} and ${notBlocked(viewerId, sql`e.owner_id`)}
    group by e.id order by e.starts_on desc nulls last limit 1`) as unknown as { id: string; title: string; starts_on: string | null; ends_on: string | null; venue: string; works: number; photo: string | null; work_cover: string | null }[];
  if (!r) return null;
  const key = r.photo ?? r.work_cover;
  return { id: r.id, title: r.title, startsOn: r.starts_on, endsOn: r.ends_on, venue: r.venue, works: r.works, coverUrl: key ? mediaUrl(key) : null };
}

export type HomeBlocks = { scenes: Scene[]; notes: Note[]; worlds: World[]; show: OnShow | null };
export async function homeBlocks(viewerId: string | null, avoid: string[]): Promise<HomeBlocks> {
  const [picks, w, show] = await Promise.all([storyPicks(viewerId, avoid), worlds(viewerId), onShow(viewerId)]);
  return { ...picks, worlds: w, show };
}
