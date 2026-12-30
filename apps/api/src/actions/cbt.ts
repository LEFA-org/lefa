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

export async function revoke(input: { id?: unknown }) {
  const st = await requireStaff();
  const r = await access.revokeAccess(st.id, String(input?.id ?? ''));
  revalidatePath('/ops/access');
  return r;
}
