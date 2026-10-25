import { Alert, Badge, Button, EmptyState, Field, Input } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, fmtDate } from '../api';
import { useLoad } from '../useLoad';
import { Decision } from './SalesReview';

interface Refund { id: string; orderId: string; reason: string; amount: { amount: number }; buyer: string; paidAt: string; opened: number; createdAt: string }
interface HeldOrder { id: string; state: string; amount: { amount: number }; holdReason: string; buyer: string; providerRef: string; createdAt: string }
interface Payout { id: string; seller: string; period: string; amount: { amount: number }; entries: number; status: string; holdReason: string | null; reference: string | null }
interface Reconciliation { period: string; orders: number; provider: number; ledger: number; mismatches: Array<{ orderId: string; provider: number; ledger: number }>; heldOrders: string[] }

const won = (n: number) => `₩${n.toLocaleString('ko-KR')}`;

/**
 * Refund queue, held orders and monthly settlement (PRD S5 COMR-06, COMR-07). Payouts are generated only
 * after provider money and the ledger reconcile; any mismatch holds the seller's payout.
 */
export function PaymentsPage() {
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const refunds = useLoad(() => api<{ items: Refund[] }>('/admin/refunds?status=requested'), []);
  const held = useLoad(() => api<{ items: HeldOrder[] }>('/admin/orders?status=hold'), []);
  const rec = useLoad(() => api<Reconciliation>(`/admin/reconciliation?period=${period}`), [period]);
  const payouts = useLoad(() => api<{ items: Payout[] }>(`/admin/payouts?period=${period}`), [period]);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const reloadAll = () => { void refunds.reload(); void held.reload(); void rec.reload(); void payouts.reload(); };
  const done = (t: string) => { setMsg({ tone: 'success', text: t }); reloadAll(); };
  const fail = (e: unknown) => setMsg({ tone: 'danger', text: errorText(e) });
  return (
    <>
      <div className="ops-head"><h1>결제·정산</h1></div>
      <Alert tone="warning">결제대행 계약 전: 모든 결제는 샌드박스(실제 돈 이동 없음)입니다.</Alert>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <h2>환불 요청</h2>
      {refunds.data?.items.length === 0 && <EmptyState title="검토할 환불 요청이 없습니다" />}
      {refunds.data?.items.map((f) => (
        <div key={f.id} className="lefa-panel" style={{ marginBottom: 'var(--lefa-space-3)' }}>
          <strong>{won(f.amount.amount)}</strong> · @{f.buyer} · 결제 {fmtDate(f.paidAt)} · 설명서 열람 {f.opened}회
          <p>{f.reason}</p>
          <Decision options={[['approve', '환불 승인'], ['reject', '반려']]} onSubmit={(v, note) => api(`/admin/refunds/${f.id}`, { method: 'PATCH', body: { decision: v, note } }).then(() => done('환불 요청을 처리했습니다.'), fail)} />
        </div>
      ))}

      <h2>보류 주문</h2>
      {held.data?.items.length === 0 && <EmptyState title="보류된 주문이 없습니다" />}
      {held.data && held.data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>주문</th><th>구매자</th><th>금액</th><th>상태</th><th>사유</th><th>PG 참조</th></tr></thead>
            <tbody>{held.data.items.map((o) => <tr key={o.id}><td className="mono">{o.id.slice(0, 8)}</td><td>@{o.buyer}</td><td>{won(o.amount.amount)}</td><td>{o.state}</td><td>{o.holdReason}</td><td className="mono">{o.providerRef}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      <div className="ops-head" style={{ marginTop: 'var(--lefa-space-6)' }}>
        <h2>월 정산</h2>
        <div className="ops-filter"><Field label="기간 (UTC 월)">{(id) => <Input id={id} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />}</Field></div>
      </div>
      {rec.error && <Alert tone="danger">{rec.error}</Alert>}
      {rec.data && (
        <p>
          주문 {rec.data.orders}건 · 결제대행사 기준 {won(rec.data.provider)} · 원장 기준 {won(rec.data.ledger)}{' '}
          {rec.data.mismatches.length === 0 ? <Badge tone="success">대사 일치</Badge> : <Badge tone="danger">불일치 {rec.data.mismatches.length}건</Badge>}
          {rec.data.heldOrders.length > 0 && <> <Badge tone="warning">보류 주문 {rec.data.heldOrders.length}건</Badge></>}
        </p>
      )}
      <Button size="sm" onClick={() => api('/admin/payouts/generate', { method: 'POST', body: { period } }).then(() => done('정산서를 만들었습니다.'), fail)}>대사 후 정산서 만들기</Button>
      {payouts.data && payouts.data.items.length > 0 && (
        <div className="lefa-table-wrap" style={{ marginTop: 'var(--lefa-space-3)' }}>
          <table className="lefa-table">
            <thead><tr><th>판매자</th><th>금액</th><th>원장 행</th><th>상태</th><th>처리</th></tr></thead>
            <tbody>
              {payouts.data.items.map((p) => (
                <tr key={p.id}>
                  <td>{p.seller}</td><td>{won(p.amount.amount)}</td><td>{p.entries}</td>
                  <td><Badge tone={p.status === 'paid' ? 'success' : p.status === 'held' ? 'warning' : 'info'}>{p.status}</Badge>{p.holdReason && <div className="lefa-muted">{p.holdReason}</div>}{p.reference && <div className="mono">{p.reference}</div>}</td>
                  <td><PayoutAction p={p} onDone={done} onError={fail} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function PayoutAction({ p, onDone, onError }: { p: Payout; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [text, setText] = useState('');
  if (p.status === 'paid') return null;
  const patch = (body: object, t: string) => api(`/admin/payouts/${p.id}`, { method: 'PATCH', body }).then(() => { setText(''); onDone(t); }, onError);
  return (
    <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
      <Input aria-label={p.status === 'approved' ? '이체 참조' : '메모'} value={text} onChange={(e) => setText(e.target.value)} placeholder={p.status === 'approved' ? '이체 참조' : p.status === 'held' ? '보류 해소 메모' : ''} style={{ maxWidth: 160 }} />
      {p.status === 'approved'
        ? <Button size="sm" disabled={!text.trim()} onClick={() => patch({ status: 'paid', reference: text.trim() }, '지급 완료로 기록했습니다.')}>지급 완료</Button>
        : <Button size="sm" disabled={p.status === 'held' && !text.trim()} onClick={() => patch({ status: 'approved', ...(p.status === 'held' && { holdReason: text.trim() }) }, '지급을 승인했습니다.')}>지급 승인</Button>}
    </div>
  );
}
