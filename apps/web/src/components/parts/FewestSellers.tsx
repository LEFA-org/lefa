import { ChevronRight, Download, Info, Store, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { IconButton } from '@/ui';
import { useT } from '@/lib/i18n';
import { fewestFileHref, showRareFile, type FewestChoice } from '@api/lib/parts/fewest-sellers-config';
import '@/styles/parts-fewest.css';

// Parts 탭 "BrickLink에서 구매 준비" (D34 · PRD S4): 가격 띠 아래 한 줄 카드 + 옆 서랍(폰 · 좁은 화면은 아래에서 올라오는 시트).
// 레파는 판매자 수와 합계를 계산하지 않는다. BrickLink Wanted List(XML)를 넘기고, BrickLink의 전체 구매(Buy All)가 가게를 고르게 한다.
// 파일은 기존 내보내기 경로(/api/projects/:id/missing?all=1&format=bricklink&what=need|all|needrare+needcommon)가 만든다 — 부품 번호 · 색 · 수량(· 새것/중고)만 들어가고 가격 칸은 없다.
// 고르는 것: 내 구매 목록(기본, 내 부품을 뺀 수량) · 작품 전체 · 구하기 어려운 부품 먼저(내 구매 목록을 두 파일로). 받기 전에 줄 수 · 개수를 보여 주고, 확인한 항목만 내보내면 뺀 것을 알려 준다.
// 서랍 열림은 주소에 담지 않는 화면 상태다 (PartsEditor의 useState).
//
// TBD(BrickLink 약관·화면 확인 뒤 확정): 아래 3단계 문구의 BrickLink 화면 이름("Wanted List에 올리기", "Buy", "전체 구매")은 실제 화면을 직접 확인한 것이 아니다.
// 3단계가 Buy All이 가게를 어떻게 줄이는지 얼마나 설명할지(설명 수위)도 미정이다.

const SHEET = '(max-width: 1100px)';
const subscribe = (on: () => void) => { const m = window.matchMedia(SHEET); m.addEventListener('change', on); return () => m.removeEventListener('change', on); };
/** 서랍이 시트(아래에서 올라오는 창)로 뜨는 폭인가 — 이때만 뒤를 가리고 초점을 가둔다 */
const useSheet = () => useSyncExternalStore(subscribe, () => window.matchMedia(SHEET).matches, () => false);

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const visible = (el: HTMLElement) => el.getClientRects().length > 0;

/** 카드 한 줄 전체가 누르는 칸 (폰은 오른쪽 화살표). 열려 있으면 주황 윤곽. 닫는 글자는 따로 두지 않는다 — 닫는 곳은 서랍 안 X · Esc · 이 카드를 다시 누르기 */
export function FewestCard({ open, onToggle, btnRef }: { open: boolean; onToggle: () => void; btnRef: RefObject<HTMLButtonElement | null> }) {
  const t = useT();
  return (
    <button ref={btnRef} type="button" className="lf-fs__card" data-open={open || undefined} aria-expanded={open} aria-controls="fs-drawer" data-testid="fewest-card" onClick={onToggle}>
      <span className="lf-fs__icon" aria-hidden><Store size={20} /></span>
      <span className="lf-fs__text">
        <b>{t('Prepare to buy on BrickLink')}</b>
        <span>{t('Choosing shops and checking shipping happen on BrickLink.')}</span>
      </span>
      <span className="lf-fs__cta" aria-hidden>{t('Show me how')}</span>
      <ChevronRight size={20} className="lf-fs__go" aria-hidden />
    </button>
  );
}

const DRAG_CLOSE = 80;

type Summary = { file: { items: number; qty: number }; excluded: { part: string; colour: string; qty: number; why: string }[]; files: { all: { items: number; qty: number }; rare: { items: number; qty: number }; common: { items: number; qty: number } }; splitMatches: boolean };

export function FewestDrawer({ projectId, revisionId, rare, unconfirmed, onClose, returnTo }: { projectId: string; revisionId: string; rare: number; unconfirmed: number; onClose: () => void; returnTo: RefObject<HTMLButtonElement | null> }) {
  const t = useT(); const sheet = useSheet();
  const [choice, setChoice] = useState<FewestChoice>('need'); const [checkedOnly, setCheckedOnly] = useState(false);
  const opts = { checkedOnly };
  const root = useRef<HTMLElement>(null); const closeBtn = useRef<HTMLButtonElement>(null); const close = useRef(onClose); close.current = onClose;
  const file = (what: Parameters<typeof fewestFileHref>[2]) => fewestFileHref(projectId, revisionId, what, opts);
  // 받기 전 대조: 고른 파일의 줄 수 · 개수와 뺀 줄. 파일과 같은 길로 센다
  const [sum, setSum] = useState<Summary | null | 'failed'>(null);
  const key = `${choice}:${checkedOnly}`;
  useEffect(() => {
    setSum(null); const ac = new AbortController();
    fetch(fewestFileHref(projectId, revisionId, choice === 'rare' ? 'needrare' : choice, { checkedOnly, summary: true }), { signal: ac.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => setSum(j as Summary)).catch((e: Error) => { if (e.name !== 'AbortError') setSum('failed'); });
    return () => ac.abort();
  }, [projectId, revisionId, choice, checkedOnly]);
  const counts = (c: { items: number; qty: number }) => t('{lines} lines · {pieces}', { lines: t.num(c.items), pieces: t.plural(c.qty, 'piece') });
  const s = sum && sum !== 'failed' ? sum : null;
  const rareN = s?.files.rare.items ?? rare;

  // 열면 초점이 서랍 안으로, 닫으면 한 줄 카드로 돌아온다
  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true });
    const back = returnTo.current;
    return () => { back?.focus({ preventScroll: true }); };
  }, [returnTo]);
  // 시트일 때는 뒤 화면을 굴리지 않는다
  useEffect(() => {
    if (!sheet) return;
    const html = document.documentElement; const was = html.style.overflow; html.style.overflow = 'hidden';
    return () => { html.style.overflow = was; };
  }, [sheet]);
  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close.current(); return; }
    if (e.key !== 'Tab' || !sheet || !root.current) return;
    const all = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
    if (!all.length) return;
    const first = all[0]!; const last = all[all.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // 시트 손잡이: 누르면 닫히고, 아래로 끌어도 닫힌다
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onDown = (e: RPointerEvent<HTMLButtonElement>) => { drag.current = { y: e.clientY, dy: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: RPointerEvent<HTMLButtonElement>) => { const d = drag.current; if (!d || !root.current) return; d.dy = Math.max(0, e.clientY - d.y); root.current.style.transform = d.dy ? `translateY(${d.dy}px)` : ''; };
  const onUp = () => { const d = drag.current; drag.current = null; if (!d || !root.current) return; root.current.style.transform = ''; if (d.dy > DRAG_CLOSE) close.current(); };

  const steps = [
    t('Download the Wanted List file below.'), // TBD: BrickLink 화면 이름은 확정 아님
    t('Upload it to your BrickLink Wanted List.'), // TBD
    t('In Buy, choose to buy everything, pick the shops, and compare the number of shops and the total.'), // TBD (설명 수위)
  ];
  return (
    <>
      <div className="lf-fs__scrim" aria-hidden onClick={onClose} />
      <section ref={root} id="fs-drawer" className="lf-fs__drawer" role={sheet ? 'dialog' : 'region'} aria-modal={sheet || undefined} aria-labelledby="fs-title" data-testid="fewest-drawer" onKeyDown={onKeyDown}>
        <button type="button" className="lf-fs__handle" aria-label={t('Close')} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={() => { if (!drag.current) onClose(); }}><span aria-hidden /></button>
        <header className="lf-fs__head">
          <h2 id="fs-title">{t('Prepare to buy on BrickLink')}</h2>
          <IconButton ref={closeBtn} variant="ghost" size="md" aria-label={t('Close')} icon={<X size={20} />} onClick={onClose} data-testid="fewest-close" />
        </header>
        <div className="lf-fs__body">
          <p className="lf-fs__intro">{t('Lefa can’t get sellers’ details from BrickLink, so it can’t work out the number of shops for you. BrickLink’s Wanted List can gather an order into a few shops, though.')}</p>
          <ol className="lf-fs__steps">{steps.map((s, i) => <li key={i}><span className="lf-fs__n" aria-hidden>{i + 1}</span><span>{s}</span></li>)}</ol>
          <hr className="lf-fs__hr" />
          <fieldset className="lf-fs__choices">
            <legend>{t('What to put in the file')}</legend>
            {([['need', t('My purchase list'), t('What you still need after your own parts, with the new or used choices from Studio.'), false], ['all', t('Whole work'), t('Every part of the work. Your own parts are not subtracted.'), false],
              ['rare', t('Hard-to-find parts first'), t('Your purchase list in two files: the hard-to-find parts, and the rest.'), !showRareFile(rareN)]] as const).map(([v, label, sub, off]) => (
              <label key={v} className="lf-fs__choice" data-on={choice === v || undefined} data-disabled={off || undefined}>
                <input type="radio" name="fs-what" value={v} checked={choice === v} disabled={off} onChange={() => setChoice(v)} data-testid={`fewest-choice-${v}`} />
                <span><b>{label}</b><span>{sub}</span></span>
              </label>
            ))}
          </fieldset>
          {unconfirmed > 0 && choice !== 'all' && (
            <label className="lf-fs__check">
              <input type="checkbox" checked={checkedOnly} onChange={(e) => setCheckedOnly(e.target.checked)} data-testid="fewest-checked-only" />
              <span><b>{t('Export checked lines only')}</b><span>{t('{n} lines aren’t confirmed yet. Fix them in the table, or leave them out of this file.', { n: t.num(unconfirmed) })}</span></span>
            </label>
          )}
          <p className="lf-fs__count" role="status" aria-live="polite" data-testid="fewest-count">
            {sum === 'failed' ? '' : s ? (choice === 'rare' ? `${counts(s.files.rare)} + ${counts(s.files.common)}` : counts(choice === 'all' ? s.files.all : s.file)) : t('Counting…')}
            {s && s.excluded.length > 0 && <span>{t('{n} lines ({pieces}) are left out of this file and listed at its end.', { n: t.num(s.excluded.length), pieces: t.plural(s.excluded.reduce((n, x) => n + x.qty, 0), 'piece') })}</span>}
          </p>
          <div className="lf-fs__file" key={key}>
            {choice === 'rare' ? (<>
              <a className="ult-button lf-fs__dl" data-variant="primary" data-size="lg" href={file('needrare')} download data-testid="fewest-rare">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get the hard-to-find parts (XML)')}</span>
              </a>
              <a className="ult-button lf-fs__dl" data-variant="secondary" data-size="lg" href={file('needcommon')} download data-testid="fewest-rest">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get the rest (XML)')}</span>
              </a>
              <span className="lf-fs__note">{t('Together the two files make your purchase list. Importing them with the whole-work file doubles the quantities.')}</span>
              <span className="lf-fs__note">{t('Fill the hard-to-find lines first, and the rest is easier to gather in a few shops.')}</span>
            </>) : (<>
              <a className="ult-button lf-fs__dl" data-variant="primary" data-size="lg" href={file(choice)} download data-testid="fewest-xml">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get the Wanted List (XML)')}</span>
              </a>
              <span className="lf-fs__note">{t('The file has part numbers, colours and quantities only.')}</span>
            </>)}
          </div>
          <hr className="lf-fs__hr" />
          <p className="lf-fs__legal"><Info size={16} aria-hidden /><span>{t('Lefa doesn’t sell parts. You pay on BrickLink yourself.')}</span></p>
        </div>
      </section>
    </>
  );
}
