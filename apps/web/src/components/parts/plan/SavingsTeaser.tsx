import { ArrowRight, PaintBucket, RefreshCw, Tag as TagIcon, TrendingDown } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { planMoney } from '@/components/plan/format';
import { useT } from '@/lib/i18n';
import type { Proposal } from '@api/lib/parts/savings';
import type { SavingsTeaser } from '@api/lib/parts/savings-teaser.logic';
import { titleOf } from './Savings';
import '@/styles/plan-savings.css';

const KIND_ICON = { colour: PaintBucket, condition: RefreshCw, alias: TagIcon } as const;

/** 작품 Parts 탭: 내 구매 계획이 찾은 "아낄 수 있는 방법" 요약. 적용 · 3D 확인은 같은 구매 계획 화면에서 한다 (같은 계획 · 같은 코드) */
export function SavingsTeaserCard({ teaser }: { teaser: SavingsTeaser | null }) {
  const t = useT();
  if (!teaser) return null;
  const fmt = (n: number) => planMoney(n, teaser.currency, t.locale);
  const more = teaser.count - teaser.top.length;
  return (
    <section className="lf-panel lf-svt" aria-labelledby="svt-h" data-testid="savings-teaser">
      <div className="lf-svt__head">
        <div className="lf-svt__ht">
          <h2 id="svt-h" className="lf-h2">{t('Ways to save')}</h2>
          <p className="lf-sv__cap">{teaser.saving !== null ? t('Found {n} in your purchase plan. Applying them could save about {amount}.', { n: t.plural(teaser.count, 'way to save', 'ways to save'), amount: fmt(teaser.saving) }) : t('Found {n} in your purchase plan.', { n: t.plural(teaser.count, 'way to save', 'ways to save') })}</p>
        </div>
        <LinkButton href={`/library/wanted/${teaser.listId}/plan`} variant="secondary" size="sm" icon={<ArrowRight size={16} />} data-testid="savings-teaser-open">{t('See ways to save')}</LinkButton>
      </div>
      <ul className="lf-svt__list">
        {teaser.top.map((p) => { const Icon = KIND_ICON[p.kind]; return (
          <li key={p.id} className="lf-svt__row" data-testid="savings-teaser-row">
            <span className="lf-sv__ic" aria-hidden><Icon size={16} /></span>
            <span className="lf-svt__title">{titleOf(t, p as unknown as Proposal)}</span>
            {p.saving !== null && p.saving > 0 && <b className="lf-sv__sav"><TrendingDown size={16} aria-hidden />−{fmt(p.saving)}</b>}
          </li>); })}
      </ul>
      {more > 0 && <p className="lf-sv__cap">{t('And {n} more in the plan.', { n: t.num(more) })}</p>}
    </section>
  );
}
