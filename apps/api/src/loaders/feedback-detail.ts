import { requireViewer } from '@api/lib/auth';
import { feedbackDetail } from '@api/lib/user-feedback';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// My Feedback › 하나: 남의 것은 404 (운영자도 여기서는 자기 것만 — 운영 화면은 /ops/feedback)
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/feedback/${params.id}`);
  const item = await feedbackDetail(v.id, params.id ?? '', false);
  if (!item) notFound();
  return { item };
}
