import { CircleAlert, Info, RefreshCw } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Button } from 'ultima-ds';
import { estimateWorkCost } from '@/actions/part-checks';
import { money, stamp, unitMoney } from '@/components/plan/format';
import { isStaleReply } from '@/components/plan/coverage';
import { missingText, timeText, usd } from '@/components/parts/PartChecks';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { CostEstimate } from '@api/lib/queries/part-checks';
import '@/styles/parts-price.css';

// Parts 탭 맨 위의 가격 띠 (D32): 큰 금액 · 시세를 본 때(작게) · 계산 버튼. 상태는 처음 · 계산 중 · 최신 · 오류/한도 소진(안 사라지는 한 줄).
// 탭을 열 때 자동으로 묻지 않는다 — 버튼을 눌러야 BrickLink에 묻는다 (하루 한도를 아끼려고)

type Reply = { ok?: boolean; error?: string; message?: string; reason?: 'budget' | 'rate' | 'unavailable' | 'failed'; partial?: boolean; retryAt?: string; counts?: { confirmed: number; total: number; remaining: number; unfillable: number } } | undefined;

export function PriceStrip({ e, connected, projectId, revisionId, extraNote }: { e: CostEstimate; connected: boolean; projectId: string; revisionId: string; /** 필터 줄에서 온 안내 한 줄 (중고 시세를 못 물었을 때) */ extraNote?: string | null }) {
  const t = useT(); const router = useRouter();
  const [pending, start] = useTransition(); const [reply, setReply] = useState<Reply>(undefined);
  const v = usd(t, e); const at = timeText(t, e);
  // 가격 계산은 한 번에 하나: 계산 중에는 또 누르지 않는다. 계산하는 동안 기준 · 상태를 바꾸면(입력 해시가 달라진다) 늦게 온 응답이 새 선택을 덮지 않게 버린다 (T11)
  const busy = useRef(false); const live = useRef(e.calc.inputHash); live.current = e.calc.inputHash;
  const calc = () => {
    if (busy.current) return;
    busy.current = true; const sent = e.calc.inputHash;
    start(async () => {
      setReply(undefined);
      let r: Reply;
      try { r = await estimateWorkCost(projectId, revisionId, e.basis); } catch { r = { error: 'Couldn’t calculate the prices. Try again.', reason: 'failed' }; }
      busy.current = false;
      if (!isStaleReply(sent, live.current)) setReply(r);
      router.refresh();
    });
  };
  const priced = e.total !== null; const full = e.calc.fullPartsTotal !== null;
  const missing = missingText(t, e.calc.missingByReason);
  // 한도 · 속도 제한은 이 화면에서 더 눌러도 소용없다 — 이유가 보이는 채로 버튼을 잠근다
  const locked = reply?.reason === 'budget' || reply?.reason === 'rate' || reply?.reason === 'unavailable';
  const note = reply?.error ?? (reply?.partial || reply?.message === 'Prices are already up to date.' ? reply.message : undefined);
  return (
    <section className="lf-pp__strip" aria-label={t('Estimated cost')} aria-busy={pending}>
      <div className="lf-pp__main">
        <div className="lf-row lf-pp__label"><h2>{t('Estimated cost')}</h2><Tag color="warning">{t('Estimate')}</Tag></div>
        {!connected ? <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p>
          : pending && !priced ? <><span className="lf-pp__skeleton" aria-hidden /><span className="lf-caption" role="status">{t('Looking up prices…')}</span></>
          : priced && full ? <>
            <b className="lf-pp__amount">{t('About {amount}', { amount: v.main })}</b>
            <span className="lf-caption" role={pending ? 'status' : undefined}>{pending ? t('Looking up prices…') : [v.krw && t('≈ {amount}', { amount: v.krw }), t('Prices confirmed: {n}/{m} pieces', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty) }), e.basis === 'average' && t('Estimate based on the average price'), t('Shipping isn’t included.'), at && t('Prices as of {time}', { time: at })].filter(Boolean).join(' · ')}</span>
          </> : priced ? <>
            {/* 일부만 확인: 완성 합계처럼 보이는 큰 금액을 만들지 않는다 */}
            <b className="lf-pp__amount" data-testid="price-partial">{t('Prices confirmed: {n}/{m} pieces', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty) })}</b>
            <span className="lf-caption" role={pending ? 'status' : undefined}>{pending ? t('Looking up prices…') : [t('{n} pieces not confirmed', { n: t.num(e.calc.unpricedQty) }), t('Confirmed so far: {amount}', { amount: v.main }), v.krw && t('≈ {amount}', { amount: v.krw }), at && t('Prices as of {time}', { time: at })].filter(Boolean).join(' · ')}</span>
            {missing && !pending && <span className="lf-caption" data-testid="price-missing">{missing}</span>}
          </> : <>
            <b className="lf-pp__amount lf-pp__amount--none">{t('No prices yet')}</b>
            <span className="lf-caption">{t('Lefa looks up the BrickLink prices of your {n} lines to make the estimate.', { n: t.num(e.lines) })}</span>
          </>}
        {connected && !pending && e.calc.detailRetryAt && Date.parse(e.calc.detailRetryAt) > Date.now() && <p className="lf-pp__note" role="note" data-testid="detail-retry"><Info size={16} aria-hidden />{t('Some unit prices couldn’t be checked yet. Try again after {time}.', { time: stamp(t, e.calc.detailRetryAt) })}</p>}
        {note && !pending && reply?.counts && reply.counts.remaining === 0 && reply.counts.unfillable > 0 && <p className="lf-pp__note" role="status" data-testid="price-unfillable"><Info size={16} aria-hidden />{t('{n} kinds can’t be filled by looking them up again.', { n: t.num(reply.counts.unfillable) })}</p>}
        {note && !pending && reply?.counts && reply.counts.remaining > 0 && <p className="lf-pp__note" role="status" data-testid="price-remaining"><Info size={16} aria-hidden />{[t('This time {n}/{m} kinds were confirmed.', { n: t.num(reply.counts.confirmed), m: t.num(reply.counts.total) }), t('You can look up the remaining {n} again.', { n: t.num(reply.counts.remaining) }), reply.retryAt && t('Try again after {time}.', { time: stamp(t, reply.retryAt) })].filter(Boolean).join(' ')}</p>}
        {extraNote && <p className="lf-pp__note" role="status" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(extraNote)}</p>}
        {note && !pending && <p className="lf-pp__note" role={reply?.error ? 'alert' : 'status'} data-tone={reply?.error ? 'warning' : undefined}><CircleAlert size={16} aria-hidden />{t(note)}</p>}
      </div>
      {connected && <Button variant={priced ? 'secondary' : 'primary'} loading={pending} disabled={pending || locked} leadingIcon={pending ? undefined : <RefreshCw size={16} />} onClick={calc}>
        {pending ? t('Looking up…') : priced ? t('Calculate again') : t('Calculate prices')}
      </Button>}
    </section>
  );
}

/** 줄의 합계 (USD). 값이 없으면 0이 아니라 — */
export const priceText = (t: ReturnType<typeof useT>, n: number | null) => (n === null ? '—' : money(n, 'USD', t.locale));
/** 줄의 단가 (USD): 소수 4자리까지, 양수 단가가 0.00으로 보이지 않게 */
export const unitText = (t: ReturnType<typeof useT>, n: number | null) => (n === null ? '—' : unitMoney(n, 'USD', t.locale));
