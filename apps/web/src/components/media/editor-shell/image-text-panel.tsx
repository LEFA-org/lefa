// 이미지 모드 글자 패널 (D25 FT-MI-T1 · T2 · T3 · T3b · TM1): 글자 레이어를 고르면(캔버스든 Layers 목록이든 — 같은 선택 하나) 오른쪽 칸이 이 패널로 바뀐다.
// 데스크톱은 오른쪽 360 칸 전체, 폰(390px)은 아래에서 올라오는 시트. 글꼴은 목록 화면으로 바뀌고(T2), 글자 색은 견본 여섯 + 직접 고른 색 + 브랜드 색(T3b).
// 장면 스키마는 그대로다 (textStyle.family · textStyle.color). 편집은 영상 Fine-tune 글자 패널과 같은 update-clip 하나 = 되돌리기 한 단계 (같은 글을 고르는 동안은 한 단계로 묶는다).
// 대비 검사 · 두 고침 단추는 영상 글자 패널과 같은 컴포넌트(LowContrastNote)와 같은 계산(contrastOf)이다.
import { Check, ChevronLeft, ChevronRight, ExternalLink, Info, Keyboard, Palette, Type } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Input, SegmentedControl } from '@/ui';
import { NumberField } from '@/components/media/editor/fields';
import { LowContrastNote, WEIGHT_LABEL, contrastOf } from '@/components/media/editor/TextStyleAnim';
import { BINDING_LABEL, textName } from '@/components/media/editor/TextPanel';
import Link from '@/components/Link';
import { ensureTextFont } from '@/lib/media/fonts';
import { textFormatter } from '@/lib/media/text-format';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { IMAGE_TEXT_PANEL, TEXT_FONTS } from '@api/lib/media-text-style-config';
import { BRAND_LIMITS } from '@api/lib/media-scene/brand-data';
import { contrastRatio } from '@api/lib/media-scene/quality';
import { placeBox } from '@api/lib/media-scene/text-edit';
import {
  STILL_FRAME, brandColours, fontOf, fontStack, parseHexColour, presetColour, resizePatch, resolveFontWeight, resolveText, restylePatch, scriptsLabel, selectedTextClip, shownHex, sizedWork, withColour, withFont,
  type Clip, type TextStyle,
} from '@api/lib/media-scene';
import { BrandContext } from '@/components/media/BrandApply';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-editor-text.css';
import '@/styles/media-image-text.css';

/** 글자 위에 얹은 체크 · 점의 색: 흰색과 잉크 중 견본과 대비가 큰 쪽 */
const onSwatch = (hex: string): string => ((contrastRatio('#ffffff', hex) ?? 0) >= (contrastRatio('#161616', hex) ?? 0) ? '#ffffff' : '#161616');

/** 글자 패널을 닫는다 (이미지 전체로): 고른 글자를 풀고, 있던 자리(Layers의 줄 · 폰은 미리보기의 글자)로 포커스를 돌려준다 */
function useBack(sh: Shell, clipId: string) {
  return () => {
    sh.selectText(null);
    requestAnimationFrame(() => {
      const id = CSS.escape(clipId);
      (document.querySelector<HTMLElement>(`[data-layer-clip="${id}"]`) ?? document.querySelector<HTMLElement>(`[data-clip="${id}"]`))?.focus();
    });
  };
}

/** 오른쪽 칸 (데스크톱) · 아래 시트 (폰). 고른 글자가 없으면 아무것도 그리지 않는다 — 그때는 지금의 "Make your image" */
export function ImageTextPanel({ sheet }: { sheet?: boolean }) {
  const sh = useShellContext();
  const sel = selectedTextClip(sh.s, sh.ed.selection);
  if (!sel) return null;
  return <PanelFor key={sel.clip.id} sh={sh} clip={sel.clip} locked={sel.track.locked || sel.clip.locked} sheet={!!sheet} />;
}

function PanelFor({ sh, clip: c, locked, sheet }: { sh: Shell; clip: Clip; locked: boolean; sheet: boolean }) {
  const { t, s, bounds } = sh;
  const [view, setView] = useState<'main' | 'fonts'>('main');
  const back = useBack(sh, c.id);
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const a = s.aspect;
  const style: TextStyle = c.textStyle ?? { size: 48, weight: 700, color: '#ffffff', align: 'left' };
  const box = c.box ?? placeBox(a, { w: 0.6, h: 0.05 }, 'bottom-left');
  const text = c.text ?? { binding: 'custom' as const, content: '' };
  const shown = resolveText(text, sizedWork(s.work, bounds), { assembled: null }, textFormatter(t));
  const name = textName(t, s, c, bounds);
  // 편집 하나 = update-clip 하나 (같은 칸을 끄는 동안은 되돌리기 한 단계). 거절되면 편집기가 이유를 알린다
  const patch = (p: Partial<Clip>, key?: string) => sh.panelDispatch({ type: 'update-clip', clipId: c.id, patch: p, ...(key ? { coalesceKey: `text:${c.id}:${key}` } : {}) });
  const setStyle = (next: TextStyle, key?: string) => patch(restylePatch(a, box, shown, style, next), key);

  // 폰: 시트가 올라오면 고른 글자가 시트에 가리지 않게 미리보기를 위로 민다 (편집기 판의 아래 여백은 EditorShell이 시트 높이만큼 열어 둔다)
  const sheetEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sheet) return;
    const f = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-clip="${CSS.escape(c.id)}"]`); const top = sheetEl.current ? innerHeight - sheetEl.current.offsetHeight : undefined; // 올라오는 움직임 중의 transform을 빼고 마지막 자리로 재다
      if (!el || top === undefined) return;
      const over = el.getBoundingClientRect().bottom + 12 - top;
      if (over > 0) el.closest<HTMLElement>('.lf-ed5')?.scrollBy({ top: over });
    });
    return () => cancelAnimationFrame(f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (view === 'fonts') setView('main'); else back();
  };

  const body = view === 'fonts'
    ? <FontList sh={sh} style={style} apply={(id) => patch({ textStyle: withFont(style, id) })} onBack={() => setView('main')} sheet={sheet} />
    : (
      <>
        {!sheet && (
          <div className="lf-mit__top">
            <button type="button" className="lf-mit__back" onClick={back} data-testid="image-text-back"><ChevronLeft size={16} aria-hidden />{t('Whole image')}</button>
            <span className="lf-mit__chip"><Type size={14} aria-hidden />{t('Text layer')}</span>
          </div>
        )}
        {!sheet && (
          <div className="lf-mit__title">
            <h2 className="lf-clamp1" title={name}>{name}</h2>
            <p className="lf-caption">{t('Text · {name}', { name: t(BINDING_LABEL[text.binding]) })}</p>
          </div>
        )}
        <fieldset className="lf-mit__fields" disabled={locked}>
          <section className="lf-mit__sec" aria-labelledby={`${uid}-look`}>
            <h3 id={`${uid}-look`}>{t('Text look')}</h3>
            <div className="lf-mit__row">
              <span id={`${uid}-font`} className="lf-mit__label">{t('Font')}</span>
              <button type="button" className="lf-mit__font" aria-labelledby={`${uid}-font ${uid}-fontnow`} aria-haspopup="true" onClick={() => setView('fonts')} data-testid="image-text-font">
                <span id={`${uid}-fontnow`} className="lf-clamp1" style={{ fontFamily: fontStack(style.family), fontWeight: resolveFontWeight(fontOf(style), 700) }}>{fontOf(style).label}</span>
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>
            <WeightRow style={style} setStyle={setStyle} />
            <div className="lf-mit__row">
              <label htmlFor={`${uid}-size`} className="lf-mit__label">{t('Size')}</label>
              <NumberField id={`${uid}-size`} value={style.size} min={TEXT_EDIT_CONFIG.size.min} max={TEXT_EDIT_CONFIG.size.max} unit="px" testId="image-text-size"
                onCommit={(n) => { patch(resizePatch(a, box, style, n), 'size'); }} />
            </div>
          </section>
          <ColourSection sh={sh} style={style} setStyle={setStyle} locked={locked} />
        </fieldset>
      </>
    );

  if (sheet) {
    return (
      <div className="lf-mit lf-mit-sheet" role="dialog" aria-modal="false" aria-label={t('Text · {name}', { name })} data-sheet="" data-testid="image-text-sheet" onKeyDown={onKeyDown} ref={sheetEl}
        style={{ ['--mit-sheet-max' as string]: `${IMAGE_TEXT_PANEL.sheetMaxHeightVh}vh` }}>
        {view === 'main' && (
          <div className="lf-mit-sheet__head">
            <h2 className="lf-clamp1" title={name}>{t('Text · {name}', { name })}</h2>
            <Button variant="ghost" size="lg" onClick={back} data-testid="image-text-done">{t('Done')}</Button>
          </div>
        )}
        <div className="lf-mit-sheet__body">{body}</div>
      </div>
    );
  }
  return (
    <aside className="lf-ed5-col lf-ed5-col--right lf-mi lf-mit" aria-label={t('Text')} data-testid="image-text-panel" onKeyDown={onKeyDown}>
      {body}
      {view === 'main' && <p className="lf-caption lf-mit__foot" data-testid="image-text-foot"><Keyboard size={16} aria-hidden />{t('Changes here apply to this text only. Press Esc to go back to the whole image.')}</p>}
    </aside>
  );
}

/** 굵기: 고른 글꼴이 가진 굵기만 (글꼴 하나는 굵기가 하나뿐일 수 있다 — 그때는 그 하나만 보인다) */
function WeightRow({ style, setStyle }: { style: TextStyle; setStyle: (next: TextStyle, key?: string) => void }) {
  const { t } = useShellContext();
  const font = fontOf(style); const weight = resolveFontWeight(font, style.weight);
  return (
    <div className="lf-mit__row">
      <span className="lf-mit__label">{t.ctx('Weight', 'font weight')}</span>
      <SegmentedControl<string> aria-label={t.ctx('Weight', 'font weight')} size="md" value={String(weight)}
        options={font.weights.map((w) => ({ value: String(w), label: t(WEIGHT_LABEL[w]) }))}
        onValueChange={(v) => setStyle({ ...style, weight: Number(v) as TextStyle['weight'] })} />
    </div>
  );
}

/** 글자 색: 견본 여섯 + 직접 고른 색(일곱 번째) + 색 번호 칸 + 브랜드 색 + 대비 안내 */
function ColourSection({ sh, style, setStyle, locked }: { sh: Shell; style: TextStyle; setStyle: (next: TextStyle, key?: string) => void; locked: boolean }) {
  const { t, s } = sh;
  const brands = useContext(BrandContext);
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const code = useRef<HTMLInputElement>(null);
  const preset = presetColour(style.color);
  const [draft, setDraft] = useState<string | null>(null); // 칸에 치는 중인 글 (null이면 지금 색을 그대로 보인다)
  const [shownError, setShownError] = useState(false);
  // 견본 · 브랜드 색 · 되돌리기로 색이 바뀌면 칸은 그 색을 따른다
  useEffect(() => { setDraft(null); setShownError(false); }, [style.color]);
  const invalid = draft !== null && parseHexColour(draft) === null;
  const typed = draft !== null && !invalid ? parseHexColour(draft)! : style.color;
  const brand = brandColours(s, brands?.presets ?? [], BRAND_LIMITS.colorsMax);
  const low = contrastOf(s, STILL_FRAME, style); const lowNow = low && low.ratio < low.min ? low : null;
  const pick = (hex: string, key?: string) => setStyle(withColour(style, hex), key);
  const custom = !preset;
  const errId = `${uid}-err`;
  return (
    <section className="lf-mit__sec" aria-labelledby={`${uid}-colour`}>
      <h3 id={`${uid}-colour`}>{t('Text colour')}</h3>
      <div className="lf-mit__swatches" role="radiogroup" aria-labelledby={`${uid}-colour`} data-testid="image-text-colours">
        {TEXT_EDIT_CONFIG.colours.map((x) => {
          const on = preset?.hex === x.hex;
          return (
            <button key={x.hex} type="button" role="radio" aria-checked={on} aria-label={t(x.name)} title={t(x.name)} className="lf-mit__swatch" data-hex={x.hex}
              style={{ background: x.hex, color: onSwatch(x.hex) }} onClick={() => pick(x.hex)}>{on && <Check size={18} aria-hidden />}</button>
          );
        })}
        <button type="button" role="radio" aria-checked={custom} aria-label={t('Custom colour')} title={t('Custom colour')} className="lf-mit__swatch lf-mit__swatch--custom" data-testid="image-text-custom"
          style={custom ? { background: style.color, color: onSwatch(style.color) } : undefined}
          onClick={() => { code.current?.focus(); code.current?.select(); }}>{custom ? <Check size={18} aria-hidden /> : <Palette size={18} aria-hidden />}</button>
      </div>
      <p className="lf-caption lf-mit__now" data-testid="image-text-colour-now">{preset ? `${t(preset.name)} · ${shownHex(preset.hex)}` : t('Custom ({hex})', { hex: shownHex(style.color) })}</p>
      <div className="lf-mit__row">
        <label htmlFor={`${uid}-code`} className="lf-mit__label">{t('Colour code')}</label>
        <Input ref={code} id={`${uid}-code`} size="md" value={draft ?? shownHex(style.color)} maxLength={IMAGE_TEXT_PANEL.hexInputMaxLength} spellCheck={false} autoComplete="off" invalid={invalid && shownError}
          aria-invalid={invalid && shownError ? true : undefined} aria-describedby={invalid && shownError ? errId : undefined} data-testid="image-text-code"
          leadingIcon={<span className="lf-mit__dot" style={{ background: typed }} aria-hidden />}
          onChange={(e) => {
            const v = e.currentTarget.value; setDraft(v); setShownError(false);
            const hex = parseHexColour(v);
            // 글자 6자리가 다 맞을 때만 미리보기에 반영 (덜 친 동안은 마지막으로 맞은 색이 그대로) — 치는 동안은 되돌리기 한 단계
            if (hex && hex !== style.color.toLowerCase()) setStyle(withColour(style, hex), 'colour');
          }}
          onBlur={() => { if (draft !== null && invalid) setShownError(true); else setDraft(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { if (invalid) setShownError(true); else e.currentTarget.blur(); } }} />
      </div>
      {invalid && shownError && <p id={errId} className="lf-caption lf-mit__error" role="alert" data-testid="image-text-code-error">{t('Type # and 6 letters or digits, like #F2C94C.')}</p>}
      {brand.length > 0 && (
        <div className="lf-mit__brand" data-testid="image-text-brand">
          <span className="lf-mit__label" id={`${uid}-brand`}>{t('Your kit colours')}</span>
          <div className="lf-mit__brandrow">
            <div className="lf-mit__swatches" role="group" aria-labelledby={`${uid}-brand`}>
              {brand.map((hex, i) => (
                <button key={hex} type="button" aria-pressed={style.color.toLowerCase() === hex} aria-label={t('Kit colour {n}', { n: i + 1 })} title={t('Kit colour {n}', { n: i + 1 })} className="lf-mit__swatch lf-mit__swatch--brand" data-hex={hex}
                  style={{ background: hex, color: onSwatch(hex) }} onClick={() => pick(hex)}>{style.color.toLowerCase() === hex && <Check size={18} aria-hidden />}</button>
              ))}
            </div>
            <span className="lf-caption">{t('Colours from your saved kit.')}</span>
          </div>
        </div>
      )}
      {lowNow && <LowContrastNote low={lowNow} s={s} frame={STILL_FRAME} style={style} locked={locked} t={t} setStyle={(next) => setStyle(next)} />}
    </section>
  );
}

/** 글꼴 목록 (T2): 사이드바 안 화면. 줄마다 그 글꼴로 쓴 예시 글 · 이름 · 덮는 글. 고르면 바로 미리보기에 반영, 화살표 키 · Enter · Esc */
function FontList({ sh, style, apply, onBack, sheet }: { sh: Shell; style: TextStyle; apply: (fontId: string) => void; onBack: () => void; sheet: boolean }) {
  const { t } = sh;
  const sample = t('A little town built from bricks');
  const list = useRef<HTMLUListElement>(null);
  const now = fontOf(style).id;
  // 예시 글이 그 글꼴로 보이게 글꼴 파일을 받아 둔다 (글자 범위 조각이라 예시 글에 쓰는 글자만)
  useEffect(() => { for (const f of TEXT_FONTS) void ensureTextFont({ family: f.id, weight: resolveFontWeight(f, IMAGE_TEXT_PANEL.fontSampleWeight) }, sample); }, [sample]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true }); }, []);
  const move = (e: KeyboardEvent<HTMLElement>, id: string) => {
    const i = TEXT_FONTS.findIndex((f) => f.id === id);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(id); return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'Home' ? -99 : e.key === 'End' ? 99 : 0;
    if (!d) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(TEXT_FONTS.length - 1, Math.abs(d) === 99 ? (d > 0 ? TEXT_FONTS.length - 1 : 0) : i + d));
    list.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.focus();
  };
  return (
    <>
      <div className="lf-mit__top"><button type="button" className="lf-mit__back" onClick={onBack} data-testid="image-text-fonts-back"><ChevronLeft size={16} aria-hidden />{t('Text')}</button></div>
      <div className="lf-mit__title">
        <h2>{t('Choose a font')}</h2>
        <p className="lf-caption">{t('Changes show in the preview right away.')}</p>
      </div>
      <ul className="lf-mit__fonts" role="listbox" aria-label={t('Choose a font')} ref={list} data-testid="image-text-fontlist">
        {TEXT_FONTS.map((f) => {
          const on = f.id === now;
          return (
            <li key={f.id} role="option" aria-selected={on} tabIndex={on ? 0 : -1} className="lf-mit__fontopt" data-font={f.id} data-testid="image-text-fontopt"
              onClick={() => apply(f.id)} onKeyDown={(e) => move(e, f.id)}>
              <span className="lf-mit__fontbody">
                <span className="lf-mit__fontsample lf-clamp1" lang={t.locale} style={{ fontFamily: fontStack(f.id), fontWeight: resolveFontWeight(f, IMAGE_TEXT_PANEL.fontSampleWeight) }}>{sample}</span>
                <span className="lf-caption lf-mit__fontmeta"><span>{f.label}</span><span aria-hidden>·</span><span>{t(scriptsLabel(f))}</span></span>
              </span>
              {f.id === TEXT_FONTS[0]!.id && <span className="lf-mit__tag">{t.ctx('Default', 'font')}</span>}
              {on && <Check size={18} aria-hidden className="lf-mit__fontcheck" />}
            </li>
          );
        })}
      </ul>
      <p className="lf-caption lf-mit__note"><Info size={16} aria-hidden />{t('Text the font doesn’t have is shown in the default font or a system font.')}</p>
      <Link className="lf-mit__licence" href="/licenses" target="_blank" rel="noopener noreferrer" data-testid="image-text-licences">{t('View font licences')}<ExternalLink size={14} aria-hidden /></Link>
      {!sheet && <p className="lf-caption lf-mit__foot"><Keyboard size={16} aria-hidden />{t('Use the arrow keys to move and Enter to choose. Esc goes back to the Text panel.')}</p>}
    </>
  );
}
