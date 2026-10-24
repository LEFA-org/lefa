import { Alert, Badge, Button, ButtonLink, EmptyState, Panel, PriceTag } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { DIGITAL_CONTENT_NOTICE, LEGAL_DRAFT_NOTICE_TEXT, PLATFORM_ROLE_NOTICE } from '@/lib/commerce';
import type { ListingView } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';
import { SellerInfo } from './SellerInfo';

/**
 * Checkout (PRD S5 §7): what is (and is not) included is stated before paying — instructions only, no
 * parts. The buyer's acknowledgements are stored on the order; the server recalculates the price.
 */
export function Checkout() {
  const { listingId = '' } = useParams();
  const { me, ready } = useSession();
  const navigate = useNavigate();
  const r = useApi<ListingView>(`/listings/${listingId}`);
  const [ack, setAck] = useState({ partsNotIncluded: false, digitalContent: false, terms: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useTitle('설명서 구매');
  if (!r || !ready) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="판매 정보를 불러오지 못했어요">{r.error.message}</EmptyState>;
  const v = r.data;
  if (!me) return <LoginPrompt next={`/checkout/${listingId}`} message="설명서를 사려면 로그인해 주세요." />;
  if (v.viewer.owned) return <EmptyState title="이미 가지고 있는 설명서예요" action={<ButtonLink as={Link} href="/workshop/library">자료함 열기</ButtonLink>} />;
  const canPay = v.listing.status === 'active' && !v.viewer.isSeller && Object.values(ack).every(Boolean) && v.policy.provider !== 'disabled';

  async function pay() {
    setBusy(true); setError(null);
    try {
      const s = await apiFetch<{ order: { id: string }; payment: { url: string } }>('/checkout/sessions', { body: { listingId, acknowledgements: ack } });
      navigate(s.payment.url);
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }

  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/creations/${v.creation.slug}`}>← {v.creation.title}</Link></p>
      <h1>설명서 구매</h1>
      {v.policy.provider === 'sandbox' && <Alert tone="warning"><strong>테스트 결제</strong> — 결제대행 계약 전이라 실제로 돈이 나가지 않는 시험용 결제창으로 연결돼요.</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="two-col" style={{ marginTop: 'var(--lefa-space-4)' }}>
        <Panel>
          <h2>{v.creation.title} <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-md)' }}>v{v.release.version}</span></h2>
          <dl className="price-rows">
            <dt>설명서</dt><dd><PriceTag price={v.listing.price} label="설명서 가격" /></dd>
            <dt>부품</dt><dd><Badge>포함 안 됨</Badge> <span className="lefa-muted">필수 {v.includes.bom.pieces}개 · 별도 준비</span></dd>
            <dt>배송</dt><dd><span className="lefa-muted">없음 (디지털 파일)</span></dd>
          </dl>
          <h3>포함된 것</h3>
          <ul>{v.includes.files.map((f) => <li key={f.filename}>{f.filename} · {f.format === 'pdf' ? `PDF ${f.pages}쪽` : '이미지'}</li>)}</ul>
          <ul className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
            <li>LEFA 조립 모드(진도 저장·문제 알리기)와 자료함 다운로드</li>
            {v.listing.freeUpdates && <li>이 작품의 이후 유료 버전도 추가 결제 없이 받아요</li>}
            {v.listing.supportNote && <li>창작자 지원 안내: {v.listing.supportNote}</li>}
          </ul>
          <p style={{ margin: 0 }}><Link href={`/creations/${v.creation.slug}/prepare`}>부품은 얼마나 들까? 부품 준비 계산해 보기</Link></p>
        </Panel>
        <Panel>
          <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
            <h2 style={{ margin: 0 }}>결제 전 확인</h2>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>{LEGAL_DRAFT_NOTICE_TEXT}</p>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.partsNotIncluded} onChange={(e) => setAck({ ...ack, partsNotIncluded: e.target.checked })} />
              <span><strong>설명서 파일만</strong> 사는 것이고, 레고 부품은 포함되지 않는다는 것을 확인했어요.</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.digitalContent} onChange={(e) => setAck({ ...ack, digitalContent: e.target.checked })} />
              <span>{DIGITAL_CONTENT_NOTICE(v.policy.refundWindowDays)}</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={ack.terms} onChange={(e) => setAck({ ...ack, terms: e.target.checked })} />
              <span>개인적인 조립 목적으로만 쓰고, 파일을 다시 배포하지 않을게요. (<Link href="/legal/copyright">저작권·권리 정책</Link>)</span></label>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>{PLATFORM_ROLE_NOTICE}</p>
            <SellerInfo seller={v.seller} />
            {v.viewer.isSeller && <Alert tone="info">내 작품은 구매할 수 없어요.</Alert>}
            {v.listing.status !== 'active' && <Alert tone="warning">지금은 판매가 중지된 설명서예요.</Alert>}
            <Button size="lg" disabled={!canPay || busy} onClick={pay}>{v.listing.price.amount?.toLocaleString('ko-KR')}원 결제하기</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
