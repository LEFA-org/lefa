import { eq } from 'drizzle-orm';
import { users } from '@lefa/db';
import { notFound } from '@api/request';
import { db } from '@api/lib/db';
import { requireStaff } from '@api/lib/auth';
import { allocationsOf, opsSuppliers, quoteView } from '@api/lib/commerce/queries';
import { planQuote } from '@api/lib/commerce/service';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const id = params.id!;
  const q = await quoteView(id); if (!q) notFound();
  const reviewing = q.status === 'reviewing';
  const plan = reviewing ? await planQuote(id) : null;
  const allocs = reviewing ? [] : await allocationsOf(id);
  const supName = new Map<string, string>([...(await opsSuppliers()).map((x) => [x.s.id, x.s.name] as [string, string]), ...allocs.map((a) => [a.a.supplierId, a.supplier] as [string, string])]);
  const byLine = (lineId: string) => reviewing ? plan!.plan.allocations.filter((a) => a.key === lineId).map((a) => ({ supplier: supName.get(a.supplierId) ?? a.supplierId, qty: a.qty, cost: a.unitCostKrw })) : allocs.filter((a) => a.a.quoteLineId === lineId).map((a) => ({ supplier: supName.get(a.a.supplierId) ?? a.a.supplierId, qty: a.a.qty, cost: a.a.unitCostKrw }));
  // 줄마다: 공급 계획 · 승인하면 매길 값
  const rows = q.lines.map((l) => ({ l, a: byLine(l.id), planned: reviewing ? plan!.lines.find((x) => x.id === l.id) ?? null : null }));
  const [buyer] = await db.select({ email: users.email }).from(users).where(eq(users.id, q.userId));
  return { id, q, buyer: buyer?.email ?? '', reviewing, rows, money: plan?.money, suppliers: plan?.plan.suppliers.length ?? 0, leadDays: plan?.leadDays ?? 0 };
}
