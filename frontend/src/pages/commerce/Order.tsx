import { Alert, Badge, Button, ButtonLink, EmptyState, Field, Panel, PriceTag, Textarea } from '@lefa/ui';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { LEGAL_DRAFT_NOTICE_TEXT, ORDER_STATE_LABEL } from '@/lib/commerce';
import { fmtDateTime } from '@/lib/labels';
import type { OrderDetail } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';
import { KitOrderSection } from './KitOrderSection';
import { SellerInfo } from './SellerInfo';

const REFUND_LABEL = { requested: '검토 중', approved: '환불 진행 중', rejected: '반려', completed: '환불 완료', failed: '환불 실패' } as const;

/** Order receipt + refund request (COMR-06). States change only from verified PG events. */
export function Order() {
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const refresh = useRefresh();
  const r = useApi<OrderDetail>(me ? `/orders/${id}` : null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  useTitle('주문');
  const state = r?.ok ? r.data.order.state : null;
  // A just-paid order may still be waiting for the provider's webhook.
  useEffect(() => {
    if (state !== 'pending_payment' && state !== 'paid') return;
    const t = setTimeout(refresh, 1500);
    return () => clearTimeout(t);
  }, [state, refresh]);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/orders/${id}`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="주문을 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { order: o, lines, refunds, refund } = r.data;
  const open = refunds.find((f) => f.state === 'requested' || f.state === 'approved');
  const run = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); refresh(); } catch (e) { setError(errorText(e)); } };
  return (
    <>
      <p style={{ margin: 0 }}><Link href="/workshop/library">← 자료함</Link></p>
      <div className="page-head">
        <h1>주문 <Badge tone={o.state === 'fulfilled' ? 'success' : ['failed', 'refunded', 'chargeback', 'cancelled'].includes(o.state) ? 'neutral' : 'info'}>{ORDER_STATE_LABEL[o.state]}</Badge></h1>
        <span className="lefa-muted mono" style={{ fontSize: 'var(--lefa-text-sm)' }}>{o.id}</span>
      </div>
      {o.state === 'fulfilled' && <Alert tone="success">구매가 끝났어요. 자료함에서 설명서를 열거나 바로 조립을 시작할 수 있어요.</Alert>}
      {o.state === 'failed' && <Alert tone="warning">결제가 완료되지 않았어요. 다시 시도해 주세요.</Alert>}
      {o.holdReason && <Alert tone="warning">결제 금액 확인이 필요해 운영팀이 살펴보고 있어요.</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="two-col" style={{ marginTop: 'var(--lefa-space-4)' }}>
        <Panel>
          <h2>영수증</h2>
          {lines.map((l) => (
            <div key={l.id} className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
              <strong><Link href={`/creations/${l.creation.slug}`}>{l.creation.title}</Link> v{l.version} {l.kit ? `· ${l.kit.title}` : '설명서'}</strong>
              <dl className="price-rows">
                {l.kit ? <>
                  <dt>키트</dt><dd><PriceTag price={l.price} label="키트 가격" /> × {l.quantity}</dd>
                  <dt>배송</dt><dd><PriceTag price={l.shipping} label="배송비" /></dd>
                  <dt>설명서</dt><dd>{l.kit.contents === 'full_kit' ? '포함 (자료함)' : <Badge>포함 안 됨</Badge>}</dd>
                </> : <>
                  <dt>설명서</dt><dd><PriceTag price={l.price} label="설명서 가격" /></dd>
                  <dt>부품</dt><dd><Badge>포함 안 됨</Badge></dd>
                </>}
                <dt>결제일</dt><dd>{fmtDateTime(o.paidAt)}</dd>
                <dt>결제 수단</dt><dd>{o.provider === 'sandbox' ? '테스트 결제 (실제 결제 아님)' : o.provider}</dd>
              </dl>
              <SellerInfo seller={l.seller} />
            </div>
          ))}
          <div className="lefa-row" style={{ marginTop: 'var(--lefa-space-3)' }}>
            {o.state === 'fulfilled' && <ButtonLink as={Link} href="/workshop/library" size="sm">자료함 열기</ButtonLink>}
            {o.state === 'pending_payment' && <>
              <ButtonLink as={Link} href={`/pay/sandbox/${o.id}`} size="sm">결제 계속하기</ButtonLink>
              <Button size="sm" variant="ghost" onClick={() => run(() => apiFetch(`/orders/${o.id}/cancel`, { body: {} }))}>주문 취소</Button>
            </>}
          </div>
        </Panel>
        <Panel>
          <h2>환불</h2>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{LEGAL_DRAFT_NOTICE_TEXT}</p>
          {refunds.length > 0 && (
            <ul className="list" style={{ marginBottom: 'var(--lefa-space-3)' }}>
              {refunds.map((f) => (
                <li key={f.id} className="list-item">
                  <span>{fmtDateTime(f.createdAt)} · {f.reason}{f.decisionNote && <><br /><span className="lefa-muted">운영팀: {f.decisionNote}</span></>}</span>
                  <Badge tone={f.state === 'completed' ? 'success' : f.state === 'rejected' ? 'danger' : 'info'}>{REFUND_LABEL[f.state]}{f.autoApproved ? ' · 자동' : ''}</Badge>
                </li>
              ))}
            </ul>
          )}
          {refund.allowed && !open ? (
            <form className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }} onSubmit={(e) => { e.preventDefault(); void run(() => apiFetch(`/orders/${o.id}/refund-request`, { body: { reason } })); }}>
              <Alert tone="info">{refund.reason}</Alert>
              <Field label="환불 사유">{(fid) => <Textarea id={fid} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={2} maxLength={1000} />}</Field>
              <div><Button size="sm" variant="secondary" type="submit">환불 요청</Button></div>
            </form>
          ) : !open && <p className="lefa-muted" style={{ margin: 0 }}>{refund.reason}</p>}
        </Panel>
      </div>
      {lines.some((l) => l.kit) && <KitOrderSection orderId={o.id} paid={['paid', 'fulfilled'].includes(o.state)} />}
    </>
  );
}
