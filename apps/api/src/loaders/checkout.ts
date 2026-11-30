import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { SELLER } from '@api/lib/commerce/payments';
import { lastShipping, quoteView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  const quoteId = params.quoteId!;
  const v = await requireViewer(`/checkout/${quoteId}`);
  const q = await quoteView(quoteId);
  if (!q || q.userId !== v.id) notFound();
  // 지난 주문의 받는 곳 — 칸을 채우지 않고 "지난 주문 주소로 보내기"로 고르게 한다 (02-08, Figma DC05 · last order’s address)
  const last = await lastShipping(v.id);
  // 제안 견적이면 고른 제안 (주소에 ?option=) — 없거나 모르는 값이면 첫 제안
  const option = q.options.find((o) => o.key === sp.option) ?? q.options[0] ?? null;
  return { quoteId, q, option, seller: SELLER, last };
}
