// Media Lab 결과를 계정에 보관하기 (ML-027 · API-10 · D-07 · ML-112의 바탕): 기본은 만든 기기에만 두고, 주인이 "Save to my account"를 누른 내보내기만 서버에 올린다.
// 올리기: 내 ready 작업만 · 파일 머리로 형식 · 크기를 다시 본다(lib/media-files) · 파일 하나 · 전체 크기 · 개수 · 올리기 횟수 한도(media-outputs-config, env로 바꿀 수 있다).
// 파일은 outputs/<주인>/<id>.<형식> — /files 밖이라 거기서는 나가지 않고, 주인만 GET /api/media/outputs/:id/download(routes/media-output)로 받는다.
// 기한(keepDays)이 지나거나 주인이 지운 것은 워커 정리(sweepOutputs)가 줄 · 파일을 지운다. 지우기는 파일을 바로 지우고 줄에 deleted_at — 정리가 다시 돌아도 같다.
// 프로젝트를 지워도 사본은 기한까지 남는다 (media_project_id만 비워진다). 계정을 지우면 줄 · 파일 모두 (lib/account-delete)
import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { db } from './db';
import { rateLimited, SLOW_DOWN } from './limits';
import type { MediaKind } from './media-config';
import { readMedia } from './media-files';
import { OUTPUTS_CONFIG, mediaFileName, outputRefusal, remainingBytes, sizeLabel, type OutputLimits, type OutputSpace } from './media-outputs-config';
import { put, remove } from './storage';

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

/** 화면에 보이는 사본 하나 */
export type SavedOutput = { id: string; jobId: string | null; kind: MediaKind; format: string; bytes: number; fileName: string; createdAt: string; expiresAt: string; url: string };
type Row = Record<string, unknown>;
const toSaved = (r: Row): SavedOutput => ({
  id: r.id as string, jobId: (r.job_id as string | null) ?? null, kind: r.kind as MediaKind, format: r.format as string, bytes: Number(r.bytes), fileName: r.file_name as string,
  createdAt: new Date(r.created_at as string).toISOString(), expiresAt: new Date(r.expires_at as string).toISOString(), url: `/api/media/outputs/${r.id as string}/download`,
});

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
  const rows = await db.execute(sql`select * from media_outputs where owner_id = ${userId} and ${LIVE} and job_id in (${sql.join(ids.map((v) => sql`${v}`), sql`, `)})`) as unknown as Row[];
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
