// 가림 비율 (순수 · 결정적 — 2026-12-25 주인 결정 "안쪽부터 조립"): 완성 모델에서 부품마다 "다른 부품에 얼마나 가려지는가".
// 부품 상자의 가운데에서 여러 방향(방위 azimuths개 × 높이각 elevationsDeg + 곧게 위)으로 선을 그어, 다른 부품의 (shrinkMm 줄인) 상자에 막히는 선의 비율이에요. 1 = 사방이 막힌 안쪽, 0 = 탁 트인 겉.
// 순서를 정하는 쪽(guided-order)은 이 값이 큰 부품부터 놓고, 지표(M21)는 "나를 가리는 겉 부품이 나보다 먼저 놓인 쌍"을 세요. 숫자는 GUIDED_CONFIG.inside (TBD)
import { GUIDED_CONFIG as G } from '../media-assembly-guided-config';
import { worldBoxesOf } from './approach';
import type { ModelInfo } from './evaluate';

/** occ[i] = 가림 비율 0..1 (상자를 모르면 0) · rays = 부품마다 그은 선의 수 · by[i] = i의 선을 하나라도 막는 부품들 (blockers를 켰을 때만) */
export type Occlusion = { occ: Float32Array; rays: number; by: number[][] | null };
const cache = new WeakMap<ModelInfo, [Occlusion | null, Occlusion | null]>();

export function occlusionOf(model: ModelInfo, blockers = false): Occlusion | null {
  const hit = cache.get(model)?.[blockers ? 1 : 0]; if (hit !== undefined) return hit;
  const w = worldBoxesOf(model); let out: Occlusion | null = null;
  if (w) {
    const I = G.inside; const n = w.n; const box = w.box; const s = I.shrinkMm; const cell = I.cellMm; const grid = new Map<number, number[]>();
    const cl = (v: number) => Math.max(-32767, Math.min(32767, Math.floor(v / cell))); const key = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768);
    for (let i = 0; i < n; i++) { const o = i * 6; if (Number.isNaN(box[o]!)) continue; for (let x = cl(box[o]!); x <= cl(box[o + 3]!); x++) for (let z = cl(box[o + 2]!); z <= cl(box[o + 5]!); z++) { const k = key(x, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } }
    const dirs: (readonly [number, number, number])[] = [];
    for (const deg of I.elevationsDeg) { const e = (deg * Math.PI) / 180; for (let a = 0; a < I.azimuths; a++) dirs.push([Math.cos((2 * Math.PI * a) / I.azimuths) * Math.cos(e), Math.sin(e), Math.sin((2 * Math.PI * a) / I.azimuths) * Math.cos(e)]); }
    dirs.push([0, 1, 0]);
    const b = model.bounds; const occ = new Float32Array(n); const by: number[][] | null = blockers ? Array.from({ length: n }, () => []) : null; const seen = new Int32Array(n).fill(-1);
    const hits = (q: number, i: number, org: readonly number[], d: readonly number[]): boolean => {
      const p = i * 6; let t0 = 0, t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        const lo = box[p + k]! + s, hi = box[p + 3 + k]! - s; if (lo >= hi) return false;
        if (Math.abs(d[k]!) < 1e-9) { if (org[k]! <= lo || org[k]! >= hi) return false; continue; }
        let ta = (lo - org[k]!) / d[k]!, tb = (hi - org[k]!) / d[k]!; if (ta > tb) { const v = ta; ta = tb; tb = v; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 >= t1) return false;
      }
      return q !== i;
    };
    for (let q = 0; q < n; q++) {
      const o = q * 6; if (Number.isNaN(box[o]!)) continue;
      const org = [(box[o]! + box[o + 3]!) / 2, (box[o + 1]! + box[o + 4]!) / 2, (box[o + 2]! + box[o + 5]!) / 2]; let blocked = 0;
      for (const d of dirs) {
        // 선이 모델 바깥 상자를 벗어나는 곳까지
        let tMax = Infinity; for (let k = 0; k < 3; k++) { if (Math.abs(d[k]!) < 1e-9) continue; const t = ((d[k]! > 0 ? b.max[k]! : b.min[k]!) - org[k]!) / d[k]!; if (t < tMax) tMax = t; }
        if (!(tMax > 0) || !Number.isFinite(tMax)) continue;
        const ex = org[0]! + d[0] * tMax, ez = org[2]! + d[2] * tMax; let any = false;
        // 가까운 칸부터 — 가림 비율만 필요하면 처음 막히는 곳에서 멈춰요
        const steps = Math.max(1, Math.ceil(Math.hypot(ex - org[0]!, ez - org[2]!) / (cell / 2))); let last = NaN;
        scan: for (let st = 0; st <= steps; st++) {
          const k = key(cl(org[0]! + ((ex - org[0]!) * st) / steps), cl(org[2]! + ((ez - org[2]!) * st) / steps)); if (k === last) continue; last = k;
          for (const i of grid.get(k) ?? []) {
            if (by) { if (seen[i] === q) continue; if (hits(q, i, org, d)) { seen[i] = q; by[q]!.push(i); any = true; } } else if (hits(q, i, org, d)) { any = true; break scan; }
          }
        }
        if (by) { /* 같은 부품이 여러 선을 막아도 한 번만 적어요 — seen은 부품 q마다 */ }
        if (any) blocked++;
      }
      occ[q] = blocked / dirs.length;
      if (by) by[q]!.sort((x, y) => x - y);
    }
    out = { occ, rays: dirs.length, by };
  }
  const slot = cache.get(model) ?? [undefined as never, undefined as never]; slot[blockers ? 1 : 0] = out; cache.set(model, slot);
  return out;
}
/** 가림 비율 → 띠 번호 (0 = 가장 겉 … bands − 1 = 가장 안쪽) */
export const insideBand = (occ: number): number => Math.min(G.inside.bands - 1, Math.floor(occ * G.inside.bands + 1e-6));
