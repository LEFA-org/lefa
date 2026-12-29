// Media Lab 퍼널 이벤트 (0059 · PRD 6 · E-01 ~ 08 · E-15 · W1D의 보관 · 들어온 곳). 정책 · 목록은 docs/analytics-events.md "Media Lab"
// - 일이 곧 이벤트인 것은 서버가 그 자리에서 남긴다: 프로젝트 만들기 · 템플릿 · 파일 더하기 · 보관 · 렌더 요청/성공/실패 (recordMedia)
// - 브라우저에만 있는 일(Media Lab 열기 · 들어온 곳 · 미리보기 재생 · 다시 열기)은 POST /api/events — 받는 모양은 parseMediaClientEvent 한 곳
// - 모두 창작자 본인의 일이라 owner = 본인. 남기지 못해도 액션은 그대로 (recordEvent는 던지지 않는다)
import { sql } from 'drizzle-orm';
import { ANALYTICS_MATERIALS, type AnalyticsEventKind, type AnalyticsFormat, type AnalyticsMaterial, type MEDIA_FLOW_EVENT_KINDS } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { db } from './db';
import { errorCodeOf } from './media-export/render-plan';
import { formatOf } from './media-recommend';

/** 브라우저가 보낼 수 있는 Media Lab 이벤트 (CLIENT_KINDS의 일부) */
export const MEDIA_CLIENT_KINDS = ['media_opened', 'media_entry_clicked', 'preview_played', 'project_reopened', 'assets_selected', 'preview_ready', 'export_finished', 'export_failed'] as const;
export type MediaClientKind = (typeof MEDIA_CLIENT_KINDS)[number];
export const isMediaClientKind = (v: unknown): v is MediaClientKind => typeof v === 'string' && (MEDIA_CLIENT_KINDS as readonly string[]).includes(v);
/** "Make a video"를 누른 곳: 작품 페이지 ⋯ 메뉴 · Work editor · 내 Media(허브)의 New project */
export const ENTRY_SOURCES = ['work_page', 'work_editor', 'hub'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

export type MediaClientEvent =
  | { kind: 'media_opened' }
  | { kind: 'media_entry_clicked'; detail: EntrySource }
  | { kind: 'preview_played' | 'project_reopened'; projectId: string }
  | { kind: 'assets_selected'; material: AnalyticsMaterial }
  | { kind: 'preview_ready'; projectId: string; elapsedMs: number }
  /** 브라우저가 만드는 카드뉴스 ZIP만 (다른 내보내기는 서버가 남긴다) */
  | { kind: 'export_finished' | 'export_failed'; projectId: string; elapsedMs: number };
/** "첫 미리보기까지 걸린 시간"이 이보다 길면 자리를 비운 것으로 보고 받지 않는다. TBD */
export const PREVIEW_ELAPSED_MAX_MS = 3_600_000;

/**
 * POST /api/events 본문 → Media Lab 이벤트 (순수). 모양이 틀리면 error (400).
 * 열기 · 들어온 곳은 대상이 없고, 미리보기 · 다시 열기는 대상이 { kind: 'media_project', id } 하나. 주인인지는 부르는 쪽이 DB로 본다
 */
export function parseMediaClientEvent(body: { kind?: unknown; target?: unknown; detail?: unknown; elapsed?: unknown }): MediaClientEvent | { error: string } {
  const kind = body.kind;
  if (!isMediaClientKind(kind)) return { error: 'That event kind isn’t accepted here.' };
  const t = body.target as { kind?: unknown; id?: unknown } | null | undefined;
  if (kind === 'assets_selected') {
    if (t != null) return { error: 'That target isn’t valid.' };
    return (ANALYTICS_MATERIALS as readonly unknown[]).includes(body.detail) ? { kind, material: body.detail as AnalyticsMaterial } : { error: 'That event isn’t valid.' };
  }
  if (kind === 'media_opened' || kind === 'media_entry_clicked') {
    if (t != null) return { error: 'That target isn’t valid.' };
    if (kind === 'media_opened') return body.detail == null ? { kind } : { error: 'That event isn’t valid.' };
    return (ENTRY_SOURCES as readonly unknown[]).includes(body.detail) ? { kind, detail: body.detail as EntrySource } : { error: 'That event isn’t valid.' };
  }
  if (!t || typeof t !== 'object' || t.kind !== 'media_project' || !isUuid(t.id)) return { error: 'That target isn’t valid.' };
  if (body.detail != null) return { error: 'That event isn’t valid.' };
  if (kind === 'preview_played' || kind === 'project_reopened') return { kind, projectId: t.id };
  const ms = body.elapsed;
  return typeof ms === 'number' && Number.isInteger(ms) && ms >= 0 ? { kind, projectId: t.id, elapsedMs: Math.min(ms, PREVIEW_ELAPSED_MAX_MS) } : { error: 'That event isn’t valid.' };
}

/** 브라우저가 가리킨 프로젝트가 이 사람 것인지. reopened면 만든 날(UTC)이 오늘보다 앞이어야 한다 — 같은 날 다시 연 것은 "다시 열기"가 아니다 */
export async function ownMediaProject(userId: string, id: string, reopened: boolean): Promise<boolean> {
  const [r] = await db.execute(sql`select 1 from media_projects mp where mp.id = ${id} and mp.owner_id = ${userId}
    ${reopened ? sql`and (mp.created_at at time zone 'UTC')::date < (now() at time zone 'UTC')::date` : sql``}`) as unknown as unknown[];
  return !!r;
}

/** 렌더 실패 사유 → 묶을 코드 (소문자, MEDIA_ERROR_CODES 중 하나 또는 'other'). 사유 원문은 이벤트에 남기지 않는다 */
export const renderFailCode = (reason: string | null | undefined): string => errorCodeOf(reason)?.toLowerCase() ?? 'other';

type ServerKind = Extract<AnalyticsEventKind, 'media_project_created' | 'asset_imported' | 'template_applied' | 'media_project_archived' | 'render_requested' | 'render_succeeded' | 'render_failed'>;
/**
 * 창작자 본인의 Media Lab 일을 남긴다 (서버). 대상: Media Lab 프로젝트가 있으면 그것, 없으면(예전 회전 영상) 작품. jobId는 렌더 이벤트만.
 * 기다리지만 던지지 않는다 — false면 남기지 못한 것 (부른 액션은 그대로 성공)
 */
export async function recordMedia(userId: string, kind: ServerKind, o: { project?: string | null; work?: string | null; detail?: string | null; jobId?: string | null } = {}): Promise<boolean> {
  const target = o.project ? { kind: 'media_project' as const, id: o.project } : o.work ? { kind: 'project' as const, id: o.work } : null;
  return recordEvent({ kind, ownerId: userId, viewerId: userId, target, detail: o.detail ?? null, linkId: o.jobId ?? null });
}

// ── 제작 흐름 (PRD v3.1 6절 · 0074): 익명 세션 · 자료 종류 · 형식 · 경과 시간 · 오류 코드만 ──
/**
 * 남긴다. owner · 대상을 넣지 않는다 — 계정 · 작업과 잇지 않는 그날의 익명 키(visitor)뿐이다. 던지지 않는다.
 * viewerId는 익명 키를 만드는 데만 쓴다
 */
export async function recordFlow(viewerId: string, kind: (typeof MEDIA_FLOW_EVENT_KINDS)[number], o: { material?: AnalyticsMaterial | null; format?: AnalyticsFormat | null; elapsedMs?: number | null; code?: string | null } = {}): Promise<boolean> {
  return recordEvent({ kind, viewerId, material: o.material ?? null, format: o.format ?? null, elapsedMs: o.elapsedMs ?? null, detail: o.code ?? null });
}

/** 내 작업의 자료 종류 · 형식 (없거나 남의 것이면 null). 작업의 이름 · 내용은 읽지 않는다 */
export async function flowOfProject(userId: string, projectId: string | null | undefined): Promise<{ material: AnalyticsMaterial; format: AnalyticsFormat } | null> {
  if (!projectId || !isUuid(projectId)) return null;
  const [r] = await db.execute(sql`select kind, template, source_kind, snapshot->>'viewpointFormat' as points from media_projects where id = ${projectId} and owner_id = ${userId}`)
    .catch(() => []) as unknown as { kind: 'video' | 'image'; template: string; source_kind: AnalyticsMaterial; points: string | null }[];
  if (!r) return null;
  const format = formatOf({ kind: r.kind, template: r.template });
  return { material: r.source_kind, format: r.points === 'card-news' || format === 'carousel' ? 'card-news' : format };
}
