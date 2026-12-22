// 렌더 · 카메라 기초 (3D 영상 템플릿 4개): ① 카메라 호 — 턴테이블(설명서 홍보 · 조립 미리보기)과 쇼케이스 orbit의 고도 · 거리가 시간에 따라 완만하게 변한다 (모델 투어 · 사람이 만든 orbit은 그대로)
// ② 빛이 카메라를 따라 돌지 않는다 (월드 고정에 가깝게) ③ 어두운 배경의 바닥 그림자 ④ 세로 구도: 모델이 글자를 피한 자리 안에서 아래쪽 여유를 쓴다. 순수 — evaluate()만, DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { CHECK_CONFIG, DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import { sceneArc, turntableArc } from '../src/lib/media-scene/camera-arc';
import { showcaseShotsOf } from '../src/lib/media-scene/evaluate';
import { followsAssembly } from '../src/lib/media-scene/showcase-follow';
import { cameraAzimuth, lightShiftDeg } from '../src/lib/media-scene/light-follow';
import {
  DARK_BACKGROUNDS, buildProjectFromTemplate, evaluate, floorShadowOf, isDarkBackground, fitToBox, heroAzimuth, lightRig, modelInfoOf, safeZoneRect, viewDir, sortedScenes, validateSnapshot, withSilhouette,
  projectBox, regionAvoiding, sceneTextBoxes, type Box, type CameraPose, type MediaAspect, type MediaTemplateSlug, type PastTemplateSlug, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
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
// 지운 Instructions Promo(instructions-promo-light)도 옛 프로젝트가 저장된 장면 그대로 열리므로 그때의 카메라 · 빛 · 글자 자리 규칙을 계속 본다 (Cinematic Assembly로 옮겨 감)
const build = (slug: MediaTemplateSlug | PastTemplateSlug, model: ModelInfo, aspect: MediaAspect = '9:16', seconds = 20): ProjectSnapshot =>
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
    expect(turntableArc(0).distance).toBeCloseTo(1, 9); expect(turntableArc(0.5).distance).toBeCloseTo(1 + A.turntable.distance, 9); // 처음 · 끝 = 맞춤 거리 (가장 크게), 가운데가 가장 물러난다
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
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset === 'orbit' && !x.animationTracks.some((a) => a.kind === 'explode') && !(followsAssembly(s.templateSlug, x) && showcaseShotsOf(s, x, model.bounds)))) { // (부품이 있는 모델의 Build 컷은 따라가는 카메라 — test/media-showcase-follow)
        const base = sc.cameraTrack.options.elevationDeg; const f0 = sc.startFrame, f1 = sc.startFrame + sc.durationFrames - 1, mid = sc.startFrame + Math.floor(sc.durationFrames / 2);
        const a = look(s, f0, model), m = look(s, mid, model), b = look(s, f1, model);
        expect(a.el, `${name} ${sc.name} start`).toBeCloseTo(base, 0); expect(b.el, `${name} ${sc.name} end`).toBeCloseTo(base, 0);
        expect(m.el, `${name} ${sc.name} mid`).toBeGreaterThan(base + A.scene.elevationDeg * 0.7);
        // 거리: 호가 없을 때와 견준 비 — 처음이 끝보다 멀다
        const ratio = (f: number) => look(s, f, model).dist / look(plain, f, model).dist;
        for (let f = f0; f <= f1; f += 4) expect(ratio(f), `${name} ${sc.name} f${f}`).toBeGreaterThan(0.97); // 고도가 달라 맞춤 거리가 조금 다르다 — 호의 거리 곱 자체는 ≥ 1
        // 채우는 비율이 아래 끝에 가까운 모델(키 큰 모델)은 거리 곱이 허락된 만큼만 — 그래도 처음이 끝보다 가깝지는 않다
        expect(ratio(f0), `${name} ${sc.name} push-in`).toBeGreaterThanOrEqual(ratio(f1) - 1e-3);
        if (name === 'house') expect(ratio(f0), `${name} ${sc.name} push-in`).toBeGreaterThan(ratio(f1) + A.scene.push * 0.3);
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

// ── ② 빛 따라가기 ──
const poseAt = (az: number, el = 24, dist = 400): CameraPose => { const d = viewDir(az, el); return { position: d.map((x) => x * dist) as Vec3, target: [0, 0, 0], fov: 35 }; };
const horiz = (v: Vec3) => (Math.atan2(v[0], v[2]) * 180) / Math.PI;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
describe('빛이 카메라를 따라 돌지 않는다 (light-follow)', () => {
  const L = DIRECTION_CONFIG.lightFollow;
  it('cameraAzimuth: viewDir의 방위 그대로, 곧게 내려다보면 null', () => {
    for (const az of [-170, -90, 0, 35, 120, 179]) expect(wrap(cameraAzimuth(poseAt(az).position, [0, 0, 0])! - az)).toBeCloseTo(0, 6);
    expect(cameraAzimuth([0, 100, 0], [0, 0, 0])).toBeNull();
  });
  it('lightShiftDeg: 영웅에서는 0, freeDeg 안에서는 벗어난 만큼 (완전 고정), 그 너머는 maxDeg로 눌려 붙고 부호를 따른다. 값이 없으면 0', () => {
    expect(lightShiftDeg(35, 35)).toBeCloseTo(0, 9);
    for (const off of [-60, -20, 10, 40, 70]) expect(lightShiftDeg(35 + off, 35)).toBeCloseTo(-off, 9);
    let prev = 0; for (let off = 0; off <= 180; off += 5) { const v = Math.abs(lightShiftDeg(35 + off, 35)); expect(v).toBeGreaterThanOrEqual(prev - 1e-9); expect(v).toBeLessThanOrEqual(L.maxDeg + 1e-9); prev = v; }
    expect(lightShiftDeg(35 + 150, 35)).toBeLessThan(0); expect(lightShiftDeg(35 - 150, 35)).toBeGreaterThan(0);
    expect(lightShiftDeg(null, 35)).toBe(0); expect(lightShiftDeg(10, null)).toBe(0); expect(lightShiftDeg(10, undefined)).toBe(0); expect(lightShiftDeg(Number.NaN, 35)).toBe(0);
  });
  it('lightRig: 영웅 각도의 카메라에서는 예전과 똑같다. 카메라가 영웅 둘레 ±freeDeg 안을 돌면 모든 빛의 월드 방향이 그대로다 (heroDeg가 없으면 카메라를 따라 돈다)', () => {
    const lighting = { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } as const; const hero = 35;
    expect(lightRig(lighting, poseAt(hero), { heroDeg: hero })).toEqual(lightRig(lighting, poseAt(hero)));
    const ref = lightRig(lighting, poseAt(hero), { heroDeg: hero });
    for (const off of [-L.freeDeg, -40, 25, 60, L.freeDeg]) {
      const r = lightRig(lighting, poseAt(hero + off), { heroDeg: hero });
      r.lights.forEach((l, i) => l.direction.forEach((x, k) => expect(x).toBeCloseTo(ref.lights[i]!.direction[k]!, 4)));
      const old = lightRig(lighting, poseAt(hero + off));
      expect(Math.abs(wrap(horiz(old.lights[0]!.direction) - horiz(ref.lights[0]!.direction)))).toBeCloseTo(Math.abs(off), 3); // 예전: 카메라와 같이 돈다
    }
    // 세기 · 색 · 반구광은 그대로 (방향만 바뀐다)
    const far = lightRig(lighting, poseAt(hero + 150), { heroDeg: hero });
    expect(far.hemisphere).toEqual(ref.hemisphere); expect(far.environment).toBe(ref.environment); expect(far.lights.map((l) => [l.color, l.intensity])).toEqual(ref.lights.map((l) => [l.color, l.intensity]));
  });
  it('영웅에서 아주 멀리(뒤쪽) 가도 빛은 카메라 쪽에 maxDeg 이상 등을 지지 않는다 — 면이 새까매지지 않는다', () => {
    const lighting = { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } as const;
    for (const off of [100, 140, 180, -180, -140]) {
      const cam = 35 + off; const r = lightRig(lighting, poseAt(cam), { heroDeg: 35 });
      expect(Math.abs(wrap(horiz(r.lights[0]!.direction) - cam))).toBeLessThanOrEqual(35 + L.maxDeg + 1e-6); // 카메라 기준 키 라이트 방위 = 35 + 보정(≤ maxDeg)
    }
  });
  it('evaluate(): 설명서 홍보 · 조립 미리보기 · 쇼케이스에서 카메라가 크게 돌아도 키 라이트의 월드 방향은 거의 그대로다 (예전에는 카메라를 따라 모델 둘레를 한 바퀴)', () => {
    const [, model] = MODELS[0]!;
    for (const slug of ['instructions-promo-light', 'assembly-preview', 'cinematic-reveal'] as const) {
      const s = build(slug, model, '9:16', slug === 'assembly-preview' ? 22 : 20);
      const hero = heroAzimuth(s); const dirs: number[] = []; const cams: number[] = [];
      for (const f of frames(s, 10)) {
        const fs = evaluate(s, f, ctx(model))!; if (fs.kind !== 'model' || !fs.lights || !fs.camera) continue;
        dirs.push(horiz(fs.lights.lights[0]!.direction)); cams.push(cameraAzimuth(fs.camera.position, fs.camera.target)!);
      }
      const spread = (xs: number[]) => Math.max(...xs.map((x) => Math.abs(wrap(x - xs[0]!))));
      expect(spread(cams), `${slug} camera turns`).toBeGreaterThan(60);
      expect(spread(dirs), `${slug} key light`).toBeLessThan(spread(cams) * 0.35); // 가장 많이 돌아도 카메라의 1/3 안쪽
      expect(hero).toBe(35);
    }
  });
  it('fitToBox: 그림자 방향도 같은 기준 — 영웅 각도의 카메라에서는 heroDeg가 있어도 없어도 같은 자세 (영웅에서 벗어나면 달라진다)', () => {
    const [, model] = MODELS[0]!; const R = safeZoneRect('9:16');
    const at = (az: number, heroDeg?: number) => fitToBox(model.bounds, viewDir(az, 24), 35, '9:16', { fill: 0.9, region: R, shadow: { azDeg: 35, elDeg: 35, ...(heroDeg === undefined ? {} : { heroDeg }) } }).pose.target;
    expect(at(35, 35)).toEqual(at(35));
    expect(at(95, 35)).not.toEqual(at(95));
  });
});

// ── ③ 어두운 배경의 바닥 그림자 ──
describe('바닥 그림자 (floor)', () => {
  const F = DIRECTION_CONFIG.floor;
  it('밝은 배경은 예전 그대로(0.22 · #1b1d22 — 공개 뷰어의 기본과 같다), 어두운 배경은 더 짙고 검정에 가깝다', () => {
    expect(floorShadowOf('studio_light')).toEqual({ opacity: 0.22, color: '#1b1d22' });
    for (const bg of ['warm_paper', 'sky', 'sunny'] as const) expect(floorShadowOf(bg)).toEqual(floorShadowOf('studio_light'));
    for (const bg of DARK_BACKGROUNDS) { expect(isDarkBackground(bg)).toBe(true); expect(floorShadowOf(bg).opacity).toBeGreaterThan(floorShadowOf('studio_light').opacity * 1.5); expect(floorShadowOf(bg).color).toBe('#000000'); }
    expect(F.surface.light.opacity).toBe(0.22);
    // 바닥 그림자는 뷰어 캔버스의 알파로 들어간다 — 품질 점검(modelEdges)이 알파 alphaMin 이상을 모델 픽셀로 센다. 그림자가 그보다 진하면 긴 그림자가 가장자리에 닿을 때 "모델이 잘렸다"고 잘못 나온다 (E2E 101-quality-check)
    expect(F.surface.dark.opacity * 255).toBeLessThan(CHECK_CONFIG.sample.alphaMin);
  });
  it('lightRig: background를 주면 floor가 붙고, 안 주면 붙지 않는다 (뷰어는 기본 그림자). 빛 목록은 그대로', () => {
    const lighting = { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } as const;
    const a = lightRig(lighting, poseAt(35)); const b = lightRig(lighting, poseAt(35), { background: 'studio_dark' });
    expect(a.floor).toBeUndefined(); expect(b.floor).toEqual(floorShadowOf('studio_dark')); expect({ ...b, floor: undefined }).toEqual({ ...a, floor: undefined });
  });
  it('evaluate(): 3D 장면의 빛에 그 장면 배경의 바닥 그림자가 실린다 (미리보기 · 내보내기가 같은 값을 뷰어에 넘긴다)', () => {
    const [, model] = MODELS[0]!;
    for (const [slug, bg] of [['cinematic-reveal', 'studio_dark'], ['cinematic-assembly', 'studio_light'], ['instructions-promo-light', 'warm_paper'], ['assembly-preview', 'studio_light']] as const) {
      const s = build(slug, model);
      for (const f of [0, 200, 400]) { const fs = evaluate(s, f, ctx(model))!; if (fs.kind !== 'model') continue; expect(fs.lights!.floor, `${slug} ${bg}`).toEqual(floorShadowOf(fs.environment.background)); }
      expect(s.scenes[0]!.environment.background).toBe(bg);
    }
  });
});

// ── ④ 세로 구도 ──
describe('세로 구도 (fitToBox lowerBias)', () => {
  const inside = (b: Box, R: Box, tol = 1e-6) => b.x >= R.x - tol && b.y >= R.y - tol && b.x + b.w <= R.x + R.w + tol && b.y + b.h <= R.y + R.h + tol;
  it('세로 여유가 있으면 모델이 자리 가운데보다 아래쪽에 앉는다 — 여유의 절반 × lowerBias만큼, 자리 안에서 (0이면 예전 가운데)', () => {
    const wide = MODELS[1]![1]; // 낮고 긴 모델 — 9:16에서 세로 여유가 크다
    const R = safeZoneRect('9:16'); const dir = viewDir(35, 24);
    const base = fitToBox(wide.bounds, dir, 35, '9:16', { fill: 0.9, region: R });
    const none = fitToBox(wide.bounds, dir, 35, '9:16', { fill: 0.9, region: R, lowerBias: 0 });
    expect(none.pose).toEqual(base.pose); // 안 주면 예전 그대로
    const low = fitToBox(wide.bounds, dir, 35, '9:16', { fill: 0.9, region: R, lowerBias: DIRECTION_CONFIG.vertical.lowerBias });
    const cy = (r: ReturnType<typeof fitToBox>) => r.box.y + r.box.h / 2;
    const slack = R.h - base.box.h;
    expect(slack).toBeGreaterThan(0.1);
    expect(cy(low) - cy(base)).toBeCloseTo((DIRECTION_CONFIG.vertical.lowerBias * slack) / 2, 3);
    expect(Math.abs(base.box.x - low.box.x)).toBeLessThan(1e-3); expect(low.distance).toBeCloseTo(base.distance, 6); // 가로 · 거리는 그대로
    expect(inside(low.box, R)).toBe(true);
  });
  it('여유가 없으면(자리를 가득 채우는 키 큰 모델) 움직이지 않고, lowerBias 1이어도 자리 밖으로 나가지 않는다', () => {
    const tall = MODELS[2]![1]; const R = safeZoneRect('9:16'); const dir = viewDir(35, 24);
    const base = fitToBox(tall.bounds, dir, 35, '9:16', { fill: 0.9, region: R });
    const low = fitToBox(tall.bounds, dir, 35, '9:16', { fill: 0.9, region: R, lowerBias: 1 });
    expect(inside(low.box, R, 1e-4)).toBe(true);
    expect(Math.abs((low.box.y + low.box.h / 2) - (base.box.y + base.box.h / 2))).toBeLessThanOrEqual(Math.max(0, R.h - base.box.h) / 2 + 1e-4);
  });
  it('글자가 있는 컷: 모델이 글자를 피한 자리 안에서 아래로 앉아도 안전영역을 벗어나지 않는다 (템플릿 4개 × 비율 × 모델 — 글자와의 겹침은 템플릿 매트릭스 테스트가 본다)', () => {
    // 키 큰 모델은 모델 자리를 위 · 아래로 넓혀 맞춘다 (CAM06b tallZone — 예전부터 안전영역 밖으로 나간다)라 뺀다
    for (const [name, model] of MODELS.filter(([n]) => n !== 'tall')) for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) for (const slug of ['cinematic-reveal', 'instructions-promo-light', 'cinematic-assembly', 'assembly-preview', 'hero-reveal'] as const) {
      const s = build(slug, model, aspect, slug === 'assembly-preview' ? 22 : 20); const Z = safeZoneRect(aspect);
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset !== 'focus' && !x.animationTracks.length)) {
        for (const u of [0, 0.5, 1]) {
          const fs = evaluate(s, sc.startFrame + Math.round(u * (sc.durationFrames - 1)), ctx(model))!;
          const b = projectBox(fs.camera!, model.bounds, aspect, fs.camera!.near)!;
          expect(inside(b, Z, 1.5e-2), `${name} ${aspect} ${slug} ${sc.name}`).toBe(true); // 1.5% 안 (호를 더하기 전에도 최대 0.5% — 키프레임 사이를 보간하는 자세의 오차, 안전 여백은 6%. 긴 모델 16:9의 끝 프레임이 가장 크다 1.1%)
        }
      }
    }
  });
  it('regionAvoiding은 그대로 — 글자를 뺀 자리의 계산은 바뀌지 않았다 (세로 이동은 그 자리 안에서만)', () => {
    const Z = safeZoneRect('9:16'); const text: Box = { x: Z.x, y: Z.y + Z.h - 0.2, w: Z.w, h: 0.2 };
    const R = regionAvoiding('9:16', [text], 1.5);
    expect(R.y + R.h).toBeLessThanOrEqual(text.y + 1e-9); expect(R.y).toBeCloseTo(Z.y, 9);
    expect(sceneTextBoxes).toBeTypeOf('function');
  });
});
