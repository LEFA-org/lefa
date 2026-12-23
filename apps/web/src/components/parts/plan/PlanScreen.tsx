import { ChevronDown, CircleAlert, CircleCheck, Download, ExternalLink, PackageCheck, RefreshCw, SlidersHorizontal, TrendingDown, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react';
import { cheapestStore } from '@/actions/store-link';
import Link from '@/components/Link';
import { StatusNote } from '@/components/parts/StatusNote';
import { Stock } from '@/components/plan/Stock';
import { SubstituteRow } from '@/components/plan/Substitutes';
import { planMoney as money, stamp } from '@/components/plan/format';
import { blPartHref } from '@/lib/bricklink';
import { useT, type T } from '@/lib/i18n';
import { Button, Switch } from '@/ui';
import type { Plan } from '@api/lib/parts/optimize';
import { STORE_LINK } from '@api/lib/parts/store-link-config';
import { blStoreHref, type RowCond } from '@api/lib/parts/store-link.logic';
import { amountOf, ownEffect, type Breakdown, type PlanMode, type PlanRow } from '@api/lib/parts/plan-view.logic';
import '@/styles/plan-d38.css';

// 구매 계획 (D38 S2): 왼쪽에 "살 부품" 표, 오른쪽에 따라오는 요약 하나(폰은 요약 + 카드 + 하단 고정 바).
// 표와 요약은 같은 plan을 읽는다 — 종 수 · 살 수량은 BrickLink 파일(내보내기)이 합치는 키와 같은 키로 센다 (plan-view.logic).

export type SummaryProps = {
  plan: Plan; mode: PlanMode; stockFailed: boolean; currency: string; breakdown: Breakdown | null; useMyParts: boolean; busy: boolean;
  onToggle: (on: boolean) => void; onExport: (btn: HTMLButtonElement) => void; onRetry: () => void;
  /** 이 화면에서 아직 해결하지 않은 종 수 (폰의 고정 바가 "확인할 N종 보기"를 먼저 보인다) */
  unresolved: number; onReview: () => void;
  /** 처음 보이는 절약 제안을 모두 적용하면 더 줄어드는 금액 (폰의 요약에만 한 줄로 — 데스크톱은 제안 위에 있다) */
  combined?: { n: number; saving: number } | null;
  /** 작품 전체 파일을 받을 수 있다 (작품에 이어진 목록). 재고를 못 읽은 상태에서는 그 파일만 내보낼 수 있다 */ canWhole: boolean;
};

export function PlanSummary(p: SummaryProps) {
  const t = useT(); const tot = p.plan.totals; const fmt = (n: number) => money(n, p.currency, t.locale);
  const [open, setOpen] = useState(false);
  const own = p.mode === 'own' || p.mode === 'none';
  const eff = ownEffect(p.plan, p.breakdown);
  const partial = tot.complete === false;
  // 금액: 이미 전부 보유 = 0원, 내 부품을 뺀 계획 = 예상 부품가, 작품 전체 = 전체 예상 부품가
  const amount = amountOf(p.plan, p.mode, { useMyParts: p.useMyParts });
  const wholeOnly = p.mode === 'whole';
  const priceLabel = wholeOnly ? t('Parts price for the whole work') : t('Parts price');
  const failed = p.stockFailed;
  return (
    <aside className="lf-pl__sum" aria-label={t('Summary')} data-mode={p.mode} data-failed={failed || undefined} data-testid="plan-summary">
      {failed && (
        <div className="lf-pl__fail" role="alert" data-testid="plan-stock-failed">
          <p><CircleAlert size={16} aria-hidden /><b>{t('Couldn’t check my parts')}</b></p>
          <p>{t('I couldn’t load your parts, so only the whole-work price is shown for now.')}</p>
        </div>
      )}
      {p.mode === 'none' ? (
        <div className="lf-pl__done">
          <p className="lf-pl__ttl"><CircleCheck size={20} aria-hidden /><b data-testid="plan-nothing">{t('No more purchase needed')}</b></p>
          <p className="lf-pl__cap">{t('You already have every part of this work.')}</p>
        </div>
      ) : own && (
        <div className="lf-pl__stat">
          <span className="lf-pl__lbl">{t('Parts I still need to buy')}</span>
          <b className="lf-pl__big" data-testid="plan-pieces">{t.plural(tot.buyPieces, 'piece')}</b>
        </div>
      )}
      <div className="lf-pl__stat">
        <span className="lf-pl__lbl">{priceLabel}</span>
        <span className="lf-pl__amt">
          <b className="lf-pl__big" data-testid="plan-total">{amount === null ? '—' : fmt(amount)}</b>
          {p.mode !== 'none' && <span className="lf-pl__ship">{t('Shipping not included')}</span>}
        </span>
        {partial && amount !== null && !(p.stockFailed && p.useMyParts && tot.ownedPieces > 0) && <span className="lf-pl__cap" data-testid="plan-partial">{t('{amount} confirmed so far', { amount: fmt(amount) })}. {(tot.shortPieces ?? 0) + (tot.unconfirmedPieces ?? 0) > 0 ? t('{n} of the pieces to buy are not priced yet. The total above leaves them out.', { n: t.num((tot.shortPieces ?? 0) + (tot.unconfirmedPieces ?? 0)) }) : t('{n} lines have no price yet. The total above leaves them out.', { n: t.num(tot.unpriced) })}</span>}
      </div>
      {p.combined && <p className="lf-pl__combo" data-testid="plan-combined">{t('Applying all {n} saves about {amount} more.', { n: t.num(p.combined.n), amount: fmt(p.combined.saving) })}</p>}
      {p.mode === 'own' && eff && <p className="lf-pl__eff" data-testid="plan-effect"><TrendingDown size={16} aria-hidden /><span>{t('Using {pieces} of my parts, it is {amount} less.', { pieces: t.plural(eff.pieces, 'piece'), amount: fmt(eff.amount) })}</span></p>}
      <hr className="lf-pl__hr" />
      <div className="lf-pl__own">
        <div className="lf-pl__ownt">
          <b id="pl-own">{t('Use my parts')}</b>
          <span className="lf-pl__cap">{failed ? t('Available after your parts are checked') : t('Whole work {total} − owned {owned}', { total: t.num(tot.pieces), owned: t.num(p.useMyParts ? tot.ownedPieces : 0) })}</span>
        </div>
        <Switch aria-labelledby="pl-own" checked={p.useMyParts && !failed} disabled={failed || p.busy} onChange={(e) => p.onToggle(e.currentTarget.checked)} data-testid="plan-use-mine" />
      </div>
      {p.mode === 'own' && p.breakdown && (
        <div className="lf-pl__why">
          <button type="button" className="lf-pl__whybtn" aria-expanded={open} aria-controls="pl-why" onClick={() => setOpen(!open)} data-testid="plan-why">{t('Why the amount changed')}<ChevronDown size={16} aria-hidden /></button>
          {open && <Why id="pl-why" b={p.breakdown} pieces={tot.ownedPieces} fmt={fmt} />}
        </div>
      )}
      {failed ? (<>
        <Button size="lg" variant="primary" leadingIcon={<RefreshCw size={16} />} onClick={p.onRetry} data-testid="plan-retry">{t('Try again')}</Button>
        {p.canWhole && <Button size="lg" variant="ghost" onClick={(e) => p.onExport(e.currentTarget)} data-testid="plan-export">{t('Export the whole work')}</Button>}
      </>) : p.mode === 'none' ? (
        <Link href="/library?tab=parts" className="ult-button lf-pl__go" data-variant="secondary" data-size="lg"><span className="ult-button__icon" aria-hidden><PackageCheck size={16} /></span><span className="ult-button__label">{t('See my parts')}</span></Link>
      ) : (
        <Button size="lg" variant="primary" leadingIcon={<Download size={16} />} onClick={(e) => p.onExport(e.currentTarget)} data-testid="plan-export">{t('Export purchase list')}</Button>
      )}
      <p className="lf-pl__cap">{p.mode === 'none' ? t('Turn off “Use my parts” to see the whole list.') : t('Choosing shops and checking shipping happen on BrickLink.')}</p>
    </aside>
  );
}

function Why({ id, b, pieces, fmt }: { id: string; b: Breakdown; pieces: number; fmt: (n: number) => string }) {
  const t = useT();
  const sgn = (n: number) => (n < 0 ? `−${fmt(-n)}` : n > 0 ? `+${fmt(n)}` : fmt(0));
  return (
    <div id={id} className="lf-pl__whybox" data-testid="plan-breakdown">
      <dl>
        <div><dt>{t('Whole work')}</dt><dd>{fmt(b.whole)}</dd></div>
        {/* 값이 0인 단계는 줄을 숨긴다 (맞지 않는 단계를 0으로 채워 보이지 않는다) */}
        {b.own !== 0 && <div><dt>{t('My parts · {pieces}', { pieces: t.plural(pieces, 'piece') })}</dt><dd data-tone={b.own < 0 ? 'good' : undefined}>{sgn(b.own)}</dd></div>}
        {b.changes !== 0 && <div><dt>{t('Changes you approved')}</dt><dd>{sgn(b.changes)}</dd></div>}
        {b.price !== 0 && <div><dt>{t('Price update')}</dt><dd>{sgn(b.price)}</dd></div>}
        <div className="lf-pl__sumrow"><dt>{t('Parts price')}</dt><dd data-testid="plan-breakdown-total">{fmt(b.total)}</dd></div>
      </dl>
      <p className="lf-pl__cap">{t('Same prices for every step, so each effect adds up to the difference.')}</p>
    </div>
  );
}

// ───────── 표

function CondCell({ r }: { r: PlanRow }) {
  const t = useT();
  const name = r.cond === 'N' ? t.ctx('New', 'condition') : r.cond === 'U' ? t('Used') : t.ctx('Any', 'condition');
  if (r.ownChoice) return <span className="lf-pl__chip" data-tone="own"><SlidersHorizontal size={12} aria-hidden />{t('{cond} · own choice', { cond: name })}</span>;
  return <span className="lf-pl__condtxt" data-cond={r.cond}>{name}</span>;
}

/** 상태: 색만이 아니라 아이콘 + 글자. 해결할 것이 있으면 칩이 먼저 눈에 띈다 */
function Flags({ r }: { r: PlanRow }) {
  const t = useT();
  const f: { text: string; tone: 'warning' | 'danger' }[] = [];
  if (r.check) f.push({ text: t('Check part number'), tone: 'warning' });
  if (r.unavailable) f.push({ text: t('Nobody is selling this right now'), tone: 'danger' });
  else if (r.short > 0) f.push({ text: t('Not enough stock'), tone: 'warning' });
  if (r.unconfirmed > 0) f.push({ text: t('No listing detail'), tone: 'warning' });
  if (r.noPrice && !r.unavailable && !r.short && !r.unconfirmed) f.push({ text: t('No price yet'), tone: 'warning' });
  return <>{f.map((x) => <span key={x.text} className="lf-pl__chip" data-tone={x.tone}><TriangleAlert size={12} aria-hidden />{x.text}</span>)}</>;
}

export type TableProps = {
  plan: Plan; rows: PlanRow[]; mode: PlanMode; currency: string; listId: string; rgb: Record<number, string>; listName: string;
  /** 처음부터 펴 둘 줄 (폰의 "확인할 N종 보기") */
  focusKey: string | null;
  /** 줄을 누르면 가장 싼 매장으로 (판매자 조회가 되는 환경만). 꺼지면 그 부품 · 색 판매 목록 링크 */
  storeLink: boolean;
};

export function PlanTable({ plan, rows, mode, currency, listId, rgb, focusKey, storeLink }: TableProps) {
  const t = useT(); const fmt = (n: number) => money(n, currency, t.locale);
  const [open, setOpen] = useState<string | null>(null);
  const whole = mode === 'whole';
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  // 줄을 누르면 그 줄 단가 기준에서 가장 싼 판매자의 매장으로 (누르는 순간에만 서버에 묻는다). 탭은 누른 순간 먼저 열어 팝업 차단을 피하고, 응답이 오면 주소를 바꾼다.
  // 못 찾았거나 늦거나 실패하면 그 부품 · 색의 판매 목록(blPartHref)으로 간다. storeLink가 꺼져 있으면(운영: 실제 BrickLink에는 판매자 목록 API가 없다) 이 동작 없이 순수 링크다.
  // 찾는 중인 줄은 줄마다 따로 센다 (다른 줄을 누르면 그 줄도 같이 처리한다)
  const [finding, setFinding] = useState<ReadonlySet<string>>(new Set());
  const mark = (key: string, on: boolean) => setFinding((cur) => { if (cur.has(key) === on) return cur; const n = new Set(cur); if (on) n.add(key); else n.delete(key); return n; });
  const openStore = (e: MouseEvent<HTMLAnchorElement>, r: PlanRow) => {
    if (!storeLink || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // 새 탭 · 창으로 열기 등은 기본 동작(판매 목록)
    e.preventDefault();
    if (finding.has(r.key)) return; // 같은 줄을 또 누르면 이미 찾는 중
    const fallback = blPartHref(r.itemId, r.blColor);
    const w = window.open('about:blank', '_blank');
    if (!w) { window.location.assign(fallback); return; } // 막혔으면 이 탭에서
    try { w.opener = null; } catch { /* 이미 끊김 */ }
    mark(r.key, true);
    const wait = new Promise<null>((ok) => setTimeout(() => ok(null), STORE_LINK.waitMs));
    Promise.race([cheapestStore(listId, r.itemId, r.blColor!, r.cond as RowCond), wait])
      .then((res) => (res && res.store ? blStoreHref(res.store, res.lot) : null), () => null)
      .then((href) => { try { if (!w.closed) w.location.href = href ?? fallback; } catch { /* 닫힘 */ } })
      .finally(() => mark(r.key, false));
  };
  // "확인할 N종 보기": 해결할 첫 줄로 가서 펴고 초점을 둔다
  useEffect(() => {
    if (!focusKey) return;
    setOpen(focusKey);
    requestAnimationFrame(() => { const el = rowRefs.current.get(focusKey); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector<HTMLButtonElement>('.lf-pl__tog')?.focus({ preventScroll: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);
  if (!rows.length) return null;
  const qtyHead = whole ? t.ctx('Qty', 'parts table') : t('To buy');
  return (
    <>
      <p className="lf-sr" role="status" aria-live="polite" data-testid="plan-finding">{finding.size ? t('Finding the cheapest store…') : ''}</p>
      <div className="lf-pl__scroll">
        <table className="lf-pl__table" aria-label={t('Parts to buy')} data-testid="plan-table">
          <thead><tr>
            <th scope="col">{t('Part')}</th><th scope="col">{t.ctx('Colour', 'parts table')}</th><th scope="col" className="lf-pl__num">{qtyHead}</th><th scope="col" className="lf-pl__num">{t('Unit price')}</th><th scope="col" className="lf-pl__num">{t.ctx('Subtotal', 'parts table')}</th><th scope="col">{t('Status')}</th><th scope="col"><span className="lf-sr">{t('Details')}</span></th>
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open === r.key; const line = plan.lines[r.lineIndex]!; const buys = r.buyIndexes.map((i) => line.buys[i]!);
              return (
                <Fragment key={r.key}>
                  <tr ref={(el) => { if (el) rowRefs.current.set(r.key, el); else rowRefs.current.delete(r.key); }} data-open={isOpen || undefined} data-unresolved={r.unresolved || undefined} data-finding={finding.has(r.key) || undefined} data-testid="plan-row">
                    <td className="lf-pl__partc"><div className="lf-pl__part"><span className="lf-swatch lf-swatch--sm" style={{ background: r.color !== null ? rgb[r.color] ?? 'transparent' : 'transparent' }} aria-hidden /><span className="lf-pl__pn">{r.linkable
                      ? <a className="lf-pl__name lf-pl__ext" href={blPartHref(r.itemId, r.blColor)} target="_blank" rel="noopener noreferrer" onClick={storeLink ? (e) => openStore(e, r) : undefined} aria-busy={finding.has(r.key) || undefined} aria-label={storeLink ? t('{name}: cheapest store on BrickLink (opens in a new tab)', { name: r.name }) : t('{name} on BrickLink (opens in a new tab)', { name: r.name })} data-testid="plan-bl">{r.name}<ExternalLink size={12} aria-hidden /></a>
                      : <span className="lf-pl__name">{r.name}</span>}<span><span className="lf-pl__id">{r.itemId}</span><span className="lf-pl__colm"> · {r.colourName}</span></span></span></div></td>
                    <td className="lf-pl__col" data-label={t.ctx('Colour', 'parts table')}>{r.colourName}</td>
                    <td className="lf-pl__num lf-pl__qty" data-label={qtyHead}>×{t.num(r.qty)}</td>
                    <td className="lf-pl__num lf-pl__each" data-label={t('Unit price')}>{r.unit !== null ? fmt(r.unit) : '—'}</td>
                    <td className="lf-pl__num lf-pl__sub" data-label={t.ctx('Subtotal', 'parts table')}>{r.subtotal !== null ? fmt(r.subtotal) : '—'}</td>
                    <td className="lf-pl__stc"><div className="lf-pl__st"><CondCell r={r} /><Flags r={r} /></div></td>
                    <td className="lf-pl__t"><button type="button" className="lf-pl__tog" aria-expanded={isOpen} aria-controls={`pl-d-${r.key.replace(/[^a-z0-9]/gi, '_')}`} aria-label={`${isOpen ? t('Hide details for {name}', { name: r.name }) : t('Show details for {name}', { name: r.name })}`} onClick={() => setOpen(isOpen ? null : r.key)}><ChevronDown size={16} aria-hidden /></button></td>
                  </tr>
                  {isOpen && (
                    <tr className="lf-pl__detail" id={`pl-d-${r.key.replace(/[^a-z0-9]/gi, '_')}`}>
                      <td colSpan={7}><Detail r={r} line={line} buys={buys} plan={plan} listId={listId} rgb={rgb} fmt={fmt} whole={whole} t={t} /></td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Detail({ r, line, buys, plan, listId, rgb, fmt, whole, t }: { r: PlanRow; line: Plan['lines'][number]; buys: Plan['lines'][number]['buys']; plan: Plan; listId: string; rgb: Record<number, string>; fmt: (n: number) => string; whole: boolean; t: T }) {
  const cond = r.cond === 'N' ? t.ctx('New', 'condition') : r.cond === 'U' ? t('Used') : t.ctx('Any', 'condition');
  return (
    <div className="lf-pl__dw">
      <dl className="lf-pl__nums" data-testid="plan-detail-nums">
        <div><dt>{t.ctx('Whole work', 'stat')}</dt><dd>{t.plural(r.need, 'piece')}</dd></div>
        {!whole && <div><dt>{t('Owned')}</dt><dd>{r.owned > 0 ? `−${t.plural(r.owned, 'piece')}` : t.plural(0, 'piece')}</dd></div>}
        <div><dt>{whole ? t.ctx('Qty', 'parts table') : t('To buy')}</dt><dd>{t.plural(whole ? r.need : r.buy, 'piece')}</dd></div>
      </dl>
      {!whole && r.owned > 0 && <p className="lf-pl__cap">{t('Took {owned} from my parts. Still {buy} to buy as {cond}.', { owned: t.num(r.owned), buy: t.num(r.buy), cond })}</p>}
      {line.check && <p className="lf-pl__cap" data-testid="plan-check-note">{line.check}</p>}
      {!whole && r.short > 0 && <StatusNote kind="short" compact facts={{ need: r.qty, have: r.qty - r.short }} />}
      {!whole && r.unconfirmed > 0 && <StatusNote kind="nodetail" compact facts={{}} />}
      {!whole && buys.map((b, i) => (
        <div key={i} className="lf-pl__buy">
          <div className="lf-pl__buyh"><b>{b.hidden ? t.ctx('Hidden', 'plan') : t('Shows')} · ×{t.num(b.qty)}</b>{b.maxPrice !== null && <span className="lf-pl__cap">{t('Max {amount}', { amount: fmt(b.maxPrice) })}</span>}</div>
          <Stock b={b} />
          {b.reasons.length > 0 && <p className="lf-pl__cap">{b.reasons.map((x) => t(x.text)).join(' · ')}</p>}
          {b.alts.length > 0 && <SubstituteRow listId={listId} l={line} b={b} rgb={rgb} fmt={fmt} />}
        </div>
      ))}
      {plan.lines[r.lineIndex]!.hidden > 0 && !whole && <p className="lf-pl__cap">{t('{pieces} can’t be seen from outside the model.', { pieces: t.plural(plan.lines[r.lineIndex]!.hidden, 'piece') })}</p>}
    </div>
  );
}

/** 폰: 하단 고정 바 — 금액과 지금 필요한 동작 하나 (확인할 N종 보기 → 구매 목록 내보내기) */
export function PlanBar({ amount, currency, unresolved, reviewed, onReview, onExport, mode, failed, onRetry }: { amount: number | null; currency: string; unresolved: number; reviewed: boolean; onReview: () => void; onExport: (btn: HTMLButtonElement) => void; mode: PlanMode; failed: boolean; onRetry: () => void }) {
  const t = useT();
  const review = unresolved > 0 && !reviewed && !failed;
  if (failed) return null; // 재고 확인 실패: 요약의 "다시 시도"가 주 동작이다
  return (
    <div className="lf-pl__bar" data-testid="plan-bar">
      <div className="lf-pl__barn"><span className="lf-pl__cap">{t('Parts price · shipping not included')}</span><b>{amount === null ? '—' : money(amount, currency, t.locale)}</b></div>
      {failed ? <Button size="lg" variant="primary" onClick={onRetry}>{t('Try again')}</Button>
        : mode === 'none' ? <Link href="/library?tab=parts" className="ult-button" data-variant="secondary" data-size="lg"><span className="ult-button__label">{t('See my parts')}</span></Link>
        : review ? <Button size="lg" variant="primary" onClick={onReview} data-testid="plan-review">{t('See {n} kinds to check', { n: t.num(unresolved) })}</Button>
        : <Button size="lg" variant="primary" onClick={(e) => onExport(e.currentTarget)} data-testid="plan-export-bar">{t('Export purchase list')}</Button>}
    </div>
  );
}

