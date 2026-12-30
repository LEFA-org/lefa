// 개방 알림 발송 (계약 §3.2). 워커가 send_campaign 작업으로 runCampaign을 부른다. 여기서는 syncPhase() 말고 phase()만 쓴다.
// 두 번 보내지 않는 것: (campaign, signup) 유니크 + queued → sending을 한 문장으로 집기. 결과를 모르는 것(unknown)은 자동으로 다시 보내지 않는다
import { and, desc, eq, sql } from 'drizzle-orm';
import { mailCampaigns, mailDeliveries, servicePhaseLog } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { CBT_CONFIG } from './cbt-config';
import { db } from './db';
import { audit } from './moderation';
import { MailError, mailReady, sendMailQuiet } from './outbox';
import { phase } from './service-phase';
import type { Locale } from './locale';
import { issueToken, manageLink, waitlistMail } from './waitlist-mail';

export type CampaignResult = 'ok' | 'not_open' | 'unconfirmed' | 'no_mail' | 'bad_state';
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 지금 적용되는 단계 이력: 마지막 줄과, 마지막 CBT 뒤의 가장 최근 OBT 전환 */
export async function phaseEntries() {
  const rows = await db.select().from(servicePhaseLog).orderBy(desc(servicePhaseLog.id)).limit(100);
  const cbt = rows.findIndex((r) => r.toPhase === 'CBT');
  return { latest: rows[0] ?? null, obt: (cbt < 0 ? rows : rows.slice(0, cbt)).find((r) => r.toPhase === 'OBT') ?? null };
}
/** 보내도 되는가: 단계가 OBT · RELEASE이고, 이번 OBT 전환을 운영자가 ok로 확인했고, 실제로 보낼 수단이 설정돼 있다 */
export async function sendState(): Promise<'ok' | 'not_open' | 'unconfirmed' | 'no_mail'> {
  const p = phase();
  const { latest, obt } = await phaseEntries();
  if ((p !== 'OBT' && p !== 'RELEASE') || !latest || latest.toPhase === 'CBT') return 'not_open';
  if (obt?.result !== 'ok') return 'unconfirmed';
  return mailReady() ? 'ok' : 'no_mail';
}

/** 받을 사람을 줄 세운다. 이미 줄이 있으면 그대로 — 건너뛰었다가 다시 활성이 된 사람만 되살린다 */
async function queueRecipients(tx: Tx, campaignId: string): Promise<void> {
  await tx.execute(sql`insert into mail_deliveries (campaign_id, signup_id)
    select ${campaignId}::uuid, s.id from waitlist_signups s where s.status = 'active' and s.email is not null and s.expires_at > now()
    on conflict (campaign_id, signup_id) do nothing`);
  await tx.execute(sql`update mail_deliveries d set status = 'queued' from waitlist_signups s
    where d.campaign_id = ${campaignId}::uuid and d.status = 'skipped' and s.id = d.signup_id and s.status = 'active' and s.email is not null and s.expires_at > now()`);
}

/** draft · done · paused 캠페인을 sending으로 바꾸고 작업을 넣는다 */
async function run(staffId: string, from: ('draft' | 'done' | 'paused')[], action: string): Promise<CampaignResult> {
  const state = await sendState();
  if (state !== 'ok') return state;
  return db.transaction(async (tx) => {
    if (from.includes('draft')) await tx.insert(mailCampaigns).values({ kind: 'obt_open', createdBy: staffId }).onConflictDoNothing();
    const [c] = await tx.update(mailCampaigns).set({ status: 'sending', startedAt: sql`coalesce(${mailCampaigns.startedAt}, now())`, finishedAt: null })
      .where(and(eq(mailCampaigns.kind, 'obt_open'), sql`${mailCampaigns.status} in (${sql.join(from.map((s) => sql`${s}`), sql`, `)})`))
      .returning({ id: mailCampaigns.id });
    if (!c) return 'bad_state' as const;
    await queueRecipients(tx, c.id);
    await enqueue(tx, 'send_campaign', { campaignId: c.id });
    await audit(staffId, action, 'mail_campaign', c.id, {}, tx);
    return 'ok' as const;
  });
}
export const startCampaign = (staffId: string) => run(staffId, ['draft', 'done'], 'campaign.start');
/** paused를 잇는 유일한 길 */
export const resumeCampaign = (staffId: string) => run(staffId, ['paused'], 'campaign.resume');

export async function pauseCampaign(staffId: string | null): Promise<CampaignResult> {
  const rows = await db.update(mailCampaigns).set({ status: 'paused' }).where(eq(mailCampaigns.status, 'sending')).returning({ id: mailCampaigns.id });
  for (const c of rows) await audit(staffId, 'campaign.pause', 'mail_campaign', c.id);
  return rows.length ? 'ok' : 'bad_state';
}

/** 실패(제공자가 받지 않은 것)만 다시 줄 세운다. 철회자 · sent · unknown은 건드리지 않는다 */
export async function retryFailed(staffId: string, deliveryId?: string): Promise<CampaignResult> {
  const state = await sendState();
  if (state !== 'ok') return state;
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(mailCampaigns).where(eq(mailCampaigns.kind, 'obt_open')).for('update');
    if (!c || (c.status !== 'sending' && c.status !== 'done')) return 'bad_state' as const;
    const rows = await tx.execute(sql`update mail_deliveries d set status = 'queued' from waitlist_signups s
      where d.campaign_id = ${c.id}::uuid and d.status = 'failed' and s.id = d.signup_id and s.status = 'active' and s.email is not null and s.expires_at > now()
        ${deliveryId ? sql`and d.id = ${deliveryId}::uuid` : sql``}
      returning d.id`) as unknown as unknown[];
    if (!rows.length) return 'ok' as const;
    await tx.update(mailCampaigns).set({ status: 'sending', finishedAt: null }).where(eq(mailCampaigns.id, c.id));
    await enqueue(tx, 'send_campaign', { campaignId: c.id });
    await audit(staffId, 'campaign.retry', 'mail_campaign', c.id, { count: rows.length }, tx);
    return 'ok' as const;
  });
}

/** 결과를 모르는 한 통을 운영자가 제공자 기록을 보고 정한다 */
export async function resolveUnknown(staffId: string, deliveryId: string, outcome: 'sent' | 'failed'): Promise<boolean> {
  const [row] = await db.update(mailDeliveries)
    .set({ status: outcome, sentAt: outcome === 'sent' ? new Date() : null, errorCode: outcome === 'sent' ? null : 'checked_not_sent' })
    .where(and(eq(mailDeliveries.id, deliveryId), eq(mailDeliveries.status, 'unknown'))).returning({ id: mailDeliveries.id });
  if (row) await audit(staffId, 'campaign.resolve', 'mail_delivery', row.id, { outcome });
  return !!row;
}

/**
 * 오래된 sending → unknown, 받지 않을 사람의 queued → skipped, 보낼 것이 없는 캠페인 → done.
 * 보낼 수 없는 단계가 됐으면 도는 작업이 없어도 paused로 (다시 확인하고 resume해야 이어 간다)
 */
export async function settleCampaigns(): Promise<void> {
  await db.execute(sql`update mail_deliveries set status = 'unknown', error_code = 'interrupted'
    where status = 'sending' and attempted_at < now() - make_interval(mins => ${CBT_CONFIG.staleSendingMinutes})`);
  await db.execute(sql`update mail_deliveries d set status = 'skipped' from waitlist_signups s
    where s.id = d.signup_id and d.status = 'queued' and (s.status <> 'active' or s.email is null or s.expires_at <= now())`);
  if (await sendState() !== 'ok') { await pauseCampaign(null); return; }
  await db.execute(sql`update mail_campaigns c set status = 'done', finished_at = now()
    where c.status = 'sending' and not exists (select 1 from mail_deliveries d where d.campaign_id = c.id and d.status in ('queued', 'sending'))`);
}

/** queued 하나를 sending으로 집는다. 신청이 아직 활성인지 · 캠페인이 sending인지 같은 문장에서 본다 */
async function claim(campaignId: string): Promise<{ id: string; signupId: string; email: string; locale: Locale } | null> {
  const rows = await db.execute(sql`
    update mail_deliveries d set status = 'sending', attempts = d.attempts + 1, attempted_at = now(), error_code = null
    from waitlist_signups s
    where s.id = d.signup_id and s.status = 'active' and s.email is not null and s.expires_at > now() and d.status = 'queued'
      and d.id = (select q.id from mail_deliveries q join waitlist_signups w on w.id = q.signup_id
        where q.campaign_id = ${campaignId}::uuid and q.status = 'queued' and w.status = 'active' and w.email is not null and w.expires_at > now()
        order by q.id limit 1 for update of q skip locked)
      and exists (select 1 from mail_campaigns c where c.id = d.campaign_id and c.status = 'sending')
    returning d.id, s.id as "signupId", s.email, s.locale`) as unknown as { id: string; signupId: string; email: string; locale: Locale }[];
  return rows[0] ?? null;
}

async function deliver(d: { id: string; signupId: string; email: string; locale: Locale }): Promise<void> {
  // 토큰을 못 만들면 아직 아무것도 보내지 않았다 → failed
  let mail: ReturnType<typeof waitlistMail> | null = null;
  try { mail = waitlistMail('open', d.locale, manageLink(await issueToken(d.signupId, 'manage'))); } catch { /* 아래에서 failed */ }
  let result: Partial<typeof mailDeliveries.$inferInsert>;
  if (!mail) result = { status: 'failed', errorCode: 'token' };
  else {
    try {
      const { messageId } = await sendMailQuiet(d.email, mail.subject, mail.body);
      result = { status: 'sent', sentAt: new Date(), providerMessageId: messageId, errorCode: null };
    } catch (e) {
      const known = e instanceof MailError ? e : null;
      result = { status: known?.rejected ? 'failed' : 'unknown', errorCode: known?.code ?? 'error' };
    }
  }
  // 여기서 DB가 끊기면 sending으로 남고, 뒤에 unknown이 된다
  await db.update(mailDeliveries).set(result).where(and(eq(mailDeliveries.id, d.id), sql`${mailDeliveries.status} in ('sending', 'unknown')`));
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runCampaign(campaignId: string): Promise<void> {
  try {
    for (;;) {
      const [c] = await db.select({ status: mailCampaigns.status }).from(mailCampaigns).where(eq(mailCampaigns.id, campaignId));
      if (c?.status !== 'sending') return;
      if (await sendState() !== 'ok') { await pauseCampaign(null); return; }
      for (let i = 0; i < CBT_CONFIG.sendBatchSize; i++) {
        const next = await claim(campaignId);
        if (!next) { await settleCampaigns(); return; }
        await deliver(next);
        await pause(CBT_CONFIG.sendGapMs);
      }
      await pause(CBT_CONFIG.sendIntervalMs);
    }
  } catch (e) {
    // 작업 표와 로그에 질의 값(메일 주소)이 남지 않게
    const x = e as { code?: unknown; name?: unknown; cause?: { code?: unknown } };
    throw new Error(`send_campaign failed: ${String(x.cause?.code ?? x.code ?? x.name ?? 'error')}`);
  }
}
