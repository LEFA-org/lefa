// 초대 링크 (S3 · FND-06 · AN07): Analytics › Invites에서 만들기 · 이름 바꾸기 · 멈추기 · 다시 켜기 · 지우기. 주인만 (lib/invites)
import { getViewer } from '@api/lib/auth';
import { createInvite, deleteInvite, renameInvite, setInvitePaused } from '@api/lib/invites';
import { revalidatePath } from '@api/request';

export type InviteState = { ok?: true; error?: string; message?: string; id?: string; code?: string } | undefined;

async function run<R extends { ok: true; id: string } | { error: string }>(message: string, f: (userId: string) => Promise<R>): Promise<InviteState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const r = await f(v.id);
  if ('error' in r) return { error: r.error };
  revalidatePath('/studio/stats');
  return { ...r, message };
}

export async function createInviteLink(input: { name?: string; projectId?: string | null }): Promise<InviteState> {
  return run('Invite link made', (u) => createInvite(u, input ?? {}));
}

export async function renameInviteLink(id: string, name: string): Promise<InviteState> {
  return run('Name saved', (u) => renameInvite(u, String(id), name));
}

export async function stopInviteLink(id: string): Promise<InviteState> {
  return run('Link stopped', (u) => setInvitePaused(u, String(id), true));
}

export async function resumeInviteLink(id: string): Promise<InviteState> {
  return run('Link turned back on', (u) => setInvitePaused(u, String(id), false));
}

export async function deleteInviteLink(id: string): Promise<InviteState> {
  return run('Link deleted', (u) => deleteInvite(u, String(id)));
}
