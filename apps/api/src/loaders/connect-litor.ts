import { requireViewer } from '@api/lib/auth';
import { loopbackRedirect } from '@api/lib/redirect';
import { deviceName, pkceChallenge } from '@api/lib/tokens';
import { viewerRef } from '@api/lib/view';
import type { LoadArgs } from '@api/wire';

/**
 * /connect/litor?redirect_uri=http://127.0.0.1:<port>/callback&state=…&device=… — Litor 브라우저 로그인 (docs/litor-api.md)
 * redirect_uri가 이 컴퓨터 주소가 아니면 로그인도 묻지 않고 거절한다 (아무 데도 보내지 않는다)
 */
export async function load({ sp, url }: LoadArgs) {
  const to = loopbackRedirect(sp.redirect_uri);
  if (!to) return { ok: false as const, reason: 'address' as const };
  const v = await requireViewer(`${url.pathname}${url.search}`);
  // PKCE는 필수: code_challenge_method는 S256만 (plain은 받지 않는다). 없으면 PKCE 전의 Litor — 업데이트하라고 한다
  const challenge = sp.code_challenge_method === 'S256' ? pkceChallenge(sp.code_challenge) : null;
  if (!challenge) return { ok: false as const, reason: 'update' as const };
  return { ok: true as const, redirectUri: to.toString(), state: (sp.state ?? '').slice(0, 500), device: deviceName(sp.device), challenge, viewer: viewerRef(v) };
}
