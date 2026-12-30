// P04 /waitlist: 신청을 받는지, 안내에 보일 값
import { CBT_CONFIG, waitlistOpen } from '@api/lib/cbt-config';
import { phase } from '@api/lib/service-phase';
import { serviceUrl } from '@api/lib/waitlist-mail';

export async function load() {
  const p = phase();
  return { open: waitlistOpen(p), phase: p, serviceUrl: serviceUrl(), consentVersion: CBT_CONFIG.consentVersion, retentionDays: CBT_CONFIG.retentionDays, contact: CBT_CONFIG.contact,
    betaUrl: p === 'CBT' ? process.env.BETA_URL ?? '' : '', linkHours: CBT_CONFIG.confirmTokenHours };
}
