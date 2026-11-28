import { requireViewer } from '@api/lib/auth';
import { studioStats } from '@api/lib/queries/studio';

// 스튜디오 사이드바: 로그인한 사람 + 할 일 수 + 안 읽은 알림
export async function load() {
  const viewer = await requireViewer('/studio');
  const s = await studioStats(viewer.id);
  return { viewer, todo: s.open + s.review, unread: s.unread };
}
