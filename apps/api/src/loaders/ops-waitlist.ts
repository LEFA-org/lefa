// Ops › Waitlist: staff만 (아니면 404). 집계와 ID만 — 메일 주소는 내보내지 않는다
import { sql } from 'drizzle-orm';
import { requireStaff } from '@api/lib/auth';
import { phaseEntries, sendState } from '@api/lib/campaign';
import { db } from '@api/lib/db';
import { phase } from '@api/lib/service-phase';
import { studioWork } from '@api/lib/visibility';

const q = async <T>(s: ReturnType<typeof sql>) => (await db.execute(s)) as unknown as T[];
type Count = { key: string; n: number };

export async function load() {
  await requireStaff();
  const [byStatus, byType, byEntry, channels, deliveries, problems, campaigns, first] = await Promise.all([
    q<Count>(sql`select status as key, count(*)::int as n from waitlist_signups group by 1 order by 1`),
    q<Count>(sql`select coalesce(creator_type, 'unset') as key, count(*)::int as n from waitlist_signups where status = 'active' group by 1 order by 1`),
    q<Count>(sql`select entry as key, count(*)::int as n from waitlist_signups group by 1 order by 1`),
    // 전환율: 그날의 방문자(해시) 가운데 신청이 생긴 비율. 유입처는 그날 처음 본 화면의 것
    q<{ source: string | null; medium: string | null; campaign: string | null; content: string | null; sessions: number; signups: number }>(sql`
      with visits as (select distinct on (day, visitor) day, visitor, source, medium, campaign, content from analytics_events
          where kind in ('landing_view', 'public_work_view', 'waitlist_open') and visitor is not null order by day, visitor, id),
        made as (select distinct day, visitor from analytics_events where kind = 'waitlist_created' and visitor is not null)
      select v.source, v.medium, v.campaign, v.content, count(*)::int as sessions, count(m.visitor)::int as signups
      from visits v left join made m on m.day = v.day and m.visitor = v.visitor group by 1, 2, 3, 4 order by sessions desc limit 200`),
    q<Count>(sql`select status as key, count(*)::int as n from mail_deliveries group by 1 order by 1`),
    q<{ id: string; signupId: string; status: string; errorCode: string | null; attempts: number; attemptedAt: string | null }>(sql`
      select id, signup_id as "signupId", status, error_code as "errorCode", attempts, attempted_at as "attemptedAt" from mail_deliveries
      where status in ('failed', 'unknown') order by attempted_at desc nulls last limit 200`),
    q<{ id: string; status: string; startedAt: string | null; finishedAt: string | null }>(sql`select id, status, started_at as "startedAt", finished_at as "finishedAt" from mail_campaigns where kind = 'obt_open'`),
    // obt_first_project: 첫 OBT 뒤에 가입한 계정과, 그중 작품을 하나라도 만든 계정 (신청과는 잇지 않는다)
    q<{ signedUp: number; firstProject: number }>(sql`
      select count(*)::int as "signedUp", (count(*) filter (where exists (select 1 from projects p where p.owner_id = u.id and ${studioWork('p')})))::int as "firstProject"
      from users u where u.created_at >= (select min(observed_at) from service_phase_log where to_phase = 'OBT')`),
  ]);
  const { latest, obt } = await phaseEntries();
  const entry = (r: typeof latest) => (r ? { id: r.id, toPhase: r.toPhase, observedAt: r.observedAt, result: r.result, note: r.note } : null);
  return {
    phase: phase(), sendState: await sendState(), latest: entry(latest), obt: entry(obt),
    signups: { byStatus, byType, byEntry }, channels, campaign: campaigns[0] ?? null, deliveries, problems, obtFirstProject: first[0]!,
  };
}
