// 3D 뷰어 테두리 (Edges · VE01–VE07 · VM01–VM03): 도구 줄의 단추 → 끔 · 얇게 · 또렷하게를 고르는 작은 창 (휴대폰에서는 아래에서 올라오는 시트).
// 고른 단계는 이 기기에 기억한다 (localStorage — 못 써도 화면은 그대로 바뀐다). 단계 · 기억하는 규칙은 @lefa/viewer/edge-look
import { Box, Info } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { IconButton, Tooltip } from 'ultima-ds';
import { DEFAULT_EDGES, EDGE_MODES, readEdgeChoice, writeEdgeChoice, type EdgeMode } from '@lefa/viewer/edge-look';
import { useT } from '@/lib/i18n';
import '@/styles/viewer-edges.css';

// 아래 영어 문구는 그릴 때 t()로 옮긴다 (단계 이름은 '|edges' 문맥 — 다른 화면의 Off · Bold와 뜻이 다르다)
export const EDGE_LABEL: Record<EdgeMode, string> = { off: 'Off', thin: 'Thin', bold: 'Bold' };
/** 작품 주인이 정한 기본값을 알려 주는 문장 (단계마다 한 문장 — 번역에서 조사를 붙이지 않게) */
const OWNER_NOTE: Record<EdgeMode, string> = {
  off: 'Remembered on this device. The creator’s default is Off.',
  thin: 'Remembered on this device. The creator’s default is Thin.',
  bold: 'Remembered on this device. The creator’s default is Bold.',
};
export const ownerNote = (owner: EdgeMode | null | undefined) => (owner ? OWNER_NOTE[owner] : 'Remembered on this device.');
const PHONE = '(max-width: 640px)';

const storage = () => { try { return window.localStorage; } catch { return null; } };

/**
 * 이 기기에서 고른 테두리 단계. 처음(서버 그림 · 저장값을 읽기 전)은 주인 기본값 → 얇게. 바꾸면 이 기기에 기억한다.
 * picked: 이 화면에서 직접 골랐는지 (큰 모델에서 자동으로 끈 것을 다시 켤지 정할 때)
 */
export function useEdgeChoice(ownerDefault?: EdgeMode | null) {
  const [mode, setMode] = useState<EdgeMode>(ownerDefault ?? DEFAULT_EDGES);
  const [picked, setPicked] = useState(false);
  useEffect(() => { const saved = readEdgeChoice(storage()); if (saved) setMode(saved); }, []);
  const choose = useCallback((m: EdgeMode) => { setMode(m); setPicked(true); writeEdgeChoice(storage(), m); }, []);
  return { mode, choose, picked };
}

/** 한 단계의 작은 선 그림: 끔은 점선, 얇게는 가는 선, 또렷하게는 굵은 선 (색에만 기대지 않는다) */
function Glyph({ mode }: { mode: EdgeMode }) {
  return (
    <svg width="18" height="8" viewBox="0 0 18 8" aria-hidden className="lf-edges__glyph">
      <line x1="1" y1="4" x2="17" y2="4" stroke="currentColor" strokeLinecap="round" strokeWidth={mode === 'bold' ? 3 : 1.5} strokeDasharray={mode === 'off' ? '2.5 3' : undefined} />
    </svg>
  );
}

/** 끔 · 얇게 · 또렷하게 (role=radiogroup): 화살표로 옮기며 고른다. 고른 것은 테두리 + 굵은 글자 */
export function EdgeLevels({ value, onChange, label, autoFocus, name }: { value: EdgeMode; onChange: (m: EdgeMode) => void; label: string; autoFocus?: boolean; name?: string }) {
  const t = useT();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => { if (autoFocus) refs.current[EDGE_MODES.indexOf(value)]?.focus(); }, [autoFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: React.KeyboardEvent, i: number) => {
    const n = EDGE_MODES.length;
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); onChange(EDGE_MODES[j]!); refs.current[j]?.focus();
  };
  return (
    <div className="lf-edges__levels" role="radiogroup" aria-label={label} data-name={name}>
      {EDGE_MODES.map((m, i) => (
        <button key={m} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={value === m} tabIndex={value === m ? 0 : -1}
          className="lf-edges__level" data-on={value === m || undefined} onClick={() => onChange(m)} onKeyDown={(e) => key(e, i)}>
          <Glyph mode={m} /><span>{t.ctx(EDGE_LABEL[m], 'edges')}</span>
        </button>
      ))}
    </div>
  );
}

type Props = {
  value: EdgeMode; onChange: (m: EdgeMode) => void;
  /** 작은 창 아래의 안내 (영어 키 — 여기서 옮긴다) */
  note: string;
  /** 큰 모델이라 자동으로 꺼 둔 상태: 단추에 점, 창에 "Off automatically"와 "Turn on anyway" */
  autoOff?: boolean; onTurnOn?: () => void;
  /** 작은 창을 이 요소 안에 띄운다 (3D 무대 — 전체 화면에서도 보이게). 없으면 문서에 */
  within?: RefObject<HTMLElement | null>;
  /** 단추 모양: 무대 도구 줄 · 스튜디오 미리보기 도구 줄 · 미리보기 위에 떠 있는 단추 · 글자가 있는 단추(버전 비교) */
  look?: 'stage' | 'mp' | 'float' | 'labelled';
  /** 창이 단추 위(도구 줄이 아래) · 아래(머리글) */
  placement?: 'up' | 'down';
};

export function EdgesControl({ value, onChange, note, autoOff, onTurnOn, within, look = 'stage', placement = 'up' }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const [sheet, setSheet] = useState(false);
  const btn = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback((focus = true) => { setOpen(false); if (focus) btn.current?.focus(); }, []);

  // 창 자리: 단추를 기준으로 (무대 안이면 무대 기준 좌표). 휴대폰은 아래 시트
  const place = useCallback(() => {
    const b = btn.current; if (!b) return;
    const phone = matchMedia(PHONE).matches; setSheet(phone);
    const host = within?.current ?? null;
    const box = host ? host.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight, right: innerWidth, bottom: innerHeight };
    if (phone) { setPos({ position: host ? 'absolute' : 'fixed', left: 0, right: 0, bottom: 0 }); return; }
    const r = b.getBoundingClientRect(); const w = Math.min(300, box.width - 16);
    const left = Math.max(8, Math.min(box.width - w - 8, r.left + r.width / 2 - box.left - w / 2));
    setPos(placement === 'up'
      ? { position: host ? 'absolute' : 'fixed', left, width: w, bottom: box.bottom - r.top + 8 }
      : { position: host ? 'absolute' : 'fixed', left, width: w, top: r.bottom - box.top + 8 });
  }, [within, placement]);
  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { const n = e.target as Node; if (!panel.current?.contains(n) && !btn.current?.contains(n)) close(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true); addEventListener('resize', place);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); removeEventListener('resize', place); };
  }, [open, close, place]);

  const trigger = look === 'labelled'
    ? <button ref={btn} type="button" className="lf-edges__labelled" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} data-on={open || undefined} onClick={() => setOpen(!open)}><Box size={14} aria-hidden />{t('Edges')}{autoOff && <i className="lf-edges__dot" aria-hidden />}</button>
    : look === 'stage'
      ? <IconButton ref={btn} size="sm" variant="ghost" className="lf-edges__btn" data-on={open || undefined} icon={<Box size={16} />} aria-label={t('Edges')} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} />
      : <button ref={btn} type="button" className={look === 'mp' ? 'lf-mp__tool lf-edges__btn' : 'lf-edges__float'} aria-label={t('Edges')} title={t('Edges')} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} data-on={open || undefined} onClick={() => setOpen(!open)}><Box size={16} aria-hidden /></button>;

  const body = open && pos && (
    <div ref={panel} id={id} className="lf-edges__panel" data-sheet={sheet || undefined} role="dialog" aria-labelledby={`${id}-title`} style={pos}>
      <div className="lf-edges__head">
        <b id={`${id}-title`}>{t('Edges')}</b>
        {autoOff && value !== 'off' && <span className="lf-edges__badge">{t('Off automatically')}</span>}
        {sheet && <button type="button" className="lf-edges__done" onClick={() => close()}>{t('Done')}</button>}
      </div>
      <p className="lf-edges__desc">{t('Dark lines along each part’s hard edges.')}</p>
      <EdgeLevels value={autoOff ? 'off' : value} onChange={onChange} label={t('Edges')} autoFocus />
      {autoOff ? (
        <div className="lf-edges__auto" role="note">
          <span>{t('Edges are off because this model is large.')}</span>
          <button type="button" className="lf-edges__turnon" onClick={onTurnOn}>{t('Turn on anyway')}</button>
        </div>
      ) : <p className="lf-edges__note"><Info size={14} aria-hidden />{t(note)}</p>}
    </div>
  );
  return (
    <span className="lf-edges" data-look={look}>
      {look === 'stage' ? <Tooltip content={t('Edges')}>{trigger}</Tooltip> : trigger}
      {look === 'stage' && autoOff && <i className="lf-edges__dot" aria-hidden />}
      {body && (within?.current ? createPortal(body, within.current) : typeof document !== 'undefined' ? createPortal(body, document.body) : null)}
    </span>
  );
}
