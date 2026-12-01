import { Download, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { startPlan } from '@/actions/plans';
import { Crumbs } from '@/components/commerce/Bits';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, NativeSelect, Progress, SegmentedControl, Switch, Tag, useToast } from '@/ui';
import type { Buy, Plan, PlanLine, PlanPrefs } from '@api/lib/parts/optimize';
import { plural, timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/wanted-plan';

export const clientLoader = apiClientLoader<typeof load>('wanted-plan');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Plan purchase');

type D = Loaded<typeof load>;
const CURRENCY_NAME: Record<string, string> = { KRW: 'Korean won', USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', JPY: 'Japanese yen', CAD: 'Canadian dollar', AUD: 'Australian dollar' };
const money = (n: number, cur: string) => new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' || cur === 'JPY' ? 0 : 2 }).format(n);
const REVIEW: Record<Plan['review'][number]['why'], [string, 'warning' | 'danger' | 'info']> = { check: ['Check part number', 'warning'], unavailable: ['Not for sale', 'danger'], rare: ['Rare', 'warning'], scarce: ['Few sellers', 'warning'], costly: ['', 'info'] };

// Wanted List › Plan purchase (Figma BP01–BP03 · BPM01): LEFA는 사지 않는다 — 어떻게 사면 가장 좋은지 계산해 BrickLink Wanted List로 넘긴다
export default function WantedPlan() {
  const d = useLoaderData<typeof clientLoader>();
  const p = d.plan;
  const busy = p?.status === 'queued' || p?.status === 'running';
  const [prefs, setPrefs] = useState<PlanPrefs>(p?.prefs ?? d.defaults);
  const [currency, setCurrency] = useState(p?.currency ?? 'KRW');
  const router = useRouter(); const { toast } = useToast(); const [starting, setStarting] = useState(false);
  const go = async (next = prefs) => {
    setStarting(true);
    const r = await startPlan(d.list.id, next, currency).finally(() => setStarting(false));
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else router.refresh();
  };
  const crumbs: [string, string?][] = [['Library', '/library'], ['Wanted lists', '/library?tab=wanted'], [d.list.name, `/library/wanted/${d.list.id}`], ['Plan purchase']];
  const ready = p?.status === 'ready' && p.plan;
  return (
    <main className="lf-page lf-bp">
      <RefreshWhile active={busy} ms={1500} />
      <Crumbs items={crumbs} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16, alignItems: 'flex-end', margin: '16px 0 24px' }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">Plan purchase</h1>
          <p className="lf-caption">{d.list.name} · {plural(d.list.kinds, 'kind')} · {plural(d.list.pieces, 'piece')} still to get</p>
        </div>
        {ready && <Button variant="secondary" leadingIcon={<RefreshCw size={16} />} loading={starting} onClick={() => go()}>Plan again</Button>}
      </div>
      {ready ? <Result d={d} plan={p.plan!} currency={p.currency} busy={starting}
        onUsed={() => { const next = { ...prefs, visible: 'any' as const }; setPrefs(next); void go(next); }}
        settings={<Settings d={d} prefs={prefs} setPrefs={setPrefs} currency={currency} setCurrency={setCurrency} compact onGo={() => go()} busy={starting} />} /> : (
        <div className="lf-two-col">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {p?.status === 'failed' && <Alert tone="danger" title="The plan didn’t finish">{p.error ?? 'Something went wrong.'} Try again.</Alert>}
            {!d.source && <Alert tone="info" title="Prices aren’t connected yet">The plan still says what to buy, in which colour and condition — without estimates.</Alert>}
            {d.model.visibility
              ? <Alert tone="info" title="Linked to the 3D model">Lefa can see which parts are hidden inside ({plural(d.model.hidden, 'piece')}), so it can plan them in any colour.</Alert>
              : <Alert tone="info" title={d.model.linked ? 'This model version can’t show hidden parts yet' : 'Not linked to a 3D model'}>{d.model.linked ? 'Upload the model again from Litor to find parts hidden inside.' : 'Lists made from a project’s parts can plan hidden parts in any colour.'} This list is planned by part and colour.</Alert>}
            {busy ? <Planning p={p!} /> : <>
              <Settings d={d} prefs={prefs} setPrefs={setPrefs} currency={currency} setCurrency={setCurrency} />
              <div className="lf-row lf-row--wrap" style={{ gap: 12, alignItems: 'center' }}>
                <Button size="lg" loading={starting} onClick={() => go()}>Make a plan</Button>
                <span className="lf-caption">Takes a minute the first time. Prices are kept for a week, so planning again is quick.</span>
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
  const pr = p.progress;
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Planning" aria-live="polite">
      <h2 className="lf-h2">{pr ? 'Checking BrickLink prices' : 'Planning…'}</h2>
      {pr && <p className="lf-caption">{pr.asked.toLocaleString('en')} of {pr.total.toLocaleString('en')} · for each part, its other moulds and common colours for the hidden ones</p>}
      <Progress value={pr && pr.total ? Math.round((pr.asked / pr.total) * 100) : 5} label="Planning" />
      <p className="lf-caption">You can leave this page — the plan keeps going and is here when you come back.</p>
    </section>
  );
}

function Settings({ d, prefs, setPrefs, currency, setCurrency, compact, onGo, busy }: { d: D; prefs: PlanPrefs; setPrefs: (p: PlanPrefs) => void; currency: string; setCurrency: (c: string) => void; compact?: boolean; onGo?: () => void; busy?: boolean }) {
  const set = (k: keyof PlanPrefs) => (v: unknown) => setPrefs({ ...prefs, [k]: v });
  const row = (label: string, desc: string, control: React.ReactNode, sw = false) => (
    <div key={label} className={`lf-bp__set${compact ? ' lf-bp__set--compact' : ''}${sw ? ' lf-bp__set--switch' : ''}`}>
      <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span className="lf-bp__label">{label}</span><span className="lf-caption">{desc}</span></div>
      <div className="lf-bp__ctl">{control}</div>
    </div>
  );
  const all = [
    row('Currency', 'Use the currency your BrickLink account shows. Max prices in the file are in it.',
      <NativeSelect aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{d.currencies.map((c) => <option key={c} value={c}>{c} — {CURRENCY_NAME[c]}</option>)}</NativeSelect>),
    row('Parts that show', 'Keep their colour. Used only when it’s clearly cheaper.',
      <SegmentedControl aria-label="Parts that show" size="sm" value={prefs.visible} onValueChange={set('visible')} options={[{ value: 'new', label: 'New only' }, { value: 'any', label: 'New or used' }]} />),
    row('Hidden parts', d.model.visibility ? `${plural(d.model.hidden, 'piece')} can’t be seen from outside the model. Buy them in any colour, new or used.` : 'Needs a list linked to a 3D model.',
      <Switch aria-label="Hidden parts in any colour" checked={prefs.hiddenAnyColor} disabled={!d.model.visibility} onChange={(e) => set('hiddenAnyColor')(e.currentTarget.checked)} />, true),
    row('Use My parts', 'Same colour first where it shows; spare parts of any colour inside.',
      <Switch aria-label="Use My parts" checked={prefs.useMyParts} onChange={(e) => set('useMyParts')(e.currentTarget.checked)} />, true),
    row('Other moulds', 'Count 3023 and 3023b as the same plate.',
      <Switch aria-label="Other moulds" checked={prefs.moulds} onChange={(e) => set('moulds')(e.currentTarget.checked)} />, true),
    row('Max price', 'How far above today’s average a seller may be.',
      <SegmentedControl aria-label="Max price" size="sm" value={prefs.strictness} onValueChange={set('strictness')} options={[{ value: 'tight', label: 'Tight' }, { value: 'normal', label: 'Normal' }, { value: 'loose', label: 'Loose' }]} />),
  ];
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Settings">
      <h2 className="lf-h2">{compact ? 'Settings' : 'How should Lefa plan?'}</h2>
      {all}
      {compact && onGo && <div><Button variant="secondary" loading={busy} onClick={onGo}>Plan again</Button></div>}
    </section>
  );
}

function How() {
  const notes: [string, string][] = [
    ['Your parts first.', 'The same colour where it shows, spare parts of any colour where it doesn’t.'],
    ['Inside the model.', 'Lefa looks at the 3D model: parts nobody can see are bought in the cheapest common colour.'],
    ['Enough for sale.', 'Each line takes the cheapest choice with enough in BrickLink’s current stock.'],
    ['You buy on BrickLink.', 'Lefa doesn’t sell parts or take payments.'],
  ];
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="How Lefa plans">
      <h2 className="lf-h2">How Lefa plans</h2>
      {notes.map(([b, t]) => <p key={b} className="lf-caption"><b className="lf-bp__strong">{b}</b> {t}</p>)}
    </section>
  );
}

const changed = (b: Buy, l: PlanLine) => b.hidden || b.condition === 'U' || b.color !== l.color || b.reasons.some((r) => r.kind === 'mould');

/** 새것만으로 계획했을 때: 보이는 자리에 중고도 허용하면 (옛 부품은 새것이 드물어 몇 배 비싸다) */
function UsedHint({ used, visibleKinds, cost, currency, onUsed, busy }: { used: NonNullable<Plan['used']>; visibleKinds: number; cost: number | null; currency: string; onUsed: () => void; busy: boolean }) {
  const share = cost && used.saving ? Math.round((used.saving / cost) * 100) : 0;
  const what = [
    used.lines > 0 && `${plural(used.lines, 'kind')} ${used.lines === 1 ? 'is' : 'are'} much cheaper used`,
    used.onlyUsed > 0 && `${plural(used.onlyUsed, 'kind')} ${used.onlyUsed === 1 ? 'is' : 'are'} only sold used`,
  ].filter(Boolean).join(', and ');
  return (
    <Alert tone="info" title={used.saving > 0 ? `Allowing used parts would save about ${money(used.saving, currency)}${share >= 1 ? ` (${share}%)` : ''}` : 'Some parts are only sold used'}
      actions={<Button size="sm" variant="secondary" loading={busy} onClick={onUsed}>Plan with new or used</Button>}>
      {what}. Lefa compared used prices for {used.checked >= visibleKinds ? 'every part that shows' : `the ${plural(used.checked, 'costliest kind')}`}. Visible parts stay in their colour; used is chosen only when it’s clearly cheaper.
    </Alert>
  );
}

function Result({ d, plan, currency, settings, onUsed, busy }: { d: D; plan: Plan; currency: string; settings: React.ReactNode; onUsed: () => void; busy: boolean }) {
  const [show, setShow] = useState<'all' | 'hidden' | 'changed'>('all');
  const [more, setMore] = useState(false);
  const t = plan.totals; const s = plan.savings;
  const buys = useMemo(() => plan.lines.flatMap((l) => l.buys.map((b) => ({ l, b }))), [plan]);
  const hiddenBuys = buys.filter((x) => x.b.hidden).reduce((n, x) => n + x.b.qty, 0);
  const shown = buys.filter(({ l, b }) => show === 'all' || (show === 'hidden' ? b.hidden : changed(b, l)));
  const hard = buys.filter(({ b }) => b.rarity === 'rare' || b.rarity === 'scarce' || b.rarity === 'unavailable').length;
  const count = (f: (b: Buy, l: PlanLine) => boolean) => buys.filter(({ b, l }) => f(b, l)).reduce((n, x) => n + x.b.qty, 0);
  const saved = [
    ['Your parts, same colour', plural(plan.lines.reduce((n, l) => n + l.ownSame, 0), 'piece'), s.owned],
    ['Your spare parts in hidden spots', `${plural(plan.lines.reduce((n, l) => n + l.ownOther.reduce((m, x) => m + x.qty, 0), 0), 'piece')}, any colour`, s.ownAnyColor],
    ['Hidden parts in a cheaper colour', plural(count((b, l) => b.hidden && b.color !== l.color), 'piece'), s.hiddenColor],
    ['Used where it’s fine', plural(count((b) => b.condition === 'U'), 'piece'), s.condition],
    ['Other moulds of the same part', plural(count((b) => b.reasons.some((r) => r.kind === 'mould')), 'piece'), s.mould],
  ] as const;
  const byKey = new Map(plan.lines.map((l) => [`${l.part}:${l.color}`, l]));
  const market = d.plan!.market;
  const xml = (which: string) => `/api/wanted/${d.list.id}/plan.xml?which=${which}`;
  return (
    <div className="lf-two-col">
      <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
        <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-label="Estimate">
          <div className="lf-row lf-row--wrap" style={{ gap: 40, alignItems: 'flex-end' }}>
            <div className="lf-stack" style={{ gap: 4 }}>
              <h2 className="lf-bp__total">{t.cost !== null ? `About ${money(t.cost, currency)} on BrickLink` : plural(t.buyPieces, 'piece') + ' to buy'}</h2>
              <p className="lf-caption">{plural(t.buyPieces, 'piece')} to buy{hiddenBuys ? `, ${hiddenBuys.toLocaleString('en')} of them hidden inside` : ''}{t.ownedPieces ? ` · ${t.ownedPieces.toLocaleString('en')} from My parts` : ''}</p>
            </div>
            {t.naive !== null && t.cost !== null && t.naive > t.cost && (
              <div className="lf-stack" style={{ gap: 4 }}>
                <div className="lf-row" style={{ gap: 8, alignItems: 'center' }}><s className="lf-bp__was">{money(t.naive, currency)}</s><Tag color="success">−{Math.round((1 - t.cost / t.naive) * 100)}%</Tag></div>
                <span className="lf-caption">if you bought the list as it is</span>
              </div>
            )}
          </div>
          {saved.some(([, , v]) => v > 0) && <ul className="lf-bp__saved">
            {saved.filter(([, , v]) => v > 0).map(([k, sub, v]) => <li key={k}><span>{k} <span className="lf-caption">{sub}</span></span><b>−{money(v, currency)}</b></li>)}
          </ul>}
          <p className="lf-caption lf-bp__fine">
            {market?.source === 'none' ? 'Prices aren’t connected yet, so there are no estimates.' : `Estimates from ${market?.source === 'fake' ? 'test prices' : 'BrickLink’s current stock'}${market?.oldest ? `, ${timeAgo(market.oldest)}` : ''}. Sellers set their own prices and shipping.`}
            {market?.source === 'bricklink' && currency !== 'USD' && market.fx && ` Converted from US dollars at ${market.fx.from === 'ecb' && market.fx.date ? `the ECB rate of ${market.fx.date}` : 'an approximate rate'}.`}
            {t.unpriced > 0 && ` ${plural(t.unpriced, 'line')} ${t.unpriced === 1 ? 'has' : 'have'} no estimate${market?.skipped ? ' — today’s price checks ran out; plan again tomorrow' : ''}.`}
          </p>
        </section>

        {plan.used && (plan.used.saving > 0 || plan.used.onlyUsed > 0) && <UsedHint used={plan.used} visibleKinds={plan.lines.filter((l) => l.buys.some((b) => !b.hidden)).length} cost={t.cost} currency={currency} onUsed={onUsed} busy={busy} />}

        {plan.review.length > 0 && (
          <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="Look at these first">
            <h2 className="lf-h2">Look at these first</h2>
            <table className="lf-table"><tbody>
              {plan.review.map((r) => { const l = byKey.get(`${r.part}:${r.color}`)!; const b = l.buys[0]; const [label, tone] = REVIEW[r.why];
                return (
                  <tr key={`${r.part}:${r.color}:${r.why}`}>
                    <td><div className="lf-stack" style={{ gap: 0 }}><span>{l.name}</span><span className="lf-caption">#{r.part} · {l.colorName} · {l.need}</span></div></td>
                    <td className="lf-nowrap"><Tag color={tone}>{r.why === 'costly' ? `${Math.round((r.share ?? 0) * 100)}% of the cost` : label}</Tag></td>
                    <td className="lf-caption">{r.why === 'check' ? (l.check ?? 'Check this line before you buy') : r.why === 'costly' ? 'Most of the cost — a different colour or part here saves the most' : b?.supply ? `Only ${b.supply.toLocaleString('en')} for sale in ${b.lots} lots — buy it first, from its own list` : 'Nobody is selling it right now'}</td>
                  </tr>
                ); })}
            </tbody></table>
          </section>
        )}

        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="What to buy">
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
            <h2 className="lf-h2">What to buy · {plural(buys.length, 'lot')}</h2>
            <SegmentedControl aria-label="Show" size="sm" value={show} onValueChange={(v) => setShow(v as typeof show)} options={[{ value: 'all', label: 'All' }, { value: 'hidden', label: 'Hidden' }, { value: 'changed', label: 'Changed' }]} />
          </div>
          <div className="lf-bp__scroll">
            <table className="lf-table lf-bp__buys">
              <thead><tr><th>Part</th><th>Colour</th><th style={{ textAlign: 'right' }}>Qty</th><th>Cond.</th><th style={{ textAlign: 'right' }}>Each</th><th style={{ textAlign: 'right' }}>Max</th><th>Why</th></tr></thead>
              <tbody>
                {(more ? shown : shown.slice(0, 40)).map(({ l, b }, i) => (
                  <tr key={i} data-check={b.reasons.some((r) => r.kind === 'check') || undefined}>
                    <td><div className="lf-stack" style={{ gap: 0 }}><span>{l.name}</span><span className="lf-caption">#{b.itemId}</span></div></td>
                    <td><span className="lf-row" style={{ gap: 8, alignItems: 'center' }}><span className="lf-swatch lf-swatch--sm" style={{ background: b.color !== null ? d.rgb[b.color] : 'transparent' }} aria-hidden />{b.colorName}</span></td>
                    <td style={{ textAlign: 'right' }}>{b.qty.toLocaleString('en')}</td>
                    <td>{b.condition === 'N' ? 'New' : b.condition === 'U' ? 'Used' : 'Any'}</td>
                    <td className="lf-nowrap" style={{ textAlign: 'right' }}>{b.unit !== null ? money(b.unit, currency) : '—'}</td>
                    <td className="lf-nowrap" style={{ textAlign: 'right' }}>{b.maxPrice !== null ? money(b.maxPrice, currency) : '—'}</td>
                    <td className="lf-caption">{b.reasons.map((r) => r.text).join(' · ') || (b.hidden ? 'Hidden' : 'As listed')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!more && shown.length > 40 && <div><Button variant="ghost" size="sm" onClick={() => setMore(true)}>Show {shown.length - 40} more</Button></div>}
        </section>
      </div>

      <aside className="lf-stack" style={{ gap: 16 }}>
        <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label="Buy on BrickLink">
          <h2 className="lf-h2">Buy on BrickLink</h2>
          <ol className="lf-bp__steps">
            <li><b>Download the Wanted {hard ? 'Lists' : 'List'}</b><span className="lf-caption">{hard ? 'Hard-to-find parts on their own list, so you buy them first.' : 'Every lot, with max prices and conditions set.'}</span>
              <div className="lf-row lf-row--wrap" style={{ gap: 8, marginTop: 6 }}>
                {hard ? <>
                  <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('rare')} download><Download size={14} aria-hidden /><span className="ult-button__label">Hard to find · {plural(hard, 'lot')}</span></a>
                  <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('rest')} download><Download size={14} aria-hidden /><span className="ult-button__label">Everything else · {plural(buys.length - hard, 'lot')}</span></a>
                </> : <a className="ult-button" data-variant="secondary" data-size="sm" href={xml('all')} download><Download size={14} aria-hidden /><span className="ult-button__label">Wanted List · {plural(buys.length, 'lot')}</span></a>}
              </div>
            </li>
            <li><b>Upload on BrickLink</b><span className="lf-caption">Want › Upload. Max prices and conditions are already set.</span></li>
            <li><b>Use Easy Buy</b><span className="lf-caption">BrickLink finds stores that have your list and shows shipping for each.</span></li>
            <li><b>Mark what arrives</b><span className="lf-caption">Received parts go to My parts. Plan again for anything left.</span></li>
          </ol>
          <p className="lf-caption lf-bp__fine">Lefa doesn’t sell parts or take payments. Prices: BrickLink Price Guide.</p>
        </section>
        {settings}
      </aside>
    </div>
  );
}
