// Ops › Media (IA-22 · S-1): 만드는 중인 작업 취소 · 멈춘 작업을 끊김으로 · Media Lab 모델 변환 취소 — staff만 (아니면 404). 조치마다 audit_log. 규칙은 lib/media-ops
import { requireStaff } from '@api/lib/auth';
import * as o from '@api/lib/media-ops';
import { revalidatePath } from '@api/request';

export async function cancelMediaJob(id: string) {
  const st = await requireStaff();
  const r = await o.staffCancelJob(st.id, id);
  revalidatePath('/ops/media');
  return r;
}

export async function interruptMediaJob(id: string) {
  const st = await requireStaff();
  const r = await o.staffInterruptJob(st.id, id);
  revalidatePath('/ops/media');
  return r;
}

export async function cancelMediaConversion(revisionId: string) {
  const st = await requireStaff();
  const r = await o.staffCancelConversion(st.id, revisionId);
  revalidatePath('/ops/media');
  return r;
}
