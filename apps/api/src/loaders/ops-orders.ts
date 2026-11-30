import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireStaff } from '@api/lib/auth';
import { opsOrders, type OpsGroup } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const g = (['action', 'progress', 'done', 'all'].includes(sp.g ?? '') ? sp.g : 'action') as OpsGroup | 'all';
  const all = await opsOrders();
  const counts = { action: all.filter((o) => o.group === 'action').length, progress: all.filter((o) => o.group === 'progress').length, done: all.filter((o) => o.group === 'done').length, all: all.length };
  return { g, list: g === 'all' ? all : all.filter((o) => o.group === g), counts };
}
