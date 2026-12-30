// B03 /access: 로그인했지만 참여 권한이 없는 계정의 안내. 게이트가 없는 단계에서는 서비스 홈으로
import { requireViewer } from '@api/lib/auth';
import { accessOf, joinedAfterOpening, wasRevoked } from '@api/lib/cbt-access';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import { gated } from '@api/lib/service-phase';
import { redirect } from '@api/request';

export async function load() {
  if (!gated()) redirect('/explore');
  const v = await requireViewer('/access');
  const access = await accessOf(v);
  const out = access === 'none' || access === 'verify_email';
  return {
    access,
    maintenance: out && await joinedAfterOpening(v.id),
    revoked: access === 'none' && await wasRevoked(v.id),
    email: v.email,
    needsHandle: !v.handle, // 확인 뒤 참여자가 되면 /welcome부터
    contact: CBT_CONFIG.contact,
    publicUrl: process.env.APP_URL ?? '',
  };
}
