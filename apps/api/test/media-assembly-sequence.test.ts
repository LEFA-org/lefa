// 조립 시퀀스(sequential) 보존 안전망: 부품 순서의 출처 · 단계 0 파일 · 5000부품 속도 · fullBuild · 하이라이트 구간 · 카메라가 모델 밖. DB 없음
// 시네마틱 조립 템플릿을 지우면서 같이 사라졌던 테스트 중 템플릿과 상관없는 것을 sequentialPlan 직접 호출로 옮겼다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAS_CONFIG } from '../src/lib/media-cinematic-assembly-config';
import { SCENE_LIMITS, modelInfoOf, type Bounds, type ModelInfo } from '../src/lib/media-scene';
import { sequentialPlan, type SequenceInput } from '../src/lib/media-scene/assembly-sequence/sequential';
import { shotClearance, shotKeyframes } from '../src/lib/media-scene/camera-shots';

const FPS = 30;
type GingerFx = { bounds: Bounds; parts: { designation: string; name: string; box: [number, number, number, number, number, number] }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as GingerFx;
const ginger = (o: { steps?: boolean; zero?: 'steps' | 'all' } = {}): ModelInfo => modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
  const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
  return { id: `i${i}`, part, step: o.zero ? 0 : o.steps === false ? null : step ?? null, submodel: o.zero === 'all' || o.steps === false ? null : submodel ?? null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
}), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, box: p.box })), submodels: FX.submodels });
/** 합성 모델: n개 브릭을 격자로 쌓는다 (steps = 층마다 한 단계) */
function synth(n: number, steps: boolean): ModelInfo {
  const W = Math.ceil(Math.sqrt(n / 4)); const box = [0, 0, 0, 16, 9.6, 16] as const;
  const instances = Array.from({ length: n }, (_, i) => { const layer = Math.floor(i / (W * W)); const r = i % (W * W); const x = (r % W) * 16, z = Math.floor(r / W) * 16, y = layer * 9.6; return { id: `s${i}`, part: i % 3, step: steps ? layer + 1 : null, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }; });
  const maxLayer = Math.floor((n - 1) / (W * W));
  return modelInfoOf({ min: [0, 0, 0], max: [W * 16, (maxLayer + 1) * 9.6, W * 16] }, instances, { parts: [0, 1, 2].map((i) => ({ designation: `${i}`, name: `Brick 2 x ${i + 2}`, box })) });
}
const input = (m: ModelInfo, o: Partial<SequenceInput> = {}): SequenceInput => ({ model: m, fps: FPS, frames: 600, seed: 1, idPrefix: 'a', endView: { yawDeg: 35, elevationDeg: 12, fill: 0.7 }, ...o });

describe('assembly-sequence/sequential: 순서의 출처', () => {
  it('a file whose parts are all step 0 counts as step-less: submodel or spatial order, never the real build order', () => {
    expect(sequentialPlan(input(ginger({ zero: 'steps' }))).source).toBe('submodel');
    expect(sequentialPlan(input(ginger({ zero: 'all' }))).source).toBe('spatial');
  });
  it('the order source is only called build-step when the file has build steps', () => {
    expect(sequentialPlan(input(ginger())).source).toBe('build-step');
    expect(sequentialPlan(input(ginger({ steps: false }))).source).toBe('spatial');
  });
  it('every part is targeted by a track exactly once, small to large', () => {
    for (const m of [synth(24, true), synth(300, true), ginger(), ginger({ steps: false })]) {
      const p = sequentialPlan(input(m, { frames: 900 }));
      const ids = p.tracks.flatMap((t) => t.targetIds);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(p.parts);
      expect(p.shots.length).toBeLessThan(Math.max(8, m.instances.length / 4)); expect(p.shots.length).toBeLessThanOrEqual(40);
    }
  });
  it('a synthetic 5000-part model plans fast and stays inside the limits', () => {
    const m = synth(5000, false); const t0 = performance.now(); const p = sequentialPlan(input(m, { frames: 1500 })); const ms = performance.now() - t0;
    expect(ms).toBeLessThan(6000); expect(p.tracks.length).toBeGreaterThan(0); expect(p.shots.length).toBeLessThanOrEqual(40);
  });
});

describe('assembly-sequence/sequential: fullBuild · 하이라이트 · 카메라', () => {
  it('fullBuild shows many parts individually inside the project limit', () => {
    const frames = SCENE_LIMITS.maxTotalSeconds * FPS - 300;
    const plan = sequentialPlan(input(ginger(), { frames, fullBuild: true }));
    expect(plan.individualParts).toBeGreaterThan(300); expect(plan.individualParts).toBeLessThanOrEqual(1461);
    expect(sequentialPlan(input(ginger(), { frames })).individualParts).toBeLessThan(plan.individualParts);
  });
  it('the spotlight comes from the track and the chosen strength reaches it', () => {
    const normal = sequentialPlan(input(ginger(), { frames: 900 })); const strong = sequentialPlan(input(ginger(), { frames: 900, spotlight: 'strong' }));
    const strengths = (p: typeof normal) => new Set(p.tracks.filter((t) => t.spotlight).map((t) => t.spotlight!.strength));
    // 기본은 하이라이트 없음 (2026-12-22 — 조립 중 부품이 밝아지지 않는다). 사람이 세기를 고르면 그 세기
    expect([...strengths(normal)]).toEqual([]);
    expect([...strengths(sequentialPlan(input(ginger(), { frames: 900, spotlight: 'normal' })))]).toEqual([CAS_CONFIG.spotlight.strength.normal]);
    expect([...strengths(strong)]).toEqual([CAS_CONFIG.spotlight.strength.strong]);
    expect(normal.tracks.some((t) => t.spotlight)).toBe(false);
  });
  it('the camera never goes inside the model and the shot count is far below the part count', () => {
    const m = ginger(); const p = sequentialPlan(input(m, { frames: 900 }));
    expect(p.shots.length).toBeLessThan(m.instances.length / 20);
    for (const aspect of ['9:16', '16:9', '1:1', '4:5'] as const) {
      const keys = shotKeyframes(p.shots, m.bounds, aspect, 900, 35);
      expect(shotClearance(keys, m.bounds), aspect).toBeGreaterThanOrEqual(0);
    }
  });
});
