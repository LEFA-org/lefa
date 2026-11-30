import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireStaff } from '@api/lib/auth';
import { orderView } from '@api/lib/commerce/queries';
import { paymentOnHold } from '@api/lib/commerce/service';
import { db } from '@api/lib/db';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const o = await orderView(params.id!, null); if (!o) notFound();
  return { o, hold: await paymentOnHold(db, o.id) };
}
