// 편집기 단축키 (슬라이스 A · FT-A07): 정의는 이 표 한 곳 — 키보드 처리(EditorShell)와 "Keyboard shortcuts" 시트가 같은 표를 읽는다. 시트가 코드와 어긋날 수 없다.
// 글자를 쓰는 중이거나 대화상자가 열려 있으면 키가 동작하지 않는다 (isTypingTarget). Alt+←/→(클립 옮기기 · 끝 자르기)는 고른 클립이 받아서 표에는 보여 주기만 한다 (local)
import { Fragment, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import '@/styles/media-ft-timeline.css';

/** 키 하나. key는 KeyboardEvent.key(소문자). mod = ⌘ 또는 Ctrl. shift · alt는 true/false로 적으면 그대로 맞아야 하고, 적지 않으면 상관없다 (alt는 안 눌러야) */
export type Chord = { key: string; mod?: boolean; shift?: boolean; alt?: boolean };
export type ShortcutGroup = 'Playback' | 'Editing' | 'Clips' | 'Timeline' | 'History';
export type ShortcutId =
  | 'play' | 'frame-step' | 'second-step' | 'jump' | 'split' | 'cut-before' | 'cut-after' | 'delete' | 'ripple' | 'duplicate' | 'copy' | 'paste'
  | 'move-clip' | 'trim-end' | 'marker' | 'snap' | 'zoom-in' | 'zoom-out' | 'help' | 'undo' | 'redo';
export type Shortcut = {
  id: ShortcutId; group: ShortcutGroup; label: string;
  /** 시트에 한 줄로 보이는 키들 ("←  /  →") — 시트의 줄 하나가 이 chords 전체 */
  chords: Chord[];
  /** 고른 클립이 받는 키 (전역 처리는 건너뛴다) */
  local?: true;
  /** 시트에는 안 보이고 같은 일을 하는 다른 키 (Backspace · = ) */
  also?: Chord[];
};

const del = (shift: boolean): Chord[] => [{ key: 'delete', shift }];
export const SHORTCUTS: Shortcut[] = [
  { id: 'play', group: 'Playback', label: 'Play or pause', chords: [{ key: ' ' }] },
  { id: 'frame-step', group: 'Playback', label: 'One frame back / forward', chords: [{ key: 'arrowleft', shift: false }, { key: 'arrowright', shift: false }] },
  { id: 'second-step', group: 'Playback', label: 'One second back / forward', chords: [{ key: 'arrowleft', shift: true }, { key: 'arrowright', shift: true }] },
  { id: 'jump', group: 'Playback', label: 'Jump to start / end', chords: [{ key: 'home' }, { key: 'end' }] },
  { id: 'split', group: 'Editing', label: 'Split at playhead', chords: [{ key: 's' }] },
  { id: 'cut-before', group: 'Editing', label: 'Cut before playhead', chords: [{ key: 'q' }] },
  { id: 'cut-after', group: 'Editing', label: 'Cut after playhead', chords: [{ key: 'w' }] },
  { id: 'delete', group: 'Editing', label: 'Delete', chords: del(false), also: [{ key: 'backspace', shift: false }] },
  { id: 'ripple', group: 'Editing', label: 'Ripple delete', chords: del(true), also: [{ key: 'backspace', shift: true }] },
  { id: 'duplicate', group: 'Clips', label: 'Duplicate scene or clip', chords: [{ key: 'd', mod: true }] },
  { id: 'copy', group: 'Clips', label: 'Copy', chords: [{ key: 'c', mod: true }] },
  { id: 'paste', group: 'Clips', label: 'Paste', chords: [{ key: 'v', mod: true }] },
  { id: 'move-clip', group: 'Clips', label: 'Move the clip', chords: [{ key: 'arrowleft', alt: true }, { key: 'arrowright', alt: true }], local: true },
  { id: 'trim-end', group: 'Clips', label: 'Trim the end', chords: [{ key: 'arrowleft', alt: true, shift: true }, { key: 'arrowright', alt: true, shift: true }], local: true },
  { id: 'marker', group: 'Timeline', label: 'Add marker', chords: [{ key: 'm' }] },
  { id: 'snap', group: 'Timeline', label: 'Snap on or off', chords: [{ key: 'n' }] },
  { id: 'zoom-in', group: 'Timeline', label: 'Zoom in', chords: [{ key: '+' }], also: [{ key: '=' }] },
  { id: 'zoom-out', group: 'Timeline', label: 'Zoom out', chords: [{ key: '-' }] },
  { id: 'help', group: 'Timeline', label: 'Show this list', chords: [{ key: '?' }] },
  { id: 'undo', group: 'History', label: 'Undo', chords: [{ key: 'z', mod: true, shift: false }] },
  { id: 'redo', group: 'History', label: 'Redo', chords: [{ key: 'z', mod: true, shift: true }], also: [{ key: 'y', mod: true }] },
];

/** 시트의 줄: 복사와 붙여넣기, 확대와 축소는 한 줄로 */
const ROWS: { label: string; ids: ShortcutId[]; group: ShortcutGroup }[] = (() => {
  const rows: { label: string; ids: ShortcutId[]; group: ShortcutGroup }[] = [];
  for (const d of SHORTCUTS) {
    if (d.id === 'paste' || d.id === 'zoom-out') continue;
    if (d.id === 'copy') rows.push({ label: 'Copy / paste', ids: ['copy', 'paste'], group: d.group });
    else if (d.id === 'zoom-in') rows.push({ label: 'Zoom in / out', ids: ['zoom-in', 'zoom-out'], group: d.group });
    else rows.push({ label: d.label, ids: [d.id], group: d.group });
  }
  return rows;
})();

const sameKey = (e: KeyboardEvent | ReactKeyboardEvent, c: Chord) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!!c.mod !== mod || !!c.alt !== e.altKey) return false;
  if (c.shift !== undefined && c.shift !== e.shiftKey) return false;
  return e.key.toLowerCase() === c.key;
};
/** 이 키가 무슨 단축키인지 (local은 전역에서 건너뛴다) */
export function matchShortcut(e: KeyboardEvent | ReactKeyboardEvent): ShortcutId | null {
  for (const d of SHORTCUTS) if (!d.local && [...d.chords, ...(d.also ?? [])].some((c) => sameKey(e, c))) return d.id;
  return null;
}

/** 글자를 쓰는 중이거나 대화상자 안이면 단축키를 받지 않는다 */
export const isTypingTarget = (el: EventTarget | null) => !!(el as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]');

const CAP: Record<string, string> = { arrowleft: '←', arrowright: '→', ' ': 'Space', home: 'Home', end: 'End', delete: '⌫', '-': '−' };
const capOf = (c: Chord): string[] => [...(c.mod ? ['⌘'] : []), ...(c.alt ? ['Alt'] : []), ...(c.shift ? ['Shift'] : []), CAP[c.key] ?? c.key.toUpperCase()];
const Keys = ({ chords }: { chords: Chord[] }) => {
  // 수식 키가 모두 같으면 한 번만 ("Alt  ←  /  →"), 다르면 각각 ("Shift ← / Shift →")
  const parts = chords.map((c) => ({ mods: capOf(c).slice(0, -1), key: capOf(c).at(-1)! }));
  const same = parts.every((p) => p.mods.join() === parts[0]!.mods.join());
  const Cap = ({ k }: { k: string }) => <kbd className="lf-ftl-key">{k}</kbd>;
  if (same) return <span className="lf-ftl-keys-row">{parts[0]!.mods.map((m) => <Cap key={m} k={m} />)}{parts.map((p, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>/</span>}<Cap k={p.key} /></Fragment>)}</span>;
  return <span className="lf-ftl-keys-row">{parts.map((p, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>/</span>}{p.mods.map((m) => <Cap key={m} k={m} />)}<Cap k={p.key} /></Fragment>)}</span>;
};
/** 메뉴 · 툴팁에 붙는 짧은 표기 ("⌘D") */
export const shortcutHint = (id: ShortcutId): string => { const d = SHORTCUTS.find((x) => x.id === id)!; return capOf(d.chords[0]!).join(''); };
/** aria-keyshortcuts 값 */
export const ariaShortcut = (id: ShortcutId): string => { const c = SHORTCUTS.find((x) => x.id === id)!.chords[0]!; return [...(c.mod ? ['Control'] : []), ...(c.alt ? ['Alt'] : []), ...(c.shift ? ['Shift'] : []), c.key === ' ' ? 'Space' : c.key === 'delete' ? 'Delete' : c.key.toUpperCase()].join('+'); };

const COLUMNS: ShortcutGroup[][] = [['Playback', 'Editing'], ['Clips', 'Timeline', 'History']];

/** "Keyboard shortcuts" 시트 (? 키 · 타임라인의 키보드 단추) */
export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={t('Keyboard shortcuts')} closeLabel={t('Close')} className="lf-ftl-sheet">
      <div className="lf-ftl-sheet__cols" data-testid="shortcut-sheet">
        {COLUMNS.map((groups, i) => (
          <div key={i} className="lf-ftl-sheet__col">
            {groups.map((g) => (
              <section key={g} aria-labelledby={`ftl-keys-${g}`}>
                <h3 id={`ftl-keys-${g}`} className="lf-ftl-sheet__h">{t(g)}</h3>
                <dl className="lf-ftl-sheet__list">
                  {ROWS.filter((r) => r.group === g).map((r) => (
                    <div key={r.ids.join()} className="lf-ftl-sheet__row" data-shortcut={r.ids.join(' ')}>
                      <dt>{t(r.label)}</dt>
                      <dd><Keys chords={r.ids.flatMap((id) => SHORTCUTS.find((x) => x.id === id)!.chords)} /></dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        ))}
      </div>
      <p className="lf-caption lf-ftl-sheet__note">{t('On Windows, ⌘ is Ctrl. On a Mac, Alt is the Option key. Shortcuts work while the timeline, the preview or the panel has focus, but not while you type in a text box.')}</p>
    </Dialog>
  );
}
