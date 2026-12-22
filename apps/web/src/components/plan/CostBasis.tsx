import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { Estimate } from '@api/lib/parts/estimate';
import type { Plan } from '@api/lib/parts/optimize';
import '@/styles/plan.css';
import { coverageOf } from './coverage';
import { missingText, money, rateText, stamp, usdBefore } from './format';
import { HardToFind } from './HardToFind';

type Market = { source: string; oldest: string | null; newest?: string | null; skipped: number; fx?: { date: string | null; from: 'ecb' | 'builtin'; rate?: number } } | null;

// 09-11 공급처 총비용: 통화 · 환율(출처 · 날짜) · 시세를 본 때 · 들어간 것 · 안 들어간 것. 어림값이지 판매자의 견적이 아니다
function Excluded() {
  const t = useT();
  return <>{t('Shipping, seller minimum orders, payment fees and import taxes — LEFA has no data on them, so they are not included.')}</>;
}

/** basis: 이 계획을 계산한 가격 기준. 기준을 기록하기 전의 옛 계획은 비어 있고 평균으로 계산한 것이다 */
export function CostBasis({ currency, market, tot, basis }: { currency: string; market: Market; tot: Plan['totals']; basis?: 'average' | 'lowest' }) {
  const t = useT();
  const none = !market || market.source === 'none';
  const lots = tot.priced;
  return (
    <dl className="lf-basis" aria-label={t('What this total is based on')}>
      <dt>{t('Kind of number')}</dt>
      <dd><span className="lf-basis__estimate"><Tag color="warning">{t('Estimate')}</Tag> {t('Not a quote from a seller. Each seller sets their own price.')}</span></dd>
      <dt>{t('Currency')}</dt>
      <dd>{currency}{!none && currency !== 'USD' && market!.fx ? ` · ${rateText(t, currency, market!.fx)}` : !none && currency === 'USD' ? ` · ${t('as BrickLink gives it, no conversion')}` : ''}</dd>
      {!none && usdBefore(t, tot.cost, currency, market!.fx) && <><dt>{t('Converted')}</dt><dd>{usdBefore(t, tot.cost, currency, market!.fx)}</dd></>}
      <dt>{t('Prices as of')}</dt>
      <dd>{none ? t('Prices aren’t connected yet, so there are no estimates.') : market!.oldest ? `${market!.newest && market!.newest !== market!.oldest ? `${stamp(t, market!.oldest)} – ${stamp(t, market!.newest)}` : stamp(t, market!.oldest)} · ${market!.source === 'fake' ? t('test prices') : t('BrickLink’s current stock')}` : t('No prices were found for this plan.')}</dd>
      <dt>{t('Included')}</dt>
      <dd>{none ? '—' : t(basis === 'lowest' ? 'Parts only: {lots} bought from the cheapest current listings first. Parts you already own are left out.' : 'Parts only: {lots} bought at the average price of the current listings. Parts you already own are left out.', { lots: t.plural(lots, 'lot') })}{tot.unpriced > 0 && ` ${market?.skipped ? t('{lines} — today’s price checks ran out; plan again tomorrow.', { lines: t.plural(tot.unpriced, 'line has no price and is not counted', 'lines have no price and are not counted') }) : t.plural(tot.unpriced, 'line has no price and is not counted.', 'lines have no price and are not counted.')}`}</dd>
      <dt>{t('Not included')}</dt>
      <dd><Excluded /></dd>
    </dl>
  );
}

/** 계획을 돌리기 전: 캐시에 있는 시세만으로 낸 어림값 — 몇 줄의 값을 아는지와 함께 */
export function QuickEstimate({ e, className }: { e: Estimate; className?: string }) {
  const t = useT();
  const money_ = (n: number) => money(n, e.currency, t.locale);
  const cover = coverageOf(e); const missing = missingText(t, e.calc.missingByReason);
  return (
    <section className={`lf-panel lf-stack ${className ?? ''}`} style={{ gap: 12 }} aria-label={t('Quick estimate')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
        <h2 className="lf-h2">{t('Quick estimate')}</h2>
        <Tag color="warning">{t('Estimate')}</Tag>
      </div>
      {!e.source ? <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates.')}</p> : cover === 'none'
        ? <p className="lf-caption">{t('No prices are saved for these parts yet. Make a plan and Lefa will look them up.')}</p>
        : cover === 'full' ? <p><b className="lf-bp__total">{t('About {amount}', { amount: money_(e.total!) })}</b></p>
        // 일부만 확인했으면 완성 합계처럼 보이는 큰 금액을 만들지 않는다 — 확인한 수와 미확인 이유를 먼저 보인다
        : <p><b className="lf-bp__total" data-testid="quick-partial">{t('Prices confirmed: {n}/{m} pieces', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty) })}</b></p>}
      {e.source && e.lines > 0 && cover === 'partial' && <p className="lf-caption" role="status" data-testid="quick-missing">
        {[t('{n} pieces not confirmed', { n: t.num(e.calc.unpricedQty) }), t('Confirmed so far: {amount}', { amount: money_(e.total!) }), missing].filter(Boolean).join(' · ')}
        {` — ${t('left out of the total, not counted as 0')}`}
      </p>}
      {e.source && e.lines > 0 && cover !== 'partial' && <p className="lf-caption" role="status">
        {t('Priced {x} of {n} lines', { x: t.num(e.calc.kinds.priced), n: t.num(e.lines) })}
        {e.unknown > 0 && ` · ${t('price unknown for {pieces}', { pieces: t.plural(e.unknownPieces, 'part') })}`}
        {e.noStock > 0 && ` · ${t('{lines} with nothing for sale right now', { lines: t.plural(e.noStock, 'line') })}`}
        {e.unknown > 0 || e.noStock > 0 ? ` — ${t('left out of the total, not counted as 0')}` : ''}
      </p>}
      <HardToFind lines={e.hard} />
      <dl className="lf-basis">
        {e.source && <><dt>{t('Currency')}</dt><dd>{e.currency}{e.currency !== 'USD' && e.fx ? ` · ${rateText(t, e.currency, e.fx)}` : ''}</dd></>}
        {e.source && usdBefore(t, e.total, e.currency, e.fx) && <><dt>{t('Converted')}</dt><dd>{usdBefore(t, e.total, e.currency, e.fx)}</dd></>}
        {e.source && e.oldest && <><dt>{t('Prices as of')}</dt><dd>{e.newest && e.newest !== e.oldest ? `${stamp(t, e.oldest)} – ${stamp(t, e.newest)}` : stamp(t, e.oldest)} · {t('only prices already saved — nothing was looked up just now')}</dd></>}
        <dt>{t('Included')}</dt><dd>{t(e.basis === 'lowest' ? 'Parts only, filled from the cheapest current listings first (new, or new and used where you chose it). Parts in My parts are taken off.' : 'Parts only, at the average price of current listings (new, or new and used where you chose it). Parts in My parts are taken off.')}</dd>
        <dt>{t('Not included')}</dt><dd><Excluded /></dd>
      </dl>
    </section>
  );
}
