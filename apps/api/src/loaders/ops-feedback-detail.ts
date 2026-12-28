import { requireStaff } from '@api/lib/auth';
import { feedbackDetail } from '@api/lib/user-feedback';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const st = await requireStaff();
  const item = await feedbackDetail(st.id, params.id ?? '', true);
  if (!item) notFound();
  return { item };
}
