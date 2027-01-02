// Ops › Testers: 승인 · 초대 · 회수 목록. 읽기 전용, staff만 (아니면 404). ?s=all|approved|invited|revoked · ?q=핸들 · 이름 · 메일. 승인 · 회수는 기존 cbt 액션을 그대로 쓴다
import { requireStaff } from '@api/lib/auth';
import { testerRows } from '@api/lib/ops-dashboard';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  return testerRows(sp.s, sp.q);
}
