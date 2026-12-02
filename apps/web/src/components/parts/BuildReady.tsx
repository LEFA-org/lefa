import { Sparkles } from 'lucide-react';
import { createWantedFromProject } from '@/actions/parts';
import { money, rateText, stamp, usdBefore } from '@/components/plan/format';
import { HardToFind } from '@/components/plan/HardToFind';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { useT } from '@/lib/i18n';
import { Progress, Tag } from '@/ui';
import type { BuildReady as Ready } from '@api/lib/parts/ready';
import '@/styles/plan.css';

// 프로젝트 › Parts 위 요약 (09-07): 이 모델을 지금 만들 수 있나. 분모(몇 개 중 몇 개) · 확인이 안 된 수량 · 설명서 · 살 수 있는지와 어림값.
// 값은 이미 저장된 시세로만 — 화면을 여는 것이 BrickLink를 부르지 않는다. 값을 모르는 부품은 0이 아니라 "값을 모른다"고 쓴다
export function BuildReady({ projectId, revisionId, ready, signedIn }: { projectId: string; revisionId: string; ready: Ready | null; signedIn: boolean }) {
  const t = useT();
  if (!signedIn) return (
    <section className="lf-panel lf-ready" aria-label={t('Build ready')}>
      <div className="lf-ready__head">
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">{t('Build ready')}</h2><p className="lf-caption">{t('Log in to see how many of these parts you own, what is missing, and about what the rest would cost.')}</p></div>
        <LinkButton href={`/login?next=${encodeURIComponent(`/projects/${projectId}?tab=parts`)}`}>{t('Log in')}</LinkButton>
      </div>
    </section>
  );
  if (!ready) return null;
  const r = ready; const b = r.buy;
  const instructions = [r.instructions.pdf && 'PDF', r.instructions.steps > 0 && t('{steps} in 3D', { steps: t.plural(r.instructions.steps, 'step') })].filter(Boolean).join(' + ');
  return (
    <section className="lf-panel lf-stack lf-ready" style={{ gap: 16 }} aria-label={t('Build ready')}>
      <div className="lf-ready__head">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h2 className="lf-h2">{t('Build ready')}</h2>
          <p className="lf-caption">{r.missing === 0 ? t('You have every piece of this model.') : t('{have} of {need} pieces are in My parts.', { have: t.num(r.have), need: t.num(r.need) })}</p>
        </div>
        {r.missing > 0 && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="secondary" size="md" icon={<Sparkles size={16} />}>{t('Plan how to buy the rest')}</ActionButton>}
      </div>
      <dl className="lf-ready__grid">
        <div className="lf-ready__cell">
          <dt>{t('Pieces you own')}</dt>
          <dd><span className="lf-ready__big">{r.pct}%</span><span className="lf-caption">{t('{have} of {need} pieces · {kinds} of {total} kinds', { have: t.num(r.have), need: t.num(r.need), kinds: t.num(r.haveKinds), total: t.num(r.kinds) })}</span><Progress value={r.pct} tone={r.pct === 100 ? 'success' : 'neutral'} label={t('Pieces you own')} /></dd>
        </div>
        <div className="lf-ready__cell">
          <dt>{t('Missing')}</dt>
          <dd><span className="lf-ready__big">{t.plural(r.missing, 'piece')}</span><span className="lf-caption">{t.plural(r.missingKinds, 'kind')}</span></dd>
        </div>
        <div className="lf-ready__cell" data-tone={r.checkKinds || r.unconfirmedOwned ? 'warning' : undefined}>
          <dt>{t('Needs a check')}</dt>
          <dd>
            <span className="lf-ready__big">{t.plural(r.checkKinds, 'kind')}</span>
            <span className="lf-caption">{r.checkKinds ? t('{pieces} not counted as owned: you have a similar part, but not exactly this one', { pieces: t.plural(r.checkPieces, 'piece') }) : t('Nothing waiting for your choice')}</span>
            {r.unconfirmedOwned > 0 && <span className="lf-caption">{t.plural(r.unconfirmedOwned, 'part in My parts is unconfirmed and not counted', 'parts in My parts are unconfirmed and not counted')}</span>}
          </dd>
        </div>
        <div className="lf-ready__cell">
          <dt>{t('Instructions')}</dt>
          <dd><span className="lf-ready__big">{instructions || t('None yet')}</span>{!instructions && <span className="lf-caption">{t('The creator hasn’t added a PDF or 3D steps.')}</span>}</dd>
        </div>
        <div className="lf-ready__cell lf-ready__cell--wide">
          <dt>{t('Buying the rest')} <Tag color="warning">{t('Estimate')}</Tag></dt>
          <dd>
            {!b ? <span className="lf-ready__big">{t('Nothing to buy')}</span> : <>
              <span className="lf-ready__big">{b.total !== null ? t('About {amount}', { amount: money(b.total, b.currency, t.locale) }) : t('Price unknown')}</span>
              <ul className="lf-ready__list lf-caption">
                <li>{t('{x} of {n} kinds have a saved price', { x: t.num(b.priced), n: t.num(b.lines) })}</li>
                {b.unknown > 0 && <li>{t('price unknown for {pieces}', { pieces: t.plural(b.unknownPieces, 'part') })} — {t('left out, not counted as 0')}</li>}
                {b.noStock > 0 && <li>{t('{kinds} with nothing for sale right now', { kinds: t.plural(b.noStock, 'kind') })}</li>}
                {b.priced > 0 && <li>{t('{kinds} for sale on BrickLink', { kinds: t.plural(b.priced, 'kind') })}{b.oldest ? ` · ${t('stock as of {time}', { time: stamp(t, b.oldest) })}` : ''}</li>}
              </ul>
              {usdBefore(t, b.total, b.currency, b.fx) && <span className="lf-caption">{usdBefore(t, b.total, b.currency, b.fx)}</span>}
              <HardToFind lines={b.hard} />
            </>}
          </dd>
        </div>
      </dl>
      {b && <p className="lf-caption lf-bp__fine">
        {b.source ? `${t('Saved prices only — nothing was looked up when you opened this page.')} ${b.currency !== 'USD' && b.fx ? `${rateText(t, b.currency, b.fx)}. ` : ''}` : `${t('Prices aren’t connected yet, so there are no estimates.')} `}
        {t('Parts only: shipping, seller minimums and fees are not included. An estimate, not a quote.')}
      </p>}
    </section>
  );
}
