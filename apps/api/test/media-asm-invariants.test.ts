// 조립 불변식 (2026-12-22 주인 지적 "부품이 모델을 뚫고 들어간다 · 넓게 퍼진다 · 다이내믹이 겉모습 순서다 · 조립 중 부품이 밝아진다"를 다시 못 생기게 고정한다).
// 조립 템플릿 셋(Exploded Assembly · Dynamic Assembly · 쇼케이스 Build) × 대표 모델 셋(Gingerbread House 1461 실제 단계 · 같은 모델 단계 없음 · 속이 찬 블록 178)의 모든 프레임을 evaluate 그대로 훑는다.
// 한도는 ../src/lib/media-assembly-invariants-config (TBD). 이 테스트는 고치기 전 동작(origin/main 038e15c8)에서 네 묶음 모두 실패한다 — 보고서에 시연 기록.
import { describe, expect, it } from 'vitest';
import { ASM_INVARIANTS as L } from '../src/lib/media-assembly-invariants-config';
import { DYA_CONFIG } from '../src/lib/media-dynamic-assembly-config';
import { buildProjectFromTemplate, evaluate, modelStateAt, overlapsAtRest, projectBox, resolveTargets, sortedScenes, worldBoxesOf, type AnimationTrack, type ModelInfo } from '../src/lib/media-scene';
import { obbInsideFrac } from '../src/lib/media-scene/approach';
import { planFor } from '../src/lib/media-scene/evaluate';
import { createAnimationTrack } from '../src/lib/media-scene/ops';
import { cube, ginger } from './media-seq-fixtures';

const MODELS: Record<string, () => ModelInfo> = { ginger: () => ginger(), 'ginger-nosteps': () => ginger({ steps: 'zero' }), cube };
const SLUGS = ['exploded-assembly', 'dynamic-assembly', 'cinematic-reveal', 'assembly'] as const; // assembly = 조립 템플릿 (S2 — 기본 스타일 "설명서처럼"(지금 순차 모듈))
type Slug = (typeof SLUGS)[number];

const rank = (v: number[]) => { const o = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0] || p[1] - q[1]); const r = new Array<number>(v.length); let i = 0; while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1]![0] === o[i]![0]) j++; for (let k = i; k <= j; k++) r[o[k]![1]] = (i + j) / 2; i = j + 1; } return r; };
export function spearman(a: number[], b: number[]): number {
  const ra = rank(a), rb = rank(b); const n = a.length; const ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (ra[i]! - ma) * (rb[i]! - mb); da += (ra[i]! - ma) ** 2; db += (rb[i]! - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 1;
}

type Scan = { parts: number; moved: number; penParts: number; penVolMax: number; maxOffDiag: number; movingSamples: number; offscreen: number; highlightFrames: number; opacitySamples: number;
  arrival: Map<number, number>; sceneKinds: string[];
  /** 덩어리 붙이기 (트랙의 lump): 덩어리 · 부품 수 · 덩어리와 덩어리 아닌 트랙에 같이 든 부품 수 · 옮기는 동안(dock ~ 끝) 덩어리 부품끼리 오프셋이 벌어진 값(mm) · 들기 직전 옆자리 오프셋과의 차(mm) · 붙은 뒤 남은 오프셋(mm) · 안 보인 표본 · 덩어리 밖의 보이는 부품을 가장 깊이 파고든 비율 */
  lumps: number; lumpParts: number; lumpLeaks: number; carryFrames: number; carrySpreadMm: number; dockGapMm: number; endResidualMm: number; carryHidden: number; carryPenMax: number };
type Lumped = { key: string; offset: readonly number[]; /** 옮기기 시작 · 붙는 프레임 (장면 안) */ dock: number; end: number };
const cache = new Map<string, Scan>();
/** 조립 장면의 모든 프레임: 움직이는 부품(앞 프레임과 오프셋이 다른 부품) × 다른 보이는 부품의 상자 겹침 · 오프셋 길이 · 화면 안 · 하이라이트 · 투명도 · 도착 프레임 */
function scan(name: string, slug: Slug, aspect: '16:9' | '9:16' = '16:9'): Scan {
  const key = `${name}|${slug}|${aspect}`; const hit = cache.get(key); if (hit) return hit;
  const model = MODELS[name]!(); const w = worldBoxesOf(model)!; const n = model.instances.length; const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const { snapshot } = buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', partCount: n, model, buildFirst: true, hasBuildSteps: model.instances.some((i) => (i.step ?? 0) > 0) });
  const ctx = { models: { m: model } };
  const s = w.shr; const ZERO = [0, 0, 0] as const;
  const ov = (k: number, q: number, dk: readonly number[], dq: readonly number[]) => { let v = 1; for (let a = 0; a < 3; a++) { const l = Math.min(s[k * 6 + 3 + a]! + dk[a]!, s[q * 6 + 3 + a]! + dq[a]!) - Math.max(s[k * 6 + a]! + dk[a]!, s[q * 6 + a]! + dq[a]!); if (l <= 0) return 0; v *= l; } return v; };
  const out: Scan = { parts: n, moved: 0, penParts: 0, penVolMax: 0, maxOffDiag: 0, movingSamples: 0, offscreen: 0, highlightFrames: 0, opacitySamples: 0, arrival: new Map(), sceneKinds: [],
    lumps: 0, lumpParts: 0, lumpLeaks: 0, carryFrames: 0, carrySpreadMm: 0, dockGapMm: 0, endResidualMm: 0, carryHidden: 0, carryPenMax: 0 };
  const index = new Map(model.instances.map((i, k) => [i.id, k] as const));
  const pen = new Set<number>(); const M = L.spread.offscreenMargin;
  for (const sc of sortedScenes(snapshot.scenes)) {
    if (sc.kind !== 'model' || !sc.animationTracks.some((a) => a.kind === 'assemble' && !a.unplaced)) continue;
    out.sceneKinds.push(sc.sequence?.kind ?? sc.name);
    // 덩어리인지는 데이터(트랙의 lump)로만 — 여기에 든 부품만 옆자리를 기준으로 거리를 잰다
    const lumped = new Map<number, Lumped>(); const plain = new Set<number>(); const members = new Map<string, number[]>();
    for (const a of sc.animationTracks) {
      if (a.kind !== 'assemble' || a.unplaced) continue;
      for (const i of resolveTargets(model, a.targetIds)) {
        const k = index.get(i.id)!; if (!a.lump) { plain.add(k); continue; }
        const end = a.startFrame + a.durationFrames - 1; const key = JSON.stringify([a.lump.offset, a.lump.via ?? null, end]);
        lumped.set(k, { key, offset: a.lump.offset, dock: a.startFrame + Math.round(a.lump.from * (a.durationFrames - 1)), end });
        (members.get(key) ?? members.set(key, []).get(key)!).push(k);
      }
    }
    out.lumps += members.size; out.lumpParts += lumped.size; out.lumpLeaks += [...lumped.keys()].filter((k) => plain.has(k)).length;
    const obb = sc.animationTracks.some((a) => a.kind === 'assemble' && a.insert === 'axis');
    let prev: Record<string, readonly number[]> | null = null;
    for (let f = 0; f < sc.durationFrames; f++) {
      const ms = modelStateAt(sc, model, f, snapshot.fps); const st = ms.instances;
      if (ms.highlight && ms.highlight.amount > 0) out.highlightFrames++;
      const cam = evaluate(snapshot, sc.startFrame + f, ctx)?.camera ?? null;
      const off = (k: number): readonly number[] => st[model.instances[k]!.id]?.offset ?? ZERO;
      const moving: number[] = []; const still: number[] = [];
      for (let k = 0; k < n; k++) {
        const x = st[model.instances[k]!.id]; if (x && !x.visible) continue;
        if (x?.opacity !== undefined && x.opacity < 1) out.opacitySamples++;
        const o = off(k); const len = Math.hypot(o[0]!, o[1]!, o[2]!);
        // 출발 거리: 덩어리 부품은 옆자리에서 만드는 동안 "옆자리에서의 자기 자리"(제자리 + 덩어리 오프셋)부터 잰다. 옮기는 구간은 아래의 덩어리 검사가 본다. 붙은 뒤와 그 밖의 부품은 제자리부터
        const l = lumped.get(k);
        if (!l || f >= l.end) out.maxOffDiag = Math.max(out.maxOffDiag, len / diag);
        else if (f < l.dock) out.maxOffDiag = Math.max(out.maxOffDiag, Math.hypot(o[0]! - l.offset[0]!, o[1]! - l.offset[1]!, o[2]! - l.offset[2]!) / diag);
        if (len > 0.5) out.arrival.set(k, sc.startFrame + f + 1);
        const p = prev?.[model.instances[k]!.id] ?? ZERO;
        if (prev && Math.hypot(o[0]! - p[0]!, o[1]! - p[1]!, o[2]! - p[2]!) > 0.01) moving.push(k); else still.push(k);
      }
      for (const k of moving) {
        out.movingSamples++; const o = off(k);
        const vol = (s[k * 6 + 3]! - s[k * 6]!) * (s[k * 6 + 4]! - s[k * 6 + 1]!) * (s[k * 6 + 5]! - s[k * 6 + 2]!);
        let worst = 0;
        for (const q of still) {
          const v = ov(k, q, o, off(q)); if (v <= 0) continue;
          // 기울어진 부품이 낀 쌍 (끼우는 축으로 들어오는 조립 — 길을 찾는 쪽이 방향 상자로 본다, 2026-12-25): 같은 방향 상자로 잰다 (지표 M1과 같은 값 — 세계 축 상자는 기울어진 부품에서 부풀어 빈 귀퉁이의 겹침까지 센다). 한도는 그대로
          const ex = obb && (w.tilted[k] || w.tilted[q]) ? obbInsideFrac(w, k, q, o, off(q)) - obbInsideFrac(w, k, q, ZERO, ZERO) : (v - (overlapsAtRest(w, k, q) ? ov(k, q, ZERO, ZERO) : 0)) / vol;
          if (ex > worst) worst = ex;
        }
        if (worst > L.penetration.overlapFrac) pen.add(k); out.penVolMax = Math.max(out.penVolMax, worst);
        if (cam) {
          const bx = projectBox(cam, { min: [0, 1, 2].map((a) => w.box[k * 6 + a]! + o[a]!) as never, max: [0, 1, 2].map((a) => w.box[k * 6 + 3 + a]! + o[a]!) as never }, snapshot.aspect);
          if (!bx || bx.x < -M || bx.y < -M || bx.x + bx.w > 1 + M || bx.y + bx.h > 1 + M) out.offscreen++;
        }
      }
      // 덩어리를 옮기는 움직임: 함께 같은 오프셋 · 옆자리에서 출발 · 정확히 제자리에 도착 · 덩어리 밖의 부품(놓인 부품)을 뚫지 않는다
      for (const [key, ks] of members) {
        const l = lumped.get(ks[0]!)!; if (f < l.dock) continue;
        if (f >= l.end) for (const k of ks) out.endResidualMm = Math.max(out.endResidualMm, Math.hypot(...off(k)));
        if (f > l.end) continue;
        out.carryFrames++; const first = off(ks[0]!);
        if (f === l.dock) out.dockGapMm = Math.max(out.dockGapMm, Math.hypot(first[0]! - l.offset[0]!, first[1]! - l.offset[1]!, first[2]! - l.offset[2]!));
        for (const k of ks) {
          const o = off(k); out.carrySpreadMm = Math.max(out.carrySpreadMm, Math.hypot(o[0]! - first[0]!, o[1]! - first[1]!, o[2]! - first[2]!));
          if (st[model.instances[k]!.id]?.visible === false) out.carryHidden++;
          const vol = (s[k * 6 + 3]! - s[k * 6]!) * (s[k * 6 + 4]! - s[k * 6 + 1]!) * (s[k * 6 + 5]! - s[k * 6 + 2]!);
          for (let q = 0; q < n; q++) {
            if (lumped.get(q)?.key === key || st[model.instances[q]!.id]?.visible === false) continue;
            const v = ov(k, q, o, off(q)); if (v <= 0) continue;
            out.carryPenMax = Math.max(out.carryPenMax, (v - (overlapsAtRest(w, k, q) ? ov(k, q, ZERO, ZERO) : 0)) / vol);
          }
        }
      }
      prev = Object.fromEntries(Object.entries(st).map(([id, x]) => [id, x.visible ? [...x.offset] : ZERO]));
    }
  }
  out.penParts = pen.size; out.moved = out.arrival.size;
  cache.set(key, out);
  return out;
}

const T = 120_000;
describe('assembly invariant 1: parts never fly through the model (placed parts or parts still hovering)', () => {
  for (const name of Object.keys(MODELS)) for (const slug of SLUGS) it(`${slug} · ${name}`, () => {
    const r = scan(name, slug);
    console.log(`[asm-inv] ${slug} ${name}: penetrating parts ${r.penParts}/${r.moved}, deepest ${r.penVolMax.toFixed(3)}, popped ${r.parts - r.moved}`);
    expect(r.moved).toBeGreaterThan(r.parts * 0.5);
    expect(r.penParts / r.moved).toBeLessThanOrEqual(L.penetration.partsFrac);
    expect(r.penVolMax).toBeLessThanOrEqual(L.penetration.volMax);
    expect((r.parts - r.moved) / r.parts).toBeLessThanOrEqual(L.pop.partsFrac);
  }, T);
});

describe('assembly invariant 2: parts start close to their seat and stay in the frame', () => {
  for (const name of Object.keys(MODELS)) for (const slug of SLUGS) it(`${slug} · ${name}`, () => {
    const r = scan(name, slug);
    console.log(`[asm-inv] ${slug} ${name}: farthest offset ${r.maxOffDiag.toFixed(3)} × diagonal, off-screen ${(100 * r.offscreen / r.movingSamples).toFixed(2)}%`);
    expect(r.lumpLeaks).toBe(0); // 덩어리가 아닌 트랙의 부품이 옆자리 기준으로 재어지지 않는다
    expect(r.maxOffDiag).toBeLessThanOrEqual(slug === 'exploded-assembly' ? L.spread.explodeDiag : L.spread.flightDiag);
    expect(r.offscreen / r.movingSamples).toBeLessThanOrEqual(L.spread.offscreenFrac);
  }, T);
  it('9:16: Dynamic Assembly on the Gingerbread House stays in the frame too', () => {
    const r = scan('ginger', 'dynamic-assembly', '9:16');
    expect(r.offscreen / r.movingSamples).toBeLessThanOrEqual(L.spread.offscreenFrac);
  }, T);
});

describe('assembly invariant 3: Dynamic Assembly builds the inside up, not the outside look', () => {
  it('only order-keeping modules are configured (no Exploded · Wave · Directional · Submodel lumps)', () => {
    for (const sl of DYA_CONFIG.slots) { for (const p of sl.prefer) expect(['sequential', 'layer']).toContain(p.kind); expect('settings' in sl ? (sl as { settings?: Record<string, unknown> }).settings?.spotlight : undefined).toBeUndefined(); }
  });
  for (const name of ['ginger-nosteps', 'cube']) it(`${name} (no build steps): bottom to top, and inside before outside within a layer`, () => {
    const model = MODELS[name]!(); const w = worldBoxesOf(model)!; const r = scan(name, 'dynamic-assembly');
    const b = model.bounds; const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const ks = [...r.arrival.keys()]; const t = ks.map((k) => r.arrival.get(k)!);
    const hy = ks.map((k) => w.box[k * 6 + 1]!); const rho = spearman(t, hy);
    const bands = new Map<number, number[]>(); ks.forEach((k, i) => { const y = Math.round(w.box[k * 6 + 1]! / L.order.layerMm); (bands.get(y) ?? bands.set(y, []).get(y)!).push(i); });
    let sum = 0, cnt = 0;
    for (const l of bands.values()) if (l.length >= 6) { const rd = l.map((i) => Math.hypot((w.box[ks[i]! * 6]! + w.box[ks[i]! * 6 + 3]!) / 2 - cx, (w.box[ks[i]! * 6 + 2]! + w.box[ks[i]! * 6 + 5]!) / 2 - cz)); sum += spearman(l.map((i) => t[i]!), rd) * l.length; cnt += l.length; }
    console.log(`[asm-inv] dynamic ${name}: height rho ${rho.toFixed(3)}, inside-first rho ${(sum / cnt).toFixed(3)}`);
    expect(rho).toBeGreaterThanOrEqual(L.order.heightRho);
    expect(sum / cnt).toBeGreaterThanOrEqual(L.order.innerRho);
  }, T);
  it('ginger (real build steps): the real step order is kept', () => {
    const model = MODELS.ginger!(); const r = scan('ginger', 'dynamic-assembly');
    const ks = [...r.arrival.keys()]; const rho = spearman(ks.map((k) => r.arrival.get(k)!), ks.map((k) => model.instances[k]!.step ?? 0));
    console.log(`[asm-inv] dynamic ginger: step rho ${rho.toFixed(3)}`);
    expect(rho).toBeGreaterThanOrEqual(L.order.stepRho);
  }, T);
});

describe('assembly invariant 4: parts do not brighten while they are assembled', () => {
  for (const name of Object.keys(MODELS)) for (const slug of SLUGS) it(`${slug} · ${name}: no highlight, no see-through part on any frame`, () => {
    const r = scan(name, slug);
    expect(r.highlightFrames).toBe(0);
    expect(r.opacitySamples).toBe(0);
  }, T);
});

describe('assembly order cache: the plan follows reach · start, so preview and export agree after an edit', () => {
  it('same model object: removing reach from a track (motion edit) gives the plain order, the same as a fresh model', () => {
    const m = ginger({ steps: 'zero' }); const base = createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: 300, order: 'bottom-up', unit: 'part', direction: 'above', distanceStuds: 10, easing: 'ease-out' });
    const withReach: AnimationTrack = { ...base, reach: 2.5 }; const plain: AnimationTrack = { ...base };
    const order = (mm: ModelInfo, t: AnimationTrack) => planFor(mm, t).units.map((u) => u.key).join(',');
    const a = order(m, withReach); const b = order(m, plain); // 같은 모델 객체 — 캐시가 reach를 모르면 b가 a를 그대로 받는다
    expect(b).not.toBe(a);
    expect(b).toBe(order(ginger({ steps: 'zero' }), plain)); expect(a).toBe(order(ginger({ steps: 'zero' }), withReach));
  });
  it('same model object: a track with an exploded start (start, no reach) and the same track without it get their own orders', () => {
    const m = ginger({ steps: 'zero' }); const base = createAnimationTrack({ id: 'b', kind: 'assemble', durationFrames: 300, order: 'bottom-up', unit: 'part', direction: 'above', distanceStuds: 10, easing: 'ease-out' });
    const started: AnimationTrack = { ...base, start: { kind: 'explode' } }; const plain: AnimationTrack = { ...base };
    const order = (mm: ModelInfo, t: AnimationTrack) => planFor(mm, t).units.map((u) => u.key).join(',');
    const a = order(m, started); const b = order(m, plain); // 같은 모델 객체 — 캐시가 start를 모르면 b가 a를 그대로 받는다
    expect(b).not.toBe(a);
    expect(b).toBe(order(ginger({ steps: 'zero' }), plain)); expect(a).toBe(order(ginger({ steps: 'zero' }), started));
  });
});

describe('assembly invariant 5: a lump built aside is carried as one piece onto its place', () => {
  for (const name of Object.keys(MODELS)) for (const slug of SLUGS) it(`${slug} · ${name}`, () => {
    const r = scan(name, slug);
    console.log(`[asm-inv] ${slug} ${name}: lumps ${r.lumps} (${r.lumpParts} parts), carry frames ${r.carryFrames}, spread ${r.carrySpreadMm.toFixed(6)}mm, end ${r.endResidualMm.toFixed(6)}mm, deepest ${r.carryPenMax.toFixed(3)}`);
    // 2026-12-25: 덩어리 붙이기는 기본으로 꺼져 있다 (면 단위 조립 — 통째로 날아와 붙지 않는다). 어느 조립에도 덩어리가 없다.
    // 켠 계획의 불변식(옮기는 동안 한 덩어리 · 붙은 뒤 남는 오프셋 0 · 뚫지 않기)은 media-guided-lump.test.ts가 지킨다
    expect(r.lumps).toBe(0); expect(r.lumpParts).toBe(0);
  }, T);
});
