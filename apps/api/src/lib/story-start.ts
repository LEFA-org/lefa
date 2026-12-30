// 스토리 시작 흐름의 서버 쪽 (CREATOR_SPACE_ENABLED). 작품 주인만. 저장 · 게시는 lib/story 그대로 — 여기서는 읽기만 한다.
// 이미 스토리(블록 · 3D 포인트가 있는 저장본 또는 게시본)가 있으면 흐름을 열지 않는다 (덮어쓰지 않게)
import { sql } from 'drizzle-orm';
import { db } from './db';
import { toJournalEntries } from './journal-config';
import { ownedWork } from './media-projects';
import { storyStudio, type StoryFiles } from './story';
import type { StartJournal } from './story-start-config';
import { mediaUrl } from './storage';
import { ownRow, workDraft } from './work-draft';

/** 저장본에 블록이나 3D 포인트가 있거나 게시본이 있다. 작품 주인인지는 부르는 쪽이 본다 */
export async function hasStory(workId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select 1 from work_stories where work_id = ${workId}
    and (published is not null or jsonb_array_length(coalesce(draft->'blocks', '[]'::jsonb)) > 0 or jsonb_array_length(coalesce(draft->'points', '[]'::jsonb)) > 0)`) as unknown as unknown[];
  return !!r;
}

export type StoryStart = {
  work: { id: string; title: string; creator: string; year: number; cover: string | null };
  version: number;
  files: StoryFiles;
  /** 고를 수 있는 사진 — 표지 · 갤러리 순서가 먼저 */
  photos: string[];
  journal: StartJournal[];
};

/** null = 내 작품이 아니다. 'exists' = 이미 스토리가 있다 */
export async function storyStart(userId: string, workId: string): Promise<StoryStart | 'exists' | null> {
  if (!(await ownedWork(userId, workId))) return null;
  if (await hasStory(workId)) return 'exists';
  const data = await storyStudio(userId, workId);
  if (!data) return null;
  const row = await ownRow(db, userId, workId);
  const title = row ? (await workDraft(row)).values.title as string : data.work.title;

  const first = await db.execute(sql`select id from (
      select cover_media_id as id, -1 as position from projects where id = ${workId} and cover_media_id is not null
      union all select media_id, position from project_media where project_id = ${workId}
    ) x order by position`) as unknown as { id: string }[];
  const still = (id: string) => !!data.files[id] && !data.files[id]!.video;
  const photos = [...new Set([...first.map((f) => f.id), ...data.library])].filter(still);

  // 발췌에 필요한 칸만 읽는다 (본문 · 비공개 메모는 읽지 않는다). 제목 · 발췌 · 발췌 사진이 하나도 없는 기록은 넣을 것이 없다
  const rows = await db.execute(sql`select id, title, made_on::text as "madeOn", excerpt_text as "excerptText", to_jsonb(excerpt_media_ids) as "excerptMediaIds"
    from journal_entries where project_id = ${workId} and (title <> '' or excerpt_text <> '' or cardinality(excerpt_media_ids) > 0)
    order by coalesce(made_on, created_at::date), position`) as unknown as Parameters<typeof toJournalEntries>[0];
  const journal = toJournalEntries(rows);

  const files: StoryFiles = { ...data.files };
  const missing = [...new Set(journal.flatMap((j) => j.mediaIds))].filter((id) => !files[id]);
  if (missing.length) {
    const more = await db.execute(sql`select id, storage_key, width, height from media where owner_id = ${userId} and mime like 'image/%' and id in (${sql.join(missing.map((i) => sql`${i}`), sql`, `)})`) as unknown as { id: string; storage_key: string; width: number | null; height: number | null }[];
    for (const m of more) files[m.id] = { id: m.id, url: mediaUrl(m.storage_key), width: m.width, height: m.height, video: false, poster: null };
  }
  return { work: { id: workId, title, creator: data.work.creator, year: data.work.year, cover: data.work.cover }, version: data.version, files, photos, journal };
}
