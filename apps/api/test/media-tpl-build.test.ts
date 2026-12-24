// Media Lab 템플릿 개편 S10 (순수): Satisfying Build 엔진 — 12초 · 장면 구성, 끝 프레임에서 모든 부품이 제자리, Variant별 순서 · 방향, 부품 크기별 속도 차이,
// 동시에 나는 부품 수 상한, Final Click이 마지막 도착(효과음과 같은 시각) · 직전의 정적, 연출용 순서(orderSource), 단계 없는 모델, 플래그 꺼짐(옛 목록) 동등성
import { describe, expect, it } from 'vitest';
import { BUILD_CONFIG } from '../src/lib/media-build-config';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import { MOTION_CONFIG } from '../src/lib/media-motion-config';
import {
  BUILD_VARIANTS, MEDIA_TEMPLATES, arrivalFrames, bigLast, buildElevationDeg, buildFrames, buildOrder, audioEvents, buildProjectFromTemplate, buildTiming, buildTracks, evaluate, findTemplate, listedTemplates, modelInfoOf, sortedScenes,
  partSizes, templateMetaOf, validateSnapshot, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';

const SLUG = 'satisfying-build-v2' as const;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const PARTS = [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3024', name: 'Plate 1 x 1' }, { designation: '3003', name: 'Brick 2 x 2' }, { designation: '3005', name: 'Brick 1 x 1' }];
/** 합성 모델 (mm): 가로 격자 몸통(큰 부품) + 위로 쌓은 탑(작은 부품) + 옆 손잡이. steps = 실제 조립 단계가 있는 모델 */
function synthetic(o: { n?: number; steps?: boolean } = {}): ModelInfo {
  const n = o.n ?? 120; const list: ModelInstanceInfo[] = [];
  const cols = Math.ceil(Math.sqrt(n * 0.7));
  const body = Math.floor(n * 0.7);
  for (let i = 0; i < body; i++) list.push({ id: `b${i}`, submodel: 1, color: 71, part: i % 4, transform: at(-160 + (i % cols) * (320 / cols), 8 + Math.floor(i / (cols * cols / 3 + 1)) * 9.6, -50 + (Math.floor(i / cols) % Math.max(1, Math.ceil(body / cols))) * 6), ...(o.steps ? { step: Math.floor(i / 10) } : {}) });
  for (let i = body; i < n; i++) list.push({ id: `t${i}`, submodel: 2, color: 4, part: i % 4, transform: at(-20 + ((i - body) % 3) * 8, 70 + (i - body) * 2.4, (i % 5) * 4), ...(o.steps ? { step: 20 + i } : {}) });
  return modelInfoOf({ min: [-170, 0, -60], max: [170, 70 + (n - body) * 2.4 + 9.6, 60] }, list, { parts: PARTS, submodels: [{ id: 1, name: 'body' }, { id: 2, name: 'tower' }] });
}
const HOUSE = synthetic(); const STEPS = synthetic({ steps: true }); const BIG = synthetic({ n: 2300 });
const ASPECTS = ['9:16', '4:5', '1:1', '16:9'] as const;
const build = (o: { variant?: string; feel?: string; model?: ModelInfo | null; aspect?: (typeof ASPECTS)[number] } = {}): { snapshot: ProjectSnapshot; ctx: { models: Record<string, ModelInfo> } } => {
  const model = o.model === undefined ? HOUSE : o.model;
  return { snapshot: buildProjectFromTemplate(SLUG, { aspect: o.aspect ?? '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: model?.instances.length ?? 0, ...(model ? { model } : {}), ...(o.variant !== undefined ? { variant: o.variant } : {}), ...(o.feel !== undefined ? { feel: o.feel } : {}) }).snapshot, ctx: { models: model ? { m: model } : {} } };
};
const len = (v: readonly number[]) => Math.hypot(...v);
const buildScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!; const burstScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[0]!;
/** 프레임 f에서 날고 있는(보이고 제자리가 아닌) 부품 id */
const flying = (s: ProjectSnapshot, ctx: { models: Record<string, ModelInfo> }, f: number) => Object.entries(evaluate(s, f, ctx)!.model!.instances).filter(([, v]) => v.visible && len(v.offset) > 1e-6).map(([id]) => id);
const hidden = (s: ProjectSnapshot, ctx: { models: Record<string, ModelInfo> }, f: number) => Object.values(evaluate(s, f, ctx)!.model!.instances).filter((v) => !v.visible).length;
/** 부품마다 놓이는 프레임 (arrivalFrames) */
function arrivalOf(s: ProjectSnapshot, ctx: { models: Record<string, ModelInfo> }): Map<string, number> {
  const m = new Map<string, number>(); for (const e of arrivalFrames(s, ctx)) for (const id of e.ids) m.set(id, e.frame); return m;
}
const spearman = (xs: number[], ys: number[]) => {
  const rank = (a: number[]) => { const o = a.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]); const r = new Array<number>(a.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1]![0] === o[i]![0]) j++; for (let k = i; k <= j; k++) r[o[k]![1]] = (i + j) / 2; i = j + 1; } return r; };
  const rx = rank(xs), ry = rank(ys); const mx = rx.reduce((a, b) => a + b, 0) / rx.length, my = ry.reduce((a, b) => a + b, 0) / ry.length;
  let sxy = 0, sxx = 0, syy = 0; rx.forEach((v, i) => { sxy += (v - mx) * (ry[i]! - my); sxx += (v - mx) ** 2; syy += (ry[i]! - my) ** 2; });
  return sxy / Math.sqrt(sxx * syy);
};

describe('Satisfying Build: the template', () => {
  it('is a 12 s template with six summarized sections, four variants (Rain first) and the model as its one hard need', () => {
    const t = findTemplate(SLUG)!; const meta = templateMetaOf(t);
    expect(t.durationS).toBe(12); expect(t.scenes).toHaveLength(6); expect(t.scenes.reduce((s, x) => s + x.seconds, 0)).toBeCloseTo(12, 6);
    expect(meta.variants.map((v) => v.slug)).toEqual([...BUILD_VARIANTS]); expect(meta.variants.map((v) => v.name)).toEqual(['Rain', 'Layer', 'Magnetic', 'Wave']);
    expect(meta.defaults).toMatchObject({ variant: 'rain', feel: 'balanced', sfx: true }); // 효과음 기본 켬 (S8)
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model']);
    expect(t.listed).toBe('v3'); expect(t.purpose).toBe('build'); expect(t.description).toMatch(/not your real build steps/);
  });

  it('is on the list only when the V3 switch is on; with it off the list is exactly the old one', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).toContain(SLUG);
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain(SLUG); expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3' && x.listed !== 'asm').map((x) => x.slug));
  });

  it('builds a 12 s project of three scenes (Burst, Build, Complete) that validates, in every aspect', () => {
    for (const aspect of ASPECTS) {
      const { snapshot: s } = build({ aspect });
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok, aspect).toBe(true);
      expect(s.durationFrames).toBe(12 * s.fps); expect(s.templateSlug).toBe(SLUG);
      const sc = sortedScenes(s.scenes); expect(sc.map((x) => x.name)).toEqual(['Burst', 'Build', 'Complete']);
      expect(sc.reduce((a, x) => a + x.durationFrames, 0)).toBe(s.durationFrames); expect(sc[0]!.durationFrames / s.fps).toBeCloseTo(1, 1); expect(sc[2]!.durationFrames / s.fps).toBeCloseTo(2.5, 1);
    }
  });

  it('builds with no model info (the gallery card, before the model is read), a short video, and photos only', () => {
    const noInfo = build({ model: null }).snapshot; expect(validateSnapshot(noInfo).ok).toBe(true); expect(buildScene(noInfo).animationTracks.some((a) => a.kind === 'assemble')).toBe(true);
    // 길이는 12초로 정해져 있다 — 프로젝트가 10 · 20 · 30초여도 템플릿이 12초로 만든다 (Infinite Loop처럼)
    for (const d of [3, 10, 20, 30]) { const s = buildProjectFromTemplate(SLUG, { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: HOUSE, durationS: d, title: 'x' }).snapshot; expect(validateSnapshot(s).ok, `${d} s`).toBe(true); expect(s.durationFrames, `${d} s`).toBe(12 * s.fps); }
    // 엔진은 짧은 길이도 견딘다 (buildScenes를 직접)
    for (const frames of [90, 120, 240]) { const f = buildFrames(frames, 30); expect(f.reduce((a, b) => a + b, 0), `${frames}`).toBe(frames); expect(f.every((x) => x >= 30), `${frames}: ${f}`).toBe(true); }
    const none = buildProjectFromTemplate(SLUG, { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'x' }).snapshot;
    expect(none.templateSlug).toBe(SLUG); expect(validateSnapshot(none).ok).toBe(true); expect(none.scenes.every((sc) => sc.kind === 'media' && sc.animationTracks.length === 0)).toBe(true);
  });

  it('writes a direction only when a person picked a variant or feel, and an unknown variant falls back to rain without being written', () => {
    expect(build().snapshot.direction).toBeUndefined();
    expect(build({ variant: 'wave' }).snapshot.direction?.motion?.variant).toBe('wave');
    expect(build({ feel: 'bold' }).snapshot.direction?.motion).toEqual({ feel: 'bold' });
    expect(build({ variant: 'radial' }).snapshot.direction).toBeUndefined(); // 다른 템플릿(Exploded)의 이름
    const unknown = build({ variant: 'radial' }); const rain = build({ variant: 'rain' });
    expect(buildScene(unknown.snapshot).animationTracks.map((a) => a.direction)).toEqual(buildScene(rain.snapshot).animationTracks.map((a) => a.direction));
  });
});

describe('Satisfying Build: the twelve seconds', () => {
  const { snapshot: s, ctx } = build(); const sc = buildScene(s); const tm = buildTiming(sc.durationFrames); const fps = s.fps;
  const arrivals = arrivalFrames(s, ctx); const first = arrivals[0]!.frame; const last = arrivals[arrivals.length - 1]!.frame;

  it('starts as the finished model, bursts apart quickly, hides the stage for a moment, and the first brick joins slowly', () => {
    const bs = burstScene(s); const hideAt = Math.round(BUILD_CONFIG.hook.hideAtS * fps);
    expect(flying(s, ctx, 0).length).toBe(0); expect(hidden(s, ctx, 0)).toBe(0); // 처음 프레임 = 완성 모델
    expect(flying(s, ctx, Math.round(0.45 * fps)).length).toBeGreaterThan(HOUSE.instances.length * 0.9); // 순식간에 모두 나가 있다 (0.7초 안)
    expect(hidden(s, ctx, hideAt - 1)).toBe(0); expect(hidden(s, ctx, hideAt + 1)).toBe(HOUSE.instances.length); // 그 뒤로는 돌아오는 부품을 가린다
    expect(hidden(s, ctx, bs.durationFrames - 1)).toBe(HOUSE.instances.length); expect(hidden(s, ctx, bs.durationFrames)).toBeGreaterThanOrEqual(HOUSE.instances.length - BUILD_CONFIG.start.parts); // Build가 시작해도 아직 안 놓인 부품은 숨어 있다 (첫 브릭은 이 프레임에 날기 시작한다 — Burst 뒤 빈 무대를 줄인다)
    expect(first).toBeGreaterThan(bs.durationFrames); expect(first / fps).toBeLessThan(2.2); expect(first / fps).toBeGreaterThan(1.5); // 첫 브릭: Start 구간 (≈2초)
  });

  it('the last frame of the Build scene and the whole Complete scene have every part at its own place', () => {
    const end = sc.startFrame + sc.durationFrames;
    for (const f of [end - 1, end, end + 20, s.durationFrames - 1]) { expect(flying(s, ctx, f).length, `frame ${f}`).toBe(0); expect(hidden(s, ctx, f), `frame ${f}`).toBe(0); }
    expect(last).toBe(sc.startFrame + sc.durationFrames - 1); // 마지막 도착 = Build 장면의 마지막 프레임
  });

  it('parts join faster and faster: more parts arrive per second late in Accelerate than early, then it slows down', () => {
    const big = build({ model: BIG }); const a = arrivalFrames(big.snapshot, big.ctx); const bt = buildTiming(buildScene(big.snapshot).durationFrames);
    const o0 = buildScene(big.snapshot).startFrame; const per = (lo: number, hi: number) => a.filter((e) => e.frame >= o0 + lo && e.frame < o0 + hi).reduce((n, e) => n + e.count, 0) / ((hi - lo) / fps);
    const span = bt.slow - bt.accelerate; const early = per(bt.accelerate, bt.accelerate + span * 0.3); const late = per(bt.accelerate + span * 0.7, bt.slow);
    expect(late).toBeGreaterThan(early * 2);
    const slow = a.filter((e) => e.frame >= o0 + bt.slow); expect(slow.reduce((n, e) => n + e.count, 0)).toBeLessThanOrEqual(BUILD_CONFIG.slow.parts + 1); // Slow Down: 하나씩
    const gaps = slow.slice(1).map((e, i) => e.frame - slow[i]!.frame); for (let i = 1; i < gaps.length - 1; i++) expect(gaps[i]!).toBeGreaterThanOrEqual(gaps[i - 1]! - 1); // 간격이 늘어난다 (마지막 정적 앞까지)
  });

  it('Final Click: the last brick is the last arrival, the sound uses the same frame, and nothing flies for about a quarter second before it', () => {
    const clicks = audioEvents(s, ctx); const fin = clicks.filter((e) => e.kind === 'final-click');
    expect(fin).toHaveLength(1); expect(fin[0]!.frame).toBe(last); expect(clicks.some((e) => e.kind === 'click')).toBe(true); // 효과음 기본 켬
    const prev = arrivals[arrivals.length - 2]!.frame; const quiet = (last - prev) / fps;
    expect(quiet).toBeGreaterThanOrEqual(BUILD_CONFIG.final.quietS + BUILD_CONFIG.final.flightS - 0.1);
    const finalStart = sc.startFrame + tm.finalFlight; // 마지막 브릭이 날기 시작하는 프레임 (그 앞 prev 도착 뒤로는 아무것도 날지 않는다)
    for (let f = prev + 1; f < finalStart; f++) expect(flying(s, ctx, f).length, `frame ${f}`).toBe(0);
    expect((finalStart - prev) / fps).toBeGreaterThanOrEqual(0.2); expect((finalStart - prev) / fps).toBeLessThanOrEqual(0.4);
    expect(arrivals.filter((e) => e.frame === last)[0]!.count).toBe(1); // 마지막은 브릭 하나
  });

  it('the camera returns to the first viewing direction on the last frame (Complete stands a bit closer so the ending card keeps its model size)', () => {
    const a = evaluate(s, 0, ctx)!.camera!, b = evaluate(s, s.durationFrames - 1, ctx)!.camera!;
    const off = (c: typeof a) => [c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]] as number[];
    const oa = off(a), ob = off(b);
    const cos = (oa[0]! * ob[0]! + oa[1]! * ob[1]! + oa[2]! * ob[2]!) / (len(oa) * len(ob));
    expect((Math.acos(Math.min(1, cos)) * 180) / Math.PI).toBeLessThan(2);
    expect(len(ob) / len(oa)).toBeGreaterThan(0.5);
    expect(len(ob) / len(oa)).toBeLessThanOrEqual(1.0001);
    expect(Math.abs(a.fov - b.fov)).toBeLessThan(1);
  });
});

describe('Satisfying Build: the order is for show (orderSource)', () => {
  for (const [name, model] of [['a model without build steps', HOUSE], ['a model with real build steps', STEPS]] as const) {
    it(`${name}: orderSource is bottom-up or seeded — never the real steps — and it works`, () => {
      for (const variant of BUILD_VARIANTS) {
        const { snapshot: s, ctx } = build({ variant, model }); const sc = buildScene(s);
        const seen = new Set<string | null>();
        for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames; f += 7) seen.add(evaluate(s, f, ctx)!.model!.orderSource);
        for (const o of seen) expect(o === 'bottom-up' || o === 'seeded' || o === null, `${variant} ${o}`).toBe(true);
        expect(seen.has('build-step')).toBe(false);
        expect(sc.animationTracks.every((a) => a.order !== 'build-step')).toBe(true);
        expect(arrivalFrames(s, ctx).reduce((n, e) => n + e.count, 0)).toBe(model.instances.length); // 모든 부품이 한 번씩 도착
      }
    });
  }
});

describe('Satisfying Build: variants arrive the way they say', () => {
  const sample = (variant: string) => {
    const { snapshot: s, ctx } = build({ variant, model: HOUSE }); const arr = arrivalOf(s, ctx); const ids = HOUSE.instances.map((i) => i.id);
    return { s, ctx, arr, ids, at: (id: string) => arr.get(id)! };
  };
  const pos = (id: string) => { const i = HOUSE.instances.find((x) => x.id === id)!; return [i.transform![12]!, i.transform![13]!, i.transform![14]!]; };
  const mid = (a: number) => (HOUSE.bounds.min[a]! + HOUSE.bounds.max[a]!) / 2;

  it('Rain: parts arrive bottom to top and fall from above', () => {
    const v = sample('rain'); expect(spearman(v.ids.map((id) => pos(id)[1]!), v.ids.map((id) => v.at(id)))).toBeGreaterThan(0.85);
    const tracks = buildScene(v.s).animationTracks.filter((a) => a.kind === 'assemble'); expect(tracks.every((a) => a.direction === 'above')).toBe(true);
    const f = Math.round((arrivalOf(v.s, v.ctx).get(v.ids[Math.floor(v.ids.length / 2)]!)! + buildScene(v.s).startFrame + buildTiming(buildScene(v.s).durationFrames).accelerate) / 2);
    const fly = Object.values(evaluate(v.s, f, v.ctx)!.model!.instances).filter((i) => i.visible && len(i.offset) > 1e-6); expect(fly.length).toBeGreaterThan(0);
    expect(fly.filter((i) => i.offset[1] > 0).length / fly.length).toBeGreaterThan(0.95); // 위에서
  });

  it('Layer: parts arrive layer by layer from the bottom, and a layer lands together', () => {
    const v = sample('layer'); expect(spearman(v.ids.map((id) => pos(id)[1]!), v.ids.map((id) => v.at(id)))).toBeGreaterThan(0.85);
    const tracks = buildScene(v.s).animationTracks.filter((a) => a.kind === 'assemble' && a.targetIds.length > 3); expect(tracks.length).toBeGreaterThanOrEqual(3);
    for (const a of tracks) { // 한 묶음(층)의 도착은 짧은 구간에 몰린다 (트랙 길이보다 짧다)
      const fr = a.targetIds.map((id) => v.at(id)); expect(Math.max(...fr) - Math.min(...fr)).toBeLessThanOrEqual(a.durationFrames);
    }
    const hy = (id: string) => pos(id)[1]!; const lowest = [...v.ids].sort((x, y) => hy(x) - hy(y)).slice(0, 5); const top = [...v.ids].sort((x, y) => hy(y) - hy(x)).slice(0, 5);
    expect(Math.max(...lowest.map(v.at))).toBeLessThan(Math.min(...top.map(v.at)));
  });

  it('Magnetic: parts arrive from the inside out and come in from the sides, curving', () => {
    const v = sample('magnetic'); const c = [mid(0), mid(1), mid(2)];
    const r = (id: string) => { const p = pos(id); return Math.hypot((p[0]! - c[0]!) / 340, (p[1]! - c[1]!) / 130, (p[2]! - c[2]!) / 120); };
    expect(spearman(v.ids.map(r), v.ids.map((id) => v.at(id)))).toBeGreaterThan(0.7);
    const tracks = buildScene(v.s).animationTracks.filter((a) => a.kind === 'assemble'); expect(tracks.every((a) => a.direction === 'outward' && !!a.path)).toBe(true);
    const f = buildScene(v.s).startFrame + Math.round((buildTiming(buildScene(v.s).durationFrames).accelerate + buildTiming(buildScene(v.s).durationFrames).slow) / 2);
    const fly = Object.values(evaluate(v.s, f, v.ctx)!.model!.instances).filter((i) => i.visible && len(i.offset) > 1e-6);
    expect(fly.filter((i) => Math.abs(i.offset[0]) > Math.abs(i.offset[1]) * 0.3).length).toBeGreaterThan(0); // 옆에서도 온다
  });

  it('Wave: parts arrive from one end of the long side to the other, and fly in from the far side', () => {
    const v = sample('wave'); expect(spearman(v.ids.map((id) => pos(id)[0]!), v.ids.map((id) => v.at(id)))).toBeGreaterThan(0.85);
    const tracks = buildScene(v.s).animationTracks.filter((a) => a.kind === 'assemble'); expect(tracks.every((a) => a.direction === 'right')).toBe(true);
    const f = buildScene(v.s).startFrame + Math.round((buildTiming(buildScene(v.s).durationFrames).accelerate + buildTiming(buildScene(v.s).durationFrames).slow) / 2);
    const fly = Object.values(evaluate(v.s, f, v.ctx)!.model!.instances).filter((i) => i.visible && len(i.offset) > 1e-6); expect(fly.length).toBeGreaterThan(0);
    expect(fly.filter((i) => i.offset[0] > 0).length / fly.length).toBeGreaterThan(0.95);
  });

  it('the four variants make four different orders of arrival', () => {
    const orders = BUILD_VARIANTS.map((variant) => { const v = sample(variant); return [...v.ids].sort((a, b) => v.at(a) - v.at(b) || (a < b ? -1 : 1)).slice(0, 12).join(','); });
    expect(new Set(orders).size).toBe(4);
  });
});

describe('Satisfying Build: not every part moves the same way', () => {
  it('big parts take longer to fly than small ones (speedVar), and each part slows down into its place (the curve)', () => {
    const MID = synthetic({ n: 400 }); const { snapshot: s, ctx } = build({ model: MID, feel: 'bold' }); const sc = buildScene(s); const arr = arrivalOf(s, ctx);
    // 부품마다 처음 보인 프레임 ~ 놓인 프레임 (Accelerate 구간의 부품만)
    const first = new Map<string, number>(); const tm = buildTiming(sc.durationFrames);
    for (let f = sc.startFrame; f < sc.startFrame + tm.slow; f++) for (const [id, v] of Object.entries(evaluate(s, f, ctx)!.model!.instances)) if (v.visible && len(v.offset) > 1e-6 && !first.has(id)) first.set(id, f);
    const flight = (kind: 'big' | 'small') => { const xs: number[] = []; for (const i of MID.instances) { const isBig = i.part === 0 || i.part === 2; if ((kind === 'big') === isBig && first.has(i.id) && arr.get(i.id)! < sc.startFrame + tm.slow) xs.push(arr.get(i.id)! - first.get(i.id)!); } return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length); };
    expect(flight('big')).toBeGreaterThan(flight('small') * 1.15);
  });

  it('the tracks use the Feel: calm / balanced / bold give different curves, speed spreads and caps', () => {
    const t = (feel: string) => buildScene(build({ feel }).snapshot).animationTracks.filter((a) => a.kind === 'assemble' && a.targetIds.length > 3)[0]!;
    expect([t('calm').curve, t('balanced').curve, t('bold').curve]).toEqual([MOTION_CONFIG.feel.calm.curve, MOTION_CONFIG.feel.balanced.curve, MOTION_CONFIG.feel.bold.curve]);
    expect(t('bold').speedVar!).toBeGreaterThan(t('calm').speedVar!);
  });

  for (const feel of ['calm', 'balanced', 'bold'] as const) {
    it(`${feel}: even Voltron-sized models (2300 parts) never have more parts flying than the cap after the burst`, () => {
      const { snapshot: s, ctx } = build({ model: BIG, feel }); const sc = buildScene(s); const tm = buildTiming(sc.durationFrames);
      const cap = Math.floor(MOTION_CONFIG.feel[feel].maxMovingParts * BUILD_CONFIG.capScale.large);
      const plan = buildTracks(BIG, 'rain', feel, sc.durationFrames); expect(plan.simple).toBe(false); expect(plan.cap).toBe(cap);
      let peak = 0; for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames; f += 1) peak = Math.max(peak, flying(s, ctx, f).length);
      expect(peak, `peak ${peak}`).toBeLessThanOrEqual(cap + 12); // 하나씩 붙는 부품(Start · Slow Down · Final)이 따로 더해질 수 있는 여유
      expect(peak).toBeGreaterThan(20);
    });
  }

  it('too many parts for the track list falls back to one whole-model build with the cap, and still ends in place', () => {
    const plan = buildTracks(synthetic({ n: BUILD_CONFIG.maxTargetIds + 5 }), 'rain', 'balanced', 300); expect(plan.simple).toBe(true);
    expect(plan.tracks.filter((a) => a.kind === 'assemble')).toHaveLength(1); expect(plan.tracks.find((a) => a.kind === 'assemble')!.targetIds).toEqual([]);
    const none = buildTracks(null, 'rain', 'balanced', 300); expect(none.simple).toBe(true);
  });
});

describe('Satisfying Build: part sizes and the empty beat (polish)', () => {
  /** 부품 무게(weight_g)가 있는 합성 모델: 부품 종류 0은 아주 가볍고(0.5 g) 종류 3은 무겁다(12 g) — 위쪽(순서의 끝)에 가벼운 부품이 많고 무거운 부품이 몇 개 섞여 있다 */
  const weighted = (): ModelInfo => {
    const list: ModelInstanceInfo[] = []; for (let i = 0; i < 160; i++) list.push({ id: `w${i}`, submodel: 1, color: 71, part: i % 7 === 0 ? 3 : i % 2 ? 2 : 0, transform: at(-160 + (i % 12) * 20, 8 + Math.floor(i / 12) * 9.6, -50 + (i % 5) * 20) });
    const parts = [{ designation: '3005', name: 'Brick 1 x 1', weight_g: 0.5 }, { designation: '3024', name: 'Plate 1 x 1', weight_g: 0.3 }, { designation: '3003', name: 'Brick 2 x 2', weight_g: 2 }, { designation: '3033', name: 'Plate 6 x 10', weight_g: 12 }];
    return modelInfoOf({ min: [-170, 0, -60], max: [170, 170, 60] }, list, { parts });
  };
  it('partSizes reads weight_g, and is null when most parts have no weight (the old order is kept)', () => {
    expect(partSizes(HOUSE)).toBeNull(); expect(partSizes(null)).toBeNull();
    const w = weighted(); const size = partSizes(w)!; expect(size).not.toBeNull();
    expect(size(w.instances.find((i) => i.part === 3)!.id)).toBe(12);
  });

  it('bigLast moves the biggest k of the tail window to the end in their own order, and leaves the rest alone', () => {
    const size = (id: string) => ({ a: 1, b: 9, c: 2, d: 8, e: 1, f: 1 }[id] ?? 1);
    expect(bigLast(['x', 'a', 'b', 'c', 'd', 'e', 'f'], 2, 5, size)).toEqual(['x', 'a', 'c', 'e', 'f', 'b', 'd']);
    expect(bigLast(['a', 'b'], 2, 5, size)).toEqual(['a', 'b']); expect(bigLast(['a', 'b', 'c'], 0, 5, size)).toEqual(['a', 'b', 'c']);
  });

  it('with part weights, Slow Down and Final Click are the biggest parts of the top of the build, and bigger parts fly longer', () => {
    const w = weighted(); const size = partSizes(w)!; const frames = buildFrames(360, 30)[1];
    const tracks = buildTracks(w, 'rain', 'balanced', frames).tracks; const slow = tracks.filter((t) => t.id.includes('-slow-')); const fin = tracks.find((t) => t.id.endsWith('-final'))!;
    const tail = [...slow.map((t) => t.targetIds![0]!), fin.targetIds![0]!]; expect(tail).toHaveLength(BUILD_CONFIG.slow.parts + 1);
    const order = buildOrder(w, 'rain', 42).ids; const window = order.slice(-Math.max(tail.length, Math.round(order.length * BUILD_CONFIG.size.tailShare)));
    const rest = window.filter((id) => !tail.includes(id)); expect(rest.length).toBeGreaterThan(0);
    expect(Math.min(...tail.map(size))).toBeGreaterThanOrEqual(Math.max(...rest.map(size)));
    const flights = slow.map((t) => ({ size: size(t.targetIds![0]!), dur: t.durationFrames })).sort((x, y) => x.size - y.size);
    expect(flights.at(-1)!.size).toBeGreaterThan(flights[0]!.size); expect(flights.at(-1)!.dur).toBeGreaterThan(flights[0]!.dur); // 가장 큰 부품이 가장 작은 부품보다 오래 난다
  });

  it('no part weights: the order and the arrivals are exactly what they were', () => {
    const plain = buildTracks(HOUSE, 'rain', 'balanced', buildFrames(360, 30)[1]).tracks; const again = buildTracks(HOUSE, 'rain', 'balanced', buildFrames(360, 30)[1]).tracks;
    expect(plain).toEqual(again); expect(partSizes(HOUSE)).toBeNull();
  });

  it('the first brick starts flying on the first frame of the Build scene, so the stage is not left empty after the Burst', () => {
    const { snapshot: s, ctx } = build(); const b = buildScene(s);
    expect(BUILD_CONFIG.start.arriveS[0]).toBeGreaterThanOrEqual(BUILD_CONFIG.start.flightS - 1e-9);
    expect(flying(s, ctx, b.startFrame).length).toBeGreaterThan(0);
  });
});

describe('Satisfying Build: Complete framing for tall models (polish)', () => {
  const tall = (): ModelInfo => { // 키 큰 모델: 가로 40 × 세로 200 (너비/높이 < tallBelow)
    const list: ModelInstanceInfo[] = []; for (let i = 0; i < 100; i++) list.push({ id: `t${i}`, submodel: 1, color: 71, part: i % 4, transform: at(-20 + (i % 4) * 12, 10 + Math.floor(i / 4) * 8, (i % 3) * 10) });
    return modelInfoOf({ min: [-25, 0, -15], max: [25, 210, 25] }, list, { parts: PARTS });
  };
  it('a tall model stands smaller in Complete (completeFill) so its top is not on the edge; a wide one keeps the normal size', () => {
    const complete = (m: ModelInfo) => sortedScenes(build({ model: m }).snapshot.scenes).at(-1)!.cameraTrack.options.fill;
    expect(buildElevationDeg(tall())).toBe(BUILD_CONFIG.camera.elevationDeg.tall); expect(complete(tall())).toBe(BUILD_CONFIG.camera.completeFill);
    expect(complete(HOUSE)).toBe(DIRECTION_CONFIG.fill.target); expect(BUILD_CONFIG.camera.completeFill).toBeLessThan(DIRECTION_CONFIG.fill.target);
  });
});
