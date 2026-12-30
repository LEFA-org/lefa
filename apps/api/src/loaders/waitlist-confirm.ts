// /waitlist/confirm?token= — 재신청 확인. GET은 토큰을 쓰지 않는다
import { tokenValid } from '@api/lib/waitlist';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  return { valid: await tokenValid(sp.token, 'resubscribe') };
}
