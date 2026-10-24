import { Alert, Badge, Button, EmptyState, Field, Input, Panel, PriceTag, Select } from '@lefa/ui';
import { useState } from 'react';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { KitStudio } from '@/components/studio/KitStudio';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { LISTING_STATUS_LABEL, LISTING_STATUS_TONE, ORDER_STATE_LABEL, SELLER_STATE_LABEL } from '@/lib/commerce';
import { fmtDate } from '@/lib/labels';
import { fmtMoney } from '@/lib/parts';
import type { Listing, OrderState, Price, SellerAccount } from '@/lib/types';

interface Sales {
  seller: SellerAccount | null;
  listings: Array<Listing & { creation: { title: string; slug: string }; sold: number }>;
  totals: { gross: number; reversed: number; platform_fee: number; pg_fee: number; net: number } | null;
  fees?: { platformFeeBps: number; pgFeeBps: number };
  payouts: Array<{ id: string; period: string; amount: Price; status: string; holdReason: string | null; paidAt: string | null }>;
  recent: Array<{ id: string; title: string; version: string; price: Price; state: OrderState; createdAt: string }>;
}

const PAYOUT_LABEL: Record<string, string> = { draft: '정산 예정', held: '보류', approved: '지급 승인', paid: '지급 완료' };

/** Creator sales overview (COMR-08): totals from the ledger, payouts, recent sales — never buyer identities. */
export function StudioSales() {
  useTitle('판매 관리');
  const { me, ready } = useSession();
  const r = useApi<Sales & { termsVersion?: string }>(me ? '/studio/sales' : null);
  const terms = useApi<{ termsVersion: string }>(me ? '/sellers/me' : null);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next="/studio/sales" />;
  if (!me.roles.includes('creator')) return <EmptyState title="창작자만 판매할 수 있어요" />;
  if (!r || !terms) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  const d = r.data;
  return (
    <>
      <p style={{ margin: 0 }}><Link href="/studio">← Studio</Link></p>
      <h1>판매 관리</h1>
      <div className="two-col">
        <Panel>
          <h2>판매자 정보 {d.seller && <Badge tone={d.seller.verificationState === 'verified' ? 'success' : 'warning'}>{SELLER_STATE_LABEL[d.seller.verificationState]}</Badge>}</h2>
          {d.seller?.reviewNote && <p style={{ fontSize: 'var(--lefa-text-sm)' }}>운영 의견: {d.seller.reviewNote}</p>}
          <SellerForm current={d.seller} termsVersion={terms.ok ? terms.data.termsVersion : ''} />
        </Panel>
        <Panel>
          <h2>정산 요약</h2>
          {!d.totals ? <p className="lefa-muted">판매자 등록 후 표시돼요.</p> : (
            <>
              <dl className="price-rows">
                <dt>판매액</dt><dd>{fmtMoney(d.totals.gross)}</dd>
                <dt>환불·지급 거절</dt><dd>{fmtMoney(d.totals.reversed)}</dd>
                <dt>LEFA 수수료</dt><dd>{fmtMoney(d.totals.platform_fee)}</dd>
                <dt>결제 수수료</dt><dd>{fmtMoney(d.totals.pg_fee)}</dd>
                <dt><strong>정산 대상</strong></dt><dd><strong>{fmtMoney(d.totals.net)}</strong></dd>
              </dl>
              {d.fees && <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>수수료율(초안, 미확정): LEFA {d.fees.platformFeeBps / 100}% · 결제 {d.fees.pgFeeBps / 100}%. 월 단위로 결제대행사 입금과 대사한 뒤 지급해요. 맞지 않으면 보류돼요.</p>}
              <ul className="list">
                {d.payouts.map((p) => (
                  <li key={p.id} className="list-item">
                    <span>{p.period} · <PriceTag price={p.amount} label="정산액" /></span>
                    <Badge tone={p.status === 'paid' ? 'success' : p.status === 'held' ? 'warning' : 'info'}>{PAYOUT_LABEL[p.status]}{p.holdReason && ` · ${p.holdReason}`}</Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
      <section className="section" aria-labelledby="my-listings" style={{ marginTop: 'var(--lefa-space-6)' }}>
        <h2 id="my-listings">판매 중인 설명서</h2>
        {d.listings.length === 0 ? <p className="lefa-muted">작품 편집 화면의 ‘유료 설명서 판매’에서 판매를 등록해요.</p> : (
          <ul className="list">
            {d.listings.map((l) => (
              <li key={l.id} className="list-item">
                <span><Link href={`/creations/${l.creation.slug}`}>{l.creation.title}</Link> v{l.version} · <PriceTag price={l.price} label="판매가" /> · 판매 {l.sold}건</span>
                <Badge tone={LISTING_STATUS_TONE[l.status]}>{LISTING_STATUS_LABEL[l.status]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="section" aria-labelledby="my-kits">
        <h2 id="my-kits">실물 키트</h2>
        <KitStudio />
      </section>
      {d.recent.length > 0 && (
        <section className="section" aria-labelledby="recent-sales">
          <h2 id="recent-sales">최근 판매</h2>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>구매자 개인정보는 보여 주지 않아요.</p>
          <ul className="list">
            {d.recent.map((o) => (
              <li key={o.id} className="list-item">
                <span>{o.title} v{o.version} · {fmtMoney(o.price.amount!)}</span>
                <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{ORDER_STATE_LABEL[o.state]} · {fmtDate(o.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SellerForm({ current, termsVersion }: { current: SellerAccount | null; termsVersion: string }) {
  const refresh = useRefresh();
  const [type, setType] = useState<'individual' | 'business'>(current?.businessType ?? 'individual');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setMsg(null);
    try {
      await apiFetch('/sellers/onboarding', {
        body: {
          displayName: f.get('displayName'), businessType: type, legalName: f.get('legalName'),
          businessNumber: type === 'business' ? f.get('businessNumber') : null, mailOrderNumber: (f.get('mailOrderNumber') as string) || null,
          accountLast4: f.get('accountLast4'), termsVersion, agree: f.get('agree') === 'on',
        },
      });
      setMsg({ tone: 'success', text: '판매자 정보를 저장했어요. 운영팀 확인 후 판매할 수 있어요.' });
      refresh();
    } catch (err) { setMsg({ tone: 'danger', text: errorText(err) }); }
  }
  return (
    <form className="form" onSubmit={submit}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Field label="판매자 표시 이름" hint="영수증과 상품 화면에 보여요.">{(id, d) => <Input id={id} aria-describedby={d} name="displayName" required maxLength={60} defaultValue={current?.displayName} />}</Field>
      <Field label="판매자 유형">{(id) => <Select id={id} value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="individual">개인</option><option value="business">사업자</option></Select>}</Field>
      <Field label={type === 'business' ? '상호' : '실명'}>{(id) => <Input id={id} name="legalName" required maxLength={100} defaultValue={current?.legalName} />}</Field>
      {type === 'business' && <>
        <Field label="사업자등록번호" hint="000-00-00000">{(id, d) => <Input id={id} aria-describedby={d} name="businessNumber" required pattern="[0-9]{3}-[0-9]{2}-[0-9]{5}" defaultValue={current?.businessNumber ?? ''} />}</Field>
        <Field label="통신판매업 신고번호 (있으면)">{(id) => <Input id={id} name="mailOrderNumber" maxLength={40} defaultValue={current?.mailOrderNumber ?? ''} />}</Field>
      </>}
      <Field label="정산 계좌 끝 4자리" hint="전체 계좌 정보는 결제대행사 정산 등록에서 받아요. LEFA는 끝 4자리만 보관해요.">
        {(id, d) => <Input id={id} aria-describedby={d} name="accountLast4" required pattern="[0-9]{4}" inputMode="numeric" style={{ maxWidth: 120 }} />}
      </Field>
      <label className="lefa-checkbox"><input type="checkbox" name="agree" required /><span>판매자 이용약관({termsVersion}, 법무 검토 전 초안)에 동의해요. 신원·사업자 정보가 바뀌면 다시 확인을 받아요.</span></label>
      <div><Button type="submit" size="sm">{current ? '판매자 정보 수정' : '판매자 등록'}</Button></div>
    </form>
  );
}
