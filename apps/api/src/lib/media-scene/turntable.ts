// 턴테이블 (조립 미리보기 · 설명서 홍보): 모델 장면의 카메라가 컷마다 새로 시작하지 않고, 영상 한 편 동안 모델 둘레를 같은 빠르기로 도는 하나의 회전.
// 예전에는 장면마다 따로 도는 orbit(ease-in-out 구간 + 컷에서 영웅 각도로 되돌아감 + 밀기만 하는 장면은 멈춤)이라 컷마다 각도가 튀고 서고 다시 출발했다.
// 지금은 방위각이 영상 프레임 번호의 일차식 — 장면 k는 그 시간 구간만큼을 그대로 돈다 (이징 linear). 평가 · 내보내기는 평소 orbit 그대로, 카메라 거리만 이어진 장면 전체의 방위 범위에서
// 한 번 정한다 (turntableRange → camera.ts turntableDistance). 값은 만들 때 장면마다 굳힌다 (yawOffsetDeg + turnDeg) — 스타일을 바꾼 뒤에는 rechainTurntable이 같은 식으로 다시 맞춘다
import { DIRECTION_CONFIG } from '../media-direction-config';
import { heroAzimuth } from './direction';
import type { CameraPresetOptions, ProjectSnapshot, Scene } from './schema';

const T = DIRECTION_CONFIG.turntable;
/** 장면 시간 구간 (프레임 — 영상 전체 기준) */
export type TurntableSpan = { startFrame: number; durationFrames: number };

/**
 * 영상 전체(totalFrames)를 도는 턴테이블에서 이 구간의 orbit 옵션. 영웅 각도가 영상 가운데에 오도록 시작 방위각을 정한다 (처음 = 영웅 − 절반, 끝 = 영웅 + 절반).
 * 방위각이 프레임 번호의 일차식이라 컷을 건너는 한 프레임도 다른 프레임과 같은 각도(초당 각도 ÷ fps)만 돈다. sign = 도는 쪽 (+1 = 예전 orbit의 sweep +1과 같은 쪽)
 */
export function turntableOptions(span: TurntableSpan, totalFrames: number, fps: number, sign: 1 | -1 = 1): Pick<CameraPresetOptions, 'turnDeg' | 'yawOffsetDeg' | 'easing' | 'elevationDeg' | 'turntable'> {
  const w = sign * T.degPerSecond;
  // 장면의 첫 프레임에서 마지막 프레임까지는 durationFrames − 1칸 — 다음 장면의 첫 프레임이 그 다음 한 칸이라 컷을 건너는 한 칸도 같은 각도다 (방위각 = 영상 프레임 번호의 일차식)
  return { turnDeg: (w * Math.max(0, span.durationFrames - 1)) / fps, yawOffsetDeg: (w * (span.startFrame - totalFrames / 2)) / fps, easing: 'linear', elevationDeg: T.elevationDeg, turntable: true };
}

/** 턴테이블로 이어진 장면인지: 표시가 있고, 키프레임으로 굳히지 않았고, 사람이 카메라 경로를 얹지 않은 orbit */
export const chained = (sc: Scene) => sc.kind === 'model' && sc.cameraTrack.preset === 'orbit' && !!sc.cameraTrack.options.turntable && !sc.cameraTrack.keyframes.length && !sc.cameraTrack.options.path;

/**
 * 스타일 · 길이를 바꾼 뒤 이어진 값을 다시 맞춘다: 초당 각도를 from → to로 바꾸고, 턴테이블 장면의 turnDeg = 초당 각도 × (장면 길이 − 1프레임),
 * yawOffsetDeg = 첫 이어진 장면의 시작 방위각 + 그 장면 시작부터 흘러간 시간 × 초당 각도. 시작 방위각은 스타일을 바꿀 때는 같은 비율로 (영웅 각도가 가운데에 남는다),
 * centerFrames(영상 전체 길이 — 길이를 바꿀 때)를 주면 영웅 각도가 다시 가운데에 오게 새로 정한다. 이어진 장면이 없으면 같은 목록.
 * 사람이 손댄 장면(경로 · 키프레임 · 표시 없음)은 건드리지 않는다
 */
export function rechainTurntable(scenes: readonly Scene[], fps: number, speed: { from: number; to: number; centerFrames?: number }): Scene[] {
  const list = scenes.filter(chained).sort((a, b) => a.startFrame - b.startFrame);
  if (!list.length) return [...scenes];
  const first = list[0]!;
  const base = speed.centerFrames !== undefined ? (speed.to * (first.startFrame - speed.centerFrames / 2)) / fps : (first.cameraTrack.options.yawOffsetDeg ?? 0) * (speed.from ? speed.to / speed.from : 1);
  const fixed = new Map(list.map((sc): [string, Scene] => {
    const options = { ...sc.cameraTrack.options, turnDeg: (speed.to * Math.max(0, sc.durationFrames - 1)) / fps, yawOffsetDeg: base + (speed.to * (sc.startFrame - first.startFrame)) / fps, easing: 'linear' as const };
    return [sc.id, { ...sc, cameraTrack: { ...sc.cameraTrack, options } }];
  }));
  return scenes.map((sc) => fixed.get(sc.id) ?? sc);
}

/** 이어진 첫 장면의 지금 초당 각도 (부호 = 도는 쪽) — 스타일이 바꾸기 전의 값. 이어진 장면이 없으면 null */
export function turntableSpeedOf(scenes: readonly Scene[], fps: number): number | null {
  const first = scenes.filter(chained).sort((a, b) => a.startFrame - b.startFrame)[0];
  return first && first.durationFrames > 1 ? (first.cameraTrack.options.turnDeg * fps) / (first.durationFrames - 1) : null;
}

/**
 * 이 장면과 이어진 턴테이블 전체가 도는 방위각 범위 (도 — 정면 기준 절대값, 처음 ~ 끝). 카메라 거리를 이 범위에서 방위각만의 함수로 정할 때 쓴다 (camera.ts turntableDistance · fittedKeyframes):
 * 모델이 돌며 넓어졌다 좁아져도 카메라가 가능한 한 앞뒤로 움직이지 않고, 이어진 장면이 같은 방위에서 같은 거리라 컷에서 크기가 튀지 않는다
 */
export function turntableRange(s: Pick<ProjectSnapshot, 'direction' | 'scenes'>, scene: Scene): { fromDeg: number; toDeg: number } {
  const hero = heroAzimuth(s);
  const ends = [scene, ...s.scenes.filter((x) => x.id !== scene.id && chained(x))].flatMap((x) => { const a = hero + (x.cameraTrack.options.yawOffsetDeg ?? 0); return [a, a + x.cameraTrack.options.turnDeg]; });
  return { fromDeg: Math.min(...ends), toDeg: Math.max(...ends) };
}
