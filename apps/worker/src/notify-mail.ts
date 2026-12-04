// 알림 메일: 메일을 켠 종류(Settings › Notifications)의 안 읽은 알림을 사람마다 한 통으로 묶어 보낸다
// 1분마다 돈다. 이틀 넘은 알림은 보내지 않는다 (워커가 오래 멈췄다 켜져도 옛날 것을 쏟지 않게)
// 핀 알림을 한 시간에 한 번으로 묶은 사람은, 가장 오래 기다린 핀이 한 시간이 넘었을 때 그동안의 핀을 같이 보낸다
import { inArray, sql } from 'drizzle-orm';
import { notifications, type Db, type NotificationPrefs } from '@lefa/db';
import { sendMailSoft } from '../../api/src/lib/outbox';
import { emailKinds, isQuestion, resolvePrefs } from '../../api/src/lib/notify-prefs';
import { FOUNDING_LINE } from '../../api/src/lib/founding-notice';

const LINE: Record<string, string> = {
  annotation: 'pinned a comment on', reply: 'replied in your thread on', resolved: 'resolved your comment on', comment: 'commented on',
  like: 'liked your post', follow: 'started following you', project_update: 'has a new version:',
  import_done: 'finished your import', import_failed: 'couldn’t finish your import',
  comment_like: 'liked your comment on',
};
const MOD_LINE: Record<string, string> = { hidden: 'Lefa hid your', restored: 'Lefa restored your', suspended: 'Lefa suspended your account', unsuspended: 'Your Lefa account is active again', appeal_rejected: 'Lefa kept its decision on your' };

type Row = { id: string; user_id: string; kind: string; created_at: string; excerpt: string | null; founding: { action: keyof typeof FOUNDING_LINE; message?: string } | null; moderation: { action: string; kind: string; title: string; reason?: string; message?: string; until?: string } | null; email: string; prefs: NotificationPrefs; actor: string | null; title: string | null; job: string | null };

export async function sendNotificationMail(db: Db, now = new Date()): Promise<number> {
  const rows = await db.execute(sql`
    select n.id, n.user_id, n.kind, n.created_at, n.data->>'excerpt' as excerpt, n.data->'moderation' as moderation, n.data->'founding' as founding, n.data->>'jobTitle' as job, u.email, u.notification_prefs as prefs,
      (select display_name from profiles where user_id = n.actor_id) as actor,
      case n.target_kind when 'post' then (select coalesce(pr.title, 'your post') from posts po left join projects pr on pr.id = po.project_id where po.id = n.target_id)
        when 'project' then (select title from projects where id = n.target_id) end as title
    from notifications n join users u on u.id = n.user_id
    where n.emailed_at is null and n.read_at is null and n.created_at > ${new Date(now.getTime() - 2 * 86400_000).toISOString()}::timestamptz
    order by n.user_id, n.created_at`) as unknown as Row[];
  const byUser = new Map<string, Row[]>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  let sent = 0;
  for (const list of byUser.values()) {
    const p = resolvePrefs(list[0]!.prefs);
    const on = new Set(emailKinds(p));
    // 운영 조치(13-04)는 설정과 상관없이 메일로도 — 정지되면 로그인해서 알림을 볼 수 없다. Founding 신청 결과 · 혜택(S2)도 늘 메일로 (FND05)
    let items = list.filter((r) => r.kind === 'moderation' || r.kind === 'support' || r.kind === 'founding' || (on.has(r.kind) && !(r.kind === 'annotation' && p.onlyQuestions && !isQuestion(r.excerpt))));
    if (p.groupPins) {
      const pins = items.filter((r) => r.kind === 'annotation');
      const oldest = pins[0] ? new Date(pins[0].created_at).getTime() : Infinity;
      if (now.getTime() - oldest < 3600_000) items = items.filter((r) => r.kind !== 'annotation');
    }
    if (!items.length) continue;
    const body = items.map((r) => {
      if (r.kind === 'import_done' || r.kind === 'import_failed') return `• Lefa ${LINE[r.kind]} “${r.job ?? 'Import'}”`;
      if (r.kind === 'founding' && r.founding) {
        const [title, line, href] = FOUNDING_LINE[r.founding.action] ?? FOUNDING_LINE.received;
        return `• ${title} — ${line}${r.founding.message ? ` “${r.founding.message}”` : ''}\n  ${process.env.APP_URL ?? 'http://localhost:3000'}${href}`;
      }
      if (r.kind === 'support') return `• Lefa replied to your request${r.excerpt ? ` — “${r.excerpt}”` : ''}`;
      if (r.kind === 'moderation' && r.moderation) {
        const m = r.moderation; const what = m.kind === 'user' ? '' : ` ${m.kind} “${m.title}”`;
        const until = m.until ? ` until ${m.until.slice(0, 10)}` : '';
        return `• ${MOD_LINE[m.action] ?? 'Lefa updated your'}${what}${m.reason ? ` — ${m.reason}${until}` : ''}${m.message ? `: “${m.message}”` : ''}`;
      }
      const who = r.kind === 'project_update' ? (r.title ?? 'A project you saved') : (r.actor ?? 'Someone');
      const what = r.kind === 'project_update' ? LINE[r.kind] : `${LINE[r.kind] ?? 'updated'}${r.kind === 'like' || r.kind === 'follow' ? '' : ` ${r.title ?? 'your work'}`}`;
      return `• ${who} ${what}${r.excerpt && r.kind !== 'project_update' ? ` — “${r.excerpt}”` : ''}`;
    }).join('\n');
    const app = process.env.APP_URL ?? 'http://localhost:3000';
    // 보내지 못한 사람은 건너뛴다 — 보냈다고 적지 않으므로 다음에 다시 시도하고, 한 사람 때문에 나머지가 멈추지 않는다
    const ok = await sendMailSoft(list[0]!.email, items.length === 1 ? 'New on Lefa' : `${items.length} new notifications on Lefa`,
      `${body}\n\nOpen ${app}/notifications\nChange what we email you: ${app}/settings/notifications`);
    if (!ok) continue;
    await db.update(notifications).set({ emailedAt: now }).where(inArray(notifications.id, items.map((r) => r.id)));
    sent++;
  }
  return sent;
}
