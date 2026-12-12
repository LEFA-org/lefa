// 편집기 단축키 시트 (슬라이스 A · FT-A07): 표(shortcut-table)와 같은 줄을 그린다 — 시트가 코드와 어긋날 수 없다. Mac이면 ⌘ · Option, 아니면 Ctrl · Alt로 보인다
import { Fragment, useEffect, useState } from 'react';
import { Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { SHORTCUTS, type Chord, type ShortcutGroup, type ShortcutId } from './shortcut-table';
import '@/styles/media-ft-timeline.css';

export { SHORTCUTS, isTypingTarget, matchShortcut } from './shortcut-table';

/** 이 기기가 Mac 계열인가 (서버에서 그릴 때는 Mac으로 두고, 열리면 맞춘다 — 불일치 경고가 없게) */
export function useMac(): boolean {
  const [mac, setMac] = useState(true);
  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    setMac(/mac|iphone|ipad/i.test(nav.userAgentData?.platform ?? nav.platform ?? ''));
  }, []);
  return mac;
}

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

const CAP: Record<string, string> = { arrowleft: '←', arrowright: '→', ' ': 'Space', home: 'Home', end: 'End', delete: '⌫', '-': '−' };
const capOf = (c: Chord, mac: boolean): string[] => [...(c.mod ? [mac ? '⌘' : 'Ctrl'] : []), ...(c.alt ? [mac ? 'Option' : 'Alt'] : []), ...(c.shift ? ['Shift'] : []), CAP[c.key] ?? c.key.toUpperCase()];
const Keys = ({ chords, mac }: { chords: Chord[]; mac: boolean }) => {
  // 수식 키가 모두 같으면 한 번만 ("Alt  ←  /  →"), 다르면 각각 ("Shift ← / Shift →")
  const parts = chords.map((c) => ({ mods: capOf(c, mac).slice(0, -1), key: capOf(c, mac).at(-1)! }));
  const same = parts.every((p) => p.mods.join() === parts[0]!.mods.join());
  const Cap = ({ k }: { k: string }) => <kbd className="lf-ftl-key">{k}</kbd>;
  if (same) return <span className="lf-ftl-keys-row">{parts[0]!.mods.map((m) => <Cap key={m} k={m} />)}{parts.map((p, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>/</span>}<Cap k={p.key} /></Fragment>)}</span>;
  return <span className="lf-ftl-keys-row">{parts.map((p, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>/</span>}{p.mods.map((m) => <Cap key={m} k={m} />)}<Cap k={p.key} /></Fragment>)}</span>;
};
/** 메뉴 · 툴팁에 붙는 짧은 표기 ("⌘D") */
export const shortcutHint = (id: ShortcutId, mac: boolean): string => { const d = SHORTCUTS.find((x) => x.id === id)!; return capOf(d.chords[0]!, mac).join(mac ? '' : '+'); };
/** 토스트 · 설명에 쓰는 이 기기의 ⌘ (Mac) / Ctrl */
export const modName = (mac: boolean) => (mac ? '⌘' : 'Ctrl');
/** aria-keyshortcuts 값 */
export const ariaShortcut = (id: ShortcutId, mac: boolean): string => { const c = SHORTCUTS.find((x) => x.id === id)!.chords[0]!; return [...(c.mod ? [mac ? 'Meta' : 'Control'] : []), ...(c.alt ? ['Alt'] : []), ...(c.shift ? ['Shift'] : []), c.key === ' ' ? 'Space' : c.key === 'delete' ? 'Delete' : c.key.toUpperCase()].join('+'); };

const COLUMNS: ShortcutGroup[][] = [['Playback', 'Editing'], ['Clips', 'Timeline', 'History']];

/** "Keyboard shortcuts" 시트 (? 키 · 타임라인의 키보드 단추) */
export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(); const mac = useMac();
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
                      <dd><Keys mac={mac} chords={r.ids.flatMap((id) => SHORTCUTS.find((x) => x.id === id)!.chords)} /></dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        ))}
      </div>
      <p className="lf-caption lf-ftl-sheet__note">{t('Shortcuts work while the timeline, the preview or the panel has focus, but not while you type in a text box.')}</p>
    </Dialog>
  );
}
