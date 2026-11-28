// 운영 보드 규칙 (DB 없이 — 테스트가 바로 부른다)
export type OpsGroup = 'action' | 'progress' | 'done';
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : `${w}s`}`;
/** 주문마다 운영자가 다음에 할 일과, 그게 지금 손이 가야 하는 일인지 */
export function nextStep(o: { state: string; drafts: number; placed: number; acked: number; missing: number; cancelRequested: boolean }): { step: string; group: OpsGroup } {
  const g = (step: string, group: OpsGroup) => ({ step, group: o.cancelRequested && group !== 'done' ? 'action' as const : group });
  switch (o.state) {
    case 'awaiting_payment': return g('Waiting for payment', 'progress');
    case 'paid': return g('Draft purchase orders', 'action');
    case 'procuring': case 'receiving':
      if (o.drafts) return g(`Place ${plural(o.drafts, 'purchase order')}`, 'action');
      if (o.placed) return g(`Waiting for ${plural(o.placed, 'supplier')}`, 'progress');
      return g(o.acked ? `Inspect parts from ${plural(o.acked, 'supplier')} when they arrive` : 'Check purchase orders', o.acked ? 'progress' : 'action');
    case 'procurement_exception': return g(`Refund or re-order ${plural(Math.max(o.missing, 0), 'piece')}`, 'action');
    case 'packing': return g('Ship', 'action');
    case 'shipped': return g('Mark delivered when the carrier confirms', 'progress');
    case 'delivered': return g('Buyer adds parts to My parts', 'done');
    default: return g('—', 'done');
  }
}
