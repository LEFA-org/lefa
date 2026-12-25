// M20 실제 형상 관통 (순수): M1은 축 정렬 상자(AABB)의 부피 비율만 봐서 "얇은 판을 스터드가 지나가는 것 · 최종 자리에서 상자가 겹치는 이웃을 뚫고 가는 것 · 돌면서 지나가는 것"을 못 봐요.
// 여기서는 부품 종류마다 메시를 복셀(resMm)로 채운 "속"을 만들고, 움직이는 부품의 속이 다른 보이는 부품의 속과 겹치는 부피를 프레임마다 재요 (회전 포함 — 뷰어와 같은 자세 계산).
//  - 속 = 겉면 복셀 + 겉면에 갇힌 안쪽(바깥에서 흘러 들어갈 수 없는 칸)을 erode칸 깎은 것. 맞닿은 면 · 스터드가 꼭 맞게 끼워진 자리는 깎은 만큼 떨어져서 겹침으로 세지 않아요.
//  - 최종 자리에서 이미 겹치는 쌍(모델이 그렇게 만들어진 것)은 그 부피를 빼고 세요.
//  - 메시가 없으면(테스트의 합성 모델) 부품 상자를 그대로 속으로 써요 (solidsFromBoxes) — 상자가 실제 모양인 모델에서만 뜻이 있어요.
import { ASM_METRICS_CONFIG as C } from '../../media-assembly-metrics-config';
import { glbJsonEnd, isBox6, type Box6 } from '../approach';
import type { InstanceState, ModelInfo } from '../evaluate';
import type { MetricResult } from './parts';
import { isShown, type AsmSeries } from './series';

/** 부품 종류 하나의 속 (부품 로컬 좌표): core[(z·ny + y)·nx + x] = 1이면 속 · pts = 속 칸의 가운데 (x, y, z …) · lo/hi = 속의 로컬 상자 */
export type PartSolid = { res: number; min: readonly [number, number, number]; dim: readonly [number, number, number]; core: Uint8Array; pts: Float32Array; lo: readonly [number, number, number]; hi: readonly [number, number, number] };
/** other = 뚫린 쪽이 그때 무엇이었나: placed 제자리에 놓인 부품 · waiting 다른 자리에서 기다리는 부품 · moving 같이 움직이던 부품 */
export type MeshHit = { k: number; q: number; frame: number; mm3: number; frames: number; other: 'placed' | 'waiting' | 'moving' };

function finish(res: number, min: readonly [number, number, number], dim: readonly [number, number, number], surf: Uint8Array, erode: number): PartSolid {
  const [nx, ny, nz] = dim; const n = nx * ny * nz; const sx = 1, sy = nx, sz = nx * ny;
  // 바깥 = 귀퉁이 칸에서 겉면이 아닌 칸으로 이어지는 곳 (격자는 한 칸씩 여유가 있어 귀퉁이는 늘 바깥)
  const ext = new Uint8Array(n); const stack = new Int32Array(n); let sp = 0; stack[sp++] = 0; ext[0] = 1;
  while (sp) {
    const i = stack[--sp]!; const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / sz);
    const go = (j: number) => { if (!ext[j] && !surf[j]) { ext[j] = 1; stack[sp++] = j; } };
    if (x > 0) go(i - sx); if (x < nx - 1) go(i + sx); if (y > 0) go(i - sy); if (y < ny - 1) go(i + sy); if (z > 0) go(i - sz); if (z < nz - 1) go(i + sz);
  }
  let solid = new Uint8Array(n); for (let i = 0; i < n; i++) solid[i] = ext[i] ? 0 : 1;
  for (let e = 0; e < erode; e++) {
    const next = new Uint8Array(n);
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = (z * ny + y) * nx + x; if (solid[i] && solid[i - sx] && solid[i + sx] && solid[i - sy] && solid[i + sy] && solid[i - sz] && solid[i + sz]) next[i] = 1; }
    solid = next;
  }
  let count = 0; for (let i = 0; i < n; i++) count += solid[i]!;
  const pts = new Float32Array(count * 3); let p = 0; const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!solid[(z * ny + y) * nx + x]) continue;
    const c = [min[0] + (x + 0.5) * res, min[1] + (y + 0.5) * res, min[2] + (z + 0.5) * res];
    for (let a = 0; a < 3; a++) { pts[p++] = c[a]!; if (c[a]! - res / 2 < lo[a]!) lo[a] = c[a]! - res / 2; if (c[a]! + res / 2 > hi[a]!) hi[a] = c[a]! + res / 2; }
  }
  return { res, min, dim, core: solid, pts, lo, hi };
}
const gridOf = (b: Box6, res: number) => {
  const min: [number, number, number] = [b[0]! - res, b[1]! - res, b[2]! - res];
  const dim: [number, number, number] = [Math.ceil((b[3]! - b[0]!) / res) + 2, Math.ceil((b[4]! - b[1]!) / res) + 2, Math.ceil((b[5]! - b[2]!) / res) + 2];
  return { min, dim };
};

/** 메시(삼각형)에서 속을 만든다. positions = (x, y, z …) · indices = 삼각형 꼭짓점 번호 */
export function solidFromMesh(positions: ArrayLike<number>, indices: ArrayLike<number>, res: number = C.mesh.resMm, erode: number = C.mesh.erode): PartSolid | null {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < indices.length; i++) { const v = indices[i]! * 3; for (let a = 0; a < 3; a++) { const c = positions[v + a]!; if (c < b[a]!) b[a] = c; if (c > b[3 + a]!) b[3 + a] = c; } }
  if (!isBox6(b)) return null;
  const { min, dim } = gridOf(b, res); const [nx, ny, nz] = dim; if (nx * ny * nz > C.mesh.maxVoxels) return null;
  const surf = new Uint8Array(nx * ny * nz); const step = res * 0.5;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t]! * 3, bb = indices[t + 1]! * 3, c = indices[t + 2]! * 3;
    const ax = positions[a]!, ay = positions[a + 1]!, az = positions[a + 2]!; const ux = positions[bb]! - ax, uy = positions[bb + 1]! - ay, uz = positions[bb + 2]! - az; const vx = positions[c]! - ax, vy = positions[c + 1]! - ay, vz = positions[c + 2]! - az;
    const edge = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)); const m = Math.max(1, Math.ceil(edge / step));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const s = i / m, r = j / m;
      const x = Math.min(nx - 1, Math.max(0, Math.floor((ax + ux * s + vx * r - min[0]) / res))), y = Math.min(ny - 1, Math.max(0, Math.floor((ay + uy * s + vy * r - min[1]) / res))), z = Math.min(nz - 1, Math.max(0, Math.floor((az + uz * s + vz * r - min[2]) / res)));
      surf[(z * ny + y) * nx + x] = 1;
    }
  }
  return finish(res, min, dim, surf, erode);
}
/** 상자를 그대로 속으로 (메시가 없는 합성 모델) */
export function solidFromBox(box: Box6, res: number = C.mesh.resMm, erode: number = C.mesh.erode): PartSolid | null {
  const { min, dim } = gridOf(box, res); const [nx, ny, nz] = dim; if (nx * ny * nz > C.mesh.maxVoxels) return null;
  const surf = new Uint8Array(nx * ny * nz);
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) surf[(z * ny + y) * nx + x] = 1;
  return finish(res, min, dim, surf, erode);
}
export function solidsFromBoxes(model: ModelInfo, res: number = C.mesh.resMm, erode: number = C.mesh.erode): (PartSolid | null)[] {
  return (model.parts ?? []).map((p) => (p.box && isBox6(p.box) ? solidFromBox(p.box, res, erode) : null));
}
/** litor-pack의 model.glb(압축 없는 float POSITION · u16/u32 인덱스)에서 부품 종류별 속. 못 읽는 종류는 null */
export function partSolidsFromGlb(bytes: Uint8Array, partCount: number, res: number = C.mesh.resMm, erode: number = C.mesh.erode): (PartSolid | null)[] | null {
  const end = glbJsonEnd(bytes); if (end === null || bytes.length < end + 8) return null;
  try {
    type Acc = { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string };
    const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end))) as { meshes?: { extras?: { part?: unknown }; primitives?: { attributes?: { POSITION?: number }; indices?: number }[] }[]; accessors?: Acc[]; bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[] };
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const bin = end + 8; // 두 번째 청크(BIN)의 내용
    const read = (ai: number | undefined, comps: number): Float32Array | Uint32Array | null => {
      const a = ai === undefined ? undefined : doc.accessors?.[ai]; const v = a?.bufferView === undefined ? undefined : doc.bufferViews?.[a.bufferView]; if (!a || !v) return null;
      const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : a.componentType === 5121 ? 1 : 0; if (!size) return null;
      const stride = v.byteStride ?? size * comps; const base = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const out = a.componentType === 5126 ? new Float32Array(a.count * comps) : new Uint32Array(a.count * comps);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < comps; c++) { const o = base + i * stride + c * size; out[i * comps + c] = a.componentType === 5126 ? dv.getFloat32(o, true) : size === 4 ? dv.getUint32(o, true) : size === 2 ? dv.getUint16(o, true) : dv.getUint8(o); }
      return out;
    };
    const out: (PartSolid | null)[] = new Array(partCount).fill(null);
    for (const m of doc.meshes ?? []) {
      const part = m.extras?.part; const prim = m.primitives?.[0];
      if (typeof part !== 'number' || !Number.isInteger(part) || part < 0 || part >= partCount || !prim || out[part]) continue;
      const pos = read(prim.attributes?.POSITION, 3); if (!pos) continue;
      const idx = prim.indices === undefined ? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) : read(prim.indices, 1); if (!idx) continue;
      out[part] = solidFromMesh(pos, idx, res, erode);
    }
    return out;
  } catch { return null; }
}

// ── 자세 (뷰어 setInstanceStates와 같은 계산): 제자리 원점에서 돌리고 → offset만큼 옮긴다. 행렬은 열 우선 3 × 4 (m[0..2] = x열 … m[9..11] = 옮김) ──
type M34 = Float64Array;
const fromT = (t: readonly number[]): M34 => Float64Array.of(t[0]!, t[1]!, t[2]!, t[4]!, t[5]!, t[6]!, t[8]!, t[9]!, t[10]!, t[12]!, t[13]!, t[14]!);
const mul = (a: M34, b: M34): M34 => {
  const o = new Float64Array(12);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]! + (c === 3 ? a[9 + r]! : 0);
  return o;
};
const inv = (m: M34): M34 | null => {
  const a = m[0]!, b = m[3]!, c = m[6]!, d = m[1]!, e = m[4]!, f = m[7]!, g = m[2]!, h = m[5]!, i = m[8]!;
  const A = e * i - f * h, B = f * g - d * i, Cc = d * h - e * g; const det = a * A + b * B + c * Cc; if (Math.abs(det) < 1e-12) return null;
  const r = [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, Cc / det, (b * g - a * h) / det, (a * e - b * d) / det]; // 행 우선 역행렬
  const o = Float64Array.of(r[0]!, r[3]!, r[6]!, r[1]!, r[4]!, r[7]!, r[2]!, r[5]!, r[8]!, 0, 0, 0);
  for (let k = 0; k < 3; k++) o[9 + k] = -(o[k]! * m[9]! + o[3 + k]! * m[10]! + o[6 + k]! * m[11]!);
  return o;
};
function poseOf(rest: M34, s: InstanceState | undefined): M34 {
  if (!s) return rest;
  const [x, y, z, w] = s.rotation; const still = Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-9;
  if (still && !s.offset[0] && !s.offset[1] && !s.offset[2]) return rest;
  const R = still ? Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0) : Float64Array.of(1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0);
  const cx = rest[9]!, cy = rest[10]!, cz = rest[11]!;
  // T(c + offset) · R · T(−c)
  for (let k = 0; k < 3; k++) R[9 + k] = [cx, cy, cz][k]! + s.offset[k]! - (R[k]! * cx + R[3 + k]! * cy + R[6 + k]! * cz);
  return mul(R, rest);
}
const sameState = (a: InstanceState | undefined, b: InstanceState | undefined): boolean => {
  const o = a?.offset ?? [0, 0, 0], p = b?.offset ?? [0, 0, 0]; const q = a?.rotation ?? [0, 0, 0, 1], r = b?.rotation ?? [0, 0, 0, 1];
  return Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) + Math.abs(o[2] - p[2]) < 1e-9 && Math.abs(q[0] - r[0]) + Math.abs(q[1] - r[1]) + Math.abs(q[2] - r[2]) + Math.abs(q[3] - r[3]) < 1e-9;
};
/** 속의 로컬 상자를 자세 m으로 옮긴 축 정렬 상자 */
function boundsOf(s: PartSolid, m: M34, out: Float64Array, o: number): void {
  for (let a = 0; a < 3; a++) {
    let lo = m[9 + a]!, hi = lo;
    for (let c = 0; c < 3; c++) { const p = m[c * 3 + a]! * s.lo[c]!, q = m[c * 3 + a]! * s.hi[c]!; lo += Math.min(p, q); hi += Math.max(p, q); }
    out[o + a] = lo; out[o + 3 + a] = hi;
  }
}
/** k의 속 칸 가운데가 q의 속 안에 든 수 (toQ = q 로컬 ← k 로컬) */
function overlapCount(sk: PartSolid, sq: PartSolid, toQ: M34): number {
  const p = sk.pts; const [nx, ny, nz] = sq.dim; const r = 1 / sq.res; const core = sq.core; let n = 0;
  const m0 = toQ[0]!, m1 = toQ[1]!, m2 = toQ[2]!, m3 = toQ[3]!, m4 = toQ[4]!, m5 = toQ[5]!, m6 = toQ[6]!, m7 = toQ[7]!, m8 = toQ[8]!; const tx = toQ[9]! - sq.min[0], ty = toQ[10]! - sq.min[1], tz = toQ[11]! - sq.min[2];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
    const ix = Math.floor((m0 * x + m3 * y + m6 * z + tx) * r); if (ix < 0 || ix >= nx) continue;
    const iy = Math.floor((m1 * x + m4 * y + m7 * z + ty) * r); if (iy < 0 || iy >= ny) continue;
    const iz = Math.floor((m2 * x + m5 * y + m8 * z + tz) * r); if (iz < 0 || iz >= nz) continue;
    n += core[(iz * ny + iy) * nx + ix]!;
  }
  return n;
}

/**
 * M20: 움직이는 부품(앞 프레임과 자세가 다른 보이는 부품)의 속이 다른 보이는 부품의 속과 겹치는 부피(mm³, 최종 자리의 겹침은 뺀 것)가 minMm3를 넘은 적이 있는 부품 수 ≤ maxParts.
 * 같이 움직이는 부품(자세 변화가 같은 것 — 한 덩어리)끼리는 서로 최종 자리의 관계라 세지 않는다. hits = 부품마다 가장 깊었던 순간 (깊은 것부터)
 */
export function measureMeshPenetration(series: AsmSeries, solids: readonly (PartSolid | null)[] | null): MetricResult & { hits: MeshHit[] } {
  const name = 'Shape penetration'; const none = (why: string) => ({ id: 'M20', name, pass: null, summary: why, values: {}, hits: [] });
  if (!solids) return none('no part shapes');
  const { frames, model } = series; const n = model.instances.length;
  const solid = model.instances.map((i) => (i.part != null && i.transform && i.transform.length >= 16 ? solids[i.part] ?? null : null));
  if (!solid.some(Boolean)) return none('no part shapes');
  const rest = model.instances.map((i, k) => (solid[k] ? fromT(i.transform!) : null)); const restInv = rest.map((m) => (m ? inv(m) : null));
  const restBox = new Float64Array(n * 6); for (let k = 0; k < n; k++) if (solid[k]) boundsOf(solid[k]!, rest[k]!, restBox, k * 6);
  const ids = model.instances.map((i) => i.id); const vox = (k: number) => solid[k]!.res ** 3;
  const restOverlap = new Map<number, number>();
  const atRest = (k: number, q: number) => { const key = k * n + q; let v = restOverlap.get(key); if (v === undefined) { v = restInv[q] ? overlapCount(solid[k]!, solid[q]!, mul(restInv[q]!, rest[k]!)) : 0; restOverlap.set(key, v); } return v; };
  const worst = new Map<number, MeshHit>(); const moved = new Set<number>(); let samples = 0; let deepest = 0;
  const box = new Float64Array(n * 6); const pose: (M34 | null)[] = new Array(n).fill(null);
  for (const sc of series.scenes) {
    if (!sc.assembly) continue;
    for (let f = sc.start + 1; f < sc.start + sc.length; f++) {
      const cur = frames[f]!.inst, prev = frames[f - 1]!.inst; const moving: number[] = [];
      for (let k = 0; k < n; k++) {
        if (!solid[k]) continue; const a = cur[ids[k]!], b = prev[ids[k]!];
        if (a === undefined && b === undefined) continue;
        if (isShown(a) && isShown(b) && !sameState(a, b)) moving.push(k);
      }
      if (!moving.length) continue; const movingSet = new Set(moving);
      // 이 프레임의 자세 · 상자: 상태가 있는 부품만 다시 계산 (나머지는 제자리)
      const touched: number[] = [];
      for (let k = 0; k < n; k++) { const s = cur[ids[k]!]; if (!solid[k] || !s) continue; pose[k] = poseOf(rest[k]!, s); boundsOf(solid[k]!, pose[k]!, box, k * 6); touched.push(k); }
      const B = (k: number) => (pose[k] ? box : restBox);
      for (const k of moving) {
        samples++; moved.add(k); const pk = pose[k] ?? rest[k]!; const bk = B(k); const ko = k * 6;
        for (let q = 0; q < n; q++) {
          if (q === k || !solid[q]) continue; const sq = cur[ids[q]!];
          if (sq && (!isShown(sq) || (sq.opacity !== undefined && sq.opacity < 1))) continue;
          const bq = B(q); const qo = q * 6;
          if (bk[ko]! >= bq[qo + 3]! || bq[qo]! >= bk[ko + 3]! || bk[ko + 1]! >= bq[qo + 4]! || bq[qo + 1]! >= bk[ko + 4]! || bk[ko + 2]! >= bq[qo + 5]! || bq[qo + 2]! >= bk[ko + 5]!) continue;
          if (sameState(cur[ids[k]!], sq) && (cur[ids[k]!] !== undefined || sq !== undefined)) continue; // 한 덩어리로 같이 움직이는 부품
          const qi = pose[q] ? inv(pose[q]!) : restInv[q]; if (!qi) continue;
          const c = overlapCount(solid[k]!, solid[q]!, mul(qi, pk)); if (!c) continue;
          const mm3 = Math.max(0, c - atRest(k, q)) * vox(k); if (mm3 <= C.mesh.minMm3) continue;
          if (mm3 > deepest) deepest = mm3;
          const other = movingSet.has(q) ? 'moving' as const : sq && (sq.offset[0] || sq.offset[1] || sq.offset[2]) ? 'waiting' as const : 'placed' as const;
          const w = worst.get(k); if (!w) worst.set(k, { k, q, frame: f, mm3, frames: 1, other, last: f } as MeshHit & { last: number }); else { const x = w as MeshHit & { last: number }; if (x.last !== f) { x.frames++; x.last = f; } if (mm3 > w.mm3) { w.mm3 = mm3; w.q = q; w.frame = f; w.other = other; } }
        }
      }
      for (const k of touched) pose[k] = null;
    }
  }
  const hits = [...worst.values()].map(({ k, q, frame, mm3, frames, other }) => ({ k, q, frame, mm3, frames, other })).sort((a, b) => b.mm3 - a.mm3 || a.k - b.k);
  const pass = !moved.size ? null : hits.length <= C.mesh.maxParts;
  return { id: 'M20', name, pass, summary: `${hits.length}/${moved.size} parts pass through another part's real shape, deepest ${deepest.toFixed(1)} mm³`, values: { moved: moved.size, hitParts: hits.length, hitFrac: moved.size ? hits.length / moved.size : 0, deepestMm3: deepest, samples }, hits };
}
