// 카메라 시작 · 끝 지점 (Template — 장면 줄 바로 아래 · 폰은 미리보기 아래): 후크 · 등장 같은 3D 장면을 고르면 "카메라 시작" · "카메라 끝".
// 미리보기를 돌려 원하는 모습으로 만든 뒤 시작 또는 끝으로 정한다 → 그 장면의 카메라가 시작에서 끝까지 한 번에 부드럽게 간다. 정한 값은 "가 보기"로 다시 보고 "자동"으로 되돌린다.
// 저장은 카메라 키프레임 둘 (media-scene/camera-ends) — 되돌리기 한 단계 · 저장 · 내보내기가 같다. 폰 레이아웃은 media-camera-ends.css
import { Camera, Crosshair, Flag, RotateCcw, Video } from 'lucide-react';
import { Button, IconButton, Slider, Tooltip } from 'ultima-ds';
import { cameraEndFrame, cameraEndsEligible, cameraEndsSet, cameraPoseAt, editPoseAt, setSceneCameraEnd, sortedScenes, type CameraEndSide } from '@api/lib/media-scene';
import { sceneName } from '@/lib/media/scene-name';
import type { Shell } from './useShell';
import '@/styles/media-camera-ends.css';

const SIDES: readonly [CameraEndSide, string][] = [['start', 'Camera start'], ['end', 'Camera end']];

export function CameraEnds({ sh, compact }: { sh: Shell; compact?: boolean }) {
  const { t, s, play, camEdit, edit } = sh; const bounds = sh.modelInfo?.bounds ?? null;
  const scenes = sortedScenes(s.scenes);
  const sc = scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[scenes.length - 1];
  if (!sc || sh.image || !bounds || !cameraEndsEligible(sc)) return null;
  const set = cameraEndsSet(sc); const size = compact ? 'lg' : 'md';
  const where = (side: CameraEndSide) => sc.startFrame + cameraEndFrame(sc, side);
  /** 지금 미리보기에 보이는 모습: 카메라 편집 중이면 그 자세, 아니면 재생 헤드의 카메라 */
  const take = (side: CameraEndSide) => {
    play.pause();
    const local = Math.max(0, Math.min(sc.durationFrames - 1, play.frame - sc.startFrame));
    const pose = editPoseAt(s, camEdit, bounds, play.frame, false) ?? cameraPoseAt(s, sc, local, bounds);
    edit((x) => setSceneCameraEnd(x, sc.id, side, pose, bounds));
    if (camEdit) sh.openCamera(null);
    play.seek(where(side));
  };
  const go = (side: CameraEndSide) => { play.pause(); play.seek(where(side)); };
  const auto = (side: CameraEndSide) => { play.pause(); edit((x) => setSceneCameraEnd(x, sc.id, side, null, bounds)); play.seek(where(side)); };
  const last = Math.max(1, sc.durationFrames - 1);
  const local = Math.max(0, Math.min(last, play.frame - sc.startFrame));
  const seconds = (f: number) => `${(f / s.fps).toFixed(1)}s`;
  const point = ([side, label]: readonly [CameraEndSide, string]) => (
    <div className="lf-ced__point" data-side={side} data-state={set[side] ? 'set' : 'auto'} data-testid={`camera-end-${side}`}>
      <Tooltip content={t('Go there')}>
        <Button className="lf-ced__go" size={size} variant="ghost" leadingIcon={side === 'start' ? <Flag size={14} /> : <Crosshair size={14} />} data-testid={`camera-end-${side}-go`} onClick={() => go(side)}>
          <span className="lf-ced__name">{t(label)}</span>
          <span className="lf-ced__tag" data-testid={`camera-end-${side}-state`}>{set[side] ? t('Set by you') : t('Auto')}</span>
        </Button>
      </Tooltip>
      <span className="lf-ced__acts">
        {compact
          ? <IconButton size={size} variant="secondary" icon={<Camera size={18} />} aria-label={`${t(label)} · ${t('Use this view')}`} data-testid={`camera-end-${side}-set`} onClick={() => take(side)} />
          : <Button className="lf-ced__set" size={size} variant={set[side] ? 'secondary' : 'soft'} leadingIcon={<Camera size={14} />} aria-label={`${t(label)} · ${t('Use this view')}`} data-testid={`camera-end-${side}-set`} onClick={() => take(side)}>{t('Use this view')}</Button>}
        <Tooltip content={t('Back to auto')}>
          <IconButton size={size} icon={<RotateCcw size={16} />} aria-label={`${t(label)} · ${t('Back to auto')}`} disabled={!set[side]} data-testid={`camera-end-${side}-auto`} onClick={() => auto(side)} />
        </Tooltip>
      </span>
    </div>
  );
  return (
    <section className="lf-ced" aria-labelledby="ced-h" data-compact={compact || undefined} data-testid="camera-ends">
      <div className="lf-ced__head">
        <h3 id="ced-h" className="lf-ced__h"><Video size={16} aria-hidden />{t('Camera start and end')}<span className="lf-ced__scene">{sceneName(t, sc)}</span></h3>
        {!set.start && !set.end && <p className="lf-caption">{t('Turn the preview, then set the start and the end.')}</p>}
      </div>
      <div className="lf-ced__path">
        {point(SIDES[0]!)}
        <div className="lf-ced__track">
          <Slider min={0} max={last} step={1} value={local} aria-label={t('Position in this scene')} format={seconds} onChange={(v) => { play.pause(); play.seek(sc.startFrame + v); }} />
          <span className="lf-ced__time lf-caption">{seconds(local)} / {seconds(last)}</span>
        </div>
        {point(SIDES[1]!)}
      </div>
    </section>
  );
}
