import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/lib/i18n';
import { Button } from '@/ui';
import '@/styles/spotlight.css';

/**
 * 한 번에 하나씩 화면의 한 곳을 밝게 비추고 설명하는 둘러보기. 나머지는 어둡게 가리고, 설명 카드로 포커스가 간다.
 * - 대상은 CSS 선택자로 가리킨다. 찾지 못하는 단계(그 화면에 없는 칸)는 건너뛴다. before()로 먼저 탭을 열 수도 있다
 * - 키보드: Tab은 카드 안에서만 돌고, Esc는 닫기, ← →는 이전 · 다음. 닫으면 열기 전에 있던 곳으로 포커스가 돌아간다
 * - 움직임 줄이기를 켠 사람에게는 비추는 곳이 미끄러지지 않고 바로 옮겨 간다
 * - interactive: 화면을 막지 않고(비추는 곳을 눌러 볼 수 있다) 카드만 띄운다. 바깥에서 단계를 정한다(at · onAt). 대상이 없으면 가운데 카드로 두고 계속 찾는다 — 따라 하는 튜토리얼용
 */
/**
 * side: 'right'면 카드를 대상 오른쪽에 둔다 (사이드바 메뉴처럼 왼쪽 가장자리에 붙은 것). 'left'는 왼쪽 (편집기 오른쪽 패널처럼 오른쪽 가장자리에 붙은 것).
 * 'below-end'는 대상 아래에 오른쪽 끝을 맞춘다 (위 막대 오른쪽 끝의 Export). 셋 다 화면을 밀어 가운데로 데려오지 않는다
 */
export type TourSide = 'right' | 'left' | 'below-end';
/** sheet 'top': 휴대폰에서 대상 자리와 상관없이 카드를 위에 (tone이 있을 때) — 화면을 거의 채우는 대상의 아래쪽 조작 단추를 가리지 않게 */
export type TourStep = { target: string; title: string; body: string; before?: () => void; side?: TourSide; sheet?: 'top' };
/** 다른 단계(앞뒤 창)와 이어 세는 번호: offset만큼 더해 total 중 몇 번째로 보인다 */
export type TourCount = { offset: number; total: number };

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;
const find = (sel: string) => { try { return document.querySelector<HTMLElement>(sel); } catch { return null; } };
/** 대상 둘레에 PAD를 더해 잰다. 화면 아래 · 오른쪽 끝에 붙은 것(아래 탭 줄 · Export)은 링이 화면 밖으로 잘리지 않게 2px 안에서 멈춘다 */
const measure = (el: HTMLElement): Box => {
  const r = el.getBoundingClientRect(); const top = r.top - PAD, left = r.left - PAD;
  return { top, left, width: Math.min(r.width + PAD * 2, innerWidth - 2 - left), height: Math.min(r.height + PAD * 2, innerHeight - 2 - top) };
};

/** tone 'editor': 늘 어두운 편집기용, 'wizard': 새 프로젝트용(어두운 테마일 때만) — 링 · 카드 글씨 대비를 어두운 바탕에 맞추고, 휴대폰에서는 카드 단추 48px · 대상이 아래쪽이면 카드를 위로 (spotlight.css) */
export function SpotlightTour({ steps, open, onClose, label, count, lastLabel, tone, interactive, at, onAt, skipLabel }: {
  steps: TourStep[]; open: boolean; onClose: (finished: boolean) => void; label: string; count?: TourCount; lastLabel?: string; tone?: 'editor' | 'wizard' | 'flow';
  interactive?: boolean; at?: number; onAt?: (i: number) => void; skipLabel?: string;
}) {
  const t = useT(); const id = useId();
  const [local, setLocal] = useState(0); const [box, setBox] = useState<Box | null>(null);
  const i = at ?? local;
  const setI = (v: number | ((n: number) => number)) => { const n = typeof v === 'function' ? v(i) : v; if (at !== undefined) onAt?.(n); else setLocal(n); };
  const card = useRef<HTMLDivElement>(null); const back = useRef<HTMLElement | null>(null);
  const [cardH, setCardH] = useState(0); // 휴대폰 시트가 위로 갈 때 대상을 가리지 않게 카드 높이를 안다
  useLayoutEffect(() => { const h = card.current?.offsetHeight ?? 0; if (h !== cardH) setCardH(h); });
  const step = steps[i];

  // 열 때 어디에 있었는지 기억해 닫을 때 돌려준다. 카드로 포커스를 옮기는 아래 효과보다 먼저 돌아야 해서 layout 효과다
  useLayoutEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement | null; setLocal(0);
    return () => { back.current?.focus?.(); };
  }, [open]);

  // 단계가 바뀌면: 먼저 열 것(탭)을 열고, 대상이 그려질 때까지 잠깐 기다렸다가 화면 안으로 가져와 잰다. 끝내 없으면 다음으로 (interactive는 가운데 카드로 두고 계속 찾는다)
  useLayoutEffect(() => {
    if (!open || !step) return;
    let alive = true; let tries = 0; let frame = 0; let timer = 0; let placed = false;
    step.before?.();
    const place = () => {
      if (!alive) return;
      const el = find(step.target);
      if (!el || !el.getClientRects().length) {
        if (interactive) { placed = false; if (tries++ >= 3) setBox(null); timer = window.setTimeout(place, 250); return; }
        if (++tries < 30) { frame = requestAnimationFrame(place); return; }
        setI((n) => (n < steps.length - 1 ? n + 1 : n)); if (i >= steps.length - 1) onClose(true); return; // 없는 칸은 건너뛴다
      }
      // interactive: 큰 칸(폼)을 가운데로 끌어오면 머리가 잘린다 — 보일 만큼만 (nearest)
      if (!placed) el.scrollIntoView({ block: step.side || interactive ? 'nearest' : 'center', inline: step.side || interactive ? 'nearest' : 'center', behavior: 'instant' as ScrollBehavior });
      const m = measure(el); setBox((b) => (b && b.top === m.top && b.left === m.left && b.width === m.width && b.height === m.height ? b : m));
      if (!interactive) card.current?.querySelector<HTMLElement>('[data-tour-next]')?.focus();
      placed = true;
      if (interactive) timer = window.setTimeout(place, 250); // 화면이 바뀌어 대상이 옮겨 가거나 사라져도 따라간다
    };
    place();
    return () => { alive = false; cancelAnimationFrame(frame); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, i]);

  // 포커스는 카드 안에 둔다: 앞 창(대화상자)이 닫히며 포커스를 뒤의 단추로 돌려놓아도 다시 카드로 가져와 Esc · ← →가 먹게 한다
  useEffect(() => {
    if (!open || interactive) return; // interactive는 화면의 칸을 쓰는 중이라 포커스를 가져오지 않는다
    const keep = () => { if (card.current && !card.current.contains(document.activeElement)) card.current.querySelector<HTMLElement>('[data-tour-next]')?.focus(); };
    keep(); const late = setTimeout(keep, 60); // 이 효과가 달리기 전에 이미 돌아가 버린 포커스도 되찾는다
    document.addEventListener('focusin', keep);
    return () => { clearTimeout(late); document.removeEventListener('focusin', keep); };
  }, [open, interactive]);

  // interactive: 뒤 화면을 쓰는 중이라 포커스를 빼앗지 않는다. 대신 (1) 단계가 바뀔 때 포커스가 어디에도 없으면(body) 카드 제목으로 옮겨 읽히게 하고,
  // (2) Alt+T로 언제든 카드로 가고, (3) 포커스가 어디에도 없을 때 Esc로 그만둔다 (메뉴 · 입력 안의 Esc는 그 칸이 먼저 쓴다)
  useEffect(() => {
    if (!open || !interactive) return;
    const goCard = () => card.current?.querySelector<HTMLElement>('[data-tour-title]')?.focus();
    const idle = () => { const a = document.activeElement; return !a || a === document.body; };
    const late = setTimeout(() => { if (idle()) goCard(); }, 350);
    const key = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 't' || e.key === 'T' || e.code === 'KeyT')) { e.preventDefault(); goCard(); }
      else if (e.key === 'Escape' && idle() && !e.defaultPrevented) onClose(false);
    };
    document.addEventListener('keydown', key);
    return () => { clearTimeout(late); document.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, interactive, i]);
  // 휴대폰: 카드가 아래에 붙으니 화면 맨 아래에 카드만큼 여백을 둔다 (spotlight.css가 읽는다)
  useEffect(() => {
    if (!open || !interactive) return;
    document.documentElement.style.setProperty('--spot-reserve', `${cardH}px`);
    return () => { document.documentElement.style.removeProperty('--spot-reserve'); };
  }, [open, interactive, cardH]);

  // 창 크기 · 스크롤이 바뀌면 다시 잰다
  const remeasure = useCallback(() => { const el = step && find(step.target); if (el) setBox(measure(el)); }, [step]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', remeasure); window.addEventListener('scroll', remeasure, true);
    const el = step && find(step.target); const ro = el ? new ResizeObserver(remeasure) : null; if (el) ro?.observe(el);
    return () => { window.removeEventListener('resize', remeasure); window.removeEventListener('scroll', remeasure, true); ro?.disconnect(); };
  }, [open, step, remeasure]);

  if (!open || !step || typeof document === 'undefined') return null;
  const last = i === steps.length - 1;
  const next = () => (last ? onClose(true) : setI(i + 1));
  const prev = () => { if (!interactive) setI(Math.max(0, i - 1)); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(false); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); return; }
    if (e.key !== 'Tab' || interactive) return;
    const f = [...card.current!.querySelectorAll<HTMLElement>('button:not([disabled])')];
    if (!f.length) return;
    const a = document.activeElement;
    if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1]!.focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0]!.focus(); }
  };

  // 카드는 대상 아래에(자리가 없으면 위에). 휴대폰(좁은 화면)에서는 아래에 붙이고, 대상이 화면 아래쪽 절반이면 위에 붙인다 (CSS)
  const vw = window.innerWidth, vh = window.innerHeight; const W = Math.min(340, vw - 32);
  const below = box ? box.top + box.height + 12 + 200 < vh : true;
  // 대상이 화면을 거의 다 채워 위 · 아래에 카드 자리가 없으면 (큰 폼): 오른쪽 · 왼쪽 빈자리에, 그것도 없으면 대상 위 맨 아래에 겹쳐 둔다 (화면 밖으로 나가지 않게)
  const big: React.CSSProperties = box && vw - (box.left + box.width) >= W + 32 ? { left: box.left + box.width + 16, top: 16 }
    : box && box.left >= W + 32 ? { left: box.left - 16 - W, top: 16 } : { bottom: 16 };
  const sideTop = (reserve: number) => (box ? Math.min(Math.max(16, box.top - 4), Math.max(16, vh - reserve)) : 16);
  const style: React.CSSProperties = box ? (step.side === 'right' ? {
    width: W, left: Math.min(box.left + box.width + 16, vw - W - 16), top: sideTop(260),
  } : step.side === 'left' ? {
    width: W, left: Math.max(16, box.left - 16 - W), top: sideTop(200),
  } : step.side === 'below-end' ? {
    width: W, left: Math.max(16, Math.min(box.left + box.width - W, vw - W - 16)), top: box.top + box.height + 12,
  } : {
    // interactive만: 아주 넓은 대상(단추 줄)은 오른쪽 끝에 — 왼쪽의 글을 가리지 않게. 위아래에 자리가 없으면 big. 다른 투어는 그대로 (가운데 · 아래 · 위)
    width: W, left: Math.min(Math.max(16, interactive && box.width > 2 * W ? box.left + box.width - W : box.left + box.width / 2 - W / 2), vw - W - 16),
    ...(below ? { top: box.top + box.height + 12 } : interactive && box.top < 212 ? big : { bottom: vh - box.top + 12 }),
  }) : { width: W, left: 16, top: 16 };
  const sheetTop = !!box && (step.sheet === 'top' || box.top + box.height / 2 > vh / 2); // 휴대폰: 대상이 아래쪽이면 카드는 위로 — 위 막대 아래(100px)에, 낮은 화면에서는 대상 위에 맞춰 더 올린다
  const sheetStyle = tone && sheetTop && box ? { '--spot-top': `${Math.max(8, Math.min(100, box.top - cardH - 12))}px` } as React.CSSProperties : {};

  return createPortal(
    <div className="lf-spot" data-tone={tone} data-interactive={interactive || undefined} onKeyDown={onKey}>
      <div className="lf-spot__shield" aria-hidden />
      {box && <div className="lf-spot__hole" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} aria-hidden />}
      <div ref={card} className="lf-spot__card" data-at={sheetTop ? 'top' : undefined} data-center={interactive && !box ? '' : undefined} style={{ ...style, ...sheetStyle }} role="dialog" aria-modal={interactive ? 'false' : 'true'} aria-label={label} aria-describedby={`${id}-b`}>
        <span className="lf-caption" aria-live="polite">{t('{n} of {total}', { n: (count?.offset ?? 0) + i + 1, total: count?.total ?? steps.length })}</span>
        <h2 className="lf-h2" style={{ fontSize: 16 }} tabIndex={interactive ? -1 : undefined} data-tour-title={interactive ? '' : undefined}>{step.title}</h2>
        {interactive && <span className="lf-visually-hidden" role="status" aria-live="polite">{`${step.title}. ${step.body}`}</span>}
        <p id={`${id}-b`} className="lf-spot__body">{step.body}</p>
        <div className="lf-row lf-spot__foot">
          <Button variant="ghost" size="sm" onClick={() => onClose(false)}>{skipLabel ?? t('Skip tour')}</Button>
          <span className="lf-grow" />
          {i > 0 && !interactive && <Button variant="secondary" size="sm" onClick={prev}>{t('Back')}</Button>}
          <Button variant="primary" size="sm" data-tour-next onClick={next}>{last ? (lastLabel ?? t('Done')) : t('Next')}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
