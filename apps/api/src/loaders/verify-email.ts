import { getViewer } from '@api/lib/auth';
import { verifyEmail } from '@api/lib/auth-email';
import type { LoadArgs } from '@api/wire';

// 확인 메일의 링크: /verify-email/:token — 토큰은 한 번만 쓴다
export async function load({ params }: LoadArgs) {
  const result = await verifyEmail(params.token ?? '');
  return { result, signedIn: !!(await getViewer()) };
}
