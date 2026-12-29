import { getViewer } from '@api/lib/auth';
import { commerceOn } from '@api/lib/commerce/flag';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { litorUiOn } from '@api/lib/litor-ui';
import { mediaLabOn, mediaV2On } from '@api/lib/media-v2';
import { photoModeOn } from '@api/lib/photo-mode';
import { TEST_MODE } from '@api/lib/commerce/payments';
import { unreadCount } from '@api/lib/queries/notifications';

// 모든 화면 위: 로그인한 사람 · 안 읽은 알림 수 · 결제 테스트 모드 · 직접 판매가 켜져 있는지 · Litor 화면을 보여 줄지 · Media Lab을 켰는지(MEDIA_LAB) · Media Lab v2(프로젝트)를 켰는지 · Photo Mode(PHOTO_MODE)를 켰는지
export async function load() {
  const viewer = await getViewer();
  return { viewer, unread: viewer ? await unreadCount(viewer.id) : 0, testMode: TEST_MODE, commerce: commerceOn(), litor: litorUiOn(), mediaLab: mediaLabOn(), mediaV2: mediaV2On(), photoMode: photoModeOn(), creatorSpace: creatorSpaceOn() };
}
