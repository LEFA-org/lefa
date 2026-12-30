// 고른 것의 툴바 (슬라이스 B — FT-B01 · B06 · B07 · BM01~BM03): 글자 = Edit · Style · Animation · Duplicate · Lock · Delete, 요소 = Opacity · Duplicate · Lock · Delete,
// 장면 = Split · Length · Transition · Duplicate scene · Delete scene. 컴퓨터는 고른 것 위에 떠 있고(variant "float"), 폰은 아래에 붙는다("dock" — 칸 76 × 56, 모두 44px 이상).
// 모든 단추에 이름이 있다 (role="toolbar" · 화살표 키로 옮긴다). 하는 일은 편집기의 다른 곳(타임라인 · 패널)과 같은 ops — 되돌리기 한 단계
import { Copy, Lock, LockOpen, Pencil, Scissors, Sparkles, Timer, Trash2, Type, Blend, Droplet } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Tooltip } from 'ultima-ds';
import type { Clip, ProjectSnapshot, Track } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import { requestPanelTab, requestTextPart, type TextPart } from './text-part-bus';
import { selectionActions } from './timeline-actions';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';

export type ToolbarEdit = { selection: EditorSelection; select: (s: EditorSelection) => void; dispatch: (op: EditorOp) => OpOutcome; report?: (r: OpOutcome) => void };
type Act = { id: string; label: string; icon: ReactNode; run: () => void; on?: boolean; danger?: boolean; testId: string; disabled?: boolean; hint?: string };

/** 패널의 칸으로: 컴퓨터는 패널이 이미 있어 그 자리로, 폰은 시트를 연 뒤 그 묶음으로 (text-part-bus) */
const goText = (part: TextPart, phone: boolean) => requestTextPart(part, { openSheet: phone });
const focusScene = (suffix: 'len' | 'tr', tries = 8, first = true) => {
  if (first) requestPanelTab('scene');
  const el = document.querySelector<HTMLElement>(`.lf-mle-inspector [id$="-${suffix}"], .lf-mle-phone [id$="-${suffix}"]`);
  if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); return; }
  if (tries > 0) setTimeout(() => focusScene(suffix, tries - 1, false), 80); // 장면 탭이 아직 안 그려졌을 수 있다
};

export function SelectionToolbar({ snapshot: s, frame, edit, variant, name, style }: { snapshot: ProjectSnapshot; frame: number; edit: ToolbarEdit; variant: 'float' | 'dock'; name: string; style?: React.CSSProperties }) {
  const t = useT(); const phone = variant === 'dock';
  const report = edit.report ?? (() => undefined);
  const act = selectionActions({ snapshot: s, selection: edit.selection, frame, dispatch: edit.dispatch, select: edit.select, report });
  const clip: Clip | null = act.selClip; const track: Track | null = act.selTrack;
  const [opacityOpen, setOpacityOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const locked = !!clip && (!!track?.locked || clip.locked);
  // Split은 재생 헤드의 장면을 나눈다 — 헤드가 고른 장면 밖이면 (폰의 아래 띠) 이름과 다른 장면이 나뉘므로 끈다
  const outside = !!act.selScene && (frame < act.selScene.startFrame || frame >= act.selScene.startFrame + act.selScene.durationFrames);
  const lockToggle = () => { if (clip) report(edit.dispatch({ type: 'update-clip', clipId: clip.id, patch: { locked: !clip.locked } })); };

  let acts: Act[] = [];
  if (clip && track?.type === 'text') {
    acts = [
      { id: 'edit', label: t('Edit text'), icon: <Pencil size={16} />, run: () => goText('words', phone), testId: 'sel-edit', disabled: locked },
      { id: 'style', label: t('Style'), icon: <Type size={16} />, run: () => goText('style', phone), testId: 'sel-style', disabled: locked },
      { id: 'anim', label: t('Animation'), icon: <Sparkles size={16} />, run: () => goText('animation', phone), testId: 'sel-animation', disabled: locked },
    ];
  } else if (clip && track?.type === 'overlay') {
    acts = [{ id: 'opacity', label: t('Opacity'), icon: <Droplet size={16} />, run: () => setOpacityOpen((v) => !v), on: opacityOpen, testId: 'sel-opacity', disabled: locked }];
  }
  if (clip) acts = [...acts,
    { id: 'dup', label: t.ctx('Duplicate', 'action'), icon: <Copy size={16} />, run: act.duplicate, testId: 'sel-duplicate' },
    { id: 'lock', label: clip.locked ? t('Unlock') : t('Lock'), icon: clip.locked ? <Lock size={16} /> : <LockOpen size={16} />, run: lockToggle, on: clip.locked, testId: 'sel-lock', disabled: !!track?.locked, hint: track?.locked ? t('The whole row is locked. Unlock it on the timeline.') : undefined },
    { id: 'del', label: t('Delete'), icon: <Trash2 size={16} />, run: act.remove, danger: true, testId: 'sel-delete', disabled: locked },
  ];
  else if (act.selScene) acts = [
    { id: 'split', label: t('Split'), icon: <Scissors size={16} />, run: act.split, testId: 'sel-split', disabled: outside },
    { id: 'len', label: t('Length'), icon: <Timer size={16} />, run: () => focusScene('len'), testId: 'sel-length' },
    { id: 'tr', label: t('Transition'), icon: <Blend size={16} />, run: () => focusScene('tr'), testId: 'sel-transition' },
    { id: 'dup', label: t('Duplicate scene'), icon: <Copy size={16} />, run: act.duplicate, testId: 'sel-duplicate' },
    { id: 'del', label: t('Delete scene'), icon: <Trash2 size={16} />, run: act.remove, danger: true, testId: 'sel-delete', disabled: s.scenes.length <= 1 },
  ];
  if (!acts.length) return null;

  const key = (e: KeyboardEvent) => {
    const items = [...(bar.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]; const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key]; if (next === undefined || i < 0) return;
    e.preventDefault(); e.stopPropagation(); items[(next + items.length) % items.length]?.focus();
  };
  return (
    <div className="lf-mle-seltb" data-variant={variant} style={style}>
      <div ref={bar} className="lf-mle-seltb__bar" role="toolbar" aria-label={t('Actions for {name}', { name })} data-testid="selection-toolbar" onKeyDown={key} onPointerDown={(e) => e.stopPropagation()}>
        <span className="lf-mle-seltb__name lf-clamp1" aria-hidden>{name}</span>
        {acts.map((a) => {
          const btn = (
            <button key={a.id} type="button" className="lf-mle-seltb__btn" aria-label={a.label} aria-pressed={a.on === undefined ? undefined : a.on} data-danger={a.danger || undefined} disabled={a.disabled}
              data-testid={a.testId} onClick={a.run}>{a.icon}{phone && <span aria-hidden>{a.label}</span>}</button>
          );
          return phone ? btn : <Tooltip key={a.id} content={a.hint ?? a.label}>{btn}</Tooltip>;
        })}
      </div>
      {opacityOpen && clip && track?.type === 'overlay' && (
        <label className="lf-mle-seltb__opacity">
          <span>{t('Opacity')}</span>
          <input type="range" min={0} max={100} step={5} value={Math.round(clip.opacity * 100)} aria-valuetext={`${Math.round(clip.opacity * 100)}%`} data-testid="sel-opacity-range"
            onChange={(e) => report(edit.dispatch({ type: 'update-clip', clipId: clip.id, patch: { opacity: Number(e.currentTarget.value) / 100 }, coalesceKey: `sel-op:${clip.id}` }))} />
        </label>
      )}
    </div>
  );
}
