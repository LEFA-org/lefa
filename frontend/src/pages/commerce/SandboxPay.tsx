import { Alert, Button, EmptyState, Panel } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import type { OrderDetail } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';

/**
 * Stand-in for a PG's hosted payment window. The buttons ask the sandbox provider to send its signed
 * webhook; this page never tells the server "paid" by itself. Never available in production.
 */
export function SandboxPay() {
  const { orderId = '' } = useParams();
  const { me, ready } = useSession();
  const navigate = useNavigate();
  const r = useApi<OrderDetail>(me ? `/orders/${orderId}` : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTitle('테스트 결제');
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/pay/sandbox/${orderId}`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="주문을 불러오지 못했어요">{r.error.message}</EmptyState>;
  const o = r.data.order;
  const send = async (outcome: 'succeeded' | 'failed') => {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/payments/sandbox/${orderId}/simulate`, { body: { outcome } });
      navigate(`/orders/${orderId}`, { replace: true });
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <div style={{ maxWidth: 480, margin: 'var(--lefa-space-6) auto' }}>
      <Panel>
        <div className="lefa-stack">
          <h1 style={{ margin: 0 }}>LEFA 테스트 결제창</h1>
          <Alert tone="warning">실제 결제대행사가 아닌 시험용 화면이에요. 어떤 버튼을 눌러도 돈이 나가지 않아요.</Alert>
          <p style={{ margin: 0 }}>{r.data.lines[0]?.creation.title} v{r.data.lines[0]?.version} · <strong>{o.amount.amount?.toLocaleString('ko-KR')}원</strong></p>
          {error && <Alert tone="danger">{error}</Alert>}
          {o.state === 'pending_payment' ? (
            <div className="lefa-row">
              <Button disabled={busy} onClick={() => send('succeeded')}>결제 성공으로 진행</Button>
              <Button variant="secondary" disabled={busy} onClick={() => send('failed')}>결제 실패로 진행</Button>
            </div>
          ) : <Button variant="secondary" onClick={() => navigate(`/orders/${orderId}`)}>주문 보기</Button>}
          <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>결과는 결제대행사가 서버로 보내는 서명된 알림(웹훅)으로만 반영돼요.</p>
        </div>
      </Panel>
    </div>
  );
}
