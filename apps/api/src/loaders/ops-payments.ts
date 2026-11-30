import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireStaff } from '@api/lib/auth';
import { opsPayments } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

// 결제 · 환불 대사 (OPS06)
export async function load({ sp }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const range = sp.range === '7d' || sp.range === '30d' ? sp.range : 'today';
  const only = sp.only === 'look' ? 'look' : 'all';
  return { range, only, ...(await opsPayments(range, only)) };
}
