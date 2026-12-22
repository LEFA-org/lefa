import { Calculator, ChevronDown, CircleAlert, Info, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type KeyboardEvent as RKeyboardEvent } from 'react';
import { setAllPartConditions, setWorkPriceBasis } from '@/actions/part-checks';
import { IconButton } from '@/ui';
import { useT } from '@/lib/i18n';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { PRICE_BASES, PRICE_BASIS, type PriceBasis } from '@api/lib/parts/estimate-basis-config';
import type { PartCondition } from '@lefa/db';
import '@/styles/parts-price.css';

// Parts 탭 가격 요약 안의 "{기준} · {상태} · 개별 설정 N종" 칩 (D37 A안 → D38: 요약 안으로). 누르면 팝오버(760px 이하는 아래에서 올라오는 시트)가 열리고
// 안에 "가격 기준 ⓘ [수량 기준 부품가 | 평균]"와 "상태 [새것 | 새것과 중고 포함]" 라디오가 있다 — 적용 버튼 없이 바로 반영된다.
// 기준은 주소(?basis=lowest)에 담아 서버가 그 기준으로 다시 계산하고(#281 호환), 상태는 작품에 저장한다(setAllPartConditions).
// 기본값(수량 기준 부품가 · 새것)에서 벗어나면 버튼 모서리에 주황 점 — 색만으로 전하지 않도록 버튼 글자에 기준 · 상태가 함께 보인다.

const NARROW = '(max-width: 760px)';
const subscribe = (on: () => void) => { const m = window.matchMedia(NARROW); m.addEventListener('change', on); return () => m.removeEventListener('change', on); };
const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches, () => false);
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const visible = (el: HTMLElement) => el.getClientRects().length > 0;

export type BulkAsk = { cond: PartCondition; picked: number };

export function PriceMenu({ projectId, basis, cond, picked, onBulk, onLookup }: {
  projectId: string; basis: PriceBasis; cond: PartCondition; picked: number;
  /** 전체 상태를 바꿨는데 줄마다 따로 고른 것이 있다 — 화면이 "전부 바꾸기 / 내가 고른 건 두기"를 묻는다 */
  onBulk: (a: BulkAsk | null) => void;
  /** 중고 시세를 물은 결과 안내 (못 물었을 때 한 줄) */
  onLookup: (note: string | null) => void;
}) {
  const t = useT(); const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  const narrow = useNarrow(); const uid = useId();
  const [open, setOpen] = useState(false); const [help, setHelp] = useState(false);
  const [pending, start] = useTransition(); const [local, setLocal] = useState<PartCondition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const btn = useRef<HTMLButtonElement>(null); const root = useRef<HTMLDivElement>(null); const wrap = useRef<HTMLDivElement>(null);
  const state = local ?? cond;
  useEffect(() => { if (local && cond === local) setLocal(null); }, [cond, local]);

  const close = () => { setOpen(false); setHelp(false); };
  // 열면 초점이 지금 고른 가격 기준으로, 닫으면 버튼으로 돌아온다
  useEffect(() => {
    if (!open) return;
    const back = btn.current;
    root.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus({ preventScroll: true });
    return () => { back?.focus({ preventScroll: true }); };
  }, [open]);
  // 팝오버 밖을 누르면 닫는다 (시트는 뒤 화면 덮개가 대신한다)
  useEffect(() => {
    if (!open || narrow) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) { setOpen(false); setHelp(false); } };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open, narrow]);
  // 시트일 때는 뒤 화면을 굴리지 않는다
  useEffect(() => {
    if (!open || !narrow) return;
    const html = document.documentElement; const was = html.style.overflow; html.style.overflow = 'hidden';
    return () => { html.style.overflow = was; };
  }, [open, narrow]);

  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab' || !narrow || !root.current) return;
    const all = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
    if (!all.length) return;
    const first = all[0]!; const last = all[all.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // 고른 기준은 작품에 저장한다 (구매 계획이 만들 때 이것을 복사한다). 주소는 그대로 기준을 담는다 (#281 호환): 저장이 끝난 뒤에 바꾼다
  const pickBasis = (b: PriceBasis) => {
    if (b === basis) return;
    setError(null);
    start(async () => {
      let r: Awaited<ReturnType<typeof setWorkPriceBasis>>;
      try { r = await setWorkPriceBasis(projectId, b); } catch { r = { error: 'Couldn’t calculate the prices. Try again.' }; }
      if (r?.error) { setError(r.error); return; }
      const q = new URLSearchParams(sp); if (b === PRICE_BASIS.default) q.delete(PRICE_BASIS.param); else q.set(PRICE_BASIS.param, b);
      router.replace(`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
    });
  };
  const pickState = (c: PartCondition) => {
    if (c === state) return;
    setLocal(c); setError(null); onBulk(null); onLookup(null);
    start(async () => {
      let r: Awaited<ReturnType<typeof setAllPartConditions>>;
      try { r = await setAllPartConditions(projectId, c); } catch { r = { error: 'Couldn’t calculate the prices. Try again.' }; }
      if (r?.error) { setLocal(null); setError(r.error); return; }
      const why = r?.lookup?.reason;
      if (why === 'rate') onLookup('You calculated this a moment ago. Try again in a while.');
      else if (why) onLookup('Couldn’t look up the used prices right now. Those lines are priced from new listings for now.');
      if (r?.picked) { onBulk({ cond: c, picked: r.picked }); close(); } // 묻는 줄이 팝오버에 가리지 않게 닫는다 (D37 A4)
      router.refresh();
    });
  };

  const changed = basis !== PRICE_BASIS.default || state !== 'new';
  const basisName = (b: PriceBasis) => t(b === 'average' ? 'Average' : 'Parts price by quantity');
  const stateName = (c: PartCondition) => (c === 'used' ? t('New and used') : t.ctx('New', 'condition')); // 저장값 'used' = 새것과 중고 포함 (싼 매물부터)
  const panel = (
    <div ref={root} id={`${uid}-panel`} className="lf-pp__pop" role="dialog" aria-modal={narrow || undefined} aria-label={t('Pricing')} data-sheet={narrow || undefined} data-testid="price-menu-panel" onKeyDown={onKeyDown}>
      {narrow && <span className="lf-pp__grip" aria-hidden />}
      {narrow && <header className="lf-pp__pophead"><h2>{t('Pricing')}</h2><IconButton variant="ghost" size="md" aria-label={t('Close')} icon={<X size={20} />} onClick={close} /></header>}
      <fieldset className="lf-pp__group">
        <legend className="lf-pp__legend"><span>{t('Price basis')}</span>
          <IconButton variant="ghost" size="sm" aria-label={t('About the price basis')} aria-expanded={help} aria-controls={`${uid}-help`} icon={<Info size={16} />} onClick={() => setHelp((h) => !h)} data-testid="price-basis-help" />
        </legend>
        <div className="lf-pp__opts">
          {PRICE_BASES.map((b) => (
            <label key={b} className="lf-pp__opt" data-on={basis === b || undefined}>
              <input type="radio" name={`${uid}-basis`} value={b} checked={basis === b} onChange={() => pickBasis(b)} />
              <span className="lf-pp__radio" aria-hidden /><span>{basisName(b)}</span>
            </label>
          ))}
        </div>
        {help && (
          // 수량 기준 부품가(URL 값은 lowest)는 레파가 조회한 매물을 싼 것부터 채워 계산한 값이다. TBD: BrickLink 가격 가이드의 정의와 맞는지는 확인 전이다
          <div id={`${uid}-help`} className="lf-pp__help" role="note" data-testid="price-basis-note">
            <p><b>{basisName('average')}</b><span>{t('The average price of all the listings right now, weighted by quantity. Shown as an estimate based on the average.')}</span></p>
            <p><b>{basisName('lowest')}</b><span>{t('Fills the quantity you need from the cheapest listings found, lowest unit price first. Shipping and each shop’s order conditions aren’t included.')}</span></p>
          </div>
        )}
      </fieldset>
      <hr className="lf-pp__hr" />
      <fieldset className="lf-pp__group" disabled={pending}>
        <legend className="lf-pp__legend"><span>{t('Condition')}</span></legend>
        <div className="lf-pp__opts">
          {(['new', 'used'] as const).map((c) => (
            <label key={c} className="lf-pp__opt" data-on={state === c || undefined}>
              <input type="radio" name={`${uid}-state`} value={c} checked={state === c} onChange={() => pickState(c)} />
              <span className="lf-pp__radio" aria-hidden /><span>{stateName(c)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {pending && <p className="lf-pp__hint" role="status">{t('Looking up used prices…')}</p>}
      {error && <p className="lf-pp__hint" role="alert" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(error)}</p>}
      {picked > 0 && <p className="lf-pp__hint" data-testid="price-picked">{t('Lines you picked yourself: {n}', { n: t.num(picked) })}</p>}
    </div>
  );

  return (
    <div ref={wrap} className="lf-pp__menu">
      <button ref={btn} type="button" className="lf-pp__trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={`${uid}-panel`} data-changed={changed || undefined} data-testid="price-menu" onClick={() => (open ? close() : setOpen(true))}>
        <Calculator size={16} aria-hidden />
        <span className="lf-pp__triggertext">{[basisName(basis), stateName(state), picked > 0 && t('{n} custom', { n: t.num(picked) })].filter(Boolean).join(' · ')}</span>
        <ChevronDown size={16} aria-hidden className="lf-pp__triggerchev" />
        {changed && <span className="lf-pp__dot" aria-hidden />}
      </button>
      {open && (narrow ? <><div className="lf-pp__scrim" aria-hidden onClick={close} />{panel}</> : panel)}
    </div>
  );
}
