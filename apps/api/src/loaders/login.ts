import { safeNext } from '@api/lib/auth';
import { returnContext } from '@api/lib/queries/returnContext';
import { gated } from '@api/lib/service-phase';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const next = safeNext(sp.next);
  // Google 로그인에서 돌아왔을 때
  const error = sp.error === 'google_unavailable' ? 'Google sign-in isn’t set up yet.' : sp.error === 'google_failed' ? 'Google sign-in didn’t work. Try again, or log in with your email.'
    : sp.error === 'suspended' ? 'This account is suspended. Log in with your email and password to see why and to appeal.'
    : sp.error === 'invite_only' ? 'Only invited emails can sign up during the closed beta.' : sp.error === 'signup_closed' ? 'New accounts can’t be created right now.' : null;
  // CBT · 닫힘: 돌아갈 곳의 제목 · 표지를 로그인 전 사람에게 보이지 않는다 (승인 전 작품일 수 있다)
  return { next, ctx: gated() ? null : await returnContext(next), error };
}
