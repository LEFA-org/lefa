// 부드러운 재생 (smooth-motion): 조립 미리보기 · 설명서 홍보의 카메라는 영상 내내 하나의 턴테이블이고, 조립은 장면 끝에서 깜빡이지 않는다. 순수 — evaluate()를 모든 프레임에서 찍어
// 프레임 사이의 방위각 · 고도 · 거리 · 보이는 부품 수의 변화를 잰다 (이전: 컷마다 방위각이 ±21~98° 튀고, ease-in-out 구간의 속도가 조각마다 바뀌고, 조립 장면 끝 한 프레임에 모델 전체가 보였다)
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, STYLE_SLUGS } from '../src/lib/media-direction-config';
import { setLength } from '../src/lib/media-quick';
import { applyStyle } from '../src/lib/media-scene/style';
import {
  MEDIA_ASPECTS, buildProjectFromTemplate, evaluate, modelInfoOf, rechainTurntable, sortedScenes, turntableDistance, turntableOptions, turntableSpeedOf, validateSnapshot,
  type MediaAspect, type MediaTemplateSlug, type PastTemplateSlug, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';

const TT = DIRECTION_CONFIG.turntable;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 몸통(층마다 단계) + 서브모델 셋 — 크기 · 부품 수를 바꿔 쓴다 (긴 모델 · 키 큰 모델 · 단계가 많은 모델) */
function shaped(o: { size: Vec3; perPart?: number }): ModelInfo {
  const [sx, sy, sz] = o.size; const list: ModelInstanceInfo[] = []; const n = o.perPart ?? 60; const g = Math.ceil(Math.cbrt(n));
  const put = (sub: number, p: Vec3, step: number) => list.push({ id: String(list.length), submodel: sub, color: 71, step, transform: at(...p) });
  for (let i = 0; i < n; i++) put(1, [-sx * 0.4 + ((i % g) / Math.max(1, g - 1)) * sx * 0.8, (Math.floor(i / (g * g)) / Math.max(1, g - 1)) * sy * 0.8, -sz * 0.4 + ((Math.floor(i / g) % g) / Math.max(1, g - 1)) * sz * 0.8], o.perPart ? i + 1 : 1 + Math.floor(((Math.floor(i / (g * g)) / g)) * 4));
  for (let i = 0; i < 6; i++) put(2, [0, sy * (0.85 + i * 0.02), 0], 4);
  for (let i = 0; i < 6; i++) put(3, [-sx * 0.45, sy * 0.05, sz * (0.3 + i * 0.02)], 3);
  return modelInfoOf({ min: [-sx / 2, 0, -sz / 2], max: [sx / 2, sy, sz / 2] }, list, { submodels: [{ id: 1, name: 'Body' }, { id: 2, name: 'Antenna' }, { id: 3, name: 'Wheel' }] });
}
const MODELS: [string, ModelInfo][] = [
  ['house', shaped({ size: [310, 210, 240] })], ['long', shaped({ size: [900, 90, 120] })], ['tall', shaped({ size: [80, 600, 80] })], ['many steps', shaped({ size: [300, 300, 300], perPart: 300 })],
];

// 지운 Instructions Promo(instructions-promo-light)도 옛 프로젝트가 저장된 장면 그대로 열리므로 그때의 하나의 턴테이블을 계속 본다 (Cinematic Assembly로 옮겨 감)
const build = (slug: MediaTemplateSlug | PastTemplateSlug, model: ModelInfo, aspect: MediaAspect, seconds: number, fps = 30): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect, durationS: seconds, fps, hasModel: true, modelAssetId: 'model', model, hasBuildSteps: true, title: 'Winter Cabin', creator: 'Mira Kim', partCount: model.instances.length }).snapshot;

const deg = (r: number) => (r * 180) / Math.PI;
const wrap = (a: number) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };
type Sample = { yaw: number; pitch: number; dist: number; shown: number; scene: number };
/** 모든 프레임의 카메라 방위각 · 고도 · 거리와 보이는 부품 수 (모델 장면만 — 사진 장면은 null) */
function sample(s: ProjectSnapshot, model: ModelInfo): Sample[] {
  const out: Sample[] = [];
  for (let f = 0; f < s.durationFrames; f++) {
    const fs = evaluate(s, f, { models: { model } })!;
    const c = fs.camera!; const o = [0, 1, 2].map((k) => c.position[k]! - c.target[k]!) as Vec3; const dist = Math.hypot(...o);
    const hidden = Object.values(fs.model!.instances).filter((i) => !i.visible).length;
    out.push({ yaw: deg(Math.atan2(o[0], o[2])), pitch: deg(Math.asin(o[1] / dist)), dist, shown: model.instances.length - hidden, scene: fs.sceneIndex });
  }
  return out;
}
const deltas = (xs: Sample[], key: 'yaw' | 'pitch' | 'dist') => xs.slice(1).map((x, i) => (key === 'yaw' ? wrap(x.yaw - xs[i]!.yaw) : key === 'dist' ? x.dist / xs[i]!.dist - 1 : x.pitch - xs[i]!.pitch));
const maxAbs = (xs: number[]) => Math.max(0, ...xs.map(Math.abs));

describe.each([['assembly-preview', 22], ['assembly-preview', 15], ['assembly-preview', 30], ['instructions-promo-light', 20], ['instructions-promo-light', 12]] as [MediaTemplateSlug | PastTemplateSlug, number][])('%s at %i s: one continuous turntable', (slug, seconds) => {
  for (const [name, model] of MODELS) for (const aspect of MEDIA_ASPECTS) {
    it(`${name} ${aspect}: constant angular speed, steady pitch, no jump at any cut`, () => {
      const fps = 30; const s = build(slug, model, aspect, seconds, fps); const xs = sample(s, model);
      const w = TT.degPerSecond / fps; // 프레임당 도
      const dyaw = deltas(xs, 'yaw');
      // 컷을 넘는 프레임 쌍을 포함해 모든 프레임에서 같은 빠르기 (이전: 컷마다 −26 · −21 · −98 · +96° 점프, 장면 안에서도 5 ~ 20°/s로 조각마다 바뀜)
      for (const d of dyaw) { expect(d).toBeGreaterThan(w * 0.9); expect(d).toBeLessThan(w * 1.1); }
      // 속도가 바뀌는 크기 (프레임 사이 변화의 변화): 이전 0.49°/프레임², 지금 거의 0
      expect(maxAbs(dyaw.slice(1).map((d, i) => d - dyaw[i]!))).toBeLessThan(0.05);
      // 고도는 영상 전체에 걸친 하나의 완만한 호 (camera-arc): 프레임 사이 변화가 작고, 처음 · 끝은 기본 − 호 폭, 가운데에서 기본 + 호 폭
      expect(maxAbs(deltas(xs, 'pitch'))).toBeLessThan(0.15);
      const A = DIRECTION_CONFIG.arc.turntable.elevationDeg;
      expect(Math.abs(xs[0]!.pitch - (TT.elevationDeg - A))).toBeLessThan(0.5); expect(Math.abs(xs.at(-1)!.pitch - (TT.elevationDeg - A))).toBeLessThan(0.5);
      // 영상 한 편에 초당 각도 × 길이만큼 돈다 (영웅 각도가 가운데에 오는 것은 아래 "a chosen front")
      const total = (xs.at(-1)!.yaw - xs[0]!.yaw + 360) % 360; expect(total).toBeCloseTo((TT.degPerSecond * (s.durationFrames - 1)) / fps, 0);
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
    });
    it(`${name} ${aspect}: the distance moves smoothly inside a scene and does not jump between scenes without text`, () => {
      const s = build(slug, model, aspect, seconds); const xs = sample(s, model);
      const inScene = xs.slice(1).map((x, i) => (x.scene === xs[i]!.scene ? x.dist / xs[i]!.dist - 1 : 0));
      expect(maxAbs(inScene)).toBeLessThan(0.01);
      // 글자가 없는 이웃한 두 장면(조립)은 컷에서 거리가 그대로 — 글자를 피한 자리가 바뀌는 컷만 다시 맞춘다 (장면에 글자가 있는지는 마지막 프레임에서, 글자가 다 떠오른 뒤).
      // 조립 컷이 지금까지 놓인 부품에 맞춰 물러나는 것(build-follow)도 이 기준 안이다 — 컷 2 · 3 · 4 사이는 이어지고, 변하는 것은 글자가 있는 완성 컷 → 바닥 컷뿐 (media-build-follow.test.ts)
      const withText = sortedScenes(s.scenes).map((sc) => evaluate(s, sc.startFrame + sc.durationFrames - 1, { models: { model } })!.overlays.some((x) => x.kind === 'text' && x.opacity > 0));
      xs.slice(1).forEach((x, i) => { const p = xs[i]!; if (x.scene !== p.scene && !withText[x.scene] && !withText[p.scene]) expect(Math.abs(x.dist / p.dist - 1), `cut at frame ${i + 1}`).toBeLessThan(0.02); });
    });
  }
});

describe('the same turntable at 60 fps', () => {
  it('turns at the same degrees per second', () => {
    const [, model] = MODELS[0]!;
    for (const slug of ['assembly-preview', 'instructions-promo-light'] as const) {
      const s = build(slug, model, '9:16', 20, 60); const d = deltas(sample(s, model), 'yaw');
      for (const x of d) { expect(x).toBeGreaterThan((TT.degPerSecond / 60) * 0.9); expect(x).toBeLessThan((TT.degPerSecond / 60) * 1.1); }
    }
  });
});

describe('a chosen front', () => {
  it('turns at the same speed whichever way the front points, also across the ±180° wrap', () => {
    const [, model] = MODELS[0]!;
    for (const front of [0, 90, 150, -170]) for (const slug of ['assembly-preview', 'instructions-promo-light'] as const) {
      const s = { ...build(slug, model, '9:16', 20), direction: { frontYawDeg: front } };
      const xs = sample(s, model); const d = deltas(xs, 'yaw');
      for (const x of d) { expect(x, `${slug} front ${front}`).toBeGreaterThan((TT.degPerSecond / 30) * 0.9); expect(x).toBeLessThan((TT.degPerSecond / 30) * 1.1); }
      // 영웅 각도(정면 + 35°)가 영상 가운데
      const mid = xs[Math.floor(xs.length / 2)]!.yaw;
      expect(Math.abs(wrap(mid - (front + DIRECTION_CONFIG.heroOffsetDeg))), `${slug} front ${front}`).toBeLessThan(3);
    }
  });
});

describe('Instructions Promo with a cover photo', () => {
  it('keeps the turntable going under the photo: the facts and link scenes turn on from where the time has got to', () => {
    const [, model] = MODELS[0]!; const fps = 30;
    const s = buildProjectFromTemplate('instructions-promo-light', { aspect: '9:16', durationS: 20, fps, hasModel: true, modelAssetId: 'model', photos: ['photo-1'], model, hasBuildSteps: true, title: 'T', creator: 'C', partCount: 60 }).snapshot;
    const scenes = sortedScenes(s.scenes); expect(scenes.map((x) => x.kind)).toEqual(['media', 'model', 'model']);
    expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
    const yaw = (f: number) => { const c = evaluate(s, f, { models: { model } })!.camera!; return (Math.atan2(c.position[0] - c.target[0], c.position[2] - c.target[2]) * 180) / Math.PI; };
    for (const sc of scenes.slice(1)) for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames - 1; f++) expect(wrap(yaw(f + 1) - yaw(f))).toBeCloseTo(TT.degPerSecond / fps, 1);
    const cut = scenes[2]!.startFrame; expect(wrap(yaw(cut) - yaw(cut - 1))).toBeCloseTo(TT.degPerSecond / fps, 1);
    // 영상 시간의 일차식: 사진 장면이 있어도 같은 시계 (프레임 번호 × 초당 각도)
    expect(wrap(yaw(scenes[2]!.startFrame) - yaw(scenes[1]!.startFrame))).toBeCloseTo((TT.degPerSecond * (scenes[2]!.startFrame - scenes[1]!.startFrame)) / fps, 1);
  });
});

describe('build steps are not interrupted', () => {
  it('shows the same parts on the last frame of a scene as on the frame before it (the hidden later steps no longer flash)', () => {
    for (const [name, model] of MODELS) for (const aspect of ['9:16', '16:9'] as const) {
      const s = build('assembly-preview', model, aspect, 22); const xs = sample(s, model); const scenes = sortedScenes(s.scenes);
      scenes.forEach((sc, i) => {
        const last = sc.startFrame + sc.durationFrames - 1;
        expect(xs[last]!.shown, `${name} ${aspect} ${sc.name}: last frame`).toBe(xs[last - 1]!.shown);
        // 조립하는 장면 둘레의 컷(기반 → 중간 → 마지막)은 앞 장면이 끝난 그대로 이어서 쌓는다
        if (i >= 1 && i <= 2) expect(xs[last + 1]!.shown, `${name} ${aspect} ${sc.name}: cut to the next scene`).toBeGreaterThanOrEqual(xs[last]!.shown);
      });
      // 끝에서 한 프레임에 보이는 부품이 불어나는 일은 없다 (이전: 기반 926 · 중간 143개가 한꺼번에)
      const jumps = xs.slice(1).map((x, i) => (x.scene === xs[i]!.scene ? x.shown - xs[i]!.shown : 0));
      expect(Math.max(...jumps), `${name} ${aspect}`).toBeLessThan(Math.max(40, model.instances.length * 0.1));
    }
  });
});

describe('a turntable keeps turning through style and length edits', () => {
  const [, model] = MODELS[0]!;
  const speed = (s: ProjectSnapshot) => turntableSpeedOf(sortedScenes(s.scenes), s.fps);
  it('every style leaves the rotation continuous at the cuts, at the style speed', () => {
    for (const slug of ['assembly-preview', 'instructions-promo-light'] as const) for (const style of STYLE_SLUGS) {
      const s0 = build(slug, model, '9:16', slug === 'assembly-preview' ? 22 : 20);
      const r = applyStyle(s0, style); expect(r.ok, `${slug} ${style}`).toBe(true); if (!r.ok) continue;
      const w = Math.abs(speed(r.snapshot)!) / r.snapshot.fps;
      const d = deltas(sample(r.snapshot, model), 'yaw');
      for (const x of d) { expect(Math.abs(x), `${slug} ${style}`).toBeGreaterThan(w * 0.9); expect(Math.abs(x), `${slug} ${style}`).toBeLessThan(w * 1.15); } // 1.15: 느린 스타일(1.5°/초)에서는 바라보는 점의 가운데 맞춤 이동(고도 호 · 아래쪽 앉힘)이 방위각 읽기에 0.005°/프레임쯤 섞인다
      // 스타일의 orbit 배수만큼 (처음 속도 × 배수) — 스타일을 벗기면 처음 값으로
      const mult = (style === 'premium-product' ? 0.4 : style === 'playful-build' ? 1.3 : null);
      if (mult !== null) expect(speed(r.snapshot)! / speed(s0)!).toBeCloseTo(mult, 6);
      const back = applyStyle(r.snapshot, null); expect(back.ok).toBe(true);
      if (back.ok) expect(speed(back.snapshot)!).toBeCloseTo(speed(s0)!, 6);
    }
  });
  it('changing the length keeps the same speed, the hero angle in the middle and no jump at the cuts', () => {
    for (const slug of ['assembly-preview', 'instructions-promo-light'] as const) for (const seconds of [10, 15, 30, 45]) {
      const s0 = build(slug, model, '9:16', slug === 'assembly-preview' ? 22 : 20);
      const r = setLength(s0, seconds); expect(r.ok, `${slug} ${seconds}`).toBe(true); if (!r.ok) continue;
      const xs = sample(r.snapshot, model); const d = deltas(xs, 'yaw');
      for (const x of d) { expect(x, `${slug} → ${seconds} s`).toBeGreaterThan((TT.degPerSecond / 30) * 0.9); expect(x).toBeLessThan((TT.degPerSecond / 30) * 1.1); }
      expect(Math.abs(wrap(xs[Math.floor(xs.length / 2)]!.yaw - DIRECTION_CONFIG.heroOffsetDeg)), `${slug} → ${seconds} s`).toBeLessThan(3);
      expect(validateSnapshot(JSON.parse(JSON.stringify(r.snapshot))).ok).toBe(true);
    }
  });
  it('rechainTurntable only touches scenes that are marked, orbit, without keyframes or a chosen path', () => {
    const s = build('assembly-preview', model, '9:16', 22); const scenes = sortedScenes(s.scenes);
    const plain = scenes.map((sc) => ({ ...sc, cameraTrack: { ...sc.cameraTrack, options: (({ turntable: _t, ...o }) => { void _t; return o; })(sc.cameraTrack.options) } }));
    expect(rechainTurntable(plain, s.fps, { from: 6, to: 3 })).toEqual(plain); // 옛 프로젝트(표시 없음)는 그대로
    const hand = scenes.map((sc, i) => (i === 2 ? { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, path: { from: { side: 'front' as const, height: 'above' as const }, to: null } } } } : sc));
    const out = rechainTurntable(hand, s.fps, { from: 6, to: 3 });
    expect(out[2]).toEqual(hand[2]); // 사람이 카메라 경로를 얹은 컷은 건드리지 않는다
    expect(out[3]!.cameraTrack.options.turnDeg).toBeCloseTo((3 * (scenes[3]!.durationFrames - 1)) / s.fps, 9);
  });
  it('the schema takes turntable: true and nothing else', () => {
    const s = build('assembly-preview', model, '9:16', 22);
    const bad = { ...s, scenes: s.scenes.map((sc, i) => (i ? sc : { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, turntable: false } } })) };
    expect(validateSnapshot(JSON.parse(JSON.stringify(bad))).ok).toBe(false);
    expect(turntableOptions({ startFrame: 0, durationFrames: 30 }, 60, 30).turntable).toBe(true);
  });
});

describe('turntableDistance', () => {
  const floor = DIRECTION_CONFIG.fill.min + 0.05;
  // 그 방위에서 모델이 자리를 fill만큼 채우는 거리 = 폭(az) / fill (채우는 비율은 거리에 반비례)
  const widthAt = (wide: (az: number) => number) => (az: number, fill: number) => (wide(az) * 0.9) / fill;
  it('stays at one distance while the model fills the frame within the band', () => {
    const d = turntableDistance(0, 100, widthAt((az) => 100 + 15 * Math.sin((az / 100) * Math.PI)), 0.9); // 가장 좁은 곳과 가장 넓은 곳이 1.15배
    const ds = [0, 20, 50, 80, 100].map(d); expect(Math.max(...ds) - Math.min(...ds)).toBeLessThan(1e-6);
    expect(ds[0]!).toBeGreaterThanOrEqual(115 - 1e-6); // 가장 넓은 방향에서 자리를 넘지 않는다
  });
  it('follows the edge of the band when the model turns wider than the band allows', () => {
    const w = (az: number) => (az < 50 ? 100 : 200);
    const d = turntableDistance(0, 100, widthAt(w), 0.9);
    for (const az of [0, 25, 49, 51, 75, 100]) { expect(d(az)).toBeGreaterThanOrEqual(w(az) - 1e-6); expect(d(az)).toBeLessThanOrEqual((w(az) * 0.9) / floor + 1e-6); } // 어느 방위에서도 채우는 비율은 [fill.min + 0.05, fill]
    // 그리고 가능한 한 움직이지 않는다: 띠 안에서 한 번 닿으면 그 거리를 지킨다
    expect(Math.abs(d(75) - d(100))).toBeLessThan(1e-6);
  });
});

describe('an old project (no turntable mark) keeps its camera', () => {
  it('a Cinematic Showcase project has no turntable scenes and rechain / style leave its orbit alone', () => {
    const [, model] = MODELS[0]!;
    const s = build('cinematic-reveal', model, '9:16', 20);
    expect(s.scenes.some((sc) => sc.cameraTrack.options.turntable)).toBe(false);
    expect(turntableSpeedOf(sortedScenes(s.scenes), s.fps)).toBeNull();
  });
});
