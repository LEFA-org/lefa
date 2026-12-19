import { CircleAlert, Info, RefreshCw } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from 'ultima-ds';
import { estimateWorkCost } from '@/actions/part-checks';
import { money } from '@/components/plan/format';
import { timeText, usd } from '@/components/parts/PartChecks';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { CostEstimate } from '@api/lib/queries/part-checks';
import '@/styles/parts-price.css';

// Parts 탭 맨 위의 가격 띠 (D32): 큰 금액 · 시세를 본 때(작게) · 계산 버튼. 상태는 처음 · 계산 중 · 최신 · 오류/한도 소진(안 사라지는 한 줄).
// 탭을 열 때 자동으로 묻지 않는다 — 버튼을 눌러야 BrickLink에 묻는다 (하루 한도를 아끼려고)

type Reply = { ok?: boolean; error?: string; message?: string; reason?: 'budget' | 'rate' | 'unavailable' | 'failed'; partial?: boolean } | undefined;

export function PriceStrip({ e, connected, projectId, revisionId, extraNote }: { e: CostEstimate; connected: boolean; projectId: string; revisionId: string; /** 필터 줄에서 온 안내 한 줄 (중고 시세를 못 물었을 때) */ extraNote?: string | null }) {
  const t = useT(); const router = useRouter();
  const [pending, start] = useTransition(); const [reply, setReply] = useState<Reply>(undefined);
  const v = usd(t, e); const at = timeText(t, e);
  const calc = () => start(async () => {
    setReply(undefined);
    try { setReply(await estimateWorkCost(projectId, revisionId)); } catch { setReply({ error: 'Couldn’t calculate the prices. Try again.', reason: 'failed' }); }
    router.refresh();
  });
  const priced = e.total !== null;
  // 한도 · 속도 제한은 이 화면에서 더 눌러도 소용없다 — 이유가 보이는 채로 버튼을 잠근다
  const locked = reply?.reason === 'budget' || reply?.reason === 'rate' || reply?.reason === 'unavailable';
  const note = reply?.error ?? (reply?.partial || reply?.message === 'Prices are already up to date.' ? reply.message : undefined);
  return (
    <section className="lf-pp__strip" aria-label={t('Estimated cost')} aria-busy={pending}>
      <div className="lf-pp__main">
        <div className="lf-row lf-pp__label"><h2>{t('Estimated cost')}</h2><Tag color="warning">{t('Estimate')}</Tag></div>
        {!connected ? <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p>
          : pending && !priced ? <><span className="lf-pp__skeleton" aria-hidden /><span className="lf-caption" role="status">{t('Looking up prices…')}</span></>
          : priced ? <>
            <b className="lf-pp__amount">{t('About {amount}', { amount: v.main })}</b>
            <span className="lf-caption" role={pending ? 'status' : undefined}>{pending ? t('Looking up prices…') : [v.krw && t('≈ {amount}', { amount: v.krw }), t('{n} lines with a price', { n: t.num(e.priced) }), at && t('Prices as of {time}', { time: at })].filter(Boolean).join(' · ')}</span>
          </> : <>
            <b className="lf-pp__amount lf-pp__amount--none">{t('No prices yet')}</b>
            <span className="lf-caption">{t('Lefa looks up the BrickLink prices of your {n} lines to make the estimate.', { n: t.num(e.lines) })}</span>
          </>}
        {connected && priced && !pending && e.basisFallback > 0 && <p className="lf-pp__note" role="note" data-testid="basis-fallback"><Info size={16} aria-hidden />{t('The cheapest listings can’t fill {n} lines, so they’re priced at the average.', { n: t.num(e.basisFallback) })}</p>}
        {connected && priced && !pending && e.usedFallback > 0 && <p className="lf-pp__note" role="note" data-testid="used-fallback"><Info size={16} aria-hidden />{t('There’s no used price for {n} lines, so they’re priced as new.', { n: t.num(e.usedFallback) })}</p>}
        {extraNote && <p className="lf-pp__note" role="status" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(extraNote)}</p>}
        {note && !pending && <p className="lf-pp__note" role={reply?.error ? 'alert' : 'status'} data-tone={reply?.error ? 'warning' : undefined}><CircleAlert size={16} aria-hidden />{t(note)}</p>}
      </div>
      {connected && <Button variant={priced ? 'secondary' : 'primary'} loading={pending} disabled={pending || locked} leadingIcon={pending ? undefined : <RefreshCw size={16} />} onClick={calc}>
        {pending ? t('Looking up…') : priced ? t('Calculate again') : t('Calculate prices')}
      </Button>}
    </section>
  );
}

/** 줄의 단가 · 합계 (USD). 값이 없으면 0이 아니라 — */
export const priceText = (t: ReturnType<typeof useT>, n: number | null) => (n === null ? '—' : money(n, 'USD', t.locale));
