// Photo Mode 촬영 결과 보관 (S-B · 0066 · PRD 4 · 5): 저장(멱등) · 목록 · 삭제 · 작품에 사용. 주인만, 남의 것은 없는 것과 같다(NOT_FOUND).
// - 저장: 브라우저가 그린 PNG(또는 JPEG) + 촬영 설정(ShotSnapshot)을 비공개로 올린다. 요청 id(브라우저가 촬영 때 만든다)가 멱등 키 — 같은 id를 다시 보내면 처음 결과를 돌려준다(파일 · 행 하나).
//   서버는 이미지를 다시 그리거나 줄이지 않는다: 20 MB를 넘으면 TOO_LARGE + retry(긴 변 1,024px로 다시 찍기 안내), 투명 설정이면 PNG여야 한다(JPEG로 낮추지 않는다).
//   행은 저장에 성공했을 때만 생긴다. 파일은 media(kind render, derivation view)로 두고 같은 media를 갤러리가 참조한다(복사 없음). 월 이미지 한도에는 세지 않는다(작품당 보관 수 · 올리기 속도만).
// - 작품에 사용: 대표로 / 갤러리에 / N장 추가. 갤러리 끝에 붙이고(appendToGallery, 이미 든 것은 그대로 — 중복 없음) 대표 참조만 바꾼다. 쓰기는 고치는 쪽만 — 공개 작품은 Publish changes가 공개본으로 옮긴다.
//   작품 줄을 잠그고 한 tx에서: 낙관적 비교(rev) → 갤러리 가득 → 쓰기. 이미 그 상태면(두 번 눌렀다) 처음 결과를 그대로 돌려준다
// - 지우기: 작품에서 쓰는 동안(표지 · 갤러리 · 공개본 · 다듬은 사본)은 거절하고 쓰는 곳을 돌려준다. 풀리면 행과 파일을 지운다(다른 곳에서도 안 쓸 때만 파일)
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { PHOTO_RESULT_SOURCES, media, photoResults, type PhotoResultSource } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { db } from './db';
import { imageSize } from './image';
import { rateLimited, SLOW_DOWN } from './limits';
import { putImage } from './media';
import { stripImageMetadata } from './strip-meta';
import { discardPrepared, inUse, type PreparedMedia } from './media-derive';
import { PHOTO_CONFIG, PHOTO_QUALITIES, parseShotSnapshot, photoOutputSize, type ShotSnapshot } from './photo';
import { PHOTO_RESULTS_CONFIG, REQUEST_ID, retrySide, type PhotoLimits } from './photo-results-config';
import { mediaChanges } from './published-media';
import { appendToGallery, MAX_GALLERY, type Tx } from './project-media';
import { mediaUrl, remove } from './storage';
import { shootable } from './visibility';

const envInt = (k: string, d: number) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) && v > 0 ? Math.floor(v) : d; };
/** 지금 한도: config 값, env(PHOTO_RESULTS_*)가 있으면 그것 — 배포 · E2E가 바꾼다 */
export const photoLimits = (): PhotoLimits => ({
  ...PHOTO_RESULTS_CONFIG,
  maxPerWork: envInt('PHOTO_RESULTS_MAX_PER_WORK', PHOTO_RESULTS_CONFIG.maxPerWork),
  savesPerWindow: envInt('PHOTO_RESULTS_SAVES_PER_HOUR', PHOTO_RESULTS_CONFIG.savesPerWindow),
});

export type PhotoCode = 'NOT_FOUND' | 'BAD_INPUT' | 'TOO_LARGE' | 'LIMIT' | 'RATE_LIMITED' | 'GALLERY_CHANGED' | 'GALLERY_FULL' | 'IN_USE' | 'IMAGE_MISSING';
export type PhotoError = { error: string; code: PhotoCode; field?: string; params?: Record<string, string | number>; retry?: { maxLongSide: number } | null; usedIn?: UsedIn };
const fail = (code: PhotoCode, error: string, more: Partial<PhotoError> = {}): PhotoError => ({ error, code, ...more });
const NOT_FOUND = fail('NOT_FOUND', 'We couldn’t find that photo.');
const WORK_NOT_FOUND = fail('NOT_FOUND', 'We couldn’t find that work.');
const GALLERY_CHANGED = fail('GALLERY_CHANGED', 'The gallery changed. Reload and try again.');

/**
 * 올린 파일의 크기가 촬영 설정이 말하는 출력과 맞는지 (순수): 요청한 품질의 크기, 또는 그보다 낮은 품질의 크기(사용자가 동의해 1,024px로 다시 찍은 것). 'current' 비율은 반올림 오차 1px까지 받는다.
 * 서버는 그림을 줄이거나 키우지 않으므로 다른 크기는 설정과 다른 사진이다
 */
export function outputSizeMatches(snapshot: ShotSnapshot, width: number, height: number): boolean {
  const asked = PHOTO_CONFIG.qualities[snapshot.quality].longSide;
  return PHOTO_QUALITIES.filter((q) => PHOTO_CONFIG.qualities[q].longSide <= asked).some((q) => {
    const e = photoOutputSize(snapshot.frame.aspect, q, snapshot.frame.ratio);
    return Math.abs(e.width - width) <= 1 && Math.abs(e.height - height) <= 1;
  });
}

/** 작품(내 것, origin null 또는 샘플 복사본 — Media Lab에 올린 모델의 숨은 작품은 아니다)에서 이 결과를 쓰는 곳 */
/** imageProject = Media Lab 이미지 프로젝트가 이 촬영을 쓴다 (D30 — 지우면 배경 사진 · 다시 그리기가 깨진다) */
export type UsedIn = { cover: boolean; gallery: boolean; publishedCover: boolean; publishedGallery: boolean; edited: boolean; imageProject: boolean };
export type PhotoResultView = {
  id: string; projectId: string; requestId: string; createdAt: string; width: number; height: number; source: PhotoResultSource; snapshot: ShotSnapshot;
  /** saved = 사진이 있다, missing = 사진 파일이 사라졌다 (설정만 남았다) */
  status: 'saved' | 'missing'; mediaId: string | null; url: string | null; bytes: number | null;
  /** 찍은 모델 버전. current = 지금 작품의 현재 버전이다 (아니면 이전 버전 결과 — 사진은 남긴다). 버전을 지웠으면 null */
  revision: { id: string; number: number; current: boolean } | null;
  usedIn: UsedIn;
};

type Row = Record<string, unknown>;
const toView = (r: Row): PhotoResultView => {
  const key = (r.storage_key as string | null) ?? null;
  return {
    id: r.id as string, projectId: r.project_id as string, requestId: r.request_id as string, createdAt: new Date(r.created_at as string).toISOString(), width: Number(r.width), height: Number(r.height),
    source: r.source as PhotoResultSource, snapshot: r.snapshot as ShotSnapshot, status: key ? 'saved' : 'missing', mediaId: (r.media_id as string | null) ?? null, url: key ? mediaUrl(key) : null, bytes: r.bytes === null || r.bytes === undefined ? null : Number(r.bytes),
    revision: r.revision_id && r.rev_number != null ? { id: r.revision_id as string, number: Number(r.rev_number), current: !!r.rev_current } : null,
    usedIn: { cover: !!r.is_cover, gallery: !!r.in_gallery, publishedCover: !!r.is_published_cover, publishedGallery: !!r.in_published, edited: !!r.edited, imageProject: !!r.in_image_project },
  };
};
/** 결과(r) · 작품(pr) · 사진(m) · 버전(rv)을 이어 한 줄로 */
const SELECT = sql`select r.id, r.project_id, r.revision_id, r.media_id, r.snapshot, r.request_id, r.width, r.height, r.source, r.created_at, m.storage_key, m.bytes::float8 as bytes,
    rv.number as rev_number, (pr.current_revision_id = r.revision_id) as rev_current,
    (pr.cover_media_id = r.media_id) as is_cover, (pr.published_cover_media_id = r.media_id) as is_published_cover,
    exists (select 1 from project_media x where x.project_id = r.project_id and x.media_id = r.media_id) as in_gallery,
    exists (select 1 from project_media_published x where x.project_id = r.project_id and x.media_id = r.media_id) as in_published,
    exists (select 1 from media_projects x where x.photo_result_id = r.id) as in_image_project,
    -- 이 사진을 다듬은 사본(크롭)이 이 작품 표지 · 갤러리 · 공개본에 있다
    exists (select 1 from media c where c.source_media_id = r.media_id and c.owner_id = r.owner_id and (pr.cover_media_id = c.id or pr.published_cover_media_id = c.id
      or exists (select 1 from project_media x where x.project_id = r.project_id and x.media_id = c.id) or exists (select 1 from project_media_published x where x.project_id = r.project_id and x.media_id = c.id))) as edited
  from photo_results r join projects pr on pr.id = r.project_id left join media m on m.id = r.media_id left join revisions rv on rv.id = r.revision_id`;
const usedAnywhere = (u: UsedIn) => u.cover || u.gallery || u.publishedCover || u.publishedGallery || u.edited || u.imageProject;

/** 촬영할 수 있는 내 작품(origin null 또는 샘플 복사본 — visibility shootable)인지 — 아니면 null */
async function ownWork(userId: string, projectId: unknown, x: Pick<typeof db, 'execute'> = db) {
  if (!isUuid(projectId)) return null;
  const [p] = await x.execute(sql`select id, status::text as status, cover_media_id, current_revision_id from projects where id = ${projectId} and owner_id = ${userId} and ${shootable('projects')}`) as unknown as { id: string; status: string; cover_media_id: string | null; current_revision_id: string | null }[];
  return p ?? null;
}

/** 갤러리의 지금 상태를 나타내는 표 (표지 + 순서) — 작품 화면이 본 것과 같은지 낙관적으로 비교한다. 제목 · 설명을 고쳐도 바뀌지 않는다 */
export const galleryRevision = (cover: string | null, ids: readonly string[]): string => createHash('sha256').update(`${cover ?? ''}\n${ids.join(',')}`).digest('hex').slice(0, 16);

async function galleryOf(projectId: string, x: Pick<typeof db, 'execute'> = db): Promise<string[]> {
  const rows = await x.execute(sql`select media_id from project_media where project_id = ${projectId} order by position`) as unknown as { media_id: string }[];
  return rows.map((r) => r.media_id);
}

// ── 저장
export type SaveInput = { requestId?: unknown; revisionId?: unknown; snapshot?: unknown; source?: unknown };
export type SaveOutcome = { ok: true; result: PhotoResultView; replayed: boolean } | PhotoError;

async function loadView(userId: string, id: string, x: Pick<typeof db, 'execute'> = db): Promise<PhotoResultView | null> {
  const [r] = await x.execute(sql`${SELECT} where r.id = ${id} and r.owner_id = ${userId}`) as unknown as Row[];
  return r ? toView(r) : null;
}
const countFor = async (projectId: string, x: Pick<typeof db, 'execute'> = db) => ((await x.execute(sql`select count(*)::int as n from photo_results where project_id = ${projectId}`)) as unknown as { n: number }[])[0]?.n ?? 0;
const FULL = (max: number) => fail('LIMIT', 'You can keep up to {max} photos for each work. Delete one you don’t need to take another.', { params: { max } });

/**
 * 촬영 결과 저장. file = 브라우저가 그린 이미지(PNG · JPEG). 순서: 작품 · 입력 · (같은 요청이면 처음 결과) · 한도 · 파일 확인 · 파일 저장 · tx(작품 잠금 → 다시 확인 → 행 넣기).
 * 같은 요청 id를 다시 보내면 파일을 받지 않고 처음 결과(replayed)를 돌려준다. 못 넣으면 올린 파일을 지운다 (고아 파일 없음)
 */
export async function savePhotoResult(userId: string, projectId: unknown, input: SaveInput | null | undefined, file: unknown): Promise<SaveOutcome> {
  const work = await ownWork(userId, projectId);
  if (!work) return WORK_NOT_FOUND;
  const L = photoLimits();
  const i = input && typeof input === 'object' ? input : {};
  if (typeof i.requestId !== 'string' || !REQUEST_ID.test(i.requestId)) return fail('BAD_INPUT', 'That photo can’t be saved. Try taking it again.', { field: 'requestId' });
  if (!isUuid(i.revisionId)) return fail('BAD_INPUT', 'That photo can’t be saved. Try taking it again.', { field: 'revisionId' });
  const source = i.source === undefined ? 'manual' : (PHOTO_RESULT_SOURCES as readonly unknown[]).includes(i.source) ? i.source as PhotoResultSource : null;
  if (!source) return fail('BAD_INPUT', 'That photo can’t be saved. Try taking it again.', { field: 'source' });
  const requestId = i.requestId, revisionId = i.revisionId;

  // 촬영 설정: 알려진 필드 · 범위만 (lib/photo/shot-snapshot), 크기 상한, 찍은 모델 버전과 같은 것
  const parsed = parseShotSnapshot(i.snapshot);
  if (!parsed.ok) return fail('BAD_INPUT', 'The shot settings can’t be saved. Try taking it again.', { field: 'snapshot' });
  const snapshot = parsed.snapshot;
  if (Buffer.byteLength(JSON.stringify(snapshot)) > L.maxSnapshotBytes) return fail('BAD_INPUT', 'The shot settings can’t be saved. Try taking it again.', { field: 'snapshot' });
  if (snapshot.model.revisionId !== null && snapshot.model.revisionId !== revisionId) return fail('BAD_INPUT', 'The shot settings can’t be saved. Try taking it again.', { field: 'snapshot' });

  // 같은 요청이면 처음 결과 (한도 · 파일은 보지 않는다 — 다시 보내기는 세지 않는다)
  const [prev] = await db.execute(sql`select id, project_id from photo_results where owner_id = ${userId} and request_id = ${requestId}`) as unknown as { id: string; project_id: string }[];
  if (prev) {
    if (prev.project_id !== work.id) return fail('BAD_INPUT', 'That photo can’t be saved. Try taking it again.', { field: 'requestId' });
    return { ok: true, result: (await loadView(userId, prev.id))!, replayed: true };
  }
  const [rev] = await db.execute(sql`select 1 from revisions where id = ${revisionId} and project_id = ${work.id} and status = 'ready'`) as unknown as unknown[];
  if (!rev) return fail('BAD_INPUT', 'That version of the model isn’t available. Reload and try again.', { field: 'revisionId' });
  if ((await countFor(work.id)) >= L.maxPerWork) return FULL(L.maxPerWork);
  if (await rateLimited(`photo-save:${userId}`, L.savesPerWindow, L.saveWindowMs)) return fail('RATE_LIMITED', SLOW_DOWN);

  // 파일: 형식 · 크기는 파일 머리에서 다시 읽는다 (브라우저가 말한 크기는 믿지 않는다). 서버는 줄이지 않는다
  if (!(file instanceof File) || !file.size) return fail('BAD_INPUT', 'We couldn’t read the photo. Try taking it again.', { field: 'file' });
  if (file.size > L.maxBytes) return fail('TOO_LARGE', 'This photo is larger than 20 MB, so it can’t be saved.', { retry: { maxLongSide: L.retryLongSide } });
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = imageSize(bytes);
  if (!info || !info.width || !info.height || (info.mime !== 'image/png' && info.mime !== 'image/jpeg') || !stripImageMetadata(bytes, info.mime)) return fail('BAD_INPUT', 'We couldn’t read the photo. Try taking it again.', { field: 'file' });
  if (Math.max(info.width, info.height) > L.maxLongSide) return fail('TOO_LARGE', 'This photo is too large to save. Take it again at a smaller size.', { retry: { maxLongSide: L.retryLongSide } });
  if (!outputSizeMatches(snapshot, info.width, info.height)) return fail('BAD_INPUT', 'The photo’s size doesn’t match the shot settings. Try taking it again.', { field: 'file' });
  // 투명 배경은 PNG로만 — JPEG로 낮추면 배경이 검게 찬다
  if (snapshot.look.transparent && info.mime !== 'image/png') return fail('BAD_INPUT', 'A transparent photo has to be a PNG.', { field: 'file' });

  const put = await putImage(userId, { name: 'photo', bytes, ...info });
  const prepared: PreparedMedia = { key: put.key, values: { ownerId: userId, kind: 'render', storageKey: put.key, mime: info.mime, width: info.width, height: info.height, bytes: put.bytes, derivation: { kind: 'view', revisionId } } };
  let out: { id: string; created: boolean } | PhotoError;
  try {
    out = await db.transaction(async (tx): Promise<{ id: string; created: boolean } | PhotoError> => {
      const [w] = await tx.execute(sql`select 1 from projects where id = ${work.id} and owner_id = ${userId} and ${shootable('projects')} for update`) as unknown as unknown[];
      if (!w) return WORK_NOT_FOUND;
      // 작품을 잠근 뒤 다시: 같은 요청이 먼저 들어갔나 · 한도
      const [again] = await tx.execute(sql`select id from photo_results where owner_id = ${userId} and request_id = ${requestId}`) as unknown as { id: string }[];
      if (again) return { id: again.id, created: false };
      if ((await countFor(work.id, tx)) >= L.maxPerWork) return FULL(L.maxPerWork);
      const [m] = await tx.insert(media).values(prepared.values).returning({ id: media.id });
      const [r] = await tx.insert(photoResults).values({ ownerId: userId, projectId: work.id, revisionId, mediaId: m!.id, snapshot: snapshot as unknown as Record<string, unknown>, requestId, width: info.width, height: info.height, source }).returning({ id: photoResults.id });
      return { id: r!.id, created: true };
    });
  } catch (e) {
    await discardPrepared(prepared);
    // 다른 작품에서 같은 요청 id가 동시에 들어갔다 (주인마다 유일 인덱스)
    const err = e as { code?: string; cause?: { code?: string } };
    if (err.code === '23505' || err.cause?.code === '23505') return fail('BAD_INPUT', 'That photo can’t be saved. Try taking it again.', { field: 'requestId' });
    throw e;
  }
  // 거절됐거나 다른 요청이 먼저 넣었으면 올린 파일은 필요 없다 (고아 파일 없음)
  if (!('created' in out) || !out.created) await discardPrepared(prepared);
  if (!('id' in out)) return out;
  if (out.created) await recordEvent({ kind: 'result_saved', ownerId: userId, viewerId: userId, target: { kind: 'project', id: work.id }, detail: `${info.width}x${info.height}` });
  return { ok: true, result: (await loadView(userId, out.id))!, replayed: !out.created };
}

// ── 목록 · 작품 상태
export type PhotoWorkState = {
  id: string; title: string; status: string; published: boolean;
  coverId: string | null; /** 표지 + 순서 — 작품에 쓸 때 expect로 돌려보낸다 */ rev: string; gallery: { id: string; url: string; kind: string }[]; room: number; max: number;
  currentRevisionId: string | null; /** 공개 작품이면: 아직 공개 안 된 사진 · 표지 변경 수 (Publish changes로 옮긴다) */ pendingPublish: number;
};
export type PhotoList = { work: PhotoWorkState; results: PhotoResultView[]; count: number; limit: number };

/** 작품 하나의 촬영 결과 (최근순) + 작품의 대표 · 갤러리 상태. 내 작품이 아니면 null */
export async function listPhotoResults(userId: string, projectId: unknown): Promise<PhotoList | null> {
  if (!isUuid(projectId)) return null;
  const [p] = await db.execute(sql`select id, title, status::text as status, cover_media_id, current_revision_id from projects where id = ${projectId} and owner_id = ${userId} and ${shootable('projects')}`) as unknown as { id: string; title: string; status: string; cover_media_id: string | null; current_revision_id: string | null }[];
  if (!p) return null;
  const L = photoLimits();
  const rows = await db.execute(sql`${SELECT} where r.project_id = ${p.id} and r.owner_id = ${userId} order by r.created_at desc, r.id desc limit ${L.listLimit}`) as unknown as Row[];
  const gallery = await db.execute(sql`select m.id, m.storage_key, m.kind::text as kind from project_media pm join media m on m.id = pm.media_id where pm.project_id = ${p.id} order by pm.position`) as unknown as { id: string; storage_key: string; kind: string }[];
  const published = p.status === 'published';
  return {
    work: {
      id: p.id, title: p.title, status: p.status, published, coverId: p.cover_media_id, rev: galleryRevision(p.cover_media_id, gallery.map((g) => g.id)),
      gallery: gallery.map((g) => ({ id: g.id, url: mediaUrl(g.storage_key), kind: g.kind })), room: Math.max(0, MAX_GALLERY - gallery.length), max: MAX_GALLERY,
      currentRevisionId: p.current_revision_id, pendingPublish: published ? (await mediaChanges(p.id))?.count ?? 0 : 0,
    },
    results: rows.map(toView), count: await countFor(p.id), limit: L.maxPerWork,
  };
}

// ── 지우기
export type DeleteOutcome = { ok: true } | PhotoError;
/**
 * 결과 지우기: 작품에서 쓰는 동안(표지 · 갤러리 · 공개본 · 다듬은 사본)은 IN_USE와 쓰는 곳을 돌려주고 아무것도 지우지 않는다.
 * 작품 줄을 잠그고 확인하므로 "작품에 사용"과 겹쳐도 쓰는 사진을 지우지 않는다. 행을 지운 뒤 사진은 어디에서도 안 쓰일 때만 지운다 (게시물 등에서 쓰면 사진은 남는다)
 */
export async function deletePhotoResult(userId: string, id: unknown): Promise<DeleteOutcome> {
  if (!isUuid(id)) return NOT_FOUND;
  const keys: string[] = [];
  const r = await db.transaction(async (tx): Promise<DeleteOutcome> => {
    const [own] = await tx.execute(sql`select project_id from photo_results where id = ${id} and owner_id = ${userId}`) as unknown as { project_id: string }[];
    if (!own) return NOT_FOUND;
    await tx.execute(sql`select 1 from projects where id = ${own.project_id} for update`);
    const [row] = await tx.execute(sql`${SELECT} where r.id = ${id} and r.owner_id = ${userId}`) as unknown as Row[];
    if (!row) return NOT_FOUND; // 잠그는 사이 다른 요청이 지웠다 — 두 번 지워도 같다
    const v = toView(row);
    if (usedAnywhere(v.usedIn)) return fail('IN_USE', 'This photo is used in your work. Remove it from the work first.', { usedIn: v.usedIn });
    await tx.execute(sql`delete from photo_results where id = ${id} and owner_id = ${userId}`);
    if (v.mediaId) {
      const gone = await tx.execute(sql`delete from media m where m.id = ${v.mediaId} and m.owner_id = ${userId} and not ${inUse(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
      keys.push(...gone.map((g) => g.storage_key));
    }
    return { ok: true };
  });
  for (const k of keys) await remove(k).catch(() => {});
  return r;
}

// ── 작품에 사용
export type ApplyAs = 'cover' | 'gallery';
export type ApplyOutcome = {
  ok: true;
  /** 이번에 갤러리에 새로 붙은 사진 수 · 이미 있어서 건너뛴 수 (중복 추가 방지) */
  added: number; skipped: number;
  /** 대표가 이 사진으로 바뀌었다 */ coverChanged: boolean;
  /** 대표가 없던 작품이라 갤러리에 추가한 첫 사진이 대표가 됐다 (appendToGallery의 규칙) */ autoCover: boolean;
  coverId: string | null; rev: string; galleryCount: number;
  /** 두 번 눌러 이미 적용된 상태였다 — 아무것도 쓰지 않고 그 결과를 돌려줬다 */ replayed: boolean;
  /** 공개 작품: 편집본에만 반영됐다 — Publish changes 전까지 방문자에게는 안 보인다. pendingPublish = 아직 공개 안 된 변경 수 */ published: boolean; pendingPublish: number;
} | PhotoError;

/**
 * 촬영 결과를 내 작품에 쓴다. as = cover(대표로 — 한 장) · gallery(갤러리에 — 한 장 또는 N장). expect = 누를 때 화면이 본 갤러리 상태(listPhotoResults의 rev, 없으면 보지 않는다) —
 * 그사이 다른 탭이 표지 · 갤러리를 바꿨으면 쓰지 않고 GALLERY_CHANGED. 대표는 갤러리 끝에 한 번 붙이고 대표 참조만 바꾼다 (기존 대표를 지우거나 옮기지 않는다)
 */
export async function applyPhotoResults(userId: string, projectId: unknown, resultIds: unknown, as: unknown, expect?: unknown): Promise<ApplyOutcome> {
  if (!isUuid(projectId)) return WORK_NOT_FOUND;
  const L = photoLimits();
  const ids = Array.isArray(resultIds) ? [...new Set(resultIds.map(String))] : [];
  if (!ids.length || ids.length > L.maxApplyBatch || !ids.every(isUuid)) return fail('BAD_INPUT', 'Choose the photos to use.', { field: 'resultIds', params: { max: L.maxApplyBatch } });
  if (as !== 'cover' && as !== 'gallery') return fail('BAD_INPUT', 'Choose how to use the photo.', { field: 'as' });
  if (as === 'cover' && ids.length !== 1) return fail('BAD_INPUT', 'Choose one photo for the cover.', { field: 'resultIds' });
  if (expect !== undefined && expect !== null && typeof expect !== 'string') return GALLERY_CHANGED;

  const r = await db.transaction(async (tx): Promise<Omit<Extract<ApplyOutcome, { ok: true }>, 'published' | 'pendingPublish'> & { status: string } | PhotoError> => {
    const [w] = await tx.execute(sql`select id, status::text as status, cover_media_id from projects where id = ${projectId} and owner_id = ${userId} and ${shootable('projects')} for update`) as unknown as { id: string; status: string; cover_media_id: string | null }[];
    if (!w) return WORK_NOT_FOUND;
    const rows = await tx.execute(sql`select id, media_id from photo_results where owner_id = ${userId} and project_id = ${w.id} and id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`) as unknown as { id: string; media_id: string | null }[];
    if (rows.length !== ids.length) return NOT_FOUND;
    if (rows.some((x) => !x.media_id)) return fail('IMAGE_MISSING', 'This photo’s image is gone, so it can’t be used. Take it again.');
    const mediaIds = ids.map((id) => rows.find((x) => x.id === id)!.media_id!);
    const gallery = await galleryOf(w.id, tx);
    const have = new Set(gallery);
    const fresh = mediaIds.filter((m) => !have.has(m));
    const rev = galleryRevision(w.cover_media_id, gallery);
    const done = (x: { added: number; autoCover: boolean; coverChanged: boolean; coverId: string | null; rev: string; galleryCount: number; replayed: boolean }) => ({ ok: true as const, skipped: mediaIds.length - x.added, status: w.status, ...x });
    // 이미 그 상태다 (두 번 눌렀다): 낡은 기대값 때문에 거절하지 않고 지금 상태를 돌려준다
    if (as === 'cover' ? w.cover_media_id === mediaIds[0] : !fresh.length) return done({ added: 0, autoCover: false, coverChanged: false, coverId: w.cover_media_id, rev, galleryCount: gallery.length, replayed: true });
    if (typeof expect === 'string' && expect !== rev) return GALLERY_CHANGED;
    if (fresh.length > MAX_GALLERY - gallery.length) {
      const room = Math.max(0, MAX_GALLERY - gallery.length);
      return fail('GALLERY_FULL', room ? 'This work has room for {room} more photos (up to {max}).' : 'This work already has {max} photos. Remove some to add more.', { params: { room, max: MAX_GALLERY } });
    }
    const cover = await appendToGallery({ id: w.id }, mediaIds, as === 'cover', tx); // 갤러리 끝에 (이미 든 것은 그대로), 대표는 참조만
    const after = await galleryOf(w.id, tx);
    const coverId = cover ?? w.cover_media_id;
    return done({ added: fresh.length, autoCover: as === 'gallery' && !!cover && !w.cover_media_id, coverChanged: as === 'cover' && !!cover && cover !== w.cover_media_id, coverId, rev: galleryRevision(coverId, after), galleryCount: after.length, replayed: false });
  });
  if (!('ok' in r)) return r;
  const { status, ...rest } = r;
  const published = status === 'published';
  if (!rest.replayed) await recordEvent({ kind: 'photo_applied', ownerId: userId, viewerId: userId, target: { kind: 'project', id: projectId }, detail: as });
  return { ...rest, published, pendingPublish: published ? (await mediaChanges(projectId))?.count ?? 0 : 0 };
}
