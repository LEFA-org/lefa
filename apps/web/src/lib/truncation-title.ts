import { useEffect } from 'react';

/** 말줄임(.lf-clamp1) · 줄 수 제한(.lf-clamp2)으로 잘린 글에, 가리키거나 포커스하거나 길게 누르면 전체 글이 title로 보이게 한다.
 *  글은 DOM에 그대로 있어서 스크린리더는 원래대로 읽는다. 잘리지 않았으면 title을 달지 않는다. */
export function titleIfTruncated(el: Element): void {
  if (!(el instanceof HTMLElement) || el.hasAttribute('title')) return;
  const cut = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
  if (cut && text) el.setAttribute('title', text);
}

/** 말줄임이 켜진 가장 가까운 글 상자 (클래스에 기대지 않고 계산된 스타일로 찾는다: partchip · 캡션 · 제목 등) */
function clampedAncestor(from: Element | null): Element | null {
  for (let el = from, depth = 0; el && depth < 4; el = el.parentElement, depth++) {
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' || (cs.getPropertyValue('-webkit-line-clamp') !== 'none' && cs.overflow === 'hidden')) return el;
  }
  return null;
}

/** 한 번만 문서에 걸어 두는 위임 리스너 (Studio 틀에서 부른다) */
export function useTruncationTitles(): void {
  useEffect(() => {
    const on = (e: Event) => { const el = clampedAncestor(e.target instanceof Element ? e.target : null); if (el) titleIfTruncated(el); };
    const events = ['pointerover', 'focusin', 'touchstart'] as const;
    for (const ev of events) document.addEventListener(ev, on, { passive: true, capture: true });
    return () => { for (const ev of events) document.removeEventListener(ev, on, { capture: true }); };
  }, []);
}
