// 조립 접근 경로 (순수 기하): 날아오는 부품이 이미 놓인 부품 · 바닥을 뚫지 않는 방향을 부품마다 한 번 고른다.
// evaluate.ts가 장면 단위로 불러(approachOf) 계획과 같이 기억한다 — 프레임마다 계산하지 않는다. 이 파일은 evaluate를 가져오지 않는다 (순환 없음).
//
// 모델: 부품 종류마다 로컬 상자(model.glb 메시 POSITION accessor의 min / max — glTF 필수 필드)를 인스턴스의 최종 transform으로 옮긴 "축 정렬 바깥 상자"를 쓴다.
// 상자는 안쪽으로 shrink만큼 줄여 겹침을 본다 (스터드 맞물림 · 곡면 귀퉁이를 겹침으로 세지 않게). 날아오는 길은 최종 자리에서 시작 자리까지의 스윕(상자를 직선 · 호로 끌고 간 자국)이고,
// 막는 것은 "이 부품보다 먼저 놓이는 부품"(ord가 더 작은 것 + 처음부터 놓여 있는 것)과 모델 바닥(최저 y) 아래뿐이다. 날아가는 부품끼리의 교차는 보지 않는다
import { ASEQ_CONFIG } from '../media-assembly-sequence-config';
import { APPROACH_CONFIG as C } from '../media-approach-config';
import { arcOffset, arcSide } from './motion-engine';
import type { Vec3 } from './schema';

/** 부품 종류의 로컬 상자: [minX, minY, minZ, maxX, maxY, maxZ] (mm, 부품 원점 기준) */
export type Box6 = readonly number[];
export function isBox6(b: unknown): b is Box6 {
  return Array.isArray(b) && b.length === 6 && b.every((v) => typeof v === 'number' && Number.isFinite(v)) && b[0]! <= b[3]! && b[1]! <= b[4]! && b[2]! <= b[5]!;
}

// ── GLB 읽기 (JSON 청크만 — 형식: 12바이트 머리 + [길이 u32, 종류 u32, JSON]) ──
const GLB_MAGIC = 0x46546c67; const CHUNK_JSON = 0x4e4f534a;
/** 머리(앞 20바이트 이상)에서 JSON 청크가 끝나는 바이트 위치. GLB가 아니거나 첫 청크가 JSON이 아니면 null */
export function glbJsonEnd(head: Uint8Array): number | null {
  if (head.length < 20) return null;
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (v.getUint32(0, true) !== GLB_MAGIC || v.getUint32(16, true) !== CHUNK_JSON) return null;
  const len = v.getUint32(12, true);
  return len > 64 * 1024 * 1024 ? null : 20 + len;
}
/**
 * GLB 앞부분(JSON 청크까지)에서 부품 종류별 로컬 상자. litor-pack은 메시마다 extras.part(parts.json parts의 칸)와 POSITION accessor의 min / max를 쓴다.
 * 읽지 못하면 null — 부품 종류마다 못 읽으면 그 칸만 null (그 부품은 예전 방향 그대로)
 */
export function partBoxesFromGlb(bytes: Uint8Array, partCount: number): (Box6 | null)[] | null {
  const end = glbJsonEnd(bytes); if (end === null || bytes.length < end) return null;
  try {
    const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end))) as { meshes?: { extras?: { part?: unknown }; primitives?: { attributes?: { POSITION?: number } }[] }[]; accessors?: { min?: unknown; max?: unknown }[] };
    const out: (Box6 | null)[] = new Array(partCount).fill(null);
    for (const m of doc.meshes ?? []) {
      const part = m.extras?.part; const acc = doc.accessors?.[m.primitives?.[0]?.attributes?.POSITION ?? -1];
      if (typeof part !== 'number' || !Number.isInteger(part) || part < 0 || part >= partCount || !acc || out[part]) continue;
      const mn = acc.min as number[] | undefined; const mx = acc.max as number[] | undefined;
      const box = mn && mx && mn.length === 3 && mx.length === 3 ? [mn[0]!, mn[1]!, mn[2]!, mx[0]!, mx[1]!, mx[2]!] : null;
      if (box && isBox6(box)) out[part] = box;
    }
    return out;
  } catch { return null; }
}

// ── 모델 상자 (인스턴스마다) ──
type ModelLike = { instances: readonly { transform?: readonly number[] | null; part?: number | null }[]; parts?: readonly { box?: Box6 | null }[] };
/** 인스턴스 i의 축 정렬 바깥 상자 = box[6i..6i+5] (모를 때 minX = NaN), shr = 같은 상자를 안쪽으로 shrink만큼 줄인 것 */
export type WorldBoxes = { n: number; box: Float64Array; shr: Float64Array; known: number;
  /** 부품의 실제 방향 (꽂힘 쌍을 짚을 때 — plugsOf): rot[9i..] = 로컬 세 축의 세계 방향(단위 벡터, 축마다 3칸) · half[3i..] = 로컬 축마다 상자의 반 길이 · ctr[3i..] = 상자 가운데 · tilted[i] = 1이면 세계 축과 나란하지 않게 놓인 부품 (지붕 · 비스듬히 돌린 부품) */
  rot: Float64Array; half: Float64Array; ctr: Float64Array; tilted: Uint8Array };
const worlds = new WeakMap<object, WorldBoxes | null>();
/** 모델의 인스턴스 상자들. 아는 상자가 하나도 없으면 null (이 모델은 예전 방향 그대로) */
export function worldBoxesOf(model: ModelLike): WorldBoxes | null {
  const hit = worlds.get(model); if (hit !== undefined) return hit;
  const n = model.instances.length; const box = new Float64Array(n * 6).fill(NaN); const shr = new Float64Array(n * 6).fill(NaN); let known = 0;
  const rot = new Float64Array(n * 9); const half = new Float64Array(n * 3); const ctr = new Float64Array(n * 3); const tilted = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const inst = model.instances[i]!; const t = inst.transform; const b = inst.part != null ? model.parts?.[inst.part]?.box : null;
    if (!t || t.length < 16 || !b || !isBox6(b)) continue;
    const cx = (b[0]! + b[3]!) / 2, cy = (b[1]! + b[4]!) / 2, cz = (b[2]! + b[5]!) / 2; const hx = (b[3]! - b[0]!) / 2, hy = (b[4]! - b[1]!) / 2, hz = (b[5]! - b[2]!) / 2;
    const o = i * 6;
    for (let k = 0; k < 3; k++) {
      const c = t[k]! * cx + t[4 + k]! * cy + t[8 + k]! * cz + t[12 + k]!;
      const h = Math.abs(t[k]!) * hx + Math.abs(t[4 + k]!) * hy + Math.abs(t[8 + k]!) * hz;
      box[o + k] = c - h; box[o + 3 + k] = c + h;
      const s = Math.min(C.shrinkMm + 1e-3, h / 2); // 한 축 길이 2h의 1/4 (+ 부동소수점으로 면이 닿는 것을 겹침으로 세지 않는 1μm)
      shr[o + k] = c - h + s; shr[o + 3 + k] = c + h - s; ctr[i * 3 + k] = c;
    }
    const hs = [hx, hy, hz];
    for (let a = 0; a < 3; a++) { const len = Math.hypot(t[a * 4]!, t[a * 4 + 1]!, t[a * 4 + 2]!) || 1; half[i * 3 + a] = hs[a]! * len; for (let k = 0; k < 3; k++) { const v = t[a * 4 + k]! / len; rot[i * 9 + a * 3 + k] = v; if (Math.abs(v) > C.plug.tiltEps && Math.abs(v) < 1 - C.plug.tiltEps) tilted[i] = 1; } }
    known++;
  }
  const out = known ? { n, box, shr, known, rot, half, ctr, tilted } : null;
  worlds.set(model, out);
  return out;
}

// ── 공간 격자 ──
type Grid = { cell: number; cells: Map<number, number[]>; big: number[] };
const grids = new WeakMap<WorldBoxes, Grid>();
const cellKey = (ix: number, iy: number, iz: number) => ((ix + 4096) * 8192 + (iy + 4096)) * 8192 + (iz + 4096);
const cellOf = (v: number, cell: number) => Math.max(-4095, Math.min(4095, Math.floor(v / cell)));
function gridOf(w: WorldBoxes): Grid {
  const hit = grids.get(w); if (hit) return hit;
  const g = gridOfBoxes(w.shr, w.n);
  grids.set(w, g);
  return g;
}
/** 상자 배열(box[6i..6i+5], 모르면 NaN)의 격자 */
function gridOfBoxes(shr: Float64Array, n: number, only?: (i: number) => boolean): Grid {
  const cell = C.grid.cellMm; const g: Grid = { cell, cells: new Map(), big: [] };
  const w = { shr };
  for (let i = 0; i < n; i++) {
    const o = i * 6; if (Number.isNaN(w.shr[o]!) || (only && !only(i))) continue;
    const x0 = cellOf(w.shr[o]!, cell), y0 = cellOf(w.shr[o + 1]!, cell), z0 = cellOf(w.shr[o + 2]!, cell);
    const x1 = cellOf(w.shr[o + 3]!, cell), y1 = cellOf(w.shr[o + 4]!, cell), z1 = cellOf(w.shr[o + 5]!, cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > C.grid.maxCellsPerBox) { g.big.push(i); continue; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const k = cellKey(x, y, z); const l = g.cells.get(k); if (l) l.push(i); else g.cells.set(k, [i]);
    }
  }
  return g;
}
/**
 * 분해 자리에서 기다리는 부품 (시작 자리가 있는 조립 — Exploded · Floating): off = 인스턴스마다 기다리는 오프셋 (x, y, z) · dep = 그 자리를 떠나는 때 (장면 프레임, 기다리지 않는 부품은 −Infinity).
 * 날아오는 부품은 자기보다 늦게 떠나는(그동안 그 자리에 떠 있는) 부품도 뚫지 않는다 (2026-12-22 — 예전에는 놓인 부품만 보아 떠 있는 부품을 뚫고 지나갔다)
 */
export type WaitingParts = { off: Float64Array; dep: Float64Array };
type WaitCtx = { dep: Float64Array; shr: Float64Array; g: Grid; stamp: Int32Array };
function waitCtxOf(w: WorldBoxes, wt: WaitingParts): WaitCtx {
  const shr = new Float64Array(w.n * 6).fill(NaN);
  for (let i = 0; i < w.n; i++) { if (!(wt.dep[i]! > -Infinity) || Number.isNaN(w.shr[i * 6]!)) continue; for (let k = 0; k < 6; k++) shr[i * 6 + k] = w.shr[i * 6 + k]! + wt.off[i * 3 + (k % 3)]!; }
  return { dep: wt.dep, shr, g: gridOfBoxes(shr, w.n), stamp: new Int32Array(w.n) };
}

// ── 꽂힘 쌍 (스터드가 꽂힌 이웃 — APPROACH_CONFIG.plug) ──
/** of[a].get(b) = 축(0 x · 1 y · 2 z) × 2 + (a가 b의 + 쪽에 있으면 1): a는 그 축의 그 쪽에서만 b에 꽂힐 수 있다 */
export type Plugs = { of: (Map<number, number> | null)[]; pairs: number;
  /** 세계 축이 아닌 꽂힘 축 (기울어진 부품끼리 — 지붕 판 위의 타일): 코드 = (3 + 칸) × 2 + (a가 그 방향의 + 쪽이면 1). 방향은 plugDir(code, dirs) */
  dirs: Vec3[] };
const plugCache = new WeakMap<WorldBoxes, Plugs>();
export function plugsOf(w: WorldBoxes): Plugs {
  const hit = plugCache.get(w); if (hit) return hit;
  const P = C.plug; const b = w.box; const g = gridOfBoxes(b, w.n); const of: (Map<number, number> | null)[] = new Array(w.n).fill(null); let pairs = 0;
  const stamp = new Int32Array(w.n).fill(-1);
  const test = (i: number, q: number) => {
    if (q === i || stamp[q] === i || of[i]?.has(q)) return; stamp[q] = i; const p = i * 6, r = q * 6; let axis = -1;
    for (let k = 0; k < 3; k++) {
      const l = Math.min(b[p + 3 + k]!, b[r + 3 + k]!) - Math.max(b[p + k]!, b[r + k]!);
      if (l <= P.minMm) return; // 닿기만 하거나 떨어져 있다
      if (l <= P.maxMm) { if (axis >= 0) return; axis = k; } // 두 축으로 얇으면 귀퉁이가 스친 것 — 꽂힌 것이 아니다
    }
    if (axis < 0) return; // 깊이 겹친 상자 (곡면 · 경사 — 예전 규칙 overlapsAtRest가 본다)
    const up = b[p + axis]! + b[p + 3 + axis]! > b[r + axis]! + b[r + 3 + axis]! ? 1 : 0;
    (of[i] ??= new Map()).set(q, axis * 2 + up); (of[q] ??= new Map()).set(i, axis * 2 + (1 - up)); pairs++;
  };
  // 기울어진 부품이 낀 쌍 (2026-12-25 — 세계 축 상자는 기울어진 부품에서 부풀어, 안 꽂힌 이웃을 꽂혔다고 짚었다): 두 부품이 함께 가진 로컬 축(스터드 축은 그 둘레로 돌려 꽂을 수 있다)에서만 꽂힌다.
  // 그 축으로 얇게(minMm ~ maxMm) 겹치고, 나머지 두 방향으로는 깊이 겹칠 때. 함께 가진 축이 없으면(경첩 · 클립으로 꺾인 이웃) 꽂힌 것이 아니다
  const dirs: Vec3[] = [];
  const axisOf = (x: number, y: number, z: number): number => { // 방향 → 축 번호 × 2 + (축의 + 쪽이면 1)
    const v = [x, y, z]; for (let k = 0; k < 3; k++) if (Math.abs(v[k]!) > 1 - P.tiltEps) return k * 2 + (v[k]! > 0 ? 1 : 0);
    for (let j = 0; j < dirs.length; j++) { const d = dirs[j]!; const dot = d[0] * x + d[1] * y + d[2] * z; if (Math.abs(dot) > P.parallel) return (3 + j) * 2 + (dot > 0 ? 1 : 0); }
    dirs.push([x, y, z]); return (3 + dirs.length - 1) * 2 + 1;
  };
  const span = (i: number, x: number, y: number, z: number, own: number): [number, number] => { // 방향 (x, y, z)에 비친 상자의 [가운데, 반 길이] — own = 그 방향이 제 로컬 축이면 그 칸 (정확), 아니면 -1 (바깥 상자)
    const c = w.ctr[i * 3]! * x + w.ctr[i * 3 + 1]! * y + w.ctr[i * 3 + 2]! * z; if (own >= 0) return [c, w.half[i * 3 + own]!];
    let h = 0; for (let a = 0; a < 3; a++) h += Math.abs(w.rot[i * 9 + a * 3]! * x + w.rot[i * 9 + a * 3 + 1]! * y + w.rot[i * 9 + a * 3 + 2]! * z) * w.half[i * 3 + a]!; return [c, h];
  };
  const lap = (m: [number, number], k: [number, number]) => Math.min(m[0] + m[1], k[0] + k[1]) - Math.max(m[0] - m[1], k[0] - k[1]);
  const testTilted = (i: number, q: number) => {
    if (q === i || stamp[q] === i || of[i]?.has(q)) return; stamp[q] = i; let ai = -1, aq = -1, thin = 0;
    for (let a = 0; a < 3; a++) { const x = w.rot[i * 9 + a * 3]!, y = w.rot[i * 9 + a * 3 + 1]!, z = w.rot[i * 9 + a * 3 + 2]!;
      for (let c = 0; c < 3; c++) {
        if (Math.abs(x * w.rot[q * 9 + c * 3]! + y * w.rot[q * 9 + c * 3 + 1]! + z * w.rot[q * 9 + c * 3 + 2]!) <= P.parallel) continue;
        const l = lap(span(i, x, y, z, a), span(q, x, y, z, c)); if (l <= P.minMm) return; if (l <= P.maxMm) { thin++; ai = a; aq = c; }
      } }
    if (thin !== 1) return;
    for (let a = 0; a < 3; a++) { if (a === ai) continue; const x = w.rot[i * 9 + a * 3]!, y = w.rot[i * 9 + a * 3 + 1]!, z = w.rot[i * 9 + a * 3 + 2]!; if (lap(span(i, x, y, z, a), span(q, x, y, z, -1)) <= P.maxMm) return; }
    for (let c = 0; c < 3; c++) { if (c === aq) continue; const x = w.rot[q * 9 + c * 3]!, y = w.rot[q * 9 + c * 3 + 1]!, z = w.rot[q * 9 + c * 3 + 2]!; if (lap(span(q, x, y, z, c), span(i, x, y, z, -1)) <= P.maxMm) return; }
    const x = w.rot[i * 9 + ai * 3]!, y = w.rot[i * 9 + ai * 3 + 1]!, z = w.rot[i * 9 + ai * 3 + 2]!; const s = span(i, x, y, z, ai)[0] > span(q, x, y, z, aq)[0] ? 1 : -1; // i가 q에서 멀어지는 쪽
    const code = axisOf(x * s, y * s, z * s);
    (of[i] ??= new Map()).set(q, code); (of[q] ??= new Map()).set(i, code ^ 1); pairs++;
  };
  const pair = (i: number, q: number) => (w.tilted[i] || w.tilted[q] ? testTilted(i, q) : test(i, q));
  for (let i = 0; i < w.n; i++) {
    const o = i * 6; if (Number.isNaN(b[o]!)) continue;
    for (const q of g.big) if (!Number.isNaN(b[q * 6]!)) pair(i, q);
    const x0 = cellOf(b[o]!, g.cell), y0 = cellOf(b[o + 1]!, g.cell), z0 = cellOf(b[o + 2]!, g.cell), x1 = cellOf(b[o + 3]!, g.cell), y1 = cellOf(b[o + 4]!, g.cell), z1 = cellOf(b[o + 5]!, g.cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > C.grid.maxCellsPerBox) continue; // 큰 상자는 상대 쪽 고리(g.big)에서 만난다
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const q of g.cells.get(cellKey(x, y, z)) ?? []) pair(i, q);
  }
  const out = { of, pairs, dirs }; plugCache.set(w, out); return out;
}
/** 꽂힘 코드의 축 방향 (a가 b에서 멀어지는 쪽 — a는 이 방향에서 들어온다) */
export const plugDir = (code: number, dirs: readonly Vec3[] = []): Vec3 => { const a = code >> 1; const s = code & 1 ? 1 : -1; if (a >= 3) { const d = dirs[a - 3] ?? [0, 1, 0]; return [d[0] * s, d[1] * s, d[2] * s]; } const v: [number, number, number] = [0, 0, 0]; v[a] = s; return v; };
/** 제자리에서 (vx, vy, vz) 쪽으로 떠나는(= 그쪽에서 들어오는) 길이 꽂힘 코드와 맞는가 */
export function plugAllows(code: number, vx: number, vy: number, vz: number, dirs: readonly Vec3[] = []): boolean {
  const len = Math.hypot(vx, vy, vz); if (len < 1e-9) return true;
  if (code >> 1 >= 3) { const p = plugDir(code, dirs); return (p[0] * vx + p[1] * vy + p[2] * vz) / len >= C.plug.cos; }
  const d = (code >> 1) === 0 ? vx : (code >> 1) === 1 ? vy : vz;
  return (code & 1 ? d : -d) / len >= C.plug.cos;
}

// ── 스윕 겹침 ──
type Ctx = { w: WorldBoxes; g: Grid; ord: Float64Array; stamp: Int32Array; sid: number; left: number; /** 지금 계산하는 부품의 인스턴스 칸 · 그 (줄인) 상자 가운데 */ self: number; c0: Vec3; /** 덩어리(Submodel — AnimationTrack.lump) 묶음: 인스턴스마다 묶음 번호(0 = 묶음 아님) · 묶음 안의 도착 순서. 지금 계산하는 부품의 묶음 */ grp: LumpGroups | null; selfGrp: number; /** 기다리는 부품 (없으면 놓인 부품만 본다) · 지금 부품이 떠나는 때 */ wait: WaitCtx | null; selfDep: number | null; /** 지금 부품이 옆자리에서 만드는 덩어리의 것일 때 (ApproachReq.shift · done) */ shift: Vec3 | null; done: number; /** 지금 부품의 꽂힘 쌍 (없으면 null) */ plug: Map<number, number> | null; /** 기울어진 꽂힘 축의 방향 (Plugs.dirs) */ dirs: readonly Vec3[]; /** 기울어진 부품이 낀 쌍을 방향 상자로 본다 ("조립" 템플릿의 두 스타일 — 다른 템플릿의 결과는 그대로) */ obb?: boolean };
/** 덩어리 묶음 (한 덩어리의 부품은 그 덩어리 안의 놓인 부품만 막는 것으로 본다 — 덩어리는 다른 곳에서 조립된다) */
export type LumpGroups = { of: Int32Array; ordIn: Float64Array };
/** 두 인스턴스의 (줄인) 상자가 최종 자리에서 겹치는가 — 축 정렬 상자는 곡면 · 경사 · 맞물린 부품의 빈 귀퉁이까지 감싸 원래부터 겹친 쌍이 있다. 그런 쌍은 막는 것으로 세지 않는다 (길이 어디로 나 있어도 상자로는 못 피한다) */
export function overlapsAtRest(w: WorldBoxes, a: number, b: number): boolean {
  const s = w.shr; const p = a * 6, q = b * 6;
  return s[p]! < s[q + 3]! && s[p + 3]! > s[q]! && s[p + 1]! < s[q + 4]! && s[p + 4]! > s[q + 1]! && s[p + 2]! < s[q + 5]! && s[p + 5]! > s[q + 2]!;
}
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

/**
 * 부품 b가 이미 놓여 있으면 부품 a가 제자리에서 (단위) 방향 dir로 dist까지 가는 길이 막히는가 — 아래 sweepOverlap과 같은 규칙(seat 안은 세지 않고, 최종 자리에서 겹친 쌍은 더 파고들 때만)을 부품 둘에만 적용한 것.
 * 순서를 정하는 쪽(guided-order)이 "이것을 먼저 놓으면 저 부품이 제 축으로 못 들어온다"를 미리 봐요
 */
export function blocksPath(w: WorldBoxes, a: number, b: number, dir: Vec3, dist: number): boolean {
  if (dist <= C.seatMm) return false;
  const s = w.shr; const p = a * 6, q = b * 6;
  if (overlapsAtRest(w, a, b) && !approachesRestPair(s, a, b, dir[0], dir[1], dir[2])) return false;
  let lo: number = C.seatMm, hi = dist;
  for (let k = 0; k < 3; k++) {
    const h = (s[p + 3 + k]! - s[p + k]!) / 2; const c = (s[p + k]! + s[p + 3 + k]!) / 2; const min = s[q + k]! - h - c, max = s[q + 3 + k]! + h - c; const d = dir[k]!;
    if (Math.abs(d) < 1e-9) { if (!(min < 0 && max > 0)) return false; continue; }
    const t0 = d > 0 ? min / d : max / d, t1 = d > 0 ? max / d : min / d;
    if (t0 > lo) lo = t0; if (t1 < hi) hi = t1;
    if (hi - lo <= 1e-4) return false;
  }
  return true;
}

const EPS = 1e-9;
/**
 * 최종 자리에서 겹친 쌍: 부품 a가 제자리에서 방향 (vx, vy, vz)로 떠날 때 b와 겹친 길이가 느는 축이 있는가 (있으면 그 방향 길은 b를 더 파고든다).
 * 축 하나의 겹친 길이 = min(hiA + s, hiB) − max(loA + s, loB)는 s에 대해 오르고 → 평평하고 → 내리는 꼴이라, 떠나는 순간(s = 0)에 오르는지만 보면 그 뒤로도 늘지 않는지 알 수 있다 (정확 — 축 정렬 상자)
 */
export function approachesRestPair(s: Float64Array, a: number, b: number, vx: number, vy: number, vz: number): boolean {
  const p = a * 6, q = b * 6; const v = [vx, vy, vz]; const len = Math.hypot(vx, vy, vz) || 1; const e = 1e-6;
  for (let k = 0; k < 3; k++) {
    const d = v[k]! / len; if (Math.abs(d) < 1e-6) continue;
    const loA = s[p + k]!, hiA = s[p + 3 + k]!, loB = s[q + k]!, hiB = s[q + 3 + k]!;
    if (d > 0 ? hiA < hiB - e && loA < loB - e : loA > loB + e && hiA > hiB + e) return true;
  }
  return false;
}
/** 반 크기 h인 상자의 가운데가 p0에서 (vx, vy, vz)만큼 직선으로 갈 때 s의 q번 상자를 h만큼 부풀린 열린 상자 안에 있는 몫 (0 = 지나지 않는다) */
function insideShare(s: Float64Array, q: number, h: Vec3, p0: Vec3, vx: number, vy: number, vz: number): number {
  const o = q * 6; let lo = 0, hi = 1;
  for (let k = 0; k < 3; k++) {
    const a = s[o + k]! - h[k]!, b = s[o + 3 + k]! + h[k]!; const d = k === 0 ? vx : k === 1 ? vy : vz; const at = p0[k]!;
    if (Math.abs(d) < EPS) { if (at <= a || at >= b) return 0; continue; }
    let ta = (a - at) / d, tb = (b - at) / d; if (ta > tb) { const x = ta; ta = tb; tb = x; }
    if (ta > lo) lo = ta; if (tb < hi) hi = tb;
    if (hi - lo <= EPS) return 0;
  }
  return hi - lo;
}
// ── 기울어진 부품의 방향 상자 (2026-12-25 — 지붕처럼 기울어 놓인 부품은 세계 축 상자가 부풀어 이웃을 감싼다: 어느 쪽에서 와도 막힌 것으로 나와 제자리에 나타났다) ──
/** 부품 i의 로컬 축 a 쪽 (줄인) 반 길이 — 세계 축 상자와 같은 여유(shrinkMm, 길이의 1/4까지) */
const obbHalf = (w: WorldBoxes, i: number, a: number): number => { const h = w.half[i * 3 + a]!; return h - Math.min(C.shrinkMm + 1e-3, h / 2); };
/**
 * 방향 상자 a(제자리에서 (ox, oy, oz)만큼 옮긴 곳에서 (vx, vy, vz)만큼 직선으로 간다)가 제자리의 방향 상자 b와 겹쳐 있는 몫 (t ∈ [0, 1] 가운데 — 0 = 지나지 않는다).
 * 분리축 15개(두 상자의 면 축 6 + 모서리끼리의 곱 9)마다 겹치는 t 구간을 내어 모두 겹친 것 — 움직이는 볼록 상자 둘에 정확하다. v = 0이면 그 자리에서 겹치는가(1 또는 0)
 */
function obbShare(w: WorldBoxes, a: number, b: number, ox: number, oy: number, oz: number, vx: number, vy: number, vz: number): number {
  const R = w.rot; const pa = a * 9, pb = b * 9;
  const dx = w.ctr[b * 3]! - w.ctr[a * 3]! - ox, dy = w.ctr[b * 3 + 1]! - w.ctr[a * 3 + 1]! - oy, dz = w.ctr[b * 3 + 2]! - w.ctr[a * 3 + 2]! - oz;
  const ha0 = obbHalf(w, a, 0), ha1 = obbHalf(w, a, 1), ha2 = obbHalf(w, a, 2), hb0 = obbHalf(w, b, 0), hb1 = obbHalf(w, b, 1), hb2 = obbHalf(w, b, 2);
  let lo = 0, hi = 1;
  const axis = (lx: number, ly: number, lz: number): boolean => {
    if (lx * lx + ly * ly + lz * lz < 1e-12) return true; // 나란한 모서리의 곱 — 면 축이 이미 본다
    const r = ha0 * Math.abs(R[pa]! * lx + R[pa + 1]! * ly + R[pa + 2]! * lz) + ha1 * Math.abs(R[pa + 3]! * lx + R[pa + 4]! * ly + R[pa + 5]! * lz) + ha2 * Math.abs(R[pa + 6]! * lx + R[pa + 7]! * ly + R[pa + 8]! * lz)
      + hb0 * Math.abs(R[pb]! * lx + R[pb + 1]! * ly + R[pb + 2]! * lz) + hb1 * Math.abs(R[pb + 3]! * lx + R[pb + 4]! * ly + R[pb + 5]! * lz) + hb2 * Math.abs(R[pb + 6]! * lx + R[pb + 7]! * ly + R[pb + 8]! * lz);
    const d0 = dx * lx + dy * ly + dz * lz, dv = vx * lx + vy * ly + vz * lz; // 겹침 ⇔ |d0 − t·dv| < r
    if (Math.abs(dv) < 1e-12) return Math.abs(d0) < r;
    let t0 = (d0 - r) / dv, t1 = (d0 + r) / dv; if (t0 > t1) { const x = t0; t0 = t1; t1 = x; }
    if (t0 > lo) lo = t0; if (t1 < hi) hi = t1;
    return hi - lo > EPS;
  };
  for (let i = 0; i < 3; i++) { if (!axis(R[pa + i * 3]!, R[pa + i * 3 + 1]!, R[pa + i * 3 + 2]!)) return 0; if (!axis(R[pb + i * 3]!, R[pb + i * 3 + 1]!, R[pb + i * 3 + 2]!)) return 0; }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const ax = R[pa + i * 3]!, ay = R[pa + i * 3 + 1]!, az = R[pa + i * 3 + 2]!, bx = R[pb + j * 3]!, by = R[pb + j * 3 + 1]!, bz = R[pb + j * 3 + 2]!;
    if (!axis(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)) return 0;
  }
  return hi - lo;
}

const POLY_A = new Float64Array(48), POLY_B = new Float64Array(48);
/** 볼록 다각형(src의 n점)을 반공간 p·(nx, ny, nz) ≤ d 로 자른다 → dst, 남은 점 수 */
function clipPoly(src: Float64Array, n: number, dst: Float64Array, nx: number, ny: number, nz: number, d: number): number {
  let m = 0; let px = src[(n - 1) * 3]!, py = src[(n - 1) * 3 + 1]!, pz = src[(n - 1) * 3 + 2]!; let pd = px * nx + py * ny + pz * nz - d;
  for (let i = 0; i < n; i++) {
    const x = src[i * 3]!, y = src[i * 3 + 1]!, z = src[i * 3 + 2]!; const dd = x * nx + y * ny + z * nz - d;
    if (pd <= 0 !== dd <= 0) { const t = pd / (pd - dd); dst[m * 3] = px + (x - px) * t; dst[m * 3 + 1] = py + (y - py) * t; dst[m * 3 + 2] = pz + (z - pz) * t; m++; }
    if (dd <= 0) { dst[m * 3] = x; dst[m * 3 + 1] = y; dst[m * 3 + 2] = z; m++; }
    px = x; py = y; pz = z; pd = dd;
  }
  return m;
}
/** 상자 p(중심 c)의 여섯 면을 상자 q(중심 e)로 자른 조각들의 Σ (면 법선 · 면 위의 점) × 넓이 — 발산 정리의 한쪽 몫 (× 1/3 = 부피). eps: 겹쳐 놓인 면을 한 번만 세게 한쪽은 닫힌(+), 다른 쪽은 열린(−) 반공간으로 자른다 */
function clippedFaces(w: WorldBoxes, p: number, q: number, cx: number, cy: number, cz: number, ex: number, ey: number, ez: number, eps: number): number {
  const R = w.rot; const pp = p * 9, pq = q * 9; let sum = 0;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3, k = (i + 2) % 3; const hi = obbHalf(w, p, i), hj = obbHalf(w, p, j), hk = obbHalf(w, p, k);
    const ax = R[pp + i * 3]!, ay = R[pp + i * 3 + 1]!, az = R[pp + i * 3 + 2]!; const jx = R[pp + j * 3]! * hj, jy = R[pp + j * 3 + 1]! * hj, jz = R[pp + j * 3 + 2]! * hj; const kx = R[pp + k * 3]! * hk, ky = R[pp + k * 3 + 1]! * hk, kz = R[pp + k * 3 + 2]! * hk;
    for (let sg = -1; sg <= 1; sg += 2) {
      const fx = cx + sg * hi * ax, fy = cy + sg * hi * ay, fz = cz + sg * hi * az; let src = POLY_A, dst = POLY_B;
      src[0] = fx + jx + kx; src[1] = fy + jy + ky; src[2] = fz + jz + kz; src[3] = fx - jx + kx; src[4] = fy - jy + ky; src[5] = fz - jz + kz;
      src[6] = fx - jx - kx; src[7] = fy - jy - ky; src[8] = fz - jz - kz; src[9] = fx + jx - kx; src[10] = fy + jy - ky; src[11] = fz + jz - kz;
      let n = 4;
      for (let m = 0; m < 3 && n >= 3; m++) {
        const bx = R[pq + m * 3]!, by = R[pq + m * 3 + 1]!, bz = R[pq + m * 3 + 2]!; const e = ex * bx + ey * by + ez * bz; const h = obbHalf(w, q, m) + eps;
        n = clipPoly(src, n, dst, bx, by, bz, e + h); let t = src; src = dst; dst = t; if (n < 3) break;
        n = clipPoly(src, n, dst, -bx, -by, -bz, h - e); t = src; src = dst; dst = t;
      }
      if (n < 3) continue;
      let vx = 0, vy = 0, vz = 0; // 넓이 벡터 × 2
      for (let a = 0; a < n; a++) { const b = (a + 1) % n; const x0 = src[a * 3]!, y0 = src[a * 3 + 1]!, z0 = src[a * 3 + 2]!, x1 = src[b * 3]!, y1 = src[b * 3 + 1]!, z1 = src[b * 3 + 2]!; vx += y0 * z1 - z0 * y1; vy += z0 * x1 - x0 * z1; vz += x0 * y1 - y0 * x1; }
      sum += (sg * (cx * ax + cy * ay + cz * az) + hi) * 0.5 * Math.abs(vx * ax + vy * ay + vz * az);
    }
  }
  return sum;
}
/**
 * 방향 상자 a(da만큼 옮긴 자리)의 부피 가운데 방향 상자 b(db만큼 옮긴 자리) 안에 든 몫 (0 ~ 1, 줄인 상자 · 정확한 값: 겹친 다면체의 겉은 a의 면을 b로 자른 것과 b의 면을 a로 자른 것이다).
 * 기울어진 부품의 관통을 재는 쪽(지표 M1)과 길을 찾는 쪽(sweepOverlap의 겹친 쌍)이 같이 쓴다 — 세계 축 상자의 겹친 부피는 기울어진 부품에서 부품이 아닌 빈 귀퉁이까지 센다.
 * 표본을 찍어 세면(5 × 5 × 5) 나란히 미끄러지는 상자에서 표본 줄이 경계를 넘을 때마다 몫이 한 칸씩 튀어, 겹침이 그대로인 길도 더 파고든 것으로 보였다
 */
export function obbInsideFrac(w: WorldBoxes, a: number, b: number, da: readonly number[], db: readonly number[] = ZERO): number {
  const ox = da[0]! - db[0]!, oy = da[1]! - db[1]!, oz = da[2]! - db[2]!;
  if (obbShare(w, a, b, ox, oy, oz, 0, 0, 0) <= 0) return 0;
  const cx = w.ctr[a * 3]! + ox - w.ctr[b * 3]!, cy = w.ctr[a * 3 + 1]! + oy - w.ctr[b * 3 + 1]!, cz = w.ctr[a * 3 + 2]! + oz - w.ctr[b * 3 + 2]!; // b의 중심이 원점
  const vol = (clippedFaces(w, a, b, cx, cy, cz, 0, 0, 0, 1e-9) + clippedFaces(w, b, a, 0, 0, 0, cx, cy, cz, -1e-9)) / 3;
  const va = 8 * obbHalf(w, a, 0) * obbHalf(w, a, 1) * obbHalf(w, a, 2);
  return va > 0 ? Math.max(0, Math.min(1, vol / va)) : 0;
}

/**
 * 상자(반 크기 h, 가운데가 p0 → p1로 직선으로 옮겨 간 자국)가 ord가 ordP보다 작은 부품의 상자와 겹친 길이의 합 (mm). 0이면 막히지 않았다.
 * 겹침 = 가운데가 "그 상자를 h만큼 부풀린 열린 상자" 안을 지나는 길이 (슬랩 방법) — 면이 닿기만 하는 것은 겹침이 아니다
 */
function sweepOverlap(c: Ctx, ordP: number, h: Vec3, p0: Vec3, p1: Vec3, stepMm?: number): number {
  const vx = p1[0] - p0[0], vy = p1[1] - p0[1], vz = p1[2] - p0[2]; const len = Math.hypot(vx, vy, vz);
  const cell = c.g.cell; const m = Math.max(1, Math.ceil(len / (stepMm ?? cell / 2)));
  const sid = ++c.sid; let total = 0; const shr = c.w.shr;
  // 제자리 곁에서 멀어지는 방향 (한쪽 끝이 제자리에서 seat 안이면) — 겹친 쌍(overlapsAtRest)의 판정에 쓴다. 둘 다 멀면 null
  const c0 = c.c0; const d0 = Math.hypot(p0[0] - c0[0], p0[1] - c0[1], p0[2] - c0[2]), d1 = Math.hypot(p1[0] - c0[0], p1[1] - c0[1], p1[2] - c0[2]); const near = C.seatMm + 1e-6;
  const restDir: Vec3 | null = d0 <= near ? [vx, vy, vz] : d1 <= near ? [-vx, -vy, -vz] : null;
  const test = (q: number) => {
    if (c.stamp[q] === sid) return; c.stamp[q] = sid;
    if (c.selfGrp !== 0 ? c.grp!.of[q] !== c.selfGrp || !(c.grp!.ordIn[q]! < ordP) : !(c.ord[q]! < ordP)) return;
    // 꽂힌 상대가 이미 놓여 있다: 제자리 곁의 구간은 그 축을 따라 상대에서 멀어지는 쪽으로만 — 아니면 스터드가 상대의 몸을 가로질러 지나간다 (줄인 상자는 못 보는 겹침). 구간 전체가 막힌 것으로 센다
    if (c.plug && restDir !== null) { const pc = c.plug.get(q); if (pc !== undefined && !plugAllows(pc, restDir[0], restDir[1], restDir[2], c.dirs)) { c.left--; total += len; return; } }
    // 최종 자리에서 이미 겹친 쌍(곡면 · 경사 · 맞물림의 상자 귀퉁이): 가운데끼리 멀어지는 쪽으로만 가면 겹침이 줄기만 한다 (축 정렬 상자의 겹친 길이는 가운데가 멀어질수록 늘지 않는다) — 그러면 막지 않는다.
    // 한 축이라도 상대 쪽으로 다가가면 상자가 더 파고든다: 그 쌍도 막는 것으로 센다 (2026-12-22 — 예전에는 겹친 쌍을 통째로 건너뛰어 그 이웃을 뚫고 들어왔다)
    // 한쪽 끝이 제자리 곁(seat 안)인 구간만 이 규칙으로 판정한다. 제자리에서 떨어진 구간(분해 자리 → 중간 지점 · 호의 앞쪽, restDir === null)에서는 겹친 쌍을 막지 않는 것으로 본다 —
    // 그 구간 끝이 제자리 바로 밖이면 최종 자리의 정상 겹침(스터드 · 귀퉁이)만으로 막혀, 분해 자리에서 오는 부품 대부분이 제자리 등장으로 떨어진다 (2026-12-23 시험: 겹침을 그대로 세면 cube의 분해 대기 · 거꾸로 · 동시 출발이 깨졌다).
    // 그 구간이 겹친 이웃을 정말 파고드는지는 검증기(penetration.ts restExcess)와 불변식 테스트가 센다
    // 기울어진 부품이 낀 쌍은 방향 상자로 본다 ("조립" 템플릿 — Ctx.obb): 같은 규칙(겹친 쌍은 더 파고들 때만 · 겹친 길이의 합)을 부풀지 않은 상자에
    if (c.obb && (c.w.tilted[c.self] || c.w.tilted[q])) {
      const ox = p0[0] - c0[0], oy = p0[1] - c0[1], oz = p0[2] - c0[2];
      if (obbShare(c.w, c.self, q, 0, 0, 0, 0, 0, 0) > 0) {
        if (restDir === null) return;
        // 최종 자리에서 겹친 쌍 (핀과 구멍 · 곡면에 얹힌 판): 서로 다른 방향으로 놓인 상자는 떠나는 면 축만으로는 더 파고드는지 알 수 없다 — 제자리(seat 안쪽 포함)에서 먼 쪽 끝으로 가며
        // 겹친 부피의 몫이 제자리보다 느는지 직접 본다 (지표 M1이 재는 것과 같은 값). 늘면 꽂힘 규칙처럼 길 전체가 막힌 것이다: 겹친 길이만 세면 몇 mm뿐이라 허용 겹침 안으로 들어와 그대로 뚫고 지나갔다
        const fx = d0 <= near ? ox + vx : ox, fy = d0 <= near ? oy + vy : oy, fz = d0 <= near ? oz + vz : oz; const far = Math.hypot(fx, fy, fz);
        const n = Math.max(2, Math.min(C.obb.restSteps, Math.ceil(far / C.obb.restStepMm))); const k = Math.min(1, (n * C.obb.restStepMm) / (far || 1)); const was = obbInsideFrac(c.w, c.self, q, ZERO, ZERO);
        for (let i = 1; i <= n; i++) { const f = (i / n) * k; c.left--; if (obbInsideFrac(c.w, c.self, q, [fx * f, fy * f, fz * f], ZERO) - was > C.obb.restExcess) { total += len; return; } }
        return;
      }
      c.left--;
      const lt = obbShare(c.w, c.self, q, ox, oy, oz, vx, vy, vz) * len; if (lt > 1e-4) total += lt;
      return;
    }
    if (overlapsAtRest(c.w, c.self, q)) { if (restDir === null) return; if (!approachesRestPair(shr, c.self, q, restDir[0], restDir[1], restDir[2])) return; }
    c.left--;
    const l = insideShare(shr, q, h, p0, vx, vy, vz) * len; if (l > 1e-4) total += l;
  };
  /** p에서 출발해 같은 길을 훑으며 g의 상자마다 fn. charge = 표본마다 예산을 깎는다 (기다리는 부품은 깎지 않는다) */
  const walk = (g: Grid, p: Vec3, fn: (q: number) => void, charge = true) => {
    for (const q of g.big) fn(q);
    for (let i = 0; i <= m; i++) {
      if (c.left <= 0) break;
      const f = i / m; const x = p[0] + vx * f, y = p[1] + vy * f, z = p[2] + vz * f;
      const x0 = cellOf(x - h[0], cell), x1 = cellOf(x + h[0], cell), y0 = cellOf(y - h[1], cell), y1 = cellOf(y + h[1], cell), z0 = cellOf(z - h[2], cell), z1 = cellOf(z + h[2], cell);
      for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) { const l = g.cells.get(cellKey(ix, iy, iz)); if (l) for (const q of l) fn(q); }
      if (charge) c.left--;
    }
  };
  walk(c.g, p0, test);
  const W = c.wait;
  if (W && c.selfDep !== null) {
    const ws = W.shr;
    walk(W.g, p0, (q) => {
      if (W.stamp[q] === sid) return; W.stamp[q] = sid;
      if (q === c.self || !(W.dep[q]! > c.selfDep!) || overlapsAtRest(c.w, c.self, q)) return;
      c.left--;
      const l = insideShare(ws, q, h, p0, vx, vy, vz) * len; if (l > 1e-4) total += l;
    }, false);
  }
  // 옆자리에서 만드는 덩어리의 부품: 화면의 실제 길은 shift만큼 옮긴 곳이다 — 거기에서는 덩어리 밖의 이미 완성된 부품도 뚫지 않는다 (제자리 겹침 허용은 없다: 서로 떨어진 자리다)
  if (c.shift) {
    const at: Vec3 = [p0[0] + c.shift[0], p0[1] + c.shift[1], p0[2] + c.shift[2]]; const own = ++c.sid;
    walk(c.g, at, (q) => {
      if (c.stamp[q] === own) return; c.stamp[q] = own;
      if (c.grp!.of[q] === c.selfGrp || !(c.ord[q]! < c.done)) return;
      c.left--;
      const l = insideShare(shr, q, h, at, vx, vy, vz) * len; if (l > 1e-4) total += l;
    });
  }
  return total;
}

/** 방향 후보: 정한 방향 → 위 → 기울인 위(방위마다) → 옆(방위마다). 방위는 정한 방향의 수평 쪽(없으면 radial, 그것도 없으면 +x)에서 가까운 순서 */
export function approachCandidates(d0: Vec3, radial: Vec3 | null): Vec3[] {
  const out: Vec3[] = [d0];
  const add = (d: Vec3) => { if (!out.some((o) => o[0] * d[0] + o[1] * d[1] + o[2] * d[2] > 0.9999)) out.push(d); };
  add([0, 1, 0]);
  const hd = Math.hypot(d0[0], d0[2]); const hr = radial ? Math.hypot(radial[0], radial[2]) : 0;
  const az0 = hd > 0.3 ? Math.atan2(d0[2], d0[0]) : hr > 1e-6 ? Math.atan2(radial![2], radial![0]) : 0;
  const N = C.candidates.azimuths; const step = (Math.PI * 2) / N;
  const az: number[] = [az0]; for (let j = 1; az.length < N; j++) { az.push(az0 + j * step); if (az.length < N) az.push(az0 - j * step); }
  for (const deg of C.candidates.tiltDeg) { const e = (deg * Math.PI) / 180; for (const a of az) add([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]); }
  for (const a of az) add([Math.cos(a), 0, Math.sin(a)]);
  return out;
}

export type ApproachReq = {
  /** model.instances의 칸 */ idx: number;
  /** 이 부품의 도착 순서 (obstacle은 이보다 작은 ord만) */ ord: number;
  /** 정한 방향 (단위 벡터 — evaluate unitDir) */ dir: Vec3; /** 이동 거리 (mm) */ dist: number;
  /** 호의 부푸는 비율 (path.bulge, 없으면 0) */ bulge: number; /** 모델 가운데 → 단위 가운데 (호의 쪽을 정한다) */ radial: Vec3 | null;
  /** 덩어리 묶음 번호 (LumpGroups.of와 같은 번호 — 있으면 ord는 묶음 안의 도착 순서) */ group?: number;
  /** 옆자리에서 만드는 덩어리: 제자리에서 본 옆자리 오프셋 — 그 자리로 옮긴 길이 이미 완성된 부품도 지나지 않아야 한다 */ shift?: Vec3;
  /** shift가 있을 때: 덩어리 밖에서 도착 순서(ord)가 이보다 작은 부품이 그때 이미 완성돼 있다 */ done?: number;
  /** 이 부품의 바닥 높이 (제자리 좌표) — 옆자리에서 만드는 덩어리는 낮춰 놓인 만큼 바닥이 올라와 있다. 없으면 solveApproaches의 floorY */ floorY?: number;
  /** true = 방향을 바꾸지 않는다 (분해 자리에서 시작하는 조립 — dir · dist가 곧 분해 자리 → 제자리 직선): 후보 · 호 · 바닥 검사 없이 그 직선이 막혔는지만 본다 */ fixed?: boolean;
  /** 분해 자리를 떠나는 때 (장면 프레임 — WaitingParts.dep와 같은 시계). 있으면 그보다 늦게 떠나는 기다리는 부품도 막는 것으로 본다 */ dep?: number;
  /** true = 분해 자리가 제자리라 움직이지 않는 부품과 겹치는 부품(heldInPlace) — 날아오지 않고 제자리에서 나타난다 */ held?: boolean;
  /** 끼우는 축 후보 (AnimationTrack.insert — 부품 자신의 로컬 축, 앞의 것부터): 있으면 방향 후보가 이 목록뿐이다 (위 · 기울인 위 · 옆 후보를 쓰지 않는다). dir은 axes[0]이다 */ axes?: readonly Vec3[];
  /** fixed일 때만 (바닥에 펼친 자리 — AssembleStart 'table'): 길이 펼친 자리 → 들어 올린 점(liftPoint) → via → 제자리의 세 구간이다. 값 = 들어 올리는 높이 (제자리에서 본 y 오프셋 — 펼쳐 둔 다른 부품 위) */ lift?: number;
  /** fixed일 때: 분해 자리 → via → 제자리 (via = 제자리에서 본 중간 지점의 오프셋 — 없으면 분해 자리까지 직선) · reach = 다른 길을 찾을 때 마지막 구간 길이의 기본 (mm) */ via?: Vec3; reach?: number;
};
/** dir = 쓸 방향, arc = 호의 부푸는 정도에 곱할 비율 (1 = 그대로, 0 = 직선) */
export type Approach = { dir: Vec3; arc: number; /** 어느 방향도 막혀 날아오지 않는다 — 제자리에 불투명하게 나타난다 (APPROACH_CONFIG.inplace.popAt — 비치지 않는다) */ inplace?: true;
  /** 막힌 방향에서 처음 부딪히기 전까지의 짧은 길이 (mm): 이 길이만 직선으로 미끄러져 들어온다 (없으면 요청 거리 그대로) */ dist?: number;
  /** 분해 자리에서 시작하는 조립인데 그 길이 모두 막혔다: 분해 자리에 떠 있지 않고(기다리는 동안 숨는다) dir · dist의 짧은 직선으로 들어온다 */ loose?: true;
  /** 분해 자리에서 시작하는 조립만: 막힌 기본 길 대신 쓸 중간 지점 (제자리에서 본 오프셋 — 분해 자리 → via → 제자리) */ via?: Vec3 };

/**
 * 부품마다 방향 · 호 정도를 고른다. ord: 인스턴스마다 도착 순서 (처음부터 놓인 것 −1, 장면에서 늘 가려진 것 Infinity). 반환은 reqs와 같은 순서 —
 * null = 정한 방향 그대로 (막히지 않았거나, 상자를 모르거나, 예산이 떨어졌다)
 */
/** 바닥에 펼친 자리에서 오는 길의 들어 올린 점 (제자리에서 본 오프셋): 펼친 자리 e 바로 위, 높이는 via와 lift 가운데 높은 쪽 — 거기서 via까지 옆으로 간 뒤 내려앉는다 */
export const liftPoint = (e: Vec3, via: Vec3, lift: number): Vec3 => [e[0], Math.max(via[1], lift, e[1]), e[2]];
/** 분해 자리에서 시작하는 부품: 정한 길(분해 자리 → via → 제자리) 하나를 보고, 막히면 마지막 구간의 방향을 위 → 기울인 위 → 옆으로 바꿔(길이는 reach의 1 · 2 · 4배) 막히지 않는 첫 길을 쓴다. 분해 자리는 그대로다 */
function solveFixed(ctx: Ctx, r: ApproachReq, h: Vec3, c0: Vec3): Approach | null {
  if (r.held) return { dir: r.dir, arc: 0, inplace: true as const };
  const L = r.dist; const seat = C.seatMm; const e: Vec3 = [r.dir[0] * L, r.dir[1] * L, r.dir[2] * L];
  const abs = (v: Vec3): Vec3 => [c0[0] + v[0], c0[1] + v[1], c0[2] + v[2]];
  const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]); return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : r.dir; };
  // 긴 직선 길이에서도 상자가 빈틈없이 훑도록 표본 간격을 상자 너비 이하로 (일반 조립의 격자 반 칸보다 촘촘)
  const step = Math.max(1, Math.min(C.grid.cellMm / 2, 1.5 * ASEQ_CONFIG.explode.acceptOverlapMm)); // 허용 겹침 길이보다 성긴 표본은 모서리를 스치는 겹침을 놓친다
  const score = (via: Vec3): number => {
    const u = unit(via); const end: Vec3 = [c0[0] + u[0] * seat, c0[1] + u[1] * seat, c0[2] + u[2] * seat];
    const last = sweepOverlap(ctx, r.ord, h, abs(via), end, step);
    if (r.lift !== undefined) { const p1 = liftPoint(e, via, r.lift); const far = C.grid.cellMm / 2; return last + sweepOverlap(ctx, r.ord, h, abs(p1), abs(via), far) + sweepOverlap(ctx, r.ord, h, abs(e), abs(p1), far); } // 긴 구간은 격자 반 칸마다 (겹친 길이는 상자마다 정확히 센다 — 표본은 지나는 칸을 찾을 뿐이다)
    return via === e || (via[0] === e[0] && via[1] === e[1] && via[2] === e[2]) ? last : last + sweepOverlap(ctx, r.ord, h, abs(e), abs(via), step);
  };
  const first = r.via ?? e; let best = first; let bestScore = score(first);
  if (bestScore > 0 && r.reach) {
    const hr = Math.hypot(e[0], e[2]);
    // 꽂힌 상대가 있으면 그 축 방향을 먼저 본다 (그 밖의 방향은 상대가 놓여 있는 한 막힌 것으로 센다)
    const plugFirst: Vec3[] = []; for (const code of ctx.plug?.values() ?? []) { const d = plugDir(code, ctx.dirs); if (!plugFirst.some((x) => x[0] === d[0] && x[1] === d[1] && x[2] === d[2])) plugFirst.push(d); }
    search: for (const d of [...plugFirst, ...approachCandidates([0, 1, 0], hr > 1e-6 ? e : null).slice(1)]) for (const k of [1, 2, 3, 4, 6]) {
      if (ctx.left <= 0) break search;
      const via: Vec3 = [d[0] * r.reach * k, d[1] * r.reach * k, d[2] * r.reach * k]; const sc = score(via);
      if (sc < bestScore - 1e-9) { best = via; bestScore = sc; if (sc === 0) break search; }
    }
  }
  if (bestScore > (ctx.plug ? 0 : ASEQ_CONFIG.explode.acceptOverlapMm)) return { dir: r.dir, arc: 0, inplace: true as const }; // 꽂힘 규칙을 볼 때는 조금도 겹치지 않는 길만 (solveApproaches의 두 번 풀기)
  return best === first ? null : { dir: unit(best), arc: 0, via: best };
}
/** unplugged = 꽂힘 규칙(plugsOf)을 지키는 길이 없어 그 규칙 없이 푼 부품의 수 — 스터드가 이웃을 스칠 수 있는 부품 (지표 M20이 잰다) */
export type ApproachStats = { parts: number; keptUserDir: number; rerouted: number; blocked: number; skipped: number; boxTests: number; unplugged?: number };
export function solveApproaches(w: WorldBoxes, ord: Float64Array, floorY: number, reqs: readonly ApproachReq[], stats?: ApproachStats, grp: LumpGroups | null = null, waiting: WaitingParts | null = null): (Approach | null)[] {
  const ctx: Ctx = { w, g: gridOf(w), ord, stamp: new Int32Array(w.n), sid: 0, left: C.budget.boxTests, self: -1, c0: [0, 0, 0], grp, selfGrp: 0, wait: waiting ? waitCtxOf(w, waiting) : null, selfDep: null, shift: null, done: 0, plug: null, dirs: [] };
  // 꽂힘 규칙은 "조립" 템플릿의 두 스타일(끼우는 축이 있는 Guided · 바닥에 펼친 Spread)에서 봐요. 놓는 차례가 꽂힘을 어기는 부품(먼저 놓인 꽂힌 이웃이 서로 다른 축 · 쪽에 있어 어느 길로도 못 들어오는 부품)은
  // 그 부품만 예전 풀이로 풀어요 (2026-12-25 — 예전에는 그런 부품이 하나라도 있으면 모델 전체에서 규칙을 껐다). 다른 템플릿의 결과는 그대로
  const asm = reqs.some((r) => r.axes || r.lift !== undefined); ctx.obb = asm; const plugs = asm ? plugsOf(w) : null; let plugOn = false; const clash = plugs ? new Uint8Array(w.n) : null;
  if (plugs) {
    ctx.dirs = plugs.dirs;
    for (const r of reqs) { const m = r.axes || r.lift !== undefined ? plugs.of[r.idx] : null; if (!m) continue; plugOn = true; let code = -1; for (const [q, c] of m) { if (!(ord[q]! < r.ord)) continue; if (code < 0) code = c; else if (code !== c) { clash![r.idx] = 1; break; } } }
    if (!C.plug.perPart && clash!.some((v) => v === 1)) plugOn = false;
  }
  let usePlug = true;
  const one = (r: ApproachReq): Approach | null => {
    if (stats) stats.parts++;
    if (ctx.left <= 0 || Number.isNaN(w.shr[r.idx * 6]!) || !(r.dist > C.seatMm)) { if (stats) stats.skipped++; return null; }
    ctx.self = r.idx; ctx.selfGrp = r.group ?? 0; ctx.selfDep = r.dep ?? null; ctx.shift = grp && r.group ? r.shift ?? null : null; ctx.done = r.done ?? 0; const o = r.idx * 6; const s = w.shr;
    ctx.plug = usePlug && plugOn && plugs && !clash![r.idx] && (r.axes || r.lift !== undefined) ? plugs.of[r.idx] ?? null : null;
    const h: Vec3 = [(s[o + 3]! - s[o]!) / 2, (s[o + 4]! - s[o + 1]!) / 2, (s[o + 5]! - s[o + 2]!) / 2];
    const c0: Vec3 = [(s[o]! + s[o + 3]!) / 2, (s[o + 1]! + s[o + 4]!) / 2, (s[o + 2]! + s[o + 5]!) / 2];
    ctx.c0 = c0;
    const floor = r.floorY ?? floorY;
    const bottomRel = w.box[o + 1]! - c0[1]; // 원래 상자 아래면 − 가운데 높이
    const solveLoose = (rq: ApproachReq, Lz: number): Approach => {
      const at2 = (d: Vec3, t: number): Vec3 => [c0[0] + d[0] * t, c0[1] + d[1] * t, c0[2] + d[2] * t];
      const under = (d: Vec3, t: number) => c0[1] + d[1] * t + bottomRel < floor - C.shrinkMm;
      let best: Vec3 = [0, 1, 0]; let bestScore = Infinity;
      const plugFirst: Vec3[] = []; for (const code of ctx.plug?.values() ?? []) { const d = plugDir(code, ctx.dirs); if (!plugFirst.some((x) => x[0] === d[0] && x[1] === d[1] && x[2] === d[2])) plugFirst.push(d); }
      for (const d of [...plugFirst, ...approachCandidates([0, 1, 0], rq.dir[1] < 0.99 ? rq.dir : null)]) {
        const sc = (under(d, Lz) ? C.score.floorPenalty * Lz : 0) + sweepOverlap(ctx, rq.ord, h, at2(d, C.seatMm), at2(d, Lz));
        if (sc < bestScore - 1e-9) { best = d; bestScore = sc; }
        if (sc === 0 || ctx.left <= 0) break;
      }
      if (bestScore <= (ctx.plug ? 0 : ASEQ_CONFIG.explode.acceptOverlapMm)) return { dir: best, arc: 0, dist: Lz, loose: true as const }; // 분해 자리 조립과 같은 엄격한 허용 (스치는 정도만)
      let lo: number = C.seatMm, hi: number = Lz;
      for (let i = 0; i < 12 && hi - lo > 0.5; i++) { const mid = (lo + hi) / 2; if (!under(best, mid) && sweepOverlap(ctx, rq.ord, h, at2(best, C.seatMm), at2(best, mid)) === 0) lo = mid; else hi = mid; }
      return lo >= C.inplace.minSlideMm && lo > C.seatMm ? { dir: best, arc: 0, dist: lo, loose: true as const } : { dir: rq.dir, arc: 0, inplace: true as const };
    };
    const L = r.dist; const seat = C.seatMm;
    const at = (d: Vec3, t: number): Vec3 => [c0[0] + d[0] * t, c0[1] + d[1] * t, c0[2] + d[2] * t];
    // 바닥: 아래로 오는 방향은 시작 자리의 아래면이 바닥(모델 최저 y) 아래에 있으면 막힌다
    const floorHit = (d: Vec3) => (c0[1] + d[1] * L + bottomRel < floor - C.shrinkMm ? C.score.floorPenalty * L : 0);
    const straight = (d: Vec3) => floorHit(d) + sweepOverlap(ctx, r.ord, h, at(d, seat), at(d, L));
    let best: Vec3 = r.dir; let bestScore = Infinity; let bestStraight = Infinity;
    if (r.fixed) {
      const f = solveFixed(ctx, r, h, c0);
      if (!f?.inplace || r.held) return f;
      // 분해 자리에서 오는 길이 모두 막혔다: 그 부품은 분해 자리에 떠 있지 않고(loose) 차례가 되면 막히지 않는 쪽에서 짧게 미끄러져 들어온다 — 제자리에 갑자기 나타나는 부품을 줄인다
      const pd = 2 * Math.hypot(h[0], h[1], h[2]); const Lz = Math.min(r.dist, Math.max(C.reach.minMm, C.reach.loose * pd));
      const lz = solveLoose(r, Lz);
      return lz;
    }
    for (const d of r.axes ?? approachCandidates(r.dir, r.radial)) {
      const sc = straight(d);
      if (sc < bestScore - 1e-9) { best = d; bestScore = sc; bestStraight = sc; }
      if (sc === 0 || ctx.left <= 0) break;
    }
    // 호: 부푼 정도를 줄여 가며 첫 번째로 막히지 않는 것
    let arc = 1;
    if (r.bulge !== 0) {
      const side = arcSide(best, r.radial); const lmin = seat / L; const S = C.arc.segments;
      let arcBest = Infinity;
      for (const sc of C.arc.scales) {
        let score: number;
        if (sc === 0) score = bestStraight;
        else {
          const pts: Vec3[] = [];
          for (let i = 0; i <= S; i++) { const left = 1 - (1 - lmin) * (i / S); const off = arcOffset([best[0] * L * left, best[1] * L * left, best[2] * L * left], side, r.bulge * sc, L, left); pts.push([c0[0] + off[0], c0[1] + off[1], c0[2] + off[2]]); }
          score = 0; for (let i = 0; i < S; i++) score += sweepOverlap(ctx, r.ord, h, pts[i]!, pts[i + 1]!);
        }
        if (score < arcBest - 1e-9) { arcBest = score; arc = sc; }
        if (score === 0) break;
      }
    }
    if (stats) { if (bestScore > 0) stats.blocked++; else if (best === r.dir) stats.keptUserDir++; else stats.rerouted++; }
    if (bestScore > (ctx.plug ? 0 : C.inplace.blockedMm)) {
      // 어느 방향도 막혔다: 가장 덜 막힌 방향에서 처음 부딪히기 전까지 비어 있는 길이(이분 탐색)만큼 짧게 미끄러져 들어온다 — 그것도 짧으면 제자리에 나타난다
      let lo: number = seat, hi: number = L;
      if (sweepOverlap(ctx, r.ord, h, at(best, seat), at(best, lo + 1e-3)) === 0) {
        for (let i = 0; i < 12 && hi - lo > 0.5; i++) { const mid = (lo + hi) / 2; if (!(c0[1] + best[1] * mid + bottomRel < floor - C.shrinkMm) && sweepOverlap(ctx, r.ord, h, at(best, seat), at(best, mid)) === 0) lo = mid; else hi = mid; }
      }
      return lo >= C.inplace.minSlideMm && lo > seat ? { dir: best, arc: 0, dist: lo } : { dir: r.dir, arc: 0, inplace: true as const };
    }
    return best === r.dir && arc === 1 ? null : { dir: best, arc };
  };
  // 두 번 풀기: 먼저 꽂힘 규칙을 지키면서 조금도 겹치지 않는 길을 찾고, 없으면(제자리 등장이나 짧게 미끄러지기로 떨어지면) 그 규칙 없이 예전처럼 풀어요.
  // 꽂힘 규칙 때문에 다른 부품을 더 깊이 뚫는 길을 고르는 일이 없고, 순서로도 못 푼 부품은 갑자기 나타나는 대신 스터드 높이만큼 스치며 들어와요 (그 수는 stats.unplugged — 지표 M20이 잰다)
  const res = reqs.map((r) => {
    usePlug = true; const keep = stats ? { ...stats } : null; const a = one(r);
    if (!ctx.plug || r.held || a === null || !(a.inplace || (a.dist !== undefined && !a.loose))) return a;
    const after = stats ? { ...stats } : null; if (stats && keep) Object.assign(stats, keep);
    usePlug = false; const b = one(r); usePlug = true;
    if (!b?.inplace) { if (stats) stats.unplugged = (stats.unplugged ?? 0) + 1; return b; }
    if (stats && after) Object.assign(stats, after);
    return a;
  });
  if (stats) stats.boxTests = C.budget.boxTests - ctx.left;
  return res;
}
