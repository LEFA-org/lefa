// Media Lab v2 편집기 · Text 패널의 글자 모양과 움직임 (슬라이스 C — FT-C01~C07 · CM01~CM03): Style 묶음(샘플 · Looks · 글꼴 · 굵기 · 크기 · 색 · 정렬 · Outline · Shadow · Background box) ·
// Animation 묶음(In · Out · Loop 칸 · 프리셋 칩 · 방향 · 길이 · Play preview) · Text cards(작품 이름 · 제작자 · 부품 수 · 작품 주소로 채우는 한 줄~세 줄 묶음).
// 모두 패널의 patch(update-clip) · replace 한 번 = 되돌리기 한 단계. 순수 계산은 @api/lib/media-scene (text-look · text-anim · text-cards), 숫자 · 목록은 media-text-style-config (TBD)
import { Check, Eraser, Loader2, Pencil, Play, Square, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, NativeSelect, SegmentedControl, Slider, Switch } from 'ultima-ds';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { LINE_HEIGHT } from '@api/lib/media-export/render-plan';
import { CHECK_CONFIG } from '@api/lib/media-direction-config';
import {
  TEXT_ANIM_CONFIG, TEXT_ANIM_DIRS, TEXT_FONT_LOAD, TEXT_ANIM_IN_OUT, TEXT_ANIM_LOOP, TEXT_ANIM_NAMES, TEXT_CARD_IDS, TEXT_CARDS, TEXT_FONTS, TEXT_LOOKS, TEXT_LOOK_IDS, TEXT_LOOP_NAMES, TEXT_STYLE_CONFIG,
  type TextAnimDir, type TextAnimPreset, type TextCardId, type TextCorners, type TextLoopPreset,
} from '@api/lib/media-text-style-config';
import { cardLines, effectiveAnim, fontById, lookOf, maxAnimFrames, resolveFontWeight, setAnimSlot, setLoopSlot, type Clip, type OverlayState, type ProjectSnapshot, type TextBinding, type TextStyle } from '@api/lib/media-scene';
import { applyLook } from '@api/lib/media-scene/text-look';
import { BACKGROUND_STOPS, contrastRatio, textBackdrop } from '@api/lib/media-scene/quality';
import type { MediaBackground } from '@api/lib/media-config';
import type { T } from '@/lib/i18n';
import { useTextFont } from '@/lib/media/fonts';
import { BACKGROUNDS } from '@/lib/media/labels';
import { NumberField, Row, Section } from './fields';
import { PreviewText } from './TextLayer';

export const WEIGHT_LABEL: Record<TextStyle['weight'], string> = { 400: 'Regular', 500: 'Medium', 700: 'Bold' };
const CORNER_LABEL: Record<TextCorners, string> = { square: 'Square', round: 'Round', pill: 'Pill' };
const DIR_LABEL: Record<TextAnimDir, string> = { below: 'Below', above: 'Above', left: 'Left', right: 'Right' };
const sec = (f: number, fps: number) => Number((f / fps).toFixed(1));

/** 칩 하나 (Looks · 프리셋 공용): 눌린 것은 체크 + 테두리. 44px 목표는 compact에서 CSS로 */
function Chip({ on, onClick, children, testId, disabled, describedBy }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; disabled?: boolean; describedBy?: string }) {
  return (
    <button type="button" className="lf-mle-txt-chip" aria-pressed={on} onClick={onClick} data-testid={testId} disabled={disabled} {...(describedBy ? { 'aria-describedby': describedBy } : {})}>
      {on && <Check size={14} aria-hidden />}{children}
    </button>
  );
}

type GroupProps = {
  s: ProjectSnapshot; c: Clip; style: TextStyle; shown: string | null; t: T; compact: boolean; frame: number; locked: boolean;
  /** 글자 스타일 한 칸을 바꾼다 (update-clip — 같은 칸을 끄는 동안은 되돌리기 한 단계) */
  setStyle: (next: TextStyle, key?: string) => void;
  /** 크기는 글자 상자 높이도 함께 맞춘다 (resizeTextBox) — 패널이 정한다 */
  setSize?: (n: number) => void;
  patch: (p: Partial<Clip>, key?: string) => boolean;
  id: (k: string) => string;
};

/** 샘플: 지금 글자를 지금 모양으로 (미리보기와 같은 PreviewText) — 장면 배경 위에 */
function Sample({ style, shown, frame, s, t }: Pick<GroupProps, 'style' | 'shown' | 'frame' | 's' | 't'>) {
  const bg = sceneBackground(s, frame);
  const W = TEXT_STYLE_CONFIG.sampleWidth; const px = (style.size * W) / 1080; const LH = LINE_HEIGHT;
  const ov: OverlayState = { clipId: 'sample', trackId: 'sample', kind: 'text', zIndex: 0, opacity: 1, box: { x: 0, y: 0, w: 1, h: (px * 2 * LH) / W }, text: shown ?? t('Sample'), textStyle: style, assetId: null, shape: null };
  return (
    <div className="lf-mle-txt-sample" style={{ background: BACKGROUNDS[bg].swatch }} role="img" aria-label={t('Sample of this text')} data-testid="text-sample">
      <div style={{ width: W, height: px * 2 * LH, position: 'relative' }}><PreviewText ov={ov} box={{ width: W, height: W }} /></div>
    </div>
  );
}
export function sceneBackground(s: ProjectSnapshot, frame: number): MediaBackground {
  const sc = [...s.scenes].sort((a, b) => a.order - b.order).find((x) => frame < x.startFrame + x.durationFrames) ?? s.scenes[s.scenes.length - 1];
  return sc?.environment.background ?? 'studio_dark';
}

/** 글자색 · 장면 배경의 대비 (슬라이스 C — FT-C07 Low contrast). 배경 상자나 충분한 외곽선이 있으면 그것과 견준다 (quality text_contrast와 같은 규칙) */
export function contrastOf(s: ProjectSnapshot, frame: number, st: TextStyle): { ratio: number; min: number } | null {
  const back = textBackdrop(st); const min = st.size >= CHECK_CONFIG.contrast.largeSize ? CHECK_CONFIG.contrast.large : CHECK_CONFIG.contrast.normal;
  if (back) { const r = contrastRatio(st.color, back); return r === null ? null : { ratio: r, min }; }
  const bg = sceneBackground(s, frame); if (bg === 'transparent') return null;
  let worst: number | null = null;
  for (const stop of BACKGROUND_STOPS[bg]) { const r = contrastRatio(st.color, stop); if (r !== null && (worst === null || r < worst)) worst = r; }
  return worst === null ? null : { ratio: worst, min };
}

/** 글자색이 배경에서 모자라게 보일 때 대신 쓸 색: 흰색과 잉크 중 배경과 대비가 더 큰 쪽 (영상 · 이미지 글자 패널이 같이 쓴다) */
export function bestContrastColour(s: ProjectSnapshot, frame: number, style: TextStyle): string {
  const bg = textBackdrop(style) ?? BACKGROUND_STOPS[sceneBackground(s, frame)][0]!;
  return (contrastRatio('#ffffff', bg) ?? 0) >= (contrastRatio('#161616', bg) ?? 0) ? '#ffffff' : '#161616';
}

/** 대비가 낮을 때 보이는 안내 하나와 빠른 고침 둘 (FT-C07 · FT-MI-T3). 안내만 한다 — 고치지 않고 두어도 된다. 고침 단추 하나 = 되돌리기 한 단계 */
export function LowContrastNote({ low, s, frame, style, locked, t, setStyle }: {
  low: { ratio: number; min: number }; s: ProjectSnapshot; frame: number; style: TextStyle; locked: boolean; t: T; setStyle: (next: TextStyle) => void;
}) {
  const K = TEXT_STYLE_CONFIG; const best = () => bestContrastColour(s, frame, style);
  return (
    <div className="lf-mle-txt-warn" role="status" data-testid="text-low-contrast">
      <p className="lf-caption" style={{ margin: 0 }}><TriangleAlert size={14} aria-hidden /> {t('This colour reads at {ratio} : 1 on this background (aim for {min} : 1). Try an outline or a background box.', { ratio: low.ratio.toFixed(1), min: low.min })}</p>
      <div className="lf-row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {!style.stroke && <Button size="sm" variant="secondary" disabled={locked} onClick={() => setStyle({ ...style, stroke: { width: K.stroke.width.default, color: best() === '#ffffff' ? '#161616' : '#ffffff' } })}>{t('Add outline')}</Button>}
        <Button size="sm" variant="secondary" disabled={locked} onClick={() => setStyle({ ...style, color: best() })}>{t('Use best contrast')}</Button>
      </div>
    </div>
  );
}

export function StyleGroup({ s, style, shown, t, compact, frame, locked, setStyle, setSize, id }: GroupProps) {
  const K = TEXT_STYLE_CONFIG; const colours = TEXT_EDIT_CONFIG.colours;
  const font = fontById(style.family); const weight = resolveFontWeight(font, style.weight);
  const look = lookOf(style);
  const { ready } = useTextFont(style, shown);
  const colourSelect = (value: string, onChange: (hex: string) => void, k: string, list: readonly { name: string; hex: string }[] = colours) => (
    <>
      <NativeSelect id={id(k)} value={list.some((x) => x.hex.toLowerCase() === value.toLowerCase()) ? list.find((x) => x.hex.toLowerCase() === value.toLowerCase())!.hex : value} onChange={(e) => onChange(e.currentTarget.value)}>
        {!list.some((x) => x.hex.toLowerCase() === value.toLowerCase()) && <option value={value}>{t('Custom ({hex})', { hex: value })}</option>}
        {list.map((x) => <option key={x.hex} value={x.hex}>{t(x.name)}</option>)}
      </NativeSelect>
      <span className="lf-mle-txt-swatch" style={{ background: value }} aria-hidden />
    </>
  );
  const contrast = contrastOf(s, frame, style);
  const low = contrast && contrast.ratio < contrast.min ? contrast : null;

  return (
    <Section id={id('style')} title={t('Style')}>
      <Sample style={style} shown={shown} frame={frame} s={s} t={t} />
      <div className="lf-stack" style={{ gap: 6 }}>
        <div className="lf-row lf-row--between">
          <span className="lf-mle-txt-label" id={id('looks')}>{t('Looks')}</span>
          {look === 'custom' && <span className="lf-mle-txt-custom" data-testid="text-look-custom"><Pencil size={12} aria-hidden />{t('Custom')}</span>}
        </div>
        <div className="lf-mle-txt-chips" role="group" aria-labelledby={id('looks')} data-testid="text-looks">
          {TEXT_LOOK_IDS.map((l) => (
            <Chip key={l} on={look === l} disabled={locked} testId={`text-look-${l}`} onClick={() => setStyle(applyLook(style, l))}>{t.ctx(TEXT_LOOKS[l].name, 'look')}</Chip>
          ))}
        </div>
        {look === 'custom' && <p className="lf-caption lf-mle-txt-hint">{t('No look is selected after you change a control. Pick a look again to replace your changes (Undo brings them back).')}</p>}
      </div>
      <Row id={id('font')} label={t('Font')}>
        <NativeSelect id={id('font')} value={font.id} data-testid="text-font" onChange={(e) => { const v = e.currentTarget.value; const { family: _f, ...rest } = style; void _f; setStyle(v === TEXT_FONTS[0]!.id ? rest : { ...rest, family: v }); }}>
          {TEXT_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </NativeSelect>
        {!ready && <Loader2 size={16} className="lf-spin" aria-hidden />}
      </Row>
      {!ready && (
        <p className="lf-caption lf-mle-txt-hint" role="status" data-testid="text-font-loading">
          <Loader2 size={12} aria-hidden /> {t('Loading the font. The sample and the preview use Wanted Sans until it is ready. The export waits up to {n} s for it, then uses a fallback font and tells you.', { n: TEXT_FONT_LOAD.timeoutMs / 1000 })}
        </p>
      )}
      <Row id={id('weight')} label={t('Weight')}>
        <NativeSelect id={id('weight')} value={String(weight)} onChange={(e) => setStyle({ ...style, weight: Number(e.currentTarget.value) as TextStyle['weight'] })}>
          {font.weights.map((w) => <option key={w} value={w}>{t(WEIGHT_LABEL[w])}</option>)}
        </NativeSelect>
      </Row>
      <Row id={id('size')} label={t('Size')}>
        <NumberField id={id('size')} value={style.size} min={TEXT_EDIT_CONFIG.size.min} max={TEXT_EDIT_CONFIG.size.max} testId="text-size" onCommit={(n) => { setSize?.(n); }} />
      </Row>
      <Row id={id('colour')} label={t('Colour')}>{colourSelect(style.color, (hex) => setStyle({ ...style, color: hex }), 'colour')}</Row>
      {low && <LowContrastNote low={low} s={s} frame={frame} style={style} locked={locked} t={t} setStyle={setStyle} />}
      <Row id={id('align')} label={t('Align')}>
        <NativeSelect id={id('align')} value={style.align} onChange={(e) => setStyle({ ...style, align: e.currentTarget.value as TextStyle['align'] })}>
          {(['left', 'center', 'right'] as const).map((a) => <option key={a} value={a}>{t(a === 'center' ? 'Centre' : a === 'left' ? 'Left' : 'Right')}</option>)}
        </NativeSelect>
      </Row>

      <Row id={id('outline')} label={t('Outline')}>
        <Switch aria-label={t('Outline')} id={id('outline')} checked={!!style.stroke} disabled={locked} data-testid="text-outline"
          onChange={(e) => { const { stroke: _s, ...rest } = style; void _s; setStyle(e.currentTarget.checked ? { ...rest, stroke: { width: K.stroke.width.default, color: K.stroke.color } } : rest); }} />
      </Row>
      {style.stroke && (
        <>
          <Row id={id('outline-colour')} label={t('Colour')}>{colourSelect(style.stroke.color, (hex) => setStyle({ ...style, stroke: { ...style.stroke!, color: hex } }), 'outline-colour')}</Row>
          <Row id={id('outline-width')} label={t('Width')}>
            <NumberField id={id('outline-width')} value={style.stroke.width} min={K.stroke.width.min} max={K.stroke.width.max} step={K.stroke.width.step} unit="px" testId="text-outline-width"
              onCommit={(n) => setStyle({ ...style, stroke: { ...style.stroke!, width: n } }, 'outline-width')} />
          </Row>
        </>
      )}

      <Row id={id('shadow')} label={t('Shadow')}>
        <Switch aria-label={t('Shadow')} id={id('shadow')} checked={!!style.shadow} disabled={locked} data-testid="text-shadow"
          onChange={(e) => { const { shadow: _s, ...rest } = style; void _s; setStyle(e.currentTarget.checked ? { ...rest, shadow: { color: K.shadow.color, blur: K.shadow.blur.default, dx: K.shadow.offset.defaultX, dy: K.shadow.offset.defaultY } } : rest); }} />
      </Row>
      {style.shadow && (
        <>
          <Row id={id('shadow-colour')} label={t('Colour')}>{colourSelect(style.shadow.color, (hex) => setStyle({ ...style, shadow: { ...style.shadow!, color: hex } }), 'shadow-colour', K.shadow.colours)}</Row>
          <Row id={id('shadow-blur')} label={t('Blur')}>
            <NumberField id={id('shadow-blur')} value={style.shadow.blur} min={K.shadow.blur.min} max={K.shadow.blur.max} step={K.shadow.blur.step} unit="px" testId="text-shadow-blur"
              onCommit={(n) => setStyle({ ...style, shadow: { ...style.shadow!, blur: n } }, 'shadow-blur')} />
          </Row>
          <Row id={id('shadow-distance')} label={t('Distance')}>
            <NumberField id={id('shadow-distance')} value={style.shadow.dy} min={K.shadow.offset.min} max={K.shadow.offset.max} step={K.shadow.offset.step} unit="px"
              onCommit={(n) => setStyle({ ...style, shadow: { ...style.shadow!, dy: n } }, 'shadow-distance')} />
          </Row>
        </>
      )}

      <Row id={id('bg')} label={t('Background box')}>
        <Switch aria-label={t('Background box')} id={id('bg')} checked={!!style.background} disabled={locked} data-testid="text-background"
          onChange={(e) => { const { background: _b, ...rest } = style; void _b; setStyle(e.currentTarget.checked ? { ...rest, background: { color: K.background.color, opacity: K.background.opacity.default, corners: 'round' } } : rest); }} />
      </Row>
      {style.background && (
        <>
          <Row id={id('bg-colour')} label={t('Colour')}>{colourSelect(style.background.color, (hex) => setStyle({ ...style, background: { ...style.background!, color: hex } }), 'bg-colour')}</Row>
          <Row id={id('bg-opacity')} label={t('Opacity')}>
            <NumberField id={id('bg-opacity')} value={Math.round(style.background.opacity * 100)} min={K.background.opacity.min * 100} max={100} unit="%" testId="text-background-opacity"
              onCommit={(n) => setStyle({ ...style, background: { ...style.background!, opacity: n / 100 } }, 'bg-opacity')} />
          </Row>
          <Row id={id('bg-corners')} label={t('Corners')}>
            <SegmentedControl<TextCorners> aria-label={t('Corners')} size={compact ? 'md' : 'sm'} fullWidth value={style.background.corners}
              options={K.background.corners.map((v) => ({ value: v, label: t.ctx(CORNER_LABEL[v], 'corners') }))} onValueChange={(v) => setStyle({ ...style, background: { ...style.background!, corners: v } })} />
          </Row>
        </>
      )}
    </Section>
  );
}

// ── Animation ──
type Which = 'in' | 'out' | 'loop';
const SLOTS: Which[] = ['in', 'out', 'loop'];
const SLOT_NAME: Record<Which, string> = { in: 'In', out: 'Out', loop: 'Loop' };

/** 클립 하나를 한 번 재생해 본다 (편집기 미리보기의 재생 헤드를 움직인다). 움직임을 줄이는 기기(prefers-reduced-motion)에서는 재생하지 않고 In이 끝난 모습으로 간다 */
function usePlayClip(c: Clip, fps: number, seek: (f: number) => void) {
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0); const last = useRef({ id: c.id });
  const stop = () => { cancelAnimationFrame(raf.current); setPlaying(false); };
  useEffect(() => { if (last.current.id !== c.id) { last.current.id = c.id; stop(); } }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = () => {
    if (reduced) { const a = effectiveAnim(c); seek(c.startFrame + (a.in?.frames ?? 0)); return; }
    setPlaying(true); const t0 = performance.now();
    const tick = (now: number) => {
      const f = c.startFrame + Math.floor(((now - t0) / 1000) * fps);
      if (f >= c.startFrame + c.durationFrames - 1) { seek(c.startFrame + c.durationFrames - 1); setPlaying(false); return; }
      seek(f); raf.current = requestAnimationFrame(tick);
    };
    seek(c.startFrame); raf.current = requestAnimationFrame(tick);
  };
  return { playing, play, stop, reduced };
}

export function AnimationGroup({ s, c, shown, t, compact, locked, patch, id, seek, hidden }: Omit<GroupProps, 'setStyle' | 'style' | 'frame'> & { seek: (f: number) => void; hidden: boolean }) {
  const [which, setWhich] = useState<Which>('in');
  const fps = s.fps; const A = TEXT_ANIM_CONFIG;
  const eff = effectiveAnim(c); const max = maxAnimFrames(c.durationFrames);
  const slot = which === 'loop' ? null : eff[which];
  const preset = which === 'loop' ? (eff.loop?.preset ?? null) : (slot?.preset ?? null);
  const name = (w: Which) => {
    const p = w === 'loop' ? eff.loop?.preset : eff[w]?.preset;
    return p ? t(w === 'loop' ? TEXT_LOOP_NAMES[p as TextLoopPreset] : TEXT_ANIM_NAMES[p as TextAnimPreset].name) : t('None');
  };
  const { playing, play, stop, reduced } = usePlayClip(c, fps, seek);
  const stored = (w: 'in' | 'out') => c.textAnim?.[w]?.frames ?? 0; // 예전 페이드는 줄여 읽지 않는다 — 새 슬롯만
  const cut = (['in', 'out'] as const).filter((w) => stored(w) > max && eff[w]);
  // 예전 페이드는 줄여 읽지 않는다(예전 그림 그대로) — 칸에는 실제 길이를 보이고, 클립 절반을 넘으면 알린다
  const longFade = (['in', 'out'] as const).filter((w) => eff[w === 'in' ? 'legacyIn' : 'legacyOut'] && (eff[w]?.frames ?? 0) > max);

  const pick = (p: TextAnimPreset | TextLoopPreset | null) => {
    if (which === 'loop') {
      patch(setLoopSlot(c, p ? { preset: p as TextLoopPreset, cycleFrames: eff.loop?.cycleFrames ?? Math.round(A.loop.cycle.default * fps) } : null), 'anim-loop');
      return;
    }
    const prev = eff[which];
    patch(setAnimSlot(c, which, p ? { preset: p as TextAnimPreset, frames: Math.min(max, prev?.frames ?? Math.max(1, Math.round(A.defaultSeconds * fps))), ...(TEXT_ANIM_NAMES[p as TextAnimPreset].dir ? { dir: prev?.dir ?? TEXT_ANIM_NAMES[p as TextAnimPreset].dir! } : {}) } : null), `anim-${which}`);
  };
  const length = which === 'loop' ? null : (slot?.frames ?? 0);
  const setLen = (n: number) => {
    if (which === 'loop' || !slot) return;
    patch(setAnimSlot(c, which, { ...slot, frames: Math.max(1, Math.round(n * fps)) }), `anim-${which}-len`);
  };
  const movesWithDir = preset && which !== 'loop' && TEXT_ANIM_NAMES[preset as TextAnimPreset]?.dir;
  const presets = which === 'loop' ? TEXT_ANIM_LOOP : TEXT_ANIM_IN_OUT;
  const label = (p: string) => t(which === 'loop' ? TEXT_LOOP_NAMES[p as TextLoopPreset] : TEXT_ANIM_NAMES[p as TextAnimPreset].name);

  return (
    <Section id={id('anim')} title={t('Animation')}>
      <SegmentedControl<Which> aria-label={t('Animation slot')} size={compact ? 'md' : 'sm'} fullWidth value={which} onValueChange={setWhich} data-testid="anim-slots"
        options={SLOTS.map((w) => ({ value: w, label: <>{t(SLOT_NAME[w])}<span className="lf-visually-hidden"> {name(w)}</span></> }))} />
      {/* 칸 이름은 짧게, 고른 효과 이름은 아래 줄에 (스크린 리더는 칸 이름 뒤에 효과 이름을 함께 읽는다) */}
      <p className="lf-caption lf-mle-txt-hint lf-mle-txt-slots" aria-hidden data-testid="anim-summary">
        {SLOTS.map((w) => <span key={w}><span className="lf-mle-txt-label">{t(SLOT_NAME[w])}</span> {name(w)}</span>)}
      </p>
      <div className="lf-mle-txt-chips" role="group" aria-label={t('Animation preset')} data-testid="anim-presets">
        <Chip on={preset === null} disabled={locked} testId="anim-none" onClick={() => pick(null)}>{t('None')}</Chip>
        {presets.map((p) => <Chip key={p} on={preset === p} disabled={locked} testId={`anim-${p}`} onClick={() => pick(p)}>{label(p)}</Chip>)}
      </div>
      {which !== 'loop' && movesWithDir && slot && (
        <Row id={id('anim-dir')} label={which === 'in' ? t('From') : t('To')}>
          <SegmentedControl<TextAnimDir> aria-label={which === 'in' ? t('From') : t('To')} size={compact ? 'md' : 'sm'} fullWidth value={slot.dir ?? TEXT_ANIM_NAMES[slot.preset].dir!}
            options={TEXT_ANIM_DIRS.map((d) => ({ value: d, label: t(DIR_LABEL[d]) }))} onValueChange={(d) => patch(setAnimSlot(c, which, { ...slot, dir: d }), `anim-${which}-dir`)} />
        </Row>
      )}
      {which !== 'loop' && slot && (
        <>
          <Row id={id('anim-len')} label={which === 'in' ? t('In length') : t('Out length')}>
            <NumberField id={id('anim-len')} value={sec(slot.frames, fps)} min={A.minSeconds} max={Math.max(A.minSeconds, sec(max, fps))} step={0.1} unit="s" testId={`anim-${which}-length`}
              onCommit={(n) => { setLen(n); }} describedBy={id('anim-len-hint')} />
          </Row>
          {!compact && (
            <Slider aria-label={which === 'in' ? t('In length') : t('Out length')} min={A.minSeconds} max={Math.max(A.minSeconds, sec(max, fps))} step={0.1} disabled={locked}
              value={Math.min(sec(slot.frames, fps), Math.max(A.minSeconds, sec(max, fps)))} onChange={setLen} format={(v) => `${v.toFixed(1)} s`} />
          )}
          <p id={id('anim-len-hint')} className="lf-caption lf-mle-txt-hint">
            {slot.preset === 'fade' && eff[which === 'in' ? 'legacyIn' : 'legacyOut'] ? t('Same as the Fade in and Fade out lengths of earlier projects.') : null}{' '}
            {t('Separate from the clip length. At most half of this {len} s clip: {max} s.', { len: sec(c.durationFrames, fps), max: sec(max, fps) })}
          </p>
        </>
      )}
      {which === 'loop' && eff.loop && (
        <>
          <Row id={id('anim-cycle')} label={t('One cycle')}>
            <NumberField id={id('anim-cycle')} value={sec(eff.loop.cycleFrames, fps)} min={A.loop.cycle.min} max={A.loop.cycle.max} step={A.loop.cycle.step} unit="s" testId="anim-loop-cycle"
              onCommit={(n) => patch(setLoopSlot(c, { ...eff.loop!, cycleFrames: Math.max(1, Math.round(n * fps)) }), 'anim-loop-cycle')} />
          </Row>
          <p className="lf-caption lf-mle-txt-hint">{t('Plays between the In and Out animations, over and over, until the clip ends.')}</p>
        </>
      )}
      {cut.length > 0 && (
        <p className="lf-mle-txt-warn lf-caption" role="status" data-testid="anim-too-long">
          <TriangleAlert size={14} aria-hidden /> {t('The {slots} animation is longer than half of this {len} s clip, so it plays for {max} s. Make the clip longer to keep it.', { slots: cut.map((w) => (w === 'in' ? t('In') : t('Out'))).join(' / '), len: sec(c.durationFrames, fps), max: sec(max, fps) })}
        </p>
      )}
      {longFade.length > 0 && (
        <p className="lf-mle-txt-warn lf-caption" role="status" data-testid="anim-fade-long">
          <TriangleAlert size={14} aria-hidden /> {t('The {slots} fade is longer than half of this {len} s clip. It plays in full, so the In and Out can overlap.', { slots: longFade.map((w) => (w === 'in' ? t('In') : t('Out'))).join(' / '), len: sec(c.durationFrames, fps) })}
        </p>
      )}
      {hidden ? (
        <p className="lf-caption lf-mle-txt-hint" role="status"><Eraser size={14} aria-hidden /> {t('This text shows a value that isn’t set for this work yet, so it stays hidden. Its animation can’t play until it shows.')}</p>
      ) : (
        <div className="lf-row" style={{ gap: 12, alignItems: 'center' }}>
          <Button size="sm" variant="secondary" leadingIcon={playing ? <Square size={14} /> : <Play size={14} />} onClick={playing ? stop : play} disabled={!shown} data-testid="anim-play">
            {playing ? t('Stop') : t('Play preview')}
          </Button>
          <span className="lf-caption lf-mle-txt-hint" role="status">{reduced ? t('Your device asks for less motion, so this jumps to the end of the In animation.') : t('Plays this clip once in the preview.')}</span>
        </div>
      )}
    </Section>
  );
}

// ── Text cards ──
const THUMB_LINES: Record<TextCardId, { w: number; look: 'plain' | 'box' | 'label' }[]> = {
  'title-card': [{ w: 62, look: 'plain' }, { w: 34, look: 'plain' }],
  'lower-third': [{ w: 58, look: 'box' }, { w: 30, look: 'label' }],
  'ending-card': [{ w: 60, look: 'plain' }, { w: 38, look: 'plain' }, { w: 52, look: 'plain' }],
};
export const BINDING_NAME: Partial<Record<TextBinding, string>> = { title: 'Work name', creator: 'Creator name', 'part-count': 'Part count', 'work-link': 'Work page address' };
/** 카드 아래 안내: 빠진 정보마다 고정 문구 한 줄 (조각을 이어 붙이지 않는다) */
const NEEDS_LINE: Partial<Record<TextBinding, string>> = { title: 'Needs a work name', creator: 'Needs a creator name', 'part-count': 'Needs a part count', 'work-link': 'Needs a work page address' };

/** 글자 카드 고르기 (Add text 안): 값이 없는 줄은 그 줄만 빠진다고 미리 알린다 */
export function CardPicker({ s, t, onPick }: { s: ProjectSnapshot; t: T; onPick: (id: TextCardId) => void }) {
  return (
    <div className="lf-stack" style={{ gap: 8 }}>
      <b className="lf-mle-txt-h3" id="txt-cards">{t('Text cards')}</b>
      <p className="lf-caption lf-mle-txt-hint">{t('Ready-made looks that fill in from your work, so they stay right if it changes.')}</p>
      <ul className="lf-mle-txt-cards" aria-labelledby="txt-cards">
        {TEXT_CARD_IDS.map((cid) => {
          const spec = TEXT_CARDS[cid]; const { dropped } = cardLines(s, cid);
          return (
            <li key={cid}>
              <button type="button" className="lf-mle-txt-card" onClick={() => onPick(cid)} data-testid={`text-card-${cid}`} aria-describedby={`card-${cid}-hint`}>
                <span className="lf-mle-txt-card__thumb" data-anchor={spec.anchor} aria-hidden>
                  {THUMB_LINES[cid].map((l, i) => <i key={i} data-look={l.look} style={{ width: `${l.w}%` }} />)}
                </span>
                <b>{t(spec.name)}</b>
                <span className="lf-caption" id={`card-${cid}-hint`}>
                  {dropped.length ? dropped.map((b) => <span key={b} className="lf-mle-txt-need">{NEEDS_LINE[b] ? t(NEEDS_LINE[b]) : t(BINDING_NAME[b] ?? b)}</span>) : t(spec.hint)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="lf-caption lf-mle-txt-hint">{t('Each card adds 1 to 3 text clips with their own look and animation.')}</p>
    </div>
  );
}
