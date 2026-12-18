// Photo Mode S3 · 촬영 결과 화면 — 상단 막대 · 이미지 칸(확대) · 오른쪽 패널(휴대폰은 아래 고정 막대 + 더보기)
// 상태 · 단추는 ShotPhase(photo-session)가 정한다. 작품에 쓰는 단추는 부모가 콜백을 줄 때만 그린다(가짜 완료 금지)
import { ArrowLeft, Box, Camera, CloudAlert, CloudCheck, CloudUpload, Download, Ellipsis, ImagePlus, LoaderCircle, RotateCcw, Star, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Button } from '@/ui';
import { useT } from '@/lib/i18n';
import { PHOTO_CONFIG, type PhotoQuality, type ShotPhase } from '@api/lib/photo';
import '@/styles/photo-result.css';

export type PhotoResultPanelProps = {
  workTitle: string; modelVersion: number | null;
  imageUrl: string | null;
  width: number | null; height: number | null;
  aspectLabel: string;
  phase: ShotPhase;
  hasCover: boolean;
  onBack: () => void;
  onRetrySave: () => void;
  onDownload: () => void;
  onContinue: () => void;
  onCancelRender?: () => void;
  onRetake?: (q: PhotoQuality) => void;
  onUseAsCover?: () => void;
  onAddToGallery?: () => void;
};

const ZOOMS = [1, 1.5, 2, 3, 4] as const;
const MOBILE_QUERY = '(max-width: 640px)';

function useIsMobile(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(MOBILE_QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

type Act = { id: string; testid: string; label: string; icon: ReactNode; onClick: () => void; disabled?: boolean };

export function PhotoResultPanel(p: PhotoResultPanelProps) {
  const t = useT();
  const mobile = useIsMobile();
  const { phase } = p;
  const [sheet, setSheet] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  // ── 확대 보기
  const [zi, setZi] = useState(0);
  const zoom = ZOOMS[zi] ?? 1;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.imageUrl]);
  useEffect(() => { setZi(0); }, [p.imageUrl]);
  const ratio = p.width && p.height ? p.width / p.height : 16 / 9;
  const fitW = box ? Math.min(box.w, box.h * ratio) : 0;
  const zoomed = zoom > 1 && fitW > 0;
  const drag = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!zoomed || e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = e.currentTarget;
    drag.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    e.currentTarget.scrollLeft = d.sl - (e.clientX - d.x);
    e.currentTarget.scrollTop = d.st - (e.clientY - d.y);
  };
  const onUp = () => { drag.current = null; };

  // ── 단추: 상태가 정한다 (IA 6절 표). 주 동작은 항상 하나
  const retakePx = (q: PhotoQuality) => PHOTO_CONFIG.qualities[q].longSide;
  const download: Act = { id: 'download', testid: 'photo-download', label: t('Download PNG'), icon: <Download size={16} aria-hidden />, onClick: p.onDownload };
  const cont: Act = { id: 'continue', testid: 'photo-continue', label: t('Continue shooting'), icon: <Camera size={16} aria-hidden />, onClick: p.onContinue };
  const cover: Act | null = p.onUseAsCover ? { id: 'cover', testid: 'photo-use-cover', label: t.ctx('Use as cover', 'photo'), icon: <Star size={16} aria-hidden />, onClick: p.onUseAsCover } : null;
  const gallery: Act | null = p.onAddToGallery ? { id: 'gallery', testid: 'photo-add-gallery', label: t('Add to gallery'), icon: <ImagePlus size={16} aria-hidden />, onClick: p.onAddToGallery } : null;
  const applies = (p.hasCover ? [gallery, cover] : [cover, gallery]).filter((a): a is Act => a !== null);
  const retake = (q: PhotoQuality): Act | null => (p.onRetake ? { id: 'retake', testid: 'photo-retake', label: t('Retake at {px}px', { px: retakePx(q) }), icon: <RotateCcw size={16} aria-hidden />, onClick: () => p.onRetake?.(q) } : null);

  let primary: Act | null = null;
  let rest: Act[] = [];
  let hint: string | null = null;
  let backLink = false;
  switch (phase.kind) {
    case 'rendering':
      primary = p.onCancelRender ? { id: 'cancel', testid: 'photo-cancel-render', label: t('Cancel shot'), icon: <X size={16} aria-hidden />, onClick: p.onCancelRender } : null;
      break;
    case 'saving':
      primary = download;
      rest = applies.slice(0, 1).map((a) => ({ ...a, disabled: true }));
      break;
    case 'saved':
      primary = applies[0] ?? cont;
      rest = [...applies.slice(1), ...(primary === cont ? [] : [cont]), download];
      break;
    case 'save_failed': {
      primary = { id: 'retry', testid: 'photo-retry-save', label: t('Save again'), icon: <CloudUpload size={16} aria-hidden />, onClick: p.onRetrySave };
      const rt = phase.retryMaxLongSide !== null ? retake('light') : null;
      rest = [...(rt ? [rt] : []), ...applies.slice(0, 1).map((a) => ({ ...a, disabled: true })), download, cont];
      hint = phase.retryMaxLongSide !== null && rt ? t('Saving works if you retake at {px}px.', { px: phase.retryMaxLongSide }) : t('You can’t use it on your work before it is saved. Downloading works right now.');
      backLink = true;
      break;
    }
    case 'render_failed': {
      primary = { ...cont, label: t('Shoot again') };
      const rt = phase.suggest ? retake(phase.suggest) : null;
      rest = rt ? [rt] : [];
      break;
    }
    case 'idle': break;
  }
  const backAct: Act = { id: 'back', testid: 'photo-back-link', label: t('Go back to the work'), icon: <ArrowLeft size={16} aria-hidden />, onClick: p.onBack };
  const sheetActs = backLink ? [...rest, backAct] : rest;

  // 더보기 시트: 열면 첫 단추로, 닫으면 더보기로 포커스. Esc로 닫는다
  useEffect(() => {
    if (!sheet) return;
    sheetRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setSheet(false); moreRef.current?.focus(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sheet]);
  useEffect(() => { if (!mobile) setSheet(false); }, [mobile]);
  useEffect(() => { setSheet(false); }, [phase.kind]);
  const closeSheet = () => { setSheet(false); moreRef.current?.focus(); };

  // ── 상태 표시
  const chip: { label: string; icon: ReactNode; tone: string } = (() => {
    switch (phase.kind) {
      case 'rendering': return { label: t.ctx('Shooting', 'photo'), icon: <LoaderCircle size={16} className="lf-phr-spin" aria-hidden />, tone: 'info' };
      case 'saving': return { label: t.ctx('Saving', 'photo'), icon: <LoaderCircle size={16} className="lf-phr-spin" aria-hidden />, tone: 'info' };
      case 'saved': return { label: t.ctx('Saved', 'photo'), icon: <CloudCheck size={16} aria-hidden />, tone: 'success' };
      case 'save_failed': return { label: t.ctx('Save failed', 'photo'), icon: <CloudAlert size={16} aria-hidden />, tone: 'danger' };
      case 'render_failed': return { label: t.ctx('Shot failed', 'photo'), icon: <CloudAlert size={16} aria-hidden />, tone: 'danger' };
      case 'idle': return { label: '', icon: null, tone: 'info' };
    }
  })();
  const stateBox: { tone: string; icon: ReactNode; title: string; body?: string; alert?: boolean; progress?: boolean } | null = (() => {
    switch (phase.kind) {
      case 'rendering': return { tone: 'info', icon: <LoaderCircle size={18} className="lf-phr-spin" aria-hidden />, title: t('The photo is being made. Keep this tab open.') };
      case 'saving': return { tone: 'info', icon: <LoaderCircle size={18} className="lf-phr-spin" aria-hidden />, title: t('Saving to My shots'), progress: true };
      case 'saved': return { tone: 'success', icon: <CloudCheck size={18} aria-hidden />, title: t('Saved to My shots') };
      case 'save_failed': return { tone: 'danger', icon: <CloudAlert size={18} aria-hidden />, title: t('Could not save to your account'), body: t('You can still get the PNG on this device. To use it on your work, save it again.'), alert: true };
      case 'render_failed': return { tone: 'danger', icon: <CloudAlert size={18} aria-hidden />, title: t('Could not make the photo'), body: t('The device may be low on memory.'), alert: true };
      case 'idle': return null;
    }
  })();

  const sizeText = p.width && p.height ? `${p.width} × ${p.height} px · PNG` : '—';
  const modelText = p.modelVersion === null ? '—' : mobile ? t('Model v{n}', { n: p.modelVersion }) : `v${p.modelVersion}`;
  const canZoom = p.imageUrl !== null;

  const renderBtn = (a: Act, variant: 'primary' | 'secondary') => (
    <Button key={a.id} variant={variant} size="lg" fullWidth className="lf-phr-btn" leadingIcon={a.icon} disabled={a.disabled} onClick={a.onClick} data-testid={a.testid}>{a.label}</Button>
  );

  return (
    <section className="lf-phr" data-testid="photo-result" data-phase={phase.kind} aria-label={t('Photo result')}>
      <header className="lf-phr-top">
        <div className="lf-phr-top__l">
          <button type="button" className="lf-phr-back" onClick={p.onBack} aria-label={t('Back to work')} data-testid="photo-back">
            <ArrowLeft size={18} aria-hidden /><span className="lf-phr-back__txt">{t('Back to work')}</span>
          </button>
          <span className="lf-phr-crumb" aria-hidden>/</span>
          <span className="lf-phr-work" title={p.workTitle}>{p.workTitle}</span>
          {p.modelVersion !== null && <span className="lf-phr-badge"><Box size={14} aria-hidden />{t('Model v{n}', { n: p.modelVersion })}</span>}
        </div>
        <h1 className="lf-phr-title">{t('Photo result')}</h1>
        <div className="lf-phr-top__r">
          {phase.kind !== 'idle' && (
            <span className="lf-phr-chip" role="status" data-tone={chip.tone} data-testid="photo-result-state" data-phase={phase.kind}>{chip.icon}<span>{chip.label}</span></span>
          )}
        </div>
      </header>

      <div className="lf-phr-body">
        <div className="lf-phr-view">
          <div className="lf-phr-stage">
            <div
              ref={scrollRef}
              className="lf-phr-scroll"
              data-zoomed={zoomed || undefined}
              tabIndex={zoomed ? 0 : undefined}
              role={zoomed ? 'region' : undefined}
              aria-label={zoomed ? t('Photo viewer. Scroll or drag to look around.') : undefined}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            >
              {p.imageUrl ? (
                <img
                  className="lf-phr-img" data-testid="photo-result-image" src={p.imageUrl} alt={t('Photo result preview')} draggable={false}
                  style={fitW > 0 ? { width: fitW * zoom, height: 'auto', maxWidth: 'none', maxHeight: 'none' } : undefined}
                />
              ) : (
                <div className="lf-phr-ph" data-phase={phase.kind} aria-hidden>
                  {phase.kind === 'render_failed' ? <CloudAlert size={28} /> : <LoaderCircle size={28} className="lf-phr-spin" />}
                </div>
              )}
            </div>
          </div>
          <div className="lf-phr-zoom">
            <button type="button" className="lf-phr-zbtn" aria-label={t('Zoom out')} disabled={!canZoom || zi === 0} onClick={() => setZi((i) => Math.max(0, i - 1))} data-testid="photo-zoom-out"><ZoomOut size={18} aria-hidden /></button>
            <button type="button" className="lf-phr-zbtn lf-phr-zbtn--fit" disabled={!canZoom || zi === 0} onClick={() => setZi(0)} data-testid="photo-zoom-fit">{zi === 0 ? t('Fit') : `${Math.round(zoom * 100)}%`}</button>
            <button type="button" className="lf-phr-zbtn" aria-label={t('Zoom in')} disabled={!canZoom || zi === ZOOMS.length - 1} onClick={() => setZi((i) => Math.min(ZOOMS.length - 1, i + 1))} data-testid="photo-zoom-in"><ZoomIn size={18} aria-hidden /></button>
          </div>
        </div>

        <aside className="lf-phr-side">
          <h2 className="lf-phr-side__h">{t('Photo result')}</h2>
          <dl className="lf-phr-info">
            <div className="lf-phr-info__row" data-row="model"><dt>{t('Model version')}</dt><dd>{modelText}</dd></div>
            <div className="lf-phr-info__row" data-row="size" data-testid="photo-result-size"><dt>{t.ctx('Size', 'photo')}</dt><dd>{sizeText}</dd></div>
            <div className="lf-phr-info__row" data-row="ratio"><dt>{t.ctx('Ratio', 'photo')}</dt><dd>{p.aspectLabel}</dd></div>
          </dl>
          <p className="lf-phr-pinch">{t('Pinch with two fingers to zoom in and look closer.')}</p>
          {stateBox && (
            <div className="lf-phr-box" data-tone={stateBox.tone} role={stateBox.alert ? 'alert' : undefined}>
              <span className="lf-phr-box__icon">{stateBox.icon}</span>
              <div className="lf-phr-box__txt">
                <strong>{stateBox.title}</strong>
                {stateBox.body && <span>{stateBox.body}</span>}
                {stateBox.progress && <span className="lf-phr-prog" aria-hidden />}
              </div>
            </div>
          )}
          {hint && <p className="lf-phr-hint" data-testid="photo-result-hint">{hint}</p>}

          {!mobile && (
            <div className="lf-phr-acts">
              {primary && renderBtn(primary, 'primary')}
              {rest.map((a) => renderBtn(a, 'secondary'))}
              {backLink && (
                <button type="button" className="lf-phr-link" onClick={p.onBack} data-testid={backAct.testid}>
                  <ArrowLeft size={16} aria-hidden />{backAct.label}
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {mobile && (primary || sheetActs.length > 0) && (
        <div className="lf-phr-bar">
          {primary ? renderBtn(primary, 'primary') : <span className="lf-phr-bar__sp" />}
          {sheetActs.length > 0 && (
            <button ref={moreRef} type="button" className="lf-phr-more" aria-label={t('More actions')} aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet((v) => !v)} data-testid="photo-result-more">
              <Ellipsis size={20} aria-hidden />
            </button>
          )}
        </div>
      )}
      {mobile && sheet && (
        <>
          <div className="lf-phr-scrim" onClick={closeSheet} aria-hidden />
          <div ref={sheetRef} className="lf-phr-sheet" role="dialog" aria-label={t('More actions')}>
            {sheetActs.map((a) => (
              <button key={a.id} type="button" className="lf-phr-sheet__item" disabled={a.disabled} data-testid={a.testid} onClick={() => { setSheet(false); a.onClick(); }}>
                {a.icon}<span>{a.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
