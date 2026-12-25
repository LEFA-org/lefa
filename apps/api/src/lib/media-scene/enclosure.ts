// 둘러싸임 (순수 · 결정적 — 2026-12-25 주인 결정 "밖에서부터 벽이 세워지고 그 안에 채워지면 안 된다 · 안쪽부터"): 완성 모델을 양파 껍질처럼 벗겨서 부품마다 "몇 겹 안쪽에 묻혀 있는가"(depth)와 "나를 둘러싼 부품은 누구인가"(walls)를 낸다.
// 방법: 부품 상자 가운데에서 수평 azimuths방위(8: 앞 · 뒤 · 좌 · 우와 네 모서리 쪽)로 선을 그어, 그 선이 지나는 다른 부품(shrinkMm 줄인 상자)을 방위마다 모아 둔다.
// 모델에서 "어느 한 방위의 선이 막히지 않은 부품"(겉)을 한꺼번에 떼어 내고(0겹), 남은 부품 가운데 이제 어느 한 방위가 트인 것을 다음 겹(1겹)으로 … 끝까지. 위로 트인 것은 겉으로 세지 않아요 (벽에 둘러싸인 구덩이는 위로 트여 있어도 구덩이예요).
// 가림 비율(occlusion)이나 선을 지나는 부품 수는 "바깥 기둥 링"과 "링 안쪽 판"을 못 가른다 (둘 다 사방이 막혀서, 링 바깥의 판 · 타일 때문에 링도 두 겹 안). 껍질 벗기기는 링이 먼저 벗겨지고 그 안이 나중에 벗겨져서 가른다.
// walls[i] = i의 선마다 가까이서 막는 nearest개의, i보다 겉(depth가 작다)인 부품 (먼 벽은 가까운 벽을 건너 이어져요). 안쪽부터의 규칙은 "i는 walls[i]의 모든 부품보다 먼저 놓인다"이고, 지표 M21도 같은 표로 잰다.
import { GUIDED_CONFIG as G } from '../media-assembly-guided-config';
import { worldBoxesOf } from './approach';
import type { ModelInfo } from './evaluate';

export type Enclosure = {
  /** depth[i] = 묻힌 겹수 (0 = 겉, 상자를 모르는 부품도 0) */ depth: Uint8Array;
  /** walls[i] = i의 선마다 가까이서 막는 i보다 겉인 부품들 (오름차순) */ walls: number[][];
  /** inner[j] = j가 둘러싼 안쪽 부품들 (walls의 반대 방향) */ inner: number[][];
};
const cache = new WeakMap<ModelInfo, Enclosure | null>();

export function enclosureOf(model: ModelInfo): Enclosure | null {
  if (cache.has(model)) return cache.get(model)!;
  const w = worldBoxesOf(model); let out: Enclosure | null = null;
  if (w) {
    const E = G.enclosure; const n = w.n; const box = w.box; const s = E.shrinkMm; const cell = E.cellMm; const R = E.azimuths; const grid = new Map<number, number[]>();
    const cl = (v: number) => Math.max(-32767, Math.min(32767, Math.floor(v / cell))); const key = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768);
    const known = (i: number) => !Number.isNaN(box[i * 6]!);
    for (let i = 0; i < n; i++) { if (!known(i)) continue; const o = i * 6; for (let x = cl(box[o]!); x <= cl(box[o + 3]!); x++) for (let z = cl(box[o + 2]!); z <= cl(box[o + 5]!); z++) { const k = key(x, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } }
    const dirs = Array.from({ length: R }, (_, a) => [Math.cos((2 * Math.PI * a) / R), 0, Math.sin((2 * Math.PI * a) / R)] as const);
    const b = model.bounds; const rayOf = new Int32Array(n).fill(-1); let rayId = 0;
    const hits = (q: number, i: number, org: readonly number[], d: readonly number[]): number => {
      if (q === i) return -1; const p = i * 6; let t0 = 0, t1 = Infinity;
      // 선이 시작하는 곳이 이미 그 부품의 상자 안이면 (옆 스터드 · 판에 박힌 타일처럼 상자가 겹친 이웃) 앞을 막은 것이 아니에요
      if ([0, 1, 2].every((k) => org[k]! > box[p + k]! + s && org[k]! < box[p + 3 + k]! - s)) return -1;
      for (let k = 0; k < 3; k++) {
        const lo = box[p + k]! + s, hi = box[p + 3 + k]! - s; if (lo >= hi) return -1;
        if (Math.abs(d[k]!) < 1e-9) { if (org[k]! <= lo || org[k]! >= hi) return -1; continue; }
        let ta = (lo - org[k]!) / d[k]!, tb = (hi - org[k]!) / d[k]!; if (ta > tb) { const v = ta; ta = tb; tb = v; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 >= t1) return -1;
      }
      return t0;
    };
    // 선(표본): 부품마다 방위마다 옆으로 sampleMm 간격(최대 maxSamples개)으로 나란한 선을 그어요. 한 줄 벽(링)은 가운데 선 하나로는 한 장만 만나서 "둘러쌌다"를 못 알아봐요
    const rays: { q: number; dir: number; list: number[]; ts: number[] }[] = []; const rayStart = new Int32Array(n + 1); const dirSamples = new Int32Array(n * R); const dirFree = new Int32Array(n * R);
    for (let q = 0; q < n; q++) {
      rayStart[q] = rays.length; if (!known(q)) continue; const o = q * 6;
      dirs.forEach((d, r) => {
        const lat = Math.abs(d[0]!) > Math.abs(d[2]!) ? 2 : 0; const extent = box[o + 3 + lat]! - box[o + lat]!; const m = Math.max(1, Math.min(E.maxSamples, Math.round(extent / E.sampleMm))); dirSamples[q * R + r] = m;
        for (let k = 0; k < m; k++) {
          const org = [(box[o]! + box[o + 3]!) / 2 + E.jitterMm[0], (box[o + 1]! + box[o + 4]!) / 2, (box[o + 2]! + box[o + 5]!) / 2 + E.jitterMm[1]]; // 가운데가 벽돌 이음매(8mm 칸의 경계)와 맞아 선이 틈으로 빠지지 않게 아주 조금 비껴요
          org[lat] = box[o + lat]! + (extent * (k + 0.5)) / m + E.jitterMm[lat === 0 ? 0 : 1];
          rayId++; const list: number[] = []; const ts: number[] = []; rays.push({ q, dir: q * R + r, list, ts });
          let tMax = Infinity; for (let a = 0; a < 3; a++) { if (Math.abs(d[a]!) < 1e-9) continue; const t = ((d[a]! > 0 ? b.max[a]! : b.min[a]!) - org[a]!) / d[a]!; if (t < tMax) tMax = t; }
          if (!(tMax > 0) || !Number.isFinite(tMax)) continue;
          const ex = org[0]! + d[0] * tMax, ez = org[2]! + d[2] * tMax; const steps = Math.max(1, Math.ceil(Math.hypot(ex - org[0]!, ez - org[2]!) / (cell / 2))); let last = NaN;
          for (let st = 0; st <= steps; st++) {
            const kk = key(cl(org[0]! + ((ex - org[0]!) * st) / steps), cl(org[2]! + ((ez - org[2]!) * st) / steps)); if (kk === last) continue; last = kk;
            for (const i of grid.get(kk) ?? []) { if (rayOf[i] === rayId) continue; const t = hits(q, i, org, d); if (t >= 0) { rayOf[i] = rayId; list.push(i); ts.push(t); } }
          }
        }
      });
    }
    rayStart[n] = rays.length; // 부품 q의 선 = rays[rayStart[q] .. rayStart[q + 1]) (known이 아닌 부품은 비어 있어요: rayStart가 다음 부품 앞에서 채워져요)
    for (let q = n - 1; q >= 0; q--) if (rayStart[q]! > rayStart[q + 1]!) rayStart[q] = rayStart[q + 1]!;
    // 껍질 벗기기: 방위의 선 가운데 절반 이상이 트이면 그 방위가 열린 것, 열린 방위가 하나라도 있으면 겉
    const left = new Int32Array(rays.length); const rev: number[][] = Array.from({ length: n }, () => []);
    rays.forEach((ray, k) => { left[k] = ray.list.length; for (const j of ray.list) rev[j]!.push(k); if (!ray.list.length) dirFree[ray.dir]!++; });
    const depth = new Uint8Array(n); const done = new Uint8Array(n); let todo = 0; let round = 0; let frontier: number[] = [];
    const open = (q: number) => { for (let r = 0; r < R; r++) if (dirSamples[q * R + r]! > 0 && dirFree[q * R + r]! * 2 >= dirSamples[q * R + r]!) return true; return false; };
    for (let i = 0; i < n; i++) { if (!known(i)) { done[i] = 1; continue; } todo++; if (open(i)) { frontier.push(i); done[i] = 1; } }
    while (todo > 0) {
      if (!frontier.length) { // 서로 막아서 아무도 안 열리는 부품들: 가장 많이 트인 방위를 가진 것들을 겉으로 친다
        let best = -1; const pick: number[] = [];
        for (let i = 0; i < n; i++) { if (done[i]) continue; let m = 0; for (let r = 0; r < R; r++) if (dirSamples[i * R + r]!) m = Math.max(m, dirFree[i * R + r]! / dirSamples[i * R + r]!); if (m > best + 1e-9) { best = m; pick.length = 0; } if (Math.abs(m - best) <= 1e-9) pick.push(i); }
        frontier = pick; for (const i of pick) done[i] = 1;
      }
      for (const i of frontier) { depth[i] = Math.min(250, round); todo--; }
      const next: number[] = [];
      for (const j of frontier) for (const k of rev[j]!) { if (--left[k]! === 0) { const ray = rays[k]!; dirFree[ray.dir]!++; const q = Math.floor(ray.dir / R); if (!done[q] && open(q)) { done[q] = 1; next.push(q); } } }
      frontier = next; round++;
    }
    const walls: number[][] = Array.from({ length: n }, () => []); const inner: number[][] = Array.from({ length: n }, () => []);
    for (let q = 0; q < n; q++) {
      const seen = new Set<number>();
      for (let k = rayStart[q]!; k < rayStart[q + 1]!; k++) {
        const ray = rays[k]!; // 선마다 가까운 겉 부품 nearest개 (그 뒤의 벽은 가까운 벽을 건너 이어져요)
        const c = ray.list.map((j, x) => [j, ray.ts[x]!] as const).filter(([j]) => depth[j]! < depth[q]!).sort((x, y) => x[1] - y[1]);
        for (const [j] of c.slice(0, E.nearest)) seen.add(j);
      }
      for (const j of [...seen].sort((x, y) => x - y)) { walls[q]!.push(j); inner[j]!.push(q); }
    }
    out = { depth, walls, inner };
  }
  cache.set(model, out); return out;
}
