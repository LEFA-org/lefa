import { requireStaff } from '@api/lib/auth';
import { opsReports } from '@api/lib/guide/reports';
import { openAppeals, reportGroups, type ReportTab } from '@api/lib/moderation';
import type { LoadArgs } from '@api/wire';

// Ops › Reports (13-03): 같은 대상의 신고를 한 줄로 · 열린 이의 제기
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = (['waiting', 'reviewing', 'done', 'all'] as const).find((t) => t === sp.s) ?? 'waiting';
  const [{ groups, counts }, appeals, instructions] = await Promise.all([reportGroups(tab as ReportTab), openAppeals(), opsReports(sp.ir)]);
  // instructions: 설명서 오류 신고 (10-07) — 만든 사람이 처리하고 운영은 본다. ir = 상태 거르기
  return { tab, groups, counts, appeals, instructions: { ...instructions, status: ['open', 'acknowledged', 'fixed', 'declined'].find((s) => s === sp.ir) ?? 'all' } };
}
