// 렌즈 효과 (템플릿 개편 S11 — 피사계 심도 · 속도 블러): 초점 보간, 속도 → 블러 세기, 프리셋 헬퍼(dofClose · rackFocus) 사용법, evaluate · sceneFrameView가 값을 내고
// 꺼진 장면은 예전과 비트까지 같음, 검증 · 길이 바꾸기 · 왕복. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { LENS_CONFIG } from '../src/lib/media-lens-config';
import {
  MEDIA_TEMPLATES, buildProjectFromTemplate, cameraSpeed, depthOf, dofAt, dofClose, evaluate, focusPointAt, frontBackPoints, hasLens, isNeutralLens, motionBlurAt, motionBlurStrength, rackFocus, remapFps, sceneFrameView,
  setSceneDuration, sortedScenes, updateScene, validateSnapshot, viewerLensOf, withLens, withMotionBlur, type CameraPose, type ProjectSnapshot, type Scene, type SceneLens, type Vec3,
} from '../src/lib/media-scene';

const B = { min: [-156, 0, -105.5] as Vec3, max: [156, 243, 105.5] as Vec3 };
const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'] = 'cinematic-reveal') =>
  buildProjectFromTemplate(slug, { aspect: '16:9', hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, durationS: 20, cta: 'Instructions on Lefa' }).snapshot;
const scene = (s: ProjectSnapshot, i = 0) => sortedScenes(s.scenes)[i]!;
const modelIndex = (s: ProjectSnapshot) => sortedScenes(s.scenes).findIndex((x) => x.kind === 'model');
const withLensOn = (s: ProjectSnapshot, i: number, lens: SceneLens | null): ProjectSnapshot => { const id = scene(s, i).id; return { ...s, scenes: s.scenes.map((x) => (x.id === id ? withLens(x, lens) : x)) }; };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); return v.ok ? [] : v.issues; };
const pose = (position: Vec3, target: Vec3 = [0, 100, 0], fov = 35): CameraPose => ({ position, target, fov });

describe('focusPointAt: 초점 점', () => {
  const A: Vec3 = [0, 0, 100], Z: Vec3 = [0, 0, -100];
  it('키가 없으면 카메라가 바라보는 점', () => {
    expect(focusPointAt(undefined, { target: [1, 2, 3] }, 5)).toEqual([1, 2, 3]); expect(focusPointAt([], { target: [1, 2, 3] }, 5)).toEqual([1, 2, 3]);
  });
  it('처음 키 앞 · 마지막 키 뒤는 붙잡고, 구간은 앞 키의 이징으로 (linear 가운데 = 평균)', () => {
    const keys = [{ frame: 10, at: A, easing: 'linear' as const }, { frame: 50, at: Z }];
    expect(focusPointAt(keys, { target: [9, 9, 9] }, 0)).toEqual(A); expect(focusPointAt(keys, { target: [9, 9, 9] }, 10)).toEqual(A);
    expect(focusPointAt(keys, { target: [9, 9, 9] }, 30)).toEqual([0, 0, 0]); expect(focusPointAt(keys, { target: [9, 9, 9] }, 50)).toEqual(Z); expect(focusPointAt(keys, { target: [9, 9, 9] }, 999)).toEqual(Z);
  });
  it("'target' 키는 이 프레임의 카메라 target으로 푼다", () => {
    expect(focusPointAt([{ frame: 0, at: 'target' }], { target: [4, 5, 6] }, 3)).toEqual([4, 5, 6]);
    const mid = focusPointAt([{ frame: 0, at: 'target', easing: 'linear' }, { frame: 10, at: [10, 0, 0] }], { target: [0, 0, 0] }, 5); expect(mid).toEqual([5, 0, 0]);
  });
  it('결정적: 같은 프레임은 몇 번을 물어도 같고 순서와 무관하다', () => {
    const keys = [{ frame: 0, at: A }, { frame: 40, at: Z }];
    const r = [33, 5, 33, 12, 5].map((f) => focusPointAt(keys, { target: [0, 0, 0] }, f)); expect(r[0]).toEqual(r[2]); expect(r[1]).toEqual(r[4]);
  });
});

describe('dofAt: 피사계 심도', () => {
  const cam = pose([0, 100, 400]);
  it('깊이는 보는 방향 기준: 카메라에서 점까지 (뒤에 있으면 1mm)', () => {
    expect(depthOf(cam, [0, 100, 0])).toBeCloseTo(400, 9); expect(depthOf(cam, [0, 100, 100])).toBeCloseTo(300, 9); expect(depthOf(cam, [0, 100, 900])).toBe(1);
  });
  it('조리개 0 · 필드 없음이면 null (효과 없음)', () => {
    expect(dofAt(undefined, cam, 0)).toBeNull(); expect(dofAt({}, cam, 0)).toBeNull(); expect(dofAt({ dof: { aperture: 0, focus: [] } }, cam, 0)).toBeNull();
    expect(dofAt({ dof: { aperture: Number.NaN, focus: [] } }, cam, 0)).toBeNull();
  });
  it('dofClose: 키가 target 하나 — 초점면 = 카메라 → target 거리, 조리개는 기본 값', () => {
    const lens = dofClose(); const d = dofAt(lens, cam, 7)!;
    expect(d.focusDistance).toBeCloseTo(400, 9); expect(d.aperture).toBe(LENS_CONFIG.dof.defaultAperture);
    expect(dofAt(dofClose([0, 100, 150], { aperture: 0.4 }), cam, 0)).toEqual({ focusDistance: 250, aperture: 0.4 });
  });
  it('rackFocus: 앞 점 → 뒤 점으로 초점 깊이가 프레임마다 단조롭게 멀어진다 (처음은 앞, 끝은 뒤)', () => {
    const { front, back } = frontBackPoints(cam, B);
    const lens = rackFocus(front, back, 60);
    const dist = Array.from({ length: 60 }, (_, f) => dofAt(lens, cam, f)!.focusDistance);
    expect(dist[0]).toBeCloseTo(depthOf(cam, front), 9); expect(dist[59]).toBeCloseTo(depthOf(cam, back), 9);
    for (let i = 1; i < 60; i++) expect(dist[i]!).toBeGreaterThanOrEqual(dist[i - 1]! - 1e-9);
    expect(dist[59]! - dist[0]!).toBeGreaterThan(50);
  });
  it('rackFocus: 구간(startFrame~endFrame)은 그 안에서만 옮기고 앞뒤는 붙잡는다; 키는 늘 엄격히 늘어난다', () => {
    const lens = rackFocus([0, 0, 100], [0, 0, -100], 100, { startFrame: 20, endFrame: 60 }); const k = lens.dof!.focus;
    expect(k.map((x) => x.frame)).toEqual([20, 60]);
    expect(focusPointAt(k, cam, 0)).toEqual([0, 0, 100]); expect(focusPointAt(k, cam, 99)).toEqual([0, 0, -100]);
    expect(rackFocus('target', 'target', 100, { startFrame: 50, endFrame: 10 }).dof!.focus.map((x) => x.frame)).toEqual([50, 51]); // 끝이 앞이면 시작 + 1
    expect(rackFocus('target', [0, 0, 0], 1).dof!.focus).toHaveLength(1); // 1프레임 장면은 키 하나 (끝 값)
  });
});

describe('속도 블러: 카메라 속도 → 세기', () => {
  const still = pose([0, 100, 400]); const orbit = (deg: number): CameraPose => { const a = (deg * Math.PI) / 180; return pose([400 * Math.sin(a), 100, 400 * Math.cos(a)]); };
  it('같은 자세면 0, 두 자세를 바꿔도 같다 (대칭), 더 많이 돌수록 크다', () => {
    expect(cameraSpeed(still, still, B)).toBe(0);
    expect(cameraSpeed(orbit(0), orbit(3), B)).toBeCloseTo(cameraSpeed(orbit(3), orbit(0), B), 9);
    expect(cameraSpeed(orbit(0), orbit(6), B)).toBeGreaterThan(cameraSpeed(orbit(0), orbit(3), B));
    expect(cameraSpeed(orbit(0), orbit(1), B)).toBeGreaterThan(0);
  });
  it('모델이 카메라 뒤에 있으면 건너뛴다 (NaN 아님)', () => {
    const behind = pose([0, 100, -400], [0, 100, -800]); const v = cameraSpeed(behind, pose([0, 100, -390], [0, 100, -800]), B); expect(Number.isFinite(v)).toBe(true);
  });
  it('세기: 문턱 아래는 정확히 0, 최대 이상은 amount, 그 사이는 단조롭고 부드럽다; fps와 무관하게 초당 속도로', () => {
    const M = LENS_CONFIG.motionBlur; const fps = 30;
    expect(motionBlurStrength(0, fps, 1)).toBe(0); expect(motionBlurStrength((M.speedThreshold / fps) * 0.999, fps, 1)).toBe(0);
    expect(motionBlurStrength((M.speedFull / fps) * 1.01, fps, 1)).toBe(1); expect(motionBlurStrength((M.speedFull / fps) * 5, fps, 0.5)).toBe(0.5);
    let prev = 0; for (let i = 0; i <= 40; i++) { const s = motionBlurStrength(((M.speedThreshold + ((M.speedFull - M.speedThreshold) * i) / 40) / fps), fps, 1); expect(s).toBeGreaterThanOrEqual(prev - 1e-12); prev = s; }
    expect(motionBlurStrength(1.2 / 60, 60, 1)).toBeCloseTo(motionBlurStrength(1.2 / 30, 30, 1), 12);
    expect(motionBlurStrength(9, 30, 0)).toBe(0); expect(motionBlurStrength(Number.NaN, 30, 1)).toBe(0);
  });
  it('느린 장면(천천히 도는 카메라)은 null, 빠른 컷(큰 이동)만 값이 있다; prev가 없으면 null', () => {
    const slow = motionBlurAt({ motionBlur: 1 }, orbit(0), orbit(0.5), B, 30);
    const fast = motionBlurAt({ motionBlur: 1 }, orbit(0), orbit(12), B, 30);
    expect(slow).toBeNull(); expect(fast).not.toBeNull(); expect(fast!.strength).toBeGreaterThan(0.9); expect(fast!.prev).toEqual(orbit(0));
    expect(motionBlurAt({ motionBlur: 1 }, null, orbit(12), B, 30)).toBeNull(); expect(motionBlurAt({}, orbit(0), orbit(12), B, 30)).toBeNull(); expect(motionBlurAt({ motionBlur: 0 }, orbit(0), orbit(12), B, 30)).toBeNull();
  });
});

describe('Scene.lens 헬퍼', () => {
  it('isNeutralLens · hasLens: 켜진 효과가 하나라도 있고 3D 장면일 때만', () => {
    expect(isNeutralLens(undefined)).toBe(true); expect(isNeutralLens({})).toBe(true); expect(isNeutralLens({ dof: { aperture: 0, focus: [] }, motionBlur: 0 })).toBe(true);
    expect(isNeutralLens(dofClose())).toBe(false); expect(isNeutralLens({ motionBlur: 0.2 })).toBe(false);
    expect(hasLens({ kind: 'model', lens: dofClose() })).toBe(true); expect(hasLens({ kind: 'media', lens: dofClose() })).toBe(false); expect(hasLens({ kind: 'model' })).toBe(false);
  });
  it('withLens: 지우면 필드 자체가 없다 (같은 객체를 돌려주기도), withMotionBlur는 DOF를 지키며 더한다', () => {
    const sc = { id: 'a' } as Scene; expect(withLens(sc, null)).toBe(sc);
    const on = withLens(sc, dofClose()); expect('lens' in on).toBe(true); expect('lens' in withLens(on, null)).toBe(false);
    const both = withMotionBlur(dofClose(), 0.6); expect(both.dof).toEqual(dofClose().dof); expect(both.motionBlur).toBe(0.6); expect(withMotionBlur(undefined).motionBlur).toBe(LENS_CONFIG.motionBlur.defaultAmount);
    expect(withMotionBlur(undefined, 9).motionBlur).toBe(1);
  });
});

describe('evaluate · sceneFrameView: 값이 나가고, 꺼져 있으면 예전과 같다', () => {
  const s0 = build(); const mi = modelIndex(s0); const sc0 = scene(s0, mi);
  const models = { [sc0.assetRefs[0] ?? 'model']: { bounds: B, instances: [], submodels: [] } } as never;
  const frameOf = (s: ProjectSnapshot, i: number, local: number) => evaluate(s, scene(s, i).startFrame + local, { models })!;
  it('lens가 없는 스냅샷은 모든 프레임이 비트까지 같다 (camera에 lens 키가 없다 · 빈 lens도 같다)', () => {
    const plain = JSON.parse(JSON.stringify(s0)) as ProjectSnapshot;
    const empty = withLensOn(JSON.parse(JSON.stringify(s0)), mi, {}); const zero = withLensOn(JSON.parse(JSON.stringify(s0)), mi, { dof: { aperture: 0, focus: [] }, motionBlur: 0 });
    for (let f = 0; f < s0.durationFrames; f += 7) {
      const a = JSON.stringify(evaluate(plain, f, { models })); expect(JSON.stringify(evaluate(empty, f, { models }))).toBe(a); expect(JSON.stringify(evaluate(zero, f, { models }))).toBe(a);
      expect('lens' in (evaluate(plain, f, { models })?.camera ?? {})).toBe(false);
    }
  });
  it('dofClose가 켜진 장면은 모든 프레임에 camera.lens.dof가 있고, 다른 장면은 없다', () => {
    const s = withLensOn(s0, mi, dofClose());
    for (let f = 0; f < sc0.durationFrames; f += 5) { const fs = frameOf(s, mi, f); expect(fs.camera!.lens?.dof?.focusDistance).toBeGreaterThan(0); expect(fs.camera!.lens?.motionBlur).toBeUndefined(); }
    for (let i = 0; i < s.scenes.length; i++) if (i !== mi) { const c = frameOf(s, i, 0).camera; expect(c?.lens).toBeUndefined(); }
  });
  it('rackFocus는 프레임마다 초점 깊이를 바꾼다 (앞 → 뒤); 같은 프레임은 늘 같은 값', () => {
    const cam0 = frameOf(s0, mi, 0).camera!; const { front, back } = frontBackPoints(cam0, B);
    const s = withLensOn(s0, mi, rackFocus(front, back, sc0.durationFrames));
    const d = (f: number) => frameOf(s, mi, f).camera!.lens!.dof!.focusDistance;
    expect(d(0)).not.toBe(d(sc0.durationFrames - 1)); expect(d(10)).toBe(d(10));
  });
  it('빠르게 도는 장면에서만 camera.lens.motionBlur가 켜진다 (느린 장면은 아예 없다)', () => {
    const turnDeg = 720;
    const mk = (turn: number) => { const r = updateScene(s0, sc0.id, { lens: { motionBlur: 1 }, cameraTrack: { ...sc0.cameraTrack, preset: 'orbit', keyframes: [], options: { ...sc0.cameraTrack.options, turnDeg: turn } } }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
    const slow = mk(20), fast = mk(turnDeg);
    const blurFrames = (s: ProjectSnapshot) => Array.from({ length: sc0.durationFrames }, (_, f) => frameOf(s, mi, f).camera!.lens?.motionBlur).filter(Boolean).length;
    expect(blurFrames(slow)).toBe(0); expect(blurFrames(fast)).toBeGreaterThan(0);
    expect(frameOf(fast, mi, 0).camera!.lens?.motionBlur).toBeUndefined(); // 장면 첫 프레임은 앞 프레임이 없다
  });
  it('sceneFrameView: lens가 없으면 키 자체가 없고, 있으면 설정의 반경 · 표본 수를 채워 준다', () => {
    const off = sceneFrameView(frameOf(s0, mi, 3)); expect(off && 'lens' in off).toBe(false);
    const on = sceneFrameView(frameOf(withLensOn(s0, mi, withMotionBlur(dofClose(), 1)), mi, 3))!;
    expect(on.lens?.dof).toMatchObject({ aperture: LENS_CONFIG.dof.defaultAperture, maxRadiusFrac: LENS_CONFIG.dof.maxRadiusFrac, taps: LENS_CONFIG.dof.taps });
    expect(viewerLensOf(undefined)).toBeUndefined(); expect(viewerLensOf({})).toBeUndefined();
  });
});

describe('저장 · 검증 · 길이 바꾸기', () => {
  const s0 = build(); const mi = modelIndex(s0); const sc0 = scene(s0, mi);
  it('렌즈가 있는 프로젝트는 JSON 왕복 · 검증을 통과하고, 옛 프로젝트(필드 없음)도 통과한다', () => {
    expect(valid(s0)).toEqual([]);
    const s = withLensOn(s0, mi, withMotionBlur(rackFocus([0, 0, 50], 'target', sc0.durationFrames), 0.7)); expect(valid(s)).toEqual([]);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('잘못된 값을 잡는다: 조리개 · 블러 범위, 키 순서 · 중복 · 장면 밖 · 모양, 키 개수', () => {
    const bad = (lens: unknown) => valid(withLensOn(s0, mi, lens as SceneLens)).map((i) => `${i.path}`).filter((p) => p.includes('lens'));
    expect(bad({ dof: { aperture: 2, focus: [] } })).toContain(`scenes[${mi}].lens.dof.aperture`);
    expect(bad({ motionBlur: -1 })).toContain(`scenes[${mi}].lens.motionBlur`);
    expect(bad({ dof: { aperture: 0.5, focus: [{ frame: 5, at: 'target' }, { frame: 5, at: 'target' }] } }).length).toBeGreaterThan(0);
    expect(bad({ dof: { aperture: 0.5, focus: [{ frame: 9, at: 'target' }, { frame: 3, at: 'target' }] } }).length).toBeGreaterThan(0);
    expect(bad({ dof: { aperture: 0.5, focus: [{ frame: sc0.durationFrames, at: 'target' }] } }).length).toBeGreaterThan(0);
    expect(bad({ dof: { aperture: 0.5, focus: [{ frame: 0, at: [1, 2] }] } }).length).toBeGreaterThan(0);
    expect(bad({ dof: { aperture: 0.5, focus: Array.from({ length: LENS_CONFIG.maxFocusKeys + 1 }, (_, i) => ({ frame: i, at: 'target' })) } }).length).toBeGreaterThan(0);
    expect(bad('x').length).toBeGreaterThan(0);
  });
  it('장면 길이를 바꾸면 초점 키가 같이 옮겨진다 (끝은 끝에), fps를 바꿔도 같은 비율', () => {
    const s = withLensOn(s0, mi, rackFocus([0, 0, 50], [0, 0, -50], sc0.durationFrames)); const id = sc0.id;
    const r = setSceneDuration(s, id, sc0.durationFrames * 2); if (!r.ok) throw new Error(r.reason);
    const k = r.snapshot.scenes.find((x) => x.id === id)!.lens!.dof!.focus; expect(k[0]!.frame).toBe(0); expect(k[1]!.frame).toBe(sc0.durationFrames * 2 - 1);
    const r2 = remapFps(s, s.fps === 30 ? 60 : 30); const k2 = r2.snapshot.scenes.find((x) => x.id === id)!.lens!.dof!.focus; expect(k2[1]!.frame).toBeGreaterThan(k2[0]!.frame);
    expect(valid(r.snapshot)).toEqual([]);
  });
});
