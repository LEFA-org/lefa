import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { SELLER } from '@api/lib/commerce/payments';
import { quoteView } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const quoteId = params.quoteId!;
  const v = await requireViewer(`/checkout/${quoteId}`);
  const q = await quoteView(quoteId);
  if (!q || q.userId !== v.id) notFound();
  return { quoteId, q, seller: SELLER };
}
