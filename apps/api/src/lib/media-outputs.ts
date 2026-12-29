// Media Lab 결과를 계정에 보관하기 (ML-027 · API-10 · D-07 · ML-112의 바탕): 기본은 만든 기기에만 두고, 주인이 "Save to my account"를 누른 내보내기만 서버에 올린다.
// 올리기: 내 ready 작업만 · 파일 머리로 형식 · 크기를 다시 본다(lib/media-files) · 파일 하나 · 전체 크기 · 개수 · 올리기 횟수 한도(media-outputs-config, env로 바꿀 수 있다).
// 파일은 outputs/<주인>/<id>.<형식> — /files 밖이라 거기서는 나가지 않고, 주인만 GET /api/media/outputs/:id/download(routes/media-output)로 받는다.
// 기한(keepDays)이 지나거나 주인이 지운 것은 워커 정리(sweepOutputs)가 줄 · 파일을 지운다. 지우기는 파일을 바로 지우고 줄에 deleted_at — 정리가 다시 돌아도 같다.
// 프로젝트를 지워도 사본은 기한까지 남는다 (media_project_id만 비워진다). 계정을 지우면 줄 · 파일 모두 (lib/account-delete)
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { media, projectMedia, projects, type MediaDerivation } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { imageSize } from './image';
import { stripImageMetadata } from './strip-meta';
import { rateLimited, SLOW_DOWN } from './limits';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, putImage } from './media';
import type { MediaKind } from './media-config';
import { appliedKind } from './media-derive-config';
import { isPostKind, newPostHref, postRefusalText, type PostRefusal } from './media-post-start';
import { readMedia } from './media-files';
import { OUTPUTS_CONFIG, mediaFileName, outputRefusal, remainingBytes, sizeLabel, type OutputLimits, type OutputSpace } from './media-outputs-config';
import { MAX_GALLERY } from './project-media';
import { stripVideoMetadata } from './strip-video';
import { mediaUrl, put, readBuffer, remove } from './storage';
import { creatorSpaceOn } from './creator-space';

type Exec = Pick<typeof db, 'execute'>;

const envInt = (k: string, d: number) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) && v > 0 ? Math.floor(v) : d; };
/** 지금 한도: config 값, env(MEDIA_OUTPUTS_*)가 있으면 그것 — 배포 · E2E가 바꾼다 */
export const outputLimits = (): OutputLimits => ({
  maxFileBytes: envInt('MEDIA_OUTPUTS_MAX_FILE_BYTES', OUTPUTS_CONFIG.maxFileBytes),
  maxTotalBytes: envInt('MEDIA_OUTPUTS_MAX_TOTAL_BYTES', OUTPUTS_CONFIG.maxTotalBytes),
  maxCount: envInt('MEDIA_OUTPUTS_MAX_COUNT', OUTPUTS_CONFIG.maxCount),
  keepDays: envInt('MEDIA_OUTPUTS_KEEP_DAYS', OUTPUTS_CONFIG.keepDays),
  uploadsPerWindow: envInt('MEDIA_OUTPUTS_UPLOADS_PER_HOUR', OUTPUTS_CONFIG.uploadsPerWindow),
  uploadWindowMs: OUTPUTS_CONFIG.uploadWindowMs,
});

/** 살아 있는 사본: 지우지 않았고 기한 안 */
const LIVE = sql`deleted_at is null and expires_at > now()`;

/** 화면에 보이는 사본 하나. usedIn = 이 결과를 넣은 내 작품 수 (고치는 쪽 · 공개된 쪽 갤러리 — 작품의 사진은 복사본이라 사본을 지워도 그대로다) */
export type SavedOutput = { id: string; jobId: string | null; kind: MediaKind; format: string; bytes: number; fileName: string; createdAt: string; expiresAt: string; url: string; usedIn: number };
type Row = Record<string, unknown>;
const toSaved = (r: Row): SavedOutput => ({
  id: r.id as string, jobId: (r.job_id as string | null) ?? null, kind: r.kind as MediaKind, format: r.format as string, bytes: Number(r.bytes), fileName: r.file_name as string,
  createdAt: new Date(r.created_at as string).toISOString(), expiresAt: new Date(r.expires_at as string).toISOString(), url: `/api/media/outputs/${r.id as string}/download`, usedIn: Number(r.used_in ?? 0),
});
/** 이 결과(o)로 만든 내 media (output_id, 다시 저장했으면 같은 작업) */
const FROM_OUTPUT = (o: string) => sql`m.owner_id = ${sql.raw(o)}.owner_id and (m.output_id = ${sql.raw(o)}.id or (m.derivation->>'kind' = 'output' and m.derivation->>'jobId' = ${sql.raw(o)}.job_id::text))`;
const USED_IN = sql`(select count(distinct g.project_id)::int from media m join (select project_id, media_id from project_media union all select project_id, media_id from project_media_published) g on g.media_id = m.id
  where ${FROM_OUTPUT('o')}) as used_in`;

/** 쓴 만큼 · 한도 (화면의 "N MB of 1 GB left") */
export async function outputSpace(userId: string, x: Exec = db): Promise<OutputSpace> {
  const l = outputLimits();
  const [r] = await x.execute(sql`select coalesce(sum(bytes), 0)::float8 as used, count(*)::int as n from media_outputs where owner_id = ${userId} and ${LIVE}`) as unknown as { used: number; n: number }[];
  return { usedBytes: Number(r?.used ?? 0), count: r?.n ?? 0, maxTotalBytes: l.maxTotalBytes, maxFileBytes: l.maxFileBytes, maxCount: l.maxCount, keepDays: l.keepDays };
}

/** 작업 id → 살아 있는 사본 (목록 · 작업 화면) */
export async function savedOutputs(userId: string, jobIds: string[]): Promise<Record<string, SavedOutput>> {
  const ids = jobIds.filter((j) => isUuid(j));
  if (!ids.length) return {};
  const rows = await db.execute(sql`select o.*, ${USED_IN} from media_outputs o where o.owner_id = ${userId} and ${LIVE} and o.job_id in (${sql.join(ids.map((v) => sql`${v}`), sql`, `)})`) as unknown as Row[];
  return Object.fromEntries(rows.map((r) => [r.job_id as string, toSaved(r)]));
}

export type SaveResult =
  | { ok: true; output: SavedOutput; space: OutputSpace }
  | { error: string; code: 'not_found' | 'bad_file' | 'too_large' | 'quota' | 'count' | 'rate_limited'; params?: Record<string, string | number>; space?: OutputSpace };

const NOT_FOUND = { error: 'We couldn’t find that image or video.', code: 'not_found' as const };
const refusalParams = (bytes: number, s: OutputSpace) => ({ max: sizeLabel(s.maxFileBytes), left: sizeLabel(remainingBytes(s)), size: sizeLabel(bytes), count: s.maxCount });

/**
 * "Save to my account": 다 된 내 작업의 파일(form 'file')을 올려 보관한다. 같은 작업에 살아 있는 사본이 있으면 그것을 돌려준다 (두 번 눌러도 하나).
 * 한도는 받기 전에 보고, 넣을 때 주인마다 잠그고 다시 본다 (동시에 올려도 넘지 않게 — 넘으면 올린 파일을 지운다)
 */
export async function saveOutput(userId: string, jobId: unknown, form: FormData | null | undefined): Promise<SaveResult> {
  if (!isUuid(jobId)) return NOT_FOUND;
  const [job] = await db.execute(sql`
    select j.kind, j.format, j.aspect, j.width, j.height, j.media_project_id, j.settings, coalesce(mp.title, pr.title) as title from media_jobs j
    left join media_projects mp on mp.id = j.media_project_id and mp.owner_id = j.user_id left join projects pr on pr.id = j.project_id
    where j.id = ${jobId} and j.user_id = ${userId} and j.status = 'ready' and not coalesce((j.settings->>'removed')::boolean, false)`) as unknown as Row[];
  if (!job) return NOT_FOUND;
  // Photo carousel(P3)은 이 기기 안에서만 — 서버에 사본을 두지 않는다 (zip을 못 만들어 낱장 하나가 올라가는 일도 막는다)
  if ((job.settings as { v2?: { carousel?: unknown } } | null)?.v2?.carousel) return { error: 'Slides stay on this computer. Nothing is uploaded.', code: 'bad_file' };
  const [have] = await db.execute(sql`select * from media_outputs where owner_id = ${userId} and job_id = ${jobId} and ${LIVE}`) as unknown as Row[];
  if (have) return { ok: true, output: toSaved(have), space: await outputSpace(userId) };
  const file = form?.get('file');
  if (!(file instanceof File) || file.size <= 0) return { error: 'Choose a file to save.', code: 'bad_file' };
  const space = await outputSpace(userId);
  const early = outputRefusal(file.size, space);
  if (early) return { ...early, params: refusalParams(file.size, space), space };
  const l = outputLimits();
  if (await rateLimited(`media-output:${userId}`, l.uploadsPerWindow, l.uploadWindowMs)) return { error: SLOW_DOWN, code: 'rate_limited', space };

  // 파일 머리로 다시 본다: 이 작업의 형식 · 크기와 같아야 한다 (다른 파일을 올려 보관 공간으로 쓰지 못하게)
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = readMedia(bytes);
  const w = job.width as number | null; const h = job.height as number | null;
  const sizeOk = !info || !('width' in info) || info.width === null || !w || !h || (info.width === w && info.height === h);
  if (!info || info.format !== job.format || (info.format === 'png' && !info.complete) || !sizeOk) return { error: 'That file doesn’t match this export. Download it and make it again.', code: 'bad_file' };
  const seconds = info.format === 'mp4' ? info.durationSec : info.format === 'webm' ? info.durationSec : null;
  const v2Seconds = (job.settings as { v2?: { seconds?: number } } | null)?.v2?.seconds;
  const durationMs = job.kind === 'video' ? Math.round(((seconds || v2Seconds) ?? 0) * 1000) || null : null;
  const id = randomUUID();
  const key = `outputs/${userId}/${id}.${info.format}`;
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const name = mediaFileName((job.title as string | null) ?? 'lefa-media', job.aspect as string, info.format);
  await put(key, bytes);

  type Put = { row: SavedOutput } | { dupe: SavedOutput } | { refused: Extract<SaveResult, { error: string }> };
  const r = await db.transaction(async (tx): Promise<Put> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`media-outputs:${userId}`}, 0))`);
    const [dupe] = await tx.execute(sql`select * from media_outputs where owner_id = ${userId} and job_id = ${jobId} and ${LIVE}`) as unknown as Row[];
    if (dupe) return { dupe: toSaved(dupe) };
    const now = await outputSpace(userId, tx);
    const late = outputRefusal(bytes.length, now);
    if (late) return { refused: { ...late, params: refusalParams(bytes.length, now), space: now } };
    const [row] = await tx.execute(sql`
      insert into media_outputs (id, owner_id, media_project_id, job_id, kind, format, aspect, width, height, duration_ms, bytes, file_name, storage_key, sha256, expires_at)
      values (${id}, ${userId}, ${job.media_project_id as string | null}, ${jobId}, ${job.kind as string}, ${info.format}, ${job.aspect as string},
        ${'width' in info ? info.width : null}, ${'height' in info ? info.height : null}, ${durationMs}, ${bytes.length}, ${name}, ${key}, ${sha256},
        now() + make_interval(days => ${l.keepDays}))
      returning *`) as unknown as Row[];
    return { row: toSaved(row!) };
  });
  if ('row' in r) return { ok: true, output: r.row, space: await outputSpace(userId) };
  await remove(key).catch(() => {});
  if ('dupe' in r) return { ok: true, output: r.dupe, space: await outputSpace(userId) };
  return r.refused;
}

/** "Delete from my account": 파일을 지우고 줄에 deleted_at (정리가 줄을 치운다). 이 기기의 파일 · 목록은 그대로 */
export async function deleteOutput(userId: string, id: unknown): Promise<{ ok: true; space: OutputSpace } | typeof NOT_FOUND> {
  if (!isUuid(id)) return NOT_FOUND;
  const gone = await db.execute(sql`update media_outputs set deleted_at = now() where id = ${id} and owner_id = ${userId} and deleted_at is null returning storage_key`) as unknown as { storage_key: string }[];
  if (!gone.length) return NOT_FOUND;
  for (const g of gone) await remove(g.storage_key).catch(() => {});
  return { ok: true, space: await outputSpace(userId) };
}

/** 내보내기를 목록에서 지우면(lib/media-export-jobs removeExport) 그 사본도 지운다 — 보이지 않는 사본이 공간을 차지하지 않게 */
export async function dropJobOutputs(userId: string, jobId: string): Promise<number> {
  const gone = await db.execute(sql`update media_outputs set deleted_at = now() where job_id = ${jobId} and owner_id = ${userId} and deleted_at is null returning storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
  return gone.length;
}

/** 받을 파일: 주인 것 · 살아 있는 것만 (아니면 null — 남의 것 · 지운 것 · 기한이 지난 것은 모두 404) */
export async function outputFile(userId: string, id: unknown): Promise<{ key: string; format: string; fileName: string } | null> {
  if (!isUuid(id)) return null;
  const [r] = await db.execute(sql`select storage_key, format, file_name from media_outputs where id = ${id} and owner_id = ${userId} and ${LIVE}`) as unknown as { storage_key: string; format: string; file_name: string }[];
  return r ? { key: r.storage_key, format: r.format, fileName: r.file_name } : null;
}

/** 워커 정리: 기한이 지났거나 주인이 지운 사본의 줄 · 파일을 지운다 (몇 번 돌아도 같다 — 파일 지우기는 없는 것도 괜찮다) */
export async function sweepOutputs(limit = 500): Promise<number> {
  const gone = await db.execute(sql`delete from media_outputs where id in (select id from media_outputs where deleted_at is not null or expires_at <= now() order by expires_at limit ${limit}) returning storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
  return gone.length;
}

// ── 결과를 작품에 적용 (Studio IA v2 · 0064): "대표로 사용" · "갤러리에 추가". 보관 사본은 기한이 지나면 지워지므로 media/로 복사한다 (갤러리에는 media id만).
// 결과 하나 = media 하나 (unique (owner_id, output_id)) — 두 번 적용해도, 두 작품에 적용해도 같은 media. 쓰기는 고치는 쪽(project_media · cover_media_id)에만 — 공개본은 Publish changes.
// 출처를 알 수 있는 결과만: 샘플(남의 모델)로 만든 것은 SAMPLE, 프로젝트 · 스냅샷이 없어 판정할 수 없으면 UNKNOWN_SOURCE.
// kind는 내보낸 스냅샷에 model 장면이 있으면 render, 사진 장면뿐이면 image. 그 사진들의 출처 표기(credit)는 함께 옮긴다
export type ApplyCode = 'NOT_FOUND' | 'EXPIRED' | 'NOT_IMAGE' | 'TOO_LARGE' | 'SAMPLE' | 'UNKNOWN_SOURCE' | 'GALLERY_FULL' | 'COVER_CHANGED';
export type ApplyResult = { ok: true; mediaId: string; added: boolean } | { error: string; code: ApplyCode; params?: Record<string, number> };
const APPLY_NOT_FOUND = { error: 'We couldn’t find that image or work.', code: 'NOT_FOUND' as const };
/** 기한이 지난 사본 (지우지 않았고 정리가 아직 치우지 않았다 — 지운 것 · 남의 것은 NOT_FOUND) */
const APPLY_EXPIRED = { error: 'The copy in your account has expired. Save it again to use it.', code: 'EXPIRED' as const };

/** 이 결과로 이미 만든 내 media (보관 사본을 지운 뒤 다시 저장해 output id가 바뀌었으면 같은 작업으로 찾는다) */
async function appliedMedia(x: Exec, userId: string, outputId: string, jobId: string | null): Promise<string | null> {
  const [m] = await x.execute(sql`select id from media where owner_id = ${userId} and (output_id = ${outputId}
    ${jobId ? sql`or (derivation->>'kind' = 'output' and derivation->>'jobId' = ${jobId})` : sql``}) order by created_at limit 1`) as unknown as { id: string }[];
  return m?.id ?? null;
}

/** 결과를 media로 옮길 수 없는 이유 (작품 · 글이 각자 문구를 붙인다) */
export type OutputRefusal = 'NOT_FOUND' | 'EXPIRED' | 'NOT_IMAGE' | 'NOT_VIDEO' | 'TOO_LARGE' | 'SAMPLE' | 'UNKNOWN_SOURCE';
export type PreparedOutputMedia = { key: string; values: typeof media.$inferInsert };
type OutputMedia = { refused: OutputRefusal; video?: boolean } | { existing: string | null; jobId: string | null; prepared: PreparedOutputMedia | null };

/**
 * 결과(outputId)를 내 media로 옮길 준비를 한다 (작품에 적용 · 글에 붙이기가 같이 쓴다). 이미 만든 media가 있으면 existing (기한이 지나도 그것을 쓴다),
 * 없으면 파일을 media/로 복사해 두고(prepared — 줄을 넣는 쪽이 지면 그 파일을 지운다) 줄에 넣을 값을 돌려준다. 줄은 여기서 넣지 않는다.
 * accept: 'image' = 정지 이미지만(작품 갤러리), 'any' = 이미지 · 영상(글). 샘플(남의 모델)로 만든 것은 SAMPLE, 출처를 알 수 없으면 UNKNOWN_SOURCE
 */
export async function outputMedia(userId: string, outputId: string, accept: 'image' | 'any'): Promise<OutputMedia> {
  let existing = await appliedMedia(db, userId, outputId, null);
  let prepared: PreparedOutputMedia | null = null; let jobId: string | null = null;
  if (!existing) {
    const [out] = await db.execute(sql`
      select o.id, o.job_id, o.kind, o.format, o.width, o.height, o.duration_ms, o.bytes::float8 as bytes, o.storage_key, coalesce(o.media_project_id, j.media_project_id) as mp_ref, j.snapshot, mp.id as mp_id, mp.source_kind,
        exists (select 1 from media_project_assets a where a.project_id = mp.id and coalesce((a.meta->>'sample')::boolean, false)) as sample_asset
      from media_outputs o left join media_jobs j on j.id = o.job_id and j.user_id = o.owner_id
      left join media_projects mp on mp.id = coalesce(o.media_project_id, j.media_project_id) and mp.owner_id = o.owner_id
      where o.id = ${outputId} and o.owner_id = ${userId} and o.deleted_at is null and o.expires_at > now()`) as unknown as Row[];
    if (!out) {
      // 기한만 지난 사본: 같은 작업으로 이미 만든 media가 있으면 그것을 쓴다 (지운 뒤 다시 저장한 사본이 지난 경우), 없으면 EXPIRED
      const [old] = await db.execute(sql`select job_id from media_outputs where id = ${outputId} and owner_id = ${userId} and deleted_at is null and expires_at <= now()`) as unknown as { job_id: string | null }[];
      if (!old) return { refused: 'NOT_FOUND' };
      jobId = old.job_id; existing = await appliedMedia(db, userId, outputId, jobId);
      if (!existing) return { refused: 'EXPIRED' };
    } else {
      jobId = (out.job_id as string | null) ?? null;
      existing = await appliedMedia(db, userId, outputId, jobId);
    }
    if (out && !existing) {
      const video = out.kind === 'video';
      if (accept === 'image' && out.kind !== 'image') return { refused: 'NOT_IMAGE' };
      if (video ? Number(out.bytes) > MAX_VIDEO_BYTES : Number(out.bytes) > MAX_IMAGE_BYTES) return { refused: 'TOO_LARGE', video };
      if (out.source_kind === 'sample' || out.sample_asset) return { refused: 'SAMPLE', video };
      const kind = out.mp_id ? appliedKind(out.snapshot) : null;
      if (!kind) return { refused: 'UNKNOWN_SOURCE', video };
      const bytes = await readBuffer(out.storage_key as string).catch(() => null);
      const info = bytes ? (video ? { mime: out.format === 'webm' ? 'video/webm' : 'video/mp4', width: Number(out.width) || null, height: Number(out.height) || null } : imageSize(bytes)) : null;
      if (!bytes || !info || (!video && !stripImageMetadata(bytes, info.mime))) return { refused: 'NOT_FOUND' };
      // 장면에 쓴 사진들의 출처 표기 (CC 사진 등) — 결과에도 남긴다
      const assetIds = ((out.snapshot as { assets?: { id?: unknown }[] } | null)?.assets ?? []).map((a) => a?.id).filter(isUuid);
      const [c] = assetIds.length ? await db.execute(sql`select string_agg(distinct m.credit, ' · ') as credit from media_project_assets a join media m on m.id = a.media_id
        where a.project_id = ${out.mp_id as string} and m.credit is not null and a.id in (${sql.join(assetIds.map((v) => sql`${v}`), sql`, `)})`) as unknown as { credit: string | null }[] : [];
      let key: string; let size: number;
      if (video) {
        const ext = out.format === 'webm' ? 'webm' : 'mp4';
        key = `media/${userId}/${randomUUID()}.${ext}`;
        // 업로드(saveMedia)처럼 위치 · 기기 · 찍은 때를 저장 전에 지운다 (그 자리에서 고친다 — 크기는 그대로)
        const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
        stripVideoMetadata(buf, ext); await put(key, buf); size = buf.length;
      } else {
        const put_ = await putImage(userId, { name: 'output', bytes, ...(info as NonNullable<ReturnType<typeof imageSize>>) }); key = put_.key; size = put_.bytes;
      }
      prepared = { key, values: { ownerId: userId, kind: video ? 'video' : kind, storageKey: key, mime: info.mime, width: info.width, height: info.height, bytes: size, credit: c?.credit ?? null, outputId,
        durationS: video && Number(out.duration_ms) > 0 ? Number(out.duration_ms) / 1000 : null,
        derivation: { kind: 'output', outputId, jobId, mediaProjectId: (out.mp_ref as string | null) ?? null } satisfies MediaDerivation } };
    }
  }
  // 글에 붙이려고 이미 옮겨 둔 영상 media는 작품 갤러리에 넣지 않는다 (갤러리는 정지 이미지만)
  if (accept === 'image' && existing) {
    const [m] = await db.execute(sql`select kind::text as kind from media where id = ${existing}`) as unknown as { kind: string }[];
    if (m?.kind === 'video') return { refused: 'NOT_IMAGE' };
  }
  return { existing, jobId, prepared };
}
const refusalOf = (r: { refused: OutputRefusal }): Extract<ApplyResult, { error: string }> => {
  switch (r.refused) {
    case 'EXPIRED': return APPLY_EXPIRED;
    case 'NOT_IMAGE': case 'NOT_VIDEO': return { error: 'Only an image can be used in a work.', code: 'NOT_IMAGE' };
    case 'TOO_LARGE': return { error: 'This image is larger than 20 MB.', code: 'TOO_LARGE' };
    case 'SAMPLE': return { error: 'This image was made from a sample model, so it can’t be used in your work.', code: 'SAMPLE' };
    case 'UNKNOWN_SOURCE': return { error: 'We can’t tell what this image was made from, so it can’t be used in a work.', code: 'UNKNOWN_SOURCE' };
    default: return APPLY_NOT_FOUND;
  }
};

/**
 * 결과(outputId)를 내 작품(workId)에 적용한다. as = 'cover' | 'gallery'. expectCover: undefined면 표지를 보지 않고, null이면 "표지 없음", 문자열이면 그 표지를 기대한다 — 다르면 COVER_CHANGED (아무것도 쓰지 않는다).
 * 결과: 내 것 · image · 20 MB 이하 · 살아 있음 (이미 만든 media가 있으면 기한이 지나도 그것을 쓴다). 작품: 내 것 · origin null · 갤러리 100장 이하.
 * 한 tx: 작품 잠금(FOR UPDATE) → 검사 전부 → media 넣기(ON CONFLICT (owner_id, output_id) DO NOTHING — 지면 이긴 쪽 id를 쓰고 내 파일은 지운다) → 갤러리(ON CONFLICT) → 표지.
 * added = 갤러리에 새로 들어갔는지 (이미 있었으면 false)
 */
export async function applyOutputToWork(userId: string, outputId: unknown, workId: unknown, as: unknown, expectCover?: string | null): Promise<ApplyResult> {
  if (!isUuid(outputId) || !isUuid(workId) || (as !== 'cover' && as !== 'gallery')) return APPLY_NOT_FOUND;
  const got = await outputMedia(userId, outputId, 'image');
  if ('refused' in got) return refusalOf(got);
  const { existing, prepared, jobId } = got;

  let keepFile = false; let committed = false;
  let r: ApplyResult;
  try {
    r = await db.transaction(async (tx): Promise<ApplyResult> => {
      const [w] = await tx.execute(sql`select cover_media_id from projects where id = ${workId} and owner_id = ${userId} and origin is null for update`) as unknown as { cover_media_id: string | null }[];
      if (!w) return APPLY_NOT_FOUND;
      if (expectCover !== undefined && (w.cover_media_id ?? null) !== expectCover) return { error: 'The cover changed in another tab. Reload and try again.', code: 'COVER_CHANGED' };
      let mediaId = existing ?? await appliedMedia(tx, userId, outputId, jobId);
      const [inGallery] = mediaId ? await tx.execute(sql`select 1 from project_media where project_id = ${workId} and media_id = ${mediaId}`) as unknown as unknown[] : [];
      if (!inGallery) {
        const [g] = await tx.execute(sql`select count(*)::int as n from project_media where project_id = ${workId}`) as unknown as { n: number }[];
        if ((g?.n ?? 0) >= MAX_GALLERY) return { error: 'This work already has {max} photos. Remove some to add more.', code: 'GALLERY_FULL', params: { max: MAX_GALLERY } };
      }
      if (!mediaId) {
        const [m] = await tx.insert(media).values(prepared!.values)
          .onConflictDoNothing({ target: [media.ownerId, media.outputId], where: sql`${media.outputId} is not null` }).returning({ id: media.id });
        if (m) keepFile = true;
        mediaId = m?.id ?? await appliedMedia(tx, userId, outputId, null);
        if (!mediaId) throw new Error('applyOutputToWork: lost the insert race but found no media');
      }
      const [{ lo, hi, first }] = await tx.execute(sql`select min(position) as lo, max(position) as hi,
        (select media_id from project_media where project_id = ${workId} order by position limit 1) as first from project_media where project_id = ${workId}`) as unknown as [{ lo: number | null; hi: number | null; first: string | null }];
      const id = mediaId;
      const insertAt = (position: number) => tx.insert(projectMedia).values({ projectId: workId, mediaId: id, position }).onConflictDoNothing().returning({ m: projectMedia.mediaId });
      let added: unknown[] = [];
      if (as === 'gallery') added = await insertAt((hi ?? -1) + 1);
      else if (first !== mediaId) {
        // 대표로 사용 = 갤러리 맨 앞 (주인 결정 4): 다른 줄을 한 칸씩 뒤로 — 옛 표지는 2번에 남는다. 이미 든 결과는 맨 앞으로 옮긴다
        await tx.execute(sql`update project_media set position = position + 1 where project_id = ${workId}`);
        if (inGallery) await tx.update(projectMedia).set({ position: lo ?? 0 }).where(and(eq(projectMedia.projectId, workId), eq(projectMedia.mediaId, mediaId)));
        else added = await insertAt(lo ?? 0);
      }
      // 대표로 사용 → 표지. 갤러리에 추가인데 표지가 없던 작품이면 이것이 표지 (appendToGallery와 같은 규칙)
      if (as === 'cover' || !w.cover_media_id) await tx.update(projects).set({ coverMediaId: mediaId }).where(eq(projects.id, workId));
      await tx.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, workId));
      return { ok: true, mediaId, added: added.length > 0 };
    });
    committed = true;
  } finally {
    // 내 행이 남은 때만 파일을 둔다 — 지거나, 거절했거나, tx가 예외로 되돌려졌으면 지운다 (고아 파일 없음)
    if (prepared && (!committed || !keepFile)) await remove(prepared.key).catch(() => {});
  }
  return r;
}

// ── 결과로 글쓰기 (Media Lab 내보내기 패널의 "Write a … post"): 보관한 결과(이미지 · 영상)를 내 media로 옮기고, 그것이 붙은 새 글 화면 주소를 돌려준다.
// 글은 여기서 만들지 않는다 — 새 글 화면(/studio/posts/new)이 초안 그대로 열고, 사용자가 공개 단추를 누르기 전에는 아무것도 공개되지 않는다.
// 결과 하나 = media 하나(작품 적용과 같은 줄): 두 번 눌러도, 작품 갤러리에 적용한 뒤에도 같은 media. 작품에 이어진 프로젝트면 그 작품(내 것)을 붙여 연다
export type PostStartCode = PostRefusal;
export type PostStartResult = { ok: true; mediaId: string; href: string } | { error: string; code: PostStartCode };
const POST_NOT_FOUND = { error: postRefusalText('NOT_FOUND'), code: 'NOT_FOUND' as const };

/** 글에 붙일 수 없는 이유의 문구 (영어 문장이 번역 키 — 웹의 PostStart가 같은 문장을 갖는다) */
const postRefusal = (r: { refused: OutputRefusal; video?: boolean }): Extract<PostStartResult, { error: string }> => {
  const code: PostRefusal = r.refused === 'EXPIRED' || r.refused === 'TOO_LARGE' || r.refused === 'SAMPLE' || r.refused === 'UNKNOWN_SOURCE' ? r.refused : 'NOT_FOUND';
  return { error: postRefusalText(code, r.video), code };
};

export async function startPostFromOutput(userId: string, outputId: unknown, kind: unknown): Promise<PostStartResult> {
  if (!isUuid(outputId) || !isPostKind(kind)) return POST_NOT_FOUND;
  const got = await outputMedia(userId, outputId, 'any');
  if ('refused' in got) return postRefusal(got);
  let keepFile = false; let committed = false; let mediaId = got.existing;
  try {
    if (!mediaId) {
      const [m] = await db.insert(media).values(got.prepared!.values)
        .onConflictDoNothing({ target: [media.ownerId, media.outputId], where: sql`${media.outputId} is not null` }).returning({ id: media.id });
      if (m) keepFile = true;
      mediaId = m?.id ?? await appliedMedia(db, userId, outputId, null);
      if (!mediaId) throw new Error('startPostFromOutput: lost the insert race but found no media');
    }
    committed = true;
  } finally {
    // 내 행이 남은 때만 파일을 둔다 — 지거나 예외면 지운다 (고아 파일 없음)
    if (got.prepared && (!committed || !keepFile)) await remove(got.prepared.key).catch(() => {});
  }
  // 작품: 이 결과의 프로젝트가 이어진 내 작품 (작품 없이 만든 프로젝트 · 지워진 작품이면 없이 새 글로)
  const [w] = await db.execute(sql`
    select w.id from media_outputs o left join media_jobs j on j.id = o.job_id and j.user_id = o.owner_id
    join media_projects mp on mp.id = coalesce(o.media_project_id, j.media_project_id) and mp.owner_id = o.owner_id
    join projects w on w.id = mp.work_id and w.owner_id = o.owner_id and w.origin is null
    where o.id = ${outputId} and o.owner_id = ${userId}`) as unknown as { id: string }[];
  return { ok: true, mediaId, href: newPostHref(kind, mediaId, w?.id ?? null) };
}

/** 적용 화면 (결과 → 작품): 작품의 지금 표지 · 갤러리(순서대로) · 지금 모델 버전, 이 결과(사본이 없으면 같은 작업)로 이미 넣은 media. 내 작품(origin null)이 아니면 null */
export type ApplyView = {
  work: { id: string; title: string; coverId: string | null; published: boolean; version: number | null; /** 창작자 공간이 켜져 있다 = 공개본은 게시 확인 화면에서 바꾼다 */ space: boolean };
  gallery: { id: string; url: string; kind: string }[];
  applied: { mediaId: string; inGallery: boolean; isCover: boolean } | null;
};
export async function applyView(userId: string, workId: unknown, outputId: string | null, jobId: string | null): Promise<ApplyView | null> {
  if (!isUuid(workId)) return null;
  const [w] = await db.execute(sql`select pr.id, pr.title, pr.cover_media_id, pr.status::text as status, rv.number as version from projects pr left join revisions rv on rv.id = pr.current_revision_id
    where pr.id = ${workId} and pr.owner_id = ${userId} and pr.origin is null`) as unknown as { id: string; title: string; cover_media_id: string | null; status: string; version: number | null }[];
  if (!w) return null;
  const gallery = await db.execute(sql`select m.id, m.storage_key, m.kind::text as kind from project_media pm join media m on m.id = pm.media_id where pm.project_id = ${w.id} order by pm.position`) as unknown as { id: string; storage_key: string; kind: string }[];
  const mediaId = outputId ? await appliedMedia(db, userId, outputId, jobId)
    : jobId ? ((await db.execute(sql`select id from media where owner_id = ${userId} and derivation->>'kind' = 'output' and derivation->>'jobId' = ${jobId} order by created_at limit 1`) as unknown as { id: string }[])[0]?.id ?? null) : null;
  return {
    work: { id: w.id, title: w.title, coverId: w.cover_media_id, published: w.status === 'published', version: w.version ?? null, space: creatorSpaceOn() },
    gallery: gallery.map((g) => ({ id: g.id, url: mediaUrl(g.storage_key), kind: g.kind })),
    applied: mediaId ? { mediaId, inGallery: gallery.some((g) => g.id === mediaId), isCover: w.cover_media_id === mediaId } : null,
  };
}
