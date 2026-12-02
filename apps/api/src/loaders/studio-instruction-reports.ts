import { requireViewer } from '@api/lib/auth';
import { INSTRUCTION_REPORT_STATUSES, REPORT_NEXT } from '@api/lib/guide/kinds';
import { ownerReportCounts, ownerReports } from '@api/lib/guide/reports';
import { studioProjects } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

// Studio › Instruction reports (10-07): 내 프로젝트의 설명서에 들어온 오류 신고 — 상태 · 프로젝트로 거르고, 하나를 골라 처리한다
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/instruction-reports');
  const [all, counts, projects] = await Promise.all([ownerReports(v.id, { projectId: sp.project }), ownerReportCounts(v.id), studioProjects(v.id)]);
  // 알림에서 온 주소(?r=)는 그 신고의 상태 탭으로 연다
  const asked = all.find((r) => r.id === sp.r);
  const status = INSTRUCTION_REPORT_STATUSES.find((s) => s === sp.status) ?? asked?.status ?? 'open';
  const items = all.filter((r) => r.status === status);
  const selected = asked && asked.status === status ? asked : items[0] ?? null;
  return { status, counts, items, selected, next: selected ? REPORT_NEXT[selected.status] : [], filters: { project: sp.project ?? '' }, projects: projects.map((p) => ({ id: p.id, title: p.title })) };
}
