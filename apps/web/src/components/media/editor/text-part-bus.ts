// 선택 툴바의 Edit · Style · Animation이 글자 패널의 그 묶음으로 간다 (슬라이스 B): 패널(TextInspector)이 아직 없을 수도 있어(폰: 시트를 막 여는 중) 요청을 하나 들고 있다가 패널이 뜨면 가져간다.
// 컴퓨터는 패널이 이미 있어 이벤트로 바로 알린다
export type TextPart = 'words' | 'style' | 'animation' | 'time';
let pending: TextPart | null = null;
export const TEXT_PART_EVENT = 'lefa:text-part';
export const OPEN_SETTINGS_EVENT = 'lefa:open-settings';
export function requestTextPart(part: TextPart, o: { openSheet?: boolean } = {}) {
  pending = part;
  if (o.openSheet) dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { tab: 'text' } }));
  dispatchEvent(new CustomEvent(TEXT_PART_EVENT, { detail: { part } }));
}
/** 패널이 뜰 때 한 번 가져간다 */
export function takeTextPart(): TextPart | null { const p = pending; pending = null; return p; }
export const clearTextPart = () => { pending = null; };

/** 오른쪽 패널의 탭을 바꾸라는 요청 (예: 장면 툴바의 Length · Transition → Scene 탭) */
export const PANEL_TAB_EVENT = 'lefa:panel-tab';
export const requestPanelTab = (tab: string) => dispatchEvent(new CustomEvent(PANEL_TAB_EVENT, { detail: { tab } }));
