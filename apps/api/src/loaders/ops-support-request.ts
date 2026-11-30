import { requireStaff } from '@api/lib/auth';
import { requestThread, SUPPORT_TOPICS } from '@api/lib/support';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Ops › Support › 하나: 메일은 가려 둔다 (Show email → 감사 로그)
export async function load({ params }: LoadArgs) {
  const s = await requireStaff();
  const t = await requestThread({ id: s.id, role: 'staff' }, params.id!);
  if (!t) notFound();
  return { t, topic: SUPPORT_TOPICS.find(([k]) => k === t.topic)?.[1] ?? t.topic };
}
