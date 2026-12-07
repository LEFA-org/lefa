// Media Lab 퍼널 이벤트 (0059 · PRD 6 · E-01 ~ 08 · E-15 · W1D의 보관 · 들어온 곳). 정책 · 목록은 docs/analytics-events.md "Media Lab"
// - 일이 곧 이벤트인 것은 서버가 그 자리에서 남긴다: 프로젝트 만들기 · 템플릿 · 파일 더하기 · 보관 · 렌더 요청/성공/실패 (recordMedia)
// - 브라우저에만 있는 일(Media Lab 열기 · 들어온 곳 · 미리보기 재생 · 다시 열기)은 POST /api/events — 받는 모양은 parseMediaClientEvent 한 곳
// - 모두 창작자 본인의 일이라 owner = 본인. 남기지 못해도 액션은 그대로 (recordEvent는 던지지 않는다)
import { sql } from 'drizzle-orm';
import type { AnalyticsEventKind } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { db } from './db';
import { errorCodeOf } from './media-export/render-plan';

/** 브라우저가 보낼 수 있는 Media Lab 이벤트 (CLIENT_KINDS의 일부) */
export const MEDIA_CLIENT_KINDS = ['media_opened', 'media_entry_clicked', 'preview_played', 'project_reopened'] as const;
export type MediaClientKind = (typeof MEDIA_CLIENT_KINDS)[number];
export const isMediaClientKind = (v: unknown): v is MediaClientKind => typeof v === 'string' && (MEDIA_CLIENT_KINDS as readonly string[]).includes(v);
/** "Make a video"를 누른 곳: 작품 페이지 ⋯ 메뉴 · Work editor · 내 Media(허브)의 New project */
export const ENTRY_SOURCES = ['work_page', 'work_editor', 'hub'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

export type MediaClientEvent =
  | { kind: 'media_opened' }
  | { kind: 'media_entry_clicked'; detail: EntrySource }
  | { kind: 'preview_played' | 'project_reopened'; projectId: string };

/**
 * POST /api/events 본문 → Media Lab 이벤트 (순수). 모양이 틀리면 error (400).
 * 열기 · 들어온 곳은 대상이 없고, 미리보기 · 다시 열기는 대상이 { kind: 'media_project', id } 하나. 주인인지는 부르는 쪽이 DB로 본다
 */
export function parseMediaClientEvent(body: { kind?: unknown; target?: unknown; detail?: unknown }): MediaClientEvent | { error: string } {
  const kind = body.kind;
  if (!isMediaClientKind(kind)) return { error: 'That event kind isn’t accepted here.' };
  const t = body.target as { kind?: unknown; id?: unknown } | null | undefined;
  if (kind === 'media_opened' || kind === 'media_entry_clicked') {
    if (t != null) return { error: 'That target isn’t valid.' };
    if (kind === 'media_opened') return body.detail == null ? { kind } : { error: 'That event isn’t valid.' };
    return (ENTRY_SOURCES as readonly unknown[]).includes(body.detail) ? { kind, detail: body.detail as EntrySource } : { error: 'That event isn’t valid.' };
  }
  if (!t || typeof t !== 'object' || t.kind !== 'media_project' || !isUuid(t.id)) return { error: 'That target isn’t valid.' };
  if (body.detail != null) return { error: 'That event isn’t valid.' };
  return { kind, projectId: t.id };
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
