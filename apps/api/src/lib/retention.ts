// 보관 기간이 지난 개인정보를 지우거나 알아볼 수 없게 바꾼다 (워커의 정리 작업, apps/worker/src/sweep.ts). 기간은 retention-config
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from './db';
import { RETENTION } from './retention-config';
import { remove } from './storage';

const DAY = 86_400_000;

export async function sweepRetention(now = Date.now()): Promise<void> {
  const before = (days: number) => new Date(now - days * DAY).toISOString();

  // 1. 방문자 구분 값: 날짜별 해시를 한 번 더 섞는다. 섞는 값은 버리므로 원래 값을 알 수 없고, 같은 날 같은 방문자는 그대로 하나로 세진다 ('x:'는 이미 바꾼 줄)
  const oldDay = before(RETENTION.visitorDays).slice(0, 10);
  const salt = randomBytes(32).toString('hex');
  for (const table of ['analytics_events', 'page_views', 'invite_signups']) {
    await db.execute(sql`update ${sql.identifier(table)} set visitor = 'x:' || encode(sha256(convert_to(${salt} || visitor, 'UTF8')), 'hex')
      where day < ${oldDay} and visitor is not null and visitor not like 'x:%'`);
  }

  // 2. 끝난 문의 · 의견 (답장 · 첨부 · 상태 기록은 따라 지워진다)
  const support = before(RETENTION.supportDays);
  await db.execute(sql`delete from support_requests where status = 'closed' and updated_at < ${support}::timestamptz`);
  const files = await db.execute(sql`select a.file_path as key from feedback_attachments a join feedbacks f on f.id = a.feedback_id
    where f.status in ('done', 'declined') and f.updated_at < ${support}::timestamptz`) as unknown as { key: string }[];
  await db.execute(sql`delete from feedbacks where status in ('done', 'declined') and updated_at < ${support}::timestamptz`);
  for (const f of files) await remove(f.key).catch((e) => console.error('[retention] file', e));
  await db.execute(sql`delete from creator_feedback where status = 'read' and coalesce(read_at, created_at) < ${support}::timestamptz`);

  // 3. 끝난 신고 · 이의 제기, 감사 로그
  const report = before(RETENTION.reportDays);
  await db.execute(sql`delete from reports where status in ('reviewed', 'dismissed', 'actioned') and coalesce(resolved_at, created_at) < ${report}::timestamptz`);
  await db.execute(sql`delete from appeals where status <> 'open' and coalesce(decided_at, created_at) < ${report}::timestamptz`);
  await db.execute(sql`delete from audit_log where created_at < ${before(RETENTION.auditDays)}::timestamptz`);

  // 4. 클로즈 베타가 끝나고 기간이 지나면 참여 기록 (마지막 전환이 CBT가 아닌 단계이고, CBT를 벗어난 지 오래됐을 때만)
  await db.execute(sql`delete from cbt_access where
    (select to_phase from service_phase_log order by id desc limit 1) <> 'CBT'
    and (select observed_at from service_phase_log where from_phase = 'CBT' and to_phase <> 'CBT' order by id desc limit 1) < ${before(RETENTION.cbtAfterEndDays)}::timestamptz`);
  // 참여 신청(0081)도 같은 때에: CBT가 끝나고 기간이 지났으면 신청 기록을 모두 지운다 (그 전의 기한 만료는 sweepWaitlist가 한다)
  await db.execute(sql`delete from cbt_applications where
    (select to_phase from service_phase_log order by id desc limit 1) <> 'CBT'
    and (select observed_at from service_phase_log where from_phase = 'CBT' and to_phase <> 'CBT' order by id desc limit 1) < ${before(RETENTION.cbtAfterEndDays)}::timestamptz`);
}
