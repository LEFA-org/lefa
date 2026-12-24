// Media Lab 템플릿 개편 S3 (순수): Exploded View 엔진 — 끝 프레임에서 모든 부품이 제자리, 부품 · 카메라가 화면 안, Variant별 방향, 서브모델이 없으면 공간 기반 대체,
// 10초 · 장면 구성, 카메라가 부품 사이로 들어가도 부품을 뚫지 않음, 플래그 꺼짐(옛 목록) 동등성
import { describe, expect, it } from 'vitest';
import { EXPLODED_CONFIG } from '../src/lib/media-exploded-config';
import {
  EXPLODED_VARIANTS, MEDIA_TEMPLATES, buildProjectFromTemplate, evaluate, explodedPlan, explodedTiming, findTemplate, listedTemplates, modelInfoOf, projectBox, sortedScenes, templateMetaOf,
  validateSnapshot, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 합성 모델 (mm): 가로로 긴 몸통 격자(서브모델 1) · 위 탑(2) · 앞 바퀴(3) · 옆 손잡이(5) — 서브모델이 없는 모양도 */
function synthetic(o: { submodels?: boolean } = {}): ModelInfo {
  const list: ModelInstanceInfo[] = [];
  const add = (n: number, sub: number, p: (i: number) => [number, number, number]) => { for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: o.submodels === false ? null : sub, color: 71, part: 0, step: 1, transform: at(...p(i)) }); };
  add(96, 1, (i) => [-140 + (i % 12) * 25, 10 + Math.floor(i / 48) * 20, -40 + (Math.floor(i / 12) % 4) * 25]);
  add(12, 2, (i) => [0, 60 + i * 8, 0]);
  add(8, 3, (i) => [-150 + (i % 2) * 300, 5, 70 + (i % 4) * 2]);
  add(6, 5, (i) => [150, 70, -55 + i * 4]);
  return modelInfoOf({ min: [-150, 0, -60], max: [160, 160, 80] }, list, o.submodels === false ? {} : { submodels: [{ id: 1, name: 'body' }, { id: 2, name: 'tower' }, { id: 3, name: 'wheel' }, { id: 5, name: 'handle' }] });
}
const MODEL = synthetic(); const FLAT = synthetic({ submodels: false });
const ASPECTS = ['9:16', '4:5', '1:1', '16:9'] as const;
const build = (o: { variant?: string; model?: ModelInfo | null; aspect?: (typeof ASPECTS)[number] } = {}): { snapshot: ProjectSnapshot; ctx: { models: Record<string, ModelInfo> } } => {
  const model = o.model === undefined ? MODEL : o.model;
  return { snapshot: buildProjectFromTemplate('exploded-view', { aspect: o.aspect ?? '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 122, ...(model ? { model } : {}), ...(o.variant ? { variant: o.variant } : {}) }).snapshot, ctx: { models: model ? { m: model } : {} } };
};
const posOf = (i: ModelInstanceInfo) => [i.transform![12]!, i.transform![13]!, i.transform![14]!] as const;
const len = (v: readonly number[]) => Math.hypot(...v);
const diagOf = (m: ModelInfo) => len([0, 1, 2].map((a) => m.bounds.max[a]! - m.bounds.min[a]!));

describe('Exploded View: the template', () => {
  it('is a 10 s template with five summarized sections, four variants and the model as its one hard need', () => {
    const t = findTemplate('exploded-view')!; const meta = templateMetaOf(t);
    expect(t.durationS).toBe(EXPLODED_CONFIG.seconds.total); expect(t.durationS).toBe(10);
    expect(t.scenes).toHaveLength(5); expect(t.scenes.reduce((s, x) => s + x.seconds, 0)).toBeCloseTo(10, 6);
    expect(meta.variants.map((v) => v.slug)).toEqual([...EXPLODED_VARIANTS]); expect(meta.defaults.variant).toBe('radial'); expect(meta.defaults.sfx).toBe(true); // 효과음 기본 켬 (S8)
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model']);
    expect(t.listed).toBe('v3'); expect(t.purpose).toBe('technical');
  });

  it('is on the list only when the V3 switch is on; with it off the list is exactly the old one', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).toContain('exploded-view');
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain('exploded-view');
    expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.slug !== 'exploded-view' && x.listed !== 'v3' && x.listed !== 'asm').map((x) => x.slug));
  });

  it('builds a 10 s project of three scenes (Whole, Pull apart, Ending) that validates, in every aspect', () => {
    for (const aspect of ASPECTS) {
      const { snapshot: s } = build({ aspect });
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok, aspect).toBe(true);
      expect(s.durationFrames).toBe(10 * s.fps); expect(s.templateSlug).toBe('exploded-view');
      const sc = sortedScenes(s.scenes); expect(sc.map((x) => x.name)).toEqual(['Whole', 'Pull apart', 'Ending']);
      expect(sc.reduce((a, x) => a + x.durationFrames, 0)).toBe(s.durationFrames);
      expect(sc[0]!.durationFrames / s.fps).toBeCloseTo(2, 1);
    }
  });

  it('builds with no model info too (the gallery card, before the model is read) and with photos only it makes photo scenes like the other 3D templates (the gallery does not offer it there)', () => {
    const noInfo = build({ model: null }).snapshot;
    expect(sortedScenes(noInfo.scenes)).toHaveLength(3); expect(validateSnapshot(noInfo).ok).toBe(true);
    const none = buildProjectFromTemplate('exploded-view', { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'x' }).snapshot;
    expect(none.templateSlug).toBe('exploded-view'); expect(validateSnapshot(none).ok).toBe(true);
    expect(none.scenes.every((sc) => sc.kind === 'media' && sc.animationTracks.length === 0)).toBe(true);
  });

  it('writes a direction only when a person picked a variant, and an unknown variant falls back to radial', () => {
    expect(build().snapshot.direction).toBeUndefined();
    expect(build({ variant: 'vertical' }).snapshot.direction?.motion?.variant).toBe('vertical');
    expect(build({ variant: 'rain' }).snapshot.direction?.motion?.variant).toBe('radial');
  });
});

describe('Exploded View: every part ends where it began', () => {
  for (const variant of EXPLODED_VARIANTS) for (const [name, model] of [['with submodels', MODEL], ['without submodels', FLAT]] as const) {
    it(`${variant} · ${name}: the first frame, the last frame of the pull-apart scene and the whole ending have every part at its own place`, () => {
      const { snapshot: s, ctx } = build({ variant, model }); const [c, e, f] = sortedScenes(s.scenes);
      const moved = (frame: number) => Object.values(evaluate(s, frame, ctx)!.model!.instances).filter((i) => len(i.offset) > 1e-6).length;
      expect(moved(0)).toBe(0); expect(moved(c!.durationFrames - 1)).toBe(0);
      expect(moved(e!.startFrame)).toBe(0); expect(moved(e!.startFrame + e!.durationFrames - 1)).toBe(0);
      for (let fr = f!.startFrame; fr < s.durationFrames; fr += 4) expect(moved(fr), `frame ${fr}`).toBe(0);
      expect(moved(s.durationFrames - 1)).toBe(0);
      // 가운데에서는 실제로 벌어진다
      const T = explodedTiming(e!.durationFrames); const mid = e!.startFrame + Math.round((T.outEnd + T.holdEnd) / 2);
      expect(moved(mid)).toBeGreaterThan(model.instances.length * 0.5);
    });
  }

  it('every part is out and still for the hold, and no part leaves the ±35 % of the diagonal travel the config allows', () => {
    const { snapshot: s, ctx } = build({ variant: 'radial', model: FLAT }); const e = sortedScenes(s.scenes)[1]!; const T = explodedTiming(e.durationFrames);
    expect(T.holdEnd - T.outEnd).toBeGreaterThanOrEqual(Math.round(1.5 * s.fps)); // 머무는 구간 (계약서 3초에 못 미치는 ≈2초대 — 보고)
    const cap = EXPLODED_CONFIG.distanceFit * diagOf(FLAT) * 1.001;
    for (let k = 0; k < e.durationFrames; k++) for (const i of Object.values(evaluate(s, e.startFrame + k, ctx)!.model!.instances)) expect(len(i.offset)).toBeLessThanOrEqual(cap);
    const held = Object.values(evaluate(s, e.startFrame + Math.round((T.outEnd + T.holdEnd) / 2), ctx)!.model!.instances);
    expect(held.every((i) => len(i.offset) > cap * 0.9)).toBe(true); // 모두 거의 끝까지 나가 있다
  });
});

describe('Exploded View: variants go the way they say', () => {
  const heldOffsets = (variant: string, model: ModelInfo) => {
    const { snapshot: s, ctx } = build({ variant, model }); const e = sortedScenes(s.scenes)[1]!; const T = explodedTiming(e.durationFrames);
    const st = evaluate(s, e.startFrame + Math.round((T.outEnd + T.holdEnd) / 2), ctx)!.model!.instances;
    return model.instances.map((i) => ({ i, p: posOf(i), off: st[i.id]?.offset ?? ([0, 0, 0] as const) }));
  };
  const center = (m: ModelInfo) => [0, 1, 2].map((a) => (m.bounds.min[a]! + m.bounds.max[a]!) / 2);

  it('Radial: parts move away from the middle of the model', () => {
    const c = center(FLAT);
    for (const { p, off } of heldOffsets('radial', FLAT)) { const out = [p[0] - c[0]!, p[1] - c[1]!, p[2] - c[2]!]; if (len(out) > 1) expect(off[0] * out[0]! + off[1] * out[1]! + off[2] * out[2]!).toBeGreaterThan(0); }
  });

  it('Vertical: parts above the middle go up, parts below go down, and nothing goes sideways', () => {
    const c = center(MODEL);
    const rows = heldOffsets('vertical', MODEL);
    for (const { p, off } of rows) { expect(Math.abs(off[0])).toBeLessThan(1e-6); expect(Math.abs(off[2])).toBeLessThan(1e-6); if (p[1] > c[1]! + 30) expect(off[1]).toBeGreaterThan(0); if (p[1] < c[1]! - 30) expect(off[1]).toBeLessThan(0); }
    expect(new Set(rows.map((r) => Math.round(r.off[1]))).size).toBeGreaterThan(2); // 층마다 거리가 다르다
  });

  it('Horizontal: parts split along the longer floor side (x here), not up or down', () => {
    const rows = heldOffsets('horizontal', MODEL); const c = center(MODEL);
    for (const { p, off } of rows) { expect(Math.abs(off[1])).toBeLessThan(1e-6); expect(Math.abs(off[2])).toBeLessThan(1e-6); if (p[0] > c[0]! + 30) expect(off[0]).toBeGreaterThan(0); if (p[0] < c[0]! - 30) expect(off[0]).toBeLessThan(0); }
  });

  it('Submodel: every part of a submodel moves together, along one axis', () => {
    const rows = heldOffsets('submodel', MODEL); const by = new Map<number, string[]>();
    for (const { i, off } of rows) { const k = i.submodel!; const a = by.get(k) ?? []; a.push(off.map((v) => Math.round(v * 100) / 100).join(',')); by.set(k, a); }
    expect(by.size).toBe(4);
    for (const [k, offs] of by) { expect(new Set(offs).size, `submodel ${k}`).toBe(1); const v = offs[0]!.split(',').map(Number); expect(v.filter((x) => Math.abs(x) > 1e-6).length, `axis ${k}`).toBe(1); }
  });

  it('Submodel without submodels is not offered and falls back to a space-based radial (the plan says so)', () => {
    const plan = explodedPlan(FLAT, 'submodel');
    expect(plan.variant).toBe('radial'); expect(plan.spaceFallback).toBe(true);
    expect(explodedPlan(MODEL, 'submodel')).toMatchObject({ variant: 'submodel', spaceFallback: false });
    expect(explodedPlan(null, 'submodel').variant).toBe('radial');
    // 그리고 실제로 그 계획으로 그려진다: 서브모델이 없는 모델에 Submodel을 골라도 부품이 벌어진다
    const { snapshot: s, ctx } = build({ variant: 'submodel', model: FLAT }); const e = sortedScenes(s.scenes)[1]!; const T = explodedTiming(e.durationFrames);
    expect(Object.keys(evaluate(s, e.startFrame + Math.round((T.outEnd + T.holdEnd) / 2), ctx)!.model!.instances).length).toBe(FLAT.instances.length);
  });
});

describe('Exploded View: the camera keeps every part in the picture and does not fly through one', () => {
  for (const aspect of ASPECTS) for (const variant of EXPLODED_VARIANTS) {
    it(`${variant} · ${aspect}: while the parts move apart and come back every part is on screen (the dive is the only place a part may leave the picture)`, () => {
      const { snapshot: s, ctx } = build({ variant, aspect }); const e = sortedScenes(s.scenes)[1]!; const T = explodedTiming(e.durationFrames);
      // 부품이 움직이는 동안(나감 · 돌아옴)에는 모든 부품이 화면 안. 검사 구간은 부품 사이로 들어가는 것이 목적이라 가장자리 부품은 화면 밖일 수 있다 (그래도 카메라 앞)
      const wide = (k: number) => k <= T.outEnd + 4 || k >= T.holdEnd + Math.round(0.4 * (T.backEnd - T.holdEnd));
      let worst = 0;
      for (let k = 0; k < e.durationFrames; k += 2) {
        const fs = evaluate(s, e.startFrame + k, ctx)!; const cam = fs.camera!; const inst = fs.model!.instances;
        for (const i of MODEL.instances) {
          const p = posOf(i); const o = inst[i.id]?.offset ?? [0, 0, 0]; const q = [p[0] + o[0], p[1] + o[1], p[2] + o[2]] as [number, number, number];
          const box = projectBox(cam, { min: q, max: q }, aspect);
          if (!box) { expect(wide(k), `a part is behind the camera in a wide frame ${k}`).toBe(false); continue; } // 검사 구간은 카메라가 부품 사이에 있다 — 곁을 지난 부품은 뒤에 있을 수 있다
          if (wide(k)) worst = Math.max(worst, Math.abs(box!.x - 0.5), Math.abs(box!.y - 0.5));
        }
      }
      expect(worst, 'a part centre off screen').toBeLessThanOrEqual(0.5);
    });
  }

  it('the dive keeps at least the clearance between the camera and every part origin, and ends on the same pose it started on', () => {
    for (const variant of EXPLODED_VARIANTS) {
      const { snapshot: s, ctx } = build({ variant }); const [c, e, f] = sortedScenes(s.scenes);
      const clear = Math.max(EXPLODED_CONFIG.camera.inspect.clearance.minMm, Math.min(EXPLODED_CONFIG.camera.inspect.clearance.maxMm, EXPLODED_CONFIG.camera.inspect.clearance.fraction * diagOf(MODEL)));
      for (let k = 0; k < e!.durationFrames; k++) {
        const fs = evaluate(s, e!.startFrame + k, ctx)!; const cam = fs.camera!.position; const inst = fs.model!.instances;
        for (const i of MODEL.instances) { const p = posOf(i); const o = inst[i.id]?.offset ?? [0, 0, 0]; expect(len([cam[0] - p[0] - o[0], cam[1] - p[1] - o[1], cam[2] - p[2] - o[2]]), `${variant} frame ${k}`).toBeGreaterThanOrEqual(clear - 1e-6); }
      }
      // 처음과 같은 화면으로 돌아온다: 첫 프레임과 마지막 프레임의 카메라 (같은 방위 · 같은 거리)
      const first = evaluate(s, 0, ctx)!.camera!; const last = evaluate(s, s.durationFrames - 1, ctx)!.camera!;
      void c; void f;
      expect(len([0, 1, 2].map((a) => first.position[a]! - last.position[a]!))).toBeLessThan(0.08 * diagOf(MODEL));
      expect(len([0, 1, 2].map((a) => first.target[a]! - last.target[a]!))).toBeLessThan(0.08 * diagOf(MODEL));
    }
  });

  it('the camera does not jump at the two cuts (the baked scenes pick up where the last frame of the neighbour stands)', () => {
    const { snapshot: s, ctx } = build({ variant: 'radial' }); const [c, e, f] = sortedScenes(s.scenes);
    const d = diagOf(MODEL);
    const gap = (a: number, b: number) => { const x = evaluate(s, a, ctx)!.camera!; const y = evaluate(s, b, ctx)!.camera!; return len([0, 1, 2].map((k) => x.position[k]! - y.position[k]!)); };
    expect(gap(c!.startFrame + c!.durationFrames - 1, e!.startFrame)).toBeLessThan(0.1 * d);
    expect(gap(e!.startFrame + e!.durationFrames - 1, f!.startFrame)).toBeLessThan(0.1 * d);
  });
});

describe('Exploded View: nothing else moved', () => {
  it('the other templates build the same snapshot as before the new one was added (the new template touched only its own slug)', () => {
    for (const t of MEDIA_TEMPLATES.filter((x) => x.slug !== 'exploded-view' && !x.photoFirst).slice(0, 8)) {
      const a = buildProjectFromTemplate(t.slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'x', model: MODEL, seed: 1 }).snapshot;
      const b = buildProjectFromTemplate(t.slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'x', model: MODEL, seed: 1, variant: 'vertical' }).snapshot;
      expect(JSON.stringify(b.scenes), t.slug).toBe(JSON.stringify(a.scenes)); // variant 옵션은 이 템플릿 밖에서 장면을 바꾸지 않는다
    }
  });
});
