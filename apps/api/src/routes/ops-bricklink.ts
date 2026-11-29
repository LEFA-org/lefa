import { eq } from 'drizzle-orm';
import { procurementLines, procurementOrders, orderLines, quoteLines } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog } from '@api/lib/parts/catalog';
import { toBrickLinkXml, type BrickLinkItem } from '@api/lib/parts/io';
import { toBrickLink } from '@api/lib/parts/lookup';

// 운영자가 BrickLink Wanted List에 올릴 XML — 견적 확인용(GET /api/ops/quotes/:id/bricklink.xml)과 발주용(GET /api/ops/po/:id/bricklink.xml)
const xml = (items: BrickLinkItem[], name: string) => new Response(toBrickLinkXml(items), { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${name}-bricklink.xml"` } });
const staff = async () => (await getViewer())?.role === 'staff';
async function items(lines: { part: string; color: number; qty: number; condition: 'new' | 'used' | 'any' }[]): Promise<BrickLinkItem[]> {
  const cat = await catalog();
  return lines.map((l) => { const b = toBrickLink(cat, l.part, l.color); return { itemId: b.itemId, color: b.color, qty: l.qty, condition: l.condition, remarks: b.check ? `Check: ${b.check} (LDraw ${l.part}/${l.color})` : undefined }; });
}

/** 견적의 모든 줄 (막힌 줄 제외). 상태는 비워 둔다 — 제안마다 BrickLink에서 새것/중고를 고른다 */
export async function QUOTE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await staff())) return new Response('Not found', { status: 404 });
  const { id } = await params;
  const lines = (await db.select().from(quoteLines).where(eq(quoteLines.quoteId, id))).filter((l) => l.status !== 'blocked');
  if (!lines.length) return new Response('Not found', { status: 404 });
  return xml(await items(lines.map((l) => ({ part: l.part, color: l.color, qty: l.qtyRequested, condition: 'any' }))), `quote-${id.slice(0, 8)}`);
}

/** 발주서의 줄 — 주문 줄의 새것/중고 그대로 */
export async function PO(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await staff())) return new Response('Not found', { status: 404 });
  const { id } = await params;
  const rows = await db.select({ p: procurementLines, o: orderLines }).from(procurementLines).innerJoin(orderLines, eq(orderLines.id, procurementLines.orderLineId)).where(eq(procurementLines.procurementOrderId, id));
  const [po] = await db.select({ id: procurementOrders.id }).from(procurementOrders).where(eq(procurementOrders.id, id));
  if (!po || !rows.length) return new Response('Not found', { status: 404 });
  return xml(await items(rows.map(({ p, o }) => ({ part: o.part, color: o.color, qty: p.qty, condition: o.condition }))), `po-${id.slice(0, 8)}`);
}
