// 조립 시퀀스 "Floating": 부품들이 모델 위쪽 공중에 정돈된 채(겹치지 않게) 아주 작게 떠 있다가, 묶음마다 부드럽게 이동 · 회전하며 제자리에 결합한다.
// 배치 · 모으기 계획은 Exploded와 같다 (정돈된 분해 자리 — ./explode-layout, 무작위 없음). 다른 점: ① 부유: 기다리는 동안 부품마다 위아래로 아주 작게(느리게) ② 기울임: 부품 id에서 정해지는 작은 각 ③ 더 느리고 겹치는 시간표.
// 부유와 기울임은 날아오는 동안 같은 비율로 줄어 결합 직전에 정확히 0이 된다 — 끝 transform은 원래와 같다 (evaluate floatHover · floatTilt: 프레임 번호와 부품 id만으로 정해져 프레임 순서 · 역재생에도 같은 값).
// 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (ASEQ_CONFIG.float — TBD).
import { ASEQ_CONFIG as C, ASEQ_FLOAT_RANGES as FR } from '../../media-assembly-sequence-config';
import { explodedPlan } from './exploded';
import { explodeLayout } from './explode-layout';
import type { AssemblySequence, SequenceInput } from './types';

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function floatingPlan(o: SequenceInput): AssemblySequence {
  const F = C.float; const S = o.settings ?? {};
  const seq = explodedPlan({ ...o, settings: { ...S, start: 'explode', distance: S.distance ?? F.distance } }, { timing: F.timing, camera: F.camera, idTag: 'f' });
  const start = seq.tracks[0]?.start; if (!start) return seq;
  // 부유 폭 = 부품 높이 중앙값 × ampFrac (분해 배치가 정한 중앙값에서 거꾸로 — 층 사이 틈보다 훨씬 작다)
  const medianH = explodeLayout(o.model, start).clearMm / C.explode.clearFrac;
  const float = { ampMm: Math.min(FR.ampMm.max, round3(F.ampFrac * medianH)), hz: F.hz, tiltDeg: Math.min(FR.tiltDeg.max, S.rotation ?? F.tiltDeg) };
  return { ...seq, tracks: seq.tracks.map((t) => ({ ...t, spinDeg: 0, float })) };
}
