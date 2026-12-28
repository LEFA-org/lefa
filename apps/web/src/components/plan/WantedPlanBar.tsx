import { Alert } from '@/ui';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import type { wantedPlanState } from '@api/lib/parts/wanted-edits';
import '@/styles/plan.css';
import { QuickEstimate } from './CostBasis';
import { ResetEdits } from './LineEdit';

type State = Awaited<ReturnType<typeof wantedPlanState>>;

// Wanted List 위(09-10 · 09-11): 계획에 들어갈 것의 요약(편집 · 내 부품 반영), 캐시 시세만의 어림값, 최근 계획이 오래됐는지
export function WantedPlanBar({ listId, s }: { listId: string; s: State }) {
  const t = useT();
  return (
    <div className="lf-wlbar">
      <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('What the plan will use')}>
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
          <h2 className="lf-h2">{t('What the plan will use')}</h2>
          <ResetEdits listId={listId} count={s.edited} />
        </div>
        <p className="lf-caption">
          {t('{lines} · {pieces}', { lines: t.plural(s.input.lines, 'line'), pieces: t.plural(s.input.pieces, 'piece') })}
          {s.input.left > 0 && ` · ${t('{lines} ({pieces}) left out', { lines: t.plural(s.input.left, 'line'), pieces: t.plural(s.input.leftPieces, 'piece') })}`}
          {' · '}{s.ownedSubtracted ? t('This list already left out what you own.') : t('Parts you own in the same colour are taken off: about {pieces} left to buy.', { pieces: t.plural(s.toBuy.pieces, 'piece') })}
        </p>
        <p className="lf-caption">{t('Choose a line’s quantity or condition, or leave it out, before you plan. The CSV and BrickLink XML in the ⋯ menu export the list as it is. The plan keeps a copy of exactly what you chose.')}</p>
      </section>
      {s.latest?.stale && (
        <Alert tone="warning" title={t('Your latest plan is out of date')} actions={<Link href={`/library/wanted/${listId}/plan`} style={{ textDecoration: 'underline' }}>{t('Open the plan')}</Link>}>
          {t('You changed the list or My parts after it was made. Plan again to match.')}
        </Alert>
      )}
      <QuickEstimate e={s.estimate} />
    </div>
  );
}
