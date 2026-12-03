import { requireViewer } from '@api/lib/auth';
import { gettingStarted } from '@api/lib/getting-started';
import { ownerReportCounts } from '@api/lib/guide/reports';
import { studioStats } from '@api/lib/queries/studio';

// 스튜디오 사이드바: 로그인한 사람 + 할 일 수 + 안 읽은 알림
export async function load() {
  const viewer = await requireViewer('/studio');
  const [s, reports, gs] = await Promise.all([studioStats(viewer.id), ownerReportCounts(viewer.id), gettingStarted(viewer.id)]);
  return { viewer, todo: s.open + s.review, unread: s.unread, reports: reports.open, start: gs.complete ? null : { done: gs.done, total: gs.total }, tourSeen: gs.tourSeen }; // reports: 설명서 오류 신고 중 열린 것 (10-07)
}
