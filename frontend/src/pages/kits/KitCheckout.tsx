import { Alert, Button, EmptyState, Field, Input, Panel, PriceTag } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { LEGAL_DRAFT_NOTICE_TEXT } from '@/lib/commerce';
import { CONTENTS_LABEL, ORIGIN_LABEL, SELLER_OF_RECORD_LABEL } from '@/lib/kits';
import type { KitView } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';

/** Kit checkout: shipping address (kept only on the shipment) and the pre-payment notices (KIT-04). */
export function KitCheckout() {
  const { sku = '' } = useParams();
  const { me, ready } = useSession();
  const navigate = useNavigate();
  const r = useApi<{ kit: KitView; creation: { slug: string; title: string } }>(`/kits/${encodeURIComponent(sku)}`);
  const [ack, setAck] = useState({ contents: false, safety: false, returns: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useTitle('키트 구매');
  if (!r || !ready) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="키트를 불러오지 못했어요">{r.error.message}</EmptyState>;
  if (!me) return <LoginPrompt next={`/kits/${sku}/checkout`} message="키트를 사려면 로그인해 주세요." />;
  const k = r.data.kit;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    try {
      const s = await apiFetch<{ order: { id: string }; payment: { url: string } }>(`/kits/${sku}/checkout`, {
        body: {
          quantity: 1, acknowledgements: ack,
          shipTo: { name: f.get('name'), phone: f.get('phone'), postcode: f.get('postcode'), address1: f.get('address1'), address2: f.get('address2') ?? '' },
        },
      });
      navigate(s.payment.url);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/kits/${k.skuCode}`}>← {k.title}</Link></p>
      <h1>키트 구매</h1>
      <Alert tone="warning"><strong>테스트 결제</strong> — 결제대행·물류 계약 전이라 실제로 돈이 나가거나 물건이 배송되지 않아요.</Alert>
      {error && <Alert tone="danger">{error}</Alert>}
      <form className="two-col" style={{ marginTop: 'var(--lefa-space-4)' }} onSubmit={submit}>
        <Panel>
          <h2>받는 곳</h2>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>주소는 이 배송에만 쓰이고, 운영자와 배송 담당 판매사만 볼 수 있어요.</p>
          <div className="form">
            <Field label="받는 분">{(id) => <Input id={id} name="name" required maxLength={40} autoComplete="name" />}</Field>
            <Field label="연락처">{(id) => <Input id={id} name="phone" required pattern="[0-9\-]{9,15}" autoComplete="tel" inputMode="tel" />}</Field>
            <Field label="우편번호">{(id) => <Input id={id} name="postcode" required pattern="[0-9]{5}" inputMode="numeric" autoComplete="postal-code" style={{ maxWidth: 140 }} />}</Field>
            <Field label="주소">{(id) => <Input id={id} name="address1" required maxLength={200} autoComplete="address-line1" />}</Field>
            <Field label="상세 주소">{(id) => <Input id={id} name="address2" maxLength={200} autoComplete="address-line2" />}</Field>
          </div>
        </Panel>
        <Panel>
          <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
            <h2 style={{ margin: 0 }}>{k.title}</h2>
            <dl className="price-rows">
              <dt>구성</dt><dd>{CONTENTS_LABEL[k.contents]}</dd>
              <dt>부품</dt><dd>{ORIGIN_LABEL[k.partsOrigin]}</dd>
              <dt>상품</dt><dd><PriceTag price={k.price} label="상품" /></dd>
              <dt>배송</dt><dd><PriceTag price={k.shipping} label="배송비" /></dd>
              <dt><strong>합계</strong></dt><dd><PriceTag price={k.total} label="합계" /></dd>
              <dt>판매</dt><dd>{SELLER_OF_RECORD_LABEL[k.partner.sellerOfRecord]} · 문의 {k.partner.supportContact}</dd>
            </dl>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>{LEGAL_DRAFT_NOTICE_TEXT}</p>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.contents} onChange={(e) => setAck({ ...ack, contents: e.target.checked })} /><span>구성({CONTENTS_LABEL[k.contents]}, {ORIGIN_LABEL[k.partsOrigin]})을 확인했어요.</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.safety} onChange={(e) => setAck({ ...ack, safety: e.target.checked })} /><span>사용 연령({k.ageLabel})과 주의 사항을 확인했어요.</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.returns} onChange={(e) => setAck({ ...ack, returns: e.target.checked })} /><span>반품·누락 처리 기준: {k.returnPolicy}</span></label>
            <Button type="submit" size="lg" disabled={busy || !Object.values(ack).every(Boolean)}>{k.total.amount?.toLocaleString('ko-KR')}원 결제하기</Button>
          </div>
        </Panel>
      </form>
    </>
  );
}
