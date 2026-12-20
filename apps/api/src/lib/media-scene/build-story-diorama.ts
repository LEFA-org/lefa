// Build Story · Diorama Variant의 묶음 · 박자 (순수 — build-story가 부르고 테스트가 같이 쓴다). 숫자는 모두 ../media-story-config의 STORY_CONFIG.diorama (TBD).
// 인스타 조립 영상처럼 모델이 서브어셈블리 단위로 그 자리에서 자란다: 서브모델이 바뀌는 곳이 경계, 한 서브어셈블리가 끝나면 쉼(부품이 오지 않는 시간 — 카메라가 물러난다), 처음 천천히 → 점점 빠르게.
// 순서는 늘 실제 조립 단계 순서다 — 묶는 방법만 다르다 (이웃한 단계끼리만, 순서를 바꾸지 않는다). classic의 묶음(storyGroups)은 건드리지 않는다.
import { STORY_CONFIG } from '../media-story-config';
import type { ModelInfo, ModelInstanceInfo } from './evaluate';
import type { StoryGroup } from './build-story';

const C = STORY_CONFIG;
const D = C.diorama;

export type DioramaSegment = { /** 실제 단계 번호 (오름차순) */ steps: number[]; parts: number };

/** 단계마다 부품 수 · 서브모델 (한 단계 안에서 가장 많은 서브모델, 같으면 작은 번호) */
function stepFacts(model: ModelInfo): { steps: number[]; parts: Map<number, number>; sub: Map<number, number | null>; by: Map<number, ModelInstanceInfo[]> } {
  const by = new Map<number, ModelInstanceInfo[]>();
  for (const i of model.instances) if (typeof i.step === 'number') { const l = by.get(i.step); if (l) l.push(i); else by.set(i.step, [i]); }
  const steps = [...by.keys()].sort((a, b) => a - b);
  const parts = new Map<number, number>(); const sub = new Map<number, number | null>();
  for (const s of steps) {
    const list = by.get(s)!; parts.set(s, list.length);
    const n = new Map<number, number>(); for (const i of list) if (typeof i.submodel === 'number') n.set(i.submodel, (n.get(i.submodel) ?? 0) + 1);
    sub.set(s, [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null);
  }
  return { steps, parts, sub, by };
}

/** 이웃한 둘을 합쳐 개수를 줄인다: 가장 작은 묶음을 이웃 중 더 작은 쪽과 합친다 (같으면 앞) */
function mergeSmallest(segs: DioramaSegment[]): DioramaSegment[] {
  let k = 0; for (let i = 1; i < segs.length; i++) if (segs[i]!.parts < segs[k]!.parts) k = i;
  const left = k > 0 ? segs[k - 1]!.parts : Infinity; const right = k < segs.length - 1 ? segs[k + 1]!.parts : Infinity;
  const a = left <= right ? k - 1 : k; const b = a + 1;
  const merged: DioramaSegment = { steps: [...segs[a]!.steps, ...segs[b]!.steps], parts: segs[a]!.parts + segs[b]!.parts };
  return [...segs.slice(0, a), merged, ...segs.slice(b + 1)];
}

/**
 * 서브어셈블리 묶음. 서브모델이 이어지는 단계끼리 한 묶음 → 너무 작은 것(minShare 미만)은 이웃과 합치고 max개 이하로.
 * 서브모델로 나눌 수 없으면(합친 뒤 min개 미만 — 서브모델이 하나뿐이거나 정보가 없다) fallback개로 부품 수가 비슷하게 나눈다. 단계가 둘 미만이면 빈 목록
 */
export function dioramaSegments(model: ModelInfo, cap: number = D.segments.max): DioramaSegment[] {
  const f = stepFacts(model); const S = f.steps.length;
  if (S < 2) return [];
  const total = f.steps.reduce((n, s) => n + f.parts.get(s)!, 0);
  // 서브모델이 이어지는 단계끼리 (서브모델을 모르는 단계는 앞 묶음에 이어 붙는다)
  let segs: DioramaSegment[] = []; let curSub: number | null | undefined;
  for (const s of f.steps) {
    const sub = f.sub.get(s) ?? null; const p = f.parts.get(s)!; const last = segs.at(-1);
    if (last && (sub === null || sub === curSub)) { last.steps.push(s); last.parts += p; } else { segs.push({ steps: [s], parts: p }); curSub = sub ?? curSub; }
    if (sub !== null) curSub = sub;
  }
  while (segs.length > 1 && (segs.length > Math.max(1, cap) || Math.min(...segs.map((x) => x.parts)) < total * D.segments.minShare)) segs = mergeSmallest(segs);
  if (segs.length < Math.min(D.segments.min, Math.max(1, cap), S)) {
    // 서브모델로는 박자가 안 나온다: 부품 수가 비슷한 조각으로 (조각 수는 cap · 단계 수를 넘지 않는다)
    const n = Math.max(1, Math.min(D.segments.fallback, Math.max(1, cap), S)); const out: DioramaSegment[] = []; let acc = 0; let cut = 1;
    for (const s of f.steps) {
      const p = f.parts.get(s)!;
      if (!out.length || (acc >= (total * cut) / n && cut < n)) { out.push({ steps: [], parts: 0 }); if (out.length > 1) cut++; }
      const o = out.at(-1)!; o.steps.push(s); o.parts += p; acc += p;
    }
    segs = out;
  }
  return segs;
}

/** 묶음마다 만들 그룹 수 (D'Hondt — 부품이 많은 서브어셈블리가 더 많이, 적어도 1, 단계 수를 넘지 않게). 합 ≤ total */
function groupCounts(segs: readonly DioramaSegment[], total: number): number[] {
  const g = segs.map(() => 1);
  for (let left = total - segs.length; left > 0; left--) {
    let best = -1; let bq = -1;
    segs.forEach((s, i) => { if (g[i]! >= s.steps.length) return; const q = s.parts / (g[i]! + 1); if (q > bq) { bq = q; best = i; } });
    if (best < 0) break;
    g[best]!++;
  }
  return g;
}

export type DioramaGroups = { groups: StoryGroup[]; /** 서브어셈블리의 마지막 그룹 번호 (마지막 서브어셈블리는 뺀다) — 그 뒤가 쉼 */ ends: Set<number>; segments: number };
/**
 * 단계 묶음 (그룹) + 서브어셈블리 경계: 그룹 수는 classic과 같은 상한(min(단계 수, groups.max, 길이 ÷ 최소 시간))이고, 그 안에서 서브어셈블리마다 나눈다.
 * 서브어셈블리가 그룹 수보다 많으면 더 합친다 (쉼이 시간을 다 먹지 않게)
 */
export function dioramaGroups(model: ModelInfo, buildSeconds: number): DioramaGroups {
  const f = stepFacts(model); const S = f.steps.length;
  if (S < 2) return { groups: [], ends: new Set(), segments: 0 };
  const G = Math.max(1, Math.min(S, C.groups.max, Math.floor(buildSeconds / C.groups.minSeconds)));
  const segs = dioramaSegments(model, Math.min(D.segments.max, G));
  const counts = groupCounts(segs, G);
  // 서브모델마다 마지막 단계 (그 서브모델이 완성되는 시점)
  const lastStep = new Map<number, number>();
  for (const i of model.instances) if (typeof i.step === 'number' && typeof i.submodel === 'number') lastStep.set(i.submodel, Math.max(lastStep.get(i.submodel) ?? -Infinity, i.step));
  const groups: StoryGroup[] = []; const ends = new Set<number>();
  segs.forEach((seg, si) => {
    const n = counts[si]!; const S2 = seg.steps.length;
    for (let g = 0; g < n; g++) {
      const list = seg.steps.slice(Math.floor((g * S2) / n), Math.floor(((g + 1) * S2) / n));
      if (!list.length) continue;
      const completes = [...lastStep].filter(([, st]) => st >= list[0]! && st <= list.at(-1)!).map(([sub]) => sub).sort((a, b) => a - b);
      groups.push({ steps: list, parts: list.reduce((n2, s) => n2 + f.parts.get(s)!, 0), completes });
    }
    if (si < segs.length - 1) ends.add(groups.length - 1);
  });
  return { groups, ends, segments: segs.length };
}

/**
 * 그룹마다 쓸 시간 (프레임): 최소 시간을 먼저 주고 남는 시간을 부품 수 ^ weightPower ÷ 배속에 비례해 나눈다 — 배속은 처음(startSpeed)에서 끝(endSpeed)으로 부품이 놓인 비율에 따라 늘어난다
 * (처음 천천히 → 점점 빠르게). 합이 정확히 total
 */
export function dioramaAllocate(groups: readonly StoryGroup[], total: number, minFrames: number): number[] {
  const n = groups.length; const min = Math.min(minFrames, Math.floor(total / n));
  const all = groups.reduce((a, g) => a + Math.max(1, g.parts), 0); let before = 0;
  const w = groups.map((g) => {
    const p = Math.max(1, g.parts); const pos = (before + p / 2) / all; before += p;
    const speed = D.pace.startSpeed + (D.pace.endSpeed - D.pace.startSpeed) * pos;
    return (p ** C.groups.weightPower) / speed;
  });
  const sum = w.reduce((a, b) => a + b, 0); const rest = total - min * n; let acc = 0; let given = 0;
  return w.map((x, i) => { acc += x; const end = i === n - 1 ? rest : Math.round((acc / sum) * rest); const f = min + end - given; given = end; return f; });
}
