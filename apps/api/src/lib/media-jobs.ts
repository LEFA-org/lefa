// Media Lab 작업 (S2 · MED-01 ~ 07 · GLB-07, lib/media-jobs): 그리기는 브라우저가, 한도 · 상태는 서버가 정한다.
// 흐름: start(자리 잡기 · 한도 확인 · 일회용 토큰) → 만드는 동안 heartbeat(진행률) → finish(ready, 이번 달에 센다) · fail · cancel · interrupt(세지 않는다).
// 토큰은 시작한 브라우저만 안다(해시만 저장). 한 사람에 동시에 하나(MEDIA_CONFIG.activeJobsPerUser) — 같은 사람의 시작은 잠금으로 한 줄로 세운다.
// 소식이 staleAfterMs보다 오래 끊긴 rendering은 탭이 닫힌 것으로 보고 interrupted로 바꾼다(세지 않는다). 그 뒤에 온 finish는 받지 않는다.
// 로그인 없는 샘플 체험: 정해 둔 샘플 작품만, 하루 횟수는 rate_hits(IP 해시, 로그인했으면 계정)로 센다 — 결과는 서버에 남지 않는다.
// 한계: 파일은 브라우저가 만든다 — 공개된 3D 모델은 누구나 받을 수 있으니, 한도는 Lefa 화면이 만들어 주는 횟수를 막는 것이지 그리기 자체를 막지는 못한다
import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { mediaJobs, type MediaJobStatus } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { dayKey } from './analytics-normalize';
import type { SavedCamera } from './camera';
import { db } from './db';
import { rateLimited, requestIp } from './limits';
import { MEDIA_BACKGROUNDS, MEDIA_CONFIG, MEDIA_SPEEDS, TEXT_POSITIONS, formatFits, isAspect, isFormat, isKind, sampleCredit, type MediaAspect, type MediaBackground, type MediaFormat, type MediaKind, type MediaSpeed, type TextPosition } from './media-config';
import { countsTowardLimit, mediaUsage, usedThisMonth, type MediaUsage } from './media-limits';
import { recordMedia, renderFailCode, flowOfProject, recordFlow } from './media-events';
import { mediaV2On } from './media-v2';
import { mediaUrl } from './storage';
import { projectPublic, projectReachable, studioWork } from './visibility';

export type MediaSettings = {
  background: MediaBackground; text: { title: boolean; byline: boolean; position: TextPosition };
  camera: SavedCamera | null; speed: MediaSpeed; clockwise: boolean; smaller: boolean;
};
/** mediaProjectId: Media Lab v2 프로젝트에서 시작했으면 그 프로젝트 (내 것이고 이 작품에 연결된 것만 — 아니면 not_found) */
export type StartInput = { projectId: string; kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: unknown; mediaProjectId?: string | null };
export type ActiveJob = { id: string; kind: MediaKind; aspect: string; title: string; progress: number };
/** same: 만드는 중인 것이 방금 요청과 똑같다 (같은 프로젝트 · 설정 · 스냅샷) — 화면은 대기열에 또 넣지 않고 그 작업을 연다 */
export type StartResult =
  | { ok: true; jobId: string; token: string; revisionId: string; usage: MediaUsage }
  | { error: string; code: 'not_found' | 'no_model' | 'bad_input' | 'busy' | 'limit'; active?: ActiveJob; usage?: MediaUsage };
export type JobResult = { ok: true } | { error: string; code: 'gone' | 'interrupted' | 'bad_input' };

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const STALE = () => sql`make_interval(secs => ${MEDIA_CONFIG.staleAfterMs / 1000})`;
const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e7);

/** 브라우저가 보낸 설정을 아는 값만 골라 정리한다. 모르는 값은 기본값 */
export function cleanSettings(raw: unknown, kind: MediaKind, format: MediaFormat): MediaSettings | null {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const t = (r.text && typeof r.text === 'object' ? r.text : {}) as Record<string, unknown>;
  const background = (MEDIA_BACKGROUNDS as readonly string[]).includes(r.background as string) ? r.background as MediaBackground : 'studio_light';
  // 투명 배경은 PNG 이미지만 (MO02 "Transparent · PNG only")
  if (background === 'transparent' && !(kind === 'image' && format === 'png')) return null;
  const c = r.camera as Record<string, unknown> | null | undefined;
  const camera = c && vec(c.position) && vec(c.target) && typeof c.fov === 'number' && c.fov >= 10 && c.fov <= 100 ? { position: c.position as SavedCamera['position'], target: c.target as SavedCamera['target'], fov: c.fov } : null;
  return {
    background,
    text: { title: t.title !== false, byline: t.byline !== false, position: (TEXT_POSITIONS as readonly string[]).includes(t.position as string) ? t.position as TextPosition : 'bottom_left' },
    camera, speed: (MEDIA_SPEEDS as readonly string[]).includes(r.speed as string) ? r.speed as MediaSpeed : 'medium',
    clockwise: r.clockwise !== false, smaller: r.smaller === true,
  };
}

/** 이 사람의 작품 중 3D 모델이 준비된 것 — 지금 버전 */
async function workModel(userId: string, projectId: string): Promise<{ title: string; revisionId: string | null } | null> {
  const [p] = await db.execute(sql`
    select pr.title, r.id as revision_id from projects pr
    left join revisions r on r.id = pr.current_revision_id and r.status = 'ready' and r.package_key is not null and coalesce((r.capabilities->>'view3d')::boolean, true)
    where pr.id = ${projectId} and pr.owner_id = ${userId}`) as unknown as { title: string; revision_id: string | null }[];
  return p ? { title: p.title, revisionId: p.revision_id } : null;
}

/** 소식이 끊긴 rendering → interrupted (세지 않는다) */
const sweep = (userId: string, x: Pick<typeof db, 'execute'> = db) =>
  x.execute(sql`update media_jobs set status = 'interrupted', finished_at = now() where user_id = ${userId} and status = 'rendering' and heartbeat_at <= now() - ${STALE()}`);

export async function startJob(userId: string, input: StartInput): Promise<StartResult> {
  const { projectId, kind, aspect, format } = input ?? ({} as StartInput);
  if (!isUuid(projectId) || !isKind(kind) || !isAspect(aspect) || !isFormat(format) || !formatFits(kind, format)) return { error: 'Some of those settings can’t be used. Check them and try again.', code: 'bad_input' };
  const settings = cleanSettings(input.settings, kind, format);
  if (!settings) return { error: 'A transparent background is only for PNG images.', code: 'bad_input' };
  const work = await workModel(userId, projectId);
  if (!work) return { error: 'That work wasn’t found.', code: 'not_found' };
  if (!work.revisionId) return { error: 'This work has no 3D model yet.', code: 'no_model' };
  const mediaProjectId = input.mediaProjectId ?? null;
  if (mediaProjectId !== null) {
    const [mp] = isUuid(mediaProjectId) ? await db.execute(sql`select 1 from media_projects where id = ${mediaProjectId} and owner_id = ${userId} and work_id = ${projectId}`) as unknown as unknown[] : [];
    if (!mp) return { error: 'That project wasn’t found.', code: 'not_found' };
  }
  const r = await reserveJob(userId, { projectId, revisionId: work.revisionId, kind, format, aspect, settings, mediaProjectId });
  return 'ok' in r ? { ...r, revisionId: work.revisionId } : r;
}

export type ReserveResult = { ok: true; jobId: string; token: string; usage: MediaUsage } | { error: string; code: 'busy' | 'limit'; active?: ActiveJob; same?: boolean; usage?: MediaUsage };
/** 자리 잡기 (startJob · Media Lab v2 내보내기가 같이 쓴다): 잠금 → 끊긴 것 정리 → 한 번에 하나 · 이번 달 한도 → 줄 + 일회용 토큰 */
export async function reserveJob(userId: string, v: { projectId: string | null; revisionId: string | null; kind: MediaKind; format: MediaFormat; aspect: MediaAspect; settings: Record<string, unknown>; mediaProjectId: string | null;
  /** Media Lab v2 내보내기: 그릴 스냅샷(JSON 글자 · sha256) — 작업 줄에 얼린다 (media-export-jobs) */
  frozen?: { json: string; hash: string } }): Promise<ReserveResult> {
  const token = randomBytes(24).toString('base64url');
  const r = await db.transaction(async (tx) => {
    // 같은 사람의 시작은 한 줄로 — 동시에 눌러도 한도 · "한 번에 하나"를 넘지 않는다
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`media:${userId}`}, 0))`);
    await sweep(userId, tx);
    const [active] = await tx.execute(sql`
      select j.id, j.kind, j.aspect, j.progress, coalesce(pr.title, mp.title, '') as title from media_jobs j left join projects pr on pr.id = j.project_id left join media_projects mp on mp.id = j.media_project_id
      where j.user_id = ${userId} and j.status = 'rendering' order by j.created_at desc limit ${MEDIA_CONFIG.activeJobsPerUser}`) as unknown as ActiveJob[];
    const usage = await mediaUsage(userId, v.kind, tx);
    if (active && MEDIA_CONFIG.activeJobsPerUser <= 1) {
      // 같은 요청의 연속 제출은 한 번만 (PRD v3.1 R06): 얼린 것 · 설정까지 같으면 알린다
      const [same] = v.frozen ? await tx.execute(sql`select 1 from media_jobs where id = ${active.id} and media_project_id = ${v.mediaProjectId} and kind = ${v.kind} and format = ${v.format} and aspect = ${v.aspect}
        and snapshot_hash = ${v.frozen.hash} and settings = ${JSON.stringify(v.settings)}::jsonb`) as unknown as unknown[] : [];
      return { error: 'Another one is still being made. Wait for it or cancel it to start this one.', code: 'busy' as const, active, usage, ...(same ? { same: true } : {}) };
    }
    if (usage.limit !== null && usage.used >= usage.limit) return { error: v.kind === 'video' ? 'You’ve made all your videos for this month.' : 'You’ve made all your images for this month.', code: 'limit' as const, usage };
    const [job] = await tx.insert(mediaJobs).values({ userId, projectId: v.projectId, revisionId: v.revisionId, kind: v.kind, format: v.format, aspect: v.aspect, settings: v.settings, tokenHash: hash(token), mediaProjectId: v.mediaProjectId,
      ...(v.frozen ? { snapshot: sql`${v.frozen.json}::jsonb`, snapshotHash: v.frozen.hash } : {}) }).returning({ id: mediaJobs.id });
    return { ok: true as const, jobId: job!.id, token, usage: { ...usage, used: usage.used + 1 } };
  });
  // render_requested (E-06): 자리를 잡은 것 — 다시 하기(Try again)도 새 요청이다. 형식 · 작업 id · 기기 묶음만
  if ('ok' in r) await recordMedia(userId, 'render_requested', { project: v.mediaProjectId, work: v.projectId, detail: v.format, jobId: r.jobId });
  return r;
}

/** "Try again": 실패 · 끊김 · 취소된 작업과 같은 작품 · 종류 · 비율 · 형식 · 설정으로 새 작업을 시작한다.
 *  startJob을 그대로 거친다 — 한도 · 한 번에 하나 · 작품 확인이 다시 걸리고, 두 번 눌러도 잠금 때문에 하나만 시작한다 (둘째는 busy) */
export async function retryJob(userId: string, jobId: unknown): Promise<StartResult> {
  if (!isUuid(jobId)) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  await sweep(userId);
  const [j] = await db.execute(sql`select project_id, kind, aspect, format, settings, status, media_project_id from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as
    { project_id: string | null; kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: unknown; status: MediaJobStatus; media_project_id: string | null }[];
  // Media Lab v2 내보내기는 프로젝트에서 다시 만든다 (작품의 회전 영상이 아니다) — lib/media-export-jobs
  if (j && (j.settings as { v2?: unknown } | null)?.v2) {
    // Media Lab v2를 끈 뒤(되돌리기)에는 v2 내보내기를 다시 만들지 않는다 — 지금 화면은 프로젝트를 그리지 못하고 회전 영상을 대신 만든다
    if (!mediaV2On()) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
    const r = await (await import('./media-export-jobs')).retryProjectExport(userId, jobId);
    return 'ok' in r ? { ...r, revisionId: r.revisionId ?? '' } : r;
  }
  if (!j || !j.project_id) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  if (j.status !== 'failed' && j.status !== 'interrupted' && j.status !== 'cancelled') return { error: 'Only a stopped or failed one can be tried again.', code: 'bad_input' };
  return startJob(userId, { projectId: j.project_id, kind: j.kind, aspect: j.aspect, format: j.format, settings: j.settings, mediaProjectId: j.media_project_id });
}

/** 토큰이 가리키는, 아직 만드는 중인 작업 (이 사람 것만) — 소식이 끊겼으면 interrupted로 바꾸고 null */
async function live(userId: string, token: unknown): Promise<{ id: string; status: MediaJobStatus; stale: boolean } | null> {
  if (typeof token !== 'string' || token.length < 16 || token.length > 64) return null;
  const [j] = await db.execute(sql`select id, status, heartbeat_at <= now() - ${STALE()} as stale from media_jobs where token_hash = ${hash(token)} and user_id = ${userId}`) as unknown as { id: string; status: MediaJobStatus; stale: boolean }[];
  if (j?.status === 'rendering' && j.stale) { await sweep(userId); return { ...j, status: 'interrupted' }; }
  return j ?? null;
}
const why = (j: { status: MediaJobStatus } | null): JobResult => (j?.status === 'interrupted'
  ? { error: 'This one stopped because the tab was closed or the device slept. It didn’t count toward your limit.', code: 'interrupted' }
  : { error: 'That image or video isn’t being made any more.', code: 'gone' });

/** 만드는 중: 진행률 (0 ~ 100) */
export async function heartbeat(userId: string, token: unknown, progress: unknown): Promise<JobResult> {
  const j = await live(userId, token);
  if (j?.status !== 'rendering') return why(j);
  const pct = typeof progress === 'number' && Number.isFinite(progress) ? Math.max(0, Math.min(99, Math.round(progress))) : 0;
  const r = await db.execute(sql`update media_jobs set heartbeat_at = now(), progress = greatest(progress, ${pct}) where id = ${j.id} and status = 'rendering' returning id`) as unknown as unknown[];
  return r.length ? { ok: true } : why(null);
}

export type FinishInput = { format: unknown; width: unknown; height: unknown; bytes: unknown };
/** 다 만들었다 → ready (이번 달에 센다). 같은 토큰으로 두 번 오면 두 번째는 gone */
export async function finishJob(userId: string, token: unknown, out: FinishInput): Promise<JobResult> {
  const j = await live(userId, token);
  if (j?.status !== 'rendering') return why(j);
  const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max ? v : null);
  const [job] = await db.execute(sql`select kind, format, project_id, media_project_id from media_jobs where id = ${j.id}`) as unknown as { kind: MediaKind; format: MediaFormat; project_id: string | null; media_project_id: string | null }[];
  // 영상은 시작할 때 고른 MP4 대신 WebM이 나올 수 있다 (이 브라우저가 MP4를 못 만들 때) — 같은 종류의 형식만 받는다
  const format = isFormat(out?.format) && formatFits(job!.kind, out.format) ? out.format : null;
  if (!format) return { error: 'That file type doesn’t match what you’re making.', code: 'bad_input' };
  const r = await db.execute(sql`
    update media_jobs set status = 'ready', progress = 100, finished_at = now(), format = ${format}, width = ${int(out.width, 8192)}, height = ${int(out.height, 8192)}, bytes = ${int(out.bytes, 2_000_000_000)}
    where id = ${j.id} and status = 'rendering' and heartbeat_at > now() - ${STALE()} returning (extract(epoch from finished_at - created_at) * 1000)::int as ms`) as unknown as { ms: number }[];
  if (!r.length) return why(await live(userId, token));
  // render_succeeded (E-07, 0059 전에는 media_rendered — 퍼널이 둘을 같이 센다)
  await recordMedia(userId, 'render_succeeded', { project: job!.media_project_id, work: job!.project_id, detail: format, jobId: j.id });
  await recordExport(userId, 'export_finished', job!.media_project_id, job!.kind, r[0]!.ms);
  return { ok: true };
}

/** 만들지 못했다 → failed (세지 않는다). 사유는 짧게 남겨 목록 · 실패 화면에 보인다 */
export async function failJob(userId: string, token: unknown, reason: unknown): Promise<JobResult> {
  const j = await live(userId, token);
  if (j?.status !== 'rendering') return why(j);
  const msg = typeof reason === 'string' ? reason.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) : null; // NUL은 DB가 받지 않는다
  const [f] = await db.execute(sql`update media_jobs set status = 'failed', finished_at = now(), error = ${msg} where id = ${j.id} and status = 'rendering' returning project_id, media_project_id, kind, (extract(epoch from finished_at - created_at) * 1000)::int as ms`) as unknown as { project_id: string | null; media_project_id: string | null; kind: MediaKind; ms: number }[];
  // render_failed (E-08): 사유 원문이 아니라 묶은 코드만 (UNSUPPORTED_CODEC · RENDER_OOM … 아니면 other)
  if (f) {
    await recordMedia(userId, 'render_failed', { project: f.media_project_id, work: f.project_id, detail: renderFailCode(msg), jobId: j.id });
    await recordExport(userId, 'export_failed', f.media_project_id, f.kind, f.ms, renderFailCode(msg));
  }
  return { ok: true };
}

/** export_finished · export_failed (0074): 익명 — 자료 종류 · 형식 · 걸린 시간 · 오류 코드만. Media Lab 작업의 것만 */
async function recordExport(userId: string, kind: 'export_finished' | 'export_failed', mediaProjectId: string | null, jobKind: MediaKind, ms: number, code?: string) {
  const flow = await flowOfProject(userId, mediaProjectId);
  // 영상 작업에서 뽑은 정지 화면은 사진
  if (flow) await recordFlow(userId, kind, { material: flow.material, format: jobKind === 'image' && flow.format === 'video' ? 'photo' : flow.format, elapsedMs: Math.max(0, ms), code: code ?? null });
}

/** 같은 탭이 다시 열렸는데 만들던 것이 메모리에 없다(새로고침) → interrupted */
export async function interruptJob(userId: string, token: unknown): Promise<JobResult> {
  const j = await live(userId, token);
  if (j?.status !== 'rendering') return why(j);
  await db.execute(sql`update media_jobs set status = 'interrupted', finished_at = now() where id = ${j.id} and status = 'rendering'`);
  return { ok: true };
}

/** 취소 — 작업 id로 (다른 탭에서 시작한 것도 "Cancel it and start"로 멈춘다). 이 사람 것만 */
export async function cancelJob(userId: string, jobId: unknown): Promise<JobResult> {
  if (!isUuid(jobId)) return why(null);
  const r = await db.execute(sql`update media_jobs set status = 'cancelled', finished_at = now() where id = ${jobId} and user_id = ${userId} and status = 'rendering' returning id`) as unknown as unknown[];
  return r.length ? { ok: true } : why(null);
}

/** 내려받았다 (media_downloaded). ready인 내 작업만 */
export async function downloaded(userId: string, jobId: unknown): Promise<JobResult> {
  if (!isUuid(jobId)) return why(null);
  const [j] = await db.execute(sql`select format, project_id from media_jobs where id = ${jobId} and user_id = ${userId} and status = 'ready'`) as unknown as { format: string; project_id: string | null }[];
  if (!j) return why(null);
  await recordEvent({ kind: 'media_downloaded', ownerId: userId, viewerId: userId, target: j.project_id ? { kind: 'project', id: j.project_id } : null, detail: j.format });
  return { ok: true };
}

// ── 화면 데이터
export type MediaJobRow = {
  id: string; kind: MediaKind; format: string; aspect: MediaAspect; status: MediaJobStatus; progress: number; error: string | null; revisionId: string | null;
  width: number | null; height: number | null; bytes: number | null; createdAt: string; finishedAt: string | null; settings: MediaSettings;
  work: { id: string; title: string; cover: string | null; visibility: string; status: string; shareable: boolean } | null;
  /** 소식이 끊기지 않은 rendering이면 마지막 소식 시각 */
  heartbeatAt: string;
  /** Media Lab v2 프로젝트에서 시작했으면 그 id · 이름 (지운 프로젝트면 이름 null) */
  mediaProjectId: string | null;
  mediaProjectTitle: string | null;
  /** Media Lab v2 내보내기에 얼린 스냅샷이 있는지 (0061 — 예전 작업은 false). 스냅샷 자체는 목록에 싣지 않는다 (media-export-jobs frozenSnapshot) */
  frozen: boolean;
};
type Row = Record<string, unknown>;
const toRow = (r: Row): MediaJobRow => ({
  id: r.id as string, kind: r.kind as MediaKind, format: r.format as string, aspect: r.aspect as MediaAspect, status: r.status as MediaJobStatus, progress: r.progress as number,
  error: (r.error as string | null) ?? null, revisionId: (r.revision_id as string | null) ?? null, width: r.width as number | null, height: r.height as number | null, bytes: r.bytes as number | null,
  createdAt: new Date(r.created_at as string).toISOString(), finishedAt: r.finished_at ? new Date(r.finished_at as string).toISOString() : null, heartbeatAt: new Date(r.heartbeat_at as string).toISOString(),
  settings: (r.settings as MediaSettings), mediaProjectId: (r.media_project_id as string | null) ?? null, mediaProjectTitle: (r.mp_title as string | null) ?? null,
  frozen: !!r.snapshot_hash,
  work: r.project_id ? { id: r.project_id as string, title: r.title as string, cover: r.cover ? mediaUrl(r.cover as string) : null, visibility: r.visibility as string, status: r.pstatus as string, shareable: !!r.shareable } : null,
});
// 얼린 스냅샷(j.snapshot — 클 수 있다)과 토큰 해시는 읽지 않는다
const JOB_SELECT = sql`select j.id, j.user_id, j.project_id, j.revision_id, j.kind, j.format, j.aspect, j.settings, j.status, j.progress, j.error, j.width, j.height, j.bytes,
  j.heartbeat_at, j.finished_at, j.media_project_id, j.created_at, j.snapshot_hash, pr.title, pr.visibility::text as visibility, pr.status::text as pstatus, ${projectReachable()} as shareable, (select storage_key from media where id = pr.cover_media_id) as cover,
  (select title from media_projects where id = j.media_project_id and owner_id = j.user_id) as mp_title
  from media_jobs j left join projects pr on pr.id = j.project_id`;

/** mediaProjectId: 그 Media Lab v2 프로젝트에서 만든 것만 (MLS05 Outputs) */
export async function listJobs(userId: string, limit = 60, mediaProjectId?: string): Promise<MediaJobRow[]> {
  if (mediaProjectId !== undefined && !isUuid(mediaProjectId)) return [];
  await sweep(userId);
  // 지운 내보내기(settings.removed — 이번 달 사용량에는 남는다)는 목록에서 뺀다
  const rows = await db.execute(sql`${JOB_SELECT} where j.user_id = ${userId} ${mediaProjectId ? sql`and j.media_project_id = ${mediaProjectId}` : sql``} and not coalesce((j.settings->>'removed')::boolean, false) order by j.created_at desc limit ${limit}`) as unknown as Row[];
  return rows.map(toRow);
}

export async function getJob(userId: string, jobId: string): Promise<MediaJobRow | null> {
  if (!isUuid(jobId)) return null;
  await sweep(userId);
  const [r] = await db.execute(sql`${JOB_SELECT} where j.id = ${jobId} and j.user_id = ${userId}`) as unknown as Row[];
  return r ? toRow(r) : null;
}

export async function usageFor(userId: string): Promise<{ video: MediaUsage; image: MediaUsage }> {
  await sweep(userId);
  const [video, image] = await Promise.all([mediaUsage(userId, 'video'), mediaUsage(userId, 'image')]);
  return { video, image };
}

// ── 작품 고르기 (MED12) · 편집 화면의 작품
export type MediaWork = {
  id: string; title: string; cover: string | null; status: string; visibility: string; shareable: boolean;
  /** 3D 모델: 준비됨 · 변환 중(퍼센트) · 없음 (사진만) */
  model: 'ready' | 'converting' | 'none'; progress: number | null;
  revisionId: string | null; version: number | null; parts: number | null; camera: SavedCamera | null;
};
export async function mediaWorks(userId: string, onlyId?: string): Promise<MediaWork[]> {
  if (onlyId !== undefined && !isUuid(onlyId)) return [];
  const rows = await db.execute(sql`
    select pr.id, pr.title, pr.status::text as status, pr.visibility::text as visibility, ${projectReachable()} as shareable,
      (select storage_key from media where id = pr.cover_media_id) as cover,
      cur.id as revision_id, cur.number, cur.part_count, cur.camera,
      (cur.status = 'ready' and cur.package_key is not null and coalesce((cur.capabilities->>'view3d')::boolean, true)) as ready,
      lt.status::text as latest_status, (lt.progress->>'pct')::int as pct
    from projects pr
    left join revisions cur on cur.id = pr.current_revision_id
    left join lateral (select status, progress from revisions where project_id = pr.id order by number desc limit 1) lt on true
    where pr.owner_id = ${userId} and ${studioWork()} ${onlyId ? sql`and pr.id = ${onlyId}` : sql``}
    order by pr.updated_at desc limit 200`) as unknown as Row[];
  return rows.map((r) => {
    const ready = !!r.ready; const converting = !ready && (r.latest_status === 'uploaded' || r.latest_status === 'converting');
    return {
      id: r.id as string, title: r.title as string, cover: r.cover ? mediaUrl(r.cover as string) : null, status: r.status as string, visibility: r.visibility as string, shareable: !!r.shareable,
      model: ready ? 'ready' : converting ? 'converting' : 'none', progress: converting ? ((r.pct as number | null) ?? 0) : null,
      revisionId: ready ? r.revision_id as string : null, version: (r.number as number | null) ?? null, parts: (r.part_count as number | null) ?? null, camera: ready ? (r.camera as SavedCamera | null) ?? null : null,
    };
  });
}

/** 지금 만드는 중인 것 (다른 탭 · 기기 포함) — "One video at a time" */
export async function activeJob(userId: string): Promise<ActiveJob | null> {
  await sweep(userId);
  const [a] = await db.execute(sql`select j.id, j.kind, j.aspect, j.progress, coalesce(pr.title, '') as title from media_jobs j left join projects pr on pr.id = j.project_id
    where j.user_id = ${userId} and j.status = 'rendering' order by j.created_at desc limit 1`) as unknown as ActiveJob[];
  return a ?? null;
}

// ── 샘플 체험 (GLB-07)
export type SampleWork = { id: string; title: string; creator: string; handle: string | null; revisionId: string; cover: string | null; parts: number | null; camera: SavedCamera | null;
  /** 원작자 표기 (MEDIA_CONFIG.sample.credits) — 만든 파일에 둘째 줄로 */
  credit: string | null };
/** 샘플이 되는 작품의 조건: 정해 둔 계정(핸들)이 공개한, 모델 보기가 누구에게나 열린, 3D가 준비된 작품 (별칭 pr · p · r) */
const SAMPLE_FROM = (handles: string[]) => sql`from projects pr join profiles p on p.user_id = pr.owner_id
    join revisions r on r.id = pr.current_revision_id and r.status = 'ready' and r.package_key is not null and r.published_at is not null
    where p.handle in ${sql.raw(`(${handles.map((h) => `'${h.replace(/[^a-z0-9_.-]/gi, '')}'`).join(', ')})`)} and ${projectPublic()}
      and coalesce(pr.permissions->>'viewModel', 'everyone') = 'everyone' and coalesce((r.capabilities->>'view3d')::boolean, true)`;
/** 샘플이 되는 작품 (최대 6개) */
export async function sampleWorks(onlyId?: string): Promise<SampleWork[]> {
  const handles = [...MEDIA_CONFIG.sample.ownerHandles];
  if (!handles.length) return [];
  const rows = await db.execute(sql`
    select pr.id, pr.title, p.display_name, p.handle, r.id as revision_id, r.part_count, r.camera, (select storage_key from media where id = pr.published_cover_media_id) as cover
    ${SAMPLE_FROM(handles)} ${onlyId ? sql`and pr.id = ${onlyId}` : sql``}
    order by pr.published_at desc nulls last limit 6`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, creator: r.display_name as string, handle: (r.handle as string | null) ?? null, revisionId: r.revision_id as string,
    cover: r.cover ? mediaUrl(r.cover as string) : null, parts: (r.part_count as number | null) ?? null, camera: (r.camera as SavedCamera | null) ?? null, credit: sampleCredit(r.title as string) }));
}
/** 샘플이 하나라도 있는지 — 없으면 샘플로 가는 버튼 · 링크를 모두 숨긴다 (운영에는 아직 샘플 작품이 없을 수 있다) */
export async function hasSamples(): Promise<boolean> {
  const handles = [...MEDIA_CONFIG.sample.ownerHandles];
  if (!handles.length) return false;
  const [r] = await db.execute(sql`select exists (select 1 ${SAMPLE_FROM(handles)}) as yes`) as unknown as { yes: boolean }[];
  return !!r?.yes;
}

/** 하루 횟수를 세는 키: 로그인했으면 계정, 아니면 그날의 소금으로 만든 IP 해시 (IP 원문은 남기지 않는다). 날짜가 들어 있어 UTC 자정에 새로 시작한다 */
async function sampleKey(viewerId: string | null) {
  const day = dayKey();
  if (viewerId) return `media-sample:${day}:u:${viewerId}`;
  return `media-sample:${day}:ip:${createHash('sha256').update(`${process.env.STATS_SALT ?? 'lefa-stats'}:${day}:${await requestIp()}`).digest('hex').slice(0, 20)}`;
}
export type SampleTries = { used: number; limit: number };
export async function sampleTries(viewerId: string | null): Promise<SampleTries> {
  const [r] = await db.execute(sql`select count(*)::int as n from rate_hits where key = ${await sampleKey(viewerId)} and at > now() - interval '1 day'`) as unknown as { n: number }[];
  return { used: r?.n ?? 0, limit: MEDIA_CONFIG.sample.triesPerDay };
}
export type SampleResult = ({ ok: true } | { error: string; code: 'not_sample' | 'bad_input' | 'limit' }) & { tries?: SampleTries };
/** 샘플로 한 번 만든다 — 샘플 작품만, 하루 횟수 안에서 */
export async function startSampleTry(viewerId: string | null, projectId: unknown, kind: unknown): Promise<SampleResult> {
  if (!isUuid(projectId) || !isKind(kind)) return { error: 'Some of those settings can’t be used. Check them and try again.', code: 'bad_input' };
  if (!(await sampleWorks(projectId)).length) return { error: 'Only the sample builds can be tried without an account.', code: 'not_sample' };
  const key = await sampleKey(viewerId);
  if (await rateLimited(key, MEDIA_CONFIG.sample.triesPerDay, 86_400_000)) return { error: 'You’ve used today’s sample tries.', code: 'limit', tries: await sampleTries(viewerId) };
  return { ok: true, tries: await sampleTries(viewerId) };
}

/** 테스트 · 운영 확인용: 이번 달 센 수 (한도 규칙과 같은 조건) */
export { usedThisMonth, countsTowardLimit };
