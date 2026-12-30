// Ops › Waitlist: staff만 (아니면 404). 집계와 ID만 — 메일 주소는 내보내지 않는다
import { sql } from 'drizzle-orm';
import { requireStaff } from '@api/lib/auth';
import { phaseEntries, sendState } from '@api/lib/campaign';
import { db } from '@api/lib/db';
import { phase } from '@api/lib/service-phase';
import { studioWork } from '@api/lib/visibility';
import type { LoadArgs } from '@api/wire';

const q = async <T>(s: ReturnType<typeof sql>) => (await db.execute(s)) as unknown as T[];
type Count = { key: string; n: number };

// 발송 화면의 거르기: 손볼 것(실패 · 모름) · 보냄 · 건너뜀 · 전체
const SEND_FILTERS = { attention: sql`status in ('failed', 'unknown')`, sent: sql`status = 'sent'`, skipped: sql`status = 'skipped'`, all: sql`true` } as const;
export type SendFilter = keyof typeof SEND_FILTERS;

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const day = sp.period === '24h';
  const recent = day ? sql`and created_at >= now() - interval '24 hours'` : sql``;
  const filter: SendFilter = sp.s && sp.s in SEND_FILTERS ? sp.s as SendFilter : 'attention';
  const [byStatus, byType, byEntry, channels, deliveries, problems, campaigns, first, history, start] = await Promise.all([
    q<Count>(sql`select status as key, count(*)::int as n from waitlist_signups where true ${recent} group by 1 order by 1`),
    q<Count>(sql`select coalesce(creator_type, 'unset') as key, count(*)::int as n from waitlist_signups where status = 'active' ${recent} group by 1 order by 1`),
    q<Count>(sql`select entry as key, count(*)::int as n from waitlist_signups where true ${recent} group by 1 order by 1`),
    // 전환율: 그날의 방문자(해시) 가운데 신청이 생긴 비율. 유입처는 그날 처음 본 화면의 것
    q<{ source: string | null; medium: string | null; campaign: string | null; content: string | null; sessions: number; signups: number }>(sql`
      with visits as (select distinct on (day, visitor) day, visitor, source, medium, campaign, content from analytics_events
          where kind in ('landing_view', 'public_work_view', 'waitlist_open') and visitor is not null ${recent} order by day, visitor, id),
        made as (select distinct day, visitor from analytics_events where kind = 'waitlist_created' and visitor is not null)
      select v.source, v.medium, v.campaign, v.content, count(*)::int as sessions, count(m.visitor)::int as signups
      from visits v left join made m on m.day = v.day and m.visitor = v.visitor group by 1, 2, 3, 4 order by sessions desc limit 200`),
    q<Count>(sql`select status as key, count(*)::int as n from mail_deliveries group by 1 order by 1`),
    q<{ id: string; signupId: string; status: string; errorCode: string | null; attempts: number; attemptedAt: string | null; providerMessageId: string | null }>(sql`
      select id, signup_id as "signupId", status, error_code as "errorCode", attempts, attempted_at as "attemptedAt", provider_message_id as "providerMessageId" from mail_deliveries
      where ${SEND_FILTERS[filter]} order by attempted_at desc nulls last, id limit 200`),
    q<{ id: string; status: string; startedAt: string | null; finishedAt: string | null }>(sql`select id, status, started_at as "startedAt", finished_at as "finishedAt" from mail_campaigns where kind = 'obt_open'`),
    // obt_first_project: 첫 OBT 뒤에 가입한 계정과, 그중 작품을 하나라도 만든 계정 (신청과는 잇지 않는다)
    q<{ signedUp: number; firstProject: number }>(sql`
      select count(*)::int as "signedUp", (count(*) filter (where exists (select 1 from projects p where p.owner_id = u.id and ${studioWork('p')})))::int as "firstProject"
      from users u where u.created_at >= (select min(observed_at) from service_phase_log where to_phase = 'OBT')`),
    // 단계 이력 (Ops › Launch) · 지금까지의 시작일
    q<{ id: number; fromPhase: string | null; toPhase: string; observedAt: string; confirmedAt: string | null; result: string | null; note: string; actor: string | null }>(sql`
      select l.id::int as id, l.from_phase as "fromPhase", l.to_phase as "toPhase", l.observed_at as "observedAt", l.confirmed_at as "confirmedAt", l.result, l.note,
        (select display_name from profiles where user_id = l.actor_id) as actor from service_phase_log l order by l.id desc limit 20`),
    q<{ since: string | null }>(sql`select least((select min(observed_at) from service_phase_log), (select min(created_at) from waitlist_signups)) as since`),
  ]);
  const { latest, obt } = await phaseEntries();
  const entry = (r: typeof latest) => (r ? { id: r.id, toPhase: r.toPhase, observedAt: r.observedAt, result: r.result, note: r.note } : null);
  return {
    phase: phase(), sendState: await sendState(), latest: entry(latest), obt: entry(obt),
    signups: { byStatus, byType, byEntry }, channels, campaign: campaigns[0] ?? null, deliveries, problems, obtFirstProject: first[0]!,
    period: day ? '24h' as const : 'all' as const, filter, since: start[0]?.since ?? null, history,
  };
}
