import { requireStaff } from '@api/lib/auth';
import { auditEntries } from '@api/lib/moderation';
import type { LoadArgs } from '@api/wire';

// Ops › Audit log (13-08): staff만. 누가 · 무엇을 · 어디에 · 언제 (메일 · 메시지 · 결제 정보 없이)
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  return { entries: await auditEntries({ action: sp.action || undefined, before: sp.before || undefined }), action: sp.action ?? '' };
}
