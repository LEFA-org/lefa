// 공개 검토 (staff만 — 아니면 404). 규칙은 lib/publication-write
import { requireStaff } from '@api/lib/auth';
import * as x from '@api/lib/publication-write';
import { revalidatePath } from '@api/request';

async function run(f: (staffId: string) => Promise<x.PublicationResult>) {
  const st = await requireStaff();
  const r = await f(st.id);
  revalidatePath('/ops/publications');
  return r;
}

export async function approve(id: string) { return run((st) => x.approvePublication(st, id)); }
export async function reject(id: string, reason: string) { return run((st) => x.rejectPublication(st, id, reason)); }
export async function takeDown(id: string, reason: string) { return run((st) => x.takeDownPublication(st, id, reason)); }
export async function externalDone(id: string) { return run((st) => x.externalDone(st, id)); }
