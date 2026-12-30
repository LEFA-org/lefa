// /waitlist/cancel?token= — 링크를 열기만 해서는 토큰을 쓰지 않는다 (메일 검사기가 먼저 열어도 철회되지 않게)
import { tokenValid } from '@api/lib/waitlist';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  return { valid: await tokenValid(sp.token, 'manage') };
}
