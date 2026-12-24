// 부품 도착 시각 (템플릿 개편 S7): 조립 트랙에서 부품이 제자리에 놓이는 프레임의 목록. 이벤트 효과음(S8)이 "붙는 순간"에 소리를 맞추는 데 쓴다.
// evaluate의 ModelState.assembled가 오르는 프레임과 같다 — 같은 표(assemblySlots)와 같은 식 ((p − start) / fall ≥ 1, 트랙 마지막 프레임은 모두 도착)을 읽는다.
import { assemblySlots, planFor, trackProgress, type EvalContext } from './evaluate';
import { steppedFrame } from './motion-engine';
import { sortedScenes, type AnimationTrack, type ProjectSnapshot } from './schema';

/** frame = 프로젝트 전역 프레임(그 프레임의 evaluate에서 처음 놓인 것으로 보인다), count = 그 프레임에 놓이는 부품 수, ids = 그 부품들 */
export type ArrivalEvent = { frame: number; sceneId: string; trackId: string; count: number; ids: string[] };

/** 이 트랙의 한 슬롯이 localFrame(장면 로컬)에서 놓였는가 — applyTrack의 판정 그대로 */
function placedAt(a: AnimationTrack, start: number, fall: number, localFrame: number, fps: number): boolean {
  const p = trackProgress(a, steppedFrame(a, localFrame, fps));
  return p >= 1 || (p >= 0 && (p - start) / fall >= 1);
}

/**
 * 모든 조립 트랙의 도착 시각 (reverse 트랙은 빼고, 프레임 오름차순, 같은 프레임은 모아서 하나). 모델 정보(ctx.models)가 없으면 부품을 모르니 빈 목록.
 * 길이 = 도착한 프레임 수 — 한 프레임에 여러 부품이 놓이면 이벤트 하나에 count로 센다 (소리를 프레임마다 한 번 내기 위해)
 */
export function arrivalFrames(snapshot: ProjectSnapshot, ctx: EvalContext = {}): ArrivalEvent[] {
  const out: ArrivalEvent[] = [];
  for (const scene of sortedScenes(snapshot.scenes)) {
    const id = scene.kind === 'model' ? scene.assetRefs[0] : undefined;
    const model = id ? ctx.models?.[id] : undefined;
    if (!model) continue;
    for (const a of scene.animationTracks) {
      if (a.kind !== 'assemble' || a.unplaced) continue;
      if (a.reverse) continue; // 거꾸로(분해) 트랙: 시간이 거울이라 "붙는 순간"이 없다 — 앞으로 갈 때의 도착 시각에 소리가 울리지 않게 효과음 대상에서 뺀다
      const plan = planFor(model, a);
      const byFrame = new Map<number, string[]>();
      for (const sl of assemblySlots(plan, a)) {
        // 처음 놓이는 프레임: placedAt은 프레임에 대해 한 번 거짓 → 참이 되고 그대로 참이라 이분 탐색 (트랙 마지막 프레임은 늘 참)
        let lo = a.lump && a.lump.build === undefined ? a.startFrame + a.durationFrames - 1 : a.startFrame, hi = a.startFrame + a.durationFrames - 1; // 덩어리는 트랙 끝(제자리에 붙는 때)에 모두 도착. 덩어리 붙이기(build)는 옆자리에 끼워지는 때를 센다 — 붙는 순간의 소리는 audio-events가 더한다
        while (lo < hi) { const mid = (lo + hi) >> 1; if (placedAt(a, sl.start, sl.fall, mid, snapshot.fps)) hi = mid; else lo = mid + 1; }
        const f = Math.min(lo, scene.durationFrames - 1);
        const l = byFrame.get(f); if (l) l.push(...sl.ids); else byFrame.set(f, [...sl.ids]);
      }
      for (const [f, ids] of byFrame) out.push({ frame: scene.startFrame + f, sceneId: scene.id, trackId: a.id, count: ids.length, ids });
    }
  }
  return out.sort((x, y) => x.frame - y.frame || (x.trackId < y.trackId ? -1 : x.trackId > y.trackId ? 1 : 0));
}
