// 렌더 · 카메라 기초 (3D 영상 템플릿 4개): ① 카메라 호 — 턴테이블(설명서 홍보 · 조립 미리보기)과 쇼케이스 orbit의 고도 · 거리가 시간에 따라 완만하게 변한다 (모델 투어 · 사람이 만든 orbit은 그대로)
// ② 빛이 카메라를 따라 돌지 않는다 (월드 고정에 가깝게) ③ 어두운 배경의 바닥 그림자 ④ 세로 구도: 모델이 글자를 피한 자리 안에서 아래쪽 여유를 쓴다. 순수 — evaluate()만, DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import { sceneArc, turntableArc } from '../src/lib/media-scene/camera-arc';
import {
  buildProjectFromTemplate, evaluate, modelInfoOf, sortedScenes, validateSnapshot, withSilhouette,
  type MediaAspect, type MediaTemplateSlug, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';

const FPS = 30;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 층마다 단계가 하나씩 쌓이는 모델 (윤곽 포함) */
function layered(size: Vec3, layers = 8, perLayer = 40): ModelInfo {
  const [sx, sy, sz] = size; const list: ModelInstanceInfo[] = []; const g = Math.ceil(Math.sqrt(perLayer));
  for (let l = 0; l < layers; l++) for (let i = 0; i < perLayer; i++) {
    list.push({ id: String(list.length), submodel: 1, color: 71, step: l + 1, transform: at(((i % g) / Math.max(1, g - 1) - 0.5) * sx * 0.9, (l / Math.max(1, layers - 1)) * sy * 0.95, (Math.floor(i / g) / Math.max(1, g - 1) - 0.5) * sz * 0.9) });
  }
  return modelInfoOf(withSilhouette({ min: [-sx / 2, 0, -sz / 2], max: [sx / 2, sy, sz / 2] }, list), list, { submodels: [{ id: 1, name: 'Body' }] });
}
const MODELS: [string, ModelInfo][] = [['house', layered([310, 210, 240])], ['long', layered([900, 120, 140], 6)], ['tall', layered([90, 600, 90], 12, 24)]];
const build = (slug: MediaTemplateSlug, model: ModelInfo, aspect: MediaAspect = '9:16', seconds = 20): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect, durationS: seconds, fps: FPS, hasModel: true, modelAssetId: 'model', model, hasBuildSteps: true, title: 'Winter Cabin', creator: 'Mira Kim', partCount: model.instances.length }).snapshot;
const ctx = (model: ModelInfo) => ({ models: { model } });
/** 한 프레임의 카메라 고도 (도) · 바라보는 점까지의 거리 */
function look(s: ProjectSnapshot, f: number, model: ModelInfo) {
  const c = evaluate(s, f, ctx(model))!.camera!; const d = [0, 1, 2].map((k) => c.position[k]! - c.target[k]!); const dist = Math.hypot(...d);
  return { el: (Math.asin(d[1]! / dist) * 180) / Math.PI, dist, camera: c };
}
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); expect(v.ok ? [] : v.issues).toEqual([]); };
const frames = (s: ProjectSnapshot, step = 3) => Array.from({ length: Math.floor((s.durationFrames - 1) / step) + 1 }, (_, i) => i * step);
const A = DIRECTION_CONFIG.arc;

describe('카메라 호 (camera-arc)', () => {
  it('turntableArc: 양 끝이 같고 기울기가 0, 고도는 ±elevationDeg, 거리 곱은 1 ~ 1 + distance 안 (모델 쪽으로 더 가까워지지 않는다)', () => {
    const a0 = turntableArc(0), a1 = turntableArc(1);
    expect(a0.elevation).toBeCloseTo(a1.elevation, 9); expect(a0.distance).toBeCloseTo(a1.distance, 9);
    expect(a0.elevation).toBeCloseTo(-A.turntable.elevationDeg, 9); expect(turntableArc(0.5).elevation).toBeCloseTo(A.turntable.elevationDeg, 9);
    for (let i = 0; i <= 100; i++) {
      const u = i / 100; const a = turntableArc(u);
      expect(Math.abs(a.elevation)).toBeLessThanOrEqual(A.turntable.elevationDeg + 1e-9);
      expect(a.distance).toBeGreaterThanOrEqual(1 - 1e-12); expect(a.distance).toBeLessThanOrEqual(1 + A.turntable.distance + 1e-9);
    }
    expect(Math.abs(turntableArc(0.01).elevation - turntableArc(0).elevation)).toBeLessThan(0.02); // 시작이 부드럽다 (코사인)
    expect(turntableArc(-3)).toEqual(turntableArc(0)); expect(turntableArc(9)).toEqual(turntableArc(1)); // 범위 밖은 붙잡는다
  });
  it('sceneArc: 고도는 올랐다 내려와 양 끝은 템플릿 고도 그대로, 거리는 멀리서 시작해 맞춤 거리(1)로 끝난다', () => {
    expect(sceneArc(0).elevation).toBeCloseTo(0, 9); expect(sceneArc(1).elevation).toBeCloseTo(0, 9); expect(sceneArc(0.5).elevation).toBeCloseTo(A.scene.elevationDeg, 9);
    expect(sceneArc(0).distance).toBeCloseTo(1 + A.scene.push, 9); expect(sceneArc(1).distance).toBeCloseTo(1, 9);
    let prev = Infinity; for (let i = 0; i <= 50; i++) { const d = sceneArc(i / 50).distance; expect(d).toBeLessThanOrEqual(prev + 1e-12); expect(d).toBeGreaterThanOrEqual(1 - 1e-12); prev = d; }
  });

  for (const [name, model] of MODELS) {
    it(`${name}: 설명서 홍보 · 조립 미리보기의 턴테이블은 고도가 기본 ± 호 안에서 오르내리고 컷을 건너도 튀지 않는다`, () => {
      const base = DIRECTION_CONFIG.turntable.elevationDeg;
      for (const slug of ['instructions-promo-light', 'assembly-preview'] as const) {
        const s = build(slug, model, '9:16', slug === 'assembly-preview' ? 22 : 20);
        valid(s);
        const seq = frames(s, 1).map((f) => look(s, f, model));
        const els = seq.map((x) => x.el);
        expect(Math.min(...els), `${slug} low`).toBeGreaterThan(base - A.turntable.elevationDeg - 0.6);
        expect(Math.max(...els), `${slug} high`).toBeLessThan(base + A.turntable.elevationDeg + 0.6);
        expect(Math.max(...els) - Math.min(...els), `${slug} moves`).toBeGreaterThan(A.turntable.elevationDeg * 1.5); // 실제로 움직인다 (예전: 고정)
        // 한 프레임 사이 고도 변화가 작다 (컷 포함 — 이어진 하나의 호). 거리는 컷 안에서만 본다 (컷에서는 글자 자리가 달라 모델 자리가 바뀐다 — 호와 상관없다)
        const starts = new Set(s.scenes.map((x) => x.startFrame));
        for (let i = 1; i < seq.length; i++) {
          expect(Math.abs(seq[i]!.el - seq[i - 1]!.el), `${slug} el step ${i}`).toBeLessThan(0.4);
          if (!starts.has(i)) expect(Math.abs(seq[i]!.dist / seq[i - 1]!.dist - 1), `${slug} dist step ${i}`).toBeLessThan(0.06);
        }
        // 카메라는 모델 상자 밖 · 바닥 위
        for (const x of seq.filter((_, i) => i % 15 === 0)) {
          const p = x.camera.position; const b = model.bounds;
          expect(p.every((v, k) => v > b.min[k]! - 1 && v < b.max[k]! + 1)).toBe(false);
          expect(x.el).toBeGreaterThan(5);
        }
      }
    });
  }

  it('쇼케이스(cinematic-reveal)의 orbit 장면: 양 끝 고도는 템플릿이 정한 값, 가운데는 호만큼 높고, 거리는 호가 없을 때(템플릿 없음)와 견줘 거의 가까워지지 않고(고도가 달라 맞춤 거리가 조금 다르다) 멀리서 다가온다', () => {
    for (const [name, model] of MODELS) {
      const s = build('cinematic-reveal', model); const plain = { ...s, templateSlug: null };
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset === 'orbit' && !x.animationTracks.some((a) => a.kind === 'explode'))) {
        const base = sc.cameraTrack.options.elevationDeg; const f0 = sc.startFrame, f1 = sc.startFrame + sc.durationFrames - 1, mid = sc.startFrame + Math.floor(sc.durationFrames / 2);
        const a = look(s, f0, model), m = look(s, mid, model), b = look(s, f1, model);
        expect(a.el, `${name} ${sc.name} start`).toBeCloseTo(base, 0); expect(b.el, `${name} ${sc.name} end`).toBeCloseTo(base, 0);
        expect(m.el, `${name} ${sc.name} mid`).toBeGreaterThan(base + A.scene.elevationDeg * 0.7);
        // 거리: 호가 없을 때와 견준 비 — 처음이 끝보다 멀다
        const ratio = (f: number) => look(s, f, model).dist / look(plain, f, model).dist;
        for (let f = f0; f <= f1; f += 4) expect(ratio(f), `${name} ${sc.name} f${f}`).toBeGreaterThan(0.97); // 고도가 달라 맞춤 거리가 조금 다르다 — 호의 거리 곱 자체는 ≥ 1
        expect(ratio(f0), `${name} ${sc.name} push-in`).toBeGreaterThan(ratio(f1) + A.scene.push * 0.3);
      }
    }
  });

  it('모델 투어(hero-reveal)의 orbit과 사람이 만든 orbit(템플릿 없음)은 예전 그대로 — 장면 안 고도가 일정하다', () => {
    const [, model] = MODELS[0]!;
    const tour = build('hero-reveal', model);
    const plain = { ...build('cinematic-reveal', model), templateSlug: null };
    for (const s of [tour, plain]) {
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset === 'orbit' && !x.animationTracks.length)) {
        const els = [0, 0.25, 0.5, 0.75, 1].map((u) => look(s, sc.startFrame + Math.round(u * (sc.durationFrames - 1)), model).el);
        expect(Math.max(...els) - Math.min(...els), `${s.templateSlug} ${sc.name}`).toBeLessThan(0.05);
      }
    }
  });
});
