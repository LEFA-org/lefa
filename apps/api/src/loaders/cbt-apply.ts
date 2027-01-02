// CBT 참여 신청 화면이 읽는 값 (누구나). CBT_APPLY_ENABLED=1이 아니면 없는 화면(404)
import { applyOpen, CBT_CONFIG, cbtApplyOn } from '@api/lib/cbt-config';
import { notFound } from '@api/request';
import { phase } from '@api/lib/service-phase';
import { serviceUrl } from '@api/lib/waitlist-mail';

export async function load() {
  if (!cbtApplyOn()) notFound();
  const p = phase();
  return { open: applyOpen(p), phase: p, serviceUrl: serviceUrl(), consentVersion: CBT_CONFIG.consentVersion, retentionDays: CBT_CONFIG.applyRetentionDays, contact: CBT_CONFIG.contact, noteMax: CBT_CONFIG.applyNoteMax, linkDays: CBT_CONFIG.applyLinkDays };
}
