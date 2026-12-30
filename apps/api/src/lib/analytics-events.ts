// 분석 이벤트를 남긴다 (S0 기반, S1에서 연결 — 어디서 부르는지는 docs/analytics-events.md의 "연결 현황"). 정책 · 이벤트 목록 · 개인정보도 그 문서
// 원칙: 자체 수집만, IP · 브라우저 정보는 저장하지 않는다(그날의 소금으로 만든 해시만), 봇 · 주인 본인은 세지 않는다,
// 그리고 어떤 경우에도 부른 쪽에 오류를 던지지 않는다 — 세지 못해도 화면 · 액션은 그대로여야 한다
import { sql } from 'drizzle-orm';
import { ANALYTICS_EVENT_KINDS, ANALYTICS_FORMATS, ANALYTICS_MATERIALS, ANALYTICS_TARGET_KINDS, MEDIA_FLOW_EVENT_KINDS, analyticsEvents, type AnalyticsEventKind, type AnalyticsFormat, type AnalyticsMaterial, type AnalyticsTargetKind } from '@lefa/db';
import { headers } from '../request';
import { clientIpOf } from './client-ip';
import { attribution, cleanLabel, clientClass, countryOf, dayKey, hostOf, isBot, visitorHash, visitorWho } from './analytics-normalize';
import { hasAccess } from './cbt-access';
import { db } from './db';
import { gated } from './service-phase';
import { postPublic, projectReachable, suspended } from './visibility';

const KINDS: ReadonlySet<string> = new Set(ANALYTICS_EVENT_KINDS);
const TARGETS: ReadonlySet<string> = new Set(ANALYTICS_TARGET_KINDS);
const FLOW: ReadonlySet<string> = new Set(MEDIA_FLOW_EVENT_KINDS);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/**
 * 방문한 사람이 만드는 이벤트 — 창작자 본인의 것과 봇은 세지 않고, 브라우저 정보가 없으면 버린다.
 * 나머지(가입 · 가져오기 · 공개 · Media Lab)는 창작자 본인이 한 일이라 본인의 것도 센다
 */
export const AUDIENCE_KINDS: ReadonlySet<AnalyticsEventKind> = new Set(['landing_view', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'share_clicked', 'external_link_clicked', 'parts_exported', 'invite_opened', 'public_work_view', 'waitlist_open']);
/** 대기 신청 퍼널(0080): 참여자 · staff의 방문 · 신청은 세지 않는다. landing_view는 CBT · 닫힘에서만 (RELEASE는 지금 그대로) */
const OUTSIDER_KINDS: ReadonlySet<AnalyticsEventKind> = new Set(['public_work_view', 'waitlist_open', 'waitlist_created', 'waitlist_cancelled']);
async function insider(userId: string): Promise<boolean> {
  const rows = await db.execute(sql`select 1 from users where id = ${userId} and role = 'staff'`) as unknown as unknown[];
  return rows.length > 0 || hasAccess(userId);
}
/**
 * 브라우저가 POST /api/events로 보낼 수 있는 것. 나머지는 서버가 일이 끝난 자리에서 직접 남긴다 (브라우저가 "공개했다"고 말하게 두지 않는다).
 * Media Lab은 브라우저에만 있는 일(열기 · 들어온 곳 · 미리보기 재생 · 다시 열기 — lib/media-events)만. media_rendered는 0059부터 받지 않는다 — 서버가 render_succeeded를 남긴다
 */
export const CLIENT_KINDS: ReadonlySet<AnalyticsEventKind> = new Set(['landing_view', 'share_clicked', 'external_link_clicked', 'parts_exported', 'media_downloaded', 'waitlist_open',
  'media_opened', 'media_entry_clicked', 'preview_played', 'project_reopened', 'assets_selected', 'preview_ready', 'export_finished', 'export_failed',
  // Photo Mode (0066): 브라우저에만 있는 일 — lib/photo-events. PHOTO_MODE가 꺼져 있으면 POST /api/events가 거절한다
  'photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'photo_downloaded', 'photo_failed']);
/** 렌더 이벤트 (0059): link_id = 그 작업(media_jobs.id)이라 걸린 시간을 읽을 수 있다 */
export const RENDER_KINDS: ReadonlySet<AnalyticsEventKind> = new Set(['render_requested', 'render_succeeded', 'render_failed']);
/** 기기 · 브라우저 묶음(client)을 남기는 종류 — 어느 브라우저에서 렌더 · 미리보기가 되는지 (N-13). 그 밖은 null */
export const CLIENT_CLASS_KINDS: ReadonlySet<AnalyticsEventKind> = new Set([...RENDER_KINDS, 'preview_played', 'render_finished', 'photo_failed']);

export type EventInput = {
  kind: AnalyticsEventKind;
  target?: { kind: AnalyticsTargetKind; id: string } | null;
  /** 이 이벤트가 누구의 것(창작자)에 관한 것인지 */
  ownerId?: string | null;
  /** 이벤트를 일으킨 로그인한 사람 (없으면 방문자) */
  viewerId?: string | null;
  referrer?: unknown; utmSource?: unknown; utmMedium?: unknown; utmCampaign?: unknown; utmContent?: unknown;
  /** 보충 한 마디: 외부 링크는 도착지 주소(호스트만 남긴다), 그 밖은 짧은 이름 (copy_link · csv …) */
  detail?: unknown;
  /** 작품 외부 링크(external_links)를 누른 것이면 그 링크 id — 링크별 · 기간별 클릭 (S3). invite_opened면 초대 링크(invite_links) id, 렌더 이벤트면 작업(media_jobs) id */
  linkId?: string | null;
  /** 제작 흐름 이벤트(0074)의 자료 종류 · 형식 · 경과 시간(ms) — 다른 종류에서는 버린다 */
  material?: AnalyticsMaterial | null; format?: AnalyticsFormat | null; elapsedMs?: number | null;
};
export type EventContext = { ua: string; ip: string | null; country: string | null };

/** 요청 헤더에서 맥락을 읽는다 (요청 밖이면 비어 있다) */
export async function eventContext(h?: Headers): Promise<EventContext> {
  const hh = h ?? await headers().catch(() => new Headers());
  return { ua: hh.get('user-agent') ?? '', ip: clientIpOf(hh), country: countryOf(hh.get('cf-ipcountry')) };
}

const ownHosts = () => { try { const h = hostOf(process.env.APP_URL); return h ? [h] : []; } catch { return []; } };

/** 이벤트 하나를 남긴다. 남겼으면 true, 거르거나 실패하면 false — 던지지 않는다 */
export async function recordEvent(input: EventInput, ctx?: EventContext): Promise<boolean> {
  try {
    if (!KINDS.has(input.kind)) return false;
    const target = input.target ?? null;
    if (target && (!TARGETS.has(target.kind) || !isUuid(target.id))) return false;
    const ownerId = input.ownerId ?? null;
    if (ownerId && !isUuid(ownerId)) return false;
    const linkId = input.linkId ?? null;
    if (linkId && ((input.kind !== 'external_link_clicked' && input.kind !== 'invite_opened' && !RENDER_KINDS.has(input.kind)) || !isUuid(linkId))) return false;
    const audience = AUDIENCE_KINDS.has(input.kind);
    if (audience && ownerId && input.viewerId === ownerId) return false;
    if ((OUTSIDER_KINDS.has(input.kind) || (input.kind === 'landing_view' && gated())) && input.viewerId && await insider(input.viewerId)) return false;
    const c = ctx ?? await eventContext();
    if (isBot(c.ua, !audience)) return false;
    const day = dayKey();
    const visitor = input.viewerId || c.ua ? visitorHash(day, visitorWho(input.viewerId ?? null, c.ip, c.ua)) : null;
    const a = attribution({ referrer: input.referrer, utmSource: input.utmSource, utmMedium: input.utmMedium, utmCampaign: input.utmCampaign }, ownHosts());
    const detail = input.kind === 'external_link_clicked' ? hostOf(input.detail) : cleanLabel(input.detail);
    const flow = !FLOW.has(input.kind) ? {} : {
      material: ANALYTICS_MATERIALS.find((m) => m === input.material) ?? null, format: ANALYTICS_FORMATS.find((f) => f === input.format) ?? null,
      elapsedMs: Number.isFinite(input.elapsedMs) && input.elapsedMs! >= 0 ? Math.min(2_147_483_647, Math.round(input.elapsedMs!)) : null,
    };
    const rows = await db.insert(analyticsEvents).values({
      ...flow,
      kind: input.kind, targetKind: target?.kind ?? null, targetId: target?.id ?? null, ownerId, day, visitor, ...a, content: cleanLabel(input.utmContent), country: c.country, detail, linkId,
      client: CLIENT_CLASS_KINDS.has(input.kind) ? clientClass(c.ua) : null,
    }).onConflictDoNothing().returning({ id: analyticsEvents.id }); // 조회류는 한 사람이 그날 한 번 — 이미 있으면 거른다
    return rows.length > 0;
  } catch { return false; }
}

/**
 * 화면 데이터를 읽을 때 남기는 조회 (S3: work_view · post_view · profile_view · parts_viewed · public_work_view — 하루 한 사람 한 번은 DB가 거른다).
 * 유입처는 그 화면을 부른 요청의 referer(SSR이 넘긴다)와 주소의 utm_*. 기다리지 않아도 되게 던지지 않는다
 */
export async function recordPageView(kind: 'work_view' | 'post_view' | 'profile_view' | 'parts_viewed' | 'public_work_view', target: { kind: AnalyticsTargetKind; id: string }, ownerId: string, viewerId: string | null, sp: Record<string, string | undefined>): Promise<boolean> {
  try {
    const h = await headers();
    return await recordEvent({ kind, target, ownerId, viewerId, referrer: h.get('referer') ?? '', utmSource: sp.utm_source, utmMedium: sp.utm_medium, utmCampaign: sp.utm_campaign, utmContent: sp.utm_content }, await eventContext(h));
  } catch { return false; }
}

/** 브라우저가 가리킨 대상의 주인. 남이 열 수 있는 것만 (링크 공개 포함. 비공개 · 숨김 · 정지 · 없는 것은 null) — 브라우저가 말한 주인은 믿지 않는다 */
export async function publicTargetOwner(kind: AnalyticsTargetKind, id: string): Promise<string | null> {
  if (kind === 'media_project') return null; // Media Lab 프로젝트는 늘 주인만 본다 — 남이 가리킬 수 없다
  const rows = (kind === 'project' ? await db.execute(sql`select pr.owner_id as owner from projects pr where pr.id = ${id} and ${projectReachable()}`)
    : kind === 'post' ? await db.execute(sql`select po.author_id as owner from posts po where po.id = ${id} and ${postPublic()}`)
    : await db.execute(sql`select p.user_id as owner from profiles p where p.user_id = ${id} and not ${suspended(sql`p.user_id`)}`)) as unknown as { owner: string }[];
  return rows[0]?.owner ?? null;
}
