// 물리 검증기 (순수): 조립 프레임을 표본으로 보며 날아오는 부품의 상자가 놓인 부품의 상자 또는 바닥과 겹친 횟수를 센다.
// 접근 경로 계산(./approach — 스윕 검사)과 따로 짠 것이다: 이쪽은 evaluate가 실제로 돌려준 프레임(호 · 속도 편차 · 오버슈트 포함)에서 상자끼리 겹침을 본다.
// 상자 · shrink · seat는 같은 설정(media-approach-config)과 같은 상자(worldBoxesOf)를 쓴다. 테스트와 보고 수치에 쓴다
import { APPROACH_CONFIG as C } from '../media-approach-config';
import { overlapsAtRest, worldBoxesOf } from './approach';
import { modelStateAt, type ModelInfo } from './evaluate';
import { createScene } from './ops';
import type { AnimationTrack, Scene } from './schema';

export type PenetrationReport = {
  /** 상자를 알아 검사했나 (false면 모든 수가 0 — 예전 방향 그대로인 모델) */
  checked: boolean;
  /** 본 프레임 수 · 프레임마다 날고 있던 부품의 합 */
  frames: number; flightSamples: number;
  /** 겹친 (날아오는 부품, 놓인 부품) 쌍의 수 (같은 쌍은 한 번) · 프레임 표본으로는 몇 번 겹쳤나 */
  pairs: number; events: number;
  /** 바닥(모델 최저 y) 아래로 내려간 부품 수 · 프레임 표본 수 */
  floorParts: number; floorEvents: number;
  /** 최종 자리에서 이미 겹쳐 있던 쌍(곡면 · 경사 · 맞물린 부품의 상자 귀퉁이)은 pairs · events에서 뺀다 — 몇 쌍이었나 (상자로는 가를 수 없는 것) */
  restPairs: number;
  /** 분해 자리에서 "기다리는" 부품(heldAt이 준 오프셋 그대로)이 이미 놓인 부품과 겹친 쌍 수 · 부품 수 (opts.heldAt이 있을 때만 — pairs · partsHit은 움직이는 부품만 센다). 조립 순서가 층의 아래 → 위와 어긋나면 생긴다 */
  heldPairs?: number; heldParts?: number;
  /** 겹친 쌍의 예 (model.instances의 칸 — 처음 몇 개만, 진단용) */
  examples: { part: number; other: number; frame: number; offset: [number, number, number] }[];
  /** 겹친 쌍이 하나라도 있는 부품 수 (날아오는 부품 기준) */
  partsHit: number;
};

/** 줄인 상자 a(offset da)와 b(offset db)의 겹친 부피 */
function overlapVol(w: { shr: Float64Array }, a: number, b: number, da: readonly number[], db: readonly number[]): number {
  let v = 1; for (let k = 0; k < 3; k++) { const l = Math.min(w.shr[a * 6 + 3 + k]! + da[k]!, w.shr[b * 6 + 3 + k]! + db[k]!) - Math.max(w.shr[a * 6 + k]! + da[k]!, w.shr[b * 6 + k]! + db[k]!); if (l <= 0) return 0; v *= l; }
  return v;
}
const ZERO = [0, 0, 0] as const;
/** 최종 자리에서 겹친 쌍이 지금 그 겹침보다 더 겹친 부피 ÷ 작은 쪽 상자 부피 (0 이하 = 더 파고들지 않았다) */
export function restExcess(w: { shr: Float64Array }, a: number, b: number, da: readonly number[], db: readonly number[] = ZERO): number {
  const vol = (i: number) => (w.shr[i * 6 + 3]! - w.shr[i * 6]!) * (w.shr[i * 6 + 4]! - w.shr[i * 6 + 1]!) * (w.shr[i * 6 + 5]! - w.shr[i * 6 + 2]!);
  return (overlapVol(w, a, b, da, db) - overlapVol(w, a, b, ZERO, ZERO)) / Math.max(1e-9, Math.min(vol(a), vol(b)));
}

const EMPTY: PenetrationReport = { checked: false, frames: 0, flightSamples: 0, pairs: 0, events: 0, floorParts: 0, floorEvents: 0, partsHit: 0, restPairs: 0, examples: [] };

/** 장면의 조립을 모든 프레임(everyFrames 간격)에서 본다. scene = 모델 장면 하나 (조립 트랙들이 든 것) */
export function findPenetrationsInScene(model: ModelInfo, scene: Scene, fps: number, opts: { everyFrames?: number; /** 분해 자리에서 시작하는 조립: 부품의 기다리는 자리(오프셋) — 그 자리에 그대로 있으면 날아오는 부품이 아니라 기다리는 부품으로 따로 센다 */ heldAt?: (id: string) => readonly number[] | null; /** true = 투명해지는 중인 부품(제자리에서 나타나는 중)은 놓인 부품으로 세지 않는다 (아직 단단하지 않다) */ solidOnly?: boolean } = {}): PenetrationReport {
  const w = worldBoxesOf(model); if (!w) return EMPTY;
  const assembles = scene.animationTracks.filter((a) => a.kind === 'assemble' && !a.unplaced); if (!assembles.length) return { ...EMPTY, checked: true };
  const first = Math.min(...assembles.map((a) => a.startFrame)); const last = Math.min(scene.durationFrames - 1, Math.max(...assembles.map((a) => a.startFrame + a.durationFrames - 1)));
  const step = Math.max(1, opts.everyFrames ?? C.verify.everyFrames);
  // 놓인 부품을 찾는 격자 (접근 계산의 격자와 따로 — 같은 칸 크기만 쓴다)
  const cell = C.grid.cellMm; const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const keyN = new Map<string, number[]>();
  for (let i = 0; i < w.n; i++) {
    const o = i * 6; if (Number.isNaN(w.shr[o]!)) continue;
    for (let x = Math.floor(w.shr[o]! / cell); x <= Math.floor(w.shr[o + 3]! / cell); x++) for (let y = Math.floor(w.shr[o + 1]! / cell); y <= Math.floor(w.shr[o + 4]! / cell); y++) for (let z = Math.floor(w.shr[o + 2]! / cell); z <= Math.floor(w.shr[o + 5]! / cell); z++) {
      const k = key(x, y, z); const l = keyN.get(k); if (l) l.push(i); else keyN.set(k, [i]);
    }
  }
  const at = new Map<string, number>(); model.instances.forEach((i, k) => at.set(i.id, k));
  const floorY = model.bounds.min[1];
  const pairs = new Set<string>(); const restPairs = new Set<string>(); const hitParts = new Set<number>(); const floorParts = new Set<number>();
  const examples: PenetrationReport['examples'] = [];
  const heldPairs = new Set<string>(); const heldParts = new Set<number>();
  let events = 0, floorEvents = 0, flightSamples = 0, frames = 0;
  for (let f = first; f <= last; f += step) {
    frames++;
    const st = modelStateAt(scene, model, f, fps).instances;
    const flying = (id: string) => { const s = st[id]; return !!s && s.visible && Math.hypot(s.offset[0], s.offset[1], s.offset[2]) > C.seatMm; };
    // 놓인 것 = 상태가 없는(제자리) 부품 + 제자리에 보이는 부품 (흐리기 · 이미 도착한 것)
    const offsetOf = (k: number): readonly number[] => st[model.instances[k]!.id]?.offset ?? ZERO;
    const placed = (k: number) => { const s = st[model.instances[k]!.id]; return !s || (s.visible && Math.hypot(s.offset[0], s.offset[1], s.offset[2]) <= 1e-6 && !(opts.solidOnly && s.opacity !== undefined && s.opacity < 1)); };
    for (const id of Object.keys(st)) {
      if (!flying(id)) continue;
      const k = at.get(id); if (k === undefined || Number.isNaN(w.shr[k * 6]!)) continue;
      flightSamples++;
      const s = st[id]!; const o = k * 6; const [dx, dy, dz] = s.offset;
      const mn = [w.shr[o]! + dx, w.shr[o + 1]! + dy, w.shr[o + 2]! + dz]; const mx = [w.shr[o + 3]! + dx, w.shr[o + 4]! + dy, w.shr[o + 5]! + dz];
      if (w.box[o + 1]! + dy < floorY - C.shrinkMm) { floorEvents++; floorParts.add(k); }
      const held = opts.heldAt?.(id); const isHeld = !!held && held[0] === dx && held[1] === dy && held[2] === dz;
      if (isHeld) flightSamples--;
      const seen = new Set<number>(); let hit = false;
      for (let x = Math.floor(mn[0]! / cell); x <= Math.floor(mx[0]! / cell); x++) for (let y = Math.floor(mn[1]! / cell); y <= Math.floor(mx[1]! / cell); y++) for (let z = Math.floor(mn[2]! / cell); z <= Math.floor(mx[2]! / cell); z++) {
        const l = keyN.get(key(x, y, z)); if (!l) continue;
        for (const q of l) {
          if (q === k || seen.has(q)) continue; seen.add(q);
          const p = q * 6;
          if (mn[0]! < w.shr[p + 3]! && mx[0]! > w.shr[p]! && mn[1]! < w.shr[p + 4]! && mx[1]! > w.shr[p + 1]! && mn[2]! < w.shr[p + 5]! && mx[2]! > w.shr[p + 2]! && placed(q)) {
            // 최종 자리에서 이미 겹친 쌍: 그 겹침보다 더 파고든 만큼(부피, 작은 쪽 상자 대비)이 restExcessFrac을 넘으면 관통이다 (예전에는 통째로 뺐다)
            if (overlapsAtRest(w, k, q)) { restPairs.add(`${k}:${q}`); if (restExcess(w, k, q, s.offset, offsetOf(q)) <= C.verify.restExcessFrac) continue; }
            if (isHeld) { heldPairs.add(`${k}:${q}`); heldParts.add(k); continue; }
            events++; hit = true; if (!pairs.has(`${k}:${q}`) && examples.length < 40) examples.push({ part: k, other: q, frame: f, offset: [dx, dy, dz] });
            pairs.add(`${k}:${q}`);
          }
        }
      }
      if (hit) hitParts.add(k);
    }
  }
  return { checked: true, frames, flightSamples, ...(opts.heldAt ? { heldPairs: heldPairs.size, heldParts: heldParts.size } : {}), pairs: pairs.size, events, floorParts: floorParts.size, floorEvents, partsHit: hitParts.size, restPairs: restPairs.size, examples };
}

/** 조립 트랙 하나만 (장면 = 트랙 길이) — 단위 테스트 · 간단한 점검용. 여러 트랙이 얽힌 장면은 findPenetrationsInScene */
export function findPenetrations(model: ModelInfo, track: AnimationTrack, fps: number, opts: { everyFrames?: number } = {}): PenetrationReport {
  const scene = createScene({ id: 'verify', durationFrames: track.startFrame + track.durationFrames, animationTracks: [track] });
  return findPenetrationsInScene(model, scene, fps, opts);
}
