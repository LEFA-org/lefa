// 촬영 안내의 브라우저 기억 둘 (실물 창작자 D19): 한 줄 팁을 닫았는지 · 마지막으로 본 템플릿. 이 브라우저의 localStorage에만 — 서버 · 계정 데이터가 아니다.
// 읽고 쓸 때 try/catch (막혀 있으면 기억하지 않을 뿐 동작은 그대로 — 닫은 팁은 이 화면을 떠날 때까지만 숨고, 다시 열면 보인다)
import { useCallback, useEffect, useState } from 'react';
import { HOWTO_CONFIG, SHOOT_TIP_HIDDEN, shootTipVisible } from '@api/lib/media-physical-howto-config';
import { parseLastGuide, type ShootSlug } from './shoot-guide';

const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* 기억만 안 하는 것 */ } };

/** localStorage가 막혀도 이 화면에서는 닫힌 채로 둔다 (같은 줄이 두 군데에 있어도 하나를 닫으면 같이) */
let hiddenNow = false;

/**
 * 한 줄 팁. 서버가 그린 화면과 어긋나지 않게 처음에는 아무것도 보이지 않고(ready=false), 브라우저가 이어받은 뒤 닫았는지 읽는다.
 * hide() = 닫기 단추 — 다시 나타나지 않는다
 */
export function useShootTip(): { show: boolean; hide: () => void } {
  const [state, setState] = useState<'wait' | 'show' | 'hidden'>('wait');
  useEffect(() => { setState(!hiddenNow && shootTipVisible(read(HOWTO_CONFIG.storage.tipHidden)) ? 'show' : 'hidden'); }, []);
  const hide = useCallback(() => { hiddenNow = true; write(HOWTO_CONFIG.storage.tipHidden, SHOOT_TIP_HIDDEN); setState('hidden'); }, []);
  return { show: state === 'show', hide };
}

/** 마지막으로 본 템플릿 (Media New에서 열 때의 처음 칩) */
export const readLastGuide = (): ShootSlug | null => parseLastGuide(read(HOWTO_CONFIG.storage.lastGuide));
export const writeLastGuide = (slug: ShootSlug) => write(HOWTO_CONFIG.storage.lastGuide, slug);
