// 카메라 시작 · 끝 지점 (조립 템플릿의 후크 · 등장 — Template 장면 줄 아래 · 폰은 미리보기 아래).
// 미리보기를 끌면 둘러보기만 하고(저장 안 함), "여기를 시작으로" · "여기를 끝으로"를 눌러야 저장된다. 아래 두 그림이 저장된 시작과 끝 — 누르면 그 자리를 보여 준다.
// 저장은 카메라 키프레임 둘 (media-scene/camera-ends) — 되돌리기 한 단계 · 저장 · 내보내기가 같다
import { ArrowRight, Play, RotateCcw, Square, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, IconButton, Tooltip } from 'ultima-ds';
import { aspectRatio, cameraEndFrame, cameraEndsScene, cameraEndsSet, cameraPoseAt, setSceneCameraEnd, sortedScenes, type CameraEndSide } from '@api/lib/media-scene';
import { useThumbs } from '@/components/media/quick/CameraView';
import { sceneName } from '@/lib/media/scene-name';
import type { Shell } from './useShell';
import '@/styles/media-camera-ends.css';

const SIDES: readonly [CameraEndSide, string, string][] = [['start', 'Camera start', 'Set as start'], ['end', 'Camera end', 'Set as end']];

export function CameraEnds({ sh, compact }: { sh: Shell; compact?: boolean }) {
  const { t, s, play, edit, look, setLook, files } = sh; const bounds = sh.modelInfo?.bounds ?? null;
  const scenes = sortedScenes(s.scenes);
  const sc = scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[scenes.length - 1];
  const show = !!sc && !sh.image && !!bounds && cameraEndsScene(s, sc);
  /** "움직임 보기"가 멈출 프레임 (장면의 끝) */
  const [until, setUntil] = useState<number | null>(null);
  useEffect(() => {
    if (until === null) return;
    if (play.frame >= until) { setUntil(null); play.seek(until); }
  }, [until, play.frame]); // eslint-disable-line react-hooks/exhaustive-deps
  const where = (side: CameraEndSide) => sc!.startFrame + cameraEndFrame(sc!, side);
  const thumbs = useThumbs(s, files, show ? SIDES.map(([side]) => ({ key: side, sceneId: sc!.id, frame: where(side), width: 160 })) : [], show && !play.playing);
  if (!show || !sc || !bounds) return null;
  const set = cameraEndsSet(sc); const size = compact ? 'lg' : 'md';
  const moving = until !== null && play.playing;
  const take = (side: CameraEndSide) => {
    play.pause(); setUntil(null);
    const local = Math.max(0, Math.min(sc.durationFrames - 1, play.frame - sc.startFrame));
    const pose = look?.sceneId === sc.id ? look.pose : cameraPoseAt(s, sc, local, bounds);
    edit((x) => setSceneCameraEnd(x, sc.id, side, pose, bounds));
    setLook(null); play.seek(where(side));
  };
  const go = (side: CameraEndSide) => { setUntil(null); setLook(null); play.seek(where(side)); };
  const auto = (side: CameraEndSide) => { setUntil(null); setLook(null); edit((x) => setSceneCameraEnd(x, sc.id, side, null, bounds)); play.seek(where(side)); };
  const preview = () => {
    if (moving) { setUntil(null); play.pause(); return; }
    setLook(null); play.seek(sc.startFrame); setUntil(where('end')); play.setPlaying(true);
  };
  const point = ([side, label]: readonly [CameraEndSide, string, string]) => (
    <div className="lf-ced__point" data-side={side} data-state={set[side] ? 'set' : 'auto'} data-testid={`camera-end-${side}`}>
      <button type="button" className="lf-ced__go" aria-current={play.frame === where(side) && !look ? 'true' : undefined} data-testid={`camera-end-${side}-go`} onClick={() => go(side)}>
        <span className="lf-ced__thumb" style={{ aspectRatio: aspectRatio(s.aspect) }}>{thumbs[side] ? <img src={thumbs[side]} alt="" /> : null}</span>
        <span className="lf-ced__text">
          <span className="lf-ced__name">{t(label)}</span>
          <span className="lf-ced__tag" data-testid={`camera-end-${side}-state`}>{set[side] ? t('Set by you') : t('Auto')}</span>
        </span>
      </button>
      {set[side] && (
        <Tooltip content={t('Back to auto')}>
          <IconButton size={size} icon={<RotateCcw size={16} />} aria-label={`${t(label)} · ${t('Back to auto')}`} data-testid={`camera-end-${side}-auto`} onClick={() => auto(side)} />
        </Tooltip>
      )}
    </div>
  );
  return (
    <section className="lf-ced" aria-labelledby="ced-h" data-compact={compact || undefined} data-testid="camera-ends">
      <div className="lf-ced__head">
        <h3 id="ced-h" className="lf-ced__h"><Video size={16} aria-hidden />{t('Camera start and end')}<span className="lf-ced__scene">{sceneName(t, sc)}</span></h3>
        <Button size={size} variant="ghost" leadingIcon={moving ? <Square size={14} /> : <Play size={14} />} data-testid="camera-ends-play" onClick={preview}>{moving ? t('Stop the move') : t('Play the move')}</Button>
      </div>
      <p className="lf-caption lf-ced__hint" role="status" data-testid="camera-ends-hint">{look ? t('Not saved yet. Set it as the start or the end.') : t('Drag the preview to look around, then set it as the start or the end.')}</p>
      <div className="lf-ced__sets">
        {SIDES.map(([side, , action]) => <Button key={side} size={size} variant={look ? 'primary' : 'secondary'} data-testid={`camera-end-${side}-set`} onClick={() => take(side)}>{t(action)}</Button>)}
      </div>
      <div className="lf-ced__path">
        {point(SIDES[0]!)}
        <ArrowRight className="lf-ced__arrow" size={16} aria-hidden />
        {point(SIDES[1]!)}
      </div>
    </section>
  );
}
