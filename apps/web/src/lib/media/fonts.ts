// 글꼴 불러오기 (슬라이스 C — FT-C02 · C07). 기본 글꼴 Wanted Sans는 앱이 늘 불러온다(root.tsx). 새로 더한 글꼴(@api/lib/media-text-style-config TEXT_FONTS)은
// 그 글꼴을 쓰는 글자가 있을 때만 CSS를 불러온다 — 글꼴 파일은 글자 범위(unicode-range) 조각이라 실제로 쓰는 글자의 조각만 내려받는다.
// 내보내기는 그림을 그리기 전에 쓰는 글꼴을 모두 기다린다 (loadTextFonts) — 캔버스는 안 불러온 글꼴을 조용히 대체 글꼴로 그리기 때문에, 기다리지 않으면 미리보기와 다른 그림이 나온다
import { useEffect, useState } from 'react';
import { drawWeight, fontById, projectModelBounds, resolveText, sizedWork, type EvalContext, type ProjectSnapshot, type TextStyle } from '@api/lib/media-scene';
import { DEFAULT_FONT_ID, TEXT_FONT_LOAD } from '@api/lib/media-text-style-config';

type Css = () => Promise<unknown>;
/** 글꼴 id → (그릴 굵기 → 불러올 CSS). fontsource의 400.css · 700.css는 글자 범위로 나뉜 @font-face 모음이다 */
const CSS: Record<string, Partial<Record<400 | 500 | 700, Css[]>>> = {
  'noto-serif': {
    400: [() => import('@fontsource/noto-serif-kr/400.css'), () => import('@fontsource/noto-serif-jp/400.css')],
    700: [() => import('@fontsource/noto-serif-kr/700.css'), () => import('@fontsource/noto-serif-jp/700.css')],
  },
  'black-han-sans': { 400: [() => import('@fontsource/black-han-sans/400.css')] },
  // 둥근 글꼴은 굵기 400을 요청해도 Zen Maru Gothic의 굵은 글자(700)를 쓰고, 한글은 Jua(400) — 두 글꼴의 무게가 맞는다
  'zen-maru-gothic': { 400: [() => import('@fontsource/zen-maru-gothic/700.css'), () => import('@fontsource/jua/400.css')] },
  'nanum-pen-script': { 400: [() => import('@fontsource/nanum-pen-script/400.css')] },
};
const cssLoaded = new Map<string, Promise<void>>(); const cssDone = new Set<string>();
function loadCss(id: string, w: 400 | 500 | 700): Promise<void> {
  const key = `${id}:${w}`;
  let p = cssLoaded.get(key);
  if (!p) {
    const list = CSS[id]?.[w] ?? [];
    p = Promise.all(list.map((f) => f())).then(() => undefined, () => undefined).then(() => { cssDone.add(key); }); // 못 받으면 대체 글꼴로 — 편집은 막지 않는다
    cssLoaded.set(key, p);
  }
  return p;
}

/** 이 글꼴 · 굵기로 text를 그릴 수 있게 한다 (CSS + 필요한 글자 조각). 이미 있으면 바로 */
export async function ensureTextFont(st: Pick<TextStyle, 'weight' | 'family'>, text: string): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const f = fontById(st.family); const w = drawWeight(st);
  if (f.id !== DEFAULT_FONT_ID) await loadCss(f.id, w);
  const sample = text || 'A';
  try { await Promise.all(f.css.map((name) => document.fonts.load(`${w} 48px "${name}"`, sample))); } catch { /* 대체 글꼴로 */ }
}
export const fontReady = (st: Pick<TextStyle, 'weight' | 'family'>, text: string): boolean => {
  if (typeof document === 'undefined' || !document.fonts) return true;
  const f = fontById(st.family); const w = drawWeight(st); const sample = text || 'A';
  if (f.id !== DEFAULT_FONT_ID && !cssDone.has(`${f.id}:${w}`)) return false; // 아직 CSS를 안 받았다 (check는 모르는 글꼴에 true를 준다)
  try { return f.css.every((name) => document.fonts.check(`${w} 48px "${name}"`, sample)); } catch { return true; }
};

const BASIC = ' 0123456789%:·×.,/-—–!?()&@#+*"\'’“”…ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** 프로젝트의 글자가 쓰는 (글꼴, 굵기) 와 그 글꼴로 그릴 글 (연결 글자는 지금 작품 정보로 풀어 본 것 + 기본 문자) */
export function textFontUses(s: ProjectSnapshot, ctx: EvalContext): { st: Pick<TextStyle, 'weight' | 'family'>; text: string }[] {
  const work = sizedWork(s.work, projectModelBounds(s, ctx.models)); const out = new Map<string, { st: Pick<TextStyle, 'weight' | 'family'>; text: string }>();
  const add = (st: Pick<TextStyle, 'weight' | 'family'>, text: string) => {
    const key = `${fontById(st.family).id}:${drawWeight(st)}`; const cur = out.get(key);
    out.set(key, { st: { weight: drawWeight(st), family: st.family }, text: (cur?.text ?? BASIC) + text });
  };
  add({ weight: 700 }, ''); add({ weight: 500 }, ''); add({ weight: 400 }, ''); // 기본 글꼴: 크레딧 · 글꼴이 없는 글자
  for (const t of s.tracks) if (t.type === 'text' && !t.hidden) for (const c of t.clips) {
    if (!c.text) continue;
    const text = resolveText(c.text, work, { assembled: 0.5 }, ctx.format) ?? '';
    add(c.textStyle ?? { weight: 700 }, text);
  }
  return [...out.values()];
}
/**
 * 내보내기 · 점검 · 썸네일이 그리기 전에 부른다 — 쓰는 글꼴이 다 불러와진 뒤에 돌려준다. 가장 오래 기다리는 시간은 TEXT_FONT_LOAD.timeoutMs (TBD):
 * 글꼴 파일 요청이 멈춰도 내보내기는 멈추지 않는다. 시간이 지나도 못 받은 글꼴은 failed(이름)로 돌려주고 그 글꼴은 대체 글꼴로 그려진다.
 * signal이 서면 기다림을 바로 놓는다 (부르는 쪽이 취소를 확인한다)
 */
export async function loadTextFonts(s: ProjectSnapshot, ctx: EvalContext, o: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<{ failed: string[] }> {
  const uses = textFontUses(s, ctx);
  const ms = o.timeoutMs ?? TEXT_FONT_LOAD.timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined; let onAbort: (() => void) | undefined;
  const gate = new Promise<void>((res) => { onAbort = () => res(); timer = setTimeout(onAbort, ms); o.signal?.addEventListener('abort', onAbort, { once: true }); });
  try {
    await Promise.race([Promise.all(uses.map((u) => ensureTextFont(u.st, u.text))).then(async () => { try { await document.fonts.ready; } catch { /* 대체 글꼴로 */ } }), gate]);
  } finally { clearTimeout(timer); if (onAbort) o.signal?.removeEventListener('abort', onAbort); }
  const failed = [...new Set(uses.filter((u) => !fontReady(u.st, u.text)).map((u) => fontById(u.st.family).label))];
  return { failed };
}

/** 편집기 화면: 이 글꼴 · 글이 준비되면 true, 불러오는 동안 false. 준비되면 다시 그린다 (줄 나누기를 다시 잰다) */
export function useTextFont(st: Pick<TextStyle, 'weight' | 'family'> | null | undefined, text: string | null): { ready: boolean; stamp: number } {
  const family = st?.family; const weight = st?.weight ?? 700; const body = text ?? '';
  const [stamp, setStamp] = useState(0);
  const [ready, setReady] = useState(() => (st ? fontReady({ family, weight }, body) : true));
  useEffect(() => {
    if (!st) { setReady(true); return; }
    if (fontReady({ family, weight }, body)) { setReady(true); return; }
    let gone = false; setReady(false);
    void ensureTextFont({ family, weight }, body).then(() => { if (!gone) { setReady(true); setStamp((n) => n + 1); } });
    return () => { gone = true; };
  }, [family, weight, body]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ready, stamp };
}
