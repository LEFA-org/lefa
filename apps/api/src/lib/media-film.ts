// 영상 프리셋 3종의 자료와 만들기 (시안 7-10 ~ 7-13). 규칙
//  - 내 작품만 (남의 것 · 없는 것은 null / NOT_FOUND). 원본(작품 사진 · 전시 구성 · 제작 일지)은 읽기만 한다
//  - 일지의 비공개 메모(private_memo)와 본문(body)은 읽지 않는다 — 자막은 전시 발췌, 없으면 제목
//  - 사진은 복사하지 않고 같은 media를 가리킨다 (meta에 uploaded가 없어 프로젝트를 지워도 원본은 남는다)
//  - 만들 때 스냅샷을 함께 저장한다 (media-scene/film — 미리보기 · 내보내기가 같은 스냅샷을 evaluate()한다)
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { mediaProjectAssets, mediaProjects } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { FILM_CONFIG, isFilmSlug, type FilmSlug } from './media-film-config';
import { buildLogPhotos } from './media-buildlog';
import { recordMedia } from './media-events';
import { PROJECTS_LIMIT, projectsFull, type ProjectResult } from './media-projects';
import { buildFilm, type FilmInput } from './media-scene/film';
import { parseStory, visibleStory, type StoryDoc } from './story-config';
import { mediaUrl } from './storage';
import { studioWork } from './visibility';

type Row = Record<string, unknown>;
const inList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
type Record_ = NonNullable<FilmInput['records']>[number] & { mediaId: string };
export type FilmSources = {
  work: { id: string; title: string; creator: string; year: number; cover: string | null };
  photos: { id: string; url: string }[];
  scenes: { asset: string; focus: { x: number; y: number; zoom: number } | null; heading: string; line: string }[];
  intent: string;
  records: Record_[];
};

/** 내 작품의 자료. 내 작품이 아니면 null */
export async function filmSources(userId: string, workId: unknown): Promise<FilmSources | null> {
  if (!isUuid(workId)) return null;
  const [w] = await db.execute(sql`select pr.id, pr.title, pr.cover_media_id, (select display_name from profiles where user_id = ${userId}) as creator,
      extract(year from pr.created_at)::int as year
    from projects pr where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as Row[];
  if (!w) return null;
  const rows = await db.execute(sql`select m.id, m.storage_key from project_media pm join media m on m.id = pm.media_id
    where pm.project_id = ${workId} and m.kind = 'image' order by (m.id = ${w.cover_media_id as string | null}) desc nulls last, pm.position limit 20`) as unknown as Row[];
  const [s] = await db.execute(sql`select draft from work_stories where work_id = ${workId}`) as unknown as Row[];
  const parsed = s ? parseStory(s.draft) : null;
  const story: StoryDoc = parsed?.ok ? visibleStory(parsed.story) : { blocks: [] };
  const points = story.blocks.flatMap((b) => b.data.points ?? []).filter((p) => p.mediaId);
  const journal = await db.execute(sql`select title, made_on::text as made_on, excerpt_text, to_jsonb(excerpt_media_ids) as excerpt_media, to_jsonb(media_ids) as media, selected
    from journal_entries where project_id = ${workId} order by made_on nulls last, position`) as unknown as { title: string; made_on: string | null; excerpt_text: string; excerpt_media: string[]; media: string[]; selected: boolean }[];
  const wanted = [...new Set([...points.map((p) => p.mediaId!), ...journal.flatMap((j) => [...j.excerpt_media, ...j.media])])];
  // 내 사진인 것만 (동영상 · 남의 것 · 지운 것은 뺀다)
  const own = wanted.length ? await db.execute(sql`select id, storage_key from media where owner_id = ${userId} and kind = 'image' and id in (${inList(wanted)})`) as unknown as Row[] : [];
  const urls = new Map([...own, ...rows].map((r) => [r.id as string, mediaUrl(r.storage_key as string)]));
  // 창작자가 일지에서 고른 기록만 쓴다 — 안 고른 기록의 사진 · 제목은 영상에 들어가지 않는다
  const chosen = journal.filter((j) => j.selected);
  let records: Record_[] = chosen.flatMap((j) => {
    const mediaId = [...j.excerpt_media, ...j.media].find((id) => urls.has(id));
    if (!mediaId) return [];
    const caption = (j.excerpt_text.trim().split('\n')[0] || j.title.trim()).slice(0, FILM_CONFIG.text.line);
    return [{ mediaId, asset: null, date: j.made_on, label: j.title.trim().slice(0, FILM_CONFIG.text.label), caption }];
  });
  if (!records.length) {
    // 고른 기록이 없으면 Build Log(공개 진행 글) 사진과 날짜 — 자막은 비워 둔다 (지어내지 않는다)
    const log = await buildLogPhotos(userId, workId);
    records = (log?.photos ?? []).map((p) => { urls.set(p.mediaId, p.url); return { mediaId: p.mediaId, asset: null, date: p.date, label: '', caption: '' }; });
  }
  const statement = story.blocks.find((b) => b.type === 'statement')?.data.text?.trim() ?? '';
  const photos = rows.map((r) => ({ id: r.id as string, url: urls.get(r.id as string)! }));
  const scenes = points.filter((p) => urls.has(p.mediaId!)).map((p) => ({ asset: p.mediaId!, focus: p.focus ? { x: p.focus.cx, y: p.focus.cy, zoom: p.focus.zoom } : null,
    heading: p.title.trim().slice(0, FILM_CONFIG.text.heading), line: p.description.trim().slice(0, FILM_CONFIG.text.line) }));
  return { work: { id: w.id as string, title: w.title as string, creator: (w.creator as string | null) ?? '', year: w.year as number, cover: photos[0]?.url ?? null },
    photos, scenes, intent: statement.slice(0, FILM_CONFIG.text.quote), records: records.slice(0, FILM_CONFIG.documentary.entries) };
}

/** 프리셋마다: 만들 수 있는지 · 가져오는 수 */
export const filmCards = (s: FilmSources): Record<FilmSlug, { ready: boolean; count: number }> => ({
  'exhibition-film': { ready: s.photos.length > 0, count: s.photos.length },
  'story-cinematic': { ready: s.photos.length > 0, count: Math.min(1, s.scenes.length) },
  'build-documentary': { ready: s.records.length > 0, count: s.records.length },
});

export type CreateFilmInput = { workId?: unknown; preset?: unknown; locale?: unknown; words?: unknown };

export async function createFilm(userId: string, raw: CreateFilmInput): Promise<ProjectResult<{ id: string }>> {
  if (!isFilmSlug(raw?.preset)) return { error: 'That template isn’t available.', code: 'BAD_INPUT' };
  const slug = raw.preset;
  const src = await filmSources(userId, raw.workId);
  if (!src) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
  if (!filmCards(src)[slug].ready) return { error: slug === 'build-documentary' ? 'Choose journal entries with photos first.' : 'Add a photo to this work first.', code: 'BAD_INPUT' };
  if (await projectsFull(userId, db)) return PROJECTS_LIMIT;
  const locale = raw.locale === 'ko' || raw.locale === 'ja' ? raw.locale : 'en';
  const words = (raw.words ?? {}) as Record<string, unknown>;
  const word = (k: string) => (typeof words[k] === 'string' ? (words[k] as string).slice(0, FILM_CONFIG.text.line) : '');

  // 쓰는 사진마다 프로젝트 파일 한 줄 (행 id가 스냅샷의 자산 id)
  const rows = new Map<string, { id: string; from: string; date?: string }>();
  const row = (mediaId: string, from: string, date?: string | null) => {
    const have = rows.get(mediaId) ?? { id: randomUUID(), from, ...(date ? { date } : {}) }; rows.set(mediaId, have); return have.id;
  };
  const input: FilmInput = { locale, title: src.work.title, creator: src.work.creator, year: src.work.year, words: { byline: word('byline'), why: word('why') }, photos: [] };
  if (slug === 'build-documentary') {
    input.records = src.records.map((r) => ({ label: r.label, caption: r.caption, date: r.date, asset: row(r.mediaId, 'journal', r.date) }));
    input.photos = input.records.map((r) => r.asset!);
  } else {
    input.photos = src.photos.slice(0, 3).map((p) => row(p.id, 'work'));
    input.scenes = src.scenes.length ? src.scenes.slice(0, FILM_CONFIG.exhibition.details).map((x) => ({ ...x, asset: row(x.asset, 'story') })) : undefined;
    if (slug === 'story-cinematic') input.intent = src.intent;
  }
  const snapshot = buildFilm(slug, input);
  const bytes = await db.execute(sql`select id, bytes from media where id in (${inList([...rows.keys()])})`) as unknown as { id: string; bytes: number | null }[];
  const size = new Map(bytes.map((b) => [b.id, b.bytes]));
  const id = await db.transaction(async (tx) => {
    if (await projectsFull(userId, tx, true)) return null;
    const [p] = await tx.insert(mediaProjects).values({ ownerId: userId, title: src.work.title, aspect: snapshot.aspect, durationS: Math.round(snapshot.durationFrames / snapshot.fps), template: slug.replace(/-/g, '_'),
      sourceKind: 'work', workId: src.work.id, mode: 'quick', kind: 'video', snapshot }).returning({ id: mediaProjects.id });
    await tx.insert(mediaProjectAssets).values([...rows.entries()].map(([mediaId, a], n) => ({ id: a.id, projectId: p!.id, kind: 'image' as const, name: '', mediaId, bytes: size.get(mediaId) ?? null, status: 'ready' as const,
      position: n, meta: { from: a.from, ...(a.date ? { date: a.date } : {}) } })));
    return p!.id;
  });
  if (!id) return PROJECTS_LIMIT;
  await recordMedia(userId, 'media_project_created', { project: id, detail: 'work' });
  await recordMedia(userId, 'template_applied', { project: id, detail: slug.replace(/-/g, '_') });
  return { ok: true, id };
}
