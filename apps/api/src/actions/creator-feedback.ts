// Settings › Help › Send feedback (S2 · FND-05)와 Ops › Feedback. lib/creator-feedback
import { getViewer, requireStaff } from '@api/lib/auth';
import * as f from '@api/lib/creator-feedback';
import { revalidatePath } from '@api/request';

export async function sendFeedback(form: FormData): Promise<f.FeedbackResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  if (!(form instanceof FormData)) return { error: 'Write your feedback first.' };
  const r = await f.sendFeedback(v.id, form);
  if ('ok' in r) revalidatePath('/settings/help');
  return r;
}

export async function markFeedback(id: string, read: boolean) {
  const st = await requireStaff();
  const r = await f.markFeedback(st.id, String(id), read !== false);
  revalidatePath('/ops/feedback');
  return r;
}
