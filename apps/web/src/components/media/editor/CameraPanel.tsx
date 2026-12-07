// Camera 패널 (D4 MLE02 · 휴대폰 시트): 프리셋 · 재생 헤드의 자세(위치 · 바라보는 점 · 시야각 · easing) · 안전 프레이밍 · 키프레임 목록.
// 모든 편집은 update-scene 한 번(되돌리기 한 단계) — 프리셋 경로를 손대면 그 자리에서 키프레임으로 굳힌다 (media-scene/motion-edit). 미리보기는 같은 evaluate()로 따라온다
import { ChevronLeft, ChevronRight, Diamond, Plus, Scan, Trash2, TriangleAlert } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { Button, Chip, IconButton, Input, NativeSelect, Tooltip } from 'ultima-ds';
import {
  CAMERA_AIMS, CAMERA_PRESETS, EASINGS, MOTION_EDIT_CONFIG, addCameraKeyframe, adjacentKeyframe, aimOf, aimPoint, cameraPoseAt, editableCameraKeyframes, fitPose,
  moveCameraKeyframe, parseStudPosition, poseFraming, positionInStuds, removeCameraKeyframe, setCameraKeyframe, sortedScenes,
  type CameraAim, type CameraPose, type CameraPreset, type CameraTrack, type Easing, type MotionResult,
} from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import { setFrontSide } from '@api/lib/media-quick';
import { FrontPicker } from '../FrontPicker';
import { EASING_LABEL, NumberField, PRESET_LABEL, clockTenths, currentScene, useMotionReport } from './motion-ui';
import type { EditorPanelProps } from './panels';
import '@/styles/media-editor-camera.css';

const AIM_LABEL: Record<CameraAim, string> = { centre: 'Model centre', top: 'Top of the model', base: 'Base of the model' };

/** 키프레임 이름: 처음 Start · 끝 End · 셋이면 가운데 Middle · 나머지는 번호 */
export function keyframeName(i: number, n: number): string {
  if (i === 0) return 'Start';
  if (i === n - 1) return 'End';
  return n === 3 ? 'Middle' : 'Keyframe {n}';
}

/** 모델의 앞 (영상 연출 3.1-3 — Quick Create와 같은 것): 프로젝트 전체 값. 고르면 재생 헤드를 첫 3D 장면의 처음으로 */
function FrontSection({ snapshot: s, dispatch, seek, edited }: Pick<EditorPanelProps, 'snapshot' | 'dispatch' | 'seek'> & { edited: boolean }) {
  const t = useT(); const first = sortedScenes(s.scenes).find((x) => x.kind === 'model');
  if (!first) return null;
  return (
    <section className="lf-mle-cam__sec" aria-labelledby="cam-front">
      <h3 id="cam-front" className="lf-mle-cam__h">{t('Which side is the front?')}</h3>
      <FrontPicker snapshot={s} labelledBy="cam-front" className="lf-mle-cam__chips" onPick={(side) => {
        const r = setFrontSide(s, side);
        if (r.ok && dispatch({ type: 'replace', snapshot: r.snapshot }).ok) seek(first.startFrame);
      }} />
      <p className="lf-caption">{edited ? t('This scene has edited keyframes, so its camera stays as it is.') : t('The video opens on this side, seen at an angle.')}</p>
    </section>
  );
}

export function CameraPanel({ snapshot: s, dispatch, selection, frame, seek, modelBounds, compact }: EditorPanelProps) {
  const t = useT(); const report = useMotionReport();
  const sc = currentScene(s, selection, frame);
  const n = sortedScenes(s.scenes).indexOf(sc) + 1;
  if (sc.kind !== 'model') return (
    <div className="lf-mle-cam" data-testid="panel-camera" data-compact={compact || undefined}>
      <p className="lf-caption lf-mle-cam__note">{t('Scene {n} is a photo scene. Photos get a gentle zoom instead of a camera move.', { n })}</p>
      <FrontSection snapshot={s} dispatch={dispatch} seek={seek} edited={false} />
    </div>
  );
  const local = Math.max(0, Math.min(sc.durationFrames - 1, frame - sc.startFrame));
  const keys = editableCameraKeyframes(s, sc, modelBounds);
  const at = keys.findIndex((k) => k.frame === local);
  const pose = cameraPoseAt(s, sc, local, modelBounds);
  const framing = poseFraming(pose, modelBounds, s.aspect);
  const aim = aimOf(pose.target, modelBounds);
  const easing = at >= 0 ? keys[at]!.easing : (keys.filter((k) => k.frame <= local).pop() ?? keys[0])?.easing ?? sc.cameraTrack.options.easing;
  const time = (f: number) => clockTenths(sc.startFrame + f, s.fps);
  const id = (k: string) => `cam-${k}`;
  const edited = sc.cameraTrack.keyframes.length > 0;

  const put = (r: MotionResult<CameraTrack>, o: { message?: string; vars?: Record<string, number> } = {}): boolean => {
    if (!r.ok) { report(r, o.message, o.vars); return false; }
    const out = dispatch({ type: 'update-scene', sceneId: sc.id, patch: { cameraTrack: r.value } });
    // 거절(out.ok = false)은 편집기가 감싼 dispatch가 알린다
    return out.ok;
  };
  const setPose = (patch: Partial<CameraPose>) => put(setCameraKeyframe(s, sc.id, local, { pose: patch }, modelBounds));
  const choosePreset = (p: CameraPreset) => {
    if (sc.cameraTrack.preset === p && !edited) return;
    put({ ok: true, value: { preset: p, options: sc.cameraTrack.options, keyframes: [] } });
  };
  const jump = (dir: -1 | 1) => { const f = adjacentKeyframe(keys, local, dir); if (f !== null) seek(sc.startFrame + f); };
  /** 목록에서 Alt+←/→: 키프레임 옮기기 (Shift = 1초) — 재생 헤드도 따라간다 */
  const onKeyRow = (e: KeyboardEvent, i: number) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); e.stopPropagation();
    const d = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? s.fps : 1);
    const r = moveCameraKeyframe(s, sc.id, i, keys[i]!.frame + d, modelBounds);
    if (r.ok && r.frame !== keys[i]!.frame && put(r)) seek(sc.startFrame + r.frame!);
  };
  const studs = positionInStuds(pose, modelBounds).map((v) => v.toFixed(1)).join(', ');

  return (
    <div className="lf-mle-cam" data-testid="panel-camera" data-compact={compact || undefined}>
      <p className="lf-caption" data-testid="camera-where">
        {at >= 0 ? t('Scene {n} · keyframe {i} of {count}', { n, i: at + 1, count: keys.length }) : t('Scene {n} · {count} keyframes', { n, count: keys.length })}
      </p>

      <FrontSection snapshot={s} dispatch={dispatch} seek={seek} edited={edited} />

      <section className="lf-mle-cam__sec" aria-labelledby={id('preset')}>
        <h3 id={id('preset')} className="lf-mle-cam__h">{t('Preset')}</h3>
        <div className="lf-mle-cam__chips" role="group" aria-labelledby={id('preset')}>
          {CAMERA_PRESETS.map((p) => <Chip key={p} selected={sc.cameraTrack.preset === p} onClick={() => choosePreset(p)}>{t(PRESET_LABEL[p])}</Chip>)}
        </div>
        <p className="lf-caption">{edited ? t('Keyframes edited. Pick a preset to start over from a safe frame.') : t('Starts from a safe frame around the whole model.')}</p>
      </section>

      <section className="lf-mle-cam__sec" aria-labelledby={id('pose')}>
        <h3 id={id('pose')} className="lf-mle-cam__h">{t('Pose at {time}', { time: time(local) })}</h3>
        <div className="lf-mle-cam__rows">
          <label htmlFor={id('pos')}>{t('Position')}</label>
          <Input key={`${local}:${studs}`} id={id('pos')} defaultValue={studs} size={compact ? 'lg' : 'md'} aria-describedby={id('pos-help')} data-testid="camera-position"
            onBlur={(e) => { const el = e.currentTarget; if (el.value === studs) return; const p = parseStudPosition(el.value, modelBounds); if (!p || !setPose({ position: p })) el.value = studs; }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
          <span id={id('pos-help')} className="lf-caption lf-mle-cam__help">{t('Studs from the model centre: across, up, towards you.')}</span>
          <label htmlFor={id('aim')}>{t('Target')}</label>
          <NativeSelect id={id('aim')} value={aim} size={compact ? 'lg' : 'md'} onChange={(e) => setPose({ target: aimPoint(modelBounds, e.currentTarget.value as CameraAim) })}>
            {CAMERA_AIMS.map((a) => <option key={a} value={a}>{t(AIM_LABEL[a])}</option>)}
            {aim === 'custom' && <option value="custom" disabled>{t('Custom point')}</option>}
          </NativeSelect>
          <label htmlFor={id('fov')}>{t('Field of view')}</label>
          <NumberField id={id('fov')} value={Math.round(pose.fov)} min={MOTION_EDIT_CONFIG.fov.min} max={MOTION_EDIT_CONFIG.fov.max} suffix="°" compact={compact}
            onCommit={(v) => put(setCameraKeyframe(s, sc.id, local, { pose: { fov: v } }, modelBounds), { message: 'Field of view is {min}° to {max}°.', vars: MOTION_EDIT_CONFIG.fov })} />
          <label htmlFor={id('ease')}>{t('Easing')}</label>
          <NativeSelect id={id('ease')} value={easing} size={compact ? 'lg' : 'md'} aria-describedby={id('ease-help')}
            onChange={(e) => put(setCameraKeyframe(s, sc.id, local, { easing: e.currentTarget.value as Easing }, modelBounds))}>
            {EASINGS.map((k) => <option key={k} value={k}>{t(EASING_LABEL[k])}</option>)}
          </NativeSelect>
          <span id={id('ease-help')} className="lf-caption lf-mle-cam__help">{t('How the camera moves from this keyframe to the next.')}</span>
        </div>
        {at < 0 && <p className="lf-caption">{t('Changing the pose here adds a keyframe at the playhead.')}</p>}
        {!framing.inView && (
          <div className="lf-mle-cam__warn" role="status" data-testid="camera-framing">
            <TriangleAlert size={16} aria-hidden /><span>{t('Part of the model is outside the frame here.')}</span>
          </div>
        )}
        <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Scan size={14} />} onClick={() => setPose(fitPose(pose, modelBounds, s.aspect, sc.cameraTrack.options.margin))}>{t('Fit model')}</Button>
      </section>

      <section className="lf-mle-cam__sec" aria-labelledby={id('keys')}>
        <div className="lf-row lf-row--between">
          <h3 id={id('keys')} className="lf-mle-cam__h">{t('Keyframes')}</h3>
          <div className="lf-row" style={{ gap: 2 }}>
            <Tooltip content={t('Previous keyframe')}><IconButton size={compact ? 'lg' : 'sm'} variant="ghost" aria-label={t('Previous keyframe')} icon={<ChevronLeft size={16} />} disabled={adjacentKeyframe(keys, local, -1) === null} onClick={() => jump(-1)} /></Tooltip>
            <Tooltip content={t('Next keyframe')}><IconButton size={compact ? 'lg' : 'sm'} variant="ghost" aria-label={t('Next keyframe')} icon={<ChevronRight size={16} />} disabled={adjacentKeyframe(keys, local, 1) === null} onClick={() => jump(1)} /></Tooltip>
          </div>
        </div>
        <ol className="lf-mle-cam__keys" aria-labelledby={id('keys')} data-testid="camera-keyframes">
          {keys.map((k, i) => {
            const name = t(keyframeName(i, keys.length), { n: i + 1 });
            return (
              <li key={`${i}:${k.frame}`} className="lf-mle-cam__key" aria-current={i === at ? 'step' : undefined}>
                <button type="button" className="lf-mle-cam__keybtn" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" aria-label={t('{name} at {time}. Alt and arrow keys move it.', { name, time: time(k.frame) })}
                  onClick={() => seek(sc.startFrame + k.frame)} onKeyDown={(e) => onKeyRow(e, i)}>
                  <Diamond size={12} aria-hidden className="lf-mle-cam__diamond" /><b>{time(k.frame)}</b><span>{name}</span>
                </button>
                <IconButton size={compact ? 'lg' : 'sm'} variant="ghost" aria-label={t('Delete keyframe at {time}', { time: time(k.frame) })} icon={<Trash2 size={14} />} disabled={keys.length <= 1}
                  onClick={() => put(removeCameraKeyframe(s, sc.id, i, modelBounds), { message: 'A camera needs at least one keyframe.' })} />
              </li>
            );
          })}
        </ol>
        <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Plus size={14} />} disabled={at >= 0} data-testid="camera-add-keyframe"
          onClick={() => put(addCameraKeyframe(s, sc.id, local, modelBounds))}>{t('Add keyframe at playhead')}</Button>
      </section>
    </div>
  );
}
