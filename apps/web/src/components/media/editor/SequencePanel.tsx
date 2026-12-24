// 장면 속성 "Assembly sequence" (Scene 탭): 조립 트랙이 있는 모델 장면에서 그 장면의 조립 시퀀스 종류 · 설정을 바꾼다.
// 종류 · 보일 설정 · 범위 · 선택지는 전부 레지스트리(sequenceChoices → listSequences · SequenceSpec)에서 읽는다 — 새 모듈이 등록되면 그대로 따라온다 (sequence-controls).
// 바꾸는 것은 setSnapshotSceneSequence 한 번 = dispatch(replace) 한 번 = 되돌리기 한 단계. 그 장면의 조립 트랙 · 구도만 다시 만들고 글자 · 배경 · 길이 · 다른 장면은 그대로다. 슬라이더 · 숫자 칸은 놓을 때(칸을 떠날 때) 한 번만 적용한다
import { ChevronRight } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button, Checkbox, Collapsible, Input, NativeSelect, SegmentedControl, Slider, Switch, useToast, type SliderProps } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { submodelsInUse, type ModelInfo, type ProjectSnapshot, type Scene } from '@api/lib/media-scene';
import { sequenceSpec, type SequenceSettings } from '@api/lib/media-scene/assembly-sequence';
import { hasSequence, sceneSequenceOf, sequenceChoices, setSnapshotSceneSequence } from '@api/lib/media-scene/scene-sequence';
import type { EditorOp, EditorPanelProps } from './panels';
import { formatSetting, resetAllChange, sequenceControls, settingChange, targetKey, targetNumbers, type NumControl, type SeqControl } from './sequence-controls';
import '@/styles/media-tplseq.css';

/** 이 장면이 조립 시퀀스를 가졌을 때만 섹션을 그린다 (ScenePanel이 부른다) */
export const hasSequenceSection = (sc: Pick<Scene, 'kind' | 'animationTracks'>) => hasSequence(sc);

type Props = { snapshot: ProjectSnapshot; scene: Scene; dispatch: EditorPanelProps['dispatch']; seek: (f: number) => void; undoIf?: EditorPanelProps['undoIf']; modelInfo?: ModelInfo | null; modelFailed?: boolean; compact: boolean; assemblyV1?: boolean };

export function SequenceSection({ snapshot: s, scene: sc, dispatch, seek, undoIf, modelInfo, modelFailed, compact, assemblyV1 }: Props) {
  const t = useT(); const uid = useId(); const { toast } = useToast();
  const cur = sceneSequenceOf(sc);
  if (!cur) return null;
  const spec = sequenceSpec(cur.kind); if (!spec) return null;
  const controls = sequenceControls(spec, { scoped: cur.scoped });
  const ready = !!modelInfo; // 모델을 아직 못 읽었으면 장면을 다시 만들 수 없다 (빈 모델로 만들면 조립이 사라진다)
  const id = (k: string) => `${uid}-${k}`;
  const apply = (change: { kind?: string; settings?: SequenceSettings }) => {
    if (!modelInfo) return;
    const r = setSnapshotSceneSequence(s, sc.id, change, modelInfo);
    if (!r.ok) { toast({ title: t('Couldn’t change how this scene builds'), tone: 'info' }); return; }
    const o = dispatch({ type: 'replace', snapshot: r.snapshot } satisfies EditorOp); if (!o.ok) return;
    seek(sc.startFrame);
    toast({ title: t('Assembly sequence updated'), tone: 'success', action: { label: t('Undo'), onClick: () => { if (undoIf && !undoIf(r.snapshot)) toast({ title: t('Something else changed after this, so Undo here would undo the wrong thing. Use Undo at the top to step back.'), tone: 'info' }); } } });
  };
  const kinds = sequenceChoices(s, sc, !!assemblyV1);
  const set = (k: keyof SequenceSettings, v: unknown) => apply(settingChange(k, v));
  const touched = Object.keys(cur.settings).length > 0;
  return (
    <section className="lf-mle-scn-sec lf-seq" aria-labelledby={id('h')} data-testid="seq-section" data-kind={cur.kind} data-compact={compact || undefined}>
      <h3 id={id('h')} className="lf-mle-scn-h">{t('Assembly sequence')}</h3>
      {!ready && <p className="lf-caption lf-mle-scn-note" role="status" data-testid="seq-wait">{modelFailed ? t('Couldn’t read the 3D model, so the sequence can’t be changed here.') : t('Reading the 3D model. You can change the sequence in a moment.')}</p>}
      <div className="lf-seq-kind" data-testid="seq-kind">
        {kinds.length <= 3
          ? <SegmentedControl<string> aria-label={t('Assembly sequence')} size="md" fullWidth value={cur.kind} data-testid="seq-kind-seg"
              options={kinds.map((k) => ({ value: k.kind, label: t(k.label), disabled: !ready }))} onValueChange={(v) => { if (v !== cur.kind) apply({ kind: v }); }} />
          : <NativeSelect aria-label={t('Assembly sequence')} value={cur.kind} disabled={!ready} data-testid="seq-kind-select" onChange={(e) => { if (e.currentTarget.value !== cur.kind) apply({ kind: e.currentTarget.value }); }}>
              {kinds.map((k) => <option key={k.kind} value={k.kind}>{t(k.label)}</option>)}
            </NativeSelect>}
        <p className="lf-caption lf-mle-scn-note" data-testid="seq-desc">{t(spec.description)}</p>
      </div>
      {controls.length > 0 && (
        <Collapsible className="lf-seq-more" trigger={<button type="button" className="lf-seq-toggle" data-testid="seq-more"><ChevronRight size={16} aria-hidden className="lf-seq-chev" /><span>{t('More settings')}</span></button>}>
          <div className="lf-seq-body" data-testid="seq-body">
            {controls.map((c) => <ControlRow key={c.key} c={c} sid={id(c.key)} t={t} settings={cur.settings} disabled={!ready} set={set} modelInfo={modelInfo ?? null} />)}
            <div><Button size="sm" variant="ghost" disabled={!ready || !touched} data-testid="seq-reset-all" onClick={() => apply(resetAllChange())}>{t('Reset all')}</Button></div>
          </div>
        </Collapsible>
      )}
    </section>
  );
}

type RowProps = { c: SeqControl; sid: string; t: T; settings: SequenceSettings; disabled: boolean; set: (k: keyof SequenceSettings, v: unknown) => void; modelInfo: ModelInfo | null };
function ControlRow({ c, sid, t, settings, disabled, set, modelInfo }: RowProps) {
  const v = settings[c.key];
  const head = (shown: string | null) => (
    <div className="lf-seq-row__head">
      <span id={`${sid}-l`} className="lf-seq-label">{t(c.label)}</span>
      <span className="lf-seq-value" data-testid={`seq-${c.key}-value`}>{shown ?? t('Automatic')}</span>
      {v !== undefined && <Button size="sm" variant="ghost" disabled={disabled} data-testid={`seq-${c.key}-reset`} aria-label={t('{name}: reset', { name: t(c.label) })} onClick={() => set(c.key, undefined)}>{t('Reset')}</Button>}
    </div>
  );
  if (c.kind === 'range') {
    const n = typeof v === 'number' ? v : undefined;
    return <div className="lf-seq-row" data-testid={`seq-${c.key}`}>{head(n === undefined ? null : formatSetting(c.key, n))}<CommitSlider c={c} labelId={`${sid}-l`} value={n} disabled={disabled} onCommit={(x) => set(c.key, x)} /></div>;
  }
  if (c.kind === 'number') {
    const n = typeof v === 'number' ? v : undefined;
    return (
      <div className="lf-seq-row" data-testid={`seq-${c.key}`}>{head(n === undefined ? null : formatSetting(c.key, n))}
        <Input key={`${c.key}:${n ?? ''}`} type="number" inputMode="numeric" size="md" aria-labelledby={`${sid}-l`} placeholder={t('Automatic')} min={c.min} max={c.max} step={c.step} defaultValue={n === undefined ? '' : String(n)} disabled={disabled} data-testid={`seq-${c.key}-input`}
          onBlur={(e) => { const raw = e.currentTarget.value.trim(); if (raw === '') { if (n !== undefined) set(c.key, undefined); return; } const x = Number(raw); if (Number.isFinite(x) && x !== n) set(c.key, x); else e.currentTarget.value = n === undefined ? '' : String(n); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      </div>
    );
  }
  if (c.kind === 'select') {
    const cur = typeof v === 'string' ? v : '';
    const name = c.options.find((o) => o.value === cur)?.label;
    return (
      <div className="lf-seq-row" data-testid={`seq-${c.key}`}>{head(name ? t(name) : null)}
        <NativeSelect aria-labelledby={`${sid}-l`} value={cur} disabled={disabled} data-testid={`seq-${c.key}-select`} onChange={(e) => set(c.key, e.currentTarget.value || undefined)}>
          <option value="">{t('Automatic')}</option>
          {c.options.map((o) => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
        </NativeSelect>
      </div>
    );
  }
  if (c.kind === 'switch') return <div className="lf-seq-row" data-testid={`seq-${c.key}`}><Switch label={t(c.label)} checked={v === true} disabled={disabled} data-testid={`seq-${c.key}-switch`} onChange={(e) => set(c.key, e.currentTarget.checked ? true : undefined)} /></div>;
  return <TargetsRow sid={sid} t={t} label={c.label} targets={settings.targets} disabled={disabled} set={(x) => set('targets', x)} modelInfo={modelInfo} />;
}

/** 놓을 때(포인터를 뗄 때 · 키를 뗄 때 · 칸을 떠날 때) 한 번만 적용하는 슬라이더 — 끄는 동안은 값만 보인다 */
export function CommitSlider({ c, labelId, value, disabled, onCommit, marks }: { c: NumControl; labelId: string; value: number | undefined; disabled: boolean; onCommit: (v: number) => void; marks?: SliderProps['marks'] }) {
  const [draft, setDraft] = useState<number | null>(null); const ref = useRef<number | null>(null);
  const move = (x: number) => { ref.current = x; setDraft(x); };
  const commit = () => { const x = ref.current; ref.current = null; setDraft(null); if (x !== null && x !== value) onCommit(x); };
  return (
    // 못 움직이는 슬라이더의 눈금 글자도 비활성 컨트롤의 일부다 (흐린 색이 대비 검사에 걸리지 않게 묶음에 알린다)
    <div className="lf-seq-slider" aria-disabled={disabled || undefined} onPointerUp={commit} onPointerCancel={commit} onKeyUp={commit} onBlur={commit}>
      <Slider aria-labelledby={labelId} min={c.min} max={c.max} step={c.step} value={draft ?? value ?? c.initial} disabled={disabled} format={(x) => formatSetting(c.key, x)} onChange={move} {...(marks ? { marks, showValue: true } : {})} />
    </div>
  );
}

/** 적용 대상: 전체 또는 고른 서브모델. 아무것도 안 고르면 전체 (서브모델이 둘 이상인 모델만 보인다) */
function TargetsRow({ sid, t, label, targets, disabled, set, modelInfo }: { sid: string; t: T; label: string; targets: string[] | undefined; disabled: boolean; set: (x: string[] | undefined) => void; modelInfo: ModelInfo | null }) {
  const subs = modelInfo ? submodelsInUse(modelInfo) : [];
  const picked = targetNumbers(targets);
  const [choose, setChoose] = useState(false);
  if (subs.length < 2 && !picked.length) return null;
  const mode = choose || picked.length ? 'some' : 'all';
  const toggle = (n: number, on: boolean) => { const next = on ? [...picked, n] : picked.filter((x) => x !== n); set(next.length ? next.sort((a, b) => a - b).map(targetKey) : undefined); };
  return (
    <div className="lf-seq-row" data-testid="seq-targets">
      <div className="lf-seq-row__head"><span id={`${sid}-l`} className="lf-seq-label">{t(label)}</span></div>
      <SegmentedControl<'all' | 'some'> aria-label={t(label)} size="md" fullWidth value={mode} data-testid="seq-targets-seg"
        options={[{ value: 'all', label: t('All parts'), disabled }, { value: 'some', label: t('Choose submodels'), disabled }]}
        onValueChange={(v) => { if (v === 'all') { setChoose(false); if (picked.length) set(undefined); } else setChoose(true); }} />
      {mode === 'some' && (
        <ul className="lf-seq-subs" data-testid="seq-subs" aria-label={t(label)}>
          {subs.map((n, i) => <li key={n}><Checkbox label={modelInfo?.submodels?.find((x) => x.id === n)?.name || t('Submodel {n}', { n: i + 1 })} checked={picked.includes(n)} disabled={disabled} onChange={(e) => toggle(n, e.currentTarget.checked)} /></li>)}
        </ul>
      )}
    </div>
  );
}
