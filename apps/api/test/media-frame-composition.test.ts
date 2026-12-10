// 구도 엔진 (계획 3.1 · 3.2): 상자 기준 맞춤 · 글자를 피한 모델 자리 · 경로 전체 맞춤 · 글자-모델 겹침 · 새 템플릿 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../src/lib/media-direction-config';
import { CTA_TRACK } from '../src/lib/media-scene/ending';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, boundsSphere, boxInView, buildProjectFromTemplate, cameraAt, cameraFraming, cameraPresetKeyframes, checkSnapshot, clipPlanes,
  evaluate, fillOf, fitToBox, length, modelInfoOf, projectBox, regionAvoiding, safeDistance, safeZoneRect, sceneCameraKeys, sceneTextBoxes, setFrontYaw, sortedScenes, sub,
  textModelOverlaps, viewDir, type Bounds, type Box, type CameraPose, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { checkInput, runExportChecks } from '../src/lib/media-export';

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
    expect(max).toBeLessThanOrEqual(0.8 + 0.01); // 키프레임 사이의 선형 보간만큼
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
    for (const t of MEDIA_TEMPLATES) for (const aspect of MEDIA_ASPECTS) for (const b of [WIDE, TALL]) {
      const s = build(t.slug, aspect);
      expect(checkSnapshot(s).filter((i) => i.code === 'safe-zone'), `${t.slug} ${aspect}`).toEqual([]);
      expect(checkSnapshot(s).filter((i) => i.severity === 'error')).toEqual([]);
      expect(s.scenes.reduce((n, sc) => n + sc.durationFrames, 0)).toBe(s.durationFrames);
      expect(s.durationFrames).toBe(t.durationS * s.fps);
      expect(textModelOverlaps(s, b), `${t.slug} ${aspect}`).toEqual([]);
      const scenes = sortedScenes(s.scenes);
      for (const sc of scenes) {
        expect(sc.transition).toEqual({ type: 'cut', durationFrames: 0 });
        expect(sc.cameraTrack.options.fill).toBe(DIRECTION_CONFIG.fill.target);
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
          if (!explode) expect(fillOf(box, S), `${t.slug} ${aspect} ${sc.name}`).toBeGreaterThanOrEqual((card ? ENDING_CONFIG.minFill : DIRECTION_CONFIG.fill.min) - 0.005);
        }
      }
    }
  });

  it('the last scene of the spin templates turns to the opposite three-quarter side, easing in and out', () => {
    for (const slug of ['cinematic-reveal', 'satisfying-build'] as const) {
      const last = sortedScenes(build(slug, '9:16').scenes).at(-1)!;
      expect(last.cameraTrack.options).toMatchObject({ turnDeg: -DIRECTION_CONFIG.finalTurnDeg, easing: 'ease-in-out' });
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

  it('applyTemplate rebuilds the camera the new way and keeps the user’s text', () => {
    const old = build('satisfying-build', '9:16');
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
    // 조립 장면의 "N% built" (편집기 D5 결정 8)도 글자다
    expect(hits.map((h) => h.clipId).sort()).toEqual(['text-detail-1', 'text-sub-1', 'text-title-1', 'text-title-2']);
    expect(new Set(hits.map((h) => h.clipId)).size).toBe(hits.length);
    expect(hits.every((h) => h.fraction > DIRECTION_CONFIG.overlap.minFraction && h.fraction <= 1)).toBe(true);
    expect(textModelOverlaps(onModel(legacy, { targetIds: ['000'] }), WIDE)).toEqual([]);
    expect(textModelOverlaps({ ...legacy, work: { ...legacy.work, title: null, creator: null } }, WIDE).map((h) => h.clipId)).toEqual(['text-detail-1']);
    expect(textModelOverlaps({ ...legacy, tracks: legacy.tracks.map((t) => ({ ...t, hidden: true })) }, WIDE)).toEqual([]);
  });

  it('shows up in "Before you export" as a warning with the text Fix, only when the model box is known', () => {
    const s = build('cinematic-reveal', '9:16'); const S = safeZoneRect('9:16');
    // 옛 프로젝트(카메라가 글자를 피하지 않는다)에서 제목을 모델 위로 옮겼다
    const bad: ProjectSnapshot = { ...s, scenes: s.scenes.map((sc) => ({ ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, fill: undefined } } })), tracks: s.tracks.map((t) => (t.id !== 'track-text-title' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, box: { x: S.x, y: S.y + S.h * 0.45, w: S.w, h: 0.05 } })) })) };
    const ctx = { aspect: '9:16' as const, requested: { format: 'mp4' as const, quality: '1080p' as const, fps: 30 }, assets: [{ id: 'model', kind: 'model' as const, name: 'House', status: 'ready' as const }], model: null, rightsConfirmed: false, capability: null, usage: null };
    const good = runExportChecks(checkInput(s, { ...ctx, modelBounds: WIDE }));
    expect(good.items.filter((i) => i.check === 'text_over_model')).toEqual([]);
    expect(checkInput(bad, ctx).textOverModel).toBeUndefined();
    const r = runExportChecks(checkInput(bad, { ...ctx, modelBounds: WIDE }));
    const warn = r.items.filter((i) => i.check === 'text_over_model');
    expect(warn.length).toBeGreaterThan(0);
    expect(warn[0]).toMatchObject({ state: 'warn', title: '{label} covers the model', params: { label: 'Title' }, action: { kind: 'fix_text', label: 'Fix' } });
    // 원래는 "경고는 모두 제목"이었다. fill 없는 옛 카메라는 모델을 화면 가운데에 두는데 9:16 안전영역이 위로 치우쳐(위 270 · 아래 672) 안전영역 아래쪽의 둘째 줄이 그 모델에
    // 걸리게 됐다 — 새 규칙에서 맞는 경고라(저장된 옛 프로젝트는 불러올 때 글자를 새 자리로 옮기지만 카메라는 사람의 것) 엄격함은 "옮긴 제목은 반드시 들어 있고 모두 글자 경고"로만 복원했다
    expect(warn.map((w) => w.action?.targetId)).toEqual(expect.arrayContaining(['text-title-1']));
    expect(warn.every((w) => w.action?.targetId?.startsWith('text-'))).toBe(true);
    // 경고는 막지 않는다 (다른 오류가 없으면 시작할 수 있는지는 그대로)
    expect(r.items.filter((i) => i.state === 'error').map((i) => i.check)).toEqual(good.items.filter((i) => i.state === 'error').map((i) => i.check));
  });
});
