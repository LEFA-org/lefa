import { requireStaff } from '@api/lib/auth';
import { opsApplication, REJECT_REASONS } from '@api/lib/founding';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Ops › Applications › 한 건 (OPS-A2 · A3): 결정 · 맡기 · 같은 사람의 다른 신청 · 기록
export async function load({ params }: LoadArgs) {
  const st = await requireStaff();
  const a = await opsApplication(params.id ?? '');
  if (!a) notFound();
  return { a, me: st.id, reasons: REJECT_REASONS.map(([value, label]) => ({ value, label })) };
}
