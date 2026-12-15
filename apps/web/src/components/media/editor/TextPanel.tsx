// Media Lab v2 편집기 · Text 패널 (D4 MLE04). 글자 더하기(Title · Subtitle · Work info · Call to action · Caption) · 이 영상의 글자 목록 ·
// 고른 글자의 Content(바인딩 · 직접 쓴 글) · Style(굵기 · 크기 · 색 · 정렬) · Place(자리 · X/Y · 줄 수 · 불투명도) · Time(나타나는 때 · 길이 · 페이드).
// 모두 dispatch(op) — 되돌리기 한 단계 · 자동 저장. 글자는 evaluate()가 정하니 미리보기와 내보내기가 같다
import { EyeOff, Heading1, Heading2, List, Lock, Megaphone, RotateCcw, Trash2, Type, X } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { Button, IconButton, NativeSelect, SegmentedControl, Switch, Textarea, useToast } from 'ultima-ds';
import { TEXT_EDIT_CONFIG, TEXT_PLACES, TEXT_PRESET_IDS, type TextPlace, type TextPresetId } from '@api/lib/media-editor-text-config';
import { DIRECT_CONFIG } from '@api/lib/media-direct-config';
import { TEXT_CARDS, type TextCardId } from '@api/lib/media-text-style-config';
import { addTextCard } from '@api/lib/media-scene/text-cards';
import {
  availableBindings, resolveText, sceneAt, secondsToFrames, sizedWork, TEXT_BINDINGS, updateClip, type Bounds, type Clip, type MediaAspect, type OpResult, type ProjectSnapshot, type TextBinding, type TextStyle, type Track,
} from '@api/lib/media-scene';
import { SizeInput, sizeSource } from '@/components/media/quick/SizeInput';
import { placeText } from '@api/lib/media-scene/text-move';
import { setTrackFlags } from '@api/lib/media-scene/timeline-ops';
import { addTextPreset, boxLines, boxPlace, moveTextBox, placeBox, resizeTextBox, setTextLines, textLinesNeeded } from '@api/lib/media-scene/text-edit';
import { aspectBoxOf } from '@api/lib/media-scene/reflow';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { textFormatter } from '@/lib/media/text-format';
import { NumberField, Row, Section } from './fields';
import type { EditorOp, EditorPanelProps, OpOutcome } from './panels';
import { BrandApply, BrandContext } from '@/components/media/BrandApply';
import { endingLineClip, endingLineOf } from '@api/lib/media-scene/closing-line';
import { clock } from './time';
import { AnimationGroup, BINDING_NAME, CardPicker, StyleGroup } from './TextStyleAnim';
import { TEXT_PART_EVENT, takeTextPart, type TextPart } from './text-part-bus';
import '@/styles/media-editor-text.css';

const PRESET: Record<TextPresetId, { label: string; hint: string; icon: typeof Type }> = {
  title: { label: 'Title', hint: 'Work name, big', icon: Heading1 },
  subtitle: { label: 'Subtitle', hint: 'Creator name', icon: Heading2 },
  'work-info': { label: 'Work info', hint: 'Parts, size, progress', icon: List },
  cta: { label: 'Call to action', hint: 'Your own words and link', icon: Megaphone },
  caption: { label: 'Caption', hint: 'Free text', icon: Type },
};
export const BINDING_LABEL: Record<TextBinding, string> = {
  title: 'Work name', creator: 'Creator name', 'part-count': 'Part count', dimensions: 'Size', 'build-progress': 'Build progress', 'work-link': 'Work page address', custom: 'Your own words', 'step-number': 'Step number',
};
const BINDING_ORDER: TextBinding[] = ['title', 'creator', 'part-count', 'dimensions', 'build-progress', 'work-link', 'custom'];
const PLACE_LABEL: Record<TextPlace, string> = {
  'top-left': 'Top left', 'top-center': 'Top centre', 'top-right': 'Top right', 'middle-left': 'Middle left', 'middle-center': 'Centre', 'middle-right': 'Middle right',
  'bottom-left': 'Bottom left', 'bottom-center': 'Bottom centre', 'bottom-right': 'Bottom right',
};
const MAX_LINES = 4;

const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ c, t })));
/** 목록 · 머리의 이름: 지금 보이는 글자, 없으면 바인딩 이름 */
export function textName(t: T, s: ProjectSnapshot, c: Clip, bounds: Bounds | null = null): string {
  if (!c.text) return t('Text');
  const shown = resolveText(c.text, sizedWork(s.work, bounds), { assembled: c.text.binding === 'build-progress' ? 0.5 : null }, textFormatter(t));
  return c.text.binding === 'build-progress' ? t('Build progress') : shown ?? t(BINDING_LABEL[c.text.binding]);
}
const sec = (f: number, fps: number) => Number((f / fps).toFixed(1));
/** "0:00.5" — 프레임이 기준, 초는 보여 주기만 */
const stamp = (f: number, fps: number) => `${clock(f, fps)}.${Math.floor(((f / fps) % 1) * 10)}`;

export function TextPanel({ snapshot: s, dispatch, selection, select, frame, seek, compact, modelBounds, aspect, undoIf }: EditorPanelProps) {
  const t = useT();
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [focusWords, setFocusWords] = useState(false);
  const brands = useContext(BrandContext);
  const list = textClips(s);
  const sel = selection?.kind === 'clip' ? list.find((x) => x.c.id === selection.id) ?? null : null;
  // 거절된 편집은 편집기가 알린다 (dispatch가 알림을 띄운다) — 여기서는 dispatch 밖에서 계산한 것(더하기)만 알린다
  // 글자를 고쳤는데 재생 헤드가 그 글자 구간 밖이면 고친 것이 미리보기에 안 보인다 — 고친(또는 새로 만든) 글자가 다 나타난 프레임으로 옮긴다 (이미 안이면 그대로).
  // 어느 글자인지는 편집이 알려 준다: update-clip은 그 clipId, 그 밖의 편집은 부른 쪽이 넘긴 showId (선택해 둔 글자를 함부로 따라가지 않는다)
  const reveal = (snap: ProjectSnapshot, id: string | undefined) => {
    const c = id ? snap.tracks.flatMap((x) => x.clips).find((x) => x.id === id) : undefined;
    if (c && c.durationFrames > 0 && (frame < c.startFrame || frame >= c.startFrame + c.durationFrames)) seek(c.startFrame + Math.min(c.fadeInFrames, c.durationFrames - 1));
  };
  const run = (op: EditorOp, showId?: string): boolean => {
    const r = dispatch(op);
    if (r.ok) {
      setError(null);
      const id = showId ?? (op.type === 'update-clip' ? op.clipId : undefined);
      if (id) reveal(op.type === 'replace' ? op.snapshot : s, id);
    }
    return r.ok;
  };

  const add = (id: TextPresetId) => {
    const at = sceneAt(s, frame); const dark = at ? BACKGROUNDS[at.scene.environment.background].dark : true;
    const color = dark ? TEXT_EDIT_CONFIG.colours[0]!.hex : TEXT_EDIT_CONFIG.colours[1]!.hex;
    const r = addTextPreset(s, id, frame, { color });
    if (!r.ok || !r.clipId || !r.trackId) { setError(reason(t, r as OpOutcome)); return; }
    if (run({ type: 'replace', snapshot: r.snapshot }, r.clipId)) {
      select({ kind: 'clip', id: r.clipId, trackId: r.trackId });
      setFocusWords(id === 'cta' || id === 'caption');
    }
  };
  /** 글자 카드 (FT-C05 · C06): 재생 헤드에 1~3개를 한 번에 — 되돌리기 한 단계, 첫 글자를 고른다. 값이 없는 줄은 빠지고 이유를 알린다 */
  const addCard = (id: TextCardId) => {
    const at = sceneAt(s, frame); const dark = at ? BACKGROUNDS[at.scene.environment.background].dark : true;
    const color = dark ? TEXT_EDIT_CONFIG.colours[0]!.hex : TEXT_EDIT_CONFIG.colours[1]!.hex;
    const r = addTextCard(s, id, frame, { color });
    if (!r.ok) { setError(r.reason === 'empty' ? t('This card needs details of your work that aren’t set yet. Fill them in first, or add a text of your own.') : r.reason === 'full' ? t('There are already many text rows. Delete some text before adding another card.') : reason(t, r as OpOutcome)); return; }
    if (!run({ type: 'replace', snapshot: r.snapshot }, r.clipIds[0])) return;
    select({ kind: 'clip', id: r.clipIds[0]!, trackId: r.trackIds[0]! });
    const first = r.snapshot.tracks.flatMap((x) => x.clips).find((x) => x.id === r.clipIds[0]);
    const n = r.clipIds.length; const time = stamp(first?.startFrame ?? frame, s.fps);
    const left = r.dropped.length ? ` ${t('The {what} line was left out because it isn’t set for this work yet.', { what: r.dropped.map((b) => t(BINDING_NAME[b] ?? b)).join(', ') })}` : '';
    toast({
      title: id === 'title-card' ? t('Title card added') : id === 'lower-third' ? t('Lower third added') : t('Ending card added'), tone: 'success',
      description: `${n === 1 ? t('1 text clip at {time}. It stays linked to your work.', { time }) : t('{n} text clips at {time}. They stay linked to your work.', { n, time })}${left}`,
      ...(undoIf ? { action: { label: t('Undo'), onClick: () => { if (!undoIf(r.snapshot)) toast({ title: t('Something else changed after this card, so Undo here would undo the wrong thing. Use Undo at the top to step back.'), tone: 'info' }); } } } : {}),
    });
  };
  const pick = (c: Clip, tr: Track) => {
    select({ kind: 'clip', id: c.id, trackId: tr.id });
    if (frame < c.startFrame || frame >= c.startFrame + c.durationFrames) seek(c.startFrame);
  };

  return (
    <div className="lf-mle-txt" data-testid="panel-text" data-compact={compact || undefined}>
      {error && <p className="lf-mle-txt-error" role="alert">{error}</p>}
      {sel && <TextInspector key={sel.c.id} s={s} aspect={aspect ?? s.aspect} clip={sel.c} track={sel.t} run={run} t={t} bounds={modelBounds} compact={compact} frame={frame} seek={seek} onClose={() => select(null)} focusWords={focusWords} onFocused={() => setFocusWords(false)} />}
      <Section id="txt-add" title={t('Add text')}>
        <ul className="lf-mle-txt-presets">
          {TEXT_PRESET_IDS.map((id) => {
            const P = PRESET[id];
            return (
              <li key={id}><button type="button" className="lf-mle-txt-preset" onClick={() => add(id)} data-testid={`text-add-${id}`}>
                <P.icon size={18} aria-hidden />
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t(P.label)}</b><span className="lf-caption">{t(P.hint)}</span></span>
              </button></li>
            );
          })}
        </ul>
        <span className="lf-caption">{t('New text starts at the playhead.')}</span>
        <CardPicker s={s} t={t} onPick={addCard} />
      </Section>
      <Section id="txt-list" title={t('In this video')}>
        {list.length ? (
          <ul className="lf-mle-txt-items">
            {[...list].sort((a, b) => a.c.startFrame - b.c.startFrame).map(({ c, t: tr }) => (
              <li key={c.id}><button type="button" className="lf-mle-txt-item" aria-pressed={sel?.c.id === c.id} onClick={() => pick(c, tr)} data-testid="text-item">
                <span className="lf-clamp1">{textName(t, s, c, modelBounds)}</span>
                <span className="lf-caption">{stamp(c.startFrame, s.fps)} – {stamp(c.startFrame + c.durationFrames, s.fps)}</span>
              </button></li>
            ))}
          </ul>
        ) : <p className="lf-caption" style={{ margin: 0 }}>{t('No text in this video yet.')}</p>}
      </Section>
      {brands && (
        <Section id="txt-brand" title={t('Brand')}>
          <BrandApply snapshot={s} compact={compact} run={(f) => { const r = f(s); if (r.ok) run({ type: 'replace', snapshot: r.snapshot }, endingLineOf(r.snapshot) !== endingLineOf(s) ? endingLineClip(r.snapshot)?.clip.id : undefined); return r; }} />
        </Section>
      )}
    </div>
  );
}

function reason(t: T, r: OpOutcome): string | null {
  if (r.ok) return null;
  const m: Record<string, string> = {
    overlap: 'That would overlap another text on the same row. Move it or make it shorter first.',
    'out-of-range': 'That doesn’t fit inside the video.', locked: 'That text is locked.', 'too-short': 'Text needs to stay on screen for at least one frame.',
  };
  return t(m[r.reason] ?? 'That change didn’t work. Try again.');
}

type Part = TextPart;
const PART_LABEL: Record<Part, string> = { words: 'Words', style: 'Style', animation: 'Animation', time: 'Time' };
function TextInspector({ s, aspect: a, clip: c, track, run, t, onClose, focusWords, onFocused, bounds, compact, frame, seek }: {
  s: ProjectSnapshot; aspect: MediaAspect; clip: Clip; track: Track; run: (op: EditorOp, showId?: string) => boolean; t: T; onClose: () => void; focusWords: boolean; onFocused: () => void;
  bounds: Bounds | null; compact: boolean; frame: number; seek: (f: number) => void;
}) {
  // 휴대폰 시트(FT-CM01~CM02)는 Words · Style · Animation · Time 넷으로 나눠 한 번에 하나만 (컴퓨터는 한 줄로 이어서)
  const [part, setPart] = useState<Part>('words');
  const showPart = (p: Part) => !compact || part === p;
  const words = useRef<HTMLTextAreaElement>(null);
  // 미리보기 선택 툴바의 Edit · Style · Animation (슬라이스 B): 그 묶음으로 간다 — 폰은 그 칸을 열고, 컴퓨터는 그 자리로 스크롤 (Edit은 문구 칸에 초점)
  useEffect(() => {
    const go = (p: TextPart) => {
      setPart(p);
      requestAnimationFrame(() => {
        if (p === 'words') { (words.current ?? document.getElementById(`txt-${c.id}-show`))?.focus(); return; }
        document.getElementById(`txt-${c.id}-${p === 'animation' ? 'anim' : p}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    };
    const first = takeTextPart(); if (first) go(first);
    const on = (e: Event) => { const p = (e as CustomEvent<{ part: TextPart }>).detail?.part; if (p) { takeTextPart(); go(p); } };
    addEventListener(TEXT_PART_EVENT, on); return () => removeEventListener(TEXT_PART_EVENT, on);
  }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focusWords && c.text?.binding === 'custom') { words.current?.focus(); onFocused(); } }, [focusWords]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = c.text ?? { binding: 'custom' as const, content: '' };
  const style: TextStyle = c.textStyle ?? { size: 48, weight: 700, color: '#ffffff', align: 'left' };
  // 자리는 보고 있는 비율에서 (다른 비율이면 따로 둔 자리 · 없으면 다시 놓인 자리 — 고치면 편집기가 그 비율의 자리로 둔다)
  const box = (a === s.aspect ? c.box : aspectBoxOf(s, c.id, a)) ?? placeBox(a, { w: 0.6, h: 0.05 }, 'bottom-left');
  // 크기는 직접 넣은 값, 없으면 모델 상자에서 잰 값 (미리보기 · 내보내기와 같은 sizedWork)
  const work = sizedWork(s.work, bounds);
  const has = availableBindings(work);
  const fmt = textFormatter(t);
  const shown = resolveText(text, work, { assembled: null }, fmt);
  const editWork = (op: (x: ProjectSnapshot) => OpResult, key?: string) => { const r = op(s); if (r.ok) run({ type: 'replace', snapshot: r.snapshot, ...(key ? { coalesceKey: `text:${key}` } : {}) }, c.id); };
  const locked = track.locked || c.locked;
  const id = (k: string) => `txt-${c.id}-${k}`;
  /** 줄 잠금과 클립 잠금을 한 번에 풀기 (되돌리기 한 단계) */
  const unlock = () => {
    const a = track.locked ? setTrackFlags(s, track.id, { locked: false }) : { ok: true as const, snapshot: s };
    const b = a.ok && c.locked ? updateClip(a.snapshot, c.id, { locked: false }) : a;
    if (b.ok) run({ type: 'replace', snapshot: b.snapshot });
  };
  const hide = (hidden: boolean) => run({ type: 'set-track', trackId: track.id, patch: { hidden } });
  const k = (f: string) => ({ coalesceKey: `text:${c.id}:${f}` });
  const patch = (p: Partial<Clip>, f?: string) => run({ type: 'update-clip', clipId: c.id, patch: p, ...(f ? k(f) : {}) });
  const place = boxPlace(a, box);
  const lines = boxLines(a, box, style.size);
  const missing = text.binding !== 'custom' && text.binding !== 'build-progress' && text.binding !== 'step-number' && !has[text.binding];

  const setBinding = (b: TextBinding) => {
    // 작품 값에서 "직접 쓰기"로: 지금 보이는 글을 그대로 옮겨 이 영상에서만 고친다
    const content = b === 'custom' && text.binding !== 'custom' ? shown ?? '' : text.content;
    patch({ text: { binding: b, content } });
  };

  return (
    <div className="lf-mle-txt-inspector" data-testid="text-inspector">
      <div className="lf-mle-txt-head">
        <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <h3 className="lf-mle-txt-title lf-clamp1">{textName(t, s, c, bounds)}</h3>
          <span className="lf-caption">{t('Text · {from} – {to}', { from: stamp(c.startFrame, s.fps), to: stamp(c.startFrame + c.durationFrames, s.fps) })}</span>
        </div>
        <IconButton size="sm" variant="ghost" aria-label={t('Delete this text')} icon={<Trash2 size={16} />} disabled={locked} onClick={() => run({ type: 'remove-clip', clipId: c.id })} data-testid="text-delete" />
        <IconButton size="sm" variant="ghost" aria-label={t('Done with this text')} icon={<X size={16} />} onClick={onClose} />
      </div>
      {compact && (
        // 폰엔 타임라인이 없어서 잠금 · 숨김이 시트 맨 위 스위치 (FT-AM01). 숨김은 이 글자의 줄 전체
        <div className="lf-ftl-phone-switches" data-testid="text-phone-switches">
          <div className="lf-ftl-phone-switch">
            <span><b id={id('show-sw')}>{t('Show in the video')}</b><span id={id('show-sw-d')} className="lf-caption">{t('Off hides this text from the preview and the export.')}</span></span>
            <Switch aria-label={t('Show in the video')} aria-describedby={id('show-sw-d')} checked={!track.hidden} data-testid="text-show-switch" onChange={(e) => (e.currentTarget.checked ? hide(false) : run({ type: 'hide-clip', clipId: c.id, hidden: true }))} />
          </div>
          <div className="lf-ftl-phone-switch">
            <span><b>{t('Lock this text')}</b><span id={id('lock-sw-d')} className="lf-caption">{t('Stops moves and edits. Copy still works.')}</span></span>
            <Switch aria-label={t('Lock this text')} aria-describedby={id('lock-sw-d')} checked={locked} data-testid="text-lock-switch" onChange={(e) => (e.currentTarget.checked ? run({ type: 'update-clip', clipId: c.id, patch: { locked: true } }) : unlock())} />
          </div>
        </div>
      )}
      {locked && !compact && (
        <div className="lf-ftl-note" data-testid="text-locked-note">
          <Lock size={18} aria-hidden />
          <span><b>{t('This text is locked.')}</b><span className="lf-caption">{t('Unlock it to move or change it.')}</span></span>
          <Button size="sm" variant="secondary" onClick={unlock} data-testid="text-unlock">{t('Unlock')}</Button>
        </div>
      )}
      {track.hidden && !compact && (
        <div className="lf-ftl-note" data-testid="text-hidden-note">
          <EyeOff size={18} aria-hidden />
          <span><b>{t('This track is hidden.')}</b><span className="lf-caption">{t('It doesn’t show in the preview or the export.')}</span></span>
          <Button size="sm" variant="secondary" onClick={() => hide(false)} data-testid="text-show">{t('Show again')}</Button>
        </div>
      )}
      {compact && (
        <SegmentedControl<Part> aria-label={t('Text settings')} size="md" fullWidth value={part} onValueChange={setPart} data-testid="text-parts"
          options={(['words', 'style', 'animation', 'time'] as const).map((v) => ({ value: v, label: t(PART_LABEL[v]) }))} />
      )}
      <fieldset className="lf-mle-txt-fields" disabled={locked}>
        {showPart('words') && (
        <Section id={id('content')} title={t('Content')}>
          <Row id={id('show')} label={t('Show')}>
            <NativeSelect id={id('show')} value={text.binding} onChange={(e) => setBinding(e.currentTarget.value as TextBinding)} aria-describedby={id('show-hint')} data-testid="text-binding">
              {(text.binding === 'step-number' ? [...BINDING_ORDER, 'step-number' as const] : BINDING_ORDER).filter((b) => (TEXT_BINDINGS as readonly string[]).includes(b)).map((b) => (
                <option key={b} value={b}>{t(BINDING_LABEL[b])}{b !== 'custom' && b !== 'build-progress' && b !== 'step-number' && !has[b] ? ` (${t('not set')})` : ''}</option>
              ))}
            </NativeSelect>
          </Row>
          {text.binding === 'custom' ? (
            <div className="lf-stack" style={{ gap: 6 }}>
              <label htmlFor={id('words')} className="lf-mle-txt-label">{t('Words')}</label>
              <Textarea ref={words} id={id('words')} rows={2} maxLength={140} value={text.content} aria-describedby={id('show-hint')} data-testid="text-words"
                onChange={(e) => patch({ text: { binding: 'custom', content: e.currentTarget.value } }, 'words')} />
            </div>
          ) : null}
          <p id={id('show-hint')} className="lf-caption lf-mle-txt-hint">
            {text.binding === 'custom' ? t('Your own words, only in this video. Empty text isn’t shown.')
              : text.binding === 'build-progress' ? t('Counts up while the model builds. It only shows in scenes with a build-up animation.')
              : text.binding === 'work-link' ? (missing ? t('Shows the address of your work page once the work is public. Until then the text stays hidden.') : t('The address of your public work page. A video can’t hold a link, so it shows as text.'))
              : text.binding === 'dimensions' ? (sizeSource(s, bounds) === 'typed' ? t('Typed in for this project. Clear the boxes to use the size from the 3D model.') : sizeSource(s, bounds) === 'model' ? t('Measured from the 3D model. Type it in below to change it.') : t('Type the size in below to show it. Until then the text stays hidden.'))
              : missing ? t('This isn’t filled in for your work yet, so the text stays hidden. Pick “Your own words” to write it here.')
              : t('Filled in from your work.')}
          </p>
          {text.binding === 'dimensions' && <SizeInput s={s} bounds={bounds} edit={editWork} compact={compact} />}
          {text.binding !== 'custom' && !missing && text.binding !== 'build-progress' && (
            <Button size="sm" variant="secondary" onClick={() => setBinding('custom')}>{t('Change it only for this video')}</Button>
          )}
        </Section>
        )}
        {showPart('style') && <StyleGroup s={s} c={c} style={style} shown={shown} t={t} compact={compact} frame={frame} locked={locked} setStyle={(next, key) => {
          // 배경 상자를 켜면 글자가 양옆 안쪽으로 들어가 줄이 늘 수 있다 — 상자 높이를 줄 수에 맞춘다 (안 그러면 마지막 줄이 …로 잘린다)
          const need = next.background && !style.background && shown ? textLinesNeeded(a, shown, box.w, next) : 0;
          patch({ textStyle: next, ...(need > boxLines(a, box, next.size) ? { box: setTextLines(a, box, next.size, need) } : {}) }, key);
        }} setSize={(n) => { patch({ textStyle: { ...style, size: n }, box: resizeTextBox(a, box, style.size, n) }, 'size'); }} patch={patch} id={id} />}
        {showPart('animation') && <AnimationGroup s={s} c={c} shown={shown} t={t} compact={compact} locked={locked} patch={patch} id={id} seek={seek} hidden={missing} />}
        {showPart('time') && (
        <Section id={id('place')} title={t('Place')}>
          <Row id={id('position')} label={t('Position')}>
            <NativeSelect id={id('position')} value={place ?? ''} onChange={(e) => { const v = e.currentTarget.value as TextPlace; if (!v) return; if (a === s.aspect) editWork((x) => placeText(x, c.id, placeBox(a, box, v))); else patch({ box: placeBox(a, box, v) }); }} data-testid="text-position">
              {!place && <option value="">{t('Where you put it')}</option>}
              {TEXT_PLACES.map((p) => <option key={p} value={p}>{t(PLACE_LABEL[p])}</option>)}
            </NativeSelect>
          </Row>
          <Row id={id('x')} label={t('From the left')}>
            <NumberField id={id('x')} value={box.x * 100} min={-(1 - TEXT_EDIT_CONFIG.keepOnScreen) * box.w * 100} max={(1 - TEXT_EDIT_CONFIG.keepOnScreen * box.w) * 100} step={TEXT_EDIT_CONFIG.nudgePct} unit="%" testId="text-x"
              onCommit={(n) => patch({ box: moveTextBox(a, box, n / 100, box.y), moved: true }, 'x')} />
          </Row>
          <Row id={id('y')} label={t('From the top')}>
            <NumberField id={id('y')} value={box.y * 100} min={-(1 - TEXT_EDIT_CONFIG.keepOnScreen) * box.h * 100} max={(1 - TEXT_EDIT_CONFIG.keepOnScreen * box.h) * 100} step={TEXT_EDIT_CONFIG.nudgePct} unit="%" testId="text-y"
              onCommit={(n) => patch({ box: moveTextBox(a, box, box.x, n / 100), moved: true }, 'y')} />
          </Row>
          <Row id={id('lines')} label={t('Lines')}>
            <NativeSelect id={id('lines')} value={String(Math.min(lines, MAX_LINES))} onChange={(e) => patch({ box: setTextLines(a, box, style.size, Number(e.currentTarget.value)) })}>
              {Array.from({ length: MAX_LINES }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </NativeSelect>
          </Row>
          <Row id={id('rotation')} label={t('Rotation')}>
            <NumberField id={id('rotation')} value={c.rotationDeg ?? 0} min={DIRECT_CONFIG.rotation.min} max={DIRECT_CONFIG.rotation.max} unit="°" testId="text-rotation"
              onCommit={(n) => patch({ rotationDeg: n === 0 ? undefined : n }, 'rotation')} />
            <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!c.rotationDeg} onClick={() => patch({ rotationDeg: undefined })} data-testid="text-rotation-reset">{t('Reset')}</Button>
          </Row>
          <Row id={id('opacity')} label={t('Opacity')}>
            <NumberField id={id('opacity')} value={Math.round(c.opacity * 100)} min={0} max={100} unit="%" onCommit={(n) => patch({ opacity: n / 100 }, 'opacity')} />
          </Row>
          <p className="lf-caption lf-mle-txt-hint">{t('Text stays inside the safe zone. You can also drag it on the preview.')}</p>
        </Section>
        )}
        {showPart('time') && (
        <Section id={id('time')} title={t('Time')}>
          <Row id={id('start')} label={t('Appears')}>
            <NumberField id={id('start')} value={sec(c.startFrame, s.fps)} min={0} max={sec(s.durationFrames - 1, s.fps)} step={0.1} unit="s" testId="text-start"
              onCommit={(n) => run({ type: 'move-clip', clipId: c.id, startFrame: secondsToFrames(n, s.fps), ...k('start') })} />
          </Row>
          <Row id={id('length')} label={t('Length')}>
            <NumberField id={id('length')} value={sec(c.durationFrames, s.fps)} min={0.1} max={sec(s.durationFrames, s.fps)} step={0.1} unit="s" testId="text-length"
              onCommit={(n) => run({ type: 'trim-clip', clipId: c.id, edge: 'end', frame: c.startFrame + Math.max(1, secondsToFrames(n, s.fps)), ...k('length') })} />
          </Row>
        </Section>
        )}
      </fieldset>
    </div>
  );
}
