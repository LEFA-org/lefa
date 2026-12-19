// Photo Mode 분석 이벤트 (S-B · 0066 · PRD 6 "측정 이벤트"): photo_opened · composition_selected · capture_requested · render_finished · result_saved · photo_applied · photo_downloaded · photo_failed.
// 정책 · 목록은 docs/analytics-events.md "Photo Mode". 모두 창작자 본인의 일이라 owner = 본인, 대상은 본인 작품(project) 하나 — 원본 파일 · 이미지 내용 · 작품명 · 촬영 설정은 남기지 않는다.
// - 일이 곧 이벤트인 것은 서버가 그 자리에서 남긴다: result_saved (lib/photo-results savePhotoResult) · photo_applied (applyPhotoResults)
// - 브라우저에만 있는 일(열기 · 구도 고르기 · 촬영 요청 · 렌더 끝 · 내려받기 · 실패)은 POST /api/events — 받는 모양은 parsePhotoClientEvent 한 곳
// - 보충(detail)은 정해 둔 낱말만: 단계 · 걸린 시간(100ms 묶음) · 기기 등급 · 부품 수 구간 · 오류 코드. 어떤 말이든 그대로 받지 않는다
import { sql } from 'drizzle-orm';
import { PHOTO_EVENT_KINDS, type AnalyticsEventKind } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { shootable } from './visibility';

/** 브라우저가 보낼 수 있는 Photo Mode 이벤트 (CLIENT_KINDS의 일부) — result_saved · photo_applied는 서버만 */
export const PHOTO_CLIENT_KINDS = ['photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'photo_downloaded', 'photo_failed'] as const;
export type PhotoClientKind = (typeof PHOTO_CLIENT_KINDS)[number];
export const isPhotoClientKind = (v: unknown): v is PhotoClientKind => typeof v === 'string' && (PHOTO_CLIENT_KINDS as readonly string[]).includes(v);
export const isPhotoKind = (v: unknown): v is AnalyticsEventKind => typeof v === 'string' && (PHOTO_EVENT_KINDS as readonly string[]).includes(v);

/** 어느 단계에서 났나 (photo_failed · 소요 시간의 이름표) */
export const PHOTO_STAGES = ['open', 'composition', 'render', 'save', 'apply', 'download'] as const;
/** 기기 등급 (기기 · 브라우저 묶음 client와 별개로, 뷰어가 잰 성능) · 부품 수 구간 */
export const PHOTO_TIERS = ['low', 'mid', 'high'] as const;
export const PHOTO_PART_BANDS = ['lt100', '100-999', '1000-4999', '5000plus'] as const;
const MAX_MS = 600_000;

/** 보충 입력: 모두 선택. 정해 둔 낱말 · 숫자 범위 밖이면 거절 */
export type PhotoDetail = { stage?: (typeof PHOTO_STAGES)[number]; ms?: number; tier?: (typeof PHOTO_TIERS)[number]; parts?: (typeof PHOTO_PART_BANDS)[number]; code?: string };
export type PhotoClientEvent = { kind: PhotoClientKind; projectId: string; detail: string | null };

/** 보충을 한 줄로 (analytics_events.detail, 점으로 이어 64자 안): stage.ms2400.tier.parts.code — 빠진 칸은 건너뛴다 */
export function photoDetail(d: PhotoDetail): string | null {
  const parts = [d.stage, d.ms === undefined ? undefined : `ms${Math.round(d.ms / 100) * 100}`, d.tier, d.parts, d.code].filter((x): x is string => !!x);
  return parts.length ? parts.join('.').slice(0, 64) : null;
}

/** POST /api/events 본문 → Photo Mode 이벤트 (순수). 모양이 틀리면 error (400). 대상은 { kind: 'project', id } 하나 (주인인지는 부르는 쪽이 DB로 본다) */
export function parsePhotoClientEvent(body: { kind?: unknown; target?: unknown; detail?: unknown }): PhotoClientEvent | { error: string } {
  const kind = body.kind;
  if (!isPhotoClientKind(kind)) return { error: 'That event kind isn’t accepted here.' };
  const t = body.target as { kind?: unknown; id?: unknown } | null | undefined;
  if (!t || typeof t !== 'object' || t.kind !== 'project' || !isUuid(t.id)) return { error: 'That target isn’t valid.' };
  const d = body.detail;
  if (d === undefined || d === null) return { kind, projectId: t.id, detail: null };
  if (typeof d !== 'object' || Array.isArray(d)) return { error: 'That event isn’t valid.' };
  const x = d as Record<string, unknown>;
  const bad = { error: 'That event isn’t valid.' };
  if (Object.keys(x).some((k) => !['stage', 'ms', 'tier', 'parts', 'code'].includes(k))) return bad;
  if (x.stage !== undefined && !(PHOTO_STAGES as readonly unknown[]).includes(x.stage)) return bad;
  if (x.tier !== undefined && !(PHOTO_TIERS as readonly unknown[]).includes(x.tier)) return bad;
  if (x.parts !== undefined && !(PHOTO_PART_BANDS as readonly unknown[]).includes(x.parts)) return bad;
  if (x.ms !== undefined && (typeof x.ms !== 'number' || !Number.isFinite(x.ms) || x.ms < 0 || x.ms > MAX_MS)) return bad;
  if (x.code !== undefined && (typeof x.code !== 'string' || !/^[a-z0-9_]{1,24}$/.test(x.code))) return bad;
  return { kind, projectId: t.id, detail: photoDetail(x as PhotoDetail) };
}

/** 브라우저가 가리킨 작품이 이 사람의 (보통) 작품인지 */
export async function ownPhotoWork(userId: string, id: string): Promise<boolean> {
  const [r] = await db.execute(sql`select 1 from projects where id = ${id} and owner_id = ${userId} and ${shootable('projects')}`) as unknown as unknown[];
  return !!r;
}
