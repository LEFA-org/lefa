// Ops › Media (IA-22 · N-13 · S-1): staff가 Media Lab 작업 · 프로젝트 · 모델 변환을 보고, 멈춘 것을 정리한다. 로더 · 액션이 requireStaff로 부른다.
// 보이는 것: 계정은 핸들만, 프로젝트는 id · 상태 · 크기 · 개수만 — 장면(snapshot) · 글자 · 파일 이름 · 파일 내용 · 메일은 보이지 않는다.
// 작업 상태는 media_jobs 그대로 (rendering · ready · failed · cancelled · interrupted). 서버에는 "대기(queued)" · "인코딩" 단계가 없다 — 그리기는 브라우저가 하고
// 서버는 자리만 잡는다. 대신 "stuck" = 소식(heartbeat)이 MEDIA_CONFIG.staleAfterMs보다 오래 끊긴 rendering (그 사람이 다시 들어올 때까지 정리되지 않는다).
// staff 조치(취소 · 끊김 표시 · 변환 취소)는 rendering(변환은 기다리거나 도는 것)일 때만, 같은 조치를 두 번 하면 그대로 성공(바뀐 것 없음), 끝난 것은 건드리지 않는다.
// 조치마다 audit_log에 한 줄 (Ops › Audit log의 "Media Lab").
import { sql, type SQL } from 'drizzle-orm';
import type { MediaJobStatus } from '@lefa/db';
import { isUuid } from './analytics-events';
import { dayKey } from './analytics-normalize';
import { cancelConversion, isCancelled } from './conversions';
import { db } from './db';
import { FREE_LIMITS } from './founding-config';
import { MEDIA_CONFIG } from './media-config';
import { errorCodeOf } from './media-export/render-plan';
import { audit } from './moderation';
import { OPS_DAYS, OPS_ERROR_CODES, OPS_JOB_STATES, OPS_LIST_MAX, OPS_PROJECT_STATUSES, OPS_UPLOAD_STATES, type OpsDays, type OpsErrorCode, type OpsJobState, type OpsUploadState, type UsageDays } from './media-ops-config';
import { MEDIA_LAB_ORIGIN } from './visibility';

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const STALE = () => sql`make_interval(secs => ${MEDIA_CONFIG.staleAfterMs / 1000})`;

// ── 거르기 (값은 media-ops-config — 웹도 읽는다)
export * from './media-ops-config';

const pick = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
/** 찾기 칸의 @handle → 핸들 (모양이 맞지 않으면 null — 아무것도 찾지 않는다) */
export const handleOf = (q: unknown): string | null => {
  const h = typeof q === 'string' ? q.trim().replace(/^@/, '').toLowerCase() : '';
  return /^[a-z0-9_.-]{1,40}$/.test(h) ? h : null;
};
export type JobFilters = { state: OpsJobState | null; code: OpsErrorCode | null; kind: 'image' | 'video' | null; days: OpsDays; handle: string | null; q: string };
export function jobFilters(sp: Record<string, string | undefined>): JobFilters {
  return { state: pick(OPS_JOB_STATES, sp.status), code: pick(OPS_ERROR_CODES, sp.code), kind: pick(['image', 'video'] as const, sp.kind), days: pick(OPS_DAYS, sp.days) ?? '30', handle: handleOf(sp.q), q: sp.q?.slice(0, 41) ?? '' };
}
/** 기간 조건 (UTC 오늘 자정부터 거꾸로 N일 — 오늘 포함) */
const since = (days: OpsDays, col: SQL): SQL => (days === 'all' ? sql`true` : sql`${col} >= (current_date - ${Number(days) - 1}::int)::timestamptz`);
/** 실패한 작업의 오류 코드: 그리는 쪽이 앞에 붙인 코드 또는 낱말 (errorCodeOf), 모르면 UNKNOWN. 실패가 아니면 null */
export const jobCode = (status: string, error: string | null): OpsErrorCode | null => (status === 'failed' ? (errorCodeOf(error) ?? 'UNKNOWN') : null);

// ── 작업 목록
export type OpsJobRow = {
  id: string; handle: string | null; kind: 'image' | 'video'; format: string; aspect: string; status: MediaJobStatus; stuck: boolean; progress: number;
  code: OpsErrorCode | null; createdAt: string; finishedAt: string | null; heartbeatAt: string;
  /** 시작부터 끝까지 (끝난 것만) */
  ms: number | null;
  /** Media Lab v2 프로젝트에서 시작한 내보내기인지 (아니면 작품의 회전 영상 · 이미지) */
  v2: boolean; mediaProjectId: string | null;
};
const JOB_COLS = sql`j.id, j.user_id, j.kind, j.format, j.aspect, j.status, j.progress, j.error, j.created_at, j.finished_at, j.heartbeat_at, j.media_project_id,
  (j.status = 'rendering' and j.heartbeat_at <= now() - ${STALE()}) as stuck, jsonb_exists(j.settings, 'v2') as v2, pf.handle`;
const toJob = (r: Row): OpsJobRow => ({
  id: r.id as string, handle: (r.handle as string | null) ?? null, kind: r.kind as 'image' | 'video', format: r.format as string, aspect: r.aspect as string,
  status: r.status as MediaJobStatus, stuck: !!r.stuck, progress: r.progress as number, code: jobCode(r.status as string, r.error as string | null),
  createdAt: iso(r.created_at)!, finishedAt: iso(r.finished_at), heartbeatAt: iso(r.heartbeat_at)!,
  ms: r.finished_at ? new Date(r.finished_at as string).getTime() - new Date(r.created_at as string).getTime() : null,
  v2: !!r.v2, mediaProjectId: (r.media_project_id as string | null) ?? null,
});

/** 오류 코드로 거를 때 읽어 보는 최근 실패 수 (코드는 문장에서 읽으므로 DB에서 거르지 못한다) */
const CODE_SCAN = 2000;

export async function opsMediaJobs(f: JobFilters): Promise<{ rows: OpsJobRow[]; more: boolean }> {
  const where: SQL[] = [since(f.days, sql`j.created_at`)];
  if (f.state === 'stuck') where.push(sql`j.status = 'rendering' and j.heartbeat_at <= now() - ${STALE()}`);
  else if (f.state === 'rendering') where.push(sql`j.status = 'rendering' and j.heartbeat_at > now() - ${STALE()}`);
  else if (f.state) where.push(sql`j.status = ${f.state}`);
  if (f.code) where.push(sql`j.status = 'failed'`);
  if (f.kind) where.push(sql`j.kind = ${f.kind}`);
  if (f.q.trim()) where.push(f.handle ? sql`pf.handle = ${f.handle}` : sql`false`);
  const limit = f.code ? CODE_SCAN : OPS_LIST_MAX + 1;
  const rows = (await db.execute(sql`select ${JOB_COLS} from media_jobs j left join profiles pf on pf.user_id = j.user_id
    where ${sql.join(where, sql` and `)} order by j.created_at desc limit ${limit}`) as unknown as Row[]).map(toJob).filter((r) => !f.code || r.code === f.code);
  return { rows: rows.slice(0, OPS_LIST_MAX), more: rows.length > OPS_LIST_MAX };
}

// ── 작업 하나
/** 화면 설정 중 알려진 값만 (MediaSettings · settings.v2). 글자 내용은 원래 여기에 없다 — 켜고 끈 것뿐 */
export type OpsJobSettings = {
  background: string | null; title: boolean | null; byline: boolean | null; textPosition: string | null; speed: string | null; clockwise: boolean | null; smaller: boolean | null;
  camera: boolean; quality: string | null; fps: number | null; seconds: number | null; frames: number | null; projectRevision: number | null; frame: number | null; removed: boolean;
};
const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 40) : null);
const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function opsSettings(raw: unknown): OpsJobSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const t = (s.text && typeof s.text === 'object' ? s.text : {}) as Record<string, unknown>;
  const v = (s.v2 && typeof s.v2 === 'object' ? s.v2 : {}) as Record<string, unknown>;
  return {
    background: str(s.background), title: bool(t.title), byline: bool(t.byline), textPosition: str(t.position), speed: str(s.speed), clockwise: bool(s.clockwise), smaller: bool(s.smaller),
    camera: !!s.camera, quality: str(v.quality), fps: int(v.fps), seconds: int(v.seconds), frames: int(v.frames), projectRevision: int(v.projectRevision), frame: int(v.frame), removed: s.removed === true,
  };
}
export type OpsFileCount = { kind: 'image' | 'video' | 'audio' | 'model'; n: number; bytes: number; pending: number; failed: number };
export type OpsProjectFacts = {
  id: string; status: string; aspect: string; durationS: number; template: string; source: string; mode: string | null; revision: number; createdAt: string; updatedAt: string;
  files: OpsFileCount[]; model: { revisionId: string | null; version: number | null; state: OpsUploadState | 'missing'; parts: number | null; uploaded: boolean } | null;
  jobs: number; hasSnapshot: boolean;
};
export type OpsJobDetail = OpsJobRow & {
  userId: string; error: string | null; width: number | null; height: number | null; bytes: number | null; settings: OpsJobSettings;
  /** 작품의 회전 영상이면 그 작품 · 버전 id (제목은 보이지 않는다) */
  workId: string | null; revisionId: string | null;
  /** 이 사람의 Media Lab 작업 수 (모든 기간) · 그중 실패 */
  userJobs: { total: number; failed: number };
  /** 브라우저 · 기기 종류는 저장하지 않는다 — 늘 null (화면은 "Not recorded") */
  device: null;
  project: OpsProjectFacts | null;
};

const uploadState = (status: unknown, failure: unknown): OpsUploadState =>
  status === 'uploaded' ? 'waiting' : status === 'converting' ? 'converting' : status === 'ready' ? 'ready'
    : isCancelled({ status: 'failed', failure: failure as { step: string; message: string } | null }) ? 'cancelled' : 'failed';

/** 프로젝트의 사실들 — 장면 · 이름 · 파일 이름 없이 id · 상태 · 크기 · 개수만 */
export async function opsProjectFacts(id: string): Promise<OpsProjectFacts | null> {
  if (!isUuid(id)) return null;
  const [p] = await db.execute(sql`select mp.id, mp.status, mp.aspect, mp.duration_s, mp.template, mp.source_kind, mp.mode, mp.revision, mp.created_at, mp.updated_at,
      mp.snapshot is not null as has_snapshot, (select count(*)::int from media_jobs j where j.media_project_id = mp.id) as jobs
    from media_projects mp where mp.id = ${id}`) as unknown as Row[];
  if (!p) return null;
  const [files, [m]] = await Promise.all([
    db.execute(sql`select kind, count(*)::int as n, coalesce(sum(bytes), 0)::bigint as bytes, count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'failed')::int as failed
      from media_project_assets where project_id = ${id} group by kind order by kind`) as unknown as Promise<Row[]>,
    db.execute(sql`select a.revision_id, rv.number, rv.status::text as status, rv.failure, rv.part_count, a.meta->>'from' as origin
      from media_project_assets a left join revisions rv on rv.id = a.revision_id where a.project_id = ${id} and a.kind = 'model' order by a.position limit 1`) as unknown as Promise<Row[]>,
  ]);
  return {
    id: p.id as string, status: p.status as string, aspect: p.aspect as string, durationS: p.duration_s as number, template: p.template as string, source: p.source_kind as string,
    mode: (p.mode as string | null) ?? null, revision: p.revision as number, createdAt: iso(p.created_at)!, updatedAt: iso(p.updated_at)!, jobs: p.jobs as number, hasSnapshot: !!p.has_snapshot,
    files: files.map((f) => ({ kind: f.kind as OpsFileCount['kind'], n: f.n as number, bytes: Number(f.bytes), pending: f.pending as number, failed: f.failed as number })),
    model: m ? { revisionId: (m.revision_id as string | null) ?? null, version: num(m.number), state: m.status == null ? 'missing' : uploadState(m.status, m.failure), parts: num(m.part_count), uploaded: m.origin === 'upload' } : null,
  };
}

export async function opsMediaJob(id: string): Promise<OpsJobDetail | null> {
  if (!isUuid(id)) return null;
  const [r] = await db.execute(sql`select ${JOB_COLS}, j.width, j.height, j.bytes, j.settings, j.project_id, j.revision_id,
      (select count(*)::int from media_jobs x where x.user_id = j.user_id) as user_total, (select count(*)::int from media_jobs x where x.user_id = j.user_id and x.status = 'failed') as user_failed
    from media_jobs j left join profiles pf on pf.user_id = j.user_id where j.id = ${id}`) as unknown as Row[];
  if (!r) return null;
  const project = r.media_project_id ? await opsProjectFacts(r.media_project_id as string) : null;
  return {
    ...toJob(r), userId: r.user_id as string, error: (r.error as string | null) ?? null, width: num(r.width), height: num(r.height), bytes: num(r.bytes), settings: opsSettings(r.settings),
    workId: (r.project_id as string | null) ?? null, revisionId: (r.revision_id as string | null) ?? null, userJobs: { total: r.user_total as number, failed: r.user_failed as number }, device: null, project,
  };
}

// ── 프로젝트 목록 (이름 없이)
export type OpsProjectRow = { id: string; handle: string | null; status: string; aspect: string; source: string; template: string; durationS: number; files: number; bytes: number; jobs: number;
  model: OpsUploadState | 'missing' | null; createdAt: string; updatedAt: string };
export type ProjectFilters = { status: (typeof OPS_PROJECT_STATUSES)[number] | null; days: OpsDays; handle: string | null; q: string };
export const projectFilters = (sp: Record<string, string | undefined>): ProjectFilters =>
  ({ status: pick(OPS_PROJECT_STATUSES, sp.status), days: pick(OPS_DAYS, sp.days) ?? 'all', handle: handleOf(sp.q), q: sp.q?.slice(0, 41) ?? '' });
export async function opsMediaProjects(f: ProjectFilters): Promise<{ rows: OpsProjectRow[]; more: boolean }> {
  const where: SQL[] = [since(f.days, sql`mp.updated_at`)];
  if (f.status) where.push(sql`mp.status = ${f.status}`);
  if (f.q.trim()) where.push(f.handle ? sql`pf.handle = ${f.handle}` : sql`false`);
  const rows = await db.execute(sql`select mp.id, mp.status, mp.aspect, mp.source_kind, mp.template, mp.duration_s, mp.created_at, mp.updated_at, pf.handle,
      (select count(*)::int from media_project_assets a where a.project_id = mp.id and a.kind <> 'model') as files,
      (select coalesce(sum(a.bytes), 0)::bigint from media_project_assets a where a.project_id = mp.id) as bytes,
      (select count(*)::int from media_jobs j where j.media_project_id = mp.id) as jobs,
      (select json_build_object('has', true, 'status', rv.status::text, 'failure', rv.failure) from media_project_assets a left join revisions rv on rv.id = a.revision_id
        where a.project_id = mp.id and a.kind = 'model' order by a.position limit 1) as model
    from media_projects mp left join profiles pf on pf.user_id = mp.owner_id
    where ${sql.join(where, sql` and `)} order by mp.updated_at desc limit ${OPS_LIST_MAX + 1}`) as unknown as Row[];
  return {
    more: rows.length > OPS_LIST_MAX,
    rows: rows.slice(0, OPS_LIST_MAX).map((r) => {
      const m = r.model as { status: string | null; failure: unknown } | null;
      return { id: r.id as string, handle: (r.handle as string | null) ?? null, status: r.status as string, aspect: r.aspect as string, source: r.source_kind as string, template: r.template as string,
        durationS: r.duration_s as number, files: r.files as number, bytes: Number(r.bytes), jobs: r.jobs as number, model: m ? (m.status == null ? 'missing' : uploadState(m.status, m.failure)) : null,
        createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)! };
    }),
  };
}

// ── 모델 올리기 (Media Lab 숨은 작품의 버전) · 변환 상태
export type OpsUploadRow = { revisionId: string; version: number; handle: string | null; state: OpsUploadState; pct: number | null; stage: string | null; failureStep: string | null;
  bytes: number | null; mediaProjectId: string | null; queue: 'queued' | 'running' | 'done' | 'failed' | null; createdAt: string; updatedAt: string | null };
export type UploadFilters = { state: OpsUploadState | null; days: OpsDays; handle: string | null; q: string };
export const uploadFilters = (sp: Record<string, string | undefined>): UploadFilters =>
  ({ state: pick(OPS_UPLOAD_STATES, sp.status), days: pick(OPS_DAYS, sp.days) ?? '30', handle: handleOf(sp.q), q: sp.q?.slice(0, 41) ?? '' });
const UPLOAD_STATE_SQL: Record<OpsUploadState, SQL> = {
  waiting: sql`rv.status = 'uploaded'`, converting: sql`rv.status = 'converting'`, ready: sql`rv.status = 'ready'`,
  failed: sql`rv.status = 'failed' and coalesce(rv.failure->>'step', '') <> 'cancelled'`, cancelled: sql`rv.status = 'failed' and rv.failure->>'step' = 'cancelled'`,
};
export async function opsMediaUploads(f: UploadFilters): Promise<{ rows: OpsUploadRow[]; more: boolean }> {
  const where: SQL[] = [since(f.days, sql`rv.created_at`)];
  if (f.state) where.push(UPLOAD_STATE_SQL[f.state]);
  if (f.q.trim()) where.push(f.handle ? sql`pf.handle = ${f.handle}` : sql`false`);
  const rows = await db.execute(sql`select rv.id, rv.number, rv.status::text as status, rv.failure, rv.progress, rv.created_at, pf.handle, a.bytes, a.project_id as media_project_id,
      (select jb.status::text from jobs jb where jb.kind = 'convert_revision' and jb.payload->>'revisionId' = rv.id::text order by jb.created_at desc limit 1) as queue
    from revisions rv join projects w on w.id = rv.project_id and w.origin = ${MEDIA_LAB_ORIGIN}
    left join profiles pf on pf.user_id = w.owner_id
    left join lateral (select bytes, project_id from media_project_assets where revision_id = rv.id and kind = 'model' order by created_at limit 1) a on true
    where ${sql.join(where, sql` and `)} order by rv.created_at desc limit ${OPS_LIST_MAX + 1}`) as unknown as Row[];
  return {
    more: rows.length > OPS_LIST_MAX,
    rows: rows.slice(0, OPS_LIST_MAX).map((r) => {
      const state = uploadState(r.status, r.failure); const pr = r.progress as { stage?: string; pct?: number; at?: string } | null;
      return { revisionId: r.id as string, version: r.number as number, handle: (r.handle as string | null) ?? null, state, pct: state === 'converting' ? (pr?.pct ?? 0) : null,
        stage: state === 'converting' ? (pr?.stage ?? null) : null, failureStep: r.status === 'failed' ? ((r.failure as { step?: string } | null)?.step ?? null) : null,
        bytes: num(r.bytes), mediaProjectId: (r.media_project_id as string | null) ?? null, queue: (r.queue as OpsUploadRow['queue']) ?? null, createdAt: iso(r.created_at)!, updatedAt: iso(pr?.at) };
    }),
  };
}

// ── 사용량 (N-13) — staff는 정확한 수를 본다(이 화면은 staff만). 계정은 저장 공간 상위 10명의 핸들만
export type OpsUsage = {
  days: UsageDays; from: string; to: string;
  perDay: { day: string; jobs: number; ready: number; failed: number }[];
  jobs: { total: number; ready: number; failed: number; cancelled: number; interrupted: number; rendering: number; stuck: number; video: number; image: number };
  failures: { code: OpsErrorCode; n: number }[];
  /** 시작 → 끝(ready)까지 평균 · 가운데 값 (ms, 없으면 null). 브라우저가 그리는 시간 + 파일 확인 — 서버 대기 시간은 없다 */
  render: { video: { avgMs: number | null; medianMs: number | null; n: number }; image: { avgMs: number | null; medianMs: number | null; n: number } };
  /** 같은 계정 · 같은 프로젝트가 실패 · 끊김 · 취소 뒤 한 시간 안에 다시 시작한 비율 (v2 내보내기만, 실패한 것 중) — Try again 기록이 따로 없어 이렇게 어림한다 */
  retry: { stopped: number; retried: number };
  conversions: { total: number; ready: number; failed: number; cancelled: number; waiting: number; converting: number; avgMs: number | null };
  /** 이번 달(UTC): 무료 한도를 다 쓴 계정 수 (살아 있는 혜택이 없는 계정만). 한도에 막힌 횟수는 기록하지 않는다 */
  freeLimit: { month: string; videos: { limit: number; accounts: number }; images: { limit: number; accounts: number } };
  storage: { bytes: number; files: number; top: { handle: string | null; bytes: number; files: number; projects: number }[] };
  projects: { total: number; draft: number; ready: number; archived: number; created: number; owners: number };
};

export async function opsMediaUsage(days: UsageDays, now = new Date()): Promise<OpsUsage> {
  const to = dayKey(now); const from = dayKey(new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * 86_400_000));
  const inPeriod = (col: SQL) => sql`${col} >= ${`${from}T00:00:00Z`}::timestamptz`;
  const month = `${to.slice(0, 7)}-01`;
  const [perDay, [jobs], errors, render, [retry], [conv], limits, [store], top, [proj]] = await Promise.all([
    db.execute(sql`select to_char(d, 'YYYY-MM-DD') as day, count(j.id)::int as jobs, count(j.id) filter (where j.status = 'ready')::int as ready, count(j.id) filter (where j.status = 'failed')::int as failed
      from generate_series(${from}::date, ${to}::date, interval '1 day') d left join media_jobs j on j.created_at >= d and j.created_at < d + interval '1 day'
      group by d order by d`) as unknown as Promise<{ day: string; jobs: number; ready: number; failed: number }[]>,
    db.execute(sql`select count(*)::int as total, count(*) filter (where status = 'ready')::int as ready, count(*) filter (where status = 'failed')::int as failed,
      count(*) filter (where status = 'cancelled')::int as cancelled, count(*) filter (where status = 'interrupted')::int as interrupted,
      count(*) filter (where status = 'rendering' and heartbeat_at > now() - ${STALE()})::int as rendering, count(*) filter (where status = 'rendering' and heartbeat_at <= now() - ${STALE()})::int as stuck,
      count(*) filter (where kind = 'video')::int as video, count(*) filter (where kind = 'image')::int as image
      from media_jobs where ${inPeriod(sql`created_at`)}`) as unknown as Promise<OpsUsage['jobs'][]>,
    db.execute(sql`select error, count(*)::int as n from media_jobs where status = 'failed' and ${inPeriod(sql`created_at`)} group by error`) as unknown as Promise<{ error: string | null; n: number }[]>,
    db.execute(sql`select kind, count(*)::int as n, avg(extract(epoch from finished_at - created_at) * 1000)::float as avg_ms,
      percentile_cont(0.5) within group (order by extract(epoch from finished_at - created_at) * 1000)::float as median_ms
      from media_jobs where status = 'ready' and finished_at is not null and ${inPeriod(sql`created_at`)} group by kind`) as unknown as Promise<{ kind: string; n: number; avg_ms: number | null; median_ms: number | null }[]>,
    db.execute(sql`select count(*)::int as stopped, count(*) filter (where exists (select 1 from media_jobs n where n.user_id = j.user_id and n.media_project_id = j.media_project_id
        and n.created_at > j.created_at and n.created_at <= coalesce(j.finished_at, j.created_at) + interval '1 hour'))::int as retried
      from media_jobs j where j.media_project_id is not null and j.status in ('failed', 'interrupted', 'cancelled') and ${inPeriod(sql`j.created_at`)}`) as unknown as Promise<OpsUsage['retry'][]>,
    db.execute(sql`select count(*)::int as total, count(*) filter (where rv.status = 'ready')::int as ready, count(*) filter (where rv.status = 'failed' and coalesce(rv.failure->>'step', '') <> 'cancelled')::int as failed,
      count(*) filter (where rv.status = 'failed' and rv.failure->>'step' = 'cancelled')::int as cancelled, count(*) filter (where rv.status = 'uploaded')::int as waiting,
      count(*) filter (where rv.status = 'converting')::int as converting,
      avg(extract(epoch from (rv.progress->>'at')::timestamptz - rv.created_at) * 1000) filter (where rv.status = 'ready' and jsonb_exists(rv.progress, 'at'))::float as avg_ms
      from revisions rv join projects w on w.id = rv.project_id and w.origin = ${MEDIA_LAB_ORIGIN} where ${inPeriod(sql`rv.created_at`)}`) as unknown as Promise<(Omit<OpsUsage['conversions'], 'avgMs'> & { avg_ms: number | null })[]>,
    db.execute(sql`select j.kind, count(*)::int as accounts from (
        select user_id, kind, count(*) as n from media_jobs where created_at >= ${`${month}T00:00:00Z`}::timestamptz and (status = 'ready' or (status = 'rendering' and heartbeat_at > now() - ${STALE()}))
        group by user_id, kind) j
      where j.n >= case when j.kind = 'video' then ${FREE_LIMITS.media_video_monthly.limit}::int else ${FREE_LIMITS.media_image_monthly.limit}::int end
        and not exists (select 1 from entitlements e where e.user_id = j.user_id and e.kind = case when j.kind = 'video' then 'media_video_monthly' else 'media_image_monthly' end
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()) and e."limit" is not null)
      group by j.kind`) as unknown as Promise<{ kind: string; accounts: number }[]>,
    // 같은 파일(사진 · 영상 · 음원은 media, 모델은 버전)을 여러 프로젝트가 써도 한 번만 센다
    db.execute(sql`select coalesce(sum(bytes), 0)::bigint as bytes, count(*)::int as files from (
        select distinct on (mp.owner_id, coalesce(a.media_id::text, a.revision_id::text, a.id::text)) a.bytes from media_project_assets a join media_projects mp on mp.id = a.project_id) f`) as unknown as Promise<{ bytes: string; files: number }[]>,
    db.execute(sql`select pf.handle, f.bytes, f.files, (select count(*)::int from media_projects x where x.owner_id = f.owner_id) as projects from (
        select owner_id, coalesce(sum(bytes), 0)::bigint as bytes, count(*)::int as files from (
          select distinct on (mp.owner_id, coalesce(a.media_id::text, a.revision_id::text, a.id::text)) mp.owner_id, a.bytes from media_project_assets a join media_projects mp on mp.id = a.project_id) d
        group by owner_id order by 2 desc limit 10) f left join profiles pf on pf.user_id = f.owner_id order by f.bytes desc`) as unknown as Promise<{ handle: string | null; bytes: string; files: number; projects: number }[]>,
    db.execute(sql`select count(*)::int as total, count(*) filter (where status = 'draft')::int as draft, count(*) filter (where status = 'ready')::int as ready,
      count(*) filter (where status = 'archived')::int as archived, count(*) filter (where ${inPeriod(sql`created_at`)})::int as created, count(distinct owner_id)::int as owners
      from media_projects`) as unknown as Promise<OpsUsage['projects'][]>,
  ]);
  const byCode = new Map<OpsErrorCode, number>();
  for (const e of errors) { const c = jobCode('failed', e.error)!; byCode.set(c, (byCode.get(c) ?? 0) + e.n); }
  const r = (k: string) => { const x = render.find((v) => v.kind === k); return { avgMs: x?.avg_ms == null ? null : Math.round(x.avg_ms), medianMs: x?.median_ms == null ? null : Math.round(x.median_ms), n: x?.n ?? 0 }; };
  const { avg_ms, ...c } = conv!;
  return {
    days, from, to, perDay, jobs: jobs!,
    failures: [...byCode].map(([code, n]) => ({ code, n })).sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
    render: { video: r('video'), image: r('image') }, retry: retry!,
    conversions: { ...c, avgMs: avg_ms == null ? null : Math.round(avg_ms) },
    freeLimit: { month: month.slice(0, 7),
      videos: { limit: FREE_LIMITS.media_video_monthly.limit, accounts: limits.find((x) => x.kind === 'video')?.accounts ?? 0 },
      images: { limit: FREE_LIMITS.media_image_monthly.limit, accounts: limits.find((x) => x.kind === 'image')?.accounts ?? 0 } },
    storage: { bytes: Number(store!.bytes), files: store!.files, top: top.map((t) => ({ handle: t.handle, bytes: Number(t.bytes), files: t.files, projects: t.projects })) },
    projects: proj!,
  };
}

// ── staff 조치
export type OpsActionResult = { ok: true; changed: boolean; status: string } | { error: string; code: 'not_found' | 'finished' | 'not_converting' };
const JOB_GONE: OpsActionResult = { error: 'That job wasn’t found.', code: 'not_found' };

/** rendering → cancelled | interrupted. 이미 그 상태면 그대로 성공, 다른 끝난 상태면 건드리지 않는다. 바뀌었으면 audit_log에 한 줄 */
async function stopJob(staffId: string, jobId: unknown, to: 'cancelled' | 'interrupted'): Promise<OpsActionResult> {
  if (!isUuid(jobId)) return JOB_GONE;
  return db.transaction(async (tx) => {
    const [r] = await tx.execute(sql`update media_jobs set status = ${to}, finished_at = now() where id = ${jobId} and status = 'rendering'
      returning user_id, kind, progress, heartbeat_at <= now() - ${STALE()} as stuck`) as unknown as { user_id: string; kind: string; progress: number; stuck: boolean }[];
    if (r) {
      await audit(staffId, to === 'cancelled' ? 'media.job.cancel' : 'media.job.interrupt', 'media_job', jobId, { user: r.user_id, kind: r.kind, progress: r.progress, stuck: r.stuck }, tx);
      return { ok: true as const, changed: true, status: to };
    }
    const [had] = await tx.execute(sql`select status from media_jobs where id = ${jobId}`) as unknown as { status: MediaJobStatus }[];
    if (!had) return JOB_GONE;
    if (had.status === to) return { ok: true as const, changed: false, status: to };
    return { error: 'This job already finished, so it can’t be changed.', code: 'finished' as const };
  });
}
/** 만드는 중인 작업을 멈춘다 (취소 — 이번 달에 세지 않는다). 그 브라우저는 다음 소식에서 "더 이상 만들지 않는다"를 받고 멈춘다 */
export const staffCancelJob = (staffId: string, jobId: unknown) => stopJob(staffId, jobId, 'cancelled');
/** 소식이 끊긴(stuck) 작업을 끊김으로 (세지 않는다 — 탭이 닫힌 것과 같다) */
export const staffInterruptJob = (staffId: string, jobId: unknown) => stopJob(staffId, jobId, 'interrupted');

/**
 * Media Lab에서 올린 모델의 변환을 멈춘다 (lib/conversions cancelConversion — 기다리는 큐 줄은 failed, 도는 워커는 다음 진행 확인에서 변환기를 멈추고 패키지를 남기지 않는다).
 * Media Lab 숨은 작품의 버전만 — Studio 작품의 버전은 Ops › Media에서 건드리지 않는다
 */
export async function staffCancelConversion(staffId: string, revisionId: unknown): Promise<OpsActionResult> {
  const gone: OpsActionResult = { error: 'That upload wasn’t found.', code: 'not_found' };
  if (!isUuid(revisionId)) return gone;
  const [rv] = await db.execute(sql`select rv.project_id, rv.number, rv.status::text as status, w.owner_id from revisions rv join projects w on w.id = rv.project_id and w.origin = ${MEDIA_LAB_ORIGIN}
    where rv.id = ${revisionId}`) as unknown as { project_id: string; number: number; status: string; owner_id: string }[];
  if (!rv) return gone;
  const r = await cancelConversion(rv.project_id, rv.number);
  if (!r.ok) return r.status === 404 ? gone : { error: 'This upload isn’t converting any more, so there is nothing to cancel.', code: 'not_converting' };
  if (r.changed) await audit(staffId, 'media.conversion.cancel', 'revision', revisionId, { user: rv.owner_id, was: rv.status === 'uploaded' ? 'waiting' : 'converting' });
  return { ok: true, changed: r.changed, status: 'cancelled' };
}
