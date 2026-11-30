import { requireStaff } from '@api/lib/auth';
import { openAppeals, reportGroups, type ReportTab } from '@api/lib/moderation';
import type { LoadArgs } from '@api/wire';

// Ops › Reports (13-03): 같은 대상의 신고를 한 줄로 · 열린 이의 제기
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = (['waiting', 'reviewing', 'done', 'all'] as const).find((t) => t === sp.s) ?? 'waiting';
  const [{ groups, counts }, appeals] = await Promise.all([reportGroups(tab as ReportTab), openAppeals()]);
  return { tab, groups, counts, appeals };
}
