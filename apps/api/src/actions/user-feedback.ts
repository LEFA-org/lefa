// 피드백 보내기 · 댓글 · 운영자의 상태 · 중요도 (lib/user-feedback)
import { getViewer, requireStaff } from '@api/lib/auth';
import * as f from '@api/lib/user-feedback';
import { revalidatePath } from '@api/request';

const gone: f.FeedbackActionResult = { error: 'That feedback is gone.', code: 'gone' };
const login = { error: 'Log in first.' };

/** 보내기. 화면을 새로 읽게 하지 않는다 — 작업 중인 화면이 그대로여야 한다 */
export async function sendUserFeedback(form: FormData): Promise<f.CreateResult> {
  const v = await getViewer(); if (!v) return login;
  if (!(form instanceof FormData)) return { error: 'Add a title.' };
  return f.createFeedback(v.id, form);
}

export async function replyToFeedback(id: string, form: FormData): Promise<f.FeedbackActionResult> {
  const v = await getViewer(); if (!v) return login;
  if (!(form instanceof FormData)) return gone;
  // 운영자가 운영 화면에서 쓴 것만 운영자의 말로 (자기 피드백에 다는 댓글은 사용자의 말)
  const staff = v.role === 'staff' && form.get('as') === 'staff';
  const r = await f.addComment({ id: v.id, staff }, String(id), form);
  if ('ok' in r) revalidatePath('/feedback');
  return r;
}

export async function changeFeedbackStatus(id: string, status: string, reason: string): Promise<f.FeedbackActionResult> {
  const st = await requireStaff();
  const r = await f.setStatus(st.id, String(id), String(status), typeof reason === 'string' ? reason : '');
  if ('ok' in r) revalidatePath('/ops/feedback');
  return r;
}

export async function changeFeedbackPriority(id: string, priority: string): Promise<f.FeedbackActionResult> {
  const st = await requireStaff();
  const r = await f.setPriority(st.id, String(id), String(priority));
  if ('ok' in r) revalidatePath('/ops/feedback');
  return r;
}
