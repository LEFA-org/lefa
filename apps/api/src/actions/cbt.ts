// CBT 참여 권한 부여 · 회수 (Ops › Access) — staff만 (아니면 404). lib/cbt-access
import { requireStaff } from '@api/lib/auth';
import * as access from '@api/lib/cbt-access';
import { revalidatePath } from '@api/request';

export async function grant(input: { userId?: unknown; email?: unknown }) {
  const st = await requireStaff();
  const r = await access.grantAccess(st.id, input && typeof input === 'object' ? input : {});
  revalidatePath('/ops/access');
  return r;
}

/** 승인 창: 입력한 @handle · 메일이 누구인지 (읽기만) */
export async function find(query: string) {
  await requireStaff();
  return access.findAccount(String(query ?? ''));
}

export async function revoke(input: { id?: unknown; reason?: unknown }) {
  const st = await requireStaff();
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
  if (!reason || reason.length > 500) return { error: 'Write a reason.' };
  const r = await access.revokeAccess(st.id, String(input?.id ?? ''), reason);
  revalidatePath('/ops/access');
  return r;
}
