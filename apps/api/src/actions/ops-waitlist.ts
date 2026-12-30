// Ops › Waitlist: 단계 확인 · 개방 알림 발송 — staff만 (아니면 404). 조치마다 audit_log. 규칙은 lib/campaign
import { eq } from 'drizzle-orm';
import { SERVICE_PHASE_RESULTS, servicePhaseLog } from '@lefa/db';
import { isUuid } from '@api/lib/analytics-events';
import { requireStaff } from '@api/lib/auth';
import * as c from '@api/lib/campaign';
import { db } from '@api/lib/db';
import { audit } from '@api/lib/moderation';
import { revalidatePath } from '@api/request';

const done = <T>(r: T): T => { revalidatePath('/ops/waitlist'); return r; };

/** 전환 결과 확인. 마지막 이력 줄이나 이번 OBT 전환 줄만 받는다 (그 사이 단계가 또 바뀌었으면 NOT_FOUND) */
export async function confirmPhase(input: { id: number; result: (typeof SERVICE_PHASE_RESULTS)[number]; note?: string }) {
  const st = await requireStaff();
  const result = SERVICE_PHASE_RESULTS.find((r) => r === input?.result);
  if (!result || !Number.isSafeInteger(input.id)) return 'BAD_INPUT' as const;
  const { latest, obt } = await c.phaseEntries();
  if (input.id !== latest?.id && input.id !== obt?.id) return 'NOT_FOUND' as const;
  await db.update(servicePhaseLog).set({ result, note: String(input.note ?? '').trim().slice(0, 500), actorId: st.id, confirmedAt: new Date() }).where(eq(servicePhaseLog.id, input.id));
  await audit(st.id, 'phase.confirm', 'service_phase', String(input.id), { result });
  if (result !== 'ok') await c.pauseCampaign(st.id);
  return done('ok' as const);
}
export async function startCampaign() { return done(await c.startCampaign((await requireStaff()).id)); }
export async function pauseCampaign() { return done(await c.pauseCampaign((await requireStaff()).id)); }
export async function resumeCampaign() { return done(await c.resumeCampaign((await requireStaff()).id)); }
/** id가 있으면 그 한 통만 */
export async function retryFailed(id?: string) {
  const st = await requireStaff();
  if (id !== undefined && !isUuid(id)) return 'bad_state' as const;
  return done(await c.retryFailed(st.id, id));
}
export async function resolveUnknown(id: string, outcome: 'sent' | 'failed') {
  const st = await requireStaff();
  if (!isUuid(id) || (outcome !== 'sent' && outcome !== 'failed')) return 'BAD_INPUT' as const;
  return done((await c.resolveUnknown(st.id, id, outcome)) ? 'ok' as const : 'NOT_FOUND' as const);
}
