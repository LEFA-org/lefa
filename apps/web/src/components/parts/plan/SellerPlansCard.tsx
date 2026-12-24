import { ArrowRight, Check, Info, Package, TrendingUp } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { planMoney } from '@/components/plan/format';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { SellerPlansSummary } from '@api/lib/parts/seller-plans-view.logic';
import { countryName, planName, taxNoteText } from './SellerPlans';
import { destParam, PLAN_ORDER } from './sellers.logic';
import '@/styles/plan-sellers.css';

/** 작품 Parts 탭: 내 구매 계획의 3가지 방법 합계 요약. 자세한 표 · 판매자별 부품은 구매 계획 화면에서 본다 (같은 계산). 창작자가 방문자에게 무엇을 보일지 고르는 설정은 여기에 없다 */
export function SellerPlansCard({ summary }: { summary: SellerPlansSummary | null }) {
  const t = useT();
  if (!summary) return null;
  const fmt = (n: number) => planMoney(n, summary.currency, t.locale);
  const min = Math.min(...PLAN_ORDER.map((id) => summary.totals[id]));
  const ref = summary.totals[summary.recommended];
  const dest = countryName(t, destParam(summary.dest));
  const tax = taxNoteText(t, summary.dest, summary.taxNote) ?? (summary.taxNote === 'not_included' ? t('Tax is not included for this country.') : null);
  const anyEstimated = PLAN_ORDER.some((id) => summary.shipEstimated[id] > 0);
  const partial = summary.state === 'partial';
  return (
    <section className="lf-panel lf-spc" aria-labelledby="spc-h" data-testid="seller-plans-card">
      <div className="lf-spc__head">
        <div className="lf-spc__ht">
          <h2 id="spc-h" className="lf-h2">{t('Cost of buying, 3 ways')}</h2>
          <p className="lf-ps__cap">{t('Amounts add shipping and payment fees, and tax where we can estimate it.')}</p>
        </div>
        <LinkButton href={`/library/wanted/${summary.listId}/plan?dest=${encodeURIComponent(destParam(summary.dest))}`} variant="secondary" size="sm" icon={<ArrowRight size={16} />} data-testid="seller-plans-open">{t('See details in the purchase plan')}</LinkButton>
      </div>
      <ul className="lf-spc__tiles">
        {PLAN_ORDER.map((id) => {
          const total = summary.totals[id]; const more = total > ref ? Math.round((total - ref) * 100) / 100 : null;
          return (
            <li key={id} className="lf-spc__tile" data-plan={id} data-testid={`spc-${id}`}>
              <span className="lf-spc__th"><b>{planName(t, id)}</b>{id === summary.recommended && <Tag color="brand" dot={false}>{t.ctx('Recommended', 'seller plan')}</Tag>}</span>
              <span className="lf-spc__tt" data-testid={`spc-total-${id}`}>{fmt(total)}</span>
              <span className="lf-spc__ts">{total === min ? <><Check size={14} aria-hidden />{t.ctx('Lowest total', 'seller plan')}</> : more !== null ? <><TrendingUp size={14} aria-hidden />{t('{amount} more than Balanced', { amount: `+${fmt(more)}` })}</> : null}</span>
              <span className="lf-spc__ts"><Package size={14} aria-hidden />{`${t.plural(summary.sellers[id], 'seller')} · ${t.plural(summary.parcels[id], 'parcel')}`}</span>
            </li>
          );
        })}
      </ul>
      <p className="lf-ps__note" data-testid="spc-dest"><Info size={16} aria-hidden /><span>{t('Ship to {country}', { country: dest })}{tax && <> · {tax}</>}{anyEstimated && <> · {t('Some shipping is an estimate.')}</>}{partial && <> · {t('Some parts were not covered.')}</>}</span></p>
    </section>
  );
}
