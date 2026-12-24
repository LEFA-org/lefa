import { Calculator, Check, ChevronDown, CircleHelp, Copy, ExternalLink, Globe, Info, Package, Store, TrendingUp, Box } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useNavigation } from 'react-router';
import { planMoney, unitMoney } from '@/components/plan/format';
import { useT, type T } from '@/lib/i18n';
import { usePathname, useRouter } from '@/lib/navigation';
import { Accordion, AccordionItem, Alert, Button, NativeSelect, Progress, Tag, useToast } from '@/ui';
import type { Plan } from '@api/lib/parts/optimize';
import type { PlanId } from '@api/lib/parts/seller-plans';
import type { SellerPlanCard, SellerPlanLot, SellerPlanRow, SellerPlansView } from '@api/lib/parts/seller-plans-view.logic';
import { SELLER_PLANS_VIEW } from './sellers-config';
import { breakdownOf, cardsOf, compareOf, destParam, hasResult, isBusy, kindsOf, partIndex, planXml, sellerXml, subtotalOf, uncoveredOf, type PartInfo } from './sellers.logic';
import '@/styles/plan-sellers.css';

// 구매 계획 맨 위: 구매 방법 3가지 비교 (S5). 카드 3장(라디오) → 판매자별 부품 표 → 선택한 방법의 합계와 "BrickLink에서 구매 준비".
// 금액은 API가 계산한 카드 값 그대로 보인다 (여기서 다시 계산하지 않는다). 실제 · 추정 표시는 색이 아니라 윤곽선(실선 · 점선) + 아이콘 + 글자다.
// LEFA는 사지 않는다 — 여기서도 BrickLink로 넘기는 일(Wanted List 파일 · 매장 링크 · 목록 복사)만 한다.

const NAMES: Record<PlanId, string> = { cheapest: 'Lowest parts price', balanced: 'Balanced', fewest: 'Fewest sellers' };
export const planName = (t: T, id: PlanId) => t.ctx(NAMES[id], 'seller plan');
const planWhy = (t: T, id: PlanId) => (id === 'cheapest' ? t('Cheapest on parts alone. Shipping may cost more.') : id === 'balanced' ? t('Aims for the lowest total with shipping and fees.') : t('Fewest parcels. Larger parcels may add tax.'));

/** 나라 이름: 한국 · 미국은 화면 언어의 짧은 이름, 그 밖은 브라우저가 아는 나라 이름 */
export function countryName(t: T, code: string): string {
  if (code === 'other') return t.ctx('Another country', 'seller plan');
  if (code === SELLER_PLANS_VIEW.kr) return t.ctx('South Korea', 'seller plan');
  if (code === SELLER_PLANS_VIEW.us) return t.ctx('United States', 'seller plan');
  try { return new Intl.DisplayNames([t.locale], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

/** 배송지 한 줄 세금 안내 (추정이거나 미포함일 때) */
export function taxNoteText(t: T, dest: string | null, note: SellerPlanCard['taxNote'], th?: SellerPlansView['taxThresholds']): string | null {
  if (note === 'estimated_origin') return t('Tax is an estimate. It assumes each part was made in the seller’s country, so it can be off. Check it at checkout.');
  if (note === 'estimated') {
    if (dest === SELLER_PLANS_VIEW.kr) return th ? t('Korea: no duty when one parcel is {amount} or less, or {us} if it ships from the US (estimate)', { amount: `$${th.KR.usd}`, us: `$${th.KR.usOriginUsd}` }) : t('Korea: no duty below the duty-free threshold (estimate)');
    if (dest === SELLER_PLANS_VIEW.us) return t('United States: tax is estimated from the destination rules. Check it at checkout.');
    return t('Tax is an estimate. Check it at checkout.');
  }
  return null;
}

/** 카드 아래 한 줄: 세금이 0원이어도 왜 0원인지(근거)가 보이게 */
function taxBasisText(t: T, dest: string | null, c: SellerPlanCard): string | null {
  if (c.taxBasis === 'estimated_origin') return t('Tax estimated from each seller’s country');
  if (c.taxBasis === 'estimated') {
    if (dest === SELLER_PLANS_VIEW.kr) return c.tax === 0 ? t('No tax: under the duty-free threshold (estimate)') : t('Tax added: a parcel is over the duty-free threshold (estimate)');
    return t('Tax estimated from the destination rules');
  }
  if (c.taxBasis === 'not_included' && c.tax !== null) return t('Tax is left out for some sellers');
  return null;
}

type ChipKind = 'actual' | 'estimate' | 'noquote';
/** 실제 / 추정 표시: 실선 + 체크 = 실제 · 실선 + 계산기 = 추정 · 점선 + 물음표 = 견적이 없어 추정. 색은 쓰지 않는다 */
function Chip({ kind, label }: { kind: ChipKind; label: string }) {
  const Icon = kind === 'actual' ? Check : kind === 'estimate' ? Calculator : CircleHelp;
  return <Tag dot={false} className="lf-ps__chip" data-k={kind} data-testid={`sp-chip-${kind}`}><Icon size={14} strokeWidth={2} aria-hidden />{label}</Tag>;
}

/** 배송비 이름 옆 표시: 이름 칸(dt)에 두어 금액 숫자와 겹치지 않는다. 뜻은 카드 아래 한 줄 설명(sp-ship-legend)에 항상 보인다 */
function ShipLabel({ basis }: { basis: 'actual' | 'estimated' }) {
  const t = useT(); const actual = basis === 'actual';
  return <span className="lf-ps__lab">{t.ctx('Shipping', 'seller plan')}<Chip kind={actual ? 'actual' : 'noquote'} label={actual ? t.ctx('Actual', 'seller plan') : t.ctx('Estimate', 'seller plan')} /></span>;
}

type FmtProps = { fmt: (n: number) => string };

function PlanCardView({ card, cards, rec, selected, onSelect, fmt, ready, name, why, same, dest, tt }: { dest: string | null; same: string | null; card: SellerPlanCard; cards: SellerPlanCard[]; rec: PlanId; selected: boolean; onSelect: () => void; ready: boolean; name: string; why: string; tt: T } & FmtProps) {
  const t = tt; const b = breakdownOf(card); const cmp = compareOf(card, cards, rec);
  const nameId = useId(); const descId = useId();
  const taxBasis = taxBasisText(t, dest, card);
  const fillNote = b.fill > 0 ? t('Includes {amount} added to reach seller minimum orders', { amount: fmt(b.fill) }) : null;
  return (
    <div className="lf-ps__plan" data-plan={card.id} data-selected={selected || undefined} data-testid={`sp-card-${card.id}`}>
      <input type="radio" name="sp-plan" className="lf-ps__radio" value={card.id} checked={selected} onChange={onSelect} disabled={!ready} aria-labelledby={nameId} aria-describedby={descId} data-testid={`sp-radio-${card.id}`} />
      <span className="lf-ps__ph"><span className="lf-ps__dot" aria-hidden /><span className="lf-ps__name" id={nameId}>{name}</span>{card.recommended && <Tag color="brand" dot={false} data-testid="sp-recommended">{t.ctx('Recommended', 'seller plan')}</Tag>}</span>
      <span className="lf-ps__amt"><b className="lf-ps__total" data-testid="sp-card-total">{fmt(card.total)}</b></span>
      <span className="lf-ps__why">{why}{same && <> <span className="lf-ps__same" data-testid={`sp-same-${card.id}`}>{same}</span></>}</span>
      <span className="lf-ps__impact" id={descId}>
        {cmp.lowest
          ? <span className="lf-ps__best"><Check size={14} aria-hidden />{t.ctx('Lowest total', 'seller plan')}</span>
          : cmp.more !== null ? <span className="lf-ps__delta"><TrendingUp size={14} aria-hidden />{t('{amount} more than Balanced', { amount: `+${fmt(cmp.more)}` })}</span> : <span />}
        <span className="lf-ps__pk"><Package size={14} aria-hidden />{`${t.plural(card.sellers, 'seller')} · ${t.plural(card.parcels, 'parcel')}`}</span>
      </span>
      <dl className="lf-ps__rows">
        <div className="lf-ps__r"><dt>{t.ctx('Parts', 'seller plan')}</dt><dd data-testid="sp-card-parts">{fmt(b.parts)}</dd></div>
        <div className="lf-ps__r"><dt><span className="lf-ps__lab">{t.ctx('Shipping', 'seller plan')}<Chip kind={b.shipEstimated > 0 ? 'noquote' : 'actual'} label={b.shipEstimated > 0 ? t.ctx('Estimate', 'seller plan') : t.ctx('Actual', 'seller plan')} /></span></dt><dd><span data-testid="sp-card-ship">{fmt(b.ship)}</span></dd></div>
        <div className="lf-ps__r"><dt><span className="lf-ps__lab">{t.ctx('Payment fee', 'seller plan')}{b.feeEstimated && <Chip kind="estimate" label={t.ctx('Estimate', 'seller plan')} />}</span></dt><dd data-testid="sp-card-fee">{fmt(b.fee)}</dd></div>
        <div className="lf-ps__r"><dt><span className="lf-ps__lab">{t.ctx('Tax', 'seller plan')}{b.tax !== null && b.taxEstimated && <Chip kind="estimate" label={t.ctx('Estimate', 'seller plan')} />}</span></dt><dd>{b.tax === null ? <span data-testid="sp-card-tax-none">{t.ctx('Not included', 'seller plan')}</span> : <span data-testid="sp-card-tax">{fmt(b.tax)}</span>}</dd></div>
      </dl>
      {taxBasis && <span className="lf-ps__fill" data-testid="sp-card-taxbasis">{taxBasis}</span>}
      {fillNote && <span className="lf-ps__fill">{fillNote}</span>}
    </div>
  );
}

/** 진행 줄: 한 문장짜리 role=status (판매자 확인 중 34/120…) */
function ProgressLine({ v, country }: { v: SellerPlansView; country: string }) {
  const t = useT(); const p = v.progress;
  const head = p?.phase === 'sellers' && p.total > 0 ? t('Checking sellers {asked}/{total}…', { asked: t.num(p.asked), total: t.num(p.total) }) : p?.phase === 'shipping' ? t('Checking shipping terms…') : t('Comparing the three ways…');
  const pct = p?.phase === 'sellers' && p.total > 0 ? Math.round((p.asked / p.total) * 100) : p?.phase === 'shipping' ? 70 : p?.phase === 'solve' ? 90 : 5;
  return (
    <div className="lf-ps__prog" data-testid="sp-progress">
      <Progress value={pct} label={t('Comparing the three ways…')} />
      <p className="lf-ps__prog-t" role="status" aria-live="polite" data-testid="sp-progress-line"><b>{head}</b> <span className="lf-caption">{t('Comparing parts prices and {country} shipping.', { country })}</span></p>
    </div>
  );
}

function Callout({ title, children, actions, testid }: { title: string; children?: React.ReactNode; actions?: React.ReactNode; testid?: string }) {
  return (
    <div className="lf-ps__callout" data-testid={testid}>
      <Info size={16} aria-hidden />
      <div><b>{title}</b>{children && <span>{children}</span>}{actions && <div className="lf-ps__acts">{actions}</div>}</div>
    </div>
  );
}

function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return Promise.resolve(false);
  return navigator.clipboard.writeText(text).then(() => true, () => false);
}

function LotRow({ lot, info, seller, fmt, unit }: { lot: SellerPlanLot; info: PartInfo | undefined; seller: string; fmt: (n: number) => string; unit: (n: number) => string }) {
  const t = useT();
  const name = info?.name ?? lot.itemId; const sub = info ? `${lot.itemId} · ${info.colourName}` : lot.itemId;
  return (
    <li className="lf-ps__row" data-testid="sp-lot">
      <span className="lf-ps__thumb" aria-hidden><Box size={20} /></span>
      <span className="lf-ps__pn"><b>{name}</b><span className="lf-caption">{sub}</span></span>
      <span className="lf-ps__q"><span className="lf-sr">{t.ctx('Qty', 'parts table')} </span>×{t.num(lot.qty)}</span>
      <span className="lf-ps__e"><span className="lf-sr">{t('Unit price')} </span>{unit(lot.unit)}</span>
      <span className="lf-ps__s"><span className="lf-sr">{t.ctx('Subtotal', 'parts table')} </span>{fmt(Math.round(lot.unit * lot.qty * 100) / 100)}</span>
      {lot.href
        ? <a className="lf-ps__lot" href={lot.href} target="_blank" rel="noopener noreferrer" aria-label={t('{name} at {seller} on BrickLink (opens in a new tab)', { name, seller })} data-testid="sp-lot-link"><ExternalLink size={16} aria-hidden /></a>
        : <span className="lf-ps__lot" aria-hidden />}
    </li>
  );
}

function SellerSection({ row, index, fmt, unit }: { row: SellerPlanRow; index: ReadonlyMap<string, PartInfo>; fmt: (n: number) => string; unit: (n: number) => string }) {
  const t = useT(); const { toast } = useToast(); const [open, setOpen] = useState(false);
  const shown = SELLER_PLANS_VIEW.rowsShown; const more = row.lots.length - shown;
  const lots = open ? row.lots : row.lots.slice(0, shown);
  const copy = async () => {
    const ok = await copyText(sellerXml(row));
    if (ok) toast({ title: t('Copied the list for {seller}', { seller: row.seller }), description: t('Copied as a BrickLink Wanted List (XML).') });
    else toast({ title: t('Couldn’t copy. Allow clipboard access and try again.'), tone: 'danger' });
  };
  return (
    <section className="lf-ps__seller" aria-label={row.seller} data-testid="sp-seller">
      <header className="lf-ps__sh">
        <div className="lf-ps__sid"><b>{row.seller}</b><span className="lf-caption">{row.country}</span><span className="lf-caption">{t.plural(kindsOf(row), 'part')}</span>{!row.shipsKnown && <span className="lf-ps__unk" data-testid="sp-ships-unknown">{t('Couldn’t confirm this seller ships here')}</span>}</div>
        <dl className="lf-ps__money">
          <div><dt>{t.ctx('Subtotal', 'seller plan')}</dt><dd data-testid="sp-seller-sub">{fmt(subtotalOf(row))}</dd></div>
          <div><dt><ShipLabel basis={row.shipBasis} /></dt><dd><span data-testid="sp-seller-ship">{fmt(row.ship)}</span></dd></div>
        </dl>
        <div className="lf-ps__sact">
          {row.href
            ? <a className="ult-button" data-variant="secondary" data-size="sm" href={row.href} target="_blank" rel="noopener noreferrer" aria-label={t('Open store: {seller} (opens in a new tab)', { seller: row.seller })} data-testid="sp-store"><span className="ult-button__icon" aria-hidden><Store size={16} /></span><span className="ult-button__label">{t.ctx('Open store', 'seller plan')}</span></a>
            : null}
          <Button size="sm" variant="ghost" leadingIcon={<Copy size={16} />} onClick={() => void copy()} aria-label={t('Copy list: {seller}', { seller: row.seller })} data-testid="sp-copy">{t.ctx('Copy list', 'seller plan')}</Button>
        </div>
      </header>
      <ul className="lf-ps__rows-list">
        {lots.map((l, i) => <LotRow key={`${l.group}:${l.lot ?? i}`} lot={l} info={index.get(l.group)} seller={row.seller} fmt={fmt} unit={unit} />)}
      </ul>
      {more > 0 && <button type="button" className="lf-ps__showmore" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="sp-more">{open ? t('Show fewer') : t('Show {kinds} more', { kinds: t.plural(more, 'kind') })}<ChevronDown size={16} aria-hidden /></button>}
    </section>
  );
}

export type SellerPlansBlockProps = {
  v: SellerPlansView; plan: Plan; currency: string;
  /** 구매 준비 서랍 열기 (누른 단추로 초점이 돌아온다) */
  onPrepare: (btn: HTMLButtonElement) => void;
  /** 계획 다시 계산 (실패 · 없음 상태의 단추) */
  onAgain: () => void; againBusy: boolean;
  /** 대체 부품 제안이 이 화면에 있는가 (경고의 "대체 부품 찾기") */
  hasSubstitutes: boolean;
};

export function SellerPlansBlock({ v, plan, currency, onPrepare, onAgain, againBusy, hasSubstitutes }: SellerPlansBlockProps) {
  const t = useT(); const router = useRouter(); const path = usePathname(); const nav = useNavigation();
  const [sel, setSel] = useState<PlanId>(v.recommended);
  const fmt = (n: number) => planMoney(n, currency, t.locale);
  const unit = (n: number) => (currency === 'KRW' || currency === 'JPY' ? planMoney(n, currency, t.locale) : unitMoney(n, currency, t.locale));
  const cards = cardsOf(v); const result = hasResult(v); const busy = isBusy(v.state);
  const cur = destParam(v.dest);
  const opts = [...new Set([...v.destinations, cur])];
  const country = v.dest ? countryName(t, v.dest) : countryName(t, 'other');
  const pending = nav.state === 'loading' ? new URLSearchParams(nav.location?.search ?? '').get('dest') : null;
  const card = cards.find((c) => c.id === sel) ?? cards[0];
  const rows = [...(v.rows[sel] ?? [])].sort((a, b) => subtotalOf(b) - subtotalOf(a) || (a.seller < b.seller ? -1 : 1));
  const index = partIndex(plan);
  const gap = result ? uncoveredOf(index, v.rows[sel] ?? []) : [];
  const uncoveredRef = useRef<HTMLHeadingElement>(null);
  const { toast } = useToast();
  const estimates = cards.some((c) => c.shipEstimated > 0 || c.feeEstimated || c.taxBasis === 'estimated' || c.taxBasis === 'estimated_origin');
  const taxNote = result && card ? taxNoteText(t, v.dest, card.taxNote, v.taxThresholds) : null;
  const onDest = (value: string) => { if (value !== cur) router.push(`${path}?dest=${encodeURIComponent(value)}`, { scroll: false }); };
  const seeGap = () => { const el = uncoveredRef.current; el?.scrollIntoView({ block: 'start', behavior: 'smooth' }); el?.focus({ preventScroll: true }); };
  const copyAll = async () => {
    const ok = await copyText(planXml(v.rows[sel] ?? []));
    if (ok) toast({ title: t('Copied the whole list'), description: t('Copied as a BrickLink Wanted List (XML).') });
    else toast({ title: t('Couldn’t copy. Allow clipboard access and try again.'), tone: 'danger' });
  };
  const prepare = (btn: HTMLButtonElement) => onPrepare(btn);

  return (
    <section className="lf-ps" aria-labelledby="sp-h" data-testid="seller-plans" data-state={v.state} data-loading={pending !== null || undefined} aria-busy={pending !== null || undefined}>
      <div className="lf-ps__head">
        <div className="lf-ps__ht">
          <h2 id="sp-h" className="lf-h2">{t('Compare 3 ways to buy')}</h2>
          <p className="lf-ps__cap">{t('Amounts add shipping and payment fees, and tax where we can estimate it.')}</p>
        </div>
        <label className="lf-ps__dest">
          <Globe size={16} aria-hidden /><span>{t.ctx('Ship to', 'seller plan')}</span>
          <NativeSelect value={cur} onChange={(e) => onDest(e.target.value)} aria-label={t('Shipping destination')} data-testid="sp-dest">
            {opts.map((o) => <option key={o} value={o}>{countryName(t, o)}</option>)}
          </NativeSelect>
        </label>
      </div>
      <p className="lf-sr" role="status" aria-live="polite">{pending !== null ? t('Recalculating for {country}…', { country: pending === 'other' ? countryName(t, 'other') : countryName(t, pending.toUpperCase()) }) : ''}</p>

      {busy && <ProgressLine v={v} country={country} />}

      {(busy || !result) && v.state !== 'off' && v.state !== 'failed' && v.state !== 'limit' && (
        <div className="lf-ps__plans" role="radiogroup" aria-label={t('Compare 3 ways to buy')} aria-disabled="true" data-testid="sp-skeleton">
          {(['cheapest', 'balanced', 'fewest'] as const).map((id) => (
            <div key={id} className="lf-ps__plan lf-ps__plan--skel" data-plan={id}>
              <span className="lf-ps__ph"><span className="lf-ps__dot" aria-hidden /><span className="lf-ps__name">{planName(t, id)}</span>{id === v.recommended && <Tag color="brand" dot={false}>{t.ctx('Recommended', 'seller plan')}</Tag>}</span>
              <span className="lf-ps__why">{planWhy(t, id)}</span>
              <span className="lf-ps__skel" style={{ width: 132, height: 32 }} aria-hidden /><span className="lf-ps__skel" style={{ width: 160, height: 14 }} aria-hidden /><span className="lf-ps__skel" style={{ height: 96 }} aria-hidden />
            </div>
          ))}
        </div>
      )}

      {v.state === 'off' && <Callout testid="sp-off" title={t('There is no seller comparison for this plan')} actions={<Button size="sm" variant="secondary" leadingIcon={<TrendingUp size={16} />} loading={againBusy} onClick={onAgain}>{t('Recalculate')}</Button>}>{t('You can still use the parts price below. Recalculate the plan to try the comparison again.')}</Callout>}
      {v.state === 'limit' && <Callout testid="sp-limit" title={t('Seller checks are paused for now')}>{t('You asked for many seller checks in a short time. Try again in a while. The parts price below still works.')}</Callout>}
      {v.state === 'failed' && <Callout testid="sp-failed" title={t('The seller comparison didn’t finish')} actions={<Button size="sm" variant="secondary" loading={againBusy} onClick={onAgain}>{t('Recalculate')}</Button>}>{t('Something went wrong while checking sellers. The parts price below still works.')}</Callout>}

      {result && card && (<>
        <div className="lf-ps__plans" role="radiogroup" aria-label={t('Compare 3 ways to buy')} data-testid="sp-cards">
          {cards.map((c) => <PlanCardView key={c.id} card={c} cards={cards} rec={v.recommended} selected={sel === c.id} onSelect={() => setSel(c.id)} fmt={fmt} ready name={planName(t, c.id)} why={planWhy(t, c.id)} same={v.balancedSameAsFewest && c.id === 'balanced' ? t('Same plan as Fewest sellers.') : v.balancedSameAsFewest && c.id === 'fewest' ? t('Same plan as Balanced.') : null} dest={v.dest} tt={t} />)}
        </div>
        {v.coverage.shipsUnchecked.sellers > 0 && <p className="lf-ps__note" data-testid="sp-ships-unchecked"><Info size={16} aria-hidden />{t('Couldn’t confirm that {sellers} ship to this destination. Check at the store before you buy.', { sellers: t.plural(v.coverage.shipsUnchecked.sellers, 'seller') })}</p>}
        {card.taxNote === 'not_included' && <p className="lf-ps__note" data-testid="sp-tax-none"><Info size={16} aria-hidden /><span><b>{t('Tax is not included for this country.')}</b> {t('Shipping and fees are worked out per seller. Check import tax before you pay.')}</span></p>}
        <Accordion className="lf-ps__basis" data-testid="sp-basis-box">
          <AccordionItem value="basis" headingLevel={3} title={<><span>{t('How these amounts are worked out')}</span>{estimates && <span className="lf-ps__bsum" data-testid="sp-basis-sum">{t('Includes estimates')}</span>}</>}>
            <p className="lf-ps__bn" data-testid="sp-ship-legend">{t('Shipping: Actual = quoted by the seller. Estimate = the seller does not publish a rate, so Lefa calculated it from a reference table.')}</p>
            {cards.some((c) => c.feeEstimated) && <p className="lf-ps__bn" data-testid="sp-fee-legend">{t('Payment fee: Estimate = worked out with an assumed payment method.')}</p>}
            {taxNote && <p className="lf-ps__bn" data-testid="sp-tax-note">{taxNote}</p>}
          </AccordionItem>
        </Accordion>
        {gap.length > 0 && (
          <Alert tone="warning" title={t('Parts not covered: {kinds}', { kinds: t.plural(gap.length, 'kind') })} data-testid="sp-uncovered"
            actions={<><Button size="sm" variant="secondary" onClick={seeGap}>{t('See these parts')}</Button>{hasSubstitutes && <a className="ult-button" data-variant="ghost" data-size="sm" href="#plan-substitutes"><span className="ult-button__label">{t('Find substitutes')}</span></a>}</>}>
            {t('No checked seller can send these, or they are out of stock. They are not in the amounts, which cover {covered}.', { covered: t.plural(Math.max(0, index.size - gap.length), 'kind') })}
          </Alert>
        )}

        {gap.length === 0 && v.state === 'partial' && <Callout testid="sp-partial" title={t('Some seller checks did not finish')}>{t('The amounts use the sellers that were checked in time. Recalculate later for a fuller comparison.')}</Callout>}

        <div className="lf-ps__grid">
          <div className="lf-ps__main">
            <div className="lf-ps__t"><h2 className="lf-h2">{t('Parts by seller')}</h2><span className="lf-caption" data-testid="sp-basis">{t('Based on the {plan} way', { plan: planName(t, sel) })}</span></div>
            {v.coverage.shipsExcluded.sellers > 0 && <p className="lf-caption" data-testid="sp-excluded">{t('Left out {sellers} that don’t ship to this destination.', { sellers: t.plural(v.coverage.shipsExcluded.sellers, 'seller') })}</p>}
            <div className="lf-ps__sellers" data-testid="sp-table" data-plan={sel}>
              {rows.map((r) => <SellerSection key={`${sel}:${r.seller}`} row={r} index={index} fmt={fmt} unit={unit} />)}
              {gap.length > 0 && (
                <section className="lf-ps__seller lf-ps__seller--none" aria-labelledby="sp-gap-h" data-testid="sp-gap">
                  <header className="lf-ps__sh"><div className="lf-ps__sid"><h3 id="sp-gap-h" ref={uncoveredRef} tabIndex={-1}>{t('Parts not covered')}</h3><span className="lf-caption">{t.plural(gap.length, 'part')}</span></div></header>
                  <ul className="lf-ps__rows-list">
                    {gap.map((g) => (
                      <li key={g.key} className="lf-ps__row lf-ps__row--none">
                        <span className="lf-ps__thumb" aria-hidden><Box size={20} /></span>
                        <span className="lf-ps__pn"><b>{g.name}</b><span className="lf-caption">{g.itemId} · {g.colourName}</span></span>
                        <span className="lf-ps__short">{t('Not covered: {n}', { n: t.num(g.short) })}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
          <aside className="lf-ps__sum" aria-label={t('Selected way')} data-testid="sp-summary">
            <span className="lf-caption">{t('Selected way · {plan}', { plan: planName(t, sel) })}</span>
            <b className="lf-ps__big" data-testid="sp-sum-total">{fmt(card.total)}</b>
            <span className="lf-caption">{`${t.plural(card.sellers, 'seller')} · ${t.plural(card.parcels, 'parcel')}`}</span>
            <Button size="lg" variant="primary" onClick={(e) => prepare(e.currentTarget)} data-testid="sp-prepare">{t('Prepare to buy on BrickLink')}</Button>
            <Button size="lg" variant="ghost" onClick={() => void copyAll()} data-testid="sp-copy-all">{t('Copy the whole list')}</Button>
            <p className="lf-caption">{t('Choosing shops and checking shipping happen on BrickLink.')}</p>
          </aside>
        </div>
        <div className="lf-ps__bar" data-testid="sp-bar">
          <div className="lf-ps__barn"><span className="lf-caption">{planName(t, sel)}</span><b data-testid="sp-bar-total">{fmt(card.total)}</b></div>
          <Button size="lg" variant="primary" onClick={(e) => prepare(e.currentTarget)} data-testid="sp-prepare-bar">{t('Prepare to buy on BrickLink')}</Button>
        </div>
      </>)}
    </section>
  );
}
