// 서브모델별 조립 방향 (슬라이스 W2-C · 디자인 D9 ED21~ED25 · EDM09 · EDM10): "Each submodel flies in from…" 한 줄 + 접힌 "Customize per submodel" 목록.
// Template의 Build 줄(editor-shell/build-section)과 Fine-tune Model 탭(ModelPanel)이 이 하나를 같이 쓴다 — 값은 장면 그래프의 AnimationTrack.directions에만 있고, 여기는 읽어서 보이고 콜백으로 고치게 한다.
// 데스크톱의 방향 고르기는 떠 있는 패널, 폰(sheet)은 바닥 시트 (EDM10)
import { ArrowDown, ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronDown, ChevronRight, Info, Maximize2, RotateCcw, Search, TriangleAlert } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, Input, Popover } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { DIRECTION_ORDER, SUBMODEL_LIST_CONFIG, type AnimationDirection, type BuildDirections } from '@api/lib/media-scene';
import '@/styles/media-subdir.css';

const ICON: Record<AnimationDirection, ReactNode> = {
  above: <ArrowUp size={16} />, below: <ArrowDown size={16} />, left: <ArrowLeft size={16} />, right: <ArrowRight size={16} />,
  front: <ArrowDownLeft size={16} />, back: <ArrowUpRight size={16} />, outward: <Maximize2 size={16} />,
};
/** 방향의 이름 (영어 문장이 번역 키) */
export const directionName = (t: T, d: AnimationDirection): string => t.ctx({ above: 'Above', below: 'Below', left: 'Left', right: 'Right', front: 'Front', back: 'Back', outward: 'Outward' }[d], 'build');

export type DirectionsState = 'loading' | 'failed' | 'single' | 'ready';
export type SubmodelDirectionsProps = {
  state: DirectionsState;
  /** 파일에 실제 조립 단계가 있다 — 순서는 단계를 따르고 방향은 어디서 오는지만 바꾼다는 안내 한 줄 */
  stepsNote: boolean;
  view: BuildDirections | null;
  /** 목록이 없을 때(loading · failed · single) 보이는 트랙 방향 */
  trackDirection: AnimationDirection;
  /** "Auto"가 뜻하는 방향 (템플릿이 정하는 — 서브모델이 둘 이상이면 바깥) */
  auto: AnimationDirection;
  /** "Each submodel flies in from…" 줄을 보일지 (Fine-tune은 아래 Motion의 Direction 칸이 이미 있다) */
  showTrack: boolean;
  /** 방향 제목 옆에 붙일 표시 (Build 묶음의 Auto · "N set by you") */
  badge?: ReactNode;
  /** 폰: 방향 고르기를 바닥 시트로 · 손가락 크기 */
  sheet: boolean;
  /** null = Auto */
  onTrack: (d: AnimationDirection | null) => void;
  onSet: (submodel: number, d: AnimationDirection | null) => void;
  onReset: () => void;
};

export function SubmodelDirections({ state, stepsNote, view, trackDirection, auto, showTrack, badge, sheet, onTrack, onSet, onReset }: SubmodelDirectionsProps) {
  const t = useT();
  const track = view?.trackDirection ?? trackDirection;
  return (
    <div className="lf-sd" data-testid="submodel-directions" data-state={state} data-sheet={sheet || undefined}>
      {stepsNote && <p className="lf-sd__note" data-testid="sd-steps"><Info size={16} aria-hidden /><span>{t('Order follows the file’s build steps. Direction only changes where each submodel comes from.')}</span></p>}
      {showTrack && (
        <div className="lf-sd__track">
          {badge ? <span className="lf-sd-build__head"><span className="lf-sd__label">{t('Each submodel flies in from…')}</span>{badge}</span>
            : <span className="lf-sd__label">{t('Each submodel flies in from…')}</span>}
          <DirectionPicker title={t('Each submodel flies in from…')} value={track === auto ? null : track} base={auto} auto={auto} sheet={sheet}
            disabled={state === 'loading'} testId="sd-track" onPick={onTrack} />
        </div>
      )}
      {view && view.set > 0 && view.trackDirection !== view.autoDirection && <p className="lf-sd__hint" data-testid="sd-kept">{t('Submodels you set keep their own direction.')}</p>}
      {state === 'loading' && (
        <div className="lf-sd__loading" data-testid="sd-loading">
          <span className="lf-sd__reading" role="status"><span className="lf-sd__spin" aria-hidden />{t('Reading submodels from your file…')}</span>
          {[0, 1, 2].map((i) => <span key={i} className="lf-sd__skel" aria-hidden />)}
        </div>
      )}
      {state === 'failed' && <p className="lf-sd__warn" data-testid="sd-failed"><TriangleAlert size={16} aria-hidden /><span>{t('Couldn’t read the submodels from your 3D model.')}</span></p>}
      {state === 'single' && <p className="lf-sd__note" data-testid="sd-single"><Info size={16} aria-hidden /><span>{t('This model is one piece, so every brick flies in the same way. Nothing to customize.')}</span></p>}
      {state === 'ready' && view && <List view={view} sheet={sheet} onSet={onSet} onReset={onReset} />}
    </div>
  );
}

function List({ view, sheet, onSet, onReset }: { view: BuildDirections; sheet: boolean; onSet: SubmodelDirectionsProps['onSet']; onReset: () => void }) {
  const t = useT(); const [open, setOpen] = useState(false); const [q, setQ] = useState('');
  const uid = useId().replace(/[^A-Za-z0-9-]/g, ''); const bodyId = `${uid}-body`;
  const C = SUBMODEL_LIST_CONFIG;
  const named = view.rows.map((r, i) => ({ ...r, label: r.name ?? t('Submodel {n}', { n: i + 1 }) }));
  const needle = q.trim().toLowerCase();
  const shown = needle ? named.filter((r) => r.label.toLowerCase().includes(needle)) : named;
  const total = named.length;
  return (
    <div className="lf-sd__list-wrap">
      <button type="button" className="lf-sd__toggle" aria-expanded={open} aria-controls={open ? bodyId : undefined} data-testid="sd-toggle" onClick={() => setOpen(!open)}>
        <span className="lf-sd__chev" aria-hidden>{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
        <span className="lf-sd__toggle-t">{t('Customize per submodel')}</span>
        <span className="lf-sd__count" data-testid="sd-total">{total}</span>
      </button>
      {open && (
        <div id={bodyId} className="lf-sd__body" data-testid="sd-body">
          {/* 8개를 넘으면 검색창이 Reset all 줄을 같이 쓴다 (ED24), 아니면 "n of N set" 줄 */}
          <div className="lf-sd__bar" data-search={total > C.searchAbove || undefined}>
            {total > C.searchAbove
              ? <Input aria-label={t('Find a submodel')} placeholder={t('Find a submodel')} value={q} size={sheet ? 'lg' : 'md'} leadingIcon={<Search size={14} />} data-testid="sd-search"
                  onChange={(e) => setQ(e.currentTarget.value)} />
              : <span className="lf-caption" data-testid="sd-set-count">{t('{n} of {total} set', { n: view.set, total })}</span>}
            <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!view.set && !view.stale} onClick={onReset} data-testid="sd-reset">{t.ctx('Reset all', 'build')}</Button>
          </div>
          {view.stale > 0 && <p className="lf-sd__warn" data-testid="sd-stale"><TriangleAlert size={16} aria-hidden /><span>{t('Some directions are for submodels this model does not have. Reset all clears them.')}</span></p>}
          {shown.length ? (
            <ul className="lf-sd__list" data-testid="sd-list" data-scroll={shown.length > C.visibleRows || undefined} {...(shown.length > C.visibleRows ? { tabIndex: 0, 'aria-label': t('Customize per submodel') } : {})}>
              {shown.map((r) => (
                <li key={r.key} className="lf-sd__row" data-testid="sd-row" data-submodel={r.id} data-direction={r.direction ?? 'default'} data-set={r.direction ? '' : undefined}>
                  <span className="lf-sd__name" title={r.label}>
                    {r.direction && <span className="lf-sd__dot" role="img" aria-label={t.ctx('Set by you', 'build')} data-testid="sd-dot" />}
                    <span className="lf-sd__text">{r.label}</span>
                  </span>
                  <DirectionPicker title={t('{name} flies in from…', { name: r.label })} heading={r.label} value={r.direction} base={view.trackDirection} auto={null} sheet={sheet}
                    ariaName={r.label} testId="sd-chip" onPick={(d) => onSet(r.id, d)} />
                </li>
              ))}
            </ul>
          ) : <p className="lf-caption" data-testid="sd-none">{t('No submodel has that name.')}</p>}
          {total > C.visibleRows && !needle && <p className="lf-caption lf-sd__foot" data-testid="sd-foot">{t('Showing {n} of {total}. Scroll or search to find the rest.', { n: C.visibleRows, total })}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * 방향 칩 하나 + 고르는 패널. value null = 정하지 않음("Default" — 줄 / "Auto" — 트랙 줄): base가 실제 방향.
 * auto가 있으면 (트랙 줄) 맨 위 칸이 "Auto"이고 그 방향이 힌트, 없으면 "Default"와 base가 힌트
 */
function DirectionPicker({ title, heading, value, base, auto, sheet, disabled, ariaName, testId, onPick }: {
  title: string; heading?: string; value: AnimationDirection | null; base: AnimationDirection; auto: AnimationDirection | null; sheet: boolean; disabled?: boolean; ariaName?: string;
  testId: string; onPick: (d: AnimationDirection | null) => void;
}) {
  const t = useT(); const [open, setOpen] = useState(false); const chip = useRef<HTMLButtonElement>(null);
  const isTrack = ariaName === undefined;
  const shownDir = value ?? base;
  const text = value ? directionName(t, value) : isTrack ? t('Auto · {name}', { name: directionName(t, base) }) : t.ctx('Default', 'build');
  // 고른 뒤 포커스를 칩으로 (Popover는 Esc · 바깥 클릭에서만 돌려준다 — 키보드로 고르면 긴 목록에서 자리를 잃는다)
  const pick = (d: AnimationDirection | null) => { setOpen(false); requestAnimationFrame(() => chip.current?.focus()); if (d !== value) onPick(d); };
  const trigger = (
    <button ref={chip} type="button" className="lf-sd__chip" data-testid={testId} data-value={value ?? 'default'} disabled={disabled}
      aria-label={t('{name}: {direction}', { name: ariaName ?? t('Each submodel flies in from…'), direction: text })}
      {...(sheet ? { 'aria-haspopup': 'dialog' as const, onClick: () => setOpen(true) } : {})}>
      <span className="lf-sd__chip-icon" aria-hidden>{ICON[shownDir]}</span>
      <span className="lf-sd__chip-t">{text}</span>
      <ChevronDown size={14} aria-hidden />
    </button>
  );
  const items = (
    <div className="lf-sd__pick" data-testid="sd-picker">
      <p className="lf-sd__pick-t">{title}</p>
      <p className="lf-caption">{t('Pick where the part starts before it snaps into place.')}</p>
      <ul className="lf-sd__opts">
        <li>
          <button type="button" className="lf-sd__opt" aria-pressed={value === null} data-testid="sd-opt-default" onClick={() => pick(null)}>
            <RotateCcw size={16} aria-hidden /><span className="lf-sd__opt-t">{isTrack ? t.ctx('Auto', 'build') : t.ctx('Default', 'build')}</span>
            <span className="lf-sd__opt-hint">{directionName(t, auto ?? base)}</span>{value === null && <Check size={16} aria-hidden />}
          </button>
        </li>
      </ul>
      <ul className="lf-sd__opts lf-sd__opts--dirs">
        {DIRECTION_ORDER.map((d) => (
          <li key={d}>
            <button type="button" className="lf-sd__opt" aria-pressed={value === d} data-testid={`sd-opt-${d}`} onClick={() => pick(d)}>
              <span aria-hidden>{ICON[d]}</span><span className="lf-sd__opt-t">{directionName(t, d)}</span>
              {d === 'outward' && <span className="lf-sd__opt-hint">{t('from the centre')}</span>}{value === d && <Check size={16} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
  if (sheet) {
    return <>
      {trigger}
      {open && <Dialog open onOpenChange={setOpen} title={heading ?? t('Build')} closeLabel={t('Close')} className="lf-mq-sheet lf-sd-sheet">{items}</Dialog>}
    </>;
  }
  return <Popover open={open} onOpenChange={setOpen} width={300} placement="bottom-end" aria-label={title} className="lf-sd-pop" trigger={trigger}>{items}</Popover>;
}
