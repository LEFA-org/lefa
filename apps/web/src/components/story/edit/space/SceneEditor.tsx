// D01 · 시점 저장 (PRD R17): 모델을 돌려 시점을 정하고, 부품을 고르고(없어도 된다), 제목 · 설명 · 분류를 적는다. 저장할 때 그 화면을 캡처해 올린다.
// 새 장면 · 고치기 · 연결 복구 · 다시 찍기가 같은 폼이다. 3D 모델 탭의 데스크톱은 화면 안에(큰 뷰어 + 옆 패널, inline), 그 밖에는 대화상자. 문서에 넣는 것은 부르는 쪽(onSave)
import { Check, ChevronDown, Expand, Loader2, MousePointerClick, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import type { CameraState, ModelViewer, ShotCamera } from '@lefa/viewer';
import { Alert, Button, Dialog, IconButton, Input, NativeSelect, SegmentedControl, Slider, Switch, Textarea, useToast } from 'ultima-ds';
import { uploadSceneCapture } from '@/actions/story-space';
import { useNarrow } from '@/components/tour/TourBlock';
import { useT } from '@/lib/i18n';
import type { StoryFile } from '@api/lib/story';
import { STORY_LIMITS } from '@api/lib/story-config';
import { newPoint } from '@api/lib/story-space';
import { SCENE_PRESETS, STORY_SPACE_LIMITS, type SceneCamera, type SpaceCapture, type SpacePoint } from '@api/lib/story-space-config';
import { CATEGORIES, seconds } from './common';

type Lib = typeof import('@lefa/viewer');
export type SceneSaved = { point: SpacePoint; file: StoryFile | null; transitionMs?: number };
export type SceneEditorProps = {
  workId: string; revisionId: string; heading: string;
  /** 고치는 장면 (없으면 새 장면). 새 장면은 camera에서 시작한다 */
  point: SpacePoint | null; camera?: CameraState | null;
  /** 다시 찍기 · 연결 복구: 손대지 않고 저장해도 지금 버전에서 새로 찍는다 */
  recapture?: boolean;
  /** 이 장면으로 옮겨 가는 시간. null = 켜진 투어에 없는 장면이라 여기서 정하지 않는다 */
  transitionMs: number | null;
  onSave: (saved: SceneSaved) => Promise<boolean>; onClose: () => void; onDelete?: () => void;
  /** 대화상자 대신 그 자리에 그린다 */
  inline?: boolean;
  /** 저장하지 않은 입력이 생기고 없어질 때 (inline은 다른 화면으로 갈 수 있다) */
  onDirty?: (dirty: boolean) => void;
};

/** 화면 안에서 캡처 화면비가 차지하는 곳 (화면에 대한 비율) */
function captureFrame(w: number, h: number) {
  const host = w / h; const a = SCENE_PRESETS.captureAspect;
  return host > a ? { x: (1 - a / host) / 2, y: 0, w: a / host, h: 1 } : { x: 0, y: (1 - host / a) / 2, w: 1, h: host / a };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const distance = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

export function SceneEditor({ workId, revisionId, heading, point, camera, recapture, transitionMs, onSave, onClose, onDelete, inline, onDirty }: SceneEditorProps) {
  const t = useT(); const narrow = useNarrow(); const { toast } = useToast();
  const [host, setHost] = useState<HTMLDivElement | null>(null); const stage = useRef<{ viewer: ModelViewer; lib: Lib } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [parts, setParts] = useState<PartsFile | null>(null);
  const [selected, setSelected] = useState<string[]>(point?.source.partIds ?? []);
  const [title, setTitle] = useState(point?.title ?? '');
  const [description, setDescription] = useState(point?.description ?? '');
  const [category, setCategory] = useState<SpacePoint['category']>(point?.category ?? 'detail');
  const [style, setStyle] = useState(point?.style ?? { color: null, outline: true, dim: STORY_SPACE_LIMITS.dimDefault });
  const [ms, setMs] = useState(transitionMs);
  const [mode, setMode] = useState<'orbit' | 'pick'>('orbit');
  const [advanced, setAdvanced] = useState(false); const [all, setAll] = useState(false);
  const [saving, setSaving] = useState(false); const [failed, setFailed] = useState(false);
  /** 시점 · 부품 · 모양을 손댔는지 — 손대지 않은 글 고치기는 캡처를 그대로 둔다 */
  const touched = useRef(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const [frame, setFrame] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const stageBox = useRef<HTMLDivElement>(null); const title0 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!host) return;
    let cancelled = false; let viewer: ModelViewer | null = null;
    setState('loading');
    (async () => {
      try {
        const base = `/api/revisions/${revisionId}`;
        const get = async <T,>(f: string): Promise<T> => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(f); return r.json() as Promise<T>; };
        const manifest = await get<Manifest>('manifest.json');
        const file = await get<PartsFile>('parts.json');
        const rig = manifest.files.some((f) => f.path === 'rig.json') ? await get<RigFile>('rig.json').catch(() => null) : null;
        const lib = await import('@lefa/viewer');
        if (cancelled) return;
        viewer = new lib.ModelViewer(host);
        // 시점을 맞추기 전에 틀부터: 저장되는 그림(4:3)이 화면 가운데의 그 틀 그대로다
        viewer.setFrame(captureFrame(host.clientWidth || 4, host.clientHeight || 3));
        await viewer.load(`${base}/model.glb`, manifest, file, rig);
        if (cancelled) return;
        viewer.setEdges('thin');
        viewer.ghostPick = true; // 옅어진 부품도 골라 더할 수 있게
        viewer.onNavigateStart = () => { touched.current = true; };
        const known = new Set(file.instances.map((i) => i.id));
        setSelected((ids) => ids.filter((id) => known.has(id)));
        if (point) viewer.applyShotCamera(shotOf(point.view, lib), SCENE_PRESETS.captureAspect);
        else if (camera) viewer.setCamera(camera);
        stage.current = { viewer, lib };
        setParts(file); setState('ready');
      } catch { if (!cancelled) setState('error'); }
    })();
    return () => { cancelled = true; stage.current = null; viewer?.dispose(); };
    // 시점은 처음 불러올 때만 맞춘다
  }, [host, revisionId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!host) return;
    const fit = () => {
      if (!host.clientWidth || !host.clientHeight) return; // 다른 탭에 가려진 동안
      const next = captureFrame(host.clientWidth, host.clientHeight);
      stage.current?.viewer.setFrame(next); setFrame(next);
    };
    fit(); const watch = new ResizeObserver(fit); watch.observe(host);
    return () => watch.disconnect();
  }, [host, state]);
  // 그 자리에 열면 화면을 끌어오고 초점을 제목으로
  useEffect(() => { if (!inline) return; title0.current?.focus({ preventScroll: true }); stageBox.current?.scrollIntoView({ block: 'nearest' }); }, [inline]);
  const before = useRef(JSON.stringify([point?.title ?? '', point?.description ?? '', point?.category ?? 'detail', point?.style ?? { color: null, outline: true, dim: STORY_SPACE_LIMITS.dimDefault }, point?.source.partIds ?? []]));
  const dirty = JSON.stringify([title, description, category, style, selected]) !== before.current;
  useEffect(() => { onDirty?.(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  // 고른 부품의 강조를 그 자리에서 보여 준다 (보는 방향은 그대로)
  useEffect(() => {
    const v = stage.current?.viewer; if (!v || state !== 'ready') return;
    if (selected.length) v.applyScene({ camera: v.getShotCamera(), highlight: selected, outline: style.outline, color: style.color ?? undefined, othersOpacity: 1 - style.dim });
    else v.setInstanceStates(null);
  }, [selected, style, state]);
  // 휴대폰: '카메라 움직이기'와 '부품 고르기'를 나눈다
  useEffect(() => {
    const v = stage.current?.viewer; if (!v || state !== 'ready') return;
    v.navigation = narrow && mode === 'pick' ? 'off' : 'orbit';
  }, [narrow, mode, state]);

  const toggle = (id: string) => {
    if (selected.includes(id)) { touched.current = true; setSelected(selected.filter((x) => x !== id)); }
    else if (selected.length >= STORY_SPACE_LIMITS.parts) toast({ title: t('You can’t choose more parts.'), tone: 'info' });
    else { touched.current = true; setSelected([...selected, id]); }
  };
  const restyle = (next: Partial<SpacePoint['style']>) => { touched.current = true; setStyle((s) => ({ ...s, ...next })); };

  const info = (id: string) => {
    const inst = parts?.instances.find((i) => i.id === id); const part = inst && parts!.parts[inst.part];
    if (!inst || !part) return null;
    const color = parts!.colors.find((c) => c.code === inst.color);
    return {
      name: [part.name || part.designation, color?.name.replaceAll('_', ' ')].filter(Boolean).join(' · '), rgb: color?.rgb ?? 'transparent',
      path: parts!.submodels?.find((s) => s.id === inst.submodel)?.name ?? '',
      same: parts!.instances.filter((i) => i.part === inst.part && i.color === inst.color).length,
    };
  };

  /** 지금 화면을 캡처 화면비로 — 저장하는 시점과 그림이 같은 틀이다 */
  const capture = async (viewer: ModelViewer, shot: ShotCamera): Promise<StoryFile | null> => {
    try {
      const { width, height } = SCENE_PRESETS.captureSize;
      const { blob } = await viewer.captureShot({ camera: shot }, { size: { width, height }, transparent: true });
      // 투명한 그림 아래에 바탕색을 깐다
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const g = canvas.getContext('2d')!; g.fillStyle = SCENE_PRESETS.captureBackground; g.fillRect(0, 0, width, height);
      const bitmap = await createImageBitmap(blob); g.drawImage(bitmap, 0, 0); bitmap.close();
      const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      if (!png) return null;
      const form = new FormData(); form.set('file', new File([png], 'scene.png', { type: 'image/png' }));
      const r = await uploadSceneCapture(workId, form);
      if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return null; }
      return r.file;
    } catch { return null; }
  };

  /** withoutImage: 캡처를 만들지 못한 장면을 비공개로 남긴다 */
  const save = async (withoutImage = false) => {
    const s = stage.current; if (!s || !title.trim() || saving) return;
    setSaving(true); setFailed(false);
    try {
      const fresh = !point || recapture || touched.current || !point.capture;
      let next = { view: point?.view, source: point?.source, capture: point?.capture ?? null, use: point?.use ?? ('live' as const) };
      let file: StoryFile | null = null;
      if (fresh) {
        const shot = s.viewer.getShotCamera(SCENE_PRESETS.captureAspect);
        const view: SceneCamera = {
          position: shot.position, target: shot.target, fov: clamp(shot.fov, ...STORY_SPACE_LIMITS.fov), roll: clamp(shot.roll ?? 0, -STORY_SPACE_LIMITS.roll, STORY_SPACE_LIMITS.roll),
          ortho: shot.projection === 'orthographic' && shot.orthoHalfHeight ? s.lib.orthoHalfHeight(distance(shot.position, shot.target), shot.fov, 1) / shot.orthoHalfHeight : null,
        };
        let taken: SpaceCapture | null = null;
        if (!withoutImage) {
          file = await capture(s.viewer, shot);
          if (!file) { setFailed(true); return; }
          taken = { mediaId: file.id, revisionId };
        }
        next = { view, source: { revisionId, partIds: selected }, capture: taken, use: 'live' };
      }
      const base = point ?? newPoint({ id: crypto.randomUUID(), revisionId, view: next.view!, partIds: selected });
      const saved: SpacePoint = {
        ...base, title: title.trim(), description, category, style,
        view: next.view!, source: next.source!, capture: next.capture, use: next.use, hidden: withoutImage ? true : base.hidden,
      };
      if (await onSave({ point: saved, file, ...(ms !== null && ms !== transitionMs ? { transitionMs: ms } : {}) })) onClose();
    } finally { setSaving(false); }
  };

  const rows = selected.map((id) => ({ id, ...info(id) }));
  const only = rows.length === 1 ? rows[0] : null;
  const canPick = !narrow || mode === 'pick';
  const color = SCENE_PRESETS.colors.find(([value]) => value === style.color);
  const help = t(!narrow ? 'Click a part to choose it, click again to take it out. Drag to turn the view.'
    : mode === 'orbit' ? 'Drag to turn and pinch to zoom. Parts aren’t picked.' : 'Tap a part to choose it, tap again to take it out. The view doesn’t move.');
  const viewport = (
    <div className="lf-sced__left">
      <div className="lf-sced__frame" data-pick={canPick || undefined} ref={stageBox}>
        <div ref={setHost} className="lf-sced__canvas" data-testid="scene-viewer" data-state={state}
          onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={(e) => {
            const from = down.current; down.current = null; const v = stage.current?.viewer;
            if (!from || !v || !canPick || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
            const box = v.host.getBoundingClientRect(); const hit = v.pick(e.clientX - box.left, e.clientY - box.top);
            if (hit) toggle(hit.id);
          }} />
        {/* 그늘진 바깥은 저장되는 그림에 들어가지 않는다 */}
        {(frame.w < 0.999 || frame.h < 0.999) && <>
          <div className="lf-sced__shade" aria-hidden style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.w * 100}%`, height: `${frame.h * 100}%` }} />
          {state === 'ready' && <p className="lf-sced__edge">{t('Only the bright area goes into the scene picture.')}</p>}
        </>}
        {inline && <p className="lf-sced__hint"><MousePointerClick size={16} aria-hidden />{help}</p>}
        {inline && <IconButton variant="secondary" className="lf-sced__full" icon={<Expand size={18} />} aria-label={t('Full screen')} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : stageBox.current?.requestFullscreen())} />}
        {state === 'loading' && <p className="lf-sced__state" role="status"><Loader2 size={18} className="lf-spin" aria-hidden />{t('Loading…')}</p>}
        {state === 'error' && <p className="lf-sced__state" role="alert">{t('Couldn’t load the 3D model.')}</p>}
      </div>
      {narrow && <SegmentedControl aria-label={t('What a touch does')} fullWidth value={mode} onValueChange={(v) => setMode(v as 'orbit' | 'pick')} options={[{ value: 'orbit', label: t('Move the camera') }, { value: 'pick', label: t('Pick parts') }]} />}
      {!inline && <p className="lf-caption">{help}</p>}
    </div>
  );
  const form = (
    <div className="lf-sced__form">
      {failed && (
        <Alert tone="danger" title={t('We couldn’t make the picture of this scene')} actions={<>
          <Button size="sm" variant="primary" onClick={() => void save()}>{t('Capture again')}</Button>
          <Button size="sm" variant="secondary" onClick={() => void save(true)}>{t('Keep it private without a picture')}</Button>
        </>}>{t('A scene without a picture isn’t shown to visitors.')}</Alert>
      )}
      <label className="lf-s3d__field"><span>{t('Title')} <small>{t('required')}</small></span><Input value={title} maxLength={STORY_LIMITS.pointTitle} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="lf-s3d__field"><span>{t('Description')} <small>{t('optional')}</small></span><Textarea rows={3} value={description} maxLength={STORY_LIMITS.pointText} placeholder={t('You can leave the description empty')} onChange={(e) => setDescription(e.target.value)} /></label>
      <fieldset className="lf-s3d__chips">
        <legend>{t('Category')}</legend>
        {CATEGORIES.map(([k, name]) => (
          <label key={k} data-on={category === k || undefined}><input type="radio" name="scene-category" checked={category === k} onChange={() => setCategory(k)} />{category === k && <Check size={14} aria-hidden />}{t(name)}</label>
        ))}
      </fieldset>
      <section className="lf-sced__parts" aria-label={t('Chosen parts')}>
        <div className="lf-row lf-row--between">
          <b>{selected.length ? t('Chosen parts · {n}', { n: selected.length }) : t('Chosen parts · none')}</b>
          {selected.length > 0 && <Button size="sm" variant="ghost" leadingIcon={<X size={14} />} onClick={() => { touched.current = true; setSelected([]); }}>{t('Take all out')}</Button>}
        </div>
        {!selected.length && <div className="lf-sced__none"><b>{t('No parts chosen')}</b><span className="lf-caption">{t('Saving now keeps only this view as a scene.')}</span></div>}
        <ul>
          {(all ? rows : rows.slice(0, 3)).map((r) => (
            <li key={r.id} data-testid="scene-part">
              <span className="lf-sced__dot" style={{ background: r.rgb }} aria-hidden />
              <span className="lf-s3d__meta"><b className="lf-clamp1">{r.name ?? t('Unknown part')}</b>{r.path && <span className="lf-caption">{r.path}</span>}</span>
              <IconButton variant="ghost" icon={<X size={16} />} aria-label={t('Take out {name}', { name: r.name ?? r.id })} onClick={() => toggle(r.id)} />
            </li>
          ))}
        </ul>
        {rows.length > 3 && <Button size="sm" variant="ghost" className="lf-sced__rest" leadingIcon={<ChevronDown size={16} />} onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show {n} more', { n: rows.length - 3 })}</Button>}
        {only && (only.same ?? 0) > 1 && <p className="lf-caption">{t('Only this one of the {n} identical parts is highlighted.', { n: only.same! })}</p>}
        {parts && parts.instances.length <= 3000 && (
          <NativeSelect aria-label={t('Add a part from the list')} value="" onChange={(e) => { if (e.target.value) toggle(e.target.value); }}>
            <option value="">{t('Add a part from the list')}</option>
            {parts.instances.map((i, n) => (selected.includes(i.id) ? null : <option key={i.id} value={i.id}>{`${n + 1}. ${info(i.id)?.name ?? i.id} · ${info(i.id)?.path ?? ''}`}</option>))}
          </NativeSelect>
        )}
      </section>
      <section className="lf-sced__more">
        <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><b>{t.ctx('Advanced', 'scene')}</b><ChevronDown size={16} aria-hidden /></button>
        {!advanced && <p className="lf-caption">{t('Highlight color · outline · surroundings · transition time')}</p>}
        {advanced && (
          <div className="lf-stack" style={{ gap: 14 }}>
            <fieldset className="lf-sced__swatches">
              <legend>{t('Highlight color')} <small>{color ? t(color[1]) : ''}</small></legend>
              {SCENE_PRESETS.colors.map(([value, name]) => (
                <label key={name} data-on={style.color === value || undefined} title={t(name)}>
                  <input type="radio" name="scene-color" checked={style.color === value} onChange={() => restyle({ color: value })} />
                  <span className="lf-sced__swatch" data-none={value === null || undefined} style={value ? { background: value } : undefined} aria-hidden />
                  <span className="lf-sced__sr">{t(name)}</span>
                </label>
              ))}
            </fieldset>
            <div className="lf-s3d__switch"><label htmlFor="s3d-outline"><b>{t('Outline')}</b><span className="lf-caption">{t('Tells the parts apart even without color.')}</span></label><Switch id="s3d-outline" checked={style.outline} aria-label={t('Outline')} onChange={(e) => restyle({ outline: e.target.checked })} /></div>
            <div className="lf-s3d__field"><span>{t('Surroundings transparency')} <small>{Math.round(style.dim * 100)}%</small></span>
              <Slider aria-label={t('Surroundings transparency')} min={0} max={90} step={5} value={Math.round(style.dim * 100)} onChange={(v) => restyle({ dim: v / 100 })} format={(v) => `${v}%`} />
            </div>
            {ms !== null && (
              <div className="lf-s3d__field"><span>{t('Time to move to this scene')}</span>
                <SegmentedControl aria-label={t('Time to move to this scene')} fullWidth value={String(ms)} onValueChange={(v) => setMs(Number(v))}
                  options={[...new Set([...SCENE_PRESETS.transitionMs, ms])].sort((a, b) => a - b).map((v) => ({ value: String(v), label: seconds(t, v) }))} />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
  const actions = (
    <>
      {onDelete && <Button variant="ghost" className="lf-sced__delete" leadingIcon={<Trash2 size={16} />} disabled={saving} onClick={onDelete}>{t('Delete scene')}</Button>}
      <Button variant={inline ? 'ghost' : 'secondary'} disabled={saving} onClick={onClose}>{t('Cancel')}</Button>
      <Button variant="primary" leadingIcon={<Check size={16} />} loading={saving} disabled={state !== 'ready' || !title.trim()} onClick={() => void save()} data-testid="scene-save">{t('Save scene')}</Button>
    </>
  );
  if (inline) return (
    <div className="lf-sced lf-sced--inline">
      <div className="lf-sced__cols">
        {viewport}
        <section className="lf-panel lf-sced__card" aria-labelledby="s3d-sced-title">
          <div className="lf-sced__cardhead">
            <h2 id="s3d-sced-title" className="lf-h2" tabIndex={-1} ref={title0}>{heading}</h2>
            <IconButton variant="ghost" icon={<X size={18} />} aria-label={t('Close')} disabled={saving} onClick={onClose} />
          </div>
          {form}
          <div className="lf-sced__actions">{actions}</div>
        </section>
      </div>
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }} dismissible={false} className="lf-sced" title={heading} footer={actions}>
      <div className="lf-sced__cols">{viewport}{form}</div>
    </Dialog>
  );
}

/** 저장한 시점 → 뷰어의 촬영 카메라 */
export function shotOf(v: SceneCamera, lib: Lib): ShotCamera {
  return { position: v.position, target: v.target, fov: v.fov, roll: v.roll, ...(v.ortho === null ? {} : { projection: 'orthographic' as const, orthoHalfHeight: lib.orthoHalfHeight(distance(v.position, v.target), v.fov, v.ortho) }) };
}
