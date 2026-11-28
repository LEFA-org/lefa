import { requireStaff } from '@api/lib/auth';
import { opsQuotes } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const s = sp.s === 'all' ? 'all' : sp.s === 'firm' ? 'firm' : 'reviewing';
  return { s, list: await opsQuotes(s) };
}
