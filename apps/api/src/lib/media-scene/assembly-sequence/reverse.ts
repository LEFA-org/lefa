// 거꾸로 (분해 연출): 시퀀스를 시간 반대로 뒤집는다. evaluate는 순수 · 프레임 기반이라 트랙 시간을 거울로 읽으면 된다 (AnimationTrack.reverse) — 이 파일은 구간 · 구도 · 박자를 같은 거울로 옮긴다.
// 거울: 장면 안 프레임 f → (frames − 1) − f. 트랙 [s, s + d − 1]은 [frames − s − d, frames − 1 − s]가 되고, 첫 프레임은 완성 모델(원래 transform)이다.
import type { CameraShot } from '../schema';
import type { AssemblySequence } from './types';

/** 구도 계획의 거울: 구도 하나 = 도착(frame)부터 떠남(다음 구도 − travel)까지 머물며 drift만큼 돈다 → 거울에서는 떠남 자세에 도착해 거꾸로 돈다. 같은 프레임이면 뒤의 것이 이긴다 */
export function reverseShots(shots: readonly CameraShot[], frames: number): CameraShot[] {
  const W = frames - 1; const out: CameraShot[] = [];
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]!; const next = shots[i + 1]; const prev = shots[i - 1];
    const leave = next ? next.frame - Math.max(1, s.travelFrames ?? 0) : W;
    const drift = s.driftDeg ?? 0;
    const frame = Math.max(0, Math.min(W, W - leave));
    const last = out[out.length - 1];
    const m: CameraShot = { ...s, frame, yawDeg: s.yawDeg + drift, driftDeg: -drift, travelFrames: Math.max(1, prev?.travelFrames ?? 1) };
    if (last && m.frame <= last.frame) out[out.length - 1] = { ...m, frame: last.frame }; else out.push(m);
  }
  out.forEach((s, k) => { const n = out[k + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? 1, n.frame - s.frame - 1)); });
  return out;
}

/** 시퀀스 전체를 거꾸로 (frames = 이 시퀀스가 쓰는 장면 길이). 두 번 뒤집으면 원래 모습이다 */
export function reverseSequence(seq: AssemblySequence, frames: number): AssemblySequence {
  const mirrorStart = (start: number, dur: number) => Math.max(0, frames - start - dur);
  const tracks = seq.tracks.map((t) => {
    const startFrame = mirrorStart(t.startFrame, t.durationFrames);
    if (t.reverse) { const { reverse: _drop, ...rest } = t; void _drop; return { ...rest, startFrame }; }
    return { ...t, startFrame, reverse: true as const };
  });
  const beats = seq.beats.map((b) => ({ ...b, startFrame: mirrorStart(b.startFrame, b.durationFrames) }));
  const groups = seq.groups.map((g) => ({ ...g, startFrame: Math.max(0, frames - g.endFrame), endFrame: Math.max(0, frames - g.startFrame) }));
  const lastArrival = tracks.length ? Math.max(...tracks.map((t) => t.startFrame + t.durationFrames - 1)) : 0;
  return { ...seq, tracks, beats, groups, shots: reverseShots(seq.shots, frames), lastArrival, reversed: !seq.reversed };
}
