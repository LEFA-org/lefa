// Cinematic Showcase(cinematic-reveal)의 Build 장면 카메라 따라가기 (showcase-follow): 지금 조립되는 부품이 가려지지 않는 방위에서 보인다.
// 구도 수 ≪ 부품 수, 방위 · 높이 점프 한도(6프레임당 30° · 8°), 카메라가 모델 밖, 놓이는 부품이 화면 안, 부품 움직임이 그대로, Reveal로 같은 방향으로 이어짐, 사람이 만든 카메라가 이김. DB 없음
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  aspectRatio, boxInView, buildProjectFromTemplate, evaluate, MEDIA_ASPECTS, modelInfoOf, sortedScenes, type Bounds, type CameraPose, type MediaAspect, type ModelInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { projectBox } from '../src/lib/media-scene/camera';
import { assemblySlots, cameraFraming, planFor, showcasePlanOf, travelMm } from '../src/lib/media-scene/evaluate';
import { worldBoxesOf } from '../src/lib/media-scene/approach';
import { insideBounds, shotKeyframes } from '../src/lib/media-scene/camera-shots';
import { followsAssembly } from '../src/lib/media-scene/showcase-follow';

const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as { bounds: Bounds; parts: { designation: string; name: string; box: [number, number, number, number, number, number] }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const ginger = (): ModelInfo => modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
  const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
  return { id: `i${i}`, part, step: step ?? null, submodel: submodel ?? null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
}), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, box: p.box })), submodels: FX.submodels });
type Sample = { bounds: Bounds; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const SAMPLES = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'voltron'): ModelInfo => modelInfoOf(SAMPLES[n].bounds,
  SAMPLES[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: SAMPLES[n].submodels });
/** 합성 모델: n개 브릭을 격자로 쌓는다 (steps = 층마다 한 단계, 없으면 공간 추정 순서). 큐브처럼 한 덩어리 */
function synth(n: number, steps: boolean): ModelInfo {
  const W = Math.ceil(Math.cbrt(n)); const box = [0, 0, 0, 16, 9.6, 16] as const;
  const instances = Array.from({ length: n }, (_, i) => { const layer = Math.floor(i / (W * W)); const r = i % (W * W); const x = (r % W) * 16, z = Math.floor(r / W) * 16, y = layer * 9.6; return { id: `s${i}`, part: i % 3, step: steps ? layer + 1 : null, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }; });
  const maxLayer = Math.floor((n - 1) / (W * W));
  return modelInfoOf({ min: [0, 0, 0], max: [W * 16, (maxLayer + 1) * 9.6, W * 16] }, instances, { parts: [0, 1, 2].map((i) => ({ designation: `${i}`, name: `Brick 2 x ${i + 2}`, box: [...box] })) });
}
const show = (model: ModelInfo, aspect: MediaAspect = '9:16', slug: 'cinematic-reveal' | 'cinematic-reveal-v1' = 'cinematic-reveal'): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm', hasBuildSteps: model.instances.some((i) => i.step != null), title: 'T', creator: 'C', partCount: model.instances.length, model, buildFirst: true } as never).snapshot;
const buildScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!;
const ctx = (m: ModelInfo) => ({ models: { m } });
const poseAt = (s: ProjectSnapshot, m: ModelInfo, f: number): CameraPose => evaluate(s, f, ctx(m))!.camera!;
const yawPitch = (c: CameraPose) => { const o = [c.position[0] - c.target[0]!, c.position[1] - c.target[1]!, c.position[2] - c.target[2]!]; const d = Math.hypot(...o); return { yaw: (Math.atan2(o[0]!, o[2]!) * 180) / Math.PI, pitch: (Math.asin(o[1]! / d) * 180) / Math.PI }; };
const wrap = (a: number) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };

/** Build 장면의 카메라를 3프레임마다 읽어 6프레임 간격의 가장 큰 방위 · 높이 변화, 카메라가 모델 상자 안에 든 프레임 수 */
function cameraStats(s: ProjectSnapshot, m: ModelInfo, stride = 3) {
  const sc = buildScene(s); const poses: { f: number; c: CameraPose }[] = [];
  for (let lf = 0; lf < sc.durationFrames; lf += stride) poses.push({ f: lf, c: poseAt(s, m, sc.startFrame + lf) });
  poses.push({ f: sc.durationFrames - 1, c: poseAt(s, m, sc.startFrame + sc.durationFrames - 1) });
  let yaw = 0, pitch = 0, inside = 0;
  const w = 6 / stride;
  poses.forEach((p, i) => { if (insideBounds(p.c.position, m.bounds, 0)) inside++; const q = poses[i - w]; if (!q || w !== Math.round(w)) return; const a = yawPitch(p.c), b = yawPitch(q.c); yaw = Math.max(yaw, Math.abs(wrap(a.yaw - b.yaw))); pitch = Math.max(pitch, Math.abs(a.pitch - b.pitch)); });
  return { yaw, pitch, inside, poses };
}
/** 놓이는 부품이 놓이는 프레임에 화면 안인 비율 (부품마다 하나 건너 표본) */
function landingVisible(s: ProjectSnapshot, m: ModelInfo, aspect: MediaAspect, every = 1) {
  const sc = buildScene(s); const wb = worldBoxesOf(m); const slot = new Map(m.instances.map((i, k) => [i.id, k] as const));
  const boxOfPart = (k: number): Bounds => { // 부품 상자를 알면 그것, 모르면 위치 ± 4mm
    if (wb && !Number.isNaN(wb.box[k * 6]!)) return { min: [wb.box[k * 6]!, wb.box[k * 6 + 1]!, wb.box[k * 6 + 2]!], max: [wb.box[k * 6 + 3]!, wb.box[k * 6 + 4]!, wb.box[k * 6 + 5]!] };
    const t = m.instances[k]!.transform!; return { min: [t[12]! - 4, t[13]! - 4, t[14]! - 4], max: [t[12]! + 4, t[13]! + 4, t[14]! + 4] };
  };
  let seen = 0, vis = 0; let n = 0;
  for (const a of sc.animationTracks) {
    if (a.kind !== 'assemble') continue; const span = Math.max(0, a.durationFrames - 1);
    for (const sl of assemblySlots(planFor(m, a), a)) {
      if (n++ % every) continue;
      const f = Math.min(sc.durationFrames - 1, Math.round(a.startFrame + (sl.start + sl.fall) * span)); const k = slot.get(sl.ids[0]!)!;
      const b = boxOfPart(k); seen++; if (boxInView(poseAt(s, m, sc.startFrame + f), b, aspect, 0).inView) vis++;
    }
  }
  return { seen, vis, share: seen ? vis / seen : 1 };
}

const MODELS: Record<string, () => ModelInfo> = { 'cube 178 (guess order)': () => synth(178, false), 'cube 178 (steps)': () => synth(178, true), 'car 61': () => sample('car'), 'ginger 1461': ginger, 'voltron 2317': () => sample('voltron') };

describe('showcase follow: which scenes follow', () => {
  it('only the current Cinematic Showcase Build scene follows; the old versions and a human camera stay as they were', () => {
    const m = synth(178, true); const s = show(m); const b = buildScene(s);
    expect(followsAssembly(s.templateSlug, b)).toBe(true);
    expect(followsAssembly('cinematic-reveal-v1', b)).toBe(false); expect(followsAssembly('satisfying-build', b)).toBe(false); expect(followsAssembly('cinematic-assembly', b)).toBe(false);
    const withKeys = { ...b, cameraTrack: { ...b.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose' as const, frame: 0, value: { position: [0, 80, 600] as Vec3, target: [0, 40, 0] as Vec3, fov: 35 }, easing: 'linear' as const }] } };
    expect(followsAssembly(s.templateSlug, withKeys)).toBe(false);
    expect(followsAssembly(s.templateSlug, { ...b, cameraTrack: { ...b.cameraTrack, options: { ...b.cameraTrack.options, path: { to: { kind: 'model' } } as never } } })).toBe(false);
    expect(followsAssembly(s.templateSlug, { ...b, cameraTrack: { ...b.cameraTrack, options: { ...b.cameraTrack.options, shots: [{ frame: 0, box: m.bounds, yawDeg: 0, elevationDeg: 20, fill: 0.8 }] } } })).toBe(false);
    expect(followsAssembly(s.templateSlug, { ...b, animationTracks: [] })).toBe(false); // 조립 없는 컷(스위치를 끈 쇼케이스) · 몽타주
    expect(followsAssembly(s.templateSlug, sortedScenes(s.scenes)[0]!)).toBe(false);
  });
  it('a hand-keyed camera wins: the frames equal the keyframes', () => {
    const m = synth(178, true); const s = show(m); const b = buildScene(s);
    const key = { position: [300, 200, 600] as Vec3, target: [60, 30, 60] as Vec3, fov: 35 };
    const hand = { ...s, scenes: s.scenes.map((x) => (x.id === b.id ? { ...x, cameraTrack: { ...x.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose' as const, frame: 0, value: key, easing: 'linear' as const }] } } : x)) };
    expect(poseAt(hand, m, b.startFrame + 40)).toMatchObject({ position: key.position, target: key.target });
  });
  it('without part data (bounds only) there is no follow plan (the camera stays the old orbit)', () => {
    const m = synth(178, true); const s = show(m); const b = buildScene(s);
    const bare = modelInfoOf({ min: [...m.bounds.min] as Vec3, max: [...m.bounds.max] as Vec3 }, []);
    expect(showcasePlanOf(s, b, bare.bounds)).toBeNull(); expect(showcasePlanOf(s, b, m.bounds)).not.toBeNull();
  });
});

describe('showcase follow: camera', () => {
  for (const [name, make] of Object.entries(MODELS)) for (const aspect of MEDIA_ASPECTS) {
    it(`${name} · ${aspect}: few compositions, no camera jumps, camera outside the model, landing parts in frame`, () => {
      const m = make(); const s = show(m, aspect); const b = buildScene(s);
      const plan = showcasePlanOf(s, b, m.bounds)!; expect(plan).not.toBeNull();
      expect(plan.compositions, 'compositions').toBeLessThanOrEqual(16); expect(plan.compositions * 4, `${plan.compositions} compositions for ${plan.parts} parts`).toBeLessThanOrEqual(Math.max(8, plan.parts));
      const st = cameraStats(s, m);
      expect(st.yaw, `yaw per 6 frames (${st.yaw.toFixed(1)}°)`).toBeLessThan(30); expect(st.pitch, `pitch per 6 frames (${st.pitch.toFixed(1)}°)`).toBeLessThan(8);
      expect(st.inside, 'frames with the camera inside the model box').toBe(0);
      const l = landingVisible(s, m, aspect, Math.max(1, Math.floor(plan.parts / 400)));
      console.log(`${name} ${aspect}: ${plan.compositions} compositions, ${plan.groups} groups, yaw ${st.yaw.toFixed(1)}° pitch ${st.pitch.toFixed(1)}°, landing in frame ${(l.share * 100).toFixed(1)}% of ${l.seen}`);
      expect(l.share).toBeGreaterThanOrEqual(0.9);
    });
  }
});

describe('showcase follow: hand-over, motion, occlusion, speed', () => {
  it('the parts move exactly as before: same states as the old showcase (v1) at every sampled Build frame, and every part is back at the last frame', () => {
    const m = ginger(); const s = show(m); const old: ProjectSnapshot = { ...s, templateSlug: 'cinematic-reveal-v1' }; const b = buildScene(s); const ob = buildScene(old); // 같은 장면 · 같은 트랙, 카메라만 따라가지 않는다
    expect(showcasePlanOf(old, ob, m.bounds)?.shots ?? null).not.toBeNull(); // (계획 함수 자체는 부르면 돈다 — 쓰는지는 followsAssembly가 정한다)
    expect(followsAssembly(old.templateSlug, ob)).toBe(false);
    for (let lf = 0; lf < b.durationFrames; lf += 7) expect(evaluate(s, b.startFrame + lf, ctx(m))!.model, `frame ${lf}`).toEqual(evaluate(old, ob.startFrame + lf, ctx(m))!.model);
    const end = evaluate(s, b.startFrame + b.durationFrames - 1, ctx(m))!.model!; expect(Object.keys(end.instances)).toEqual([]); expect(end.assembled).toBe(1);
  });
  it('the build hands over to the reveal in the same direction (yaw and height within 2° / 1°)', () => {
    for (const make of [() => synth(178, true), ginger, () => sample('voltron')]) for (const aspect of MEDIA_ASPECTS) {
      const m = make(); const s = show(m, aspect); const b = buildScene(s); const r = sortedScenes(s.scenes)[2]!;
      const a = yawPitch(poseAt(s, m, b.startFrame + b.durationFrames - 1)), c = yawPitch(poseAt(s, m, r.startFrame));
      expect(Math.abs(wrap(a.yaw - c.yaw)), `${m.instances.length} parts ${aspect} yaw`).toBeLessThan(2); expect(Math.abs(a.pitch - c.pitch), `${m.instances.length} parts ${aspect} pitch`).toBeLessThan(1);
    }
  });
  it('every Build frame keeps the camera outside the model for the interpolated path too (shot clearance ≥ 0)', () => {
    for (const make of [() => synth(178, true), () => synth(178, false), ginger]) {
      const m = make(); const s = show(m); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!;
      const keys = shotKeyframes(plan.shots, m.bounds, s.aspect, b.durationFrames, b.cameraTrack.options.fov);
      expect(keys.length).toBeGreaterThan(plan.shots.length - 1);
      for (const k of keys) expect(insideBounds((k.value as CameraPose).position, m.bounds, 0)).toBe(false);
    }
  });
  it('the chosen direction is less blocked than a random one: placed parts rarely stand between the camera and the parts being placed', () => {
    const blocked = (m: ModelInfo, pts: Vec3[], cam: Vec3, placed: number[]) => {
      const wb = worldBoxesOf(m)!; let n = 0;
      for (const p of pts) for (const k of placed) { const o = k * 6; if (Number.isNaN(wb.box[o]!)) continue; if (segHit(p, cam, wb.box, o)) { n++; break; } }
      return n / pts.length;
    };
    const segHit = (a: Vec3, b: Vec3, box: Float64Array, o: number) => { let t0 = 0, t1 = 1; let inside = true; for (let k = 0; k < 3; k++) { const lo = box[o + k]!, hi = box[o + 3 + k]!; const d = b[k]! - a[k]!; if (a[k]! < lo || a[k]! > hi) inside = false; if (Math.abs(d) < 1e-9) { if (a[k]! < lo || a[k]! > hi) return false; continue; } let u0 = (lo - a[k]!) / d, u1 = (hi - a[k]!) / d; if (u0 > u1) [u0, u1] = [u1, u0]; t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return false; } return !inside; };
    for (const [name, make] of Object.entries({ ginger, 'cube 600': () => synth(600, true), 'cube 178': () => synth(178, true) })) { // (부품 상자가 있는 모델만 — 샘플 car · voltron은 부품 크기를 몰라 가려짐을 잴 수 없다)
      const m = make(); const s = show(m); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!; const slot = new Map(m.instances.map((i, k) => [i.id, k] as const));
      const keys = shotKeyframes(plan.shots, m.bounds, s.aspect, b.durationFrames, b.cameraTrack.options.fov, cameraFraming(s, b, m.bounds));
      const tr = b.animationTracks.find((a) => a.kind === 'assemble')!; const span = tr.durationFrames - 1;
      const arr = assemblySlots(planFor(m, tr), tr).flatMap((sl) => sl.ids.map((id) => ({ k: slot.get(id)!, at: tr.startFrame + (sl.start + sl.fall) * span }))).sort((a, c) => a.at - c.at);
      let chosen = 0, random = 0, n = 0;
      plan.comps.forEach((c, ci) => {
        const sh = plan.shots[ci]!; const key = keys.find((k) => k.frame === sh.frame)!.value as CameraPose;
        const focus = arr.filter((x) => x.at >= c.start - 1e-6 && x.at <= c.end + 1e-6); const placed = arr.filter((x) => x.at < c.start).map((x) => x.k);
        if (!focus.length || !placed.length) return;
        const pts = focus.filter((_, i) => i % Math.ceil(focus.length / 24) === 0).map((x) => [m.instances[x.k]!.transform![12]!, m.instances[x.k]!.transform![13]!, m.instances[x.k]!.transform![14]!] as Vec3);
        const off = key.position.map((v, a) => v - key.target[a]!) as Vec3; const R = Math.hypot(...off); const el = Math.asin(off[1] / R); const y0 = Math.atan2(off[0], off[2]);
        const cam = (yawDeg: number): Vec3 => { const y = (yawDeg * Math.PI) / 180; return [key.target[0] + R * Math.cos(el) * Math.sin(y), key.target[1] + R * Math.sin(el), key.target[2] + R * Math.cos(el) * Math.cos(y)]; };
        chosen += blocked(m, pts, key.position as Vec3, placed);
        random += [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].reduce((t, k) => t + blocked(m, pts, cam(k * 30), placed), 0) / 12; n++; void y0;
      });
      console.log(`${name} (${m.instances.length} parts): blocked share chosen ${(chosen / n).toFixed(3)} vs average direction ${(random / n).toFixed(3)}`);
      // 막힌 곳이 있는 모델(평균 방향의 가려짐 10% 이상)은 고른 방향이 평균 방향보다 나쁘면 실패, 열린 모델은 어느 방향이나 거의 안 막혀(방향 한도 때문에 가장 트인 방향까지 못 가는 몫 포함) 절대값만 본다
      if (random / n >= 0.1) expect(chosen / n, name).toBeLessThanOrEqual(random / n); else expect(chosen / n, name).toBeLessThan(0.06);
    }
  });
  it('5000 parts: the plan builds within 15 s, a repeated lookup is free, and frames cost no more than the old orbit', () => {
    const m = synth(5000, true); const s = show(m); const old: ProjectSnapshot = { ...s, templateSlug: 'cinematic-reveal-v1' }; const b = buildScene(s);
    const t0 = performance.now(); const plan = showcasePlanOf(s, b, m.bounds)!; const dt = performance.now() - t0;
    expect(plan.compositions).toBeLessThanOrEqual(16); expect(dt, `plan ${dt.toFixed(0)} ms`).toBeLessThan(15000);
    const t1 = performance.now(); expect(showcasePlanOf(s, b, m.bounds)).toBe(plan); expect(performance.now() - t1).toBeLessThan(5);
    const frames = (x: ProjectSnapshot) => { const t = performance.now(); const sc = buildScene(x); for (let lf = 0; lf < sc.durationFrames; lf += 5) evaluate(x, sc.startFrame + lf, ctx(m)); return performance.now() - t; };
    frames(old); const fOld = frames(old); const fNew = frames(s);
    console.log(`5000 parts: plan ${dt.toFixed(0)} ms (${plan.compositions} compositions), 60 frames ${fNew.toFixed(0)} ms vs old orbit ${fOld.toFixed(0)} ms`);
    expect(fNew).toBeLessThan(fOld * 1.5 + 50);
  });
});

/** 놓이는 부품(놓이기 6프레임 전 ~ 후)의 화면 사각형이 그 프레임의 글자 상자와 겹치는 정도: 부품 사각형 넓이 중 글자 상자에 덮인 비율의 가장 큰 값 */
function textOverlapOfLanding(s: ProjectSnapshot, m: ModelInfo, aspect: MediaAspect) {
  const sc = buildScene(s); const wb = worldBoxesOf(m); const slot = new Map(m.instances.map((i, k) => [i.id, k] as const)); let worst = 0; let at = 0; let n = 0;
  const boxOfPart = (k: number): Bounds => {
    if (wb && !Number.isNaN(wb.box[k * 6]!)) return { min: [wb.box[k * 6]!, wb.box[k * 6 + 1]!, wb.box[k * 6 + 2]!], max: [wb.box[k * 6 + 3]!, wb.box[k * 6 + 4]!, wb.box[k * 6 + 5]!] };
    const t = m.instances[k]!.transform!; return { min: [t[12]! - 4, t[13]! - 4, t[14]! - 4], max: [t[12]! + 4, t[13]! + 4, t[14]! + 4] };
  };
  const landing: { f: number; k: number }[] = [];
  const arrivals: { f: number; k: number }[] = [];
  for (const a of sc.animationTracks) { if (a.kind !== 'assemble') continue; const span = a.durationFrames - 1; for (const sl of assemblySlots(planFor(m, a), a)) landing.push({ f: Math.round(a.startFrame + (sl.start + sl.fall) * span), k: slot.get(sl.ids[0]!)! }); }
  arrivals.push(...landing);
  const step = Math.max(1, Math.floor(landing.length / 150));
  landing.forEach(({ f, k }, i) => {
    if (i % step) return;
    for (const d of [-6, 0, 6]) {
      const lf = Math.max(0, Math.min(sc.durationFrames - 1, f + d)); const fs = evaluate(s, sc.startFrame + lf, ctx(m))!; if (!fs.camera) continue;
      const r = projectBox(fs.camera, boxOfPart(k), aspect, fs.camera.near); if (!r) continue; const area = r.w * r.h; if (area <= 0) continue;
      for (const ov of fs.overlays) {
        if (ov.kind !== 'text' || !ov.box || ov.opacity <= 0) continue;
        const w = Math.max(0, Math.min(r.x + r.w, ov.box.x + ov.box.w) - Math.max(r.x, ov.box.x)), h = Math.max(0, Math.min(r.y + r.h, ov.box.y + ov.box.h) - Math.max(r.y, ov.box.y));
        n++; const fr = (w * h) / area; if (fr > worst) { worst = fr; at = lf; }
      }
    }
  });
  // 이미 놓인 부품 (장면의 표본 프레임마다 놓인 부품 가운데 표본): 화면에 보이는 것이 글자를 덮는 정도
  let placedWorst = 0; let placedBadFrames = 0; let placedFrames = 0;
  for (let lf = 0; lf < sc.durationFrames; lf += 15) {
    let frameWorst = 0; placedFrames++;
    const fs = evaluate(s, sc.startFrame + lf, ctx(m))!; if (!fs.camera) continue; const texts = fs.overlays.filter((ov) => ov.kind === 'text' && ov.box && ov.opacity > 0);
    const done = arrivals.filter((x) => x.f < lf); const st = Math.max(1, Math.floor(done.length / 80));
    done.forEach(({ k }, i) => { if (i % st) return; const r = projectBox(fs.camera!, boxOfPart(k), aspect, fs.camera!.near); if (!r || r.w * r.h <= 0) return;
      for (const ov of texts) { const w = Math.max(0, Math.min(r.x + r.w, ov.box!.x + ov.box!.w) - Math.max(r.x, ov.box!.x)), h = Math.max(0, Math.min(r.y + r.h, ov.box!.y + ov.box!.h) - Math.max(r.y, ov.box!.y)); const fr = (w * h) / (r.w * r.h); frameWorst = Math.max(frameWorst, fr); if (fr > placedWorst) { placedWorst = fr; (globalThis as { __dbg?: string }).__dbg = `lf ${lf} part rect ${[r.x, r.y, r.w, r.h].map((v) => v.toFixed(2))} text ${[ov.box!.x, ov.box!.y, ov.box!.w, ov.box!.h].map((v) => v.toFixed(2))}`; } } });
    if (frameWorst > 0.1) placedBadFrames++;
  }
  return { worst, at, n, placedWorst, placedBadFrames, placedFrames };
}
describe('showcase follow: text', () => {
  for (const [name, make] of Object.entries({ 'cube 178': () => synth(178, true), 'ginger 1461': ginger })) for (const aspect of MEDIA_ASPECTS) {
    it(`${name} · ${aspect}: the parts being placed stay clear of the scene's text`, () => {
      const m = make(); const s = show(m, aspect); const r = textOverlapOfLanding(s, m, aspect);
      console.log(`TEXT ${name} ${aspect}: worst ${(r.worst * 100).toFixed(1)}% at ${r.at} (${r.n} checks), placed parts ${(r.placedWorst * 100).toFixed(1)}% ${(globalThis as { __dbg?: string }).__dbg ?? ''}; frames with a placed part over the text ${r.placedBadFrames}/${r.placedFrames}`);
      expect(r.n).toBeGreaterThan(0); expect(r.worst).toBeLessThan(0.02); // 놓이는 부품은 글자를 덮지 않는다
      expect(r.placedBadFrames, 'frames where an already placed part sits over the text').toBeLessThanOrEqual(2); // 이미 놓인 부품은 카메라가 마지막 와이드로 물러나는 동안(표본 20 중 많아야 2) 글자 띠에 잠깐 걸칠 수 있다
    });
  }
});
describe('showcase follow: wiring', () => {
  it('evaluate draws the planned shots (not the old orbit)', () => {
    for (const aspect of MEDIA_ASPECTS) {
      const m = ginger(); const s = show(m, aspect); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!;
      const keys = shotKeyframes(plan.shots, m.bounds, aspect, b.durationFrames, b.cameraTrack.options.fov, cameraFraming(s, b, m.bounds));
      for (const k of keys.filter((_, i) => i % 3 === 0)) { const got = poseAt(s, m, b.startFrame + k.frame); const want = k.value as CameraPose; for (let a = 0; a < 3; a++) { expect(got.position[a]).toBeCloseTo(want.position[a]!, 3); expect(got.target[a]).toBeCloseTo(want.target[a]!, 3); } }
      const old: ProjectSnapshot = { ...s, templateSlug: 'cinematic-reveal-v1' }; const mid = b.startFrame + 120;
      expect(poseAt(s, m, mid).position).not.toEqual(poseAt(old, m, mid).position);
    }
  });
});
