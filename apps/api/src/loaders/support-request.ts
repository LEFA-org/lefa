import { requireViewer } from '@api/lib/auth';
import { requestThread, SUPPORT_TOPICS } from '@api/lib/support';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Settings › Help & support › 문의 하나 (주인만)
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/settings/help/${params.id}`);
  const t = await requestThread({ id: v.id, role: 'member' }, params.id!);
  if (!t) notFound();
  return { t, topic: SUPPORT_TOPICS.find(([k]) => k === t.topic)?.[1] ?? t.topic };
}
