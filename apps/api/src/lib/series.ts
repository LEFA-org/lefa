// 시리즈 (A03 · A04, CREATOR_SPACE_ENABLED): 주인이 순서 · 연결 글 · 세계관을 붙인 내 작품 묶음. 컬렉션과는 별개다.
// 남에게: 비공개면 없는 것처럼, 링크 공개는 주소로만(noindex), 담긴 작품은 지금 공개된 것만 (lib/creator-works)
import { and, eq, sql } from 'drizzle-orm';
import { CREATOR_VISIBILITIES, series, seriesWorks, type CreatorVisibility, type SeriesCharacter, type SeriesEvent } from '@lefa/db';
import { allMine, dropShortLink, isUuid, list, NOT_YOURS, rude, shownCreator, shownWorks, STALE, text, unchanged, uploadLimited, type ShownCreator, type ShownWork } from './creator-works';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { db } from './db';
import { SLOW_DOWN } from './limits';
import { saveImage } from './media';
import { mediaUrl } from './storage';

const LIMITS = CREATOR_SPACE_LIMITS.series;

export type SeriesView = {
  id: string; title: string; intro: string; world: string; characters: SeriesCharacter[]; timeline: SeriesEvent[]; visibility: CreatorVisibility; mine: boolean;
  coverUrl: string | null; creator: ShownCreator; works: ShownWork[];
};

const rowOf = async (id: string) => {
  if (!isUuid(id)) return null;
  const [r] = await db.execute(sql`select s.id, s.owner_id, s.title, s.intro, s.world, s.characters, s.timeline, s.visibility, s.updated_at::text as version,
      (select m.storage_key from media m where m.id = s.cover_media_id and m.owner_id = s.owner_id) as cover from series s where s.id = ${id}`) as unknown as
    { id: string; owner_id: string; title: string; intro: string; world: string; characters: SeriesCharacter[]; timeline: SeriesEvent[]; visibility: CreatorVisibility; version: string; cover: string | null }[];
  return r ?? null;
};

/** 방문자 화면 (주인이 봐도 방문자가 보는 작품만). 볼 수 없으면 null */
export async function seriesView(viewerId: string | null, id: string, handle: string): Promise<SeriesView | null> {
  const r = await rowOf(id);
  if (!r) return null;
  const mine = viewerId === r.owner_id;
  if (!mine && r.visibility === 'private') return null;
  const creator = await shownCreator(viewerId, r.owner_id, handle);
  if (!creator) return null;
  const works = await shownWorks(r.owner_id, sql`select project_id, position, note from series_works where series_id = ${r.id}`);
  return {
    id: r.id, title: r.title, intro: r.intro, world: r.world, characters: r.characters, timeline: r.timeline, visibility: r.visibility, mine,
    coverUrl: r.cover ? mediaUrl(r.cover) : works.find((w) => w.cover)?.cover?.url ?? null, creator, works,
  };
}

export type SeriesDraft = {
  /** 저장 · 삭제할 때 돌려보내는 판 */
  version: string;
  id: string; title: string; intro: string; world: string; characters: SeriesCharacter[]; timeline: SeriesEvent[]; visibility: CreatorVisibility;
  coverUrl: string | null; works: { id: string; note: string }[];
};

/** 편집 화면: 주인만. 남의 것 · 없는 것은 null */
export async function seriesDraft(ownerId: string, id: string): Promise<SeriesDraft | null> {
  const r = await rowOf(id);
  if (!r || r.owner_id !== ownerId) return null;
  const works = await db.execute(sql`select w.project_id as id, w.note from series_works w join projects pr on pr.id = w.project_id where w.series_id = ${r.id} and pr.owner_id = ${ownerId} order by w.position`) as unknown as { id: string; note: string }[];
  return { version: r.version, id: r.id, title: r.title, intro: r.intro, world: r.world, characters: r.characters, timeline: r.timeline, visibility: r.visibility, coverUrl: r.cover ? mediaUrl(r.cover) : null, works: [...works] };
}

export type SaveSeriesResult = { ok: true; id: string; version: string } | { error: string } | 'missing';

/** 만들기(id 없음) · 고치기. 'missing' = 내 시리즈가 아니다 (화면은 404) */
export async function saveSeries(ownerId: string, form: FormData): Promise<SaveSeriesResult> {
  const id = String(form.get('id') ?? '');
  const old = id ? await rowOf(id) : null;
  if (id && old?.owner_id !== ownerId) return 'missing';
  if (old && String(form.get('version') ?? '') !== old.version) return { error: STALE };

  const title = text(form.get('title'), LIMITS.title);
  if (!title) return { error: 'Enter a title.' };
  const intro = text(form.get('intro'), LIMITS.intro);
  const world = text(form.get('world'), LIMITS.world);
  const characters = list(form.get('characters')).map((c) => ({ name: text(c.name, LIMITS.characterName), description: text(c.description, LIMITS.characterDescription) })).filter((c) => c.name);
  const timeline = list(form.get('timeline')).map((e) => ({ when: text(e.when, LIMITS.eventWhen), title: text(e.title, LIMITS.eventTitle), description: text(e.description, LIMITS.eventDescription) })).filter((e) => e.title);
  if (characters.length > LIMITS.characters) return { error: 'Too many characters.' };
  if (timeline.length > LIMITS.events) return { error: 'Too many timeline entries.' };
  const works = [...new Map(list(form.get('works')).map((w) => [String(w.id), text(w.note, LIMITS.workNote)]))].map(([projectId, note]) => ({ projectId, note }));
  if (works.length > LIMITS.works) return { error: 'Too many works.' };
  if (!(await allMine(ownerId, works.map((w) => w.projectId)))) return { error: NOT_YOURS };
  const asked = String(form.get('visibility') ?? '');
  const visibility = (CREATOR_VISIBILITIES as readonly string[]).includes(asked) ? asked as CreatorVisibility : old?.visibility ?? 'private';
  const bad = rude(title, intro, world, ...characters.flatMap((c) => [c.name, c.description]), ...timeline.flatMap((e) => [e.when, e.title, e.description]), ...works.map((w) => w.note));
  if (bad) return { error: bad };
  if (!id) {
    const [n] = await db.execute(sql`select count(*)::int as n from series where owner_id = ${ownerId}`) as unknown as { n: number }[];
    if (n!.n >= LIMITS.perOwner) return { error: 'You’ve reached the number of series you can have.' };
  }

  // 표지: 올린 사진(내 media) · 'coverReset'이면 첫 작품 표지로 되돌린다 · 둘 다 아니면 그대로
  const file = form.get('cover');
  let coverMediaId: string | null | undefined = form.get('coverReset') === '1' ? null : undefined;
  if (file instanceof File && file.size) {
    if (await uploadLimited(ownerId)) return { error: SLOW_DOWN };
    const r = await saveImage(ownerId, file); if (!r.ok) return { error: r.error }; coverMediaId = r.id; }

  const values = { title, intro, world, characters, timeline, visibility, updatedAt: new Date(), ...(coverMediaId !== undefined ? { coverMediaId } : {}) };
  const written = { id: series.id, version: sql<string>`${series.updatedAt}::text` };
  const saved = await db.transaction(async (tx) => {
    // 위에서 확인한 뒤에 다른 저장이 먼저 끝났으면 0행 — 아무것도 바꾸지 않는다
    const [row] = old
      ? await tx.update(series).set(values).where(and(eq(series.id, old.id), unchanged(series.updatedAt, old.version))).returning(written)
      : await tx.insert(series).values({ ownerId, ...values }).returning(written);
    if (!row) return null;
    const sid = row.id;
    await tx.delete(seriesWorks).where(eq(seriesWorks.seriesId, sid));
    if (works.length) await tx.insert(seriesWorks).values(works.map((w, position) => ({ seriesId: sid, position, ...w })));
    return row;
  });
  return saved ? { ok: true, ...saved } : { error: STALE };
}

/** 시리즈만 지운다 — 작품은 그대로. 내 것이 아니면 false */
export async function deleteSeries(ownerId: string, id: string, version: string): Promise<boolean | 'stale'> {
  if ((await rowOf(id))?.owner_id !== ownerId) return false;
  return db.transaction(async (tx) => {
    const [gone] = await tx.delete(series).where(and(eq(series.id, id), unchanged(series.updatedAt, version))).returning({ id: series.id });
    if (!gone) return 'stale';
    await dropShortLink(tx, 'series', id);
    return true;
  });
}
