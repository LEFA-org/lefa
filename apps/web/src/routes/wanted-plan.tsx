import { Download, RefreshCw } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { startPlan } from '@/actions/plans';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, NativeSelect, Progress, SegmentedControl, Switch, Tag, useToast } from '@/ui';
import type { Buy, Plan, PlanLine, PlanPrefs } from '@api/lib/parts/optimize';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/wanted-plan';
import { CostBasis, QuickEstimate } from '@/components/plan/CostBasis';
import { PlanInputNote, StaleAlert } from '@/components/plan/PlanInput';
import { Stock } from '@/components/plan/Stock';
import { SubstituteRow, SubstitutesPanel } from '@/components/plan/Substitutes';

export const clientLoader = apiClientLoader<typeof load>('wanted-plan');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Plan purchase');

type D = Loaded<typeof load>;
const CURRENCY_NAME: Record<string, string> = { KRW: 'Korean won', USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', JPY: 'Japanese yen', CAD: 'Canadian dollar', AUD: 'Australian dollar' };
// 통화는 그대로, 수의 모양만 화면 언어로
const money = (n: number, cur: string, locale = 'en') => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' || cur === 'JPY' ? 0 : 2 }).format(n);
const REVIEW: Record<Plan['review'][number]['why'], [string, 'warning' | 'danger' | 'info']> = { check: ['Check part number', 'warning'], unavailable: ['Not for sale', 'danger'], rare: ['Rare', 'warning'], scarce: ['Few sellers', 'warning'], costly: ['', 'info'] };

// Wanted List › Plan purchase (Figma BP01–BP03 · BPM01): LEFA는 사지 않는다 — 어떻게 사면 가장 좋은지 계산해 BrickLink Wanted List로 넘긴다
export default function WantedPlan() {
  const d = useLoaderData<typeof clientLoader>();
  const p = d.plan;
  const busy = p?.status === 'queued' || p?.status === 'running';
  const [prefs, setPrefs] = useState<PlanPrefs>(p?.prefs ?? d.defaults);
  const [currency, setCurrency] = useState(p?.currency ?? 'KRW');
  const router = useRouter(); const { toast } = useToast(); const [starting, setStarting] = useState(false); const t = useT();
  const go = async (next = prefs) => {
    setStarting(true);
    const r = await startPlan(d.list.id, next, currency).finally(() => setStarting(false));
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else router.refresh();
  };
  const crumbs: [string, string?][] = [[t('Library'), '/library'], [t('Wanted lists'), '/library?tab=wanted'], [d.list.name, `/library/wanted/${d.list.id}`], [t('Plan purchase')]];
  const ready = p?.status === 'ready' && p.plan;
  return (
    <main className="lf-page lf-bp">
      <RefreshWhile active={busy} ms={1500} />
      <Crumbs items={crumbs} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16, alignItems: 'flex-end', margin: '16px 0 24px' }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">{t('Plan purchase')}</h1>
          <p className="lf-caption">{d.list.name} · {t.plural(d.list.kinds, 'kind')} · {t('{pieces} still to get', { pieces: t.plural(d.list.pieces, 'piece') })}</p>
        </div>
        {ready && <Button variant="secondary" leadingIcon={<RefreshCw size={16} />} loading={starting} onClick={() => go()}>{t('Plan again')}</Button>}
      </div>
      {ready && d.stale && <div style={{ marginBottom: 16 }}><StaleAlert onAgain={() => go()} busy={starting} /></div>}
      {ready ? <Result d={d} plan={p.plan!} currency={p.currency} busy={starting}
        onUsed={() => { const next = { ...prefs, visible: 'any' as const }; setPrefs(next); void go(next); }}
        settings={<Settings d={d} prefs={prefs} setPrefs={setPrefs} currency={currency} setCurrency={setCurrency} compact onGo={() => go()} busy={starting} />} /> : (
        <div className="lf-two-col">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {p?.status === 'failed' && <Alert tone="danger" title={t('The plan didn’t finish')}>{p.error ?? t('Something went wrong.')} {t('Try again.')}</Alert>}
            {!d.source && <Alert tone="info" title={t('Prices aren’t connected yet')}>{t('The plan still says what to buy, in which colour and condition — without estimates.')}</Alert>}
            {d.model.visibility
              ? <Alert tone="info" title={t('Linked to the 3D model')}>{t('Lefa can see which parts are hidden inside ({pieces}), so it can plan them in any colour.', { pieces: t.plural(d.model.hidden, 'piece') })}</Alert>
              : <Alert tone="info" title={d.model.linked ? t('This model version can’t show hidden parts yet') : t('Not linked to a 3D model')}>{d.model.linked ? t('Upload the model again to find parts hidden inside.') : t('Lists made from a work’s parts can plan hidden parts in any colour.')} {t('This list is planned by part and colour.')}</Alert>}
            {busy ? <Planning p={p!} /> : <>
              {d.estimate && <QuickEstimate e={d.estimate} />}
              <p className="lf-caption">{t('The plan will use {lines} · {pieces}, as you set them on the Wanted List.', { lines: t.plural(d.input.lines, 'line'), pieces: t.plural(d.input.pieces, 'piece') })}{d.input.left > 0 && ` ${t('{lines} ({pieces}) are left out.', { lines: t.plural(d.input.left, 'line'), pieces: t.plural(d.input.leftPieces, 'piece') })}`} <Link href={`/library/wanted/${d.list.id}`} style={{ textDecoration: 'underline' }}>{t('Edit the list')}</Link></p>
              <Settings d={d} prefs={prefs} setPrefs={setPrefs} currency={currency} setCurrency={setCurrency} />
              <div className="lf-row lf-row--wrap" style={{ gap: 12, alignItems: 'center' }}>
                <Button size="lg" loading={starting} onClick={() => go()}>{t('Make a plan')}</Button>
                <span className="lf-caption">{t('Takes a minute the first time. Prices are kept for a week, so planning again is quick.')}</span>
              </div>
            </>}
          </div>
          <aside className="lf-stack" style={{ gap: 16 }}><How /></aside>
        </div>
      )}
    </main>
  );
}

function Planning({ p }: { p: NonNullable<D['plan']> }) {
  const pr = p.progress; const t = useT();
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('Planning')} aria-live="polite">
      <h2 className="lf-h2">{pr ? t('Checking BrickLink prices') : t('Planning…')}</h2>
      {pr && <p className="lf-caption">{t('{asked} of {total} · for each part, its other moulds and common colours for the hidden ones', { asked: t.num(pr.asked), total: t.num(pr.total) })}</p>}
      <Progress value={pr && pr.total ? Math.round((pr.asked / pr.total) * 100) : 5} label={t('Planning')} />
      <p className="lf-caption">{t('You can leave this page — the plan keeps going and is here when you come back.')}</p>
    </section>
  );
}

function Settings({ d, prefs, setPrefs, currency, setCurrency, compact, onGo, busy }: { d: D; prefs: PlanPrefs; setPrefs: (p: PlanPrefs) => void; currency: string; setCurrency: (c: string) => void; compact?: boolean; onGo?: () => void; busy?: boolean }) {
  const set = (k: keyof PlanPrefs) => (v: unknown) => setPrefs({ ...prefs, [k]: v }); const t = useT();
  const row = (label: string, desc: string, control: React.ReactNode, sw = false) => (
    <div key={label} className={`lf-bp__set${compact ? ' lf-bp__set--compact' : ''}${sw ? ' lf-bp__set--switch' : ''}`}>
      <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span className="lf-bp__label">{label}</span><span className="lf-caption">{desc}</span></div>
      <div className="lf-bp__ctl">{control}</div>
    </div>
  );
  const all = [
    row(t('Currency'), t('Use the currency your BrickLink account shows. Max prices in the file are in it.'),
      <NativeSelect aria-label={t('Currency')} value={currency} onChange={(e) => setCurrency(e.target.value)}>{d.currencies.map((c) => <option key={c} value={c}>{c} — {CURRENCY_NAME[c] ? t(CURRENCY_NAME[c]) : ''}</option>)}</NativeSelect>),
    row(t('Parts that show'), t('Keep their colour. Used only when it’s clearly cheaper.'),
      <SegmentedControl aria-label={t('Parts that show')} size="sm" value={prefs.visible} onValueChange={set('visible')} options={[{ value: 'new', label: t('New only') }, { value: 'any', label: t('New or used') }]} />),
    row(t('Hidden parts'), d.model.visibility ? t('{pieces} can’t be seen from outside the model. Lefa suggests a cheaper colour for them — you approve each one.', { pieces: t.plural(d.model.hidden, 'piece') }) : t('Needs a list linked to a 3D model.'),
      <Switch aria-label={t('Hidden parts in any colour')} checked={prefs.hiddenAnyColor} disabled={!d.model.visibility} onChange={(e) => set('hiddenAnyColor')(e.currentTarget.checked)} />, true),
    row(t('Use My parts'), t('Same colour first where it shows; spare parts of any colour inside.'),
      <Switch aria-label={t('Use My parts')} checked={prefs.useMyParts} onChange={(e) => set('useMyParts')(e.currentTarget.checked)} />, true),
    row(t('Other moulds'), t('Suggest other moulds and renamed parts of the same part (3023 and 3023b). You approve each one.'),
      <Switch aria-label={t('Other moulds')} checked={prefs.moulds} onChange={(e) => set('moulds')(e.currentTarget.checked)} />, true),
    row(t('Max price'), t('How far above today’s average a seller may be.'),
      <SegmentedControl aria-label={t('Max price')} size="sm" value={prefs.strictness} onValueChange={set('strictness')} options={[{ value: 'tight', label: t('Tight') }, { value: 'normal', label: t('Normal') }, { value: 'loose', label: t('Loose') }]} />),
  ];
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label={t('Settings')}>
      <h2 className="lf-h2">{compact ? t('Settings') : t('How should Lefa plan?')}</h2>
      {all}
      {compact && onGo && <div><Button variant="secondary" loading={busy} onClick={onGo}>{t('Plan again')}</Button></div>}
    </section>
  );
}

function How() {
  const t = useT();
  const notes: [string, string][] = [
    ['Your parts first.', 'The same colour where it shows, spare parts of any colour where it doesn’t.'],
    ['Inside the model.', 'Lefa looks at the 3D model: for parts nobody can see, it suggests the cheapest common colour. You approve each suggestion.'],
    ['Enough for sale.', 'Each line takes the cheapest choice with enough in BrickLink’s current stock.'],
    ['You buy on BrickLink.', 'Lefa doesn’t sell parts or take payments.'],
  ];
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('How Lefa plans')}>
      <h2 className="lf-h2">{t('How Lefa plans')}</h2>
      {notes.map(([b, x]) => <p key={b} className="lf-caption"><b className="lf-bp__strong">{t(b)}</b> {t(x)}</p>)}
    </section>
  );
}

const changed = (b: Buy, l: PlanLine) => b.hidden || b.condition === 'U' || b.color !== l.color || b.reasons.some((r) => r.kind === 'mould');

/** 새것만으로 계획했을 때: 보이는 자리에 중고도 허용하면 (옛 부품은 새것이 드물어 몇 배 비싸다) */
function UsedHint({ used, visibleKinds, cost, currency, onUsed, busy }: { used: NonNullable<Plan['used']>; visibleKinds: number; cost: number | null; currency: string; onUsed: () => void; busy: boolean }) {
  const share = cost && used.saving ? Math.round((used.saving / cost) * 100) : 0; const t = useT();
  const what = [
    used.lines > 0 && t.plural(used.lines, 'kind is much cheaper used', 'kinds are much cheaper used'),
    used.onlyUsed > 0 && t.plural(used.onlyUsed, 'kind is only sold used', 'kinds are only sold used'),
  ].filter(Boolean).join(t(', and '));
  return (
    <Alert tone="info" title={used.saving > 0 ? t('Allowing used parts would save about {amount}', { amount: `${money(used.saving, currency, t.locale)}${share >= 1 ? ` (${share}%)` : ''}` }) : t('Some parts are only sold used')}
      actions={<Button size="sm" variant="secondary" loading={busy} onClick={onUsed}>{t('Plan with new or used')}</Button>}>
      {t('{what}.', { what })} {used.checked >= visibleKinds ? t('Lefa compared used prices for every part that shows.') : t('Lefa compared used prices for the {kinds}.', { kinds: t.plural(used.checked, 'costliest kind') })} {t('Visible parts stay in their colour; used is chosen only when it’s clearly cheaper.')}
    </Alert>
  );
}

function Result({ d, plan, currency, settings, onUsed, busy }: { d: D; plan: Plan; currency: string; settings: React.ReactNode; onUsed: () => void; busy: boolean }) {
  const [show, setShow] = useState<'all' | 'hidden' | 'changed'>('all');
  const [more, setMore] = useState(false);
  const tot = plan.totals; const s = plan.savings; const t = useT();
  const fmt = (n: number) => money(n, currency, t.locale);
  const buys = useMemo(() => plan.lines.flatMap((l) => l.buys.map((b) => ({ l, b }))), [plan]);
  const hiddenBuys = buys.filter((x) => x.b.hidden).reduce((n, x) => n + x.b.qty, 0);
  const shown = buys.filter(({ l, b }) => show === 'all' || (show === 'hidden' ? b.hidden : changed(b, l)));
  const hard = buys.filter(({ b }) => b.rarity === 'rare' || b.rarity === 'scarce' || b.rarity === 'unavailable').length;
  const count = (f: (b: Buy, l: PlanLine) => boolean) => buys.filter(({ b, l }) => f(b, l)).reduce((n, x) => n + x.b.qty, 0);
  const saved = [
    [t('Your parts, same colour'), t.plural(plan.lines.reduce((n, l) => n + l.ownSame, 0), 'piece'), s.owned],
    [t('Your spare parts in hidden spots'), t('{pieces}, any colour', { pieces: t.plural(plan.lines.reduce((n, l) => n + l.ownOther.reduce((m, x) => m + x.qty, 0), 0), 'piece') }), s.ownAnyColor],
    [t('Hidden parts in a cheaper colour'), t.plural(count((b) => b.sub?.kind === 'colour'), 'piece'), s.hiddenColor],
    [t('Used where it’s fine'), t.plural(count((b) => b.condition === 'U'), 'piece'), s.condition],
    [t('Other moulds of the same part'), t.plural(count((b) => !!b.sub && b.sub.kind !== 'colour'), 'piece'), s.mould],
  ] as const;
  const byKey = new Map(plan.lines.map((l) => [`${l.part}:${l.color}`, l]));
  const market = d.plan!.market;
  const xml = (which: string) => `/api/wanted/${d.list.id}/plan.xml?which=${which}`;
  return (
    <div className="lf-two-col lf-plan">
      <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
        <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label={t('Estimate')}>
          <div className="lf-row lf-row--wrap" style={{ gap: 40, alignItems: 'flex-end' }}>
            <div className="lf-stack" style={{ gap: 4 }}>
              <span><Tag color="warning">{t('Estimate')}</Tag></span>
              <h2 className="lf-bp__total">{tot.cost !== null ? (tot.complete === false ? t('{amount} confirmed so far', { amount: fmt(tot.cost) }) : t('About {amount} on BrickLink', { amount: fmt(tot.cost) })) : t('{pieces} to buy', { pieces: t.plural(tot.buyPieces, 'piece') })}</h2>
              {tot.complete === false && <p className="lf-caption" data-testid="plan-partial">{(tot.shortPieces ?? 0) + (tot.unconfirmedPieces ?? 0) > 0 ? t('{n} of the pieces to buy are not priced yet. The total above leaves them out.', { n: t.num((tot.shortPieces ?? 0) + (tot.unconfirmedPieces ?? 0)) }) : t('{n} lines have no price yet. The total above leaves them out.', { n: t.num(tot.unpriced) })}</p>}
              <p className="lf-caption">{t('{pieces} to buy', { pieces: t.plural(tot.buyPieces, 'piece') })}{hiddenBuys ? t(', {n} of them hidden inside', { n: t.num(hiddenBuys) }) : ''}{tot.ownedPieces ? ` · ${t('{n} from My parts', { n: t.num(tot.ownedPieces) })}` : ''}</p>
            </div>
            {tot.complete !== false && tot.naive !== null && tot.cost !== null && tot.naive > tot.cost && (
              <div className="lf-stack" style={{ gap: 4 }}>
                <div className="lf-row" style={{ gap: 8, alignItems: 'center' }}><s className="lf-bp__was">{fmt(tot.naive)}</s><Tag color="success">−{Math.round((1 - tot.cost / tot.naive) * 100)}%</Tag></div>
                <span className="lf-caption">{t('if you bought the list as it is')}</span>
              </div>
            )}
          </div>
          {saved.some(([, , v]) => v > 0) && <ul className="lf-bp__saved">
            {saved.filter(([, , v]) => v > 0).map(([k, sub, v]) => <li key={k}><span>{k} <span className="lf-caption">{sub}</span></span><b>−{fmt(v)}</b></li>)}
          </ul>}
          <CostBasis currency={currency} market={market} tot={tot} />
          <PlanInputNote listId={d.list.id} snapshot={d.plan!.snapshot} />
        </section>

        {plan.used && (plan.used.saving > 0 || plan.used.onlyUsed > 0) && <UsedHint used={plan.used} visibleKinds={plan.lines.filter((l) => l.buys.some((b) => !b.hidden)).length} cost={tot.cost} currency={currency} onUsed={onUsed} busy={busy} />}

        {plan.review.length > 0 && (
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('Look at these first')}>
            <h2 className="lf-h2">{t('Look at these first')}</h2>
            <table className="lf-table lf-bp__review"><tbody>
              {plan.review.map((r) => { const l = byKey.get(`${r.part}:${r.color}`)!; const b = l.buys[0]; const [label, tone] = REVIEW[r.why];
                return (
                  <tr key={`${r.part}:${r.color}:${r.why}`}>
                    <td><div className="lf-stack" style={{ gap: 0 }}><span>{l.name}</span><span className="lf-caption">#{r.part} · {l.colorName} · {l.need}</span></div></td>
                    <td className="lf-nowrap"><Tag color={tone}>{r.why === 'costly' ? t('{pct}% of the cost', { pct: Math.round((r.share ?? 0) * 100) }) : t(label)}</Tag></td>
                    <td className="lf-caption">{r.why === 'check' ? (l.check ?? t('Check this line before you buy')) : r.why === 'costly' ? t('Most of the cost — a different colour or part here saves the most') : b?.supply ? t('Only {n} for sale in {lots} lots — buy it first, from its own list', { n: t.num(b.supply), lots: `${b.lots}` }) : t('Nobody is selling it right now')}</td>
                  </tr>
                ); })}
            </tbody></table>
          </section>
        )}

        {d.summary && <SubstitutesPanel listId={d.list.id} summary={d.summary} fmt={fmt} />}

        <section className="lf-panel lf-stack lf-bp__buysec" style={{ gap: 12 }} aria-label={t('What to buy')}>
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
            <h2 className="lf-h2">{t('What to buy')} · {t.plural(buys.length, 'lot')}</h2>
            <SegmentedControl aria-label={t('Show')} size="sm" value={show} onValueChange={(v) => setShow(v as typeof show)} options={[{ value: 'all', label: t('All') }, { value: 'hidden', label: t.ctx('Hidden', 'plan') }, { value: 'changed', label: t.ctx('Changed', 'plan') }]} />
          </div>
          <div className="lf-bp__scroll">
            <table className="lf-table lf-bp__buys">
              <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th style={{ textAlign: 'right' }}>{t('Qty')}</th><th>{t('Cond.')}</th><th>{t('Stock')}</th><th style={{ textAlign: 'right' }}>{t('Each')}</th><th style={{ textAlign: 'right' }}>{t('Max')}</th><th>{t('Why')}</th></tr></thead>
              <tbody>
                {(more ? shown : shown.slice(0, 40)).map(({ l, b }, i) => (<Fragment key={i}>
                  <tr data-check={b.reasons.some((r) => r.kind === 'check') || undefined} data-subrow-above={b.alts.length > 0 || undefined}>
                    <td><div className="lf-stack" style={{ gap: 0 }}><span>{l.name}</span><span className="lf-caption">#{b.itemId}</span></div></td>
                    <td><span className="lf-row" style={{ gap: 8, alignItems: 'center' }}><span className="lf-swatch lf-swatch--sm" style={{ background: b.color !== null ? d.rgb[b.color] : 'transparent' }} aria-hidden />{b.colorName}</span></td>
                    <td style={{ textAlign: 'right' }} data-label={t('Qty')}>{t.num(b.qty)}</td>
                    <td data-label={t('Cond.')}>{b.condition === 'N' ? t.ctx('New', 'condition') : b.condition === 'U' ? t('Used') : t.ctx('Any', 'condition')}</td>
                    <td><Stock b={b} /></td>
                    <td className="lf-nowrap" style={{ textAlign: 'right' }} data-label={t('Each')}>{b.unit !== null ? fmt(b.unit) : '—'}</td>
                    <td className="lf-nowrap" style={{ textAlign: 'right' }} data-label={t('Max')}>{b.maxPrice !== null ? fmt(b.maxPrice) : '—'}</td>
                    <td className="lf-caption">{b.reasons.map((r) => t(r.text)).join(' · ') || (b.hidden ? t.ctx('Hidden', 'plan') : t('As listed'))}</td>
                  </tr>
                  {b.alts.length > 0 && <tr className="lf-subrow"><td colSpan={8}><SubstituteRow listId={d.list.id} l={l} b={b} rgb={d.rgb} fmt={fmt} /></td></tr>}
                </Fragment>))}
              </tbody>
            </table>
          </div>
          <p className="lf-caption lf-bp__fine">{t('Stock is what BrickLink sellers list right now — pieces and lots — as of the time shown. “None for sale” only means no listings at that time; it says nothing about whether the part is still made.')}</p>
          {!more && shown.length > 40 && <div><Button variant="ghost" size="sm" onClick={() => setMore(true)}>{t('Show {n} more', { n: shown.length - 40 })}</Button></div>}
        </section>
      </div>

      <aside className="lf-stack" style={{ gap: 16 }}>
        <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label={t('Buy on BrickLink')}>
          <h2 className="lf-h2">{t('Buy on BrickLink')}</h2>
          <ol className="lf-bp__steps">
            <li><b>{hard ? t('Download the Wanted Lists') : t('Download the Wanted List')}</b><span className="lf-caption">{hard ? t('Hard-to-find parts on their own list, so you buy them first.') : t('Every lot, with max prices and conditions set.')}</span>
              <div className="lf-row lf-row--wrap" style={{ gap: 8, marginTop: 6 }}>
                {hard ? <>
                  <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('rare')} download><Download size={14} aria-hidden /><span className="ult-button__label">{t('Hard to find')} · {t.plural(hard, 'lot')}</span></a>
                  <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('rest')} download><Download size={14} aria-hidden /><span className="ult-button__label">{t('Everything else')} · {t.plural(buys.length - hard, 'lot')}</span></a>
                </> : <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('all')} download><Download size={14} aria-hidden /><span className="ult-button__label">{t('Wanted List · {lots}', { lots: t.plural(buys.length, 'lot') })}</span></a>}
              </div>
            </li>
            <li><b>{t('Upload on BrickLink')}</b><span className="lf-caption">{t('Want › Upload. Max prices and conditions are already set.')}</span></li>
            <li><b>{t('Use Easy Buy')}</b><span className="lf-caption">{t('BrickLink finds stores that have your list and shows shipping for each.')}</span></li>
            <li><b>{t('Mark what arrives')}</b><span className="lf-caption">{t('Received parts go to My parts. Plan again for anything left.')}</span></li>
          </ol>
          <p className="lf-caption lf-bp__fine">{t('Lefa doesn’t sell parts or take payments. Prices: BrickLink Price Guide.')}</p>
        </section>
        {settings}
      </aside>
    </div>
  );
}
