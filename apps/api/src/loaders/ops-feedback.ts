import { requireStaff } from '@api/lib/auth';
import { opsFeedback, type FeedbackTab } from '@api/lib/creator-feedback';
import type { LoadArgs } from '@api/wire';

// Ops › Feedback (OPS-F1): 창작자가 Lefa에 보낸 의견. 답장 약속 없음 — 읽음 표시만
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = (['new', 'read', 'all'] as const).find((t) => t === sp.s) ?? ('new' as FeedbackTab);
  return { tab, kind: sp.kind ?? '', q: sp.q ?? '', ...(await opsFeedback(tab, sp.kind, sp.q ?? '')) };
}
