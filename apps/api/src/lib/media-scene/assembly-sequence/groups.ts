// 조립 덩어리 (2026-12-25 주인 결정): 사용자가 "어느 부품들을 한 덩어리로, 어떤 차례로, 어느 각도에서, 얼마나 빠르게" 조립할지 정한다. 고르지 않으면 추천(recommendGroups)대로.
// 저장은 조립 장면의 sequence.settings.groups (SequenceSettings.groups — 선택 필드, 판 그대로). 없으면 지금의 자동 순서와 비트 단위로 같다.
// 이 파일은 순수 · 결정적이다: 추천 · 검증 · 편집(합치기 · 나누기 · 옮기기 · 순서 바꾸기) · 계획(순서와 구역표로 풀기). 화면이 그대로 쓴다. 숫자는 ../../media-assembly-groups-config (TBD).
//
//  순서   : 덩어리 차례는 배열 순서 그대로 (엔진이 바꾸지 않는다). 덩어리 안의 차례는 자동 순서(guidedOrder)에서 그 부품들이 놓이던 차례 — 받침 · 꽂힘 · 안쪽 먼저 · 면 규칙이 덩어리 안에서 그대로 남는다.
//           그래서 추천을 그대로 저장하면 자동 순서와 똑같다. 사용자 순서가 받침을 어기면(받치는 부품이 뒤 덩어리에 있다) 경고 목록(warnings)으로 돌려준다.
//  구역표 : 덩어리 하나 = 조립 구역 하나 (박자 · 카메라 · 지표가 읽는 AssemblyZones와 같은 모양). 블록 경계는 자동 순서의 것을 물려받는다.
//  각도   : view가 각도면 그 덩어리를 놓는 동안 카메라의 방위 · 높이가 그 값에서 움직이지 않는다 (./guided-follow). 'auto'는 지금의 따라가는 카메라.
//  속도   : speed = 그 덩어리의 시간 배율의 역수 (./guided-beat — 간격과 비행이 함께 늘고 준다).
import { ASSEMBLY_GROUPS_CONFIG as C } from '../../media-assembly-groups-config';
import type { ModelInfo } from '../evaluate';
import { guidedOrder, type GuidedOrder } from './guided-order';
import type { View } from './sequential';
import type { AssemblyGroup, AssemblyGroupView, GroupWarning } from './types';
import { assemblyZones, type AssemblyZones } from './zones';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const wrapYaw = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const freshId = (used: ReadonlySet<string>): string => { for (let n = 1; ; n++) if (!used.has(`g${n}`)) return `g${n}`; };

/** 저장 · 입력값 → 고를 수 있는 속도 (가장 가까운 선택지, 모르는 값은 1) */
export function groupSpeedFrom(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 1;
  let best = 1, bd = Infinity; for (const s of C.speeds) { const d = Math.abs(Math.log(v / s)); if (d < bd - 1e-12) { bd = d; best = s; } }
  return best;
}
/** 저장 · 입력값 → 촬영 각도 (방위는 −180 ~ 180으로 접고 높이는 범위로 자른다. 모르는 값은 'auto') */
export function groupViewFrom(v: unknown): AssemblyGroupView {
  if (v && typeof v === 'object') { const { yawDeg, elevationDeg } = v as { yawDeg?: unknown; elevationDeg?: unknown }; if (typeof yawDeg === 'number' && Number.isFinite(yawDeg) && typeof elevationDeg === 'number' && Number.isFinite(elevationDeg)) return { yawDeg: wrapYaw(yawDeg), elevationDeg: clamp(elevationDeg, C.elevationDeg.min, C.elevationDeg.max) }; }
  return 'auto';
}

/**
 * 신뢰할 수 없는 값(저장된 값 · 화면 입력) → 덩어리 목록. 모양이 틀린 항목 · 글자가 아닌 부품 id는 버리고, 같은 부품이 두 덩어리에 있으면 앞 덩어리의 것, id가 없거나 겹치면 새 id, 상한(maxGroups)을 넘는 덩어리는 마지막 덩어리로 합친다.
 * 부품이 없는 덩어리는 그대로 둔다 (화면에서 편집 중일 수 있다 — 계획은 건너뛴다). 덩어리가 하나도 없으면 undefined
 */
export function sanitizeGroups(raw: unknown): AssemblyGroup[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: AssemblyGroup[] = []; const ids = new Set<string>(); const seen = new Set<string>();
  for (const g of raw) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) continue; const r = g as Record<string, unknown>; const parts: string[] = [];
    if (Array.isArray(r.parts)) for (const p of r.parts) { if (typeof p !== 'string' || !p.length || p.length > C.partIdMax || p.includes('\u0000') || seen.has(p) || seen.size >= C.maxPartIds) continue; seen.add(p); parts.push(p); }
    if (out.length >= C.maxGroups) { const last = out[out.length - 1]!; out[out.length - 1] = { ...last, parts: [...last.parts, ...parts] }; continue; }
    let id = typeof r.id === 'string' && r.id.length > 0 && r.id.length <= C.idMax && !r.id.includes('\u0000') ? r.id : ''; if (!id || ids.has(id)) id = freshId(ids);
    ids.add(id);
    const name = typeof r.name === 'string' ? r.name.replace(/\u0000/g, '').trim().slice(0, C.nameMax) : '';
    out.push({ id, ...(name ? { name } : {}), parts, view: groupViewFrom(r.view), speed: groupSpeedFrom(r.speed) });
  }
  return out.length ? out : undefined;
}

// ── 편집 (순수 — 입력을 바꾸지 않는다. 모르는 id는 아무것도 바꾸지 않고 같은 목록을 돌려준다) ──

/** 덩어리 하나의 이름 · 각도 · 속도를 바꾼다 (name: '' 또는 undefined를 주면 이름을 지운다) */
export function updateGroup(groups: readonly AssemblyGroup[], id: string, patch: { name?: string | undefined; view?: AssemblyGroupView; speed?: number }): AssemblyGroup[] {
  return groups.map((g) => {
    if (g.id !== id) return g;
    const { name: _n, ...rest } = g; void _n; const name = 'name' in patch ? (patch.name ?? '').trim().slice(0, C.nameMax) : g.name ?? '';
    return { ...rest, ...(name ? { name } : {}), ...(patch.view !== undefined ? { view: groupViewFrom(patch.view) } : {}), ...(patch.speed !== undefined ? { speed: groupSpeedFrom(patch.speed) } : {}) };
  });
}
/** 합치기: ids의 덩어리들을 그 가운데 가장 앞의 것 하나로 (자리 · 이름 · 각도 · 속도는 가장 앞 덩어리의 것, 부품은 덩어리 차례대로 잇는다) */
export function mergeGroups(groups: readonly AssemblyGroup[], ids: readonly string[]): AssemblyGroup[] {
  const pick = new Set(ids); const hit = groups.filter((g) => pick.has(g.id)); if (hit.length < 2) return [...groups];
  const first = hit[0]!; const merged: AssemblyGroup = { ...first, parts: hit.flatMap((g) => g.parts) };
  return groups.flatMap((g) => (g.id === first.id ? [merged] : pick.has(g.id) ? [] : [g]));
}
/** 나누기: 덩어리 id에서 partIds의 부품을 떼어 바로 뒤에 새 덩어리로 (각도 · 속도는 물려받는다). 뗄 부품이 없거나 전부면 그대로 */
export function splitGroup(groups: readonly AssemblyGroup[], id: string, partIds: readonly string[], o: { newId?: string; name?: string } = {}): AssemblyGroup[] {
  const at = groups.findIndex((g) => g.id === id); if (at < 0) return [...groups];
  const src = groups[at]!; const take = new Set(partIds); const moved = src.parts.filter((p) => take.has(p)); if (!moved.length || moved.length === src.parts.length) return [...groups];
  const used = new Set(groups.map((g) => g.id)); const newId = o.newId && o.newId.length <= C.idMax && !used.has(o.newId) ? o.newId : freshId(used); const name = (o.name ?? '').trim().slice(0, C.nameMax);
  const rest: AssemblyGroup = { ...src, parts: src.parts.filter((p) => !take.has(p)) };
  const made: AssemblyGroup = { id: newId, ...(name ? { name } : {}), parts: moved, view: src.view, speed: src.speed };
  return [...groups.slice(0, at), rest, made, ...groups.slice(at + 1)];
}
/** 부품 옮기기: partIds를 지금 든 덩어리에서 빼서 toId 덩어리의 끝에 넣는다 (목록에 없던 부품도 넣는다) */
export function moveParts(groups: readonly AssemblyGroup[], partIds: readonly string[], toId: string): AssemblyGroup[] {
  if (!groups.some((g) => g.id === toId) || !partIds.length) return [...groups];
  const take = new Set(partIds); const add = [...take];
  return groups.map((g) => { const kept = g.parts.filter((p) => !take.has(p)); return g.id === toId ? { ...g, parts: [...kept, ...add] } : kept.length === g.parts.length ? g : { ...g, parts: kept }; });
}
/** 순서 바꾸기: 덩어리 id를 toIndex 자리로 (범위 밖은 끝으로 자른다) */
export function moveGroup(groups: readonly AssemblyGroup[], id: string, toIndex: number): AssemblyGroup[] {
  const at = groups.findIndex((g) => g.id === id); if (at < 0 || !Number.isFinite(toIndex)) return [...groups];
  const out = [...groups]; const [g] = out.splice(at, 1); out.splice(clamp(Math.round(toIndex), 0, out.length), 0, g!);
  return out;
}

// ── 추천 ──

/** 서브모델 id → 이름의 뿌리 (공통 머리말 · 확장자 · "-step12-3" 꼬리를 뗀다). 맨 위 모델(파일의 첫 서브모델)과 이름이 없는 것은 빠진다 */
function submodelRoots(model: ModelInfo): Map<number, string> {
  const subs = model.submodels ?? []; const out = new Map<number, string>(); if (subs.length < 2) return out;
  const names = subs.map((s) => s.name.replace(/\.(ldr|mpd|dat)$/i, ''));
  let lcp = names[0]!; for (const n of names) { let k = 0; while (k < lcp.length && k < n.length && lcp[k] === n[k]) k++; lcp = lcp.slice(0, k); }
  const cut = Math.max(lcp.lastIndexOf(' '), lcp.lastIndexOf('-'), lcp.lastIndexOf('_'), lcp.lastIndexOf('/')) + 1; // 낱말 가운데를 자르지 않는다
  subs.forEach((s, i) => { if (i === 0) return; const root = names[i]!.slice(cut).replace(/[-_ ]step[\d\-_ ]*$/i, '').trim(); if (root) out.set(s.id, root); });
  return out;
}

/**
 * 추천 덩어리: 지금의 자동 순서를 이어진 구간으로 자른 것 — 그대로 저장하면 자동 순서와 같은 영상이다.
 *  - 조립 구역이 둘 이상이면 구역 하나 = 덩어리 하나 (3 ~ 10개 — ./zones).
 *  - 구역이 하나뿐이면 서브모델이 이어진 구간으로 자르고, 작은 조각은 이웃에 붙이고, 목표 수(recommend.max)를 넘으면 작은 이웃부터 합친다. 자를 것이 없으면 덩어리 하나.
 * 이름: 덩어리 부품의 절반 이상이 한 서브모델 계열이면 그 이름 (같은 이름이 여럿이면 번호를 붙인다). 아니면 이름 없음 (화면이 "덩어리 n"으로 보인다)
 */
export function recommendGroups(model: ModelInfo): AssemblyGroup[] {
  const table = assemblyZones(model); const order = guidedOrder(model, table); const seq = order.seq; const N = seq.length; if (!N) return [];
  let segs: number[] = []; // 구간의 길이들 (순서대로)
  if (order.zone && table.zones.length > 1) { for (let i = 0; i < N; i++) { if (i && order.zone[i] === order.zone[i - 1]) segs[segs.length - 1]!++; else segs.push(1); } }
  else {
    const R = C.recommend; const min = Math.max(R.minParts, Math.ceil(N * R.minShare));
    for (let i = 0; i < N; i++) { if (i && seq[i]!.inst.submodel === seq[i - 1]!.inst.submodel) segs[segs.length - 1]!++; else segs.push(1); }
    // 작은 조각은 앞 조각에 (맨 앞의 것은 뒤 조각에) 붙인다 → 넘치면 가장 작은 이웃 쌍부터 합친다
    const joined: number[] = []; for (const len of segs) { if (joined.length && (len < min || joined[joined.length - 1]! < min)) joined[joined.length - 1]! += len; else joined.push(len); }
    while (joined.length > R.max) { let at = 0, best = Infinity; for (let i = 0; i + 1 < joined.length; i++) { const s = joined[i]! + joined[i + 1]!; if (s < best) { best = s; at = i; } } joined.splice(at, 2, joined[at]! + joined[at + 1]!); }
    segs = joined;
  }
  const roots = submodelRoots(model); const names: (string | undefined)[] = []; const groups: AssemblyGroup[] = []; let lo = 0;
  for (const len of segs) {
    const part = seq.slice(lo, lo + len); lo += len; const tally = new Map<string, number>();
    for (const p of part) { const r = p.inst.submodel == null ? undefined : roots.get(p.inst.submodel); if (r) tally.set(r, (tally.get(r) ?? 0) + 1); }
    const top = [...tally].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    names.push(top[0] && top[0][1] >= C.name.share * len ? (top[1] && top[1][1] >= C.name.second * len ? `${top[0][0]} + ${top[1][0]}` : top[0][0]) : undefined);
    groups.push({ id: `g${groups.length + 1}`, parts: part.map((p) => p.inst.id), view: 'auto', speed: 1 });
  }
  const count = new Map<string, number>(); for (const n of names) if (n) count.set(n, (count.get(n) ?? 0) + 1);
  const nth = new Map<string, number>();
  return groups.map((g, i) => { const n = names[i]; if (!n) return g; if (count.get(n)! < 2) return { ...g, name: n.slice(0, C.nameMax) }; const k = (nth.get(n) ?? 0) + 1; nth.set(n, k); return { ...g, name: `${n} ${k}`.slice(0, C.nameMax) }; });
}

// ── 계획: 덩어리 → 놓는 순서 · 구역표 ──

export type PlannedGroup = { id: string; name?: string; /** 고정 각도 (자동이면 null) */ view: View | null; speed: number; parts: number };
export type GroupPlan = {
  /** 놓는 순서 (zone = 순서의 칸마다 덩어리 번호 — groups의 칸) · 구역표 (덩어리 하나 = 구역 하나) */
  order: GuidedOrder; table: AssemblyZones;
  /** 순서의 칸 → 덩어리 번호 (groups의 칸) · 쓰인 덩어리 (부품이 없는 덩어리는 빠진다 — 배열 순서 그대로) */
  of: Int32Array; groups: PlannedGroup[];
  warnings: GroupWarning[];
};
const planCache = new WeakMap<ModelInfo, Map<string, GroupPlan | null>>();

/**
 * 덩어리 목록을 이 모델의 놓는 순서 · 구역표로 푼다. 모델에 없는 부품 id는 무시하고, 어느 덩어리에도 없는 부품은 마지막 덩어리에 든다. 덩어리가 없거나 조립할 부품이 없으면 null (자동 순서 그대로).
 * 덩어리가 자동 순서의 구역과 똑같으면(추천 그대로) 자동 순서 · 구역표를 그대로 돌려준다 — 영상이 같다
 */
export function planGroups(model: ModelInfo, groups: readonly AssemblyGroup[]): GroupPlan | null {
  if (!groups.length || !model.instances.length) return null;
  const key = JSON.stringify(groups.map((g) => [g.id, g.name ?? null, g.parts, g.view, g.speed]));
  let byKey = planCache.get(model); if (!byKey) { byKey = new Map(); planCache.set(model, byKey); }
  if (byKey.has(key)) return byKey.get(key)!;
  const plan = resolve(model, groups);
  if (byKey.size >= 6) byKey.delete(byKey.keys().next().value!); // 편집기가 덩어리를 바꿀 때마다 쌓이지 않게
  byKey.set(key, plan); return plan;
}
function resolve(model: ModelInfo, groups: readonly AssemblyGroup[]): GroupPlan | null {
  const base = assemblyZones(model); const def = guidedOrder(model, base); const N = def.seq.length; if (!N) return null;
  const rawOf = new Map<string, number>(); groups.forEach((g, gi) => { for (const id of g.parts) if (!rawOf.has(id)) rawOf.set(id, gi); });
  const lastRaw = groups.length - 1; const raw = def.seq.map((p) => rawOf.get(p.inst.id) ?? lastRaw);
  const size = new Int32Array(groups.length); for (const r of raw) size[r]!++;
  const usedOf = new Int32Array(groups.length).fill(-1); const planned: PlannedGroup[] = [];
  groups.forEach((g, gi) => { if (!size[gi]) return; usedOf[gi] = planned.length; planned.push({ id: g.id, ...(g.name ? { name: g.name } : {}), view: g.view === 'auto' ? null : { yawDeg: g.view.yawDeg, elevationDeg: g.view.elevationDeg }, speed: groupSpeedFrom(g.speed), parts: size[gi]! }); });
  // 덩어리 차례대로, 덩어리 안은 자동 순서의 차례 그대로 (안정 정렬)
  const perm = Array.from({ length: N }, (_, i) => i).sort((a, b) => raw[a]! - raw[b]! || a - b);
  const of = new Int32Array(N); perm.forEach((j, i) => { of[i] = usedOf[raw[j]!]!; });
  const same = !!def.zone && perm.every((j, i) => j === i && def.zone![i] === of[i]);
  const keyOf = (j: number) => def.block?.[j] ?? def.unit[j]!;
  let order: GuidedOrder = def; let table: AssemblyZones = base;
  if (!same) {
    const seq = perm.map((j) => def.seq[j]!); const zone = Array.from(of); const block = perm.map(keyOf);
    let run = 0; const unit = block.map((b, i) => (i && (b !== block[i - 1] || zone[i] !== zone[i - 1]) ? ++run : run));
    const graph = def.graph; let unsupported = def.unsupported;
    if (graph) { const at = new Int32Array(model.instances.length).fill(N); seq.forEach((p, i) => { at[p.idx] = i; }); unsupported = 0; seq.forEach((p, i) => { if (!graph.floor[p.idx] && !graph.adj[p.idx]!.some((nb) => at[nb]! < i)) unsupported++; }); }
    order = { ...def, seq, unit, zone, block, unsupported };
    const objectsOf = (idx: number): readonly number[] => base.zones[base.zoneOf[idx] ?? 0]?.objects ?? [0];
    const zoneOf = new Array<number>(model.instances.length).fill(planned.length - 1);
    const zones = planned.map((_, index) => ({ index, objects: [] as number[], indices: [] as number[], blocks: [] as number[][] }));
    seq.forEach((p, i) => {
      const z = zones[zone[i]!]!; zoneOf[p.idx] = zone[i]!; z.indices.push(p.idx);
      if (i && zone[i] === zone[i - 1] && block[i] === block[i - 1]) z.blocks[z.blocks.length - 1]!.push(p.idx); else z.blocks.push([p.idx]);
      for (const ob of objectsOf(p.idx)) if (!z.objects.includes(ob)) z.objects.push(ob);
    });
    for (const z of zones) z.objects.sort((a, b) => a - b);
    table = { zones, zoneOf };
  }
  return { order, table, of, groups: planned, warnings: warningsOf(model, order, of, planned) };
}
/** 받침보다 먼저 놓이는 부품: 닿은 이웃이 앞에 하나도 없고(바닥에도 닿지 않는다) 뒤 덩어리에는 있는 부품 — 덩어리마다 모은다 */
function warningsOf(model: ModelInfo, order: GuidedOrder, of: Int32Array, planned: readonly PlannedGroup[]): GroupWarning[] {
  const graph = order.graph; if (!graph) return [];
  const at = new Int32Array(model.instances.length).fill(-1); order.seq.forEach((p, i) => { at[p.idx] = i; });
  const count = new Int32Array(planned.length); const needs = planned.map(() => new Set<number>());
  order.seq.forEach((p, i) => {
    if (graph.floor[p.idx]) return; const nbs = graph.adj[p.idx]!.filter((nb) => at[nb]! >= 0); if (nbs.some((nb) => at[nb]! < i)) return;
    const later = nbs.map((nb) => of[at[nb]!]!).filter((g) => g > of[i]!); if (!later.length) return;
    count[of[i]!]!++; for (const g of later) needs[of[i]!]!.add(g);
  });
  return planned.flatMap((g, gi) => (count[gi] ? [{ groupId: g.id, kind: 'support' as const, parts: count[gi]!, needs: [...needs[gi]!].sort((a, b) => a - b).map((k) => planned[k]!.id) }] : []));
}
/** 화면용: 이 덩어리 순서가 받침을 어기는 곳 (planGroups의 warnings — 덩어리가 없으면 빈 목록) */
export const groupWarnings = (model: ModelInfo, groups: readonly AssemblyGroup[]): GroupWarning[] => planGroups(model, groups)?.warnings ?? [];
