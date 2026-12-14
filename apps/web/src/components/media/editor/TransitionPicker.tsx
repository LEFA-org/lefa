// 전환 고르기 한 벌 (Fine-tune 슬라이스 D · FT-D01 ~ D03 · DM01): 효과 그림 칩 · 방향 · 길이 슬라이더 · Preview · Apply to all transitions.
// Scene 탭 · 타임라인 전환 블록의 팝오버 · 휴대폰 시트가 같은 조각을 쓴다. 칩 그림은 transitionMix를 절반쯤 진행한 값으로 그린다 — 미리보기 · 내보내기와 같은 함수라 그림이 곧 결과다.
// 바꾸는 것은 모두 dispatch(op) — 한 번이 되돌리기 한 단계(슬라이더는 끄는 동안 한 단계), 자동 저장. 규칙(한도 · 첫 장면)은 media-editor-scene이 지킨다
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Info, Layers, Play } from 'lucide-react';
import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { Button, useToast } from 'ultima-ds';
import { TRANSITION_CONFIG } from '@api/lib/media-ft-transition-config';
import { applyTransitionToAll, minTransitionFrames, retimeTransition, transitionFor, transitionLimits } from '@api/lib/media-editor-scene';
import { transitionMix } from '@api/lib/media-export/render-plan';
import { isDirectional, makeTransition, sortedScenes, transitionChoiceOf, transitionDirOf, type ProjectSnapshot, type TransitionChoice, type TransitionDir } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import type { EditorOp, OpOutcome } from './panels';
import '@/styles/media-ft-transitions.css';

/** 고르는 이름 (화면 · 스크린리더). 번역 키는 영어 문장 */
export const TRANSITION_NAME: Record<TransitionChoice, string> = {
  cut: 'Cut', fade: 'Fade', 'cross-dissolve': 'Dissolve', slide: 'Slide', zoom: 'Zoom', wipe: 'Wipe', push: 'Push', flash: 'Flash',
};
const DIR_ICON: Record<TransitionDir, typeof ArrowLeft> = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown };
const DIR_NAME: Record<TransitionDir, string> = { left: 'From the left', right: 'From the right', up: 'From the top', down: 'From the bottom' };
const DIR_NOTE: Record<TransitionDir, string> = {
  left: 'The new scene comes in from the left.', right: 'The new scene comes in from the right.', up: 'The new scene comes in from the top.', down: 'The new scene comes in from the bottom.',
};
const DIRS: TransitionDir[] = ['left', 'right', 'up', 'down'];

/** 효과를 절반쯤 진행한 그림: 앞 장면(밝은) · 뒤 장면(어두운) 두 겹을 transitionMix 그대로 놓는다 */
export function TransitionArt({ choice, dir = 'right' }: { choice: TransitionChoice; dir?: TransitionDir }) {
  const mix = transitionMix(makeTransition(choice, 1, dir), TRANSITION_CONFIG.chipProgress);
  const from: CSSProperties = { opacity: mix.from, transform: `translate(${mix.fromShiftX * 100}%, ${mix.fromShiftY * 100}%)` };
  const to: CSSProperties = {
    opacity: mix.to, transform: `translate(${mix.shiftX * 100}%, ${mix.shiftY * 100}%) scale(${mix.scale})`,
    ...(mix.clip ? { clipPath: `inset(${mix.clip.y * 100}% ${(1 - mix.clip.x - mix.clip.w) * 100}% ${(1 - mix.clip.y - mix.clip.h) * 100}% ${mix.clip.x * 100}%)` } : {}),
  };
  return (
    <span className="lf-ftt-art" aria-hidden>
      <span className="lf-ftt-art__layer lf-ftt-art__layer--from" style={from}><i /></span>
      <span className="lf-ftt-art__layer lf-ftt-art__layer--to" style={to}><i /></span>
      {mix.flash > 0 && <span className="lf-ftt-art__flash" style={{ opacity: mix.flash }} />}
    </span>
  );
}

type Props = {
  snapshot: ProjectSnapshot; sceneId: string;
  dispatch: (op: EditorOp) => OpOutcome;
  /** 재생 헤드를 옮긴다 — Preview가 전환을 한 번 지나간다. 없으면 Preview는 숨는다 */
  seek?: (frame: number) => void;
  /** 토스트의 Undo: 지금 스냅샷이 expected 그대로일 때만 한 단계 되돌린다 */
  undoIf?: (expected: ProjectSnapshot) => boolean;
  /** 휴대폰 시트: 칩 3열 · 44px 이상 */
  compact?: boolean;
};

export function TransitionPicker({ snapshot: s, sceneId, dispatch, seek, undoIf, compact }: Props) {
  const t = useT(); const uid = useId(); const { toast } = useToast();
  const list = sortedScenes(s.scenes); const index = list.findIndex((x) => x.id === sceneId); const sc = list[index];
  const raf = useRef<number | null>(null);
  // 슬라이더 한 번 끌기(또는 키를 누르고 있는 동안)가 되돌리기 한 단계 — 끌기마다 새 키라 이어서 두 번 끌어도 합쳐지지 않는다
  const dragKey = useRef<string | null>(null);
  useEffect(() => () => { if (raf.current !== null) cancelAnimationFrame(raf.current); }, []);
  if (!sc) return null;

  const first = index === 0;
  const now = sc.transition; const choice = transitionChoiceOf(now); const dir = transitionDirOf(now); const cut = now.type === 'cut';
  const { limit, bound } = transitionLimits(s, sceneId); const min = Math.min(minTransitionFrames(s.fps), limit);
  const over = !cut && now.durationFrames > limit;
  const secs = (f: number) => Number((f / s.fps).toFixed(2));
  const set = (c: TransitionChoice, d?: TransitionDir) => { const tr = transitionFor(s, sceneId, c, undefined, d); if (tr) dispatch({ type: 'update-scene', sceneId, patch: { transition: tr } }); };
  const retime = (seconds: number) => {
    const tr = retimeTransition(s, sceneId, Math.round(seconds * s.fps));
    if (tr && tr.durationFrames !== now.durationFrames) dispatch({ type: 'update-scene', sceneId, patch: { transition: tr }, coalesceKey: (dragKey.current ??= `transition-length:${sceneId}:${Date.now()}`) });
  };

  // Preview: 전환 앞 여유부터 끝까지 재생 헤드를 한 번 지나간다 (소리 없이 — 미리보기와 같은 evaluate가 그린다)
  const preview = () => {
    if (!seek || cut) return;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    const lead = Math.round(TRANSITION_CONFIG.previewLeadSeconds * s.fps);
    const from = Math.max(0, sc.startFrame - lead); const to = Math.min(s.durationFrames - 1, sc.startFrame + now.durationFrames + lead);
    const t0 = performance.now();
    const tick = (nowMs: number) => {
      const f = Math.min(to, from + Math.floor(((nowMs - t0) / 1000) * s.fps)); seek(f);
      raf.current = f < to ? requestAnimationFrame(tick) : null;
    };
    raf.current = requestAnimationFrame(tick);
  };

  const applyAll = () => {
    const r = applyTransitionToAll(s, sceneId); if (!r) return;
    if (r.changed === 0) { toast({ title: t('The other scenes already have this transition'), tone: 'info' }); return; }
    const out = dispatch({ type: 'replace', snapshot: r.snapshot }); if (!out.ok) return;
    toast({
      title: t('Applied to the other scenes'),
      ...(r.shortened ? { description: t('{n} of them are shorter, so they got the longest length that fits.', { n: r.shortened }) } : {}),
      tone: 'success',
      ...(undoIf ? { action: { label: t('Undo'), onClick: () => { if (!undoIf(r.snapshot)) toast({ title: t('Something else changed after this, so Undo here would undo the wrong thing. Use Undo at the top to step back.'), tone: 'info' }); } } } : {}),
    });
  };

  const id = (k: string) => `${uid}-${k}`;
  return (
    <div className="lf-ftt" data-compact={compact || undefined} data-testid="transition-picker" data-scene={sceneId}>
      <div className="lf-ftt-chips" role="radiogroup" aria-label={t('Transition')} aria-describedby={first ? id('first') : undefined}>
        {TRANSITION_CONFIG.choices.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={choice === c} disabled={first} id={choice === c ? id('tr') : undefined} className="lf-ftt-chip" data-testid="transition-chip" data-choice={c}
            onClick={() => { if (choice !== c) set(c); }}>
            <TransitionArt choice={c} dir={dir} />
            <span className="lf-ftt-chip__name">{t(TRANSITION_NAME[c])}</span>
          </button>
        ))}
      </div>
      {first && <p id={id('first')} className="lf-caption lf-ftt-note" data-testid="transition-first"><Info size={14} aria-hidden />{t('The first scene has nothing before it, so it has no transition in.')}</p>}

      {!first && isDirectional(choice) && (<>
        <div className="lf-ftt-row"><span id={id('dir-l')}>{t('Direction')}</span>
          <div className="lf-ftt-dirs" role="radiogroup" aria-labelledby={id('dir-l')}>
            {DIRS.map((d) => { const Icon = DIR_ICON[d]; return (
              <button key={d} type="button" role="radio" aria-checked={dir === d} aria-label={t(DIR_NAME[d])} title={t(DIR_NAME[d])} className="lf-ftt-dir" data-testid="transition-dir" data-dir={d}
                onClick={() => { if (dir !== d) set(choice, d); }}><Icon size={16} aria-hidden /></button>
            ); })}
          </div>
        </div>
        <p className="lf-caption lf-ftt-note">{t(DIR_NOTE[dir])}</p>
      </>)}

      {!first && !cut && (<>
        <div className="lf-ftt-row"><label htmlFor={id('len')}>{t('Transition duration')}</label><output htmlFor={id('len')} className="lf-ftt-val" data-testid="transition-length-value">{t('{n} s', { n: secs(now.durationFrames) })}</output></div>
        <input id={id('len')} type="range" className="lf-ftt-range" data-testid="transition-length" min={secs(min)} max={Math.max(secs(limit), secs(now.durationFrames))} step={TRANSITION_CONFIG.stepSeconds}
          value={secs(now.durationFrames)} aria-valuetext={t('{n} seconds', { n: secs(now.durationFrames) })} onChange={(e) => retime(Number(e.currentTarget.value))}
          onPointerDown={() => { dragKey.current = `transition-length:${sceneId}:${Date.now()}`; }} onPointerUp={() => { dragKey.current = null; }} onPointerCancel={() => { dragKey.current = null; }} onKeyUp={() => { dragKey.current = null; }} onBlur={() => { dragKey.current = null; }} />
        <p className={over ? 'lf-caption lf-ftt-note lf-ftt-note--warn' : 'lf-caption lf-ftt-note'} data-testid="transition-limit" role={over ? 'status' : undefined}>
          <Info size={14} aria-hidden />
          {over ? t('This is longer than the {max} s that fits. Drag it shorter.', { max: secs(limit) })
            : bound === 'half' ? t('Plays over the first {n} s of this scene. Longest: {max} s, half of the shorter neighbouring scene.', { n: secs(now.durationFrames), max: secs(limit) })
            : t('Plays over the first {n} s of this scene. Longest: {max} s.', { n: secs(now.durationFrames), max: secs(limit) })}
        </p>
      </>)}

      {!first && (
        <div className="lf-ftt-actions">
          {!cut && seek && <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Play size={14} />} onClick={preview} data-testid="transition-preview">{t('Preview')}</Button>}
          <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Layers size={14} />} onClick={applyAll} data-testid="transition-apply-all">{t('Apply to all transitions')}</Button>
        </div>
      )}
    </div>
  );
}
