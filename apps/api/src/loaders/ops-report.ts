import { requireStaff } from '@api/lib/auth';
import { MOD_KINDS, reportGroup, type ModKind } from '@api/lib/moderation';
import { REPORT_REASONS } from '@api/lib/reports';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Ops › Reports › 하나: 대상 · 신고 · 이력 · 결정 (13-03 · 04)
export async function load({ params }: LoadArgs) {
  const me = await requireStaff();
  const kind = params.kind as ModKind;
  if (!MOD_KINDS.includes(kind)) notFound();
  const g = await reportGroup(kind, params.id!);
  if (!g) notFound();
  return { ...g, kind, id: params.id!, reasons: REPORT_REASONS.map(([k, l]) => ({ value: k, label: l })), me: me.id };
}
