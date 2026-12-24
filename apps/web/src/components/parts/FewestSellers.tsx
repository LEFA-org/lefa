import { ChevronDown, CircleAlert, CircleCheck, Download, Info, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { IconButton } from '@/ui';
import { useT } from '@/lib/i18n';
import { fewestFileHref, planFileHref, showRareFile, type FewestChoice } from '@api/lib/parts/fewest-sellers-config';
import '@/styles/parts-fewest.css';

// "BrickLink에서 구매 준비" (D38 S4 · PRD S4): 구매 계획의 주 버튼 "구매 목록 내보내기"가 여는 오른쪽 서랍(폰은 아래에서 올라오는 시트).
// 이 서랍은 판매자 수와 합계를 계산하지 않는다. BrickLink Wanted List(XML)를 넘기고, 상점 선택과 배송비 확인은 BrickLink에서 한다.
// (구매 계획 화면의 3가지 비교(플래그 SELLER_PLANS)는 판매자 조회로 합계를 계산해 따로 보여 준다 — 서랍의 파일은 그대로이고, LEFA는 사거나 팔지 않는다.)
// 파일은 내보내기 경로가 만든다 — 구매 계획이 원본(/api/wanted/:id/plan.xml?which=all|rare|rest), "작품 전체"만 작품 부품 목록(/api/projects/:id/missing?what=all).
// 부품 번호 · 색 · 수량(· 새것/중고)만 들어가고 가격 칸은 없다.
// 고르는 것: 내 구매 목록(기본, 내 부품을 뺀 수량) · 작품 전체 · 구하기 어려운 부품 먼저(내 구매 목록을 두 파일로).
// 받기 전에 품목 수 · 총수량이 구매 계획의 값과 같은지 대조하고, 번호 · 색을 확인하지 않은 줄은 직접 "확인한 항목만 내보내기"를 고른 때만 뺀다 — 뺀 품목 · 수량은 받기 전후에 보이고 파일 끝 메모에도 남는다.
// 서랍 열림은 주소에 담지 않는 화면 상태다.
//
// TBD(BrickLink 약관 · 화면 확인 뒤 확정): "BrickLink에서 파일 쓰는 방법" 3단계 문구의 BrickLink 화면 이름("Wanted List에 올리기", "Buy", "전체 구매")은 실제 화면을 직접 확인한 것이 아니다.
// 3단계가 Buy All이 가게를 어떻게 줄이는지 얼마나 설명할지(설명 수위)도 미정이다.

const SHEET = '(max-width: 760px)';
const subscribe = (on: () => void) => { const m = window.matchMedia(SHEET); m.addEventListener('change', on); return () => m.removeEventListener('change', on); };
/** 서랍이 시트(아래에서 올라오는 창)로 뜨는 폭인가 — 서랍 · 시트 모두 뒤를 가리고 초점을 가둔다. 시트일 때만 손잡이와 아래 정렬 */
const useSheet = () => useSyncExternalStore(subscribe, () => window.matchMedia(SHEET).matches, () => false);

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const visible = (el: HTMLElement) => el.getClientRects().length > 0;

const DRAG_CLOSE = 80;

type Count = { items: number; qty: number };
type Summary = { file: Count; excluded: { part: string; colour: string; qty: number; why: string }[]; leftOut?: Count; files: { all: Count; rare: Count; common: Count }; splitMatches: boolean; overlap?: number };

/** 파일을 받는 곳: 구매 계획(위시리스트 계획) 또는 작품 부품 목록 */
export type PrepSource =
  | { kind: 'plan'; listId: string; /** 작품 전체 파일은 이어진 작품의 부품 목록에서 받는다 (없으면 그 선택은 숨긴다) */ projectId: string | null; revisionId: string | null; expect: { kinds: number; pieces: number } }
  | { kind: 'project'; projectId: string; revisionId: string };
type Props = { source: PrepSource; /** 계획이 내 부품을 뺀 것인가 (내 부품 사용을 끄거나 재고를 못 읽었으면 아니다 — 그때 "내 구매 목록"은 작품 전체 수량이다) */ ownApplied?: boolean; /** 내 재고를 못 읽었다: 계획이 이미 내 부품을 뺐을 수 있어 작품 전체 파일만 받을 수 있다 */ wholeOnly?: boolean; rare: number; unconfirmed: number; unconfirmedPieces?: number; /** 구매 계획에 판매자 3가지 비교가 있다 (안내 문구가 "계산하지 못한다" 대신 "위에서 비교했다"로 바뀐다) */ sellerCompare?: boolean; /** 확인할 줄을 보러 가기 (서랍을 닫고 구매 계획의 "확인할 부품" 줄로). 판매자 비교가 있을 때 옛 하단 바의 "확인할 N종 보기" 자리를 잇는다 */ onReview?: () => void; initialChoice?: FewestChoice; onClose: () => void; returnTo: RefObject<HTMLButtonElement | null> };

const whichOf = (c: FewestChoice, part?: 'rare' | 'rest') => (c === 'rare' ? (part === 'rest' ? 'rest' : 'rare') : 'all');
function hrefFor(src: PrepSource, c: FewestChoice, part: 'rare' | 'rest' | undefined, o: { checkedOnly?: boolean; summary?: boolean }) {
  // 작품 전체는 "확인한 항목만"이 없다: 직접 고르지 않은 줄을 조용히 빼지 않는다
  if (c === 'all') return src.projectId ? fewestFileHref(src.projectId, src.revisionId ?? '', 'all', { summary: o.summary }) : '';
  if (src.kind === 'plan') return planFileHref(src.listId, whichOf(c, part), o);
  return fewestFileHref(src.projectId, src.revisionId, c === 'rare' ? (part === 'rest' ? 'needcommon' : 'needrare') : 'need', o);
}

export function BuyPrepDrawer({ source, ownApplied = true, wholeOnly = false, rare, unconfirmed, unconfirmedPieces, sellerCompare = false, onReview, initialChoice, onClose, returnTo }: Props) {
  const t = useT(); const sheet = useSheet();
  // 내 부품을 빼지 않은 계획이면 "내 구매 목록"은 작품 전체와 같은 수량이다: 작품 전체가 있으면 그쪽만 보이고 기본이 된다
  const hideNeed = (!ownApplied || wholeOnly) && !!source.projectId;
  const [choice, setChoice0] = useState<FewestChoice>(hideNeed ? 'all' : initialChoice === 'all' && !source.projectId ? 'need' : initialChoice ?? 'need'); const [checkedOnly, setCheckedOnly] = useState(false);
  const setChoice = (v: FewestChoice) => { setChoice0(v); if (v === 'all') setCheckedOnly(false); };
  const root = useRef<HTMLElement>(null); const closeBtn = useRef<HTMLButtonElement>(null); const close = useRef(onClose); close.current = onClose;
  const opts = { checkedOnly };
  const file = (c: FewestChoice, part?: 'rare' | 'rest') => hrefFor(source, c, part, opts);
  const canWhole = !!source.projectId;

  // 받기 전 대조: 고른 파일의 품목 수 · 총수량과 뺀 줄. 파일과 같은 길로 센다. 작품 전체 파일은 작품 부품 목록 길이라 따로 읽는다
  const [sums, setSums] = useState<{ need: Summary | 'failed' | null; all: Summary | 'failed' | null }>({ need: null, all: null });
  useEffect(() => {
    const ac = new AbortController(); setSums((s) => ({ ...s, need: null }));
    const href = hrefFor(source, choice === 'all' ? 'need' : choice, 'rare', { checkedOnly: choice === 'all' ? false : checkedOnly, summary: true });
    fetch(href, { signal: ac.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => setSums((s) => ({ ...s, need: j as Summary }))).catch((e: Error) => { if (e.name !== 'AbortError') setSums((s) => ({ ...s, need: 'failed' })); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.kind, source.projectId, source.revisionId, source.kind === 'plan' ? source.listId : '', choice === 'all' ? 'need' : choice, checkedOnly]);
  useEffect(() => {
    if (!canWhole) return;
    const ac = new AbortController();
    fetch(hrefFor(source, 'all', undefined, { summary: true }), { signal: ac.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => setSums((s) => ({ ...s, all: j as Summary }))).catch((e: Error) => { if (e.name !== 'AbortError') setSums((s) => ({ ...s, all: 'failed' })); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.projectId, source.revisionId]);
  const need = sums.need && sums.need !== 'failed' ? sums.need : null;
  const whole = sums.all && sums.all !== 'failed' ? sums.all : null;
  const rareN = need?.files.rare.items ?? rare;
  const expect = source.kind === 'plan' ? source.expect : need ? { kinds: need.files.all.items + (need.leftOut?.items ?? need.excluded.length), pieces: need.files.all.qty + (need.leftOut?.qty ?? need.excluded.reduce((n, x) => n + x.qty, 0)) } : null;

  // 열면 초점이 서랍 안으로, 닫으면 서랍을 연 버튼으로 돌아온다
  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true });
    const back = returnTo.current;
    return () => { back?.focus({ preventScroll: true }); };
  }, [returnTo]);
  // 뒤 화면은 굴리지 않는다
  useEffect(() => {
    const html = document.documentElement; const was = html.style.overflow; html.style.overflow = 'hidden';
    return () => { html.style.overflow = was; };
  }, []);
  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close.current(); return; }
    if (e.key !== 'Tab' || !root.current) return;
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

  const counts = (c: Count) => t('{kinds} · {pieces}', { kinds: t.plural(c.items, 'kind'), pieces: t.plural(c.qty, 'piece') });
  const steps = [
    t('Download the Wanted List file below.'), // TBD: BrickLink 화면 이름은 확정 아님
    t('Upload it to your BrickLink Wanted List.'), // TBD
    t('In Buy, choose to buy everything, pick the shops, and compare the number of shops and the total.'), // TBD (설명 수위)
  ];
  const left = choice !== 'all' && need ? (need.leftOut ?? { items: need.excluded.length, qty: need.excluded.reduce((n, x) => n + x.qty, 0) }) : null;
  const leftNames = need ? need.excluded.map((x) => `${x.part} ×${x.qty}`).join(' · ') : '';
  const cards: { v: FewestChoice; label: string; sub: string; count: string; off: boolean; def?: boolean }[] = [
    ...(hideNeed ? [] : [{ v: 'need' as const, label: t('My purchase list'), sub: ownApplied ? t('What you still need after your own parts, with the New or Used choices from Studio.') : t('The whole quantity, because My parts are not used. The New or Used choices from Studio are kept.'), count: expect ? counts({ items: expect.kinds, qty: expect.pieces }) : t('Counting…'), off: false, def: true }]),
    ...(canWhole ? [{ v: 'all' as const, label: t('Whole work'), sub: t('Every part of the work. Your own parts and changes are not mixed in.'), count: whole ? counts(whole.files.all) : t('Counting…'), off: false, def: hideNeed }] : []),
    ...(wholeOnly ? [] : [{ v: 'rare' as const, label: t('Hard-to-find parts first'), sub: need ? t('Your purchase list in two files: {rare} of the hard-to-find parts, and {rest} for the rest.', { rare: t.plural(need.files.rare.items, 'kind'), rest: t.plural(need.files.common.items + (need.leftOut?.items ?? 0), 'kind') }) : t('Your purchase list in two files: the hard-to-find parts, and the rest.'), count: t('{n} files', { n: 2 }), off: !showRareFile(rareN) }]),
  ];
  return (
    <>
      <div className="lf-fs__scrim" aria-hidden onClick={onClose} />
      <section ref={root} id="fs-drawer" className="lf-fs__drawer" role="dialog" aria-modal="true" aria-labelledby="fs-title" data-sheet={sheet || undefined} data-testid="fewest-drawer" onKeyDown={onKeyDown}>
        <button type="button" className="lf-fs__handle" aria-label={t('Close')} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={() => { if (!drag.current) onClose(); }}><span aria-hidden /></button>
        <header className="lf-fs__head">
          <h2 id="fs-title">{t('Prepare to buy on BrickLink')}</h2>
          <IconButton ref={closeBtn} variant="ghost" size="md" aria-label={t('Close')} icon={<X size={20} />} onClick={onClose} data-testid="fewest-close" />
        </header>
        <div className="lf-fs__body">
          {sellerCompare && unconfirmed > 0 && onReview && (
            <p className="lf-fs__review" data-testid="fewest-review">
              <span>{t('{kinds} need a check before you buy.', { kinds: t.plural(unconfirmed, 'kind') })}</span>
              <button type="button" className="ult-button" data-variant="secondary" data-size="md" onClick={() => { onClose(); setTimeout(onReview, 0); }} data-testid="fewest-review-go"><span className="ult-button__label">{t('See the lines to check')}</span></button>
            </p>
          )}
          <fieldset className="lf-fs__choices">
            <legend>{t('What to put in the file')}</legend>
            {cards.map(({ v, label, sub, count, off, def }) => (
              <label key={v} className="lf-fs__choice" data-on={choice === v || undefined} data-disabled={off || undefined}>
                <input type="radio" name="fs-what" value={v} checked={choice === v} disabled={off} onChange={() => setChoice(v)} data-testid={`fewest-choice-${v}`} />
                <span><b>{label}{def && <span className="lf-fs__badge">{t('Default')}</span>}</b><span>{sub}</span><span className="lf-fs__cnt">{count}</span></span>
              </label>
            ))}
          </fieldset>
          {unconfirmed > 0 && choice !== 'all' && (
            <label className="lf-fs__check">
              <input type="checkbox" checked={checkedOnly} onChange={(e) => setCheckedOnly(e.target.checked)} data-testid="fewest-checked-only" />
              <span><b>{t('Export checked lines only')}</b><span>{unconfirmedPieces !== undefined ? t('Leaves out {kinds} ({pieces}) whose number or colour is not confirmed.', { kinds: t.plural(unconfirmed, 'kind'), pieces: t.plural(unconfirmedPieces, 'piece') }) : t('{n} lines aren’t confirmed yet. Fix them in the table, or leave them out of this file.', { n: t.num(unconfirmed) })}</span></span>
            </label>
          )}
          <section className="lf-fs__check-box" aria-labelledby="fs-recon" data-testid="fewest-count" role="status" aria-live="polite">
            <h3 id="fs-recon">{t('Check before downloading')}</h3>
            {sums.need === 'failed' ? <p className="lf-fs__warn"><CircleAlert size={16} aria-hidden /><span>{t('Couldn’t count the file. Try again in a moment.')}</span></p>
              : choice === 'all' ? (
                whole ? <dl className="lf-fs__rows"><div className="lf-fs__tot"><dt>{t('This file')}</dt><dd>{counts(whole.files.all)}</dd></div></dl> : <p className="lf-fs__quiet">{t('Counting…')}</p>
              ) : !need ? <p className="lf-fs__quiet">{t('Counting…')}</p>
              : choice === 'need' ? (<>
                <dl className="lf-fs__rows"><div className="lf-fs__tot"><dt>{t('This file')}</dt><dd>{counts(need.file)}</dd></div>
                  {left && left.items > 0 && <div><dt>{t('Left out')}</dt><dd>{counts(left)}</dd></div>}</dl>
                <Matches ok={!!expect && need.file.items + (left?.items ?? 0) === expect.kinds && need.file.qty + (left?.qty ?? 0) === expect.pieces} pieces={expect?.pieces ?? 0} />
              </>) : (<>
                <dl className="lf-fs__rows">
                  <div><dt>{t('Hard-to-find file')}</dt><dd>{counts(need.files.rare)}</dd></div>
                  <div><dt>{t('Rest file')}</dt><dd>{counts(need.files.common)}</dd></div>
                  {left && left.items > 0 && <div><dt>{t('Left out')}</dt><dd>{counts(left)}</dd></div>}
                  <div className="lf-fs__tot"><dt>{t('Total')}</dt><dd>{counts({ items: need.files.rare.items + need.files.common.items + (left?.items ?? 0), qty: need.files.rare.qty + need.files.common.qty + (left?.qty ?? 0) })}</dd></div>
                </dl>
                {need.splitMatches && (need.overlap ?? 0) === 0 && !!expect && need.files.rare.items + need.files.common.items + (left?.items ?? 0) === expect.kinds && need.files.rare.qty + need.files.common.qty + (left?.qty ?? 0) === expect.pieces
                  ? <p className="lf-fs__ok"><CircleCheck size={16} aria-hidden /><span>{t('Matches my purchase list ({kinds} · {pieces}). No item is in both files.', { kinds: t.plural(expect.kinds, 'kind'), pieces: t.plural(expect.pieces, 'piece') })}</span></p>
                  : <p className="lf-fs__warn"><TriangleAlert size={16} aria-hidden /><span>{t('The two files don’t add up to my purchase list. Don’t import them yet.')}</span></p>}
              </>)}
            {choice !== 'all' && left && left.items > 0 && (
              <p className="lf-fs__warn" data-testid="fewest-left-out"><TriangleAlert size={16} aria-hidden /><span>{t('Left out: {items}. Listed at the end of the file and in My purchase list.', { items: leftNames })}</span></p>
            )}
          </section>
          {choice === 'rare' && <p className="lf-fs__info"><Info size={16} aria-hidden /><span>{t('The two files together are my purchase list. Importing them with the Whole work file doubles the quantities.')}</span></p>}
          <div className="lf-fs__file" key={`${choice}:${checkedOnly}`}>
            {choice === 'rare' ? (<>
              <a className="ult-button lf-fs__dl" data-variant="primary" data-size="lg" href={file('rare', 'rare')} download data-testid="fewest-rare">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get hard-to-find parts (XML) · {n} kinds', { n: need ? t.num(need.files.rare.items) : '…' })}</span>
              </a>
              <a className="ult-button lf-fs__dl" data-variant="secondary" data-size="lg" href={file('rare', 'rest')} download data-testid="fewest-rest">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get the rest (XML) · {n} kinds', { n: need ? t.num(need.files.common.items) : '…' })}</span>
              </a>
            </>) : (
              <a className="ult-button lf-fs__dl" data-variant="primary" data-size="lg" href={file(choice)} download data-testid="fewest-xml">
                <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Get Wanted List (XML)')}</span>
              </a>
            )}
            <span className="lf-fs__note">{t('Choosing shops and checking shipping happen on BrickLink.')}</span>
          </div>
          <details className="lf-fs__how">
            <summary>{t('How to use the file on BrickLink')}<ChevronDown size={16} aria-hidden /></summary>
            <p className="lf-fs__intro">{sellerCompare ? t('Lefa compared sellers for you in the purchase plan. The file only lists parts, colours and quantities, so you choose shops and check shipping on BrickLink.') : t('Lefa can’t get sellers’ details from BrickLink, so it can’t work out the number of shops for you. BrickLink’s Wanted List can gather an order into a few shops, though.')}</p>
            <ol className="lf-fs__steps">{steps.map((s, i) => <li key={i}><span className="lf-fs__n" aria-hidden>{i + 1}</span><span>{s}</span></li>)}</ol>
            <p className="lf-fs__note">{t('The file has part numbers, colours and quantities only.')}</p>
          </details>
          <p className="lf-fs__legal"><Info size={16} aria-hidden /><span>{t('Lefa doesn’t sell parts. You pay on BrickLink yourself.')}</span></p>
        </div>
      </section>
    </>
  );
}

function Matches({ ok, pieces }: { ok: boolean; pieces: number }) {
  const t = useT();
  return ok
    ? <p className="lf-fs__ok"><CircleCheck size={16} aria-hidden /><span>{t('Matches “Parts to buy {n}” on the plan.', { n: t.num(pieces) })}</span></p>
    : <p className="lf-fs__warn"><TriangleAlert size={16} aria-hidden /><span>{t('Doesn’t match “Parts to buy {n}” on the plan.', { n: t.num(pieces) })}</span></p>;
}
