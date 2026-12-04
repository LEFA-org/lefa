// Founding Creators (S2 · FND-01 ~ 03) — 신청한 사람의 액션과 Ops › Applications의 결정. lib/founding
import { getViewer, requireStaff } from '@api/lib/auth';
import * as f from '@api/lib/founding';
import { revalidatePath } from '@api/request';

export async function applyFounding(input: f.ApplyInput): Promise<f.ApplyResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in to apply.', code: 'login' };
  const r = await f.apply(v.id, input && typeof input === 'object' ? input : {});
  if ('ok' in r) revalidatePath('/founding-creators');
  return r;
}

export async function withdrawFounding(): Promise<{ ok: true } | { error: string }> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await f.withdraw(v.id);
  revalidatePath('/founding-creators/application');
  return r;
}

export async function watchFoundingRound(on: boolean) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  return f.watchRound(v.id, on === true);
}

// ── Ops (staff만 — 아니면 404)
export async function assignApplication(id: string) {
  const st = await requireStaff();
  const r = await f.assignApplication(st.id, String(id));
  revalidatePath('/ops/applications');
  return r;
}

export async function decideApplication(id: string, version: string, d: f.DecisionInput): Promise<f.DecisionResult> {
  const st = await requireStaff();
  if (!d || typeof d !== 'object') return { error: 'Choose a decision.', code: 'invalid' };
  const r = await f.decideApplication(st.id, String(id), version, d);
  revalidatePath('/ops/applications');
  return r;
}

export async function closeFoundingRound() {
  const st = await requireStaff();
  const r = await f.closeRound(st.id);
  revalidatePath('/ops/applications');
  return r;
}
