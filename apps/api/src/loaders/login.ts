import { safeNext } from '@api/lib/auth';
import { returnContext } from '@api/lib/queries/returnContext';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const next = safeNext(sp.next);
  // Google 로그인에서 돌아왔을 때
  const error = sp.error === 'google_unavailable' ? 'Google sign-in isn’t set up yet.' : sp.error === 'google_failed' ? 'Google sign-in didn’t work. Try again, or log in with your email.'
    : sp.error === 'suspended' ? 'This account is suspended. Log in with your email and password to see why and to appeal.' : null;
  return { next, ctx: await returnContext(next), error };
}
