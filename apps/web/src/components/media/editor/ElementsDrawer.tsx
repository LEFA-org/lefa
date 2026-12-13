// 편집기 레일 "Elements" 서랍 (ML-020 · N4.5a · N4.5d Overlay): 로고 · 그림 · 도형을 영상 위에 얹는다.
// 얹은 것마다 자기 overlay 트랙의 클립 하나 (타임라인에서 옮기기 · 자르기 · 나누기). 여기서는 자리(안전영역 안의 구석 · 가운데) · 크기 · 투명도 · 보이는 때(영상 전체 · 이 장면) · 빼기.
// 안전영역을 넘으면 알리고 안으로 옮기는 단추를 둔다 (내보내기 확인과 같은 safeZoneEdges). 바꾸는 것은 모두 dispatch — 되돌리기 한 단계.
// 위 막대에서 다른 비율(aspect)을 보고 있으면 자리 · 크기는 그 비율의 따로 둔 자리로 (update-clip-in), "Reset for this shape"로 지운다. 나타나기 · 사라지기(fade)는 클립의 fade 값
import { Circle, Image as ImageIcon, RotateCcw, Square, Stamp, Trash2, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { Button, IconButton, NativeSelect } from '@/ui';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { useT } from '@/lib/i18n';
import {
  ELEMENT_CONFIG, ELEMENT_POSITIONS, addElement, elementBox, elementOutsideSafeZone, elementPositionOf, elementSizeOf, fitInSafeZone, removeElement, setElementTiming,
  secondsToFrames, type AddElement, type Clip, type ElementPosition, type MediaAspect, type Track,
} from '@api/lib/media-scene';
import { aspectBoxOf, hasAspectBox } from '@api/lib/media-scene/reflow';
import { DIRECT_CONFIG } from '@api/lib/media-direct-config';
import { NumberField } from './fields';
import type { EditorPanelProps } from './panels';
import '@/styles/media-w1b.css';

const POSITION_NAME: Record<ElementPosition, string> = { 'top-left': 'Top left', 'top-right': 'Top right', center: 'Center', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' };

export function ElementsDrawer({ snapshot: s, project, dispatch, select, selection, sceneId, aspect }: Pick<EditorPanelProps, 'snapshot' | 'project' | 'dispatch' | 'select' | 'selection' | 'aspect'> & { sceneId: string }) {
  const t = useT();
  const logo = project.assets.find((a) => a.role === 'logo' && a.status === 'ready' && a.kind === 'image') ?? null;
  const photos = project.assets.filter((a) => a.kind === 'image' && a.status === 'ready');
  const elements = s.tracks.filter((tr) => tr.type === 'overlay').flatMap((tr) => tr.clips.map((c) => ({ track: tr, clip: c })));
  const scene = s.scenes.find((x) => x.id === sceneId);
  const add = (o: AddElement) => {
    const r = addElement(s, o);
    if (r.ok) { dispatch({ type: 'replace', snapshot: r.snapshot }); if (r.clipId && r.trackId) select({ kind: 'clip', id: r.clipId, trackId: r.trackId }); }
  };
  const nameOf = (c: Clip) => (c.assetId ? (c.assetId === logo?.id ? t('Logo') : project.assets.find((a) => a.id === c.assetId)?.name || t('Image')) : c.shape === 'ellipse' ? t('Circle') : t('Rectangle'));
  return (
    <div className="lf-stack lf-mle-scn-drawer lf-mw1b-elements" data-testid="elements-drawer">
      <h2 className="lf-mle-h2">{t('Elements')}</h2>
      <p className="lf-caption">{t('Put your logo, an image or a shape over the video. Each one gets its own row in the timeline.')}</p>
      <div className="lf-stack" style={{ gap: 8 }}>
        {logo
          ? <Button size="sm" variant="secondary" leadingIcon={<Stamp size={14} />} onClick={() => add({ assetId: logo.id, name: 'Logo', position: 'top-right' })} data-testid="elements-add-logo">{t('Add your logo')}</Button>
          : <AssetUploadButton projectId={project.id} label={t('Upload a logo')} logo icon={<Stamp size={14} />} testId="elements-upload-logo"
              onAdded={(added) => { const a = added[0]; if (a) add({ assetId: a.id, name: 'Logo', position: 'top-right' }); }} />}
        {photos.length > 0 && (
          <NativeSelect aria-label={t('Add an image')} value="" onChange={(e) => { const id = e.currentTarget.value; if (id) add({ assetId: id, name: 'Image', position: 'center', size: 0.4 }); }} data-testid="elements-add-image">
            <option value="">{t('Add an image…')}</option>
            {photos.map((a, i) => <option key={a.id} value={a.id}>{a.name || t('Photo {n}', { n: i + 1 })}</option>)}
          </NativeSelect>
        )}
        <span className="lf-row" style={{ gap: 8 }}>
          <Button size="sm" variant="ghost" leadingIcon={<Square size={14} />} onClick={() => add({ shape: 'rect', position: 'bottom-left', size: 0.3 })} data-testid="elements-add-rect">{t('Rectangle')}</Button>
          <Button size="sm" variant="ghost" leadingIcon={<Circle size={14} />} onClick={() => add({ shape: 'ellipse', position: 'bottom-left', size: 0.3 })}>{t('Circle')}</Button>
        </span>
      </div>
      {elements.length ? (
        <ul className="lf-mw1b-el-list" aria-label={t('Elements in this video')}>
          {elements.map(({ track, clip }) => (
            <ElementRow key={clip.id} s={s} track={track} clip={clip} name={nameOf(clip)} url={clip.assetId ? project.assets.find((a) => a.id === clip.assetId)?.url ?? null : null}
              selected={selection?.kind === 'clip' && selection.id === clip.id} sceneSpan={scene ? { start: scene.startFrame, dur: scene.durationFrames } : null}
              dispatch={dispatch} select={select} aspect={aspect ?? s.aspect} />
          ))}
        </ul>
      ) : <p className="lf-caption">{t('Nothing added yet.')}</p>}
    </div>
  );
}

/** 나타나기 · 사라지기 길이 (초) — 클립의 fadeIn/OutFrames */
const FADES = [0, 0.5, 1] as const;

function ElementRow({ s, track, clip: c, name, url, selected, sceneSpan, dispatch, select, aspect: a }: Pick<EditorPanelProps, 'dispatch' | 'select'> & {
  s: EditorPanelProps['snapshot']; track: Track; clip: Clip; name: string; url: string | null; selected: boolean; sceneSpan: { start: number; dur: number } | null; aspect: MediaAspect;
}) {
  const t = useT(); const uid = useId(); const id = (k: string) => `${uid}-${k}`;
  const box = (a === s.aspect ? c.box : aspectBoxOf(s, c.id, a)) ?? elementBox(a, 'top-right');
  const size = elementSizeOf(a, box); const pos = elementPositionOf(a, box);
  const outside = elementOutsideSafeZone(a, box);
  const patch = (p: Partial<Pick<Clip, 'box' | 'opacity' | 'fadeInFrames' | 'fadeOutFrames' | 'rotationDeg'>>, key?: string) =>
    dispatch({ type: 'update-clip-in', clipId: c.id, aspect: a, patch: p, ...(key ? { coalesceKey: key } : {}) });
  const fadeSel = (k: 'fadeInFrames' | 'fadeOutFrames', label: string) => (
    <div className="lf-mle-scn-row"><label htmlFor={id(k)}>{label}</label>
      <NativeSelect id={id(k)} value={String(c[k])} onChange={(e) => patch({ [k]: Math.min(c.durationFrames, Number(e.currentTarget.value)) })} data-testid={k === 'fadeInFrames' ? 'element-fade-in' : 'element-fade-out'}>
        {[...new Set([...FADES.map((x) => secondsToFrames(x, s.fps)), c[k]])].sort((x, y) => x - y).map((f) => <option key={f} value={f}>{f === 0 ? t('None') : t('{n} s', { n: Math.round((f / s.fps) * 10) / 10 })}</option>)}
      </NativeSelect>
    </div>
  );
  const whole = c.startFrame === 0 && c.durationFrames === s.durationFrames;
  const timing = (start: number, dur: number) => { const r = setElementTiming(s, c.id, start, dur); if (r.ok) dispatch({ type: 'replace', snapshot: r.snapshot }); };
  return (
    <li className="lf-mw1b-el" data-selected={selected || undefined} data-testid="element-row">
      <div className="lf-row" style={{ gap: 8 }}>
        <button type="button" className="lf-mw1b-el__pick" aria-pressed={selected} onClick={() => select({ kind: 'clip', id: c.id, trackId: track.id })}>
          <span className="lf-mle-scn-assets__thumb" aria-hidden>{url ? <img src={url} alt="" /> : c.assetId ? <ImageIcon size={16} /> : c.shape === 'ellipse' ? <Circle size={16} /> : <Square size={16} />}</span>
          <b className="lf-clamp1">{name}</b>
        </button>
        <IconButton size="sm" variant="ghost" icon={<Trash2 size={14} />} aria-label={t('Remove {name}', { name })} onClick={() => { const r = removeElement(s, c.id); if (r.ok) dispatch({ type: 'replace', snapshot: r.snapshot }); }} data-testid="element-remove" />
      </div>
      <div className="lf-mle-scn-row"><label htmlFor={id('pos')}>{t('Position')}</label>
        <NativeSelect id={id('pos')} value={pos} onChange={(e) => patch({ box: elementBox(a, e.currentTarget.value as ElementPosition, size) })} data-testid="element-position">
          {ELEMENT_POSITIONS.map((p) => <option key={p} value={p}>{t(POSITION_NAME[p])}</option>)}
        </NativeSelect>
      </div>
      <div className="lf-mle-scn-row"><label htmlFor={id('size')}>{t('Size')}</label>
        <input id={id('size')} type="range" min={Math.round(ELEMENT_CONFIG.minSize * 100)} max={Math.round(ELEMENT_CONFIG.maxSize * 100)} step={1} value={Math.round(size * 100)}
          aria-valuetext={`${Math.round(size * 100)}%`} onChange={(e) => patch({ box: elementBox(a, pos, Number(e.currentTarget.value) / 100) }, `el-size:${c.id}:${a}`)} data-testid="element-size" />
      </div>
      {a !== s.aspect && hasAspectBox(c, a) && (
        <div><Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} onClick={() => dispatch({ type: 'set-aspect-box', clipId: c.id, aspect: a, box: null })} data-testid="element-reset-shape">{t('Reset for this shape')}</Button></div>
      )}
      <div className="lf-mle-scn-row"><label htmlFor={id('rot')}>{t('Rotation')}</label>
        <span className="lf-row" style={{ gap: 6 }}>
          <NumberField id={id('rot')} value={c.rotationDeg ?? 0} min={DIRECT_CONFIG.rotation.min} max={DIRECT_CONFIG.rotation.max} unit="°" testId="element-rotation" onCommit={(n) => { patch({ rotationDeg: n === 0 ? undefined : n }, `el-rot:${c.id}`); }} />
          <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!c.rotationDeg} onClick={() => patch({ rotationDeg: undefined })} data-testid="element-rotation-reset">{t('Reset')}</Button>
        </span>
      </div>
      <div className="lf-mle-scn-row"><label htmlFor={id('op')}>{t('Opacity')}</label>
        <input id={id('op')} type="range" min={0} max={100} step={5} value={Math.round(c.opacity * 100)} aria-valuetext={`${Math.round(c.opacity * 100)}%`}
          onChange={(e) => patch({ opacity: Number(e.currentTarget.value) / 100 }, `el-op:${c.id}`)} data-testid="element-opacity" />
      </div>
      {fadeSel('fadeInFrames', t('Fade in'))}
      {fadeSel('fadeOutFrames', t('Fade out'))}
      <div className="lf-mle-scn-row"><span>{t('Shows')}</span>
        <span className="lf-row" style={{ gap: 4 }}>
          <Button size="sm" variant={whole ? 'soft' : 'ghost'} aria-pressed={whole} onClick={() => timing(0, s.durationFrames)}>{t('Whole video')}</Button>
          {sceneSpan && <Button size="sm" variant={!whole && c.startFrame === sceneSpan.start && c.durationFrames === sceneSpan.dur ? 'soft' : 'ghost'} onClick={() => timing(sceneSpan.start, sceneSpan.dur)}>{t('This scene')}</Button>}
        </span>
      </div>
      {outside && (
        <p className="lf-caption lf-mw1b-warn" role="note"><TriangleAlert size={14} aria-hidden />{t('Outside the safe zone. Some apps may cover it.')}
          <Button size="sm" variant="ghost" onClick={() => patch({ box: fitInSafeZone(a, box) })}>{t('Move inside')}</Button></p>
      )}
    </li>
  );
}
