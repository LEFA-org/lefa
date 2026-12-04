// Ops › Entitlements (S2 · FND-04): 손으로 주기 · 거두기 — staff만 (아니면 404). lib/entitlements
import { requireStaff } from '@api/lib/auth';
import * as e from '@api/lib/entitlements';
import { revalidatePath } from '@api/request';

export async function grantBenefit(input: e.GrantInput) {
  const st = await requireStaff();
  const r = await e.grantEntitlement(st.id, input && typeof input === 'object' ? input : {});
  revalidatePath('/ops/entitlements');
  return r;
}

export async function revokeBenefit(id: string, input: { reason?: unknown; message?: unknown; alsoFounding?: unknown }) {
  const st = await requireStaff();
  const r = await e.revokeEntitlement(st.id, String(id), input && typeof input === 'object' ? input : {});
  revalidatePath('/ops/entitlements');
  return r;
}
