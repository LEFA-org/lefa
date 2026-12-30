import { getViewer } from '@api/lib/auth';
import { accessOf, type Access } from '@api/lib/cbt-access';
import { gated, phase, siteOf } from '@api/lib/service-phase';
import { headers } from '@api/request';
import { commerceOn } from '@api/lib/commerce/flag';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { litorUiOn } from '@api/lib/litor-ui';
import { mediaLabOn, mediaV2On } from '@api/lib/media-v2';
import { photoModeOn } from '@api/lib/photo-mode';
import { TEST_MODE } from '@api/lib/commerce/payments';
import { unreadCount } from '@api/lib/queries/notifications';

// 모든 화면 위: 로그인한 사람 · 안 읽은 알림 수 · 결제 테스트 모드 · 직접 판매가 켜져 있는지 · Litor 화면을 보여 줄지 · Media Lab을 켰는지(MEDIA_LAB) · Media Lab v2(프로젝트)를 켰는지 · Photo Mode(PHOTO_MODE)를 켰는지
// 서비스 단계 · 들어온 도메인 · 참여 상태 · beta 주소 (화면 라우트 가드가 lib/site-move에 넘긴다). 게이트가 없는 단계에서는 권한 표를 읽지 않고 로그인한 사람을 참여자로 본다
export async function load() {
  const viewer = await getViewer();
  const p = phase();
  const access: Access = gated(p) ? await accessOf(viewer) : !viewer ? 'anon' : viewer.role === 'staff' ? 'staff' : 'member';
  return { phase: p, site: siteOf(await headers()), access, betaUrl: process.env.BETA_URL ?? '', viewer, unread: viewer ? await unreadCount(viewer.id) : 0, testMode: TEST_MODE, commerce: commerceOn(), litor: litorUiOn(), mediaLab: mediaLabOn(), mediaV2: mediaV2On(), photoMode: photoModeOn(), creatorSpace: creatorSpaceOn() };
}
