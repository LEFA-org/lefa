// 전시 (X01 · X02, CREATOR_SPACE_ENABLED): "이력만"(record — 관람 페이지 없음)과 "관람 페이지"(page). 예정 · 진행 중 · 종료는 날짜로 정한다.
// 남에게: 관람 페이지 + 공개 범위가 비공개가 아닐 때만. 끝난 뒤 '안내만'(notice)이면 이름 · 날짜 · 장소 · 작가만 나가고 소개 · 작품 · 사진 · 링크는 나가지 않는다
import { and, eq, sql } from 'drizzle-orm';
import { CREATOR_VISIBILITIES, EXHIBITION_ENDED_BEHAVIORS, EXHIBITION_MODES, exhibitions, exhibits, type CreatorVisibility, type ExhibitionLink } from '@lefa/db';
import { SERIES_SCREEN } from './creator-series-config';
import { dayIn, exhibitionStatus, isDay, webUrl, type ExhibitionStatus } from './creator-series-rules';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { allMine, dropShortLink, isUuid, list, NOT_YOURS, rude, shownCreator, shownWorks, STALE, text, unchanged, uploadLimited, type ShownCreator, type ShownWork } from './creator-works';
import { db } from './db';
import { SLOW_DOWN } from './limits';
import { saveImage } from './media';
import { mediaUrl } from './storage';

const LIMITS = CREATOR_SPACE_LIMITS.exhibition;
export const today = () => dayIn(SERIES_SCREEN.timeZone);

type Mode = (typeof EXHIBITION_MODES)[number];
type Ended = (typeof EXHIBITION_ENDED_BEHAVIORS)[number];
type Row = {
  id: string; owner_id: string; title: string; starts_on: string | null; ends_on: string | null; venue: string; role: string; intro: string; links: ExhibitionLink[];
  photos: { id: string; key: string }[]; mode: Mode; visibility: CreatorVisibility; ended_behavior: Ended; version: string;
};

const rowOf = async (id: string) => {
  if (!isUuid(id)) return null;
  const [r] = await db.execute(sql`select e.id, e.owner_id, e.title, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.venue, e.role, e.intro, e.links, e.mode, e.visibility, e.updated_at::text as version, e.ended_behavior,
      coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'key', m.storage_key) order by p.n) from unnest(e.photo_media_ids) with ordinality p(media_id, n)
        join media m on m.id = p.media_id and m.owner_id = e.owner_id), '[]') as photos
    from exhibitions e where e.id = ${id}`) as unknown as Row[];
  return r ?? null;
};

export type ExhibitionView = {
  id: string; title: string; startsOn: string | null; endsOn: string | null; venue: string; role: string; status: ExhibitionStatus | null;
  mode: Mode; visibility: CreatorVisibility; mine: boolean; creator: ShownCreator;
  /** 끝났고 '안내만' — 아래 것들은 비어 있다 */
  closed: boolean;
  intro: string; links: ExhibitionLink[]; photos: string[]; works: ShownWork[];
};

/** 관람 페이지 (주인이 봐도 방문자가 보는 것만). 볼 수 없으면 null */
export async function exhibitionView(viewerId: string | null, id: string): Promise<ExhibitionView | null> {
  const r = await rowOf(id);
  if (!r) return null;
  const mine = viewerId === r.owner_id;
  if (!mine && (r.visibility === 'private' || r.mode !== 'page')) return null;
  const creator = await shownCreator(viewerId, r.owner_id);
  if (!creator) return null;
  const status = exhibitionStatus(r.starts_on, r.ends_on, today());
  const closed = status === 'ended' && r.ended_behavior === 'notice';
  const works = closed ? [] : await shownWorks(r.owner_id, sql`select project_id, position, label_text as note from exhibits where exhibition_id = ${r.id}`);
  return {
    id: r.id, title: r.title, startsOn: r.starts_on, endsOn: r.ends_on, venue: r.venue, role: r.role, status, mode: r.mode, visibility: r.visibility, mine, creator, closed,
    intro: closed ? '' : r.intro, links: closed ? [] : r.links, photos: closed ? [] : r.photos.map((p) => mediaUrl(p.key)), works,
  };
}

export type ExhibitionDraft = {
  /** 저장 · 삭제할 때 돌려보내는 판 */
  version: string;
  id: string; title: string; startsOn: string; endsOn: string; venue: string; role: string; intro: string; links: string[];
  photos: { id: string; url: string }[]; mode: Mode; visibility: CreatorVisibility; endedBehavior: Ended; works: { id: string; note: string }[];
};

export async function exhibitionDraft(ownerId: string, id: string): Promise<ExhibitionDraft | null> {
  const r = await rowOf(id);
  if (!r || r.owner_id !== ownerId) return null;
  const works = await db.execute(sql`select x.project_id as id, x.label_text as note from exhibits x join projects pr on pr.id = x.project_id where x.exhibition_id = ${r.id} and pr.owner_id = ${ownerId} order by x.position`) as unknown as { id: string; note: string }[];
  return {
    version: r.version, id: r.id, title: r.title, startsOn: r.starts_on ?? '', endsOn: r.ends_on ?? '', venue: r.venue, role: r.role, intro: r.intro, links: r.links.map((l) => l.url),
    photos: r.photos.map((p) => ({ id: p.id, url: mediaUrl(p.key) })), mode: r.mode, visibility: r.visibility, endedBehavior: r.ended_behavior, works: [...works],
  };
}

export type SaveExhibitionResult = { ok: true; id: string; version: string } | { error: string } | 'missing';

const pick = <T extends string>(v: unknown, from: readonly T[], or: T): T => ((from as readonly string[]).includes(String(v)) ? String(v) as T : or);

export async function saveExhibition(ownerId: string, form: FormData): Promise<SaveExhibitionResult> {
  const id = String(form.get('id') ?? '');
  const old = id ? await rowOf(id) : null;
  if (id && old?.owner_id !== ownerId) return 'missing';
  if (old && String(form.get('version') ?? '') !== old.version) return { error: STALE };

  const title = text(form.get('title'), LIMITS.title);
  if (!title) return { error: 'Enter a title.' };
  const startsOn = text(form.get('startsOn'), 10) || null; const endsOn = text(form.get('endsOn'), 10) || null;
  if ((startsOn && !isDay(startsOn)) || (endsOn && !isDay(endsOn))) return { error: 'Check the dates.' };
  if (startsOn && endsOn && endsOn < startsOn) return { error: 'The end date is before the start date.' };
  const venue = text(form.get('venue'), LIMITS.venue); const role = text(form.get('role'), LIMITS.role); const intro = text(form.get('intro'), LIMITS.intro);
  const links: ExhibitionLink[] = [];
  for (const l of list(form.get('links'))) {
    const raw = String(l.url ?? '').trim();
    if (!raw) continue;
    const url = raw.length > LIMITS.linkUrl ? null : webUrl(raw);
    if (!url) return { error: 'Links must start with http:// or https://.' };
    links.push({ label: text(l.label, LIMITS.linkLabel), url });
  }
  if (links.length > LIMITS.links) return { error: 'Too many links.' };
  const works = [...new Map(list(form.get('works')).map((w) => [String(w.id), text(w.note, LIMITS.labelText)]))].map(([projectId, labelText]) => ({ projectId, labelText }));
  if (works.length > LIMITS.exhibits) return { error: 'Too many works.' };
  if (!(await allMine(ownerId, works.map((w) => w.projectId)))) return { error: NOT_YOURS };
  const bad = rude(title, venue, role, intro, ...links.map((l) => l.label), ...works.map((w) => w.labelText));
  if (bad) return { error: bad };
  if (!id) {
    const [n] = await db.execute(sql`select count(*)::int as n from exhibitions where owner_id = ${ownerId}`) as unknown as { n: number }[];
    if (n!.n >= LIMITS.perOwner) return { error: 'You’ve reached the number of exhibitions you can have.' };
  }

  // 현장 사진: 남기는 것은 이 전시에 이미 있는 것 중에서만, 새 것은 파일로
  const keep = new Set(form.getAll('keepPhotos').map(String));
  const kept = (old?.photos ?? []).map((p) => p.id).filter((p) => keep.has(p));
  const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0);
  if (kept.length + files.length > LIMITS.photos) return { error: 'Too many photos.' };
  const added: string[] = [];
  for (const f of files) {
    if (await uploadLimited(ownerId)) return { error: SLOW_DOWN };
    const r = await saveImage(ownerId, f); if (!r.ok) return { error: r.error }; added.push(r.id); }

  const values = {
    title, startsOn, endsOn, venue, role, intro, links, photoMediaIds: [...kept, ...added], updatedAt: new Date(),
    mode: pick(form.get('mode'), EXHIBITION_MODES, old?.mode ?? 'record'),
    visibility: pick(form.get('visibility'), CREATOR_VISIBILITIES, old?.visibility ?? 'private'),
    endedBehavior: pick(form.get('endedBehavior'), EXHIBITION_ENDED_BEHAVIORS, old?.ended_behavior ?? 'keep'),
  };
  const written = { id: exhibitions.id, version: sql<string>`${exhibitions.updatedAt}::text` };
  const saved = await db.transaction(async (tx) => {
    // 위에서 확인한 뒤에 다른 저장이 먼저 끝났으면 0행 — 아무것도 바꾸지 않는다
    const [row] = old
      ? await tx.update(exhibitions).set(values).where(and(eq(exhibitions.id, old.id), unchanged(exhibitions.updatedAt, old.version))).returning(written)
      : await tx.insert(exhibitions).values({ ownerId, ...values }).returning(written);
    if (!row) return null;
    const eid = row.id;
    await tx.delete(exhibits).where(eq(exhibits.exhibitionId, eid));
    if (works.length) await tx.insert(exhibits).values(works.map((w, position) => ({ exhibitionId: eid, position, ...w })));
    return row;
  });
  return saved ? { ok: true, ...saved } : { error: STALE };
}

export async function deleteExhibition(ownerId: string, id: string, version: string): Promise<boolean | 'stale'> {
  if ((await rowOf(id))?.owner_id !== ownerId) return false;
  return db.transaction(async (tx) => {
    const [gone] = await tx.delete(exhibitions).where(and(eq(exhibitions.id, id), unchanged(exhibitions.updatedAt, version))).returning({ id: exhibitions.id });
    if (!gone) return 'stale';
    await dropShortLink(tx, 'exhibition', id);
    return true;
  });
}
