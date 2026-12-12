// 편집기 단축키 표 (순수 — React · CSS 없음, 단위 테스트가 읽는다). 키보드 처리(EditorShell)와 단축키 시트(shortcuts.tsx)가 같은 표를 읽는다.
// 키 맞추기는 e.key가 먼저, 한글 2벌식 같은 입력기가 켜져 e.key가 한글(ㄴ · ㅂ · ㅈ …)이거나 "Process"이면 물리 키(e.code)로 — 조합 중(isComposing)에는 아무것도 하지 않는다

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

/** KeyboardEvent에서 읽는 것만 (테스트가 객체로 흉내 낸다) */
export type KeyLike = { key: string; code?: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; isComposing?: boolean };
/** 입력기가 켜져 e.key가 영문이 아닌 때 (한글 · 일본어 …) — 이때는 물리 키(code)로 본다 */
const notLatin = (k: string) => k === 'Process' || k === 'Unidentified' || (k.length === 1 && k.charCodeAt(0) > 127);
/** 글쇠 하나의 물리 키 이름 (영문 자판 기준) */
const codeOf = (key: string): string | null => /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : key === '-' ? 'Minus' : key === '+' || key === '=' ? 'Equal' : key === '?' ? 'Slash' : null;
const sameKey = (e: KeyLike, c: Chord) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!!c.mod !== mod || !!c.alt !== e.altKey) return false;
  if (c.shift !== undefined && c.shift !== e.shiftKey) return false;
  if (e.key.toLowerCase() === c.key) return true;
  return notLatin(e.key) && !!e.code && e.code === codeOf(c.key);
};
/** 이 키가 무슨 단축키인지 (local은 전역에서 건너뛴다). 입력기로 글자를 조합하는 중이면 없음 */
export function matchShortcut(e: KeyLike): ShortcutId | null {
  if (e.isComposing) return null;
  for (const d of SHORTCUTS) if (!d.local && [...d.chords, ...(d.also ?? [])].some((c) => sameKey(e, c))) return d.id;
  return null;
}

/** 글자를 쓰는 중이거나 대화상자 · 메뉴 안이면 단축키를 받지 않는다 */
export const isTypingTarget = (el: EventTarget | null) => !!(el as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]');
