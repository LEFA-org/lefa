// 웹 투어 (V01 · 시안 03 · M03): 닫힌 상태는 전체 구도 + 번호 + 설명 목록. 열면 전체 보기 → 1 → 2 … 를 이전 · 다음 · 목록 · 키보드(←→ · Esc)로.
// 설명은 번호를 누르지 않아도 읽힌다. 겹치는 번호는 목록으로 고른다. 닫으면 누르기 전의 본문 위치로. 휴대폰에서는 열면 화면 전체(대화상자).
// preview = 게시 전 미리보기(S02): 늘 열린 채, 닫기 없음. compact = 사진과 번호만 (휴대폰 미리보기 · 시안 M04). 배치는 컨테이너 너비를 따른다 (styles/web-tour.css)
import { ArrowLeft, ArrowRight, Maximize2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Dialog } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { focusTransform, type TourView } from '@api/lib/web-tour-config';
import '@/styles/web-tour.css';

export const pointName = (t: T, title: string, i: number) => title || t('Viewpoint {n}', { n: i + 1 });
const PHONE = '(max-width: 760px)';

export function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(PHONE); const on = () => setNarrow(m.matches);
    on(); m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/** 사진 한 장 + 번호. at = 고른 포인트 (-1 = 전체). 확대하면 왼쪽 위에 번호, 오른쪽 아래에 어디를 보는지 */
export function TourStage({ view, at, onPick }: { view: TourView; at: number; onPick: (i: number) => void }) {
  const t = useT();
  const point = view.points[at] ?? null;
  const image = point ? point.image : view.points[0]?.image ?? 0;
  const url = view.images[image]?.url;
  const zoom = point?.focus && point.focus.zoom > 1 ? focusTransform(point.focus) : null;
  // 세로 사진이 화면보다 길어지지 않게: 비율을 알면 폭을 70vh에 맞춘다 (SSR에서 먼저 받은 사진은 ref에서 읽는다)
  const [ratio, setRatio] = useState<number | null>(null);
  const measure = useCallback((img: HTMLImageElement | null) => { if (img?.complete && img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight); }, []);
  return (
    <div className="lf-wtour__stage">
      <div className="lf-wtour__frame" style={ratio ? { maxWidth: `calc(70vh * ${ratio})` } : undefined}>
        <img ref={measure} key={url} className="lf-wtour__img" src={url} alt={point ? point.alt || pointName(t, point.title, at) : t('Whole view')} onLoad={(e) => measure(e.currentTarget)}
          style={zoom ? { transform: `translate(${zoom.x * 100}%, ${zoom.y * 100}%) scale(${zoom.zoom})` } : undefined} />
        {!point && view.points.map((p, i) => p.image === image && p.focus && (
          <button key={p.id} type="button" className="lf-wtour__pin" style={{ left: `${p.focus.cx * 100}%`, top: `${p.focus.cy * 100}%` }} aria-label={t('Show point {n}: {title}', { n: i + 1, title: pointName(t, p.title, i) })} onClick={() => onPick(i)}>
            <span className="lf-wtour__num" aria-hidden>{i + 1}</span>
          </button>
        ))}
        {point && <span className="lf-wtour__badge lf-wtour__num" data-on aria-hidden>{at + 1}</span>}
        {zoom && (
          <span className="lf-wtour__map" aria-hidden>
            <img src={url} alt="" />
            <span style={{ left: `${(-zoom.x / zoom.zoom) * 100}%`, top: `${(-zoom.y / zoom.zoom) * 100}%`, width: `${100 / zoom.zoom}%`, height: `${100 / zoom.zoom}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}

/** start = 이 포인트를 연 채로 시작한다 (전시관의 '관람 시작 장면' ?point=). 없는 id면 평소대로 */
type Props = { view: TourView; manageHref?: string; preview?: boolean; start?: string };

export function TourBlock({ view, manageHref, preview = false, start }: Props) {
  const t = useT(); const narrow = useNarrow();
  const from = start ? view.points.findIndex((p) => p.id === start) : -1;
  const [open, setOpen] = useState(preview || from >= 0);
  const [at, setAt] = useState(preview ? 0 : from);
  const root = useRef<HTMLElement>(null); const sheet = useRef<HTMLDivElement>(null); const startBtn = useRef<HTMLSpanElement>(null); const back = useRef(0);
  const n = view.points.length;
  const full = open && narrow && !preview;
  // 넓은 화면은 그 자리로 내려간다 (휴대폰은 화면 전체 대화상자가 뜬다)
  useEffect(() => { if (from >= 0) root.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [from]);
  const go = (i: number) => {
    if (!open) {
      back.current = window.scrollY; setOpen(true);
      if (!narrow) root.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    setAt(Math.min(n - 1, Math.max(-1, i)));
    // 누른 것이 사라지거나(번호 · 둘러보기 시작) 꺼지면(마지막의 다음) 초점이 body로 가서 ←→ · Esc가 끊긴다 — 투어에 남긴다
    requestAnimationFrame(() => {
      const a = document.activeElement as HTMLButtonElement | null;
      if (!a || a === document.body || a.disabled) (sheet.current ?? root.current)?.focus({ preventScroll: true });
    });
  };
  const close = () => {
    setOpen(false); setAt(-1);
    // 대화상자가 스크롤 잠금 · 초점을 푼 다음에
    requestAnimationFrame(() => { window.scrollTo({ top: back.current, behavior: 'instant' }); startBtn.current?.querySelector('button')?.focus({ preventScroll: true }); });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(open ? at + 1 : 0);
    else if (e.key === 'ArrowLeft' && open) go(at - 1);
    else if (e.key === 'Escape' && open && !preview && !full) close();
    else return;
    e.preventDefault();
  };
  if (!n) return null;

  const body = (inside: boolean) => (
    <div className="lf-wtour__body">
      <TourStage view={view} at={inside ? at : -1} onPick={go} />
      {inside && (
        <div className="lf-wtour__bar">
          <Button variant="secondary" leadingIcon={<ArrowLeft size={16} />} disabled={at < 0} onClick={() => go(at - 1)}>{t.ctx('Previous', 'tour')}</Button>
          <b className="lf-wtour__count" aria-live="polite">{at < 0 ? t.ctx('All', 'tour') : `${at + 1} / ${n}`}</b>
          <Button variant="primary" trailingIcon={<ArrowRight size={16} />} disabled={at === n - 1} onClick={() => go(at + 1)}>{t.ctx('Next', 'tour')}</Button>
        </div>
      )}
      <ol className="lf-wtour__list">
        {inside && (
          <li>
            <button type="button" className="lf-wtour__item" aria-current={at < 0 ? 'step' : undefined} onClick={() => go(-1)}>
              <span className="lf-wtour__icon" aria-hidden><Maximize2 size={18} /></span>
              <span className="lf-wtour__text"><b>{t('Whole view')}</b><span className="lf-wtour__desc">{t('The whole work.')}</span></span>
            </button>
          </li>
        )}
        {view.points.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="lf-wtour__item" aria-current={inside && at === i ? 'step' : undefined} onClick={() => go(i)}>
              <span className="lf-wtour__num" data-on={(inside && at === i) || undefined} data-outline aria-hidden>{i + 1}</span>
              <span className="lf-wtour__text"><b>{pointName(t, p.title, i)}</b>{p.description && <span className="lf-wtour__desc">{p.description}</span>}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );

  return (
    <section ref={root} className="lf-wtour" data-preview={preview || undefined} aria-label={t('Tour of this work')} data-testid="web-tour" tabIndex={-1} onKeyDown={key}>
      <div className="lf-wtour__head">
        <div style={{ minWidth: 0 }}>
          <h2 className="lf-h2">{t('Tour of this work')}</h2>
          {!preview && <p className="lf-caption">{t('{n} places, in the order the creator chose.', { n })}</p>}
        </div>
        {!preview && (
          <div className="lf-row" style={{ gap: 8 }}>
            {manageHref && <a className="lf-link lf-caption lf-wtour__manage" href={manageHref}>{t('Manage web tour')}</a>}
            {open && !full
              ? <Button variant="ghost" leadingIcon={<X size={16} />} onClick={close}>{t('Close tour')}</Button>
              : <span ref={startBtn}><Button variant="secondary" onClick={() => go(-1)}>{t('Start tour')}</Button></span>}
          </div>
        )}
      </div>
      {body(open && !full)}
      {full && (
        <Dialog open onOpenChange={(o) => { if (!o) close(); }} title={t('Tour of this work')} className="lf-wtour-full">
          <div ref={sheet} className="lf-wtour lf-wtour--full" tabIndex={-1} onKeyDown={key}>
            <Button className="lf-wtour-full__close" variant="ghost" leadingIcon={<X size={16} />} onClick={close}>{t('Close tour')}</Button>
            {body(true)}
          </div>
        </Dialog>
      )}
    </section>
  );
}
