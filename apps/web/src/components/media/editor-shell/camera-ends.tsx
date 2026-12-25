// 카메라 시작 · 끝 지점 (Template — 장면 줄 바로 아래 · 폰은 미리보기 아래): 후크 · 등장 같은 3D 장면을 고르면 "카메라 시작" · "카메라 끝".
// 미리보기를 돌려 원하는 모습으로 만든 뒤 시작 또는 끝으로 정한다 → 그 장면의 카메라가 시작에서 끝까지 한 번에 부드럽게 간다. 정한 값은 "가 보기"로 다시 보고 "자동"으로 되돌린다.
// 저장은 카메라 키프레임 둘 (media-scene/camera-ends) — 되돌리기 한 단계 · 저장 · 내보내기가 같다. 폰 레이아웃은 media-camera-ends.css
import { Crosshair, Flag, RotateCcw, Video } from 'lucide-react';
import { Button } from 'ultima-ds';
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
  return (
    <section className="lf-ced" aria-labelledby="ced-h" data-compact={compact || undefined} data-testid="camera-ends">
      <div className="lf-ced__head">
        <h3 id="ced-h" className="lf-ced__h"><Video size={16} aria-hidden />{t('Camera start and end')}<span className="lf-ced__scene">{sceneName(t, sc)}</span></h3>
        <p className="lf-caption">{t('Turn the preview to the look you want, then set it as the start or the end. The camera moves from the start to the end in one smooth move.')}</p>
      </div>
      <ul className="lf-ced__rows">
        {SIDES.map(([side, label]) => (
          <li key={side} className="lf-ced__row" data-side={side} data-state={set[side] ? 'set' : 'auto'} data-testid={`camera-end-${side}`}>
            <span className="lf-ced__name">{side === 'start' ? <Flag size={14} aria-hidden /> : <Crosshair size={14} aria-hidden />}<b>{t(label)}</b>
              <span className="lf-ced__tag" data-testid={`camera-end-${side}-state`}>{set[side] ? t('Set by you') : t('Auto')}</span></span>
            <span className="lf-ced__btns">
              <Button size={size} variant={set[side] ? 'secondary' : 'soft'} data-testid={`camera-end-${side}-set`} onClick={() => take(side)}>{set[side] ? t('Set again from preview') : t('Set from preview')}</Button>
              <Button size={size} variant="ghost" data-testid={`camera-end-${side}-go`} onClick={() => go(side)}>{t('Go there')}</Button>
              <Button size={size} variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!set[side]} data-testid={`camera-end-${side}-auto`} onClick={() => auto(side)}>{t('Back to auto')}</Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
