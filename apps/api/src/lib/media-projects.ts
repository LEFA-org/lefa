// Media Lab v2 프로젝트 (slice 1 · ML-002 · ML-004 · ML-005 · ML-028 · D4 MLS01 ~ MLS04): 만들기 · 목록 · 열기 · 이름 바꾸기 · 복제 · 지우기 · 작품 연결.
// 규칙
//  - 주인만 본다. 남의 프로젝트는 없는 것과 같다(null · NOT_FOUND) — 있는지도 드러내지 않는다. 프로젝트는 늘 비공개(visibility 'private')
//  - 작품에서 시작하거나 연결할 수 있는 것은 내 작품뿐 (공개된 남의 작품도 안 된다). 작품 · 그 파일은 바꾸지 않는다 — 모델은 버전을 고정해 가리키고, 사진은 media를 가리킨다
//  - 수정(이름 · 연결)은 기대한 revision이 맞을 때만. 다르면 REVISION_CONFLICT와 지금 revision을 돌려준다 (덮어쓰지 않는다)
//  - 이 프로젝트로 만드는 중인 작업(media_jobs.rendering)이 있으면 지우지 않는다 (BUSY)
//  - 사진 · 동영상은 기존 업로드(lib/media: 파일 머리로 형식 확인, 크기 한도, 위치 정보 지우기)를 그대로 쓴다. 음원은 lib/media saveAudio (확장자 · MIME · 머리, 프로젝트당 AUDIO_PER_PROJECT개)
//  - 모델 파일(.io · .ldr · .mpd)은 숨은 비공개 초안 작품(projects.origin 'media_lab')의 첫 버전으로 올린다 — 버전은 작품에 속하고, 변환 · 패키지 · 권한은
//    Studio 업로드(lib/revision-upload)와 같은 길을 쓴다. 그 작품은 Studio · 공개 목록 · Litor 어디에도 나오지 않고 공개할 수 없다. 그것을 쓰는 마지막 프로젝트를 지우면 함께 지운다
import { creatorSpaceOn } from './creator-space';
import { inJournal, inStory } from './media-derive';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, mediaProjectAssets, mediaProjects, projects, type MediaProjectEntry, type RevisionUnmatched } from '@lefa/db';
import { isUuid } from './analytics-events';
import { recordMedia } from './media-events';
import { contentError } from './content-filter';
import { db } from './db';
import { LIMITS, rateLimited, SLOW_DOWN } from './limits';
import { saveAudio, saveMedia } from './media';
import { appliedOf, brandLogoName, getBrand } from './media-brands';
import { MEDIA_CONFIG, sampleCredit } from './media-config';
import { activeJob, sampleWorks, type ActiveJob } from './media-jobs';
import { isHevcCodec, phoneFormatRefusal } from './media-physical-config';
import { ASSETS_FULL, ASSETS_PER_PROJECT, AUDIO_FULL, AUDIO_PER_PROJECT, PHOTOS_MAX, PROJECTS_FULL, PROJECTS_MAX, UPLOADS_CONVERTING_MAX, cleanCreate, cleanTitle, copyTitle, fillParams, isAudioFile, isProjectMode, isProjectSort, modelContentError, modelFileError, modelTitle, startMode, templateOf, isProjectKind, uploadKindOf, type CreateInput, type MediaProjectAspect, type MediaProjectKind, type MediaProjectMode, type MediaProjectSource, type MediaProjectStatus, type ProjectSort, type UploadKind } from './media-project-config';
import { assetInUse, forgetAsset, isDay, templateUsable, type ProjectSnapshot } from './media-scene';
import { mediaAssemblyV1On, mediaTemplatesV3On, mediaV2On } from './media-v2';
import { ENTRY_PHOTOS_GONE, ENTRY_PRESETS, cleanEntry, cleanMediaIds } from './media-entry-config';
import { validAppliedBrand, type AppliedBrand } from './media-scene/brand-data';
import { parseAudioBeats, type AudioBeats } from './media-scene/beats';
import { withWorkLink } from './media-scene/ending';
import { uniqueSlug } from './projects';
import { createRevision, uploadBlocked } from './revision-upload';
import { mediaUrl, remove } from './storage';
import { MEDIA_LAB_ORIGIN, studioWork } from './visibility';
import { BUILDLOG_MAX, buildLogAsset, buildLogPhotos, chooseBuildLog, type BuildLogList, type BuildLogPhoto } from './media-buildlog';

export type ProjectErrorCode = 'NOT_FOUND' | 'BAD_INPUT' | 'REVISION_CONFLICT' | 'BUSY' | 'INVALID_FORMAT' | 'LIMIT' | 'RATE_LIMITED' | 'IN_USE';
export type ProjectError = { error: string; code: ProjectErrorCode; revision?: number };
export type ProjectResult<T extends object = object> = ({ ok: true } & T) | ProjectError;

const NOT_FOUND: ProjectError = { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
/** 프로젝트 수 한도 (PROJECTS_MAX). 문장의 {n}은 화면이 채운다 */
export const PROJECTS_LIMIT: ProjectError = { error: PROJECTS_FULL, code: 'LIMIT' };
/** 한도에 닿았는지. 트랜잭션 안에서 부르면 같은 사람의 만들기 · 복제를 한 번에 하나씩 세운다 (동시에 와도 한도를 넘지 않게) */
export async function projectsFull(userId: string, x: Exec, lock = false) {
  if (lock) await x.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`media-projects:${userId}`}, 0))`);
  const [r] = await x.execute(sql`select count(*)::int as n from media_projects where owner_id = ${userId}`) as unknown as { n: number }[];
  return (r?.n ?? 0) >= PROJECTS_MAX;
}
const STALE = () => sql`make_interval(secs => ${MEDIA_CONFIG.staleAfterMs / 1000})`;
type Row = Record<string, unknown>;
type Exec = Pick<typeof db, 'execute'>;
const iso = (v: unknown) => new Date(v as string).toISOString();
const url = (k: unknown) => (k ? mediaUrl(k as string) : null);

// ── 모델 버전 상태: 준비됨 · 변환 중 · 실패 · (버전이 지워져) 없음
export type ModelState = 'ready' | 'converting' | 'failed' | 'missing';
const READY = (r: string) => sql`(${sql.raw(r)}.status = 'ready' and ${sql.raw(r)}.package_key is not null and coalesce((${sql.raw(r)}.capabilities->>'view3d')::boolean, true))`;
const modelState = (status: unknown, ready: unknown): ModelState =>
  status == null ? 'missing' : ready ? 'ready' : status === 'failed' || status === 'ready' ? 'failed' : 'converting';

// ── 목록 (MLS01)
export type ProjectCard = {
  id: string; title: string; status: MediaProjectStatus; aspect: MediaProjectAspect; durationS: number; template: string; source: MediaProjectSource;
  /** 여는 편집기 (null = 예전 프로젝트 — projectMode가 템플릿 규칙으로) */
  mode: MediaProjectMode | null;
  /** 이미지(정지 한 컷) · 영상. 목록 카드의 길이 표시와 편집기가 이것으로 갈린다 */
  kind: MediaProjectKind;
  /** 연결한 작품 (내 것만). currentRevisionId = 그 작품의 지금 버전 (고정한 버전과 다를 수 있다) */
  work: { id: string; title: string; currentRevisionId: string | null } | null; cover: string | null; updatedAt: string; createdAt: string; revision: number;
  /** 이 프로젝트로 지금 만드는 중인 것 */
  running: { jobId: string; progress: number } | null;
  /** 3D 모델이 있는지 (사진으로 시작해 나중에 모델을 더했을 수도 있다) · 그 모델이 Media Lab에서 올린 파일인지 (지우면 함께 지워진다) */
  hasModel: boolean; uploadedModel: boolean;
  /** 작품에서 들어온 길 (Studio IA v2 — 목적 · 어느 탭에서). 작품에서 시작하지 않았으면 null */
  entry: MediaProjectEntry | null;
  /** 샘플 모델로 만든 작업 (내 작품과 구분해 표시한다) */
  sample: boolean;
};
/** 표지: 프로젝트의 첫 사진(로고는 빼고) → 첫 동영상의 포스터 → 고정한 모델이 있는 작품의 표지(내 작품이면 지금 표지, 샘플이면 공개 표지) */
const COVER = sql`coalesce(
  (select m.storage_key from media_project_assets a join media m on m.id = a.media_id where a.project_id = mp.id and a.kind = 'image' and a.status = 'ready' and coalesce(a.meta->>'role', '') <> 'logo' order by a.position limit 1),
  (select pm.storage_key from media_project_assets a join media m on m.id = a.media_id join media pm on pm.id = m.poster_media_id where a.project_id = mp.id and a.kind = 'video' and a.status = 'ready' order by a.position limit 1),
  (select cm.storage_key from revisions rv join projects w on w.id = rv.project_id
    join media cm on cm.id = case when w.owner_id = mp.owner_id then w.cover_media_id else w.published_cover_media_id end where rv.id = mp.model_revision_id))`;
const RUNNING = sql`(select json_build_object('jobId', j.id, 'progress', j.progress) from media_jobs j
  where j.media_project_id = mp.id and j.status = 'rendering' and j.heartbeat_at > now() - ${STALE()} order by j.created_at desc limit 1)`;
const UPLOADED = sql`exists (select 1 from media_project_assets a where a.project_id = mp.id and a.kind = 'model' and a.meta->>'from' = 'upload')`;
const SAMPLE = sql`exists (select 1 from media_project_assets a where a.project_id = mp.id and a.kind = 'model' and coalesce((a.meta->>'sample')::boolean, false))`;
const CARD_SELECT = sql`select mp.*, w.title as work_title, w.current_revision_id as work_current, ${COVER} as cover, ${RUNNING} as running, ${UPLOADED} as uploaded_model, ${SAMPLE} as is_sample
  from media_projects mp left join projects w on w.id = mp.work_id and w.owner_id = mp.owner_id`;
const toCard = (r: Row): ProjectCard => ({
  id: r.id as string, title: r.title as string, status: r.status as MediaProjectStatus, aspect: r.aspect as MediaProjectAspect, durationS: r.duration_s as number,
  template: r.template as string, source: r.source_kind as MediaProjectSource, mode: isProjectMode(r.mode) ? r.mode : null, kind: isProjectKind(r.kind) ? r.kind : 'video',
  work: r.work_id && r.work_title ? { id: r.work_id as string, title: r.work_title as string, currentRevisionId: (r.work_current as string | null) ?? null } : null,
  cover: url(r.cover), updatedAt: iso(r.updated_at), createdAt: iso(r.created_at), revision: r.revision as number, running: (r.running as ProjectCard['running']) ?? null,
  hasModel: !!r.model_revision_id, uploadedModel: !!r.uploaded_model, entry: (r.entry as MediaProjectEntry | null) ?? null, sample: r.source_kind === 'sample' || !!r.is_sample,
});

/** work: 그 작품에 이어진 프로젝트만 (Studio IA v2 S6 /studio/media?work=). 남의 작품인지는 부르는 쪽이 ownedWork로 먼저 본다 — 여기서도 내 프로젝트만 읽는다 */
export type ListOptions = { q?: unknown; sort?: unknown; status?: unknown; work?: unknown };
const ORDER: Record<ProjectSort, ReturnType<typeof sql>> = { edited: sql`mp.updated_at desc`, created: sql`mp.created_at desc`, name: sql`lower(mp.title) asc, mp.created_at desc` };

export async function listProjects(userId: string, o: ListOptions = {}): Promise<{ projects: ProjectCard[]; total: number; active: ActiveJob | null }> {
  const active = await activeJob(userId); // 끊긴 작업을 정리하고, 지금 만드는 것
  const q = typeof o.q === 'string' ? o.q.trim().slice(0, 80) : '';
  const status = o.status === 'draft' || o.status === 'ready' || o.status === 'archived' ? o.status : null;
  const sort: ProjectSort = isProjectSort(o.sort) ? o.sort : 'edited';
  const work = isUuid(o.work) ? o.work : null;
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const [rows, [n]] = await Promise.all([
    db.execute(sql`${CARD_SELECT} where mp.owner_id = ${userId} ${q ? sql`and mp.title ilike ${like}` : sql``} ${status ? sql`and mp.status = ${status}` : sql``} ${work ? sql`and mp.work_id = ${work}` : sql``}
      order by ${ORDER[sort]} limit ${PROJECTS_MAX}`) as unknown as Promise<Row[]>,
    db.execute(sql`select count(*)::int as n from media_projects where owner_id = ${userId}`) as unknown as Promise<{ n: number }[]>,
  ]);
  return { projects: rows.map(toCard), total: n?.n ?? 0, active };
}

/** 내 작품 하나의 id · 이름 (Studio에 보이는 것만). 남의 작품 · 없는 것 · 모양이 틀린 id는 null — 이름을 돌려주지 않는다 */
export async function ownedWork(userId: string, workId: unknown): Promise<{ id: string; title: string } | null> {
  if (!isUuid(workId)) return null;
  const [w] = await db.execute(sql`select pr.id, pr.title from projects pr where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as { id: string; title: string }[];
  return w ?? null;
}

/** 목록의 작품 필터에 고를 수 있는 것: 내 프로젝트가 이어진 내 작품 (이름순) */
export async function linkedWorks(userId: string): Promise<{ id: string; title: string }[]> {
  return await db.execute(sql`select distinct w.id, w.title, lower(w.title) as k from media_projects mp join projects w on w.id = mp.work_id and w.owner_id = mp.owner_id
    where mp.owner_id = ${userId} and ${studioWork('w')} order by k limit 200`).then((rs) => (rs as unknown as { id: string; title: string }[]).map(({ id, title }) => ({ id, title })));
}

/**
 * 고른 작품 사진 (Studio IA v2 S6 · 진입 주소의 media= · createMediaProject의 mediaIds): 그 작품(내 것) 갤러리에 있는 사진 · 동영상만, 받은 순서대로.
 * 남의 것 · 갤러리에 없는 것 · 렌더 같은 다른 종류는 조용히 뺀다
 */
export async function workPhotos(userId: string, workId: string, ids: string[], x: Exec = db): Promise<{ id: string; kind: 'image' | 'video'; bytes: number; url: string | null }[]> {
  if (!ids.length || !isUuid(workId)) return [];
  // 제작 일지(CREATOR_SPACE_ENABLED)의 파일은 갤러리에 없어도 고를 수 있다 — 그 작품(내 것)의 일지에 있는 내 파일만
  const journal = creatorSpaceOn() ? sql`or (m.owner_id = ${userId} and exists (select 1 from journal_entries je where je.project_id = pr.id and m.id = any(je.media_ids)))` : sql``;
  const rows = await x.execute(sql`select m.id, m.kind::text as kind, m.bytes, m.storage_key from media m join projects pr on pr.id = ${workId}
    where pr.owner_id = ${userId} and m.kind in ('image', 'video') and m.id in (${sql.join(ids.map((v) => sql`${v}`), sql`, `)})
    and (exists (select 1 from project_media pm where pm.project_id = pr.id and pm.media_id = m.id) ${journal})`) as unknown as Row[];
  const by = new Map(rows.map((r) => [r.id as string, r]));
  return ids.flatMap((id) => { const r = by.get(id); return r ? [{ id, kind: r.kind as 'image' | 'video', bytes: r.bytes as number, url: url(r.storage_key) }] : []; });
}

/**
 * 작품 화면의 "이 작품의 편집 작업" 줄 (Studio IA v2): 내 작품에 이어진 내 Media Lab 프로젝트를 최근 고친 순으로 n개 + 들어온 길(entry).
 * 작품 화면은 Media Lab에 기대지 않는다 — v2가 꺼져 있으면 media_projects를 읽지 않고 빈 목록
 */
export async function workMediaProjects(userId: string, workId: string, n = 3, o: { archived?: boolean } = {}): Promise<(ProjectCard & { mediaIds: string[]; total: number })[]> {
  if (!mediaV2On() || !isUuid(workId)) return [];
  // mediaIds: 그 작업이 담은 사진 · 동영상 (작품 화면이 "이 사진에 이미 작업이 있는지" 본다), total: 줄 수와 상관없이 이어진 작업 수 (카드 제목의 · {n})
  const rows = await db.execute(sql`select c.*, coalesce((select array_agg(a.media_id::text) from media_project_assets a where a.project_id = c.id and a.media_id is not null), '{}') as media_ids, count(*) over () as total
    from (${CARD_SELECT} where mp.owner_id = ${userId} and mp.work_id = ${workId} ${o.archived === false ? sql`and mp.status <> 'archived'` : sql``}) c
    order by c.updated_at desc limit ${Math.max(1, Math.min(n, 10))}`) as unknown as Row[];
  return rows.map((r) => ({ ...toCard(r), mediaIds: (r.media_ids as string[] | null) ?? [], total: Number(r.total ?? 0) }));
}

/**
 * 작품 화면의 "이미 편집 작업이 있어요" 물음 (Studio IA v2): 사진마다 그 사진을 담은 내 작품의 작업 중 가장 최근에 고친 하나.
 * 줄에 보이는 몇 개와 상관없이 이어진 작업 전체에서 찾는다 (보관한 것은 뺀다). v2가 꺼져 있으면 빈 객체
 */
export async function workJobsByPhoto(userId: string, workId: string): Promise<Record<string, Pick<ProjectCard, 'id' | 'title' | 'cover' | 'updatedAt'>>> {
  if (!mediaV2On() || !isUuid(workId)) return {};
  const rows = await db.execute(sql`select distinct on (a.media_id) a.media_id::text as photo_id, c.*
    from media_project_assets a join (${CARD_SELECT} where mp.owner_id = ${userId} and mp.work_id = ${workId} and mp.status <> 'archived') c on c.id = a.project_id
    where a.media_id is not null order by a.media_id, c.updated_at desc`) as unknown as Row[];
  return Object.fromEntries(rows.map((r) => { const c = toCard(r); return [r.photo_id as string, { id: c.id, title: c.title, cover: c.cover, updatedAt: c.updatedAt }]; }));
}

// ── 한 프로젝트 (MLS04 개요 · MLS03 파일 확인)
export type ProjectAsset = {
  id: string; kind: 'model' | 'image' | 'video' | 'audio'; name: string; bytes: number | null; status: 'pending' | 'ready' | 'failed';
  url: string | null; durationS: number | null; error: string | null; fromWork: boolean;
  /** Build Log 글에서 가져온 사진 (실물 창작자 P1 — 같은 media를 가리키고 날짜는 글 날짜 YYYY-MM-DD). 아니면 false · null */
  fromBuildlog?: boolean; date?: string | null;
  /** 영상의 첫 화면 그림 (올릴 때 브라우저가 그린 것, 없으면 null) · 크기 · 코덱(파일 머리에서 읽은 것 — 모르면 null) */
  poster?: string | null; width?: number | null; height?: number | null; codec?: string | null;
  /** 'logo' = 이 프로젝트의 로고 (사진 하나) */
  role?: 'logo' | null;
  /** 음원: 브라우저가 찾은 비트 (ML-109, meta.beats — lib/media-beats). 없거나 모양이 틀리면 null */
  beats?: AudioBeats | null;
};
export type ProjectModel = {
  revisionId: string | null; version: number | null; title: string; state: ModelState; pct: number | null; parts: number | null;
  /** 그려지지 않는 부품 (변환 결과에 그 정보가 있을 때만, 없으면 null — 0으로 보지 않는다) */
  unmatched: { undrawn: number; ids: string[]; skipped: { designation: string; count: number }[] } | null;
  /** 조립 단계가 있는지 (변환 결과가 알려 줄 때만, 모르면 null) */
  steps: boolean | null; failure: string | null; sample: boolean;
  /**
   * 올릴 때 원본 LDraw에서 센 실제 단계 (편집기 D5 — 변환을 기다리지 않고 갤러리가 Assembly Preview를 잠그거나 연다, media-scene/source-steps).
   * .io 등 읽을 수 없는 형식 · 예전 버전이면 null. 판단은 buildStepsOf(model) — 변환이 알려 준 steps가 먼저
   */
  stepsEarly?: boolean | null;
  /** 그때 센 단계 수 (갤러리의 "This file has 1 step.") — 모르면 null */
  stepCountEarly?: number | null;
  /** 샘플 모델의 원작자 표기 (MEDIA_CONFIG.sample.credits, 모델 이름 = 샘플 작품 제목) — 내보낸 파일에 늘 들어간다. 샘플이 아니면 null */
  credit: string | null;
  /** 이 모델은 장면에 쓰이지 않고 원작자 표기만 이어 간다 (샘플 복사본을 찍어 사진으로 시작한 이미지 — photo-image-project) */
  creditOnly?: boolean;
  /** Media Lab에서 올린 파일인지 (숨은 작품의 버전) — 확인 화면의 "Try another file" */
  uploaded: boolean;
  /** 변환 중일 때 지금 단계: waiting = 아직 변환기를 기다린다 (워커가 바쁘다). 아니면 null */
  stage: 'waiting' | 'parse' | 'convert' | 'map' | 'preview' | 'publish' | null;
  /** 버전을 올린 때 (오래 걸리는지 보려고) · 올린 파일 이름 · 실패한 단계 */
  since: string | null; fileName: string | null; failureStep: string | null;
};
export type ProjectExport = { id: string; kind: 'image' | 'video'; format: string; aspect: string; status: string; progress: number; width: number | null; height: number | null; bytes: number | null; createdAt: string };
/** brand: 새 프로젝트에서 고른 브랜드 프리셋 (그때의 값 — 처음 모습이 입힌다). 고르지 않았으면 null */
export type ProjectDetail = ProjectCard & { visibility: 'private'; model: ProjectModel | null; assets: ProjectAsset[]; exports: ProjectExport[]; brand?: AppliedBrand | null };

export async function getProject(userId: string, id: unknown, x: Exec = db): Promise<ProjectDetail | null> {
  if (!isUuid(id)) return null;
  const [r] = await x.execute(sql`${CARD_SELECT} where mp.id = ${id} and mp.owner_id = ${userId}`) as unknown as Row[];
  if (!r) return null;
  const [assets, [m], exports] = await Promise.all([
    x.execute(sql`select a.*, m.storage_key, m.duration_s as media_duration, m.width as media_width, m.height as media_height, pm.storage_key as poster_key
      from media_project_assets a left join media m on m.id = a.media_id left join media pm on pm.id = m.poster_media_id
      where a.project_id = ${id} and a.kind <> 'model' order by a.position, a.created_at`) as unknown as Promise<Row[]>,
    r.model_revision_id || r.source_kind === 'work' || r.source_kind === 'sample' || r.source_kind === 'upload'
      ? x.execute(sql`select a.name, rv.id as revision_id, rv.number, rv.status::text as status, ${READY('rv')} as ready, (rv.progress->>'pct')::int as pct, rv.progress->>'stage' as stage, rv.part_count,
          rv.unmatched, rv.capabilities, rv.failure, coalesce((a.meta->>'sample')::boolean, false) as sample, coalesce((a.meta->>'creditOnly')::boolean, false) as credit_only, a.meta->>'from' as origin, rv.created_at as since, rv.source_file_name
          from media_project_assets a left join revisions rv on rv.id = a.revision_id where a.project_id = ${id} and a.kind = 'model' order by a.position limit 1`) as unknown as Promise<Row[]>
      : Promise.resolve([] as Row[]),
    x.execute(sql`select id, kind, format, aspect, status, progress, width, height, bytes, created_at from media_jobs where media_project_id = ${id} and user_id = ${userId} and not coalesce((settings->>'removed')::boolean, false)
      order by created_at desc limit 30`) as unknown as Promise<Row[]>,
  ]);
  const un = m?.unmatched as RevisionUnmatched | null | undefined; const caps = m?.capabilities as { steps?: boolean; stepsEarly?: boolean; stepCountEarly?: number } | null | undefined;
  const state = m ? modelState(m.status, m.ready) : null;
  return {
    ...toCard(r), visibility: 'private', brand: validAppliedBrand(r.brand) ? r.brand : null,
    model: m ? {
      revisionId: (m.revision_id as string | null) ?? null, version: (m.number as number | null) ?? null, title: m.name as string, state: state!,
      pct: state === 'converting' ? ((m.pct as number | null) ?? 0) : null, parts: state === 'ready' ? ((m.part_count as number | null) ?? null) : null,
      unmatched: state === 'ready' && un ? { undrawn: un.undrawn ?? 0, ids: (un.undrawnIds ?? []).slice(0, 12), skipped: (un.skipped ?? []).slice(0, 12) } : null,
      steps: state === 'ready' && typeof caps?.steps === 'boolean' ? caps.steps : null,
      stepsEarly: typeof caps?.stepsEarly === 'boolean' ? caps.stepsEarly : null,
      stepCountEarly: typeof caps?.stepCountEarly === 'number' ? caps.stepCountEarly : null,
      failure: state === 'failed' ? ((m.failure as { message?: string } | null)?.message ?? null) : null, sample: !!m.sample,
      credit: m.sample ? sampleCredit(m.name as string) : null, ...(m.credit_only ? { creditOnly: true } : {}),
      uploaded: m.origin === 'upload',
      stage: state !== 'converting' ? null : m.status === 'uploaded' ? 'waiting' : ((m.stage as ProjectModel['stage']) ?? 'parse'),
      since: m.since ? iso(m.since) : null, fileName: (m.source_file_name as string | null) ?? null,
      failureStep: state === 'failed' ? ((m.failure as { step?: string } | null)?.step ?? null) : null,
    } : null,
    // 원본 파일이 지워진 자산(media_id가 비었다)은 ready가 아니다 — 바꿔 넣기 전에는 다시 내보내지 못한다
    assets: assets.map((a) => ({ gone: a.status === 'ready' && !a.storage_key, ...a }) as Row).map((a) => ({
      id: a.id as string, kind: a.kind as ProjectAsset['kind'], name: a.name as string, bytes: (a.bytes as number | null) ?? null, status: (a.gone ? 'failed' : a.status) as ProjectAsset['status'],
      url: a.status === 'ready' ? url(a.storage_key) : null, durationS: (a.media_duration as number | null) ?? null,
      error: a.gone ? 'A file in this project is missing. Fix it, then export.' : ((a.meta as Record<string, unknown>)?.error as string | undefined) ?? null, fromWork: (a.meta as Record<string, unknown>)?.from === 'work' || (a.meta as Record<string, unknown>)?.from === 'buildlog',
      ...((a.meta as Record<string, unknown>)?.from === 'buildlog' ? { fromBuildlog: true, date: isDay((a.meta as Record<string, unknown>).date) ? (a.meta as Record<string, string>).date! : null } : {}),
      poster: a.status === 'ready' ? url(a.poster_key) : null, width: (a.media_width as number | null) ?? null, height: (a.media_height as number | null) ?? null,
      codec: ((a.meta as Record<string, unknown>)?.codec as string | undefined) ?? null, role: (a.meta as Record<string, unknown>)?.role === 'logo' ? 'logo' : null,
      ...(a.kind === 'audio' ? { beats: parseAudioBeats((a.meta as Record<string, unknown>)?.beats) } : {}),
    })),
    exports: exports.map((e) => ({ id: e.id as string, kind: e.kind as 'image' | 'video', format: e.format as string, aspect: e.aspect as string, status: e.status as string, progress: e.progress as number,
      width: (e.width as number | null) ?? null, height: (e.height as number | null) ?? null, bytes: (e.bytes as number | null) ?? null, createdAt: iso(e.created_at) })),
  };
}

// ── 작품 삭제 전 (PRD v3.1 4절): 연결된 Media Lab 작업과 공개 결과
export type WorkDeleteLinks = { projects: { id: string; title: string; kind: 'image' | 'video'; status: MediaProjectStatus; updatedAt: string }[]; publicResults: number };
/** projects: 이 작품에 이어졌거나 이 작품의 모델 버전을 쓰는 내 작업, publicResults: Media Lab에서 만들어 이 작품에 공개한 사진 · 영상 수. 내 작품이 아니면 빈 값 */
export async function workDeleteLinks(userId: string, workId: string): Promise<WorkDeleteLinks> {
  if (!isUuid(workId)) return { projects: [], publicResults: 0 };
  const [projects, [n]] = await Promise.all([
    db.execute(sql`select mp.id, mp.title, mp.kind, mp.status, mp.updated_at from media_projects mp where mp.owner_id = ${userId}
      and exists (select 1 from projects w where w.id = ${workId} and w.owner_id = ${userId})
      and (mp.work_id = ${workId} or exists (select 1 from revisions rv where rv.project_id = ${workId}
        and (rv.id = mp.model_revision_id or exists (select 1 from media_project_assets a where a.project_id = mp.id and a.revision_id = rv.id))))
      order by mp.updated_at desc`) as unknown as Promise<Row[]>,
    db.execute(sql`select count(*)::int as n from project_media_published g join media m on m.id = g.media_id join projects w on w.id = g.project_id
      where g.project_id = ${workId} and w.owner_id = ${userId} and w.status = 'published' and m.output_id is not null`) as unknown as Promise<{ n: number }[]>,
  ]);
  return { projects: projects.map((p) => ({ id: p.id as string, title: p.title as string, kind: p.kind as 'image' | 'video', status: p.status as MediaProjectStatus, updatedAt: iso(p.updated_at) })), publicResults: n?.n ?? 0 };
}

// ── 새 프로젝트 (MLS02)
/** 고를 수 있는 내 작품: 모델 상태 · 사진 수 · 공개 상태 (주인에게만 보이는 목록) */
export type WizardWork = { id: string; title: string; cover: string | null; status: string; visibility: string; model: ModelState | 'none'; version: number | null; photos: number;
  /** 고정할 버전에 조립 단계가 있는지 (모르면 null) */
  steps: boolean | null };
export async function wizardWorks(userId: string): Promise<WizardWork[]> {
  const rows = await db.execute(sql`
    select pr.id, pr.title, pr.status::text as status, pr.visibility::text as visibility, (select storage_key from media where id = pr.cover_media_id) as cover,
      pin.status::text as rstatus, ${READY('pin')} as ready, pin.number,
      coalesce((pin.capabilities->>'steps')::boolean, (pin.capabilities->>'stepsEarly')::boolean) as steps,
      (select count(*)::int from project_media pm join media m on m.id = pm.media_id where pm.project_id = pr.id and m.kind in ('image', 'video')) as photos
    from projects pr
    left join lateral (select r.* from revisions r where r.project_id = pr.id
      order by (r.id = pr.current_revision_id and ${READY('r')}) desc, r.number desc limit 1) pin on true
    where pr.owner_id = ${userId} and ${studioWork()} order by pr.updated_at desc limit 200`) as unknown as Row[];
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, cover: url(r.cover), status: r.status as string, visibility: r.visibility as string,
    model: r.rstatus == null ? 'none' : modelState(r.rstatus, r.ready), version: (r.number as number | null) ?? null, photos: r.photos as number, steps: (r.steps as boolean | null) ?? null }));
}

/** 작품에서 고정할 모델 버전: 지금 버전이 준비돼 있으면 그것, 아니면 가장 새 버전(변환 중 · 실패 — 확인 화면이 그 상태를 보인다) */
async function workSource(userId: string, workId: string, x: Exec) {
  const [w] = await x.execute(sql`
    select pr.id, pr.title, pr.cover_media_id, pin.id as revision_id, pin.number, pin.status::text as rstatus, ${READY('pin')} as ready
    from projects pr left join lateral (select r.* from revisions r where r.project_id = pr.id
      order by (r.id = pr.current_revision_id and ${READY('r')}) desc, r.number desc limit 1) pin on true
    where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as Row[];
  if (!w) return null;
  const photos = await x.execute(sql`select m.id, m.kind::text as kind, m.bytes from project_media pm join media m on m.id = pm.media_id
    where pm.project_id = ${workId} and m.kind in ('image', 'video') order by pm.position limit ${PHOTOS_MAX}`) as unknown as { id: string; kind: 'image' | 'video'; bytes: number }[];
  return { title: w.title as string, cover: (w.cover_media_id as string | null) ?? null, revisionId: (w.revision_id as string | null) ?? null, version: (w.number as number | null) ?? null, ready: !!w.ready, failed: w.rstatus === 'failed', photos };
}

type AssetRow = typeof mediaProjectAssets.$inferInsert;
const assetStatus = (ready: boolean, failed: boolean) => (ready ? 'ready' : failed ? 'failed' : 'pending') as AssetRow['status'];

// ── 모델 파일 올리기: 숨은 작품 (origin 'media_lab') + 첫 버전
export const UPLOADS_BUSY = 'You already have models getting ready. Wait for one to finish, then upload another.';
type Uploaded = { workId: string; revisionId: string; title: string; bytes: number; fileName: string };

/** 이 사람의 Media Lab 업로드 중 아직 변환을 기다리거나 변환 중인 것 */
async function uploadsConverting(userId: string): Promise<number> {
  const [r] = await db.execute(sql`select count(*)::int as n from revisions rv join projects pr on pr.id = rv.project_id
    where pr.owner_id = ${userId} and pr.origin = ${MEDIA_LAB_ORIGIN} and rv.status in ('uploaded', 'converting')`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

/**
 * 모델 파일 하나를 받아 숨은 비공개 초안 작품의 첫 버전으로 올린다 (변환은 워커가 — Studio 업로드와 같은 createRevision).
 * 확인 순서: 이름 · 크기 → 파일 머리 → Media Lab 변환 대기 한도(UPLOADS_CONVERTING_MAX) → Studio 업로드 한도(uploadBlocked: 변환 대기 5개 · 큐 · 한 시간 올리기 횟수)
 */
async function uploadModelFile(userId: string, file: unknown): Promise<Uploaded | ProjectError> {
  if (!(file instanceof File)) return { error: 'Choose a model file.', code: 'BAD_INPUT' };
  const bad = modelFileError(file);
  if (bad) return { error: bad, code: 'BAD_INPUT' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const wrong = modelContentError(file.name, bytes);
  if (wrong) return { error: wrong, code: 'INVALID_FORMAT' };
  if ((await uploadsConverting(userId)) >= UPLOADS_CONVERTING_MAX) return { error: UPLOADS_BUSY, code: 'LIMIT' };
  const blocked = await uploadBlocked(userId);
  if (blocked) return { error: blocked, code: blocked === SLOW_DOWN ? 'RATE_LIMITED' : 'LIMIT' };
  const title = modelTitle(file.name);
  const [w] = await db.insert(projects).values({ ownerId: userId, slug: await uniqueSlug(userId, `media lab ${title}`), title, status: 'draft', visibility: 'private', kind: 'showcase',
    permissions: DEFAULT_PERMISSIONS, origin: MEDIA_LAB_ORIGIN }).returning({ id: projects.id });
  try {
    const rv = await createRevision(w!.id, { bytes, fileName: file.name, label: '', source: 'web_upload', progress: { stage: 'parse', pct: 0, at: new Date().toISOString() }, job: { makeCurrent: true } });
    if (rv.kind !== 'created') throw new Error('The first version of a new work can’t conflict');
    return { workId: w!.id, revisionId: rv.id, title, bytes: file.size, fileName: file.name };
  } catch (e) {
    await removeHiddenWorks(userId, [w!.id]);
    throw e;
  }
}

/**
 * 숨은 작품 지우기 (주인 것이고 origin이 media_lab인 것만): 기다리는 변환 작업 · 작품(버전은 함께 지워진다) → 원본 · 패키지 폴더.
 * x를 주면 그 트랜잭션 안에서 행만 지우고 지울 폴더를 돌려준다 (파일은 커밋한 뒤에 부르는 쪽이 지운다)
 */
async function dropHiddenWorks(userId: string, ids: string[], x: Exec): Promise<string[]> {
  if (!ids.length) return [];
  const list = sql.join(ids.map((v) => sql`${v}`), sql`, `);
  const mine = await x.execute(sql`select id from projects where owner_id = ${userId} and origin = ${MEDIA_LAB_ORIGIN} and id in (${list})`) as unknown as { id: string }[];
  if (!mine.length) return [];
  const own = sql.join(mine.map((m) => sql`${m.id}`), sql`, `);
  await x.execute(sql`delete from jobs where kind = 'convert_revision' and status in ('queued', 'failed')
    and payload->>'revisionId' in (select id::text from revisions where project_id in (${own}))`);
  await x.execute(sql`delete from comments where target_kind = 'project' and target_id in (${own})`);
  await x.execute(sql`delete from projects where id in (${own})`);
  return mine.flatMap((m) => [`sources/${m.id}`, `packages/${m.id}`]);
}
async function removeHiddenWorks(userId: string, ids: string[]) {
  const dirs = await db.transaction((tx) => dropHiddenWorks(userId, ids, tx));
  for (const d of dirs) await remove(d).catch(() => {});
}

/**
 * 만들기. source: work(내 작품) · sample(정해 둔 샘플) · photos(files의 'files'로 올린 사진 · 동영상) · upload(files의 'model'로 올린 모델 파일 — 숨은 작품의 첫 버전).
 * 사진은 하나씩 확인해 저장하고, 안 되는 파일은 "failed" 파일로 남겨 확인 화면에 이유를 보인다. 하나도 안 되면 프로젝트를 만들지 않는다
 */
export async function createProject(userId: string, raw: CreateInput, files?: FormData | null): Promise<ProjectResult<{ id: string; warnings: string[]; hevc?: string[] }>> {
  const c = cleanCreate(raw);
  if ('error' in c) return { error: c.error, code: 'BAD_INPUT' };
  // 템플릿 개편 플래그가 꺼져 있으면 새 템플릿으로는 만들 수 없다 (이미 저장된 프로젝트를 여는 것은 상관없다)
  if (!templateUsable(c.input.template, { v3: mediaTemplatesV3On(), asm: mediaAssemblyV1On() })) return { error: 'That template isn’t available.', code: 'BAD_INPUT' };
  const rude = contentError(c.input.title);
  if (rude) return { error: rude, code: 'BAD_INPUT' };
  if (await projectsFull(userId, db)) return PROJECTS_LIMIT; // 사진을 올리기 전에 먼저
  const i = c.input;
  const preset = i.brandId ? await getBrand(userId, i.brandId) : null; // 내 프리셋만 (파일을 받기 전에 먼저)
  if (i.brandId && !preset) return { error: 'That saved kit wasn’t found.', code: 'NOT_FOUND' };
  const assets: Omit<AssetRow, 'projectId'>[] = []; const warnings: string[] = []; const hevc: string[] = [];
  let workId: string | null = null; let modelRevisionId: string | null = null; let hidden: string | null = null;
  if (i.source === 'upload') {
    const up = await uploadModelFile(userId, files?.get('model'));
    if ('error' in up) return up;
    hidden = up.workId; modelRevisionId = up.revisionId;
    assets.push({ kind: 'model', name: up.title, bytes: up.bytes, revisionId: up.revisionId, status: 'pending', meta: { from: 'upload', fileName: up.fileName, version: 1 } });
  } else if (i.source === 'work') {
    const w = await workSource(userId, i.workId!, db);
    if (!w) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' }; // 남의 작품(공개된 것도)은 고를 수 없다
    workId = i.workId; modelRevisionId = w.revisionId;
    if (w.revisionId) assets.push({ kind: 'model', name: w.title, revisionId: w.revisionId, status: assetStatus(w.ready, w.failed), meta: { version: w.version, from: 'work' } });
    if (i.buildLog) {
      // Build Log 사진 (실물 창작자 P1): 작품 사진 대신 진행 글의 사진을 글 날짜순으로 — 같은 media를 가리킨다 (복사 없음 · 프로젝트를 지워도 원본은 남는다)
      const log = await chooseBuildLog(userId, i.workId!, i.buildLog === 'all' ? null : i.buildLog, db);
      if (!log.ok) return log.reason === 'not-found' ? { error: 'That work wasn’t found.', code: 'NOT_FOUND' } : log.reason === 'too-many' ? { error: `A video can use up to ${BUILDLOG_MAX} photos. Deselect one to pick another.`, code: 'LIMIT' }
        : { error: 'Those photos aren’t in this work’s Build Log. Reload and pick again.', code: 'BAD_INPUT' };
      log.photos.forEach((p) => assets.push(buildLogAsset(p)));
      if (!w.revisionId && !log.photos.length) return { error: 'This work has no Build Log photos yet. Add some to a progress post first.', code: 'BAD_INPUT' };
    } else {
      // 작품에서 들어왔을 때 (Studio IA v2 S6): 고른 사진이 있으면 그 작품 갤러리의 사진 · 동영상인 것만 — 하나도 안 남으면 거절한다 (다른 사진으로 바꿔 담지 않는다).
      // 고르지 않은 정지 이미지 목적(표지 · 갤러리)은 사진 한 장: 표지(사진일 때), 아니면 갤러리의 첫 사진. 사진이 없으면(동영상만) 예전처럼 작품 사진 전부
      const ids = cleanMediaIds(raw.mediaIds); const entry = cleanEntry(raw.entry);
      let photos = w.photos;
      if (ids.length) {
        photos = await workPhotos(userId, i.workId!, ids);
        if (!photos.length) return { error: ENTRY_PHOTOS_GONE, code: 'BAD_INPUT' };
      } else if (i.kind === 'image' && w.revisionId) {
        photos = []; // 이미지: 3D 모델이 있는 작품은 모델이 주인공 — 고르지 않은 사진을 대신 넣지 않는다
      } else if (i.kind === 'image' || (entry && ENTRY_PRESETS[entry.intent].still)) {
        const [cover] = w.cover ? await workPhotos(userId, i.workId!, [w.cover]) : [];
        const still = cover?.kind === 'image' ? cover : w.photos.find((p) => p.kind === 'image');
        if (still) photos = [still];
      }
      // 이미지는 사진 한 장 (고른 것의 첫 사진 · 표지 · 갤러리의 첫 사진) — 동영상은 쓰지 않는다. 3D 모델이 있으면 모델이 주인공이고 사진은 바꿔 끼울 후보
      if (i.kind === 'image') photos = photos.filter((p) => p.kind === 'image').slice(0, 1);
      photos.forEach((p) => assets.push({ kind: p.kind, name: '', mediaId: p.id, bytes: p.bytes, status: 'ready', meta: { from: 'work' } }));
    }
    if (!w.revisionId && !assets.length) return { error: 'This work has no 3D model or photos yet. Add some in Work editor first.', code: 'BAD_INPUT' };
  } else if (i.source === 'sample') {
    const [s] = await sampleWorks(i.sampleId!);
    if (!s) return { error: 'That sample isn’t available.', code: 'NOT_FOUND' };
    modelRevisionId = s.revisionId;
    assets.push({ kind: 'model', name: s.title, revisionId: s.revisionId, status: 'ready', meta: { sample: true, sampleWorkId: s.id } });
  } else {
    const { list } = uploadForm(files);
    // 음원은 사진 · 동영상과 함께 고를 수 있다 (영상에 깔 음악) — 그래도 장면이 될 사진 · 동영상이 하나는 있어야 한다
    const visual = list.filter((it) => !isAudioFile(it.file)); const audio = list.length - visual.length;
    if (i.kind === 'image') {
      // 이미지는 사진 한 장 (영상 · 음원 · 여러 장은 받지 않는다 — 여러 장은 영상의 Carousel)
      if (audio || visual.some((it) => { const k = uploadKindOf(it.file); return k.ok && k.kind !== 'image'; })) return { error: 'An image starts from one photo. Videos and music files aren’t used.', code: 'BAD_INPUT' };
      if (visual.length !== 1) return { error: visual.length ? 'An image starts from one photo. Choose just one.' : 'Add one photo.', code: 'BAD_INPUT' };
    }
    if (!visual.length) return { error: 'Add at least one photo or video.', code: 'BAD_INPUT' };
    if (visual.length > PHOTOS_MAX) return { error: `Add up to ${PHOTOS_MAX} files at a time.`, code: 'BAD_INPUT' };
    if (audio > AUDIO_PER_PROJECT) return { error: AUDIO_FULL, code: 'LIMIT' };
    // 올리기 횟수는 모델 버전 · 완성 기록 사진과 같은 한도 (한 번에 300 MB까지 받으니 되풀이로 저장소를 채우지 못하게)
    if (await rateLimited(`upload:${userId}`, ...LIMITS.uploadsPerUser)) return { error: SLOW_DOWN, code: 'BAD_INPUT' };
    for (const it of list) {
      // 아이폰 기본 형식 HEIC 사진은 받지 않고 이유와 해결 방법을 알린다 (화면은 보내기 전에 같은 문장을 번역해 보인다). MOV 영상은 MP4처럼 받는다
      const phone = isAudioFile(it.file) ? null : phoneFormatRefusal(it.file);
      if (phone) { const r = { error: fillParams(phone.error, phone.params), kind: 'image' as UploadKind, name: cleanName(it.file.name) }; assets.push({ kind: r.kind, name: r.name, bytes: it.file.size, status: 'failed', meta: { error: r.error } }); warnings.push(r.error); continue; }
      const r = await saveProjectFile(userId, it);
      if (r.ok && r.kind === 'video' && isHevcCodec(r.info?.codec)) hevc.push(r.name);
      if (r.ok) assets.push({ kind: r.kind, name: r.name, mediaId: r.id, bytes: it.file.size, status: 'ready', meta: { uploaded: true, ...(r.info?.codec ? { codec: r.info.codec } : {}) } });
      else { assets.push({ kind: r.kind, name: r.name, bytes: it.file.size, status: 'failed', meta: { error: r.error } }); warnings.push(r.error); }
    }
    if (!assets.some((a) => a.status === 'ready' && a.kind !== 'audio')) {
      await dropUnusedMedia(userId, assets.flatMap((a) => (a.mediaId ? [a.mediaId] : []))); // 프로젝트를 만들지 않으니 받아 둔 음원도 지운다
      return { error: warnings.join(' ') || 'Add at least one photo or video.', code: 'INVALID_FORMAT' };
    }
  }
  // 로고 (어느 출발점이든, 하나): 사진만. 안 되면 프로젝트는 만들고 이유를 알린다
  const logo = files?.get('logo');
  if (logo instanceof File && logo.size > 0) {
    if (i.source !== 'photos' && await rateLimited(`upload:${userId}`, ...LIMITS.uploadsPerUser)) warnings.push(SLOW_DOWN);
    else {
      const k = uploadKindOf(logo, 'image'); const r = k.ok ? await saveMedia(userId, logo) : null;
      if (r?.ok) assets.push({ kind: 'image', name: cleanName(logo.name), mediaId: r.id, bytes: logo.size, status: 'ready', meta: { uploaded: true, role: 'logo' } });
      else warnings.push(k.ok ? (r as { error: string }).error : fillParams(k.error, k.params));
    }
  }
  // 브랜드 프리셋 (마지막 단계 "Use a saved kit"): 그때의 값을 프로젝트에 두고 처음 모습(initialSnapshot)이 입힌다. 로고는 직접 고른 로고가 없을 때만 프로젝트 로고로
  let brand: AppliedBrand | null = null;
  if (preset) {
    let logoAssetId: string | null = null;
    if (preset.logo && !assets.some((a) => (a.meta as Record<string, unknown> | undefined)?.role === 'logo')) {
      logoAssetId = randomUUID();
      const [m] = await db.execute(sql`select bytes from media where id = ${preset.logo.mediaId}`) as unknown as { bytes: number | null }[];
      assets.push({ id: logoAssetId, kind: 'image', name: brandLogoName(preset.name), mediaId: preset.logo.mediaId, bytes: m?.bytes ?? null, status: 'ready', meta: { uploaded: true, from: 'brand', role: 'logo' } });
    }
    brand = appliedOf(preset, logoAssetId);
  }
  let id: string | null = null;
  try {
    id = await db.transaction(async (tx) => {
      if (await projectsFull(userId, tx, true)) return null;
      const [p] = await tx.insert(mediaProjects).values({ ownerId: userId, title: i.title, aspect: i.aspect, durationS: i.durationS, template: i.template, sourceKind: i.source, workId, modelRevisionId, kind: i.kind, mode: i.kind === 'image' ? 'quick' : startMode(i.template), brand,
        entry: workId ? cleanEntry(raw.entry) : null }).returning({ id: mediaProjects.id }); // 들어온 길 (작품에서 시작했을 때만)
      if (assets.length) await tx.insert(mediaProjectAssets).values(assets.map((a, n) => ({ ...a, projectId: p!.id, position: n })));
      return p!.id;
    });
  } finally {
    if (!id && hidden) await removeHiddenWorks(userId, [hidden]); // 프로젝트를 못 만들었으면 올린 모델도 남기지 않는다
  }
  if (!id) return PROJECTS_LIMIT;
  // 퍼널 (E-02 · E-03 · E-04): 만들었다 · 고른 템플릿 · 담긴 파일의 종류마다 (작품 · 샘플에서 가져온 모델 · 사진도 "가져온 파일"이다). 로고는 logo
  await recordMedia(userId, 'media_project_created', { project: id, detail: i.source });
  if (i.template !== 'blank') await recordMedia(userId, 'template_applied', { project: id, detail: i.template }); // Blank는 템플릿이 아니다
  for (const k of new Set(assets.filter((a) => a.status !== 'failed').map((a) => ((a.meta as { role?: string }).role === 'logo' ? 'logo' : a.kind)))) await recordMedia(userId, 'asset_imported', { project: id, detail: k });
  return { ok: true, id, warnings, ...(hevc.length ? { hevc } : {}) };
}

/** 기대한 revision일 때만 바꾸고 revision을 올린다. 없으면 NOT_FOUND, 다르면 REVISION_CONFLICT (지금 revision과 함께) */
async function guardedUpdate(userId: string, id: unknown, expected: unknown, set: ReturnType<typeof sql>): Promise<ProjectResult<{ revision: number }>> {
  if (!isUuid(id)) return NOT_FOUND;
  if (typeof expected !== 'number' || !Number.isInteger(expected)) return { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
  const [u] = await db.execute(sql`update media_projects set ${set}, revision = revision + 1, updated_at = now()
    where id = ${id} and owner_id = ${userId} and revision = ${expected} returning revision`) as unknown as { revision: number }[];
  if (u) return { ok: true, revision: u.revision };
  const [cur] = await db.execute(sql`select revision from media_projects where id = ${id} and owner_id = ${userId}`) as unknown as { revision: number }[];
  return cur ? { error: 'This project was changed somewhere else. Reload to see the latest, then try again.', code: 'REVISION_CONFLICT', revision: cur.revision } : NOT_FOUND;
}

export async function renameProject(userId: string, id: unknown, title: unknown, expected: unknown) {
  const t = cleanTitle(title);
  if (!t) return { error: 'Give the project a name (up to 120 characters).', code: 'BAD_INPUT' } as ProjectError;
  const rude = contentError(t);
  if (rude) return { error: rude, code: 'BAD_INPUT' } as ProjectError;
  return guardedUpdate(userId, id, expected, sql`title = ${t}`);
}

/**
 * 여는 편집기를 기억한다 (편집기를 열 때). 장면 · 이름이 아니라 화면 고르기라 revision · updated_at을 올리지 않는다 — 열려 있는 다른 탭의 저장과 충돌하지 않는다
 */
export async function setProjectMode(userId: string, id: unknown, mode: unknown): Promise<ProjectResult> {
  if (!isUuid(id) || !isProjectMode(mode)) return NOT_FOUND;
  const [u] = await db.execute(sql`update media_projects set mode = ${mode} where id = ${id} and owner_id = ${userId} returning id`) as unknown as unknown[];
  return u ? { ok: true } : NOT_FOUND;
}

/** 작품 연결 · 풀기. 연결은 내 작품만. 고정한 모델 · 파일은 그대로 (작품을 바꾸지도 않는다) */
export async function linkWork(userId: string, id: unknown, workId: unknown, expected: unknown) {
  if (workId !== null) {
    if (!isUuid(workId)) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' } as ProjectError;
    const [w] = await db.execute(sql`select 1 from projects pr where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as unknown[];
    if (!w) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' } as ProjectError;
  }
  return guardedUpdate(userId, id, expected, sql`work_id = ${workId as string | null}`);
}

/**
 * 복제: 설정과 파일 목록을 그대로 (파일 자체는 같은 것을 가리킨다), 새 초안 · revision 1. 장면 그래프도 — 파일 행 id가 새로 생기니 스냅샷 안의 자산 id를 바꿔 끼운다.
 * snapshot을 주면 저장된 것 대신 그것을 (편집기의 "Keep mine as a copy" — 검증은 부르는 쪽이). 프로젝트 수 한도 · 한 시간 복제 횟수(LIMITS.mediaCopiesPerUser) 안에서
 */
export async function duplicateProject(userId: string, id: unknown, snapshot?: unknown, suffix?: unknown): Promise<ProjectResult<{ id: string }>> {
  if (!isUuid(id)) return NOT_FOUND;
  if (await rateLimited(`media-copy:${userId}`, ...LIMITS.mediaCopiesPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const copy = await db.transaction(async (tx): Promise<string | ProjectError> => {
    const [p] = await tx.select().from(mediaProjects).where(sql`${mediaProjects.id} = ${id} and ${mediaProjects.ownerId} = ${userId}`);
    if (!p) return NOT_FOUND;
    if (await projectsFull(userId, tx, true)) return PROJECTS_LIMIT;
    const assets = await tx.select().from(mediaProjectAssets).where(sql`${mediaProjectAssets.projectId} = ${id}`);
    const ids = new Map(assets.map((a) => [a.id, randomUUID()]));
    const src = snapshot === undefined ? p.snapshot : snapshot;
    // 파일 id는 uuid라 다른 값과 겹치지 않는다 — JSON 문자열에서 그대로 바꾼다
    const swap = (v: unknown) => (v == null ? null : JSON.parse([...ids].reduce((s, [from, to]) => s.replaceAll(`"${from}"`, `"${to}"`), JSON.stringify(v))));
    // 작품 페이지 주소(work.link)는 저장하지 않는다 — 열 때 지금 공개 상태로 다시 넣는다
    const snap0 = swap(src) as { work?: object } | null;
    const snap = snap0 && typeof snap0 === 'object' && snap0.work && typeof snap0.work === 'object' ? withWorkLink(snap0 as { work: ProjectSnapshot['work'] }, null) : snap0;
    // 고른 브랜드도 (로고 파일 id를 새 것으로 — 아직 열지 않은 복제본의 처음 모습이 입힌다)
    const [n] = await tx.insert(mediaProjects).values({ ownerId: userId, title: copyTitle(p.title, suffix), aspect: p.aspect, durationS: p.durationS, template: p.template, sourceKind: p.sourceKind,
      workId: p.workId, modelRevisionId: p.modelRevisionId, snapshot: snap, mode: p.mode, kind: p.kind, brand: swap(p.brand), quietStart: p.quietStart }).returning({ id: mediaProjects.id });
    if (assets.length) await tx.insert(mediaProjectAssets).values(assets.map(({ id: old, createdAt: _c, ...a }) => ({ ...a, id: ids.get(old)!, projectId: n!.id })));
    return n!.id;
  });
  return typeof copy === 'string' ? { ok: true, id: copy } : copy;
}

/**
 * 지우기. 만드는 중인 작업이 있으면 BUSY. 이 프로젝트에 올린 파일은 다른 프로젝트(복제본)가 쓰지 않으면 함께 지운다 — 올린 모델 파일의 숨은 작품도.
 * 작품 · 작품의 사진은 건드리지 않는다
 */
export async function deleteProject(userId: string, id: unknown): Promise<ProjectResult> {
  if (!isUuid(id)) return NOT_FOUND;
  await activeJob(userId); // 끊긴 작업 정리
  const keys: string[] = [];
  const r = await db.transaction(async (tx) => {
    const [p] = await tx.execute(sql`select id from media_projects where id = ${id} and owner_id = ${userId} for update`) as unknown as Row[];
    if (!p) return NOT_FOUND;
    const [busy] = await tx.execute(sql`select 1 from media_jobs where media_project_id = ${id} and status = 'rendering' and heartbeat_at > now() - ${STALE()}`) as unknown as unknown[];
    if (busy) return { error: 'This project is still being exported. Wait for it to finish or cancel it, then delete.', code: 'BUSY' } as ProjectError;
    const uploaded = await tx.execute(sql`select distinct media_id from media_project_assets where project_id = ${id} and media_id is not null and (meta->>'uploaded')::boolean`) as unknown as { media_id: string }[];
    const hidden = await tx.execute(sql`select distinct rv.project_id from media_project_assets a join revisions rv on rv.id = a.revision_id where a.project_id = ${id}
      union select rv.project_id from media_projects mp join revisions rv on rv.id = mp.model_revision_id where mp.id = ${id}`) as unknown as { project_id: string }[];
    // 내보내기 작업에 얼린 스냅샷(글자 · 장면)도 프로젝트와 함께 지운다 — 작업 줄은 이번 달 사용량으로 남는다 (0061)
    await tx.execute(sql`update media_jobs set snapshot = null, snapshot_hash = null where media_project_id = ${id} and user_id = ${userId}`);
    await tx.execute(sql`delete from media_projects where id = ${id}`);
    if (hidden.length) {
      // 남은 프로젝트(복제본)가 그 작품의 버전을 쓰지 않을 때만 (dropHiddenWorks가 주인 것 · origin media_lab만 지운다)
      const unused = await tx.execute(sql`select pr.id from projects pr where pr.id in (${sql.join(hidden.map((h) => sql`${h.project_id}`), sql`, `)})
        and not exists (select 1 from media_project_assets a join revisions rv on rv.id = a.revision_id where rv.project_id = pr.id)
        and not exists (select 1 from media_projects mp join revisions rv on rv.id = mp.model_revision_id where rv.project_id = pr.id)
        and not exists (select 1 from photo_results pg where pg.project_id = pr.id)`) as unknown as { id: string }[];
      keys.push(...await dropHiddenWorks(userId, unused.map((u) => u.id), tx));
    }
    if (uploaded.length) {
      // 남은 프로젝트(복제본) · 작품 갤러리 · 브랜드 프리셋(로고) · 다듬은 사진의 원본(0064)으로 쓰지 않는 것만 — 동영상이면 포스터 이미지도
      const gone = await tx.execute(sql`select m.id, m.storage_key, pm.id as poster_id, pm.storage_key as poster_key from media m left join media pm on pm.id = m.poster_media_id
        where m.owner_id = ${userId} and m.id in (${sql.join(uploaded.map((u) => sql`${u.media_id}`), sql`, `)})
        and not exists (select 1 from media_project_assets a where a.media_id = m.id) and not exists (select 1 from project_media g where g.media_id = m.id)
        and not exists (select 1 from brand_presets b where b.logo_media_id = m.id) and not exists (select 1 from media d where d.source_media_id = m.id)
        and not ${inStory(sql`m.id`)} and not ${inJournal(sql`m.id`)}`) as unknown as
        { id: string; storage_key: string; poster_id: string | null; poster_key: string | null }[];
      const ids = gone.flatMap((g) => (g.poster_id ? [g.id, g.poster_id] : [g.id]));
      if (ids.length) await tx.execute(sql`delete from media where owner_id = ${userId} and id in (${sql.join(ids.map((v) => sql`${v}`), sql`, `)})`);
      for (const g of gone) { keys.push(g.storage_key); if (g.poster_key) keys.push(g.poster_key); }
    }
    return { ok: true } as const;
  });
  for (const k of keys) await remove(k).catch(() => {});
  return r;
}

/**
 * 사진만 있는 프로젝트에 3D 모델 더하기 (개요 "Add a 3D model"): 새 프로젝트의 "Upload a model"과 같은 확인 · 한도로 숨은 작품을 만들고 모델 파일로 붙인다.
 * 이미 모델이 있으면 BAD_INPUT (바꾸기는 하지 않는다 — 장면 · 부품 강조가 그 모델의 부품을 가리킨다). 기대한 revision일 때만, revision + 1.
 * 저장된 장면 그래프가 있으면 그 파일 목록(assets)에도 넣는다 — 편집기 · Quick Create가 고를 수 있게
 */
export async function addModel(userId: string, id: unknown, files: FormData | null | undefined, expected: unknown): Promise<ProjectResult<{ revision: number }>> {
  if (!isUuid(id)) return NOT_FOUND;
  if (typeof expected !== 'number' || !Number.isInteger(expected)) return { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
  const state = async (x: Exec, lock = false) => (await x.execute(sql`select mp.revision, (mp.model_revision_id is not null or exists (select 1 from media_project_assets a where a.project_id = mp.id and a.kind = 'model')) as has_model
    from media_projects mp where mp.id = ${id} and mp.owner_id = ${userId} ${lock ? sql`for update` : sql``}`) as unknown as { revision: number; has_model: boolean }[])[0];
  const CONFLICT = (revision: number): ProjectError => ({ error: 'This project was changed somewhere else. Reload to see the latest, then try again.', code: 'REVISION_CONFLICT', revision });
  const HAS_MODEL: ProjectError = { error: 'This project already has a 3D model.', code: 'BAD_INPUT' };
  const before = await state(db);
  if (!before) return NOT_FOUND;
  if (before.has_model) return HAS_MODEL;
  if (before.revision !== expected) return CONFLICT(before.revision);
  const up = await uploadModelFile(userId, files?.get('model'));
  if ('error' in up) return up;
  let r: ProjectResult<{ revision: number }> | null = null;
  try {
    r = await db.transaction(async (tx): Promise<ProjectResult<{ revision: number }>> => {
      const now = await state(tx, true);
      if (!now) return NOT_FOUND;
      if (now.has_model) return HAS_MODEL;
      if (now.revision !== expected) return CONFLICT(now.revision);
      const [a] = await tx.insert(mediaProjectAssets).values({ projectId: id, kind: 'model', name: up.title, bytes: up.bytes, revisionId: up.revisionId, status: 'pending',
        meta: { from: 'upload', fileName: up.fileName, version: 1 }, position: 0 }).returning({ id: mediaProjectAssets.id });
      const ref = JSON.stringify([{ id: a!.id, kind: 'model' }]);
      const [u] = await tx.execute(sql`update media_projects set model_revision_id = ${up.revisionId}, revision = revision + 1, updated_at = now(),
        snapshot = case when snapshot is null then null else jsonb_set(snapshot, '{assets}', ${ref}::jsonb || coalesce(snapshot->'assets', '[]'::jsonb)) end
        where id = ${id} returning revision`) as unknown as { revision: number }[];
      return { ok: true, revision: u!.revision };
    });
  } finally {
    if (!r || !('ok' in r)) await removeHiddenWorks(userId, [up.workId]); // 붙이지 못했으면 올린 모델도 남기지 않는다
  }
  if (r && 'ok' in r) await recordMedia(userId, 'asset_imported', { project: id as string, detail: 'model' });
  return r;
}

/** 새 작업(media_jobs)을 이 프로젝트에 붙여도 되는지: 내 프로젝트이고 그 작품에 연결돼 있어야 한다 */
export async function projectForJob(userId: string, mediaProjectId: unknown, workId: string): Promise<boolean> {
  if (!isUuid(mediaProjectId)) return false;
  const [r] = await db.execute(sql`select 1 from media_projects where id = ${mediaProjectId} and owner_id = ${userId} and work_id = ${workId}`) as unknown as unknown[];
  return !!r;
}

// ── 만든 뒤에 파일 더하기 · 빼기 · 로고 (ML-004 · ML-020 · API-04 · N4.4d) ──
const cleanName = (n: string) => n.replace(/[\u0000-\u001f]/g, '').slice(0, 200) || 'file';

/** 종류마다 저장하는 법 (모델 파일은 각자의 길 — addModel). poster · durationS는 브라우저가 보낸 영상의 첫 화면 · 길이, 음원이면 브라우저가 풀어 본 길이 */
const SAVERS: Record<UploadKind, (userId: string, f: File, extra: { poster: File | null; durationS: number | null }) => ReturnType<typeof saveMedia>> = {
  image: (userId, f) => saveMedia(userId, f),
  video: (userId, f, e) => saveMedia(userId, f, e.durationS, e.poster),
  audio: (userId, f, e) => saveAudio(userId, f, e.durationS),
};

/** 새 프로젝트의 파일 하나를 종류에 맞게 저장한다: 음원(확장자 · MIME으로 고르고 머리로 확인) · 동영상 · 사진. 안 되는 파일도 종류 · 이름을 돌려준다 (확인 화면의 "failed" 줄) */
async function saveProjectFile(userId: string, it: { file: File; poster: File | null; durationS: number | null }) {
  const f = it.file;
  const kind: UploadKind = isAudioFile(f) ? 'audio' : f.type.startsWith('video/') ? 'video' : 'image';
  const r = await SAVERS[kind](userId, f, it);
  return { ...r, kind, name: cleanName(f.name) };
}

/** 폼: 'files'(여러 개) · 같은 순서의 'posters'(영상의 첫 화면 이미지, 없으면 빈 값) · 'durations'(초, 모르면 빈 값) · 'role'('logo'면 사진 하나를 로고로) */
function uploadForm(form: FormData | null | undefined) {
  const raw = form?.getAll('files') ?? []; const posters = form?.getAll('posters') ?? []; const secs = form?.getAll('durations') ?? [];
  const list: { file: File; poster: File | null; durationS: number | null }[] = [];
  raw.forEach((f, i) => {
    if (!(f instanceof File) || f.size <= 0) return;
    const p = posters[i]; const n = Number(secs[i]);
    list.push({ file: f, poster: p instanceof File && p.size > 0 ? p : null, durationS: typeof secs[i] === 'string' && secs[i] !== '' && Number.isFinite(n) && n > 0 ? n : null });
  });
  return { list, logo: form?.get('role') === 'logo' };
}

/** 지금 프로젝트에 있는 종류별 수 (실패한 것 · Build Log 글에서 가리켜 온 사진은 세지 않는다 — 한도는 업로드 기준이고 Build Log 사진은 한 장면 한도(maxPhotos)가 따로 있다) */
async function assetCounts(id: string, x: Exec): Promise<Record<UploadKind, number>> {
  const rows = await x.execute(sql`select kind, count(*)::int as n from media_project_assets where project_id = ${id} and status <> 'failed' and coalesce(meta->>'from', '') <> 'buildlog' group by kind`) as unknown as { kind: string; n: number }[];
  const n = (k: UploadKind) => rows.find((r) => r.kind === k)?.n ?? 0;
  return { image: n('image'), video: n('video'), audio: n('audio') };
}

/** 쓰이지 않게 된 내 media 행 · 파일(영상이면 포스터도)을 지운다 — 다른 프로젝트 · 작품 갤러리 · 브랜드 프리셋이 쓰거나 다듬은 사진의 원본이면(0064) 남긴다 */
async function dropUnusedMedia(userId: string, ids: string[]) {
  if (!ids.length) return;
  const keys: string[] = [];
  await db.transaction(async (tx) => {
    const gone = await tx.execute(sql`select m.id, m.storage_key, pm.id as poster_id, pm.storage_key as poster_key from media m left join media pm on pm.id = m.poster_media_id
      where m.owner_id = ${userId} and m.id in (${sql.join(ids.map((v) => sql`${v}`), sql`, `)})
      and not exists (select 1 from media_project_assets a where a.media_id = m.id) and not exists (select 1 from project_media g where g.media_id = m.id)
        and not exists (select 1 from brand_presets b where b.logo_media_id = m.id) and not exists (select 1 from media d where d.source_media_id = m.id)
        and not ${inStory(sql`m.id`)} and not ${inJournal(sql`m.id`)}`) as unknown as
      { id: string; storage_key: string; poster_id: string | null; poster_key: string | null }[];
    const del = gone.flatMap((g) => (g.poster_id ? [g.id, g.poster_id] : [g.id]));
    if (del.length) await tx.execute(sql`delete from media where owner_id = ${userId} and id in (${sql.join(del.map((v) => sql`${v}`), sql`, `)})`);
    for (const g of gone) { keys.push(g.storage_key); if (g.poster_key) keys.push(g.poster_key); }
  });
  for (const k of keys) await remove(k).catch(() => {});
}

/** 프로젝트가 이어진 작품의 Build Log 사진 + 이미 이 프로젝트에 든 것의 파일 행 id (편집기 "Choose photos"). 내 프로젝트가 아니거나 작품에 이어지지 않았으면 NOT_FOUND */
export async function projectBuildLog(userId: string, id: unknown): Promise<ProjectResult<{ log: BuildLogList; have: Record<string, string> }>> {
  if (!isUuid(id)) return NOT_FOUND;
  const [p] = await db.execute(sql`select work_id from media_projects where id = ${id} and owner_id = ${userId}`) as unknown as { work_id: string | null }[];
  if (!p?.work_id) return NOT_FOUND;
  const log = await buildLogPhotos(userId, p.work_id, db); if (!log) return NOT_FOUND;
  const have = await db.execute(sql`select id, media_id from media_project_assets where project_id = ${id} and kind = 'image' and media_id is not null`) as unknown as { id: string; media_id: string }[];
  return { ok: true, log, have: Object.fromEntries(have.map((h) => [h.media_id, h.id])) };
}

/**
 * 편집기 "Choose photos": 고른 Build Log 사진(media id)을 이 프로젝트에 더한다 (이미 든 것은 그대로). 주인만 · 이어진 작품의 진행 글 사진만 (남의 · 숨긴 · 가린 글 사진은 거절).
 * 같은 media를 가리킨다 (복사 없음 · meta { from 'buildlog', date }) — 프로젝트를 지워도 원본은 남는다. 돌려주는 assets = 고른 사진마다 (media id → 파일 행 id · 날짜). 장면 그래프 · revision은 건드리지 않는다 (편집기가 장면에 넣는다)
 */
export async function addBuildLogPhotos(userId: string, id: unknown, mediaIds: unknown): Promise<ProjectResult<{ assets: { mediaId: string; assetId: string; date: string }[] }>> {
  if (!isUuid(id) || !Array.isArray(mediaIds) || !mediaIds.every((m) => isUuid(m))) return NOT_FOUND;
  const r = await db.transaction(async (tx): Promise<ProjectResult<{ assets: { mediaId: string; assetId: string; date: string }[] }>> => {
    const [p] = await tx.execute(sql`select work_id from media_projects where id = ${id} and owner_id = ${userId} for update`) as unknown as { work_id: string | null }[];
    if (!p?.work_id) return NOT_FOUND;
    const log = await chooseBuildLog(userId, p.work_id, mediaIds as string[], tx);
    if (!log.ok) return log.reason === 'too-many' ? { error: `A video can use up to ${BUILDLOG_MAX} photos. Deselect one to pick another.`, code: 'LIMIT' } : { error: 'Those photos aren’t in this work’s Build Log. Reload and pick again.', code: 'BAD_INPUT' };
    const have = await tx.execute(sql`select id, media_id from media_project_assets where project_id = ${id} and kind = 'image' and media_id is not null`) as unknown as { id: string; media_id: string }[];
    const known = new Map(have.map((h) => [h.media_id, h.id]));
    const fresh = log.photos.filter((x: BuildLogPhoto) => !known.has(x.mediaId));
    if (fresh.length) {
      const [pos] = await tx.execute(sql`select coalesce(max(position) + 1, 0)::int as n from media_project_assets where project_id = ${id}`) as unknown as { n: number }[];
      const rows = await tx.insert(mediaProjectAssets).values(fresh.map((x, n) => ({ ...buildLogAsset(x), projectId: id as string, position: (pos?.n ?? 0) + n }))).returning({ id: mediaProjectAssets.id, mediaId: mediaProjectAssets.mediaId });
      for (const row of rows) known.set(row.mediaId!, row.id);
      await tx.execute(sql`update media_projects set updated_at = now() where id = ${id}`);
    }
    return { ok: true, assets: log.photos.map((x: BuildLogPhoto) => ({ mediaId: x.mediaId, assetId: known.get(x.mediaId)!, date: x.date })) };
  });
  return r;
}

export type AddedAsset = { id: string; kind: UploadKind; name: string };
/**
 * 있는 프로젝트에 사진 · 영상 · 음원 더하기 (개요 "Add files" · 편집기 Media "Upload" · Quick "+" · 로고 · Audio 패널 "Add a music file"). 주인만.
 * 파일마다 확장자 · MIME · 크기를 먼저 보고(uploadKindOf), 저장할 때 파일 머리로 형식을 다시 본다(lib/media). 올리기 횟수는 새 프로젝트와 같은 upload:<사람>.
 * 종류별 수 한도(ASSETS_PER_PROJECT)는 받기 전에, 그리고 넣을 때 프로젝트 행을 잠그고 다시 센다 (동시에 올려도 넘지 않게).
 * 안 되는 파일은 더하지 않고 이유를 warnings로 (하나도 안 되면 오류). role 'logo'면 사진 하나를 이 프로젝트의 로고로 (전의 로고는 보통 사진이 된다).
 * 장면 그래프 · revision은 건드리지 않는다 — 열려 있는 편집기의 저장과 충돌하지 않게. 장면에 넣는 것은 편집기가 한다
 */
export async function addProjectAssets(userId: string, id: unknown, form: FormData | null | undefined): Promise<ProjectResult<{ added: AddedAsset[]; warnings: string[]; hevc?: string[] }>> {
  if (!isUuid(id)) return NOT_FOUND;
  const [p] = await db.execute(sql`select 1 from media_projects where id = ${id} and owner_id = ${userId}`) as unknown as unknown[];
  if (!p) return NOT_FOUND;
  const { list, logo } = uploadForm(form);
  if (!list.length) return { error: 'Choose a file to add.', code: 'BAD_INPUT' };
  if (logo && list.length > 1) return { error: 'Choose one image for the logo.', code: 'BAD_INPUT' };
  if (list.length > PHOTOS_MAX) return { error: `Add up to ${PHOTOS_MAX} files at a time.`, code: 'BAD_INPUT' };
  const warnings: string[] = []; const hevc: string[] = []; const checked: { file: File; kind: UploadKind; poster: File | null; durationS: number | null }[] = [];
  for (const it of list) {
    const k = uploadKindOf(it.file, logo ? 'image' : undefined);
    if (k.ok) checked.push({ ...it, kind: k.kind }); else warnings.push(fillParams(k.error, k.params));
  }
  if (!checked.length) return { error: warnings.join(' '), code: 'INVALID_FORMAT' };
  const have = await assetCounts(id, db);
  for (const kind of Object.keys(ASSETS_PER_PROJECT) as UploadKind[]) {
    if (checked.some((c) => c.kind === kind) && have[kind] + checked.filter((c) => c.kind === kind).length > ASSETS_PER_PROJECT[kind]) {
      return { error: ASSETS_FULL[kind], code: 'LIMIT' }; // {n}은 화면이 채운다 (ASSETS_PER_PROJECT)
    }
  }
  if (await rateLimited(`upload:${userId}`, ...LIMITS.uploadsPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const saved: { kind: UploadKind; name: string; mediaId: string; bytes: number; meta: Record<string, unknown> }[] = [];
  for (const c of checked) {
    const r = await SAVERS[c.kind](userId, c.file, { poster: c.poster, durationS: c.durationS });
    if (!r.ok) { warnings.push(r.error); continue; }
    const meta: Record<string, unknown> = { uploaded: true };
    if (r.info?.codec) meta.codec = r.info.codec;
    if (c.kind === 'video' && isHevcCodec(r.info?.codec)) hevc.push(cleanName(c.file.name));
    if (logo) meta.role = 'logo';
    saved.push({ kind: c.kind, name: cleanName(c.file.name), mediaId: r.id, bytes: c.file.size, meta });
  }
  if (!saved.length) return { error: warnings.join(' '), code: 'INVALID_FORMAT' };
  const r = await db.transaction(async (tx) => {
    const [own] = await tx.execute(sql`select 1 from media_projects where id = ${id} and owner_id = ${userId} for update`) as unknown as unknown[];
    if (!own) return null;
    const now = await assetCounts(id as string, tx);
    const full = (Object.keys(ASSETS_PER_PROJECT) as UploadKind[]).find((k) => now[k] + saved.filter((a) => a.kind === k).length > ASSETS_PER_PROJECT[k]);
    if (full) return { full };
    if (logo) await tx.execute(sql`update media_project_assets set meta = meta - 'role' where project_id = ${id} and meta->>'role' = 'logo'`);
    const [pos] = await tx.execute(sql`select coalesce(max(position) + 1, 0)::int as n from media_project_assets where project_id = ${id}`) as unknown as { n: number }[];
    const rows = await tx.insert(mediaProjectAssets).values(saved.map((a, n) => ({ projectId: id as string, kind: a.kind, name: a.name, mediaId: a.mediaId, bytes: a.bytes, status: 'ready' as const, meta: a.meta, position: (pos?.n ?? 0) + n })))
      .returning({ id: mediaProjectAssets.id });
    await tx.execute(sql`update media_projects set updated_at = now() where id = ${id}`);
    return { ids: rows.map((x) => x.id) };
  });
  if (!r || 'full' in r) {
    await dropUnusedMedia(userId, saved.map((a) => a.mediaId));
    return r ? { error: ASSETS_FULL[r.full!], code: 'LIMIT' } : NOT_FOUND;
  }
  for (const k of new Set(saved.map((a) => (logo ? 'logo' : a.kind)))) await recordMedia(userId, 'asset_imported', { project: id, detail: k });
  return { ok: true, added: r.ids.map((aid, n) => ({ id: aid, kind: saved[n]!.kind, name: saved[n]!.name })), warnings, ...(hevc.length ? { hevc } : {}) };
}

/**
 * 프로젝트에서 파일 하나 빼기 (모델은 아니다). 저장된 장면이 그 파일을 쓰면 빼지 않는다 (IN_USE — 장면 · 얹은 것에서 먼저 뺀다).
 * 쓰지 않으면 스냅샷의 자산 목록에서도 지운다(revision은 그대로 — 열린 편집기와 충돌하지 않게, 편집기도 같은 것을 지운다).
 * 이 프로젝트에 올린 파일은 다른 프로젝트(복제본) · 작품 갤러리가 쓰지 않으면 함께 지운다. 작품에서 가져온 사진은 작품에 그대로 남는다
 */
export async function removeProjectAsset(userId: string, id: unknown, assetId: unknown): Promise<ProjectResult> {
  if (!isUuid(id) || !isUuid(assetId)) return NOT_FOUND;
  const r = await db.transaction(async (tx): Promise<ProjectError | { mediaId: string | null }> => {
    const [p] = await tx.execute(sql`select snapshot from media_projects where id = ${id} and owner_id = ${userId} for update`) as unknown as { snapshot: ProjectSnapshot | null }[];
    if (!p) return NOT_FOUND;
    const [a] = await tx.execute(sql`select id, kind, media_id, (meta->>'uploaded')::boolean as uploaded from media_project_assets where id = ${assetId} and project_id = ${id}`) as unknown as
      { id: string; kind: string; media_id: string | null; uploaded: boolean | null }[];
    if (!a || a.kind === 'model') return { error: 'That file wasn’t found.', code: 'NOT_FOUND' };
    if (p.snapshot && Array.isArray(p.snapshot.scenes) && assetInUse(p.snapshot, a.id)) {
      return { error: 'This file is used in the video. Take it out of the scenes and elements first.', code: 'IN_USE' };
    }
    await tx.execute(sql`delete from media_project_assets where id = ${a.id}`);
    if (p.snapshot && Array.isArray(p.snapshot.assets)) await tx.execute(sql`update media_projects set snapshot = ${JSON.stringify(forgetAsset(p.snapshot, a.id))}::jsonb, updated_at = now() where id = ${id}`);
    else await tx.execute(sql`update media_projects set updated_at = now() where id = ${id}`);
    return { mediaId: a.uploaded ? a.media_id : null };
  });
  if ('error' in r) return r;
  if (r.mediaId) await dropUnusedMedia(userId, [r.mediaId]);
  return { ok: true };
}

/** 로고 정하기 · 풀기: 이 프로젝트의 사진 하나(assetId) 또는 null. 장면 그래프는 그대로 — 얹는 것은 Elements에서 */
export async function setProjectLogo(userId: string, id: unknown, assetId: unknown): Promise<ProjectResult> {
  if (!isUuid(id) || (assetId !== null && !isUuid(assetId))) return NOT_FOUND;
  return db.transaction(async (tx): Promise<ProjectResult> => {
    const [p] = await tx.execute(sql`select 1 from media_projects where id = ${id} and owner_id = ${userId} for update`) as unknown as unknown[];
    if (!p) return NOT_FOUND;
    if (assetId !== null) {
      const [a] = await tx.execute(sql`select 1 from media_project_assets where id = ${assetId} and project_id = ${id} and kind = 'image' and status = 'ready'`) as unknown as unknown[];
      if (!a) return { error: 'Choose a photo from this project for the logo.', code: 'BAD_INPUT' };
    }
    await tx.execute(sql`update media_project_assets set meta = meta - 'role' where project_id = ${id} and meta->>'role' = 'logo'`);
    if (assetId !== null) await tx.execute(sql`update media_project_assets set meta = meta || '{"role":"logo"}'::jsonb where id = ${assetId}`);
    await tx.execute(sql`update media_projects set updated_at = now() where id = ${id}`);
    return { ok: true };
  });
}

export { templateOf };
