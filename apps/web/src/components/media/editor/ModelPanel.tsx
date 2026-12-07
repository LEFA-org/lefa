// Model 패널 (D4 MLE03 "Model animation" · 휴대폰 시트): 장면의 조립 · 분해 · 강조 애니메이션. 종류 · 시간 · 대상(모델 전체 · 서브모델 · 조립 단계) · 순서 · 움직임.
// 모든 편집은 update-scene 한 번(되돌리기 한 단계). 미리보기는 evaluate() → 뷰어 setInstanceStates로, 내보내기도 같은 값. 끝 프레임에서는 언제나 원래 모습
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, NativeSelect, SegmentedControl } from 'ultima-ds';
import type { PartsFile } from '@lefa/model-package';
import {
  ANIMATION_DIRECTIONS, ANIMATION_ORDERS, EASINGS, MODEL_ANIMATION_KINDS, addAnimation, animationKindPatch, buildStepCount, framesToSeconds, removeAnimation, secondsToFrames, sortedScenes, updateAnimation,
  type AnimationDirection, type AnimationOrder, type AnimationTrack, type Easing, type ModelAnimationKind, type MotionResult,
} from '@api/lib/media-scene';
import { GROUP_ROTATION_MAX_DEG, ROTATION_AXES, groupRotationOf, leaveGroupRotationPatch, setGroupRotation, type RotationAxis } from '@api/lib/media-scene/group-rotation';
import { useT } from '@/lib/i18n';
import { EASING_LABEL, NumberField, clockTenths, currentScene, useMotionReport } from './motion-ui';
import type { EditorPanelProps } from './panels';
import '@/styles/media-editor-camera.css';

export const KIND_LABEL: Record<ModelAnimationKind, string> = { assemble: 'Assemble', explode: 'Explode', highlight: 'Highlight' };
/** 종류 고르기의 칸: 저장 종류 + 부품 묶음 회전 (ML-117 — media-scene/group-rotation 어댑터) */
type KindChoice = ModelAnimationKind | 'rotate';
const KIND_CHOICES: KindChoice[] = [...MODEL_ANIMATION_KINDS, 'rotate'];
const CHOICE_LABEL: Record<KindChoice, string> = { ...KIND_LABEL, rotate: 'Rotate' };
const AXIS_LABEL: Record<RotationAxis, string> = { y: 'Spin around (upright axis)', x: 'Tip forward (side-to-side axis)', z: 'Tilt sideways (front-to-back axis)' };
const ORDER_LABEL: Record<AnimationOrder, string> = { 'build-step': 'By build step', seeded: 'Random', 'bottom-up': 'Bottom to top' };
const DIRECTION_LABEL: Record<AnimationDirection, string> = { above: 'From above', below: 'From below', left: 'From the left', right: 'From the right', front: 'From the front', back: 'From the back', outward: 'Outward' };

/** 부품 고르기에 쓰는 모델 정보 (조립 단계 · 서브모델). parts.json을 한 번 읽는다 — 없으면 모델 전체만 */
type Structure = { steps: number[]; submodels: { id: number; name: string }[] };
function useStructure(revisionId: string | null): Structure | null {
  const [v, setV] = useState<Structure | null>(null);
  useEffect(() => {
    if (!revisionId) { setV(null); return; }
    const ac = new AbortController();
    fetch(`/api/revisions/${revisionId}/parts.json`, { signal: ac.signal }).then((r) => (r.ok ? (r.json() as Promise<PartsFile>) : null)).then((p) => {
      if (!p) return;
      const steps = [...new Set(p.instances.map((i) => i.step).filter((x): x is number => typeof x === 'number'))].sort((a, b) => a - b);
      const used = new Set(p.instances.map((i) => i.submodel).filter((x): x is number => typeof x === 'number'));
      setV({ steps, submodels: (p.submodels ?? []).filter((m) => used.has(m.id)) });
    }).catch(() => undefined);
    return () => ac.abort();
  }, [revisionId]);
  return v;
}

export function ModelPanel({ snapshot: s, dispatch, selection, select, frame, project, compact }: EditorPanelProps) {
  const t = useT(); const report = useMotionReport();
  const structure = useStructure(project.model?.state === 'ready' ? project.model.revisionId : null);
  const sc = currentScene(s, selection, frame);
  const n = sortedScenes(s.scenes).indexOf(sc) + 1;
  if (sc.kind !== 'model') return (
    <div className="lf-mle-cam" data-testid="panel-model" data-compact={compact || undefined}>
      <p className="lf-caption lf-mle-cam__note">{t('Scene {n} is a photo scene. Model animation needs a 3D scene.', { n })}</p>
    </div>
  );
  const a = selection?.kind === 'animation' ? sc.animationTracks.find((x) => x.id === selection.id) ?? null : null;
  const id = (k: string) => `anim-${k}`;
  const range = (x: AnimationTrack) => `${clockTenths(sc.startFrame + x.startFrame, s.fps)} – ${clockTenths(sc.startFrame + x.startFrame + x.durationFrames, s.fps)}`;
  const stepCount = structure ? structure.steps.length : null;
  const firstTarget = structure?.submodels[0] ? [`submodel:${structure.submodels[0].id}`] : structure?.steps.length ? [`step:${structure.steps[structure.steps.length - 1]}`] : [];

  const put = (r: MotionResult<AnimationTrack[]>): boolean => {
    if (!r.ok) { report(r); return false; }
    const out = dispatch({ type: 'update-scene', sceneId: sc.id, patch: { animationTracks: r.value } });
    // 거절(out.ok = false)은 편집기가 감싼 dispatch가 알린다
    return out.ok;
  };
  const patch = (p: Parameters<typeof updateAnimation>[3]) => (a ? put(updateAnimation(s, sc.id, a.id, p)) : false);
  const turn = a ? groupRotationOf(a) : null;
  const rotate = (p: Parameters<typeof setGroupRotation>[3]) => (a ? put(setGroupRotation(s, sc.id, a.id, p)) : false);
  const pickKind = (k: KindChoice) => {
    if (!a) return;
    if (k === 'rotate') rotate({});
    else patch({ ...animationKindPatch(a, k, firstTarget), ...leaveGroupRotationPatch(a, k) });
  };
  const add = () => {
    const r = addAnimation(s, sc.id, 'assemble', frame - sc.startFrame);
    if (put(r) && r.ok && r.id) select({ kind: 'animation', id: r.id, sceneId: sc.id });
  };
  const targetValue = a ? (a.targetIds.length === 1 ? a.targetIds[0]! : a.targetIds.length ? 'custom' : '') : '';
  // 부품 하나 (미리보기에서 Select로 고른 것 — ML-016)
  const onePart = !!targetValue && targetValue !== 'custom' && !targetValue.startsWith('submodel:') && !targetValue.startsWith('step:');
  const kindCaption = (x: AnimationTrack): string => {
    if (groupRotationOf(x)) return x.targetIds.length ? t('The chosen parts turn together around their centre, like one piece.') : t('The whole model turns around its centre. Pick a sub-model or a part to turn just that.');
    if (x.kind === 'highlight') return x.targetIds.length ? t('The chosen parts get an outline and stay bright while the rest dims.') : t('Pick which parts to highlight.');
    if (x.kind === 'explode') return t('Parts move apart and come back.');
    if (x.order === 'build-step') return stepCount ? t('Uses your model’s build steps: {n} steps found.', { n: stepCount }) : stepCount === 0 ? t('This file has no build steps, so bricks land in a random order.') : t('Uses your model’s build steps.');
    return x.order === 'bottom-up' ? t('Bricks land from the bottom up.') : t('Bricks land in a random order. Change the seed for another order.');
  };

  return (
    <div className="lf-mle-cam" data-testid="panel-model" data-compact={compact || undefined}>
      <section className="lf-mle-cam__sec" aria-labelledby={id('list')}>
        <h3 id={id('list')} className="lf-mle-cam__h">{t('Animations in scene {n}', { n })}</h3>
        {sc.animationTracks.length ? (
          <ul className="lf-mle-cam__keys" aria-labelledby={id('list')}>
            {sc.animationTracks.map((x) => (
              <li key={x.id} className="lf-mle-cam__key" aria-current={x.id === a?.id ? 'true' : undefined}>
                <button type="button" className="lf-mle-cam__keybtn" aria-pressed={x.id === a?.id} onClick={() => select({ kind: 'animation', id: x.id, sceneId: sc.id })} data-testid="model-animation">
                  <b className="lf-clamp1">{t(x.name)}</b><span>{range(x)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="lf-caption">{t('No model animation in this scene yet.')}</p>}
        <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Plus size={14} />} onClick={add} data-testid="model-add">{t('Add animation')}</Button>
      </section>

      {a && <>
        <p className="lf-caption" data-testid="model-where">{t(a.name)} · {range(a)}</p>
        <section className="lf-mle-cam__sec" aria-labelledby={id('type')}>
          <h3 id={id('type')} className="lf-mle-cam__h">{t('Type')}</h3>
          <SegmentedControl<KindChoice> aria-label={t('Type')} fullWidth size="md" value={turn ? 'rotate' : a.kind === 'keyframes' ? undefined : a.kind} className="lf-mle-cam__seg"
            options={KIND_CHOICES.map((k) => ({ value: k, label: t(CHOICE_LABEL[k]) }))}
            onValueChange={pickKind} />
          <p className="lf-caption">{kindCaption(a)}</p>
        </section>

        <section className="lf-mle-cam__sec" aria-labelledby={id('time')}>
          <h3 id={id('time')} className="lf-mle-cam__h">{t('Timing')}</h3>
          <div className="lf-mle-cam__rows">
            <label htmlFor={id('start')}>{t('Starts at')}</label>
            <NumberField id={id('start')} value={Number(framesToSeconds(a.startFrame, s.fps).toFixed(1))} min={0} step={0.1} suffix="s" compact={compact}
              onCommit={(v) => patch({ startFrame: secondsToFrames(v, s.fps) })} describedBy={id('start-help')} />
            <span id={id('start-help')} className="lf-caption lf-mle-cam__help">{t('Seconds from the start of the scene.')}</span>
            <label htmlFor={id('len')}>{t('Length')}</label>
            <NumberField id={id('len')} value={Number(framesToSeconds(a.durationFrames, s.fps).toFixed(1))} min={0.1} step={0.1} suffix="s" compact={compact}
              onCommit={(v) => patch({ durationFrames: Math.max(1, secondsToFrames(v, s.fps)) })} />
          </div>
        </section>

        <section className="lf-mle-cam__sec" aria-labelledby={id('target')}>
          <h3 id={id('target')} className="lf-mle-cam__h">{t('Target')}</h3>
          <div className="lf-mle-cam__rows">
            <label htmlFor={id('parts')}>{t('Parts')}</label>
            <NativeSelect id={id('parts')} value={targetValue} size={compact ? 'lg' : 'md'} onChange={(e) => patch({ targetIds: e.currentTarget.value ? [e.currentTarget.value] : [] })}>
              <option value="">{t('Whole model')}</option>
              {structure?.submodels.map((m) => <option key={m.id} value={`submodel:${m.id}`}>{t('Sub-model: {name}', { name: m.name })}</option>)}
              {structure?.steps.map((st, i) => <option key={st} value={`step:${st}`}>{t('Parts from step {n}', { n: i + 1 })}</option>)}
              {targetValue === 'custom' && <option value="custom" disabled>{t('Chosen parts')}</option>}
              {onePart && <option value={targetValue}>{t('The part you picked')}</option>}
              {targetValue && targetValue !== 'custom' && !onePart && !structure && <option value={targetValue}>{t('Chosen parts')}</option>}
            </NativeSelect>
            {a.kind === 'highlight' && <span className="lf-caption lf-mle-cam__help" data-testid="model-pick-hint">{t('To highlight one part, choose Select above the preview and click the part.')}</span>}
            {a.kind !== 'highlight' && !turn && <>
              <label htmlFor={id('order')}>{t('Order')}</label>
              <NativeSelect id={id('order')} value={a.order} size={compact ? 'lg' : 'md'} onChange={(e) => patch({ order: e.currentTarget.value as AnimationOrder })}>
                {ANIMATION_ORDERS.map((o) => <option key={o} value={o}>{t(ORDER_LABEL[o])}</option>)}
              </NativeSelect>
            </>}
          </div>
        </section>

        <section className="lf-mle-cam__sec" aria-labelledby={id('motion')}>
          <h3 id={id('motion')} className="lf-mle-cam__h">{t('Motion')}</h3>
          <div className="lf-mle-cam__rows">
            {turn ? <>
              <label htmlFor={id('axis')}>{t('Turn')}</label>
              <NativeSelect id={id('axis')} value={turn.axis} size={compact ? 'lg' : 'md'} onChange={(e) => rotate({ axis: e.currentTarget.value as RotationAxis })} data-testid="model-rotate-axis">
                {ROTATION_AXES.map((x) => <option key={x} value={x}>{t(AXIS_LABEL[x])}</option>)}
              </NativeSelect>
              <label htmlFor={id('angle')}>{t('Angle')}</label>
              <NumberField id={id('angle')} value={turn.degrees} min={-GROUP_ROTATION_MAX_DEG} max={GROUP_ROTATION_MAX_DEG} step={15} suffix="°" compact={compact}
                onCommit={(v) => Math.abs(v) <= GROUP_ROTATION_MAX_DEG && rotate({ degrees: v })} describedBy={id('angle-help')} />
              <span id={id('angle-help')} className="lf-caption lf-mle-cam__help">{t('360° is one full turn. A negative angle turns the other way.')}</span>
            </> : a.kind !== 'highlight' ? <>
              <label htmlFor={id('dir')}>{t('Direction')}</label>
              <NativeSelect id={id('dir')} value={a.direction} size={compact ? 'lg' : 'md'} onChange={(e) => patch({ direction: e.currentTarget.value as AnimationDirection })}>
                {ANIMATION_DIRECTIONS.map((d) => <option key={d} value={d}>{t(DIRECTION_LABEL[d])}</option>)}
              </NativeSelect>
              <label htmlFor={id('dist')}>{t('Distance')}</label>
              <NumberField id={id('dist')} value={a.distanceStuds} min={0} max={1000} suffix={t('studs')} compact={compact} onCommit={(v) => patch({ distanceStuds: v })} />
            </> : <>
              <label htmlFor={id('dim')}>{t('Dim the rest')}</label>
              <NumberField id={id('dim')} value={Math.round(a.dimOthers * 100)} min={0} max={100} step={5} suffix="%" compact={compact} onCommit={(v) => patch({ dimOthers: v / 100 })} />
            </>}
            <label htmlFor={id('ease')}>{t('Easing')}</label>
            <NativeSelect id={id('ease')} value={a.easing} size={compact ? 'lg' : 'md'} onChange={(e) => patch({ easing: e.currentTarget.value as Easing })}>
              {EASINGS.map((k) => <option key={k} value={k}>{t(EASING_LABEL[k])}</option>)}
            </NativeSelect>
            {a.kind !== 'highlight' && !turn && <>
              <label htmlFor={id('seed')}>{t('Random seed')}</label>
              <NumberField id={id('seed')} value={a.seed} step={1} compact={compact} onCommit={(v) => Number.isInteger(v) && patch({ seed: v })} />
            </>}
          </div>
        </section>

        <section className="lf-mle-cam__sec" aria-labelledby={id('end')}>
          <h3 id={id('end')} className="lf-mle-cam__h">{t('At the end')}</h3>
          <p className="lf-caption">{t('Every brick returns to its original place, so the model is never changed.')}</p>
          <Button size={compact ? 'lg' : 'sm'} variant="ghost" leadingIcon={<Trash2 size={14} />} onClick={() => { if (put(removeAnimation(s, sc.id, a.id))) select({ kind: 'scene', id: sc.id }); }}>{t('Delete animation')}</Button>
        </section>
      </>}
    </div>
  );
}
