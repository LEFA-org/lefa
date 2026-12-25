// 구도 엔진 (계획 3.1 · 3.2): 상자 기준 맞춤 · 글자를 피한 모델 자리 · 경로 전체 맞춤 · 글자-모델 겹침 · 새 템플릿 (순수, DB 없음)
import { SHOWCASE_PACE_CONFIG } from '../src/lib/media-showcase-pace-config';
import { describe, expect, it } from 'vitest';
import { STORY_CONFIG } from '../src/lib/media-story-config';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../src/lib/media-direction-config';
import { heroAzimuth } from '../src/lib/media-scene/direction';
import { CTA_TRACK } from '../src/lib/media-scene/ending';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, boundsSphere, boxInView, buildProjectFromTemplate, cameraAt, cameraFraming, cameraPresetKeyframes, checkSnapshot, clipPlanes,
  evaluate, fillOf, fitToBox, keyLight, length, modelInfoOf, projectBox, regionAvoiding, safeDistance, safeZoneRect, sceneCameraKeys, sceneTextBoxes, setFrontYaw, sortedScenes, sub,
  textModelOverlaps, viewDir, withSilhouette, type Bounds, type Box, type CameraPose, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { checkInput, runExportChecks } from '../src/lib/media-export';
import { ASSEMBLY_ENGINES } from '../src/lib/media-scene/templates';

const WIDE: Bounds = { min: [-156, 0, -105.5], max: [156, 243, 105.5] }; // 312 × 243 × 211 mm
const TALL: Bounds = { min: [-128, 0, -128], max: [128, 320, 128] }; // DEFAULT_BOUNDS
const e = 2e-3;
const inside = (b: Box, r: Box, tol = e) => b.x >= r.x - tol && b.y >= r.y - tol && b.x + b.w <= r.x + r.w + tol && b.y + b.h <= r.y + r.h + tol;
const ctxFor = (b: Bounds) => ({ models: { model: modelInfoOf(b, []) } });
const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'], aspect: (typeof MEDIA_ASPECTS)[number]) =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, cta: 'Instructions on Lefa' }).snapshot;

describe('fitToBox', () => {
  it('fills the target of the safe area on the side the model reaches first, centred in the region, at every aspect', () => {
    for (const aspect of MEDIA_ASPECTS) for (const b of [WIDE, TALL]) for (const az of [35, 0, 90, -120]) {
      const S = safeZoneRect(aspect);
      const r = fitToBox(b, viewDir(az, 15), 35, aspect, { fill: 0.8, region: S });
      const box = projectBox(r.pose, b, aspect)!;
      expect(fillOf(box, S)).toBeCloseTo(0.8, 3);
      expect(box.x + box.w / 2).toBeCloseTo(S.x + S.w / 2, 3);
      expect(box.y + box.h / 2).toBeCloseTo(S.y + S.h / 2, 3);
      expect(inside(box, S, 0)).toBe(true);
      // 실제 자세의 투영과 fitToBox가 낸 상자가 같다
      expect(r.box.x).toBeCloseTo(box.x, 6); expect(r.box.w).toBeCloseTo(box.w, 6);
      // 잘리지 않는다: 화면 안 · near 앞 · far 안
      const planes = clipPlanes(r.pose, b);
      expect(boxInView(r.pose, b, aspect, planes.near).margin).toBeGreaterThan(0);
      expect(length(sub(boundsSphere(b).center, r.pose.position))).toBeGreaterThan(boundsSphere(b).radius);
      expect(planes.far).toBeGreaterThan(length(sub(boundsSphere(b).center, r.pose.position)) + boundsSphere(b).radius);
    }
  });

  it('moves the target, not only the distance, to put the model in an off-centre region', () => {
    const S = safeZoneRect('9:16'); const region = { ...S, h: S.h * 0.6 };
    const r = fitToBox(WIDE, viewDir(35, 15), 35, '9:16', { fill: 0.8, region, reference: S });
    const box = projectBox(r.pose, WIDE, '9:16')!;
    expect(box.y + box.h / 2).toBeCloseTo(region.y + region.h / 2, 3);
    expect(inside(box, region, 0)).toBe(true);
    expect(fillOf(box, region)).toBeLessThanOrEqual(DIRECTION_CONFIG.fill.regionMax + 1e-6);
    expect(length(sub(r.pose.target, boundsSphere(WIDE).center))).toBeGreaterThan(1);
  });

  it('keeps a given distance and only centres', () => {
    const d = safeDistance(boundsSphere(WIDE).radius, 35, '1:1') * 1.3;
    const r = fitToBox(WIDE, viewDir(35, 15), 35, '1:1', { fill: 0.8, distance: d });
    expect(r.distance).toBe(d);
    expect(length(sub(r.pose.position, r.pose.target))).toBeCloseTo(d, 6);
  });

  it('keeps the model size steady around an orbit, where the old sphere framing shrank it', () => {
    const S = safeZoneRect('4:5');
    const range = (ks: ReturnType<typeof cameraPresetKeyframes>) => {
      const fills = Array.from({ length: 120 }, (_, f) => fillOf(projectBox(cameraAt(ks, f)!, WIDE, '4:5')!, S));
      return [Math.min(...fills), Math.max(...fills)] as const;
    };
    const [oldMin] = range(cameraPresetKeyframes('orbit', WIDE, '4:5', 120, { turnDeg: 180 }));
    const [min, max] = range(cameraPresetKeyframes('orbit', WIDE, '4:5', 120, { turnDeg: 180, fill: 0.8 }));
    expect(oldMin).toBeLessThan(DIRECTION_CONFIG.fill.min);
    expect(min).toBeGreaterThanOrEqual(DIRECTION_CONFIG.fill.min);
    expect(max).toBeLessThanOrEqual(0.8 + 0.02); // 키프레임 사이의 곡선 보간만큼 (듬성한 키프레임: 옛 0.01 → 0.02. 작아지는 쪽 fill.min은 그대로)
  });
});

/** 부품 원점만 둔 가짜 모델: 타원 바닥(가로 296 · 깊이 196, 높이 8 ~ 235) — 둥근 모델은 3/4에서 상자 꼭짓점이 실제보다 넓게 투영된다 (집 · 로봇은 귀퉁이가 비어 더 심하다) */
const cross = (): { transform: number[] }[] => {
  const out = [];
  for (let k = 0; k < 36; k++) for (const y of [8, 120, 235]) for (const f of [1, 0.5]) {
    const t = (k / 36) * Math.PI * 2; out.push({ transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 148 * f * Math.cos(t), y, 98 * f * Math.sin(t), 1] });
  }
  return out;
};
const CROSS = withSilhouette(WIDE, cross());

describe('silhouette fit (sample Gingerbread House 9:16: box corners 63% wide, the model itself 42%)', () => {
  it('builds a few outer points inside the box, and leaves a model with too few parts alone', () => {
    expect(CROSS.hull!.length).toBeGreaterThanOrEqual(8);
    expect(CROSS.hull!.length).toBeLessThanOrEqual(DIRECTION_CONFIG.hull.directions);
    for (const p of CROSS.hull!) for (let a = 0; a < 3; a++) { expect(p[a]).toBeGreaterThanOrEqual(WIDE.min[a]! - 1e-9); expect(p[a]).toBeLessThanOrEqual(WIDE.max[a]! + 1e-9); }
    expect(withSilhouette(WIDE, [])).toEqual(WIDE);
    expect(withSilhouette(WIDE, cross().slice(0, 3)).hull).toBeUndefined();
    expect(withSilhouette(WIDE, [{ transform: null }, { transform: [1] }, {}, { transform: [NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, NaN, 0, 0, 1] }]).hull).toBeUndefined();
  });

  it('projects tighter than the box at 3/4, so the same fill puts the model closer and bigger', () => {
    const S = safeZoneRect('9:16');
    const loose = fitToBox(WIDE, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: S });
    const tight = fitToBox(CROSS, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: S });
    expect(tight.distance).toBeLessThan(loose.distance * 0.9);
    // 윤곽 상자가 안전영역의 fill을 채우고 가운데에 온다
    const hull = projectBox(tight.pose, CROSS, '9:16')!;
    expect(fillOf(hull, S)).toBeCloseTo(0.8, 3);
    expect(hull.x + hull.w / 2).toBeCloseTo(S.x + S.w / 2, 3);
    // 같은 자세에서 상자 꼭짓점으로 본 가로 폭은 윤곽보다 넓다
    const corners = projectBox(tight.pose, { min: WIDE.min, max: WIDE.max }, '9:16')!;
    expect(corners.w).toBeGreaterThan(hull.w * 1.15);
  });

  it('keeps every outline point on screen (the "model is cut off" check reads the same points), at any fill the styles use', () => {
    for (const aspect of MEDIA_ASPECTS) for (const az of [35, 0, 90, -120]) for (const fill of [0.8, 0.9, 0.95]) {
      const r = fitToBox(CROSS, viewDir(az, 15), 35, aspect, { fill, region: safeZoneRect(aspect) });
      const v = boxInView(r.pose, CROSS, aspect, clipPlanes(r.pose, CROSS).near);
      expect(v.inView).toBe(true);
      expect(v.margin).toBeGreaterThan(0.02);
    }
  });

  it('the cut-off check is not tripped by empty box corners, and still trips when the model itself leaves the frame', () => {
    const r = fitToBox(CROSS, viewDir(35, 15), 35, '9:16', { fill: 0.95, region: safeZoneRect('9:16') });
    const plain = { min: CROSS.min, max: CROSS.max };
    // 윤곽은 화면 안 — 상자 귀퉁이는 화면 밖일 수 있다
    expect(boxInView(r.pose, CROSS, '9:16').inView).toBe(true);
    // 너무 다가가 모델 자체가 화면을 벗어나면 윤곽으로도 잘린다
    const close: CameraPose = { ...r.pose, position: [r.pose.target[0] + (r.pose.position[0] - r.pose.target[0]) * 0.4, r.pose.target[1] + (r.pose.position[1] - r.pose.target[1]) * 0.4, r.pose.target[2] + (r.pose.position[2] - r.pose.target[2]) * 0.4] };
    expect(boxInView(close, CROSS, '9:16').inView).toBe(false);
    expect(boxInView(close, plain, '9:16').inView).toBe(false);
  });

  it('a box without parts behaves exactly as before (no hull)', () => {
    const a = fitToBox(WIDE, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: safeZoneRect('9:16') });
    const b = fitToBox({ min: WIDE.min, max: WIDE.max }, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: safeZoneRect('9:16') });
    expect(a.distance).toBe(b.distance);
  });
});

describe('silhouette fit never cuts off parts that reach far from their origin (review: 32 × 32 baseplate, long boom)', () => {
  const at = (x: number, y: number, z: number) => ({ transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] });
  // 32 × 32 베이스플레이트(256mm)는 원점이 가운데 하나, 작은 집 부품은 ±60mm 안 — 원점만 보면 윤곽이 ±60mm
  const PLATE_B: Bounds = { min: [-128, 0, -128], max: [128, 100, 128] };
  const plate = [at(0, 2, 0), ...Array.from({ length: 40 }, (_, k) => at(-60 + (k % 8) * 17, 10 + Math.floor(k / 8) * 18, -50 + Math.floor(k / 8) * 25))];
  // 원점이 한쪽 끝이고 +x로 150mm 뻗는 붐
  const BOOM_B: Bounds = { min: [-30, 0, -20], max: [150, 60, 20] };
  const boom = [at(0, 5, 0), at(-20, 20, 10), at(-15, 40, -10), at(-10, 30, 0), at(-25, 10, 5)];
  const plain = (b: Bounds) => ({ min: b.min, max: b.max });

  it.each([['baseplate', PLATE_B, plate], ['boom', BOOM_B, boom]] as const)('%s: the outline reaches the box, and no aspect · angle · fill leaves any part of the box off screen', (_n, b, inst) => {
    const H = withSilhouette(b, inst);
    for (const q of H.hull!) for (let a = 0; a < 3; a++) { expect(q[a]).toBeGreaterThanOrEqual(b.min[a]! - 1e-9); expect(q[a]).toBeLessThanOrEqual(b.max[a]! + 1e-9); }
    for (const aspect of MEDIA_ASPECTS) for (const az of [35, 0, 90, -120]) for (const fill of [0.8, 0.9, 0.95]) {
      const r = fitToBox(H, viewDir(az, 15), 35, aspect, { fill, region: safeZoneRect(aspect) });
      const v = boxInView(r.pose, plain(b), aspect, clipPlanes(r.pose, b).near);
      expect(v.inView, `${aspect} az ${az} fill ${fill}: margin ${v.margin.toFixed(3)}`).toBe(true);
    }
  });

  it.each([['baseplate', PLATE_B, plate], ['boom', BOOM_B, boom]] as const)('%s: every full-model frame of the templates keeps the whole box on screen, and the cut-off check stays quiet', (_n, b, inst) => {
    const H = withSilhouette(b, inst);
    for (const aspect of MEDIA_ASPECTS) for (const slug of ['cinematic-reveal', 'hero-reveal'] as const) {
      const s = build(slug, aspect);
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset !== 'focus' && !x.animationTracks.length)) {
        for (let f = 0; f < sc.durationFrames; f += 7) {
          const fs = evaluate(s, sc.startFrame + f, { models: { model: modelInfoOf(H, []) } })!;
          expect(boxInView(fs.camera!, plain(b), aspect, fs.camera!.near).inView, `${slug} ${aspect} frame ${sc.startFrame + f}`).toBe(true);
        }
      }
    }
  });

  it('a model with hundreds of thousands of parts does not overflow the call stack (Litor allows 250,000)', () => {
    const many = Array.from({ length: 300000 }, (_, k) => at((k % 100) - 50, (k % 37), Math.floor(k / 3000) - 50));
    const H = withSilhouette({ min: [-60, -2, -60], max: [60, 40, 60] }, many);
    expect(H.hull!.length).toBeGreaterThan(8);
  });
});

describe('floor shadow (sample Voltron: the model sat left of centre and its shadow was cut at the left edge)', () => {
  const S = safeZoneRect('9:16');
  const centre = (b: Bounds, shadow: { azDeg: number; elDeg: number } | null) => {
    const r = fitToBox(b, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: S, shadow });
    const box = projectBox(r.pose, b, '9:16')!;
    return { x: box.x + box.w / 2, box, r };
  };
  it('moves the model away from the side the shadow falls on, by at most maxShift, and keeps it in the safe area', () => {
    const none = centre(CROSS, null);
    expect(none.x).toBeCloseTo(S.x + S.w / 2, 3);
    // 빛이 카메라 오른쪽(+35°)에서 오면 그림자는 왼쪽으로 → 모델은 오른쪽으로
    const fromRight = centre(CROSS, { azDeg: 35, elDeg: 35 });
    expect(fromRight.x).toBeGreaterThan(none.x + 0.01);
    expect(fromRight.x - none.x).toBeLessThanOrEqual(DIRECTION_CONFIG.shadow.maxShift + 1e-3);
    expect(inside(fromRight.box, S, 1e-3)).toBe(true);
    // 반대쪽에서 오면 반대로
    const fromLeft = centre(CROSS, { azDeg: -80, elDeg: 35 });
    expect(fromLeft.x).toBeLessThan(none.x - 0.01);
    expect(inside(fromLeft.box, S, 1e-3)).toBe(true);
    // 거리는 그림자와 상관없다 (옮기기만 한다)
    expect(fromRight.r.distance).toBeCloseTo(none.r.distance, 6);
  });

  it('moving away from the shadow stays inside the region that avoids the text, not only the safe area', () => {
    const R = { ...S, w: S.w * 0.55 }; // 글자가 오른쪽을 차지해 모델 자리가 안전영역 왼쪽 55%
    for (const az of [35, 80, -80]) {
      const r = fitToBox(CROSS, viewDir(35, 15), 35, '9:16', { fill: 0.8, region: R, reference: S, shadow: { azDeg: az, elDeg: 35 } });
      expect(inside(projectBox(r.pose, CROSS, '9:16')!, R, 2e-3), `az ${az}`).toBe(true);
    }
  });

  it('a light from straight ahead or from above casts no sideways shadow, so nothing moves', () => {
    const none = centre(CROSS, null).x;
    expect(Math.abs(centre(CROSS, { azDeg: 0, elDeg: 35 }).x - none)).toBeLessThan(0.02);
    expect(Math.abs(centre(CROSS, { azDeg: 35, elDeg: 85 }).x - none)).toBeLessThan(0.02);
  });

  it('reads the key light (the one that casts the shadow) of each lighting preset', () => {
    expect(keyLight({ preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 })).toEqual({ azDeg: 35, elDeg: 35 });
    expect(keyLight({ preset: 'dramatic', intensity: 1, azimuthDeg: 0 })).toEqual({ azDeg: 50, elDeg: 20 });
    expect(keyLight({ preset: 'top', intensity: 1, azimuthDeg: -40 })).toEqual({ azDeg: -40, elDeg: 80 });
  });

  it('template scenes use the scene’s own light and the parts-based silhouette: every full-model frame stays on screen and in the safe area at every aspect', () => {
    for (const aspect of MEDIA_ASPECTS) for (const slug of ['cinematic-reveal', 'hero-reveal'] as const) {
      const s = build(slug, aspect); const info = modelInfoOf(CROSS, []);
      for (const sc of sortedScenes(s.scenes).filter((x) => x.kind === 'model' && x.cameraTrack.preset !== 'focus' && !x.animationTracks.length)) {
        const fr = cameraFraming(s, sc, CROSS);
        expect(fr.shadow).toEqual({ ...keyLight(sc.environment.lighting), heroDeg: heroAzimuth(s) }); // 빛은 영웅 각도에 가깝게 고정 — 그림자 방향도 같은 기준
        for (const f of [0, Math.floor(sc.durationFrames / 2), sc.durationFrames - 1]) {
          const fs = evaluate(s, sc.startFrame + f, { models: { model: info } })!;
          const hull = projectBox(fs.camera!, CROSS, aspect, fs.camera!.near)!;
          expect(boxInView(fs.camera!, CROSS, aspect, fs.camera!.near).inView).toBe(true);
          expect(inside(hull, safeZoneRect(aspect), 5e-3)).toBe(true);
        }
      }
    }
  });
});

describe('regionAvoiding', () => {
  it('uses the whole safe area without text, and the part above a bottom title band', () => {
    for (const aspect of MEDIA_ASPECTS) expect(regionAvoiding(aspect, [], 1.3)).toEqual(safeZoneRect(aspect));
    const S = safeZoneRect('9:16');
    const band: Box = { x: S.x, y: S.y + S.h - 0.08, w: S.w, h: 0.08 };
    const r = regionAvoiding('9:16', [band], 1.3);
    expect(r.x).toBeCloseTo(S.x); expect(r.w).toBeCloseTo(S.w);
    expect(r.y + r.h).toBeLessThan(band.y);
    // 위 글자 띠는 아래로 민다
    const top: Box = { x: S.x, y: S.y, w: S.w, h: 0.04 };
    const both = regionAvoiding('9:16', [band, top], 1.3);
    expect(both.y).toBeGreaterThan(top.y + top.h); expect(both.y + both.h).toBeLessThan(band.y);
  });

  it('leaves a side when that draws a tall model bigger, and gives up when text covers the middle', () => {
    const S = safeZoneRect('16:9');
    const left: Box = { x: S.x, y: S.y, w: S.w * 0.3, h: S.h }; // 왼쪽 세로 글자 기둥
    const r = regionAvoiding('16:9', [left], 0.8);
    expect(r.x).toBeGreaterThan(left.x + left.w); expect(r.h).toBeCloseTo(S.h);
    const middle: Box = { x: S.x, y: S.y + S.h * 0.3, w: S.w, h: S.h * 0.4 };
    expect(regionAvoiding('16:9', [middle], 1.3)).toEqual(S);
  });
});

describe('fitted preset paths', () => {
  it('an orbit sweep keeps the model inside the region at every frame, filling between min and max', () => {
    for (const aspect of MEDIA_ASPECTS) for (const b of [WIDE, TALL]) for (const turnDeg of [35, -70, 60]) {
      const S = safeZoneRect(aspect); const region = { ...S, h: S.h * 0.8 };
      const ks = cameraPresetKeyframes('orbit', b, aspect, 150, { turnDeg, fill: 0.8 }, { azimuthDeg: 35, region });
      for (let f = 0; f < 150; f++) {
        const pose = cameraAt(ks, f)!; const box = projectBox(pose, b, aspect)!;
        expect(inside(box, region), `${aspect} ${turnDeg} frame ${f}`).toBe(true);
        expect(fillOf(box, S)).toBeLessThanOrEqual(DIRECTION_CONFIG.fill.max);
        expect(fillOf(box, S)).toBeGreaterThanOrEqual(DIRECTION_CONFIG.fill.min - 0.15); // 자리 띠 때문에 정해진 위쪽 한도 안에서
        expect(boxInView(pose, b, aspect, clipPlanes(pose, b).near).margin).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('dolly and zoom push in by the push amount; pan, top and fly-through stay framed', () => {
    for (const preset of ['dolly', 'zoom', 'pan', 'top', 'fly-through'] as const) {
      const ks = cameraPresetKeyframes(preset, WIDE, '4:5', 90, { fill: 0.8, push: 0.1, turnDeg: 40 }, { azimuthDeg: 35 });
      for (let f = 0; f < 90; f += 3) {
        const pose = cameraAt(ks, f)!;
        expect(inside(projectBox(pose, WIDE, '4:5')!, safeZoneRect('4:5')), `${preset} ${f}`).toBe(true);
      }
    }
    const dolly = cameraPresetKeyframes('dolly', WIDE, '9:16', 60, { fill: 0.8, push: 0.08 }, { azimuthDeg: 35 });
    const dist = (p: CameraPose) => length(sub(p.position, p.target));
    expect(dist(dolly[0]!.value as CameraPose) / dist(dolly[1]!.value as CameraPose)).toBeCloseTo(1.08, 6);
  });

  it('without fill a preset is the old sphere framing, started at the hero azimuth', () => {
    const plain = cameraPresetKeyframes('orbit', TALL, '9:16', 100, { turnDeg: 180 });
    expect(cameraPresetKeyframes('orbit', TALL, '9:16', 100, { turnDeg: 180 }, { azimuthDeg: 35 })).toEqual(plain);
    // 영웅 35° · 고도 15°, 경계구 거리
    const p0 = plain[0]!.value as CameraPose; const { center, radius } = boundsSphere(TALL);
    const d = safeDistance(radius, 35, '9:16');
    const dir = viewDir(35, 15);
    expect(p0.position[0]).toBeCloseTo(center[0] + dir[0] * d, 6); expect(p0.position[2]).toBeCloseTo(center[2] + dir[2] * d, 6);
    expect(p0.target).toEqual(center);
  });
});

describe('new templates', () => {
  it('at every aspect: no safe-zone warnings, no text over the model, scene lengths add up, hard cuts, small moves', () => {
    // Cinematic은 컷 · push · flash 전환과 장면마다 다른 fill을 쓴다 — 프레임 안에 모델이 있는지는 test/media-tpl-cinematic이 본다
    for (const t of MEDIA_TEMPLATES.filter((x) => !x.photoFirst && !x.loop && x.slug !== 'cinematic' && x.slug !== 'detail-edit' && !ASSEMBLY_ENGINES.includes(x.slug))) for (const aspect of MEDIA_ASPECTS) for (const b of [WIDE, TALL]) {
      const s = build(t.slug, aspect);
      expect(checkSnapshot(s).filter((i) => i.code === 'safe-zone'), `${t.slug} ${aspect}`).toEqual([]);
      expect(checkSnapshot(s).filter((i) => i.severity === 'error')).toEqual([]);
      expect(s.scenes.reduce((n, sc) => n + sc.durationFrames, 0)).toBe(s.durationFrames);
      expect(s.durationFrames).toBe(t.durationS * s.fps);
      expect(textModelOverlaps(s, b), `${t.slug} ${aspect}`).toEqual([]);
      const scenes = sortedScenes(s.scenes);
      for (const sc of scenes) {
        expect(sc.transition).toEqual({ type: 'cut', durationFrames: 0 });
        // Build Story(S14)는 제목 · 만든 이 줄 위에 여백이 남도록 세 장면 모두 자기 fill을 쓴다 (media-story-config camera.fill — test/media-tpl-story가 본다)
        expect(sc.cameraTrack.options.fill).toBe(t.slug === 'build-story' ? STORY_CONFIG.camera.fill : DIRECTION_CONFIG.fill.target);
        if (sc.cameraTrack.preset === 'orbit') expect(Math.abs(sc.cameraTrack.options.turnDeg)).toBeLessThanOrEqual(Math.max(DIRECTION_CONFIG.orbit.maxDeg, DIRECTION_CONFIG.finalTurnDeg));
        if (sc.cameraTrack.preset === 'dolly') expect(sc.cameraTrack.options.push).toBeGreaterThanOrEqual(DIRECTION_CONFIG.push.min);
      }
      const last = scenes.at(-1)!;
      expect(last.cameraTrack.options.turnDeg === 360).toBe(false);
      // 전체 모델 장면(분해 말고): 어느 표본 프레임에서도 채우는 비율 ≥ min, 화면 밖으로 나가지 않는다
      const S = safeZoneRect(aspect);
      for (const sc of scenes) {
        if (sc.kind !== 'model') continue;
        const explode = sc.animationTracks.some((a) => a.kind === 'explode');
        for (let i = 0; i < 8; i++) {
          const fs = evaluate(s, sc.startFrame + Math.round((i / 7) * (sc.durationFrames - 1)), ctxFor(b))!;
          const box = projectBox(fs.camera!, b, aspect, fs.camera!.near)!;
          expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1 && box.y + box.h <= 1).toBe(true);
          // 엔딩 카드에 행동 유도가 보이면(설명서 홍보의 "Where to get it") 글자가 아래를 더 차지한다 — 엔딩의 기준 (영상 연출 3.5)
          const card = sc === last && sceneTextBoxes(s, sc, b).some((x) => x.trackId === CTA_TRACK);
          if (!explode) expect(fillOf(box, S), `${t.slug} ${aspect} ${sc.name}`).toBeGreaterThanOrEqual((card ? ENDING_CONFIG.minFill : DIRECTION_CONFIG.fill.min) - (t.slug === 'cinematic-reveal' && sc === last ? 0.01 : 0.005)); // 쇼케이스 엔딩은 끝까지 같은 빠르기(linear)로 돌아 16:9 가운데 프레임이 0.693까지 내려간다 (SHOWCASE_PACE_CONFIG.revealEasing) — 허용 0.01
        }
      }
    }
  });

  it('the last scene of the spin templates turns to the opposite three-quarter side, easing in and out', () => {
    for (const slug of ['cinematic-reveal'] as const) {
      const last = sortedScenes(build(slug, '9:16').scenes).at(-1)!;
      expect(last.cameraTrack.options).toMatchObject({ turnDeg: -DIRECTION_CONFIG.finalTurnDeg, easing: SHOWCASE_PACE_CONFIG.revealEasing }); // 쇼케이스 엔딩은 끝 프레임까지 멈추지 않게 같은 빠르기 (ease-in-out은 컷 직후 · 끝에서 멈춘 듯 보였다)
    }
    expect(DIRECTION_CONFIG.finalTurnDeg).toBe(2 * DIRECTION_CONFIG.heroOffsetDeg);
  });

  it('starts at the hero azimuth, and follows the chosen front', () => {
    const s = build('cinematic-reveal', '16:9'); const sc = sortedScenes(s.scenes)[0]!;
    expect(cameraFraming(s, sc, WIDE).azimuthDeg).toBe(35);
    const r = setFrontYaw(s, 90); if (!r.ok) throw new Error(r.reason);
    expect(cameraFraming(r.snapshot, sc, WIDE).azimuthDeg).toBe(125);
    const a = sceneCameraKeys(s, sc, WIDE)[0]!.value as CameraPose, b = sceneCameraKeys(r.snapshot, sc, WIDE)[0]!.value as CameraPose;
    const yaw = (p: CameraPose) => (Math.atan2(p.position[0] - p.target[0], p.position[2] - p.target[2]) * 180) / Math.PI;
    expect(yaw(b) - yaw(a)).toBeCloseTo(90, 0);
  });

  it('keeps 9:16, 4:5 and 1:1 models above the title band', () => {
    for (const aspect of ['9:16', '4:5', '1:1'] as const) {
      const s = build('cinematic-reveal', aspect); const sc = sortedScenes(s.scenes)[0]!;
      const title = sceneTextBoxes(s, sc, WIDE)[0]!.box;
      const fs = evaluate(s, sc.startFrame + sc.durationFrames - 1, ctxFor(WIDE))!;
      const box = projectBox(fs.camera!, WIDE, aspect)!;
      expect(box.y + box.h).toBeLessThan(title.y);
    }
  });

  it('applyTemplate rebuilds the camera the new way and keeps the user’s text (an old Satisfying Build project, template merge A)', () => {
    const old = buildProjectFromTemplate('satisfying-build', { aspect: '9:16', hasModel: true, modelAssetId: 'model', title: 'Moon base' }).snapshot;
    const moved: ProjectSnapshot = { ...old, tracks: old.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.box ? { ...c, box: { ...c.box, y: c.box.y - 0.01 } } : c)) })) };
    const r = applyTemplate(moved, 'cinematic-reveal', 'keep-content');
    // 사람이 옮긴 글자는 템플릿 글자가 아니다 — 그대로 남는다
    expect(r.snapshot.tracks.map((t) => t.clips.map((c) => [c.id, c.box, c.text]))).toEqual(moved.tracks.map((t) => t.clips.map((c) => [c.id, c.box, c.text])));
    expect(r.kept).toContain('text');
    expect(r.snapshot.scenes.every((sc) => sc.cameraTrack.options.fill === DIRECTION_CONFIG.fill.target)).toBe(true);
  });
});

describe('text over the model', () => {
  it('reports a title moved onto the model, once per text, and skips labels and hidden text', () => {
    const s = build('cinematic-reveal', '9:16');
    const S = safeZoneRect('9:16');
    const onModel = (x: ProjectSnapshot, extra: object = {}): ProjectSnapshot => ({
      ...x, tracks: x.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, box: { x: S.x, y: S.y + S.h * 0.4, w: S.w, h: 0.06 }, ...extra })) })),
    });
    // 옛 프로젝트처럼 카메라가 글자를 피하지 않는 장면 (fill 없음)
    const legacy: ProjectSnapshot = { ...onModel(s), scenes: s.scenes.map((sc) => ({ ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, fill: undefined } } })) };
    const hits = textModelOverlaps(legacy, WIDE);
    // 조립 장면의 "N% built" (편집기 D5 결정 8) · 엔딩의 부품 수(쇼케이스 — 템플릿 통합 S2)도 글자다
    expect(hits.map((h) => h.clipId).sort()).toEqual(['text-detail-1', 'text-detail-2', 'text-sub-1', 'text-title-1', 'text-title-2']);
    expect(new Set(hits.map((h) => h.clipId)).size).toBe(hits.length);
    expect(hits.every((h) => h.fraction > DIRECTION_CONFIG.overlap.minFraction && h.fraction <= 1)).toBe(true);
    expect(textModelOverlaps(onModel(legacy, { targetIds: ['000'] }), WIDE)).toEqual([]);
    expect(textModelOverlaps({ ...legacy, work: { ...legacy.work, title: null, creator: null } }, WIDE).map((h) => h.clipId)).toEqual(['text-detail-1', 'text-detail-2']);
    expect(textModelOverlaps({ ...legacy, tracks: legacy.tracks.map((t) => ({ ...t, hidden: true })) }, WIDE)).toEqual([]);
  });

  it('does not warn in "Before you export" when text sits over the model — text may be on top of it (the old overlap warning is gone)', () => {
    const s = build('cinematic-reveal', '9:16'); const S = safeZoneRect('9:16');
    // 제목을 모델 한가운데로 옮겼다 (옛 프로젝트라 카메라가 글자를 피하지 않는다 — 글자가 모델과 실제로 겹친다)
    const over: ProjectSnapshot = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, fill: undefined } } })), tracks: s.tracks.map((t) => (t.id !== 'track-text-title' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, box: { x: S.x, y: S.y + S.h * 0.45, w: S.w, h: 0.05 } })) })) };
    expect(textModelOverlaps(over, WIDE).map((o) => o.clipId)).toContain('text-title-1'); // 겹침 자체는 그대로 잰다 (품질 점검의 대비 판단이 쓴다)
    const ctx = { aspect: '9:16' as const, requested: { format: 'mp4' as const, quality: '1080p' as const, fps: 30 }, assets: [{ id: 'model', kind: 'model' as const, name: 'House', status: 'ready' as const }], model: null, rightsConfirmed: false, capability: null, usage: null };
    const r = runExportChecks(checkInput(over, ctx));
    expect(r.items.some((i) => /covers the model/.test(i.title) || String(i.check) === 'text_over_model')).toBe(false);
    expect(checkInput(over, ctx)).not.toHaveProperty('textOverModel');
    // 막지도 않는다: 오류는 겹치지 않은 프로젝트와 같다
    expect(r.items.filter((i) => i.state === 'error').map((i) => i.check)).toEqual(runExportChecks(checkInput(s, ctx)).items.filter((i) => i.state === 'error').map((i) => i.check));
  });
});
