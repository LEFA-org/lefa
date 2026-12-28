import { PackageCheck, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { startPlan } from '@/actions/plans';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, NativeSelect, Progress, SegmentedControl, Switch, Tag, useToast } from '@/ui';
import type { Plan, PlanPrefs } from '@api/lib/parts/optimize';
import { amountOf, modeOf, rowsOf, wholeRowsOf } from '@api/lib/parts/plan-view.logic';
import { StatusNote } from '@/components/parts/StatusNote';
import { BuyPrepDrawer } from '@/components/parts/FewestSellers';
import { PlanBar, PlanSummary, PlanTable } from '@/components/parts/plan/PlanScreen';
import { SavingsSection, useSavingsActions } from '@/components/parts/plan/Savings';
import { SavingsCheck } from '@/components/parts/plan/SavingsCheck';
import { SellerPlansBlock } from '@/components/parts/plan/SellerPlans';
import { hasResult, isBusy } from '@/components/parts/plan/sellers.logic';
import { SELLER_PLANS_VIEW } from '@/components/parts/plan/sellers-config';
import type { Proposal } from '@api/lib/parts/savings';
import { planMoney, stamp } from '@/components/plan/format';
import { useT } from '@/lib/i18n';
import { wantedName } from '@/lib/wanted-name';
import type { load } from '@api/loaders/wanted-plan';
import { CostBasis, QuickEstimate } from '@/components/plan/CostBasis';
import { PlanInputNote, StaleAlert } from '@/components/plan/PlanInput';
import { SubstitutesPanel } from '@/components/plan/Substitutes';

export const clientLoader = apiClientLoader<typeof load>('wanted-plan');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Plan purchase');

type D = Loaded<typeof load>;
const CURRENCY_NAME: Record<string, string> = { KRW: 'Korean won', USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', JPY: 'Japanese yen', CAD: 'Canadian dollar', AUD: 'Australian dollar' };
// 통화는 그대로, 수의 모양만 화면 언어로
const money = planMoney;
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
  // 계획이 막 끝난 순간에는 판매자 작업이 아직 줄에 서기 전일 수 있다(상태 off) — 잠깐만 다시 읽어 진행 줄로 이어 준다
  const sellerState = d.sellerPlans?.state; const [offTries, setOffTries] = useState(0);
  useEffect(() => { setOffTries(0); }, [p?.id]);
  useEffect(() => {
    if (sellerState !== 'off' || offTries >= SELLER_PLANS_VIEW.offRetries) return;
    const timer = setTimeout(() => { setOffTries((n) => n + 1); router.refresh(); }, SELLER_PLANS_VIEW.pollMs);
    return () => clearTimeout(timer);
  }, [sellerState, offTries, router]);
  const crumbs: [string, string?][] = [[t('Library'), '/library'], [t('Wanted lists'), '/library?tab=wanted'], [wantedName(t, d.list.name), `/library/wanted/${d.list.id}`], [t('Plan purchase')]];
  const ready = p?.status === 'ready' && p.plan;
  return (
    <main className="lf-page lf-bp">
      <RefreshWhile active={busy} ms={1500} />
      <RefreshWhile active={!busy && !!d.sellerPlans && isBusy(d.sellerPlans.state)} ms={SELLER_PLANS_VIEW.pollMs} />
      <Crumbs items={crumbs} />
      <div className="lf-pl__head">
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">{t('Plan purchase')}</h1>
          <p className="lf-caption">{ready ? `${wantedName(t, d.list.name)} · ${t.plural(d.list.kinds, 'kind')}` : `${wantedName(t, d.list.name)} · ${t.plural(d.list.kinds, 'kind')} · ${t('{pieces} still to get', { pieces: t.plural(d.list.pieces, 'piece') })}`}</p>
        </div>
        {ready && <div className="lf-pl__asof">
          {(p.market?.newest ?? p.market?.oldest) && <span className="lf-caption" data-testid="plan-asof">{t.ctx('Prices as of {time}', 'plan', { time: stamp(t, (p.market!.newest ?? p.market!.oldest)!) })}</span>}
          <Button variant="ghost" size="sm" leadingIcon={<RefreshCw size={16} />} loading={starting} onClick={() => go()} data-testid="plan-again">{t('Recalculate')}</Button>
        </div>}
      </div>
      {ready && d.stale && <div style={{ marginBottom: 16 }}><StaleAlert onAgain={() => go()} busy={starting} /></div>}
      {ready ? <Result d={d} plan={p.plan!} currency={p.currency} busy={starting}
        onOwn={(on) => { const next = { ...prefs, useMyParts: on }; setPrefs(next); void go(next); }}
        onAgain={() => go()}
        settings={<Settings d={d} prefs={prefs} setPrefs={setPrefs} currency={currency} setCurrency={setCurrency} compact hideOwn onGo={() => go()} busy={starting} />} /> : (
        <div className="lf-two-col">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {p?.status === 'failed' && <Alert tone="danger" title={t('The plan didn’t finish')}>{p.error ?? t('Something went wrong.')} {t('Try again.')}</Alert>}
            {!d.source && <Alert tone="info" title={t('Prices aren’t connected yet')}>{t('The plan still says what to buy, in which colour and condition — without estimates.')}</Alert>}
            {d.model.visibility
              ? <Alert tone="info" title={t('Linked to the 3D model')}>{t('Lefa can see which parts are hidden inside ({pieces}), so it can plan them in any colour.', { pieces: t.plural(d.model.hidden, 'piece') })}</Alert>
              : <Alert tone="info" title={d.model.linked ? t('This model version can’t show hidden parts yet') : t('Not linked to a 3D model')}>{d.model.linked ? t('Upload the model again to find parts hidden inside.') : t('Lists made from a work’s parts can plan hidden parts in any colour.')} {t('This list is planned by part and colour.')}</Alert>}
            {busy ? <Planning p={p!} /> : <>
              {d.estimate && <QuickEstimate e={d.estimate} />}
              {d.stock === 'failed'
                ? <Alert tone="warning" title={t('Couldn’t check my parts')}>{t('I couldn’t load your parts, so only the whole-work price is shown for now.')}</Alert>
                : <p className="lf-caption">{t('The plan will use {lines} · {pieces}, as you set them on the Wanted List.', { lines: t.plural(d.input.lines, 'line'), pieces: t.plural(d.input.pieces, 'piece') })}{d.input.left > 0 && ` ${t('{lines} ({pieces}) are left out.', { lines: t.plural(d.input.left, 'line'), pieces: t.plural(d.input.leftPieces, 'piece') })}`} <Link href={`/library/wanted/${d.list.id}`} style={{ textDecoration: 'underline' }}>{t('Edit the list')}</Link></p>}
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

function Settings({ d, prefs, setPrefs, currency, setCurrency, compact, onGo, busy, hideOwn }: { d: D; prefs: PlanPrefs; setPrefs: (p: PlanPrefs) => void; currency: string; setCurrency: (c: string) => void; compact?: boolean; onGo?: () => void; busy?: boolean; hideOwn?: boolean }) {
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
    ...(hideOwn ? [] : [row(t('Use My parts'), t('Same colour first where it shows; spare parts of any colour inside.'),
      <Switch aria-label={t('Use My parts')} checked={prefs.useMyParts} onChange={(e) => set('useMyParts')(e.currentTarget.checked)} />, true)]),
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

function Result({ d, plan, currency, settings, onOwn, onAgain, busy }: { d: D; plan: Plan; currency: string; settings: React.ReactNode; onOwn: (on: boolean) => void; onAgain: () => void; busy: boolean }) {
  const t = useT(); const router = useRouter();
  const tot = plan.totals; const fmt = (n: number) => planMoney(n, currency, t.locale);
  const prefs = d.plan!.prefs; const stockFailed = d.stock === 'failed';
  const mode = modeOf(plan, { useMyParts: prefs.useMyParts, stockFailed });
  // 내 재고를 읽지 못했거나 내 부품 사용을 끈 화면은 작품 전체 수량. 재고를 못 읽었는데 계획이 내 부품을 뺐으면 줄마다 전체 수량으로 되돌려 보인다
  const rows = useMemo(() => (stockFailed && prefs.useMyParts && tot.ownedPieces > 0 ? wholeRowsOf(plan) : rowsOf(plan)), [plan, stockFailed, prefs.useMyParts, tot.ownedPieces]);
  const unresolved = rows.filter((r) => r.unresolved);
  const byKey = new Map(plan.lines.map((l) => [`${l.part}:${l.color}`, l]));
  const market = d.plan!.market; const amount = amountOf(plan, mode, { useMyParts: prefs.useMyParts });
  // 서랍: 구매 계획의 주 버튼이 연다. 닫으면 연 버튼으로 초점이 돌아온다 (데스크톱 요약의 버튼 · 폰의 하단 바 버튼 중 누른 쪽)
  const [prep, setPrep] = useState(false); const ret = useRef<HTMLButtonElement | null>(null);
  const [reviewed, setReviewed] = useState(false); const [focusKey, setFocusKey] = useState<string | null>(null);
  // 절약 제안 (D38 S3): "3D에서 확인"은 화면 위에 덮고, 닫으면 누른 버튼으로 초점이 돌아온다
  const sv = d.savings; const sa = useSavingsActions(d.list.id, !!d.stale);
  const [checking, setChecking] = useState<string | null>(null); const checkBtn = useRef<HTMLElement | null>(null);
  const checkP = sv?.proposals.find((x: Proposal) => x.id === checking) ?? null;
  const showSavings = !!sv && (sv.proposals.length > 0 || sv.approved > 0) && !stockFailed && mode !== 'none';
  const first = unresolved[0];
  const review = () => { if (!first) return; setReviewed(true); setFocusKey(null); setTimeout(() => setFocusKey(first.key), 0); };
  const title = mode === 'whole' ? t('Whole-work parts · {kinds}', { kinds: t.plural(rows.length, 'kind') }) : t('Parts to buy · {kinds}', { kinds: t.plural(rows.length, 'kind') });
  const lead = mode === 'whole' ? t('Quantities are for the whole work.') : t('Quantities are what you still need after your own parts.');
  const needKinds = useMemo(() => rowsOf(plan).length, [plan]); // 내 구매 목록 파일의 품목 수와 견줄 값 (표와 같은 키)
  const sp = d.sellerPlans ?? null; const spReady = !!sp && hasResult(sp);
  return (
    <>
    {sp && <>
      <SellerPlansBlock v={sp} plan={plan} currency={currency} onPrepare={(b) => { ret.current = b; setPrep(true); }} onAgain={onAgain} againBusy={busy} hasSubstitutes={!!d.summary && !stockFailed} />
      <div className="lf-ps__old"><h2 className="lf-h2">{t('Parts price list')}</h2><p className="lf-caption">{t('The whole list at the lowest listed prices, without choosing sellers.')}</p></div>
    </>}
    <div className="lf-pl" data-mode={mode} data-sellers={spReady || undefined}>
      <div className="lf-pl__main">
        {mode === 'own' && tot.complete === false && tot.cost !== null && (() => {
          const have = rows.reduce((n, r) => n + (r.unit !== null ? r.qty - r.short - r.unconfirmed : 0), 0);
          return <StatusNote kind="partial" facts={{ amount: fmt(tot.cost), have, total: tot.buyPieces, missing: Math.max(0, tot.buyPieces - have) }} onAction={unresolved.length ? review : undefined} />;
        })()}
        {showSavings && <SavingsSection s={sv!} fmt={fmt} a={sa} canCheck onCheck={(p, btn) => { checkBtn.current = btn; setChecking(p.id); }} />}
        {mode === 'none' ? (
          <section className="lf-pl__empty" aria-label={t.ctx('Nothing to buy', 'plan')}>
            <PackageCheckIcon />
            <h2>{t.ctx('Nothing to buy', 'plan')}</h2>
            <p>{t('You already have every part. Turn off “Use my parts” to see the whole list.')}</p>
            <Button variant="secondary" onClick={() => onOwn(false)} data-testid="plan-see-whole">{t('See the whole work')}</Button>
          </section>
        ) : (<>
          <div className="lf-pl__tt"><h2 className="lf-h2">{title}</h2><p className="lf-caption">{lead}</p></div>
          <PlanTable plan={plan} rows={rows} mode={mode} currency={currency} listId={d.list.id} rgb={d.rgb} listName={wantedName(t, d.list.name)} storeLink={d.storeLink} focusKey={focusKey} />
          <p className="lf-caption">{t('Shipping, fees and tax are not included.')}</p>
        </>)}
        {plan.review.length > 0 && !stockFailed && (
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
        {d.summary && !stockFailed && <SubstitutesPanel listId={d.list.id} summary={d.summary} fmt={fmt} withSavings={!!sv} />}
        <details className="lf-pl__more" data-testid="plan-basis">
          <summary>{t('How it’s calculated')}</summary>
          <section className="lf-stack" style={{ gap: 12 }} aria-label={t('Estimate')}>
            <div><Tag color="warning">{t('Estimate')}</Tag></div>
            <CostBasis currency={currency} market={market} tot={tot} basis={d.plan!.snapshot?.basis ?? 'average'} />
            <PlanInputNote listId={d.list.id} snapshot={d.plan!.snapshot} />
          </section>
        </details>
        <details className="lf-pl__more" data-testid="plan-settings">
          <summary>{t('Plan settings')}</summary>
          {settings}
        </details>
      </div>
      {checkP && sv && <SavingsCheck p={checkP} revisionId={sv.revisionId} rgb={d.rgb} fmt={fmt} a={sa} hasApplied={sv.proposals.some((x: Proposal) => x.status === 'applied')} listId={d.list.id} returnTo={checkBtn} onClose={() => setChecking(null)} />}
      <PlanSummary plan={plan} mode={mode} stockFailed={stockFailed} currency={currency} breakdown={d.breakdown} useMyParts={prefs.useMyParts} busy={busy}
        combined={showSavings && sv?.combined ? { n: sv.combined.count, saving: sv.combined.saving } : null} onToggle={onOwn} onExport={(b) => { ret.current = b; setPrep(true); }} onRetry={() => router.refresh()} unresolved={unresolved.length} onReview={review} canWhole={!!d.list.projectId} />
      <PlanBar amount={amount} currency={currency} unresolved={unresolved.length} reviewed={reviewed} onReview={review} onExport={(b) => { ret.current = b; setPrep(true); }} mode={mode} failed={stockFailed} onRetry={() => router.refresh()} />
      {prep && d.prep && <BuyPrepDrawer sellerCompare={!!d.sellerPlans && hasResult(d.sellerPlans)} ownApplied={mode !== 'whole'} wholeOnly={stockFailed} source={{ kind: 'plan', listId: d.list.id, projectId: d.list.projectId, revisionId: d.list.revisionId, expect: { kinds: needKinds, pieces: tot.buyPieces } }} rare={d.prep.rare} unconfirmed={d.prep.unconfirmed} unconfirmedPieces={d.prep.unconfirmedPieces} onReview={unresolved.length ? review : undefined} initialChoice={stockFailed ? 'all' : 'need'} onClose={() => setPrep(false)} returnTo={ret} />}
    </div>
    </>
  );
}

function PackageCheckIcon() { return <PackageCheck size={32} aria-hidden />; }
