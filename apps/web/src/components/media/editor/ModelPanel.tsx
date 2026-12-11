// Model 패널 (D4 MLE03 "Model animation" · 휴대폰 시트): 장면의 조립 · 분해 · 강조 애니메이션. 종류 · 시간 · 대상(모델 전체 · 서브모델 · 조립 단계) · 순서 · 움직임.
// 모든 편집은 update-scene 한 번(되돌리기 한 단계). 미리보기는 evaluate() → 뷰어 setInstanceStates로, 내보내기도 같은 값. 끝 프레임에서는 언제나 원래 모습
import { EyeOff, Plus, ScanEye, Tag, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, NativeSelect, SegmentedControl } from 'ultima-ds';
import type { PartsFile } from '@lefa/model-package';
import {
  ALL_PARTS, ANIMATION_DIRECTIONS, ANIMATION_ORDERS, EASINGS, MODEL_ANIMATION_KINDS, PART_EFFECTS, PART_EFFECT_CONFIG, addAnimation, addPartEffect, addPartLabel, animationKindPatch, buildStepCount, framesToSeconds,
  isLabel, partEffectOf, removeAnimation, removeClip, secondsToFrames, sortedScenes, updateAnimation, updatePartEffect, updatePartLabel, xrayOpacityOf,
  type AnimationDirection, type AnimationOrder, type AnimationTrack, type Clip, type Easing, type ModelAnimationKind, type MotionResult, type OpResult, type PartEffect,
} from '@api/lib/media-scene';
import { GROUP_ROTATION_MAX_DEG, ROTATION_AXES, groupRotationOf, leaveGroupRotationPatch, setGroupRotation, type RotationAxis } from '@api/lib/media-scene/group-rotation';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { ModelDirections } from './ModelDirections';
import { EASING_LABEL, NumberField, clockTenths, currentScene, useMotionReport } from './motion-ui';
import type { EditorPanelProps } from './panels';
import '@/styles/media-editor-camera.css';
import '@/styles/media-w3h.css';

const EFFECT_LABEL: Record<PartEffect, [string, string]> = { hide: ['Hide', 'part'], xray: ['X-ray', ''] };
const effectLabel = (t: T, e: PartEffect) => (EFFECT_LABEL[e][1] ? t.ctx(EFFECT_LABEL[e][0], EFFECT_LABEL[e][1]) : t(EFFECT_LABEL[e][0]));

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


/** 대상 고르기 칸의 보기: 모델 전체(될 때만) · 서브모델 · 조립 단계 · 고른 부품 */
function targetValueOf(ids: string[]): string { return ids.length === 1 ? ids[0]! : ids.length ? 'custom' : ''; }
const isPartId = (v: string) => !!v && v !== 'custom' && v !== ALL_PARTS && !v.startsWith('submodel:') && !v.startsWith('step:');
function TargetOptions({ t, value, structure, whole }: { t: T; value: string; structure: Structure | null; whole: boolean }): ReactNode {
  return <>
    {(whole || !value) && <option value="" disabled={!whole}>{whole ? t('Whole model') : t('Choose parts')}</option>}
    {structure?.submodels.map((m) => <option key={m.id} value={`submodel:${m.id}`}>{t('Sub-model: {name}', { name: m.name })}</option>)}
    {structure?.steps.map((st, i) => <option key={st} value={`step:${st}`}>{t('Parts from step {n}', { n: i + 1 })}</option>)}
    {value === 'custom' && <option value="custom" disabled>{t('Chosen parts')}</option>}
    {isPartId(value) && <option value={value}>{t('The part you picked')}</option>}
    {value && value !== 'custom' && !isPartId(value) && !structure && <option value={value}>{t('Chosen parts')}</option>}
  </>;
}

export function ModelPanel({ snapshot: s, dispatch, selection, select, seek, frame, project, compact, modelInfo, modelFailed }: EditorPanelProps) {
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
  const effect = a ? partEffectOf(a) : null;
  const id = (k: string) => `anim-${k}`;
  const range = (x: AnimationTrack) => `${clockTenths(sc.startFrame + x.startFrame, s.fps)} – ${clockTenths(sc.startFrame + x.startFrame + x.durationFrames, s.fps)}`;
  const stepCount = structure ? structure.steps.length : null;
  const firstTarget = structure?.submodels[0] ? [`submodel:${structure.submodels[0].id}`] : structure?.steps.length ? [`step:${structure.steps[structure.steps.length - 1]}`] : [];
  // 숨기기 · 라벨의 처음 대상: 서브모델이 둘 이상일 때만 첫 서브모델 (하나뿐이면 그것이 모델 전체다), 아니면 마지막 조립 단계
  const partTarget = structure && structure.submodels.length > 1 ? [`submodel:${structure.submodels[0]!.id}`] : structure?.steps.length ? [`step:${structure.steps[structure.steps.length - 1]}`] : [];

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
  // 숨기기 · X-ray (ML-102): 숨기기는 첫 서브모델 · 마지막 단계부터 (모델 전체를 숨기면 장면이 빈다), X-ray는 모델 전체부터
  const addEffect = (e: PartEffect) => {
    const r = addPartEffect(s, sc.id, e, frame - sc.startFrame, e === 'hide' ? partTarget : []);
    if (!r.ok) { report(r, e === 'hide' ? 'To hide one part, choose Select above the preview and click the part.' : undefined); return; }
    if (put(r) && r.id) select({ kind: 'animation', id: r.id, sceneId: sc.id });
  };
  const patchEffect = (p: Parameters<typeof updatePartEffect>[3]) => (a ? put(updatePartEffect(s, sc.id, a.id, p)) : false);
  // 라벨: 이 장면 안에서 시작하는 것 (글자 트랙의 클립)
  const sceneEnd = sc.startFrame + sc.durationFrames;
  const labels = s.tracks.flatMap((tr) => tr.clips.filter((c) => isLabel(c) && c.startFrame >= sc.startFrame && c.startFrame < sceneEnd).map((c) => ({ c, tr })));
  const putSnapshot = (r: OpResult): boolean => { if (!r.ok) { report(r); return false; } return dispatch({ type: 'replace', snapshot: r.snapshot }).ok; };
  const addLabel = () => {
    const color = BACKGROUNDS[sc.environment.background].dark ? TEXT_EDIT_CONFIG.colours[0]!.hex : TEXT_EDIT_CONFIG.colours[1]!.hex;
    const at = frame >= sc.startFrame && frame < sceneEnd ? frame : sc.startFrame;
    const r = addPartLabel(s, at, partTarget, t('Label'), { color });
    if (!r.ok || !r.clipId || !r.trackId) { report(r, 'To label one part, choose Select above the preview and click the part.'); return; }
    if (putSnapshot(r)) select({ kind: 'clip', id: r.clipId, trackId: r.trackId });
  };

  const targetValue = a ? targetValueOf(a.targetIds) : '';
  // 부품 하나 (미리보기에서 Select로 고른 것 — ML-016)
  const onePart = isPartId(targetValue);
  const kindCaption = (x: AnimationTrack): string => {
    if (groupRotationOf(x)) return x.targetIds.length ? t('The chosen parts turn together around their centre, like one piece.') : t('The whole model turns around its centre. Pick a sub-model or a part to turn just that.');
    if (x.kind === 'highlight') return x.targetIds.length ? t('The chosen parts get an outline and stay bright while the rest dims.') : t('Pick which parts to highlight.');
    if (x.kind === 'explode') return t('Parts move apart and come back.');
    if (x.order === 'build-step') return stepCount ? t('Uses your model’s build steps: {n} steps found.', { n: stepCount }) : stepCount === 0 ? t('This file has no build steps, so bricks land in a random order.') : t('Uses your model’s build steps.');
    return x.order === 'bottom-up' ? t('Bricks land from the bottom up.') : t('Bricks land in a random order. Change the seed for another order.');
  };
  const timing = (x: AnimationTrack) => (
    <section className="lf-mle-cam__sec" aria-labelledby={id('time')}>
      <h3 id={id('time')} className="lf-mle-cam__h">{t('Timing')}</h3>
      <div className="lf-mle-cam__rows">
        <label htmlFor={id('start')}>{t('Starts at')}</label>
        <NumberField id={id('start')} value={Number(framesToSeconds(x.startFrame, s.fps).toFixed(1))} min={0} step={0.1} suffix="s" compact={compact}
          onCommit={(v) => patch({ startFrame: secondsToFrames(v, s.fps) })} describedBy={id('start-help')} />
        <span id={id('start-help')} className="lf-caption lf-mle-cam__help">{t('Seconds from the start of the scene.')}</span>
        <label htmlFor={id('len')}>{t('Length')}</label>
        <NumberField id={id('len')} value={Number(framesToSeconds(x.durationFrames, s.fps).toFixed(1))} min={0.1} step={0.1} suffix="s" compact={compact}
          onCommit={(v) => patch({ durationFrames: Math.max(1, secondsToFrames(v, s.fps)) })} />
      </div>
    </section>
  );
  const remove = (x: AnimationTrack) => (
    <Button size={compact ? 'lg' : 'sm'} variant="ghost" leadingIcon={<Trash2 size={14} />} onClick={() => { if (put(removeAnimation(s, sc.id, x.id))) select({ kind: 'scene', id: sc.id }); }}>{t('Delete animation')}</Button>
  );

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

      <section className="lf-mle-cam__sec" aria-labelledby={id('show')}>
        <h3 id={id('show')} className="lf-mle-cam__h">{t('Hide, see through, label')}</h3>
        <p className="lf-caption">{t('For one part, choose Select above the preview and click it. Here you start with a sub-model or a build step.')}</p>
        <div className="lf-mw3h-acts">
          <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<EyeOff size={14} />} onClick={() => addEffect('hide')} disabled={!partTarget.length} data-testid="model-add-hide">{t('Hide parts')}</Button>
          <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<ScanEye size={14} />} onClick={() => addEffect('xray')} data-testid="model-add-xray">{t('X-ray')}</Button>
          <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Tag size={14} />} onClick={addLabel} disabled={!partTarget.length} data-testid="model-add-label">{t('Add a label')}</Button>
        </div>
      </section>

      {a && effect && <>
        <p className="lf-caption" data-testid="model-where">{t(a.name)} · {range(a)}</p>
        <section className="lf-mle-cam__sec" aria-labelledby={id('type')}>
          <h3 id={id('type')} className="lf-mle-cam__h">{t('Type')}</h3>
          <SegmentedControl<PartEffect> aria-label={t('Type')} fullWidth size="md" value={effect} className="lf-mle-cam__seg"
            options={PART_EFFECTS.map((k) => ({ value: k, label: effectLabel(t, k), disabled: k === 'hide' && !a.targetIds.length }))}
            onValueChange={(k) => patchEffect({ effect: k })} />
          <p className="lf-caption" data-testid="effect-caption">{effect === 'hide' ? t('The chosen parts disappear, then come back at the end.') : t('The chosen parts turn see-through with a light edge, so you can show what is inside.')}</p>
        </section>
        {timing(a)}
        <section className="lf-mle-cam__sec" aria-labelledby={id('target')}>
          <h3 id={id('target')} className="lf-mle-cam__h">{t('Target')}</h3>
          <div className="lf-mle-cam__rows">
            <label htmlFor={id('parts')}>{t('Parts')}</label>
            <NativeSelect id={id('parts')} value={targetValue} size={compact ? 'lg' : 'md'} onChange={(e) => patchEffect({ targetIds: e.currentTarget.value ? [e.currentTarget.value] : [] })}>
              <TargetOptions t={t} value={targetValue} structure={structure} whole={effect === 'xray'} />
            </NativeSelect>
            {effect === 'xray' && <>
              <label htmlFor={id('opacity')}>{t('Opacity')}</label>
              <NumberField id={id('opacity')} value={Math.round(xrayOpacityOf(a) * 100)} min={PART_EFFECT_CONFIG.xrayRange.min * 100} max={PART_EFFECT_CONFIG.xrayRange.max * 100} step={5} suffix="%" compact={compact}
                onCommit={(v) => patchEffect({ opacity: v / 100 })} />
            </>}
          </div>
        </section>
        <section className="lf-mle-cam__sec" aria-labelledby={id('end')}>
          <h3 id={id('end')} className="lf-mle-cam__h">{t('At the end')}</h3>
          <p className="lf-caption">{t('Every brick returns to its original place, so the model is never changed.')}</p>
          {remove(a)}
        </section>
      </>}

      {a && !effect && <>
        <p className="lf-caption" data-testid="model-where">{t(a.name)} · {range(a)}</p>
        <section className="lf-mle-cam__sec" aria-labelledby={id('type')}>
          <h3 id={id('type')} className="lf-mle-cam__h">{t('Type')}</h3>
          <SegmentedControl<KindChoice> aria-label={t('Type')} fullWidth size="md" value={turn ? 'rotate' : a.kind === 'keyframes' ? undefined : a.kind} className="lf-mle-cam__seg"
            options={KIND_CHOICES.map((k) => ({ value: k, label: t(CHOICE_LABEL[k]) }))}
            onValueChange={pickKind} />
          <p className="lf-caption">{kindCaption(a)}</p>
        </section>

        {timing(a)}

        <section className="lf-mle-cam__sec" aria-labelledby={id('target')}>
          <h3 id={id('target')} className="lf-mle-cam__h">{t('Target')}</h3>
          <div className="lf-mle-cam__rows">
            <label htmlFor={id('parts')}>{t('Parts')}</label>
            <NativeSelect id={id('parts')} value={targetValue} size={compact ? 'lg' : 'md'} onChange={(e) => patch({ targetIds: e.currentTarget.value ? [e.currentTarget.value] : [] })}>
              <TargetOptions t={t} value={targetValue} structure={structure} whole />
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

        {a.kind === 'assemble' && !turn && (
          <ModelDirections snapshot={s} sceneId={sc.id} track={a} modelInfo={modelInfo ?? null} loading={project.model?.state === 'ready' && !modelFailed} failed={!!modelFailed} hasSteps={!!project.model?.steps} labelId={id('sd')} compact={!!compact}
            put={putSnapshot} seek={seek} />
        )}

        <section className="lf-mle-cam__sec" aria-labelledby={id('end')}>
          <h3 id={id('end')} className="lf-mle-cam__h">{t('At the end')}</h3>
          <p className="lf-caption">{t('Every brick returns to its original place, so the model is never changed.')}</p>
          {remove(a)}
        </section>
      </>}

      <section className="lf-mle-cam__sec" aria-labelledby={id('labels')}>
        <h3 id={id('labels')} className="lf-mle-cam__h">{t('Labels in scene {n}', { n })}</h3>
        {labels.length ? (
          <ul className="lf-mw3h-labels" data-testid="model-labels">
            {labels.map(({ c, tr }) => <LabelRow key={c.id} c={c} t={t} compact={compact} structure={structure} selected={selection?.kind === 'clip' && selection.id === c.id}
              onSelect={() => select({ kind: 'clip', id: c.id, trackId: tr.id })}
              onPatch={(p) => putSnapshot(updatePartLabel(s, c.id, p))}
              onRemove={() => { const r = removeClip(s, c.id); if (putSnapshot(r)) select({ kind: 'scene', id: sc.id }); }} />)}
          </ul>
        ) : <p className="lf-caption">{t('No labels in this scene yet. A label is text with a line to a part, drawn the same in the video.')}</p>}
      </section>
    </div>
  );
}

/** 라벨 한 줄: 글자 (다 쓰고 한 번) · 가리키는 것 · 고르기 · 지우기 */
function LabelRow({ c, t, compact, structure, selected, onSelect, onPatch, onRemove }: {
  c: Clip; t: T; compact: boolean; structure: Structure | null; selected: boolean; onSelect: () => void; onPatch: (p: { targetIds?: string[]; text?: string }) => boolean; onRemove: () => void;
}) {
  const value = targetValueOf(c.targetIds); const text = c.text?.content ?? '';
  const tid = `label-${c.id}`;
  const commit = (el: HTMLInputElement) => { const v = el.value.trim(); if (v === text) return; if (!v || !onPatch({ text: v })) el.value = text; };
  return (
    <li aria-current={selected ? 'true' : undefined} data-testid="model-label">
      <div className="lf-mw3h-row">
        <label htmlFor={`${tid}-text`} className="lf-caption">{t('Label text')}</label>
        <Button size={compact ? 'lg' : 'sm'} variant="ghost" onClick={onSelect} aria-pressed={selected}>{t('Edit style')}</Button>
      </div>
      <Input key={`${c.id}:${text}`} id={`${tid}-text`} defaultValue={text} size={compact ? 'lg' : 'md'} maxLength={PART_EFFECT_CONFIG.labelMaxChars}
        onBlur={(e) => commit(e.currentTarget)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget); } }} />
      <label htmlFor={`${tid}-target`} className="lf-caption">{t('Points at')}</label>
      <div className="lf-mw3h-row">
        <NativeSelect id={`${tid}-target`} value={value} size={compact ? 'lg' : 'md'} onChange={(e) => { if (e.currentTarget.value) onPatch({ targetIds: [e.currentTarget.value] }); }}>
          <TargetOptions t={t} value={value} structure={structure} whole={false} />
        </NativeSelect>
        <Button size={compact ? 'lg' : 'sm'} variant="ghost" leadingIcon={<Trash2 size={14} />} onClick={onRemove}>{t('Delete label')}</Button>
      </div>
    </li>
  );
}
