// 제작 일지 (J01, CREATOR_SPACE_ENABLED). 규칙
//  - 전부 주인만. 남의 작품 · 기록은 없는 것과 같다. 일지 표를 읽는 공개 쿼리는 만들지 않는다
//  - 저장은 version이 같을 때만. 같은 값을 다시 보내면(재시도) 성공
//  - 작품 본문에 넣기 = 고른 기록의 발췌만 초안 전시 구성의 제작 일지 블록으로 (toJournalEntries). 게시는 전시 구성과 같이
import { randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { contentError } from './content-filter';
import { db } from './db';
import { JOURNAL_KEYS, JOURNAL_LIMITS, JOURNAL_SOURCE_KEYS, JOURNAL_STAGE_LABEL, toJournalEntries, type JournalEntryView, type JournalFields } from './journal-config';
import { rateLimited, SLOW_DOWN } from './limits';
import { saveMedia } from './media';
import { inUse } from './media-derive';
import { story3dOn } from './creator-space';
import { ownedWork } from './media-projects';
import { saveStory } from './story';
import { EMPTY_STORY, parseStory, STORY_LIMITS, type StoryBlockContent, type StoryDoc } from './story-config';
import { mediaUrl, remove } from './storage';

export type JournalError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'CONFLICT' | 'RATE_LIMITED'; theirs?: JournalEntryView };
export type JournalResult<T extends object = object> = ({ ok: true } & T) | JournalError;
export type JournalFile = { id: string; url: string; video: boolean };
export type JournalView = {
  entries: JournalEntryView[]; files: Record<string, JournalFile>;
  revisions: { id: string; number: number }[];
  /** 이 작품에 이은 제작 기록 게시물 (읽기만) */
  posts: number;
};

const NOT_FOUND: JournalError = { error: 'That entry wasn’t found.', code: 'NOT_FOUND' };
const BAD: JournalError = { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
const CONFLICT = 'This entry was saved somewhere else.';

type Exec = Pick<typeof db, 'execute'>;
type Row = {
  id: string; project_id: string; title: string; made_on: string | null; stage: JournalFields['stage']; body: string; private_memo: string; media_ids: string[]; revision_id: string | null;
  position: number; excerpt_text: string; excerpt_media_ids: string[]; selected: boolean; version: number; needs_check: boolean; created_at: Date | string; updated_at: Date | string;
};
const inList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);
const uuids = (ids: string[]) => (ids.length ? sql`array[${inList(ids)}]::uuid[]` : sql`'{}'::uuid[]`);
const COLUMNS = sql`j.id, j.project_id, j.title, j.made_on::text as made_on, j.stage, j.body, j.private_memo, to_jsonb(j.media_ids) as media_ids, j.revision_id, j.position, j.excerpt_text,
  to_jsonb(j.excerpt_media_ids) as excerpt_media_ids, j.selected, j.version, coalesce(j.source_updated_at > j.excerpt_checked_at, false) as needs_check, j.created_at, j.updated_at`;

/** 초안 전시 구성의 제작 일지 블록이 가리키는 기록 id */
async function storyDraft(x: Exec, projectId: string, lock = false): Promise<{ story: StoryDoc; version: number }> {
  const [r] = await x.execute(sql`select draft, version from work_stories where work_id = ${projectId} ${lock ? sql`for update` : sql``}`) as unknown as { draft: unknown; version: number }[];
  const parsed = r ? parseStory(r.draft) : null;
  return { story: parsed?.ok ? parsed.story : EMPTY_STORY, version: r?.version ?? 0 };
}
const journalIds = (story: StoryDoc) => new Set(story.blocks.flatMap((b) => (b.type === 'journal' ? (b.data.entries ?? []).flatMap((e) => e.journalId ?? []) : [])));

const view = (r: Row, used: Set<string>): JournalEntryView => ({
  id: r.id, title: r.title, madeOn: r.made_on, stage: r.stage, body: r.body, privateMemo: r.private_memo, mediaIds: r.media_ids, revisionId: r.revision_id, position: r.position,
  excerptText: r.excerpt_text, excerptMediaIds: r.excerpt_media_ids, selected: r.selected, version: r.version, createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
  inStory: used.has(r.id), needsCheck: r.needs_check,
});

/** 내 작품의 내 기록 하나 (lock이면 tx 끝까지) */
async function entryRow(x: Exec, userId: string, id: unknown, lock = false): Promise<Row | null> {
  if (!isUuid(id)) return null;
  const [r] = await x.execute(sql`select ${COLUMNS} from journal_entries j join projects pr on pr.id = j.project_id where j.id = ${id} and pr.owner_id = ${userId} ${lock ? sql`for update of j` : sql``}`) as unknown as Row[];
  return r && await ownedWork(userId, r.project_id) ? r : null;
}
async function entryView(userId: string, id: string): Promise<JournalEntryView | null> {
  const r = await entryRow(db, userId, id);
  return r ? view(r, journalIds((await storyDraft(db, r.project_id)).story)) : null;
}

async function filesOf(userId: string, ids: string[]): Promise<Record<string, JournalFile>> {
  if (!ids.length) return {};
  const rows = await db.execute(sql`select id, storage_key, mime from media where owner_id = ${userId} and id in (${inList(ids)})`) as unknown as { id: string; storage_key: string; mime: string }[];
  return Object.fromEntries(rows.map((r) => [r.id, { id: r.id, url: mediaUrl(r.storage_key), video: r.mime.startsWith('video/') }]));
}

/** J01 화면. 남의 작품이면 null */
export async function journalView(userId: string, projectId: unknown): Promise<JournalView | null> {
  if (!isUuid(projectId) || !(await ownedWork(userId, projectId))) return null;
  const rows = await db.execute(sql`select ${COLUMNS} from journal_entries j where j.project_id = ${projectId} order by j.position, j.created_at`) as unknown as Row[];
  const used = journalIds((await storyDraft(db, projectId)).story);
  const revisions = await db.execute(sql`select id, number from revisions where project_id = ${projectId} and status = 'ready' order by number desc`) as unknown as { id: string; number: number }[];
  const [posts] = await db.execute(sql`select count(*)::int as n from posts where project_id = ${projectId} and author_id = ${userId} and kind = 'progress' and hidden_at is null`) as unknown as { n: number }[];
  return { entries: rows.map((r) => view(r, used)), files: await filesOf(userId, [...new Set(rows.flatMap((r) => r.media_ids))]), revisions: revisions.map((r) => ({ id: r.id, number: r.number })), posts: posts!.n };
}

export async function createEntry(userId: string, projectId: unknown): Promise<JournalResult<{ entry: JournalEntryView }>> {
  if (!isUuid(projectId) || !(await ownedWork(userId, projectId))) return NOT_FOUND;
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from projects where id = ${projectId} for update`);
    const [c] = await tx.execute(sql`select count(*)::int as n, coalesce(max(position), -1)::int as top from journal_entries where project_id = ${projectId}`) as unknown as { n: number; top: number }[];
    if (c!.n >= JOURNAL_LIMITS.entries) return null;
    const [r] = await tx.execute(sql`insert into journal_entries (project_id, position) values (${projectId}, ${c!.top + 1}) returning id`) as unknown as { id: string }[];
    return r!.id;
  });
  if (!id) return { error: 'You can’t add more entries.', code: 'BAD_INPUT' };
  return { ok: true, entry: (await entryView(userId, id))! };
}

/** 받은 칸만 다듬어 돌려준다. 틀리면 null */
function clean(data: unknown): Partial<JournalFields> | null {
  if (!data || typeof data !== 'object') return null;
  const out: Record<string, unknown> = {};
  const max = { title: JOURNAL_LIMITS.title, body: JOURNAL_LIMITS.body, privateMemo: JOURNAL_LIMITS.memo, excerptText: JOURNAL_LIMITS.excerpt } as const;
  for (const k of JOURNAL_KEYS) {
    if (!(k in data)) continue;
    const v = (data as Record<string, unknown>)[k];
    if (k === 'title' || k === 'body' || k === 'privateMemo' || k === 'excerptText') {
      if (typeof v !== 'string' || v.length > max[k]) return null;
      out[k] = v;
    } else if (k === 'madeOn') {
      if (v !== null && v !== '' && !(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v))) return null;
      out[k] = v || null;
    } else if (k === 'stage') {
      if (v !== null && v !== '' && !JOURNAL_STAGE_LABEL.some(([s]) => s === v)) return null;
      out[k] = v || null;
    } else if (k === 'revisionId') {
      if (v !== null && v !== '' && !isUuid(v)) return null;
      out[k] = v || null;
    } else {
      if (!Array.isArray(v) || v.length > JOURNAL_LIMITS.media || !v.every(isUuid)) return null;
      out[k] = [...new Set(v.map((x) => (x as string).toLowerCase()))];
    }
  }
  return out as Partial<JournalFields>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fieldsOf = (r: Row): JournalFields => view(r, new Set());

export async function saveEntry(userId: string, id: unknown, version: unknown, data: unknown): Promise<JournalResult<{ entry: JournalEntryView }>> {
  const next = clean(data);
  if (!next) return BAD;
  let dropped: string[] = [];
  const result = await db.transaction(async (tx): Promise<JournalError | 'conflict' | null> => {
    const row = await entryRow(tx, userId, id, true);
    if (!row) return NOT_FOUND;
    const now = fieldsOf(row);
    const changed = (Object.keys(next) as (keyof JournalFields)[]).filter((k) => !same(now[k], next[k]));
    if (!changed.length) return null;
    if (row.version !== version) return 'conflict';
    const f = { ...now, ...next };
    // 새로 담는 파일은 내 사진 · 동영상만. 발췌의 사진은 이 기록의 파일 가운데 정지 사진만
    const added = f.mediaIds.filter((m) => !now.mediaIds.includes(m));
    const kinds = f.mediaIds.length ? await tx.execute(sql`select id, mime from media where owner_id = ${userId} and (mime like 'image/%' or mime like 'video/%') and id in (${inList(f.mediaIds)})`) as unknown as { id: string; mime: string }[] : [];
    if (added.some((m) => !kinds.some((k) => k.id === m))) return { error: 'That photo wasn’t found.', code: 'BAD_INPUT' };
    f.excerptMediaIds = f.excerptMediaIds.filter((m) => f.mediaIds.includes(m) && kinds.some((k) => k.id === m && k.mime.startsWith('image/')));
    if (f.revisionId && changed.includes('revisionId')) {
      const [rv] = await tx.execute(sql`select 1 from revisions where id = ${f.revisionId} and project_id = ${row.project_id}`) as unknown as unknown[];
      if (!rv) return BAD;
    }
    const source = changed.some((k) => JOURNAL_SOURCE_KEYS.includes(k));
    const reviewed = changed.includes('excerptText') || changed.includes('excerptMediaIds'); // 발췌를 손봤으면 확인한 것
    await tx.execute(sql`update journal_entries set title = ${f.title}, made_on = ${f.madeOn}::date, stage = ${f.stage}, body = ${f.body}, private_memo = ${f.privateMemo},
      media_ids = ${uuids(f.mediaIds)}, revision_id = ${f.revisionId}, excerpt_text = ${f.excerptText}, excerpt_media_ids = ${uuids(f.excerptMediaIds)},
      source_updated_at = ${source ? sql`clock_timestamp()` : sql`source_updated_at`},
      excerpt_checked_at = ${reviewed ? sql`clock_timestamp()` : sql`excerpt_checked_at`},
      version = version + 1, updated_at = now() where id = ${row.id}`);
    dropped = now.mediaIds.filter((m) => !f.mediaIds.includes(m));
    return null;
  });
  if (result && result !== 'conflict') return result;
  const entry = await entryView(userId, id as string);
  if (!entry) return NOT_FOUND;
  if (result === 'conflict') return { error: CONFLICT, code: 'CONFLICT', theirs: entry };
  await dropUnused(userId, dropped);
  return { ok: true, entry };
}

async function touch(userId: string, id: unknown, set: SQL): Promise<JournalResult<{ entry: JournalEntryView }>> {
  if (!(await entryRow(db, userId, id))) return NOT_FOUND;
  await db.execute(sql`update journal_entries set ${set} where id = ${id as string}`);
  return { ok: true, entry: (await entryView(userId, id as string))! };
}
/** 원본 다시 가져오기: 발췌문 := 본문 (한도까지) */
export const pullExcerpt = (userId: string, id: unknown) =>
  touch(userId, id, sql`excerpt_text = left(body, ${JOURNAL_LIMITS.excerpt}), excerpt_checked_at = clock_timestamp(), version = version + 1, updated_at = now()`);
export const confirmExcerpt = (userId: string, id: unknown) => touch(userId, id, sql`excerpt_checked_at = clock_timestamp()`);
/** 공개 후보로 고르기 — 공개가 아니다. 글 칸의 version은 올리지 않는다 */
export const selectEntry = (userId: string, id: unknown, selected: unknown) => touch(userId, id, sql`selected = ${selected === true}`);

export async function orderEntries(userId: string, projectId: unknown, ids: unknown): Promise<JournalResult> {
  if (!isUuid(projectId) || !(await ownedWork(userId, projectId))) return NOT_FOUND;
  if (!Array.isArray(ids) || !ids.length || ids.length > JOURNAL_LIMITS.entries || !ids.every(isUuid)) return BAD;
  await db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) await tx.execute(sql`update journal_entries set position = ${i} where id = ${id} and project_id = ${projectId}`);
  });
  return { ok: true };
}

/** 어디에서도 쓰지 않게 된 내 파일을 지운다 (영상이면 포스터도) */
async function dropUnused(userId: string, ids: string[]) {
  if (!ids.length) return;
  const gone = await db.execute(sql`delete from media m where m.owner_id = ${userId} and m.id in (${inList(ids)}) and not ${inUse(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
}

/** 작품을 지우기 전에 일지의 파일을 모은다 (줄은 작품을 따라 지워진다). 돌려주는 함수를 지운 뒤에 부른다 */
export async function dropWorkJournal(userId: string, projectId: string): Promise<() => Promise<void>> {
  const rows = await db.execute(sql`select distinct m.id from journal_entries je join projects pr on pr.id = je.project_id cross join lateral unnest(je.media_ids || je.excerpt_media_ids) as m(id)
    where je.project_id = ${projectId} and pr.owner_id = ${userId}`) as unknown as { id: string }[];
  return () => dropUnused(userId, rows.map((r) => r.id));
}

/** 전시 구성 편집의 '원문과 다른 발췌'(R03): 초안의 일지 줄이 가리키는 기록의 원문. 주인 확인은 부르는 쪽이 먼저 한다 */
export type JournalSource = { title: string; body: string; needsCheck: boolean };
export async function journalSources(projectId: string, ids: string[]): Promise<Record<string, JournalSource>> {
  if (!ids.length) return {};
  const rows = await db.execute(sql`select ${COLUMNS} from journal_entries j where j.project_id = ${projectId} and j.id in (${inList(ids)})`) as unknown as Row[];
  return Object.fromEntries(rows.map((r) => [r.id, { title: r.title, body: r.body, needsCheck: r.needs_check }]));
}

/** 지우기 전에 보여줄 것: 게시본과 초안 전시 구성에서 이 기록을 쓰는 곳. 3D 스토리가 꺼져 있으면 null (옛 확인 창) */
export type JournalImpact = { published: number; draft: boolean };
export async function journalImpact(userId: string, id: unknown): Promise<JournalResult<{ impact: JournalImpact | null }>> {
  const row = await entryRow(db, userId, id);
  if (!row) return NOT_FOUND;
  if (!story3dOn()) return { ok: true, impact: null };
  const [r] = await db.execute(sql`select published from work_stories where work_id = ${row.project_id}`) as unknown as { published: unknown }[];
  const shown = r?.published ? parseStory(r.published) : null;
  return { ok: true, impact: {
    published: shown?.ok ? shown.story.blocks.flatMap((b) => b.data.entries ?? []).filter((e) => e.journalId === row.id).length : 0,
    draft: journalIds((await storyDraft(db, row.project_id)).story).has(row.id),
  } };
}

/** 지우면 바로 영구 삭제. 초안 전시 구성에서도 뺀다 (게시한 발췌는 다음 교체까지 남는다) */
export async function deleteEntry(userId: string, id: unknown): Promise<JournalResult> {
  const files = await db.transaction(async (tx) => {
    const row = await entryRow(tx, userId, id, true);
    if (!row) return null;
    const { story, version } = await storyDraft(tx, row.project_id, true);
    if (version && journalIds(story).has(row.id)) {
      const blocks = story.blocks.map((b) => (b.type === 'journal' ? { ...b, data: { ...b.data, entries: (b.data.entries ?? []).filter((e) => e.journalId !== row.id) } } : b));
      await tx.execute(sql`update work_stories set draft = ${JSON.stringify({ ...story, blocks })}::jsonb, version = version + 1, updated_at = now() where work_id = ${row.project_id}`);
    }
    await tx.execute(sql`delete from journal_entries where id = ${row.id}`);
    return [...new Set([...row.media_ids, ...row.excerpt_media_ids])];
  });
  if (!files) return NOT_FOUND;
  await dropUnused(userId, files);
  return { ok: true };
}

/** 일지에 올리는 사진 · 영상. 작품 갤러리에는 넣지 않는다 */
export async function uploadMedia(userId: string, projectId: unknown, file: unknown): Promise<JournalResult<{ file: JournalFile }>> {
  if (!isUuid(projectId) || !(await ownedWork(userId, projectId))) return NOT_FOUND;
  if (!(file instanceof File) || !file.size) return { error: 'Choose a photo.', code: 'BAD_INPUT' };
  if (await rateLimited(`journal-upload:${userId}`, JOURNAL_LIMITS.upload, JOURNAL_LIMITS.uploadWindowMs)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const saved = await saveMedia(userId, file);
  if (!saved.ok) return { error: saved.error, code: 'BAD_INPUT' };
  return { ok: true, file: (await filesOf(userId, [saved.id]))[saved.id]! };
}

/** 작품 본문에 넣기: 고른 순서대로. 같은 기록은 바꾼다. body · 비공개 메모는 넘기지 않는다 */
export async function addToStory(userId: string, projectId: unknown, ids: unknown): Promise<JournalResult<{ count: number }>> {
  if (!isUuid(projectId) || !(await ownedWork(userId, projectId))) return NOT_FOUND;
  if (!Array.isArray(ids) || !ids.length || !ids.every(isUuid) || new Set(ids).size !== ids.length) return BAD;
  if (ids.length > STORY_LIMITS.entries) return { error: 'You can’t add more entries.', code: 'BAD_INPUT' };
  // 발췌에 필요한 칸만 읽는다
  const rows = await db.execute(sql`select id, title, made_on::text as "madeOn", excerpt_text as "excerptText", to_jsonb(excerpt_media_ids) as "excerptMediaIds"
    from journal_entries where project_id = ${projectId} and id in (${inList(ids as string[])})`) as unknown as Parameters<typeof toJournalEntries>[0];
  if (rows.length !== ids.length) return NOT_FOUND;
  const picked = toJournalEntries((ids as string[]).map((id) => rows.find((r) => r.id === id)!));
  const rude = contentError(...picked.flatMap((e) => [e.title, e.text]));
  if (rude) return { error: rude, code: 'BAD_INPUT' };
  const { story, version } = await storyDraft(db, projectId);
  let block = story.blocks.find((b) => b.type === 'journal');
  const blocks: StoryBlockContent[] = [...story.blocks];
  if (!block) { block = { id: randomUUID(), type: 'journal', hidden: false, data: { title: '', entries: [] } }; blocks.push(block); }
  const entries = [...(block.data.entries ?? [])];
  for (const e of picked) {
    const at = entries.findIndex((x) => x.journalId === e.journalId);
    const item = { id: at >= 0 ? entries[at]!.id : randomUUID(), ...e, mediaId: e.mediaIds[0] ?? null };
    if (at >= 0) entries[at] = item; else entries.push(item);
  }
  const r = await saveStory(userId, projectId, { blocks: blocks.map((b) => (b.id === block!.id ? { ...b, data: { ...b.data, entries } } : b)) }, version);
  return 'ok' in r ? { ok: true, count: picked.length } : { error: r.error, code: r.code };
}
