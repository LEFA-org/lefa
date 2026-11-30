// 고객지원 (13-11) — lib/support
import { getViewer, requireStaff } from '@api/lib/auth';
import * as s from '@api/lib/support';
import { revalidatePath } from '@api/request';

export type SupportState = { ok?: true; id?: string; email?: string; error?: string } | undefined;

export async function contactLefa(topic: string, body: string, link?: string): Promise<SupportState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await s.createRequest(v.id, { topic, body, link });
  revalidatePath('/settings/help');
  return 'error' in r ? r : { ok: true, id: r.id };
}

export async function replySupport(id: string, body: string, close = false): Promise<SupportState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await s.reply(v, id, body, !!close);
  return 'error' in r ? r : { ok: true };
}

export async function showMemberEmail(id: string): Promise<SupportState> {
  const st = await requireStaff();
  const r = await s.revealEmail(st.id, id);
  return 'error' in r ? r : { ok: true, email: r.email };
}
