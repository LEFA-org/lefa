// Quick Create 스토리보드 (D4 MLQ01 오른쪽 아래 · MLM02 "Scenes" 시트, IA 4.4): 장면 카드(그림 · 이름 · 길이 · 종류) · 순서(끌기 + 위/아래 단추) ·
// 장면 더하기 · 복제 · 지우기 · 길이, 고른 장면의 기본 설정(이름 · 보이는 것 · 카메라 프리셋 또는 사진 움직임). 편집은 media-quick 동작 —
// 되돌리기 한 단계 · 자동 저장. 글자 · 음원은 장면을 따라 옮겨진다 (지우지 않는다). 휴대폰 시트 안에서는 모든 단추가 44px
import { ArrowDown, ArrowUp, Box as BoxIcon, Copy, GripVertical, Image as ImageIcon, Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type RefObject } from 'react';
import { Button, IconButton, Input, NativeSelect } from '@/ui';
import { PRESET_LABEL } from '@/components/media/editor/motion-ui';
import { useT, type T } from '@/lib/i18n';
import {
  addQuickScene, duplicateQuickScene, maxSceneSeconds, minSceneSeconds, removeQuickScene, renameQuickScene, sceneMotionOf, sceneSeconds, setQuickSceneLength, setSceneCamera,
  setSceneMotion, setSceneSource, type SceneMotion,
} from '@api/lib/media-quick';
import { CAMERA_PRESETS, SCENE_LIMITS, moveScene, sortedScenes, type CameraPreset, type OpResult, type ProjectSnapshot, type Scene } from '@api/lib/media-scene';
import type { PreviewHandle, QuickFile } from './QuickPreview';
import { timecode } from './QuickPreview';
import '@/styles/media-w1c.css';
import { sceneName } from '@/lib/media/scene-name';

const MOTION_LABEL: Record<SceneMotion, string> = { 'zoom-in': 'Slow zoom in', 'zoom-out': 'Slow zoom out', still: 'Still' };
type Edit = (op: (x: ProjectSnapshot) => OpResult, key?: string) => void;

export function Storyboard({ s, edit, preview, files, cover, compact }: {
  s: ProjectSnapshot; edit: Edit; preview: RefObject<PreviewHandle | null>; files: Record<string, QuickFile>; cover: string | null; compact?: boolean;
}) {
  const t = useT();
  const scenes = sortedScenes(s.scenes);
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const openScene = scenes.find((x) => x.id === open) ?? null;
  // 지운 장면 · 되돌린 장면이면 닫는다
  useEffect(() => { if (open && !openScene) setOpen(null); }, [open, openScene]);

  const thumb = (sc: Scene) => {
    const f = sc.kind === 'media' ? files[sc.assetRefs[0] ?? ''] : undefined;
    // 영상 장면은 첫 화면 그림(포스터)으로
    const url = sc.kind === 'media' ? (f?.kind === 'video' ? f.poster : f?.url) : cover;
    return url ? <img src={url} alt="" loading="lazy" /> : sc.kind === 'model' ? <BoxIcon size={18} aria-hidden /> : <ImageIcon size={18} aria-hidden />;
  };
  const kindName = (sc: Scene) => (sc.kind === 'model' ? t('3D') : files[sc.assetRefs[0] ?? '']?.kind === 'video' ? t('Video') : t('Photo'));
  const add = () => {
    let id: string | undefined;
    edit((x) => { const r = addQuickScene(x, open ?? undefined); id = r.ok ? r.sceneId : undefined; return r; });
    if (id) setOpen(id);
  };

  return (
    <div className="lf-w1c-story" data-compact={compact || undefined}>
      <ol className="lf-mq-story" aria-label={t('Storyboard')}>
        {scenes.map((sc, i) => (
          <li key={sc.id} data-open={open === sc.id || undefined} data-drop={drag && drag !== sc.id ? true : undefined}
            draggable={!compact && open !== sc.id} onDragStart={(e) => { setDrag(sc.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', sc.id); }}
            onDragEnd={() => setDrag(null)} onDragOver={(e) => { if (drag && drag !== sc.id) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); const from = drag; setDrag(null); if (from && from !== sc.id) edit((x) => moveScene(x, from, i)); }}>
            {!compact && <span className="lf-w1c-story__grip" aria-hidden><GripVertical size={16} /></span>}
            <span className="lf-w1c-story__thumb" aria-hidden>{thumb(sc)}</span>
            <button type="button" className="lf-mq-story__scene" aria-expanded={open === sc.id} aria-controls={open === sc.id ? `w1c-scene-${sc.id}` : undefined}
              onClick={() => { preview.current?.seek(sc.startFrame); setOpen(open === sc.id ? null : sc.id); }}>
              <b>{i + 1}. {sceneName(t, sc)}</b><span className="lf-caption">{timecode(sc.durationFrames, s.fps)} · {kindName(sc)}</span>
            </button>
            <span className="lf-mq-story__move">
              <IconButton size="sm" variant="ghost" aria-label={t('Move {name} earlier', { name: sceneName(t, sc) })} icon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => edit((x) => moveScene(x, sc.id, i - 1))} />
              <IconButton size="sm" variant="ghost" aria-label={t('Move {name} later', { name: sceneName(t, sc) })} icon={<ArrowDown size={16} />} disabled={i === scenes.length - 1} onClick={() => edit((x) => moveScene(x, sc.id, i + 1))} />
            </span>
            {open === sc.id && <SceneSettings t={t} s={s} sc={sc} edit={edit} files={files} count={scenes.length} onRemoved={() => setOpen(null)} />}
          </li>
        ))}
      </ol>
      <Button variant="secondary" size={compact ? 'md' : 'sm'} leadingIcon={<Plus size={16} />} disabled={scenes.length >= SCENE_LIMITS.maxScenes} onClick={add}>
        {open ? t('Add a scene after this one') : t('Add scene')}
      </Button>
    </div>
  );
}

function SceneSettings({ t, s, sc, edit, files, count, onRemoved }: {
  t: T; s: ProjectSnapshot; sc: Scene; edit: Edit; files: Record<string, QuickFile>; count: number; onRemoved: () => void;
}) {
  const id = useId();
  const sec = sceneSeconds(s, sc); const min = minSceneSeconds(s); const max = maxSceneSeconds(s, sc);
  const [len, setLen] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const commitLen = () => { if (len === null) return; const v = Number(len.replace(',', '.')); setLen(null); if (Number.isFinite(v) && v !== sec) edit((x) => setQuickSceneLength(x, sc.id, v)); };
  // 보여 줄 수 있는 것: 모델 · 사진 · 영상 (프로젝트에 있는 것만)
  const sources = s.assets.filter((a) => a.kind !== 'audio');
  const sourceName = (aid: string, kind: string) => files[aid]?.name || (kind === 'model' ? t('3D model') : kind === 'video' ? t('Video') : t('Photo'));
  return (
    <div className="lf-w1c-scene" id={`w1c-scene-${sc.id}`} role="group" aria-label={t('Settings for {name}', { name: sceneName(t, sc) })}>
      <label className="lf-w1c-scene__field" htmlFor={`${id}-name`}><span>{t('Scene name')}</span>
        <Input id={`${id}-name`} value={name ?? sceneName(t, sc)} maxLength={60} size="md" onChange={(e) => setName(e.currentTarget.value)}
          onBlur={() => { if (name !== null) { const v = name; setName(null); edit((x) => renameQuickScene(x, sc.id, v)); } }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      </label>
      <div className="lf-w1c-scene__field"><span id={`${id}-len-l`}>{t('Scene length')}</span>
        <span className="lf-w1c-scene__len" role="group" aria-labelledby={`${id}-len-l`}>
          <IconButton variant="secondary" aria-label={t('Shorter')} icon={<Minus size={16} />} disabled={sec <= min} onClick={() => edit((x) => setQuickSceneLength(x, sc.id, Math.max(min, sec - 0.5)), `scene-len:${sc.id}`)} />
          <Input id={`${id}-len`} type="text" inputMode="decimal" aria-label={t('Seconds')} value={len ?? String(sec)} size="md"
            onChange={(e) => setLen(e.currentTarget.value)} onBlur={commitLen} onKeyDown={(e) => { if (e.key === 'Enter') commitLen(); }} />
          <span className="lf-caption" aria-hidden>{t('seconds')}</span>
          <IconButton variant="secondary" aria-label={t('Longer')} icon={<Plus size={16} />} disabled={sec + 0.5 > max} onClick={() => edit((x) => setQuickSceneLength(x, sc.id, sec + 0.5), `scene-len:${sc.id}`)} />
        </span>
        <span className="lf-caption">{t('From {min} to {max} seconds. The whole video gets longer or shorter with it.', { min, max })}</span>
      </div>
      {sources.length > 1 && (
        <label className="lf-w1c-scene__field" htmlFor={`${id}-src`}><span>{t('Shows')}</span>
          <NativeSelect id={`${id}-src`} value={sc.assetRefs[0] ?? ''} onChange={(e) => { const v = e.currentTarget.value; edit((x) => setSceneSource(x, sc.id, v)); }}>
            {!sc.assetRefs[0] && <option value="">{t('Nothing yet')}</option>}
            {sources.map((a) => <option key={a.id} value={a.id}>{sourceName(a.id, a.kind)}</option>)}
          </NativeSelect>
        </label>
      )}
      {sc.kind === 'model' ? (
        <label className="lf-w1c-scene__field" htmlFor={`${id}-cam`}><span>{t('Camera')}</span>
          <NativeSelect id={`${id}-cam`} value={sc.cameraTrack.keyframes.length ? '' : sc.cameraTrack.preset ?? ''} onChange={(e) => { const v = e.currentTarget.value as CameraPreset; if (v) edit((x) => setSceneCamera(x, sc.id, v)); }}>
            {(sc.cameraTrack.keyframes.length > 0 || !sc.cameraTrack.preset) && <option value="">{t('Your own keyframes')}</option>}
            {CAMERA_PRESETS.map((p) => <option key={p} value={p}>{t(PRESET_LABEL[p])}</option>)}
          </NativeSelect>
          {sc.cameraTrack.keyframes.length > 0 && <span className="lf-caption">{t('Picking a preset replaces the camera keyframes from the Advanced editor.')}</span>}
        </label>
      ) : (
        <label className="lf-w1c-scene__field" htmlFor={`${id}-mo`}><span>{t('Motion')}</span>
          <NativeSelect id={`${id}-mo`} value={sceneMotionOf(sc)} onChange={(e) => { const v = e.currentTarget.value as SceneMotion; edit((x) => setSceneMotion(x, sc.id, v)); }}>
            {(Object.keys(MOTION_LABEL) as SceneMotion[]).map((m) => <option key={m} value={m}>{t(MOTION_LABEL[m])}</option>)}
          </NativeSelect>
        </label>
      )}
      <div className="lf-w1c-scene__actions">
        <Button size="sm" variant="ghost" leadingIcon={<Copy size={16} />} disabled={count >= SCENE_LIMITS.maxScenes} onClick={() => edit((x) => duplicateQuickScene(x, sc.id))}>{t('Duplicate scene')}</Button>
        <Button size="sm" variant="ghost" leadingIcon={<Trash2 size={16} />} disabled={count <= 1} onClick={() => { edit((x) => removeQuickScene(x, sc.id)); onRemoved(); }}>{t('Delete scene')}</Button>
      </div>
      {count <= 1 && <span className="lf-caption">{t('A video needs at least one scene.')}</span>}
    </div>
  );
}
