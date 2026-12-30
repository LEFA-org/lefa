// D03 · 관람 순서 (PRD R18): 장면을 고르고 순서 · 옮겨 가는 시간 · 머무는 시간 · 시작 구도를 정한 뒤 '투어 초안 저장'.
// 본문 블록의 순서와는 따로다. 켜도 공개 장면이 2곳 미만이면 방문자에게 투어 단추가 없다
import { ArrowDown, ArrowLeft, ArrowUp, Check, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog, IconButton, NativeSelect, Switch } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { MakeFromScenesButton } from '@/components/story/MakeFromScenes';
import type { StoryFiles } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import { chain, enableTour, setStartView, setStepTiming, setTourSteps, type SpaceEdit } from '@api/lib/story-space';
import { SCENE_PRESETS, type SpacePoint, type SpaceStep } from '@api/lib/story-space-config';
import { categoryName, sceneName, SceneThumb, seconds } from './common';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function TourOrder({ workId, doc, files, saveDraft, flush, onBack }: {
  workId: string; doc: StoryDoc; files: StoryFiles; saveDraft: (e: (d: StoryDoc) => SpaceEdit) => Promise<boolean>;
  /** 아직 안 나간 저장을 마친다. 실패하면 false */ flush: () => Promise<boolean>; onBack: () => void;
}) {
  const t = useT();
  const points = doc.points ?? [];
  const byId = new Map(points.map((p) => [p.id, p]));
  const step = (pointId: string): SpaceStep => ({ pointId, holdMs: SCENE_PRESETS.holdDefaultMs, transitionMs: SCENE_PRESETS.transitionMs[1] });
  // 순서를 정한 적이 없으면 저장한 장면 전부로 시작한다 (저장 전에는 문서에 없다)
  const initial = () => ({
    enabled: !!doc.tour?.enabled,
    steps: doc.tour?.steps.length ? doc.tour.steps : points.map((p) => step(p.id)),
    first: !!doc.tour?.start && points.some((p) => same(p.view, doc.tour!.start)),
  });
  const [form, setForm] = useState(initial);
  const [dirty, setDirty] = useState(false); const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  // 밖에서 장면이 지워지면 순서에서도 뺀다
  const ids = points.map((p) => p.id).join();
  useEffect(() => { setForm((f) => ({ ...f, steps: f.steps.filter((s) => byId.has(s.pointId)) })); }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: Partial<typeof form>) => { setForm((f) => ({ ...f, ...next })); setDirty(true); };
  const steps = form.steps.filter((s) => byId.has(s.pointId));
  const rest = points.filter((p) => !steps.some((s) => s.pointId === p.id));
  const shown = steps.filter((s) => !byId.get(s.pointId)!.hidden && byId.get(s.pointId)!.capture).length;
  const current = byId.get(picked ?? '') ?? byId.get(steps[0]?.pointId ?? '');
  const at = current ? steps.findIndex((s) => s.pointId === current.id) : -1;
  const move = (from: number, to: number) => { const next = [...steps]; const [x] = next.splice(from, 1); next.splice(to, 0, x!); change({ steps: next }); };
  const timing = (pointId: string, v: Partial<SpaceStep>) => change({ steps: steps.map((s) => (s.pointId === pointId ? { ...s, ...v } : s)) });

  const save = async () => {
    setSaving(true);
    const start = form.first ? byId.get(steps[0]?.pointId ?? '')?.view ?? null : null;
    const ok = await saveDraft((d) => chain(d,
      (x) => setTourSteps(x, steps.map((s) => s.pointId)),
      ...steps.map((s) => (x: StoryDoc) => setStepTiming(x, s.pointId, { holdMs: s.holdMs, transitionMs: s.transitionMs })),
      (x) => setStartView(x, start),
      (x) => enableTour(x, form.enabled),
    ));
    setSaving(false); if (ok) setDirty(false);
    return ok;
  };
  const options = (presets: readonly number[], now: number) => [...new Set([...presets, now])].sort((a, b) => a - b).map((v) => <option key={v} value={v}>{seconds(t, v)}</option>);

  return (
    <div className="lf-s3d__tour" data-testid="tour-order">
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <Button variant="ghost" leadingIcon={<ArrowLeft size={16} />} onClick={onBack}>{t('Back to blocks')}</Button>
        <h2 className="lf-h2 lf-grow">{t('Viewing order')}</h2>
        <Button variant="secondary" leadingIcon={<Play size={16} />} disabled={!steps.length} onClick={() => setPlaying(true)}>{t('Preview from the start')}</Button>
        {/* 다이얼로그는 저장된 초안을 읽는다: 이 화면에서 고친 순서가 있으면 먼저 저장한다 */}
        <MakeFromScenesButton workId={workId} beforeOpen={() => (dirty ? save() : flush())} />
        <Button variant="primary" leadingIcon={<Check size={16} />} loading={saving} onClick={() => void save()}>{t('Save tour draft')}</Button>
      </div>
      {dirty && <p className="lf-caption" role="status">{t('Not saved yet')}</p>}
      <div className="lf-s3d__tourcols">
        <div className="lf-stack" style={{ gap: 12 }}>
          <div className="lf-s3d__switch lf-panel">
            <label htmlFor="s3d-tour"><b>{t('Show visitors a tour')}</b><span className="lf-caption">{t('It needs 2 or more scenes. It’s separate from the order of the story blocks.')}</span></label>
            <Switch id="s3d-tour" checked={form.enabled} disabled={!form.enabled && steps.length < 2} aria-label={t('Show visitors a tour')} onChange={(e) => change({ enabled: e.target.checked })} />
          </div>
          {form.enabled && shown < 2 && <p className="lf-caption">{t('Fewer than 2 scenes are public, so visitors don’t see the tour button.')}</p>}
          <ol className="lf-s3d__list">
            {steps.map((s, i) => {
              const p = byId.get(s.pointId)!; const name = sceneName(t, p);
              return (
                <li key={p.id} className="lf-s3d__step" data-testid="tour-step" data-current={current?.id === p.id || undefined}>
                  <button type="button" className="lf-s3d__stephead" aria-pressed={current?.id === p.id} onClick={() => setPicked(p.id)}>
                    <b aria-hidden>{i + 1}</b><SceneThumb point={p} files={files} />
                    <span className="lf-s3d__meta"><b className="lf-clamp1">{name}</b><span className="lf-caption">{p.hidden ? t('Private') : categoryName(t, p.category)}</span></span>
                  </button>
                  <label><span className="lf-caption">{t('Move there')}</span>
                    <NativeSelect value={String(s.transitionMs)} aria-label={t('Time to move to {name}', { name })} onChange={(e) => timing(p.id, { transitionMs: Number(e.target.value) })}>{options(SCENE_PRESETS.transitionMs, s.transitionMs)}</NativeSelect>
                  </label>
                  <label><span className="lf-caption">{t('Stay')}</span>
                    <NativeSelect value={String(s.holdMs)} aria-label={t('Time to stay at {name}', { name })} onChange={(e) => timing(p.id, { holdMs: Number(e.target.value) })}>{options(SCENE_PRESETS.holdMs, s.holdMs)}</NativeSelect>
                  </label>
                  <span className="lf-s3d__acts">
                    <IconButton variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name })} disabled={i === 0} onClick={() => move(i, i - 1)} />
                    <IconButton variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name })} disabled={i === steps.length - 1} onClick={() => move(i, i + 1)} />
                    <IconButton variant="ghost" icon={<X size={16} />} aria-label={t('Take {name} out of the order', { name })} onClick={() => change({ steps: steps.filter((x) => x.pointId !== p.id) })} />
                  </span>
                </li>
              );
            })}
          </ol>
          {rest.length > 0 && (
            <NativeSelect aria-label={t('Add a scene to the order')} value="" onChange={(e) => { if (e.target.value) change({ steps: [...steps, step(e.target.value)] }); }}>
              <option value="">{t('Add a scene to the order')}</option>
              {rest.map((p) => <option key={p.id} value={p.id}>{sceneName(t, p)}</option>)}
            </NativeSelect>
          )}
        </div>
        <div className="lf-stack" style={{ gap: 12 }}>
          {current && <Preview point={current} files={files} label={at >= 0 ? t('Chosen scene · {n} / {max}', { n: at + 1, max: steps.length }) : t('Chosen scene')} />}
          <div className="lf-s3d__start" role="radiogroup" aria-labelledby="s3d-start">
            <b id="s3d-start">{t.ctx('Starting view', 'tour')}</b>
            <p className="lf-caption">{t('What shows before the tour starts.')}</p>
            <label data-on={!form.first || undefined}><input type="radio" name="tour-start" checked={!form.first} onChange={() => change({ first: false })} />{t('The work’s default view')}</label>
            <label data-on={form.first || undefined}><input type="radio" name="tour-start" checked={form.first} onChange={() => change({ first: true })} />{t('The first scene')}</label>
          </div>
        </div>
      </div>
      {playing && <Slideshow steps={steps} byId={byId} files={files} onClose={() => setPlaying(false)} />}
    </div>
  );
}

function Preview({ point, files, label }: { point: SpacePoint; files: StoryFiles; label: string }) {
  const t = useT(); const file = point.capture ? files[point.capture.mediaId] : undefined;
  return (
    <figure className="lf-s3d__preview">
      <figcaption className="lf-caption">{label}</figcaption>
      {file && <img src={file.url} alt={point.alt || sceneName(t, point)} />}
      <b>{sceneName(t, point)}</b>
      {point.description && <p className="lf-muted">{point.description}</p>}
    </figure>
  );
}

/** 처음부터 미리보기: 캡처를 정한 시간만큼 넘긴다. 움직임 줄이기면 저절로 넘기지 않는다 */
function Slideshow({ steps, byId, files, onClose }: { steps: SpaceStep[]; byId: Map<string, SpacePoint>; files: StoryFiles; onClose: () => void }) {
  const t = useT(); const [at, setAt] = useState(0);
  const step = steps[at]; const point = step && byId.get(step.pointId);
  useEffect(() => {
    if (!step || at >= steps.length - 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => setAt(at + 1), step.holdMs);
    return () => clearTimeout(timer);
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={t('Tour preview')}
      footer={<>
        <Button variant="secondary" disabled={at === 0} onClick={() => setAt(at - 1)}>{t.ctx('Previous', 'tour')}</Button>
        <Button variant="secondary" disabled={at >= steps.length - 1} onClick={() => setAt(at + 1)}>{t.ctx('Next', 'tour')}</Button>
        <Button variant="primary" onClick={onClose}>{t('Done')}</Button>
      </>}>
      {point && <Preview point={point} files={files} label={t('{n} / {max}', { n: at + 1, max: steps.length })} />}
    </Dialog>
  );
}
