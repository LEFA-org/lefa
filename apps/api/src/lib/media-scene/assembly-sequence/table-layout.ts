// 바닥에 펼친 자리 ("퍼져서 모이기" 재설계 2026-12-24 — AssembleStart 'table'): 모든 부품이 모델 옆 바닥에 겹치지 않게 가지런히 놓여 있다가 차례에 집혀 제자리로 옮겨 간다.
// 순수 · 결정적 (난수 없음). 입력은 모델과 "떠나는 순서 · 묶음 번호 · 어느 쪽"(TableSpec — evaluate가 장면의 table 트랙들에서 읽는다)뿐이라, 저장된 장면은 순서를 만드는 코드가 바뀌어도 같은 자리다.
//
// 배치 규칙:
//   · 부품은 제 방향 그대로 놓는다 (돌리지 않는다). 자리는 부품의 축 정렬 상자로 잡아 서로 겹치지 않는다.
//   · 묶음(bag)마다 구획 하나. 먼저 조립하는 묶음이 모델에서 가장 멀다 — 먼 구획부터 비어서 남은 부품이 늘 모델 곁에 있고, 화면이 모델 쪽으로 조여 든다.
//   · 구획 안에서는 같은 부품 · 같은 색 · 같은 크기를 한 줄로 모으고, 낮은 부품은 쌓는다 (먼저 집을 것이 위 — 아래 것을 빼내느라 위 것을 뚫지 않는다). 큰 부품이 모델 쪽 줄이다.
//   · 옮기는 길: 펼친 자리 → 바로 위로 들어 올림(펼쳐 둔 부품들 위) → 제자리 위까지 옆으로 → 내려앉음 (approach.liftPoint · 아래 tablePath).
import { ASEQ_CONFIG } from '../../media-assembly-sequence-config';
import { SPREAD_CONFIG as C } from '../../media-assembly-spread-config';
import { liftPoint, worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import type { Bounds, Vec3 } from '../schema';
import type { ExplodeLayout } from './explode-layout';

export type TableSide = 0 | 1 | 2 | 3;
export type TableSpec = {
  /** 펼친 자리에서 떠나는 순서 (model.instances의 칸). 여기 없는 부품은 펼치지 않는다 (오프셋 0) */ order: readonly number[];
  /** 부품(칸)마다 묶음 번호 (0부터, 없으면 0) */ bag: ArrayLike<number>;
  side: TableSide;
};
export type TableLayout = ExplodeLayout & {
  /** 펼친 부품의 가장 높은 윗면 (y, 모델 공간) */ top: number;
  /** 부품(칸)마다 들어 올리는 높이 (제자리에서 본 y 오프셋): 펼쳐 둔 다른 부품 위로 liftClearMm */ lift: Float64Array;
  /** 묶음마다 그 구획의 상자 (부품이 없는 묶음은 null) · 펼친 자리 전체 상자 (모델 상자는 넣지 않는다) */ bagBounds: (Bounds | null)[]; tray: Bounds | null;
};

/** 펼친 자리가 모델의 어느 쪽인가: 방위 yawDeg(카메라 방위와 같은 규칙 — 0 = +z, 90 = +x)에 가장 가까운 축 */
export const tableSideOf = (yawDeg: number): TableSide => ((((Math.round(yawDeg / 90) % 4) + 4) % 4) as TableSide);

type Item = { i: number; sv: number; su: number; sy: number; kind: string };
type Stack = { items: Item[]; sv: number; su: number; kind: string };

export function tableLayout(model: ModelInfo, spec: TableSpec): TableLayout {
  const T = C.table; const n = model.instances.length; const off = new Float64Array(n * 3); const lift = new Float64Array(n);
  const w = worldBoxesOf(model); const b = model.bounds; const floorY = b.min[1];
  const ua = spec.side === 0 || spec.side === 2 ? 2 : 0; const va = ua === 2 ? 0 : 2; const us = spec.side === 0 || spec.side === 1 ? 1 : -1;
  const diag = Math.max(1, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
  // 부품마다 상자 (모르면 위치 한 점 둘레의 작은 상자)
  const lo = (i: number, a: number): number => { const o = i * 6; if (w && !Number.isNaN(w.box[o]!)) return w.box[o + a]!; const t = model.instances[i]!.transform; return (t && t.length >= 15 ? t[12 + a]! : (b.min[a]! + b.max[a]!) / 2) - (a === 1 ? 0 : T.unknownMm / 2); };
  const size = (i: number, a: number): number => { const o = i * 6; return w && !Number.isNaN(w.box[o]!) ? Math.max(0.1, w.box[o + 3 + a]! - w.box[o + a]!) : T.unknownMm; };
  const known = (i: number) => !!w && !Number.isNaN(w.box[i * 6]!);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const seen = new Uint8Array(n); const order = spec.order.filter((i) => i >= 0 && i < n && !seen[i] && (seen[i] = 1));
  const heights: number[] = []; const widths: number[] = [];
  for (const i of order) if (known(i)) { heights.push(size(i, 1)); widths.push(Math.min(size(i, 0), size(i, 2))); }
  const median = (l: number[], d: number) => (l.length ? [...l].sort((p, q) => p - q)[Math.floor(l.length / 2)]! : d);
  const medianH = median(heights, ASEQ_CONFIG.explode.unknownHeightMm); const gap = Math.max(T.gapMm, median(widths, T.unknownMm) * T.gapFrac);
  // 묶음 → 쌓은 더미
  const bags = new Map<number, Item[]>();
  for (const i of order) { const g = Math.max(0, Math.floor(spec.bag[i] ?? 0)); const inst = model.instances[i]!; const it: Item = { i, sv: size(i, va), su: size(i, ua), sy: size(i, 1), kind: `${inst.part ?? ''}/${inst.color ?? ''}/${r1(size(i, 0))}/${r1(size(i, 1))}/${r1(size(i, 2))}` }; const l = bags.get(g); if (l) l.push(it); else bags.set(g, [it]); }
  const bagNos = [...bags.keys()].sort((p, q) => p - q);
  const stacksOf = (items: Item[]): Stack[] => {
    const by = new Map<string, Item[]>(); for (const it of items) { const l = by.get(it.kind); if (l) l.push(it); else by.set(it.kind, [it]); }
    const out: Stack[] = [];
    for (const [kind, l] of by) {
      const f = l[0]!; const cap = known(f.i) ? Math.max(1, Math.min(T.stack.maxCount, Math.floor(Math.max(T.stack.minMm, Math.min(f.sv, f.su) * T.stack.sideFrac) / f.sy))) : 1;
      // 더미 수를 먼저 정하고 고르게 나눈다 (7개를 4 + 3으로 — 5 + 2보다 가지런하다). 먼저 떠나는 부품이 앞 더미
      const m = Math.ceil(l.length / cap); const per = Math.ceil(l.length / m);
      // 더미의 자리는 그 안에서 가장 큰 부품으로 잡는다 (같은 종류라도 비스듬히 놓인 부품은 상자가 0.1mm 안에서 다르다 — 첫 부품으로 잡으면 이웃 더미와 겹친다)
      for (let k = 0; k < l.length; k += per) { const items = l.slice(k, k + per); out.push({ items, sv: Math.max(...items.map((it) => it.sv)), su: Math.max(...items.map((it) => it.su)), kind }); }
    }
    // 큰 부품부터 (깊이 → 너비), 같은 크기는 같은 부품끼리 이웃하게
    return out.sort((p, q) => q.su - p.su || q.sv - p.sv || (p.kind < q.kind ? -1 : p.kind > q.kind ? 1 : p.items[0]!.i - q.items[0]!.i));
  };
  const all = bagNos.map((g) => stacksOf(bags.get(g)!));
  let area = 0, widest = 0; for (const st of all) for (const s of st) { area += (s.sv + gap) * (s.su + gap); widest = Math.max(widest, s.sv); }
  const modelV = b.max[va]! - b.min[va]!;
  const W = Math.max(widest, modelV * T.widthMin, Math.sqrt(area / T.depthRatio));
  const vMid = (b.min[va]! + b.max[va]!) / 2; const edge = us > 0 ? b.max[ua]! : b.min[ua]!;
  let u = T.aisleFrac * diag; // 모델 가장자리에서 본 깊이 (바깥으로 +)
  let top = floorY; const bagBounds: (Bounds | null)[] = []; let tray: Bounds | null = null;
  const grow = (box: Bounds | null, mn: Vec3, mx: Vec3): Bounds => (box ? { min: box.min.map((x, k) => Math.min(x, mn[k]!)) as Vec3, max: box.max.map((x, k) => Math.max(x, mx[k]!)) as Vec3 } : { min: mn, max: mx });
  // 가까운 구획 = 마지막 묶음
  for (let bi = bagNos.length - 1; bi >= 0; bi--) {
    const g = bagNos[bi]!; const stacks = all[bi]!; let box: Bounds | null = null;
    // 줄 나누기 (선반 채우기), 줄마다 가운데 맞춤
    const rows: Stack[][] = []; let row: Stack[] = []; let used = 0;
    for (const s of stacks) { if (row.length && used + s.sv > W + 1e-6) { rows.push(row); row = []; used = 0; } row.push(s); used += s.sv + gap; }
    if (row.length) rows.push(row);
    for (const r of rows) {
      const depth = Math.max(...r.map((s) => s.su)); const width = r.reduce((x, s) => x + s.sv, 0) + gap * (r.length - 1); let v = vMid - width / 2;
      for (const s of r) {
        // 먼저 떠나는 것이 위 — 아래 것들의 높이를 더해 올린다 (높이가 조금씩 다른 부품이 서로 파고들지 않게)
        const base: number[] = new Array(s.items.length); let h = 0; for (let k = s.items.length - 1; k >= 0; k--) { base[k] = h; h += s.items[k]!.sy; }
        s.items.forEach((it, k) => {
          const y0 = floorY + base[k]!; const uLo = u + (depth - it.su) / 2; // 줄 안에서 깊이 가운데
          const target: Vec3 = [0, 0, 0]; target[va] = v; target[1] = y0; target[ua] = us > 0 ? edge + uLo : edge - uLo - it.su;
          const o = it.i * 3; for (let a = 0; a < 3; a++) off[o + a] = target[a]! - lo(it.i, a) + 0;
          const mn: Vec3 = [target[0], target[1], target[2]]; const mx: Vec3 = [0, 0, 0]; mx[va] = target[va]! + it.sv; mx[1] = y0 + it.sy; mx[ua] = target[ua]! + it.su;
          box = grow(box, mn, mx); top = Math.max(top, y0 + it.sy);
        });
        v += s.sv + gap;
      }
      u += depth + gap;
    }
    bagBounds[g] = box; if (box) tray = grow(tray, (box as Bounds).min, (box as Bounds).max);
    u += gap * (T.bagGap - 1);
  }
  for (let g = 0; g < bagBounds.length; g++) bagBounds[g] ??= null;
  let maxMm = 0; for (const i of order) { maxMm = Math.max(maxMm, Math.hypot(off[i * 3]!, off[i * 3 + 1]!, off[i * 3 + 2]!)); lift[i] = top + T.liftClearMm - lo(i, 1); }
  const bounds: Bounds = tray ? grow(tray, [...b.min] as Vec3, [...b.max] as Vec3) : { min: [...b.min] as Vec3, max: [...b.max] as Vec3 };
  return { off, maxMm, layers: bagNos.length, bounds, clearMm: ASEQ_CONFIG.explode.clearFrac * medianH, top, lift, bagBounds, tray };
}

/** 기본 중간 지점 (제자리에서 본 오프셋): 제자리 바로 위 — 펼쳐 둔 부품 위(lift)와 제자리 위 여유(clearMm) 가운데 높은 쪽. 옮기는 구간이 그 높이에서 수평이다 */
export const tableVia = (layout: Pick<TableLayout, 'clearMm' | 'lift'>, index: number): Vec3 => [0, Math.max(layout.clearMm, layout.lift[index] ?? 0), 0];

/**
 * 길 위의 자리: 펼친 자리 e(left = 1) → 들어 올린 점 → via → 제자리(left = 0). 구간마다 시간 몫이 정해져 있다 (path.lift · carry — 나머지가 내려앉기):
 * 들어 올리고, 빠르게 옮기고, 마지막 몫 동안 끼우는 쪽으로만 내려앉는다 (곡선은 evaluate가 left에 건다). left < 0은 제자리
 */
export function tablePath(e: Vec3, via: Vec3, lift: number, left: number): Vec3 {
  if (left <= 0) return [0, 0, 0];
  const p1 = liftPoint(e, via, lift); const u = 1 - Math.min(1, left); const a = C.path.lift, b = C.path.lift + C.path.carry;
  const mix = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  return u < a ? mix(e, p1, u / a) : u < b ? mix(p1, via, (u - a) / (b - a)) : mix(via, [0, 0, 0], (u - b) / (1 - b));
}

/**
 * 눌러 끼우기(AnimationTrack.seat)가 있는 펼친 자리 부품의 길: 같은 길(펼친 자리 → 들어 올린 점 → via → 제자리)을 남은 길이(mm)로 읽는다 — evaluate가 seat의 시간표(운반 → 정렬 → 누르기 — assembly-sequence/seat)로 남은 길이를 정한다.
 * 마지막 구간(via → 제자리)이 끼우는 쪽이라, 정렬 · 누르기는 그 구간 안에서 일어난다 (hover는 그 구간 길이의 절반을 넘지 않는다 — tableSeatLength의 hoverMax)
 */
export function tableSeatLength(e: Vec3, via: Vec3, lift: number): { total: number; hoverMax: number } {
  const p1 = liftPoint(e, via, lift); const d = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const lv = Math.hypot(via[0], via[1], via[2]);
  return { total: d(e, p1) + d(p1, via) + lv, hoverMax: lv / 2 };
}
export function tableSeatPath(e: Vec3, via: Vec3, lift: number, remain: number): Vec3 {
  if (remain <= 0) return [0, 0, 0];
  const p1 = liftPoint(e, via, lift); const d = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const lv = Math.hypot(via[0], via[1], via[2]);
  const mix = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  if (remain <= lv) return lv > 0 ? mix([0, 0, 0], via, remain / lv) : [0, 0, 0];
  const s2 = d(p1, via); if (remain <= lv + s2) return s2 > 0 ? mix(via, p1, (remain - lv) / s2) : via;
  const s1 = d(e, p1); return s1 > 0 ? mix(p1, e, Math.min(1, (remain - lv - s2) / s1)) : e;
}
