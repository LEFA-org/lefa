// Quick "Camera path" (편집기 D9 · ED13~ED17 — media-scene/camera-path · camera-path-edit): 컷마다 From(방향 · 높이) · To(모델 전체 · 디테일)를 얹는다 (순수, DB 없음).
// 설정이 없으면 예전과 100% 같은지 · 첫 프레임 카메라가 실제로 그쪽에서 시작하는지 · 꺼진 칸 · 모델 바꾸기 · 템플릿 바꾸기 규칙 · Fine-tune 키프레임이 이기는지
import { describe, expect, it } from 'vitest';
import { CAMERA_PATH_CONFIG, DIRECTOR_CONFIG } from '../src/lib/media-direction-config';
import {
  MEDIA_TEMPLATES, applyTemplate, boxInView, buildProjectFromTemplate, cameraAt, cameraCuts, cameraPathOf, cameraPathProblem, carryCameraPaths, describeTemplateSwitch,
  aimsAtDetail, detailSlots, evaluate, materializeCamera, modelFacts, modelInfoOf, resetCameraPath, sceneCameraKeys, setCameraPath, setFrontYaw, setSpotOn, sortedScenes,
  steeredScene, steerTrack, swapModel, swapSpot, validateSnapshot, type Bounds, type CameraPose, type Keyframe, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import { isFullModelShot } from '../src/lib/media-scene/quality';
import { applyStyle } from '../src/lib/media-scene/style';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** media-director.test.ts와 같은 합성 모델: 몸통 · 위쪽 안테나(2) · 왼쪽 앞 바퀴(3) · 안 보이는 엔진(4) · 오른쪽 뒤 손잡이(5) */
function synthetic(): ModelInfo {
  const list: ModelInstanceInfo[] = []; const vis: Record<string, number> = {};
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number], v: number) => {
    for (let i = 0; i < n; i++) { const id = String(list.length); list.push({ id, submodel: sub, color, part: 0, step, transform: at(...p(i)) }); vis[id] = v; }
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20], 0.5);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0], 0.95);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3], 0.85);
  add(5, 4, 14, 4, (i) => [0, 40, i * 3], 0);
  add(4, 5, 71, 2, (i) => [90, 70, -55 + i * 3], 0.8);
  return modelInfoOf({ min: [-100, 0, -60], max: [100, 180, 70] }, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }],
    submodels: [{ id: 0, name: 'Rover.ldr' }, { id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 4, name: 'Rover - engine' }, { id: 5, name: 'Rover - handle' }],
    visibility: vis,
  });
}
const model = synthetic(); const facts = modelFacts(model)!; const B = model.bounds;
const hero = () => buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, model, title: 'Rover', creator: 'mira' }).snapshot;
const ctx = { models: { model } };
/** 그 장면 첫 프레임의 카메라 */
const firstPose = (s: ProjectSnapshot, sceneId: string): CameraPose => { const sc = s.scenes.find((x) => x.id === sceneId)!; const c = evaluate(s, sc.startFrame, ctx)?.camera; if (!c) throw new Error("no camera"); return { position: c.position, target: c.target, fov: c.fov }; };
/** 바라보는 점에서 카메라 쪽의 방위각 · 고도 (도) */
const angles = (p: CameraPose) => {
  const d = [0, 1, 2].map((k) => p.position[k]! - p.target[k]!); const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  return { az: (Math.atan2(d[0]!, d[2]!) * 180) / Math.PI, el: (Math.asin(d[1]! / l) * 180) / Math.PI };
};
const cut = (s: ProjectSnapshot, i: number) => sortedScenes(s.scenes)[i]!;
const spotKey = (s: ProjectSnapshot, spot: number) => detailSlots(s).find((x) => x.spot === spot)!.chosen!.targetIds.join(',');

describe('camera path: Auto is unchanged', () => {
  it('without a path every scene evaluates exactly as before, and set → reset gives the same snapshot back', () => {
    const s = hero();
    for (const sc of s.scenes) expect(steeredScene(s, sc, B).scene).toBe(sc);
    const first = cut(s, 0);
    const set = must(setCameraPath(s, first.id, { from: { side: 'right', height: 'above' }, to: { kind: 'model' } }, facts));
    expect(set).not.toBe(s);
    const back = must(resetCameraPath(set, first.id));
    expect(JSON.stringify(back)).toBe(JSON.stringify(s));
    for (const sc of s.scenes) expect(sceneCameraKeys(back, back.scenes.find((x) => x.id === sc.id)!, B)).toEqual(sceneCameraKeys(s, sc, B));
    // 같은 값이면 같은 스냅샷 · 둘 다 Auto면 경로가 없다
    expect(setCameraPath(set, first.id, { from: { side: 'right', height: 'above' } }, facts)).toEqual({ ok: true, snapshot: set });
    expect(cameraPathOf(s, first.id, { bounds: B })!.state).toBe('auto');
    expect(must(setCameraPath(set, first.id, { from: null, to: null }, facts)).scenes.find((x) => x.id === first.id)!.cameraTrack.options.path).toBeUndefined();
  });

  it('lists the model cuts with their scene numbers and marks the ones you steered', () => {
    const s = hero();
    const set = must(setCameraPath(s, cut(s, 2).id, { from: { side: 'left', height: 'level' } }, facts));
    const cuts = cameraCuts(set);
    expect(cuts.map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(cuts.filter((c) => c.set).map((c) => c.n)).toEqual([3]);
  });

  it('validates the stored path (optional field — schema version unchanged)', () => {
    const s = hero(); const id = cut(s, 0).id;
    const set = must(setCameraPath(s, id, { from: { side: 'back', height: 'below' }, to: { kind: 'spot', key: spotKey(s, 0) } }, facts));
    const v = validateSnapshot(JSON.parse(JSON.stringify(set)));
    expect(v.ok).toBe(true);
    expect(set.schemaVersion).toBe(2);
    const bad = (path: unknown) => { const x = JSON.parse(JSON.stringify(set)); x.scenes.find((y: { id: string }) => y.id === id).cameraTrack.options.path = path; return validateSnapshot(x).ok; };
    expect(bad({ from: null, to: null })).toBe(false);
    expect(bad({ from: { side: 'up', height: 'above' }, to: null })).toBe(false);
    expect(bad({ from: null, to: { kind: 'spot', name: 'x', focus: { targetIds: [], box: B, yawDeg: null }, elevationDeg: 10 } })).toBe(false);
    expect(bad({ from: null, to: { kind: 'spot', name: 'x', focus: { targetIds: ['submodel:2'], box: B, yawDeg: null }, elevationDeg: 120 } })).toBe(false);
    expect(bad({ from: { side: 'left', height: 'level' }, to: { kind: 'model' } })).toBe(true);
  });
});

describe('camera path: From and To move the real camera', () => {
  it('From = right, above: the first frame starts from the right of the front at the Above height; the front side turns it', () => {
    const s = hero(); const id = cut(s, 0).id;
    const before = angles(firstPose(s, id));
    const set = must(setCameraPath(s, id, { from: { side: 'right', height: 'above' } }, facts));
    const after = angles(firstPose(set, id));
    expect(after.az).toBeCloseTo(CAMERA_PATH_CONFIG.sideDeg.right, 0);
    expect(after.el).toBeCloseTo(CAMERA_PATH_CONFIG.heightDeg.above, 0);
    expect(Math.abs(after.az - before.az)).toBeGreaterThan(20);
    // 정면을 바꾸면 "오른쪽"도 같이 돈다
    const turned = must(setFrontYaw(set, 90));
    expect(angles(firstPose(turned, id)).az).toBeCloseTo(180, 0);
    const v = cameraPathOf(set, id, { bounds: B })!;
    expect(v.state).toBe('set'); expect(v.map.startDeg).toBeCloseTo(90, 0);
  });

  it('From on a detail (focus) cut starts the small sweep at that side', () => {
    const s = hero(); const sc = cut(s, 2);
    expect(sc.cameraTrack.preset).toBe('focus');
    const set = must(setCameraPath(s, sc.id, { from: { side: 'left', height: 'above' } }, facts));
    const v = cameraPathOf(set, sc.id, { bounds: B })!;
    expect(v.state).toBe('set');
    expect(angles(firstPose(set, sc.id)).az).toBeCloseTo(-90, 0);
    expect(v.map.startDeg).toBeCloseTo(-90, 0);
  });

  it('To = a detail spot on a whole-model cut turns it into a close-up of that group; To = whole model on a detail cut frames the whole model', () => {
    const s = hero(); const c1 = cut(s, 0); const key = spotKey(s, 1);
    const set = must(setCameraPath(s, c1.id, { to: { kind: 'spot', key } }, facts));
    const steered = steeredScene(set, set.scenes.find((x) => x.id === c1.id)!, B);
    expect(steered.problem).toBeNull();
    expect(steered.scene.cameraTrack.preset).toBe('focus');
    expect(steered.scene.cameraTrack.options.focus!.targetIds.join(',')).toBe(key);
    expect(isFullModelShot(set.scenes.find((x) => x.id === c1.id)!)).toBe(false);
    const fb = steered.scene.cameraTrack.options.focus!.box;
    const keys = sceneCameraKeys(set, set.scenes.find((x) => x.id === c1.id)!, B);
    for (const f of [0, Math.floor(c1.durationFrames / 2), c1.durationFrames - 1]) expect(boxInView(cameraAt(keys, f)!, fb, set.aspect).inView).toBe(true);
    // 디테일 컷 → 모델 전체
    const d = cut(s, 2);
    const whole = must(setCameraPath(s, d.id, { to: { kind: 'model' } }, facts));
    const w = steeredScene(whole, whole.scenes.find((x) => x.id === d.id)!, B);
    expect(w.problem).toBeNull(); expect(w.scene.cameraTrack.preset).toBe('orbit'); expect(w.scene.cameraTrack.options.focus).toBeUndefined();
    const wk = sceneCameraKeys(whole, whole.scenes.find((x) => x.id === d.id)!, B);
    for (let f = 0; f < d.durationFrames; f += 6) expect(boxInView(cameraAt(wk, f)!, B, whole.aspect).inView).toBe(true);
    expect(cameraPathOf(whole, d.id, { bounds: B })!.suggested.to.kind).toBe('spot');
  });

  it('a turned-off end spot is an error: the cut runs on Auto until the spot is on again', () => {
    const s = hero(); const c1 = cut(s, 0);
    const set = must(setCameraPath(s, c1.id, { from: { side: 'right', height: 'above' }, to: { kind: 'spot', key: spotKey(s, 1) } }, facts));
    const off = must(setSpotOn(set, 1, false, facts));
    const v = cameraPathOf(off, c1.id, { bounds: B })!;
    expect(v.state).toBe('error'); expect(v.problem).toBe('spot-off');
    // Auto 그대로 — 경로 없는 같은 스냅샷과 같은 카메라
    const plain = must(setSpotOn(s, 1, false, facts));
    expect(firstPose(off, c1.id)).toEqual(firstPose(plain, c1.id));
    const on = must(setSpotOn(off, 1, true, facts));
    expect(cameraPathOf(on, c1.id, { bounds: B })!.state).toBe('set');
    // 품질 점검: 끝 칸이 켜져 있으면 디테일 컷, 꺼져 Auto로 돌면 모델 전체 컷으로 본다 ("모델이 화면 밖" 점검을 건너뛰지 않는다)
    const sc = (x: ProjectSnapshot) => x.scenes.find((y) => y.id === c1.id)!;
    expect(isFullModelShot(sc(on), on, B)).toBe(false); expect(aimsAtDetail(sc(on), on)).toBe(true);
    expect(isFullModelShot(sc(off), off, B)).toBe(true); expect(aimsAtDetail(sc(off), off)).toBe(false);
    expect(isFullModelShot(sc(off), off)).toBe(true); // 모델 상자 없이도 칸 상태는 본다
  });

  it('swapping the spot or a model version without that group makes the end "gone" (Auto meanwhile); the path survives the swap', () => {
    const s = hero(); const c1 = cut(s, 0); const key = spotKey(s, 0);
    const set = must(setCameraPath(s, c1.id, { to: { kind: 'spot', key } }, facts));
    const other = facts.groups.find((g) => g.key !== key && g.key !== spotKey(s, 1))!;
    const swapped = must(swapSpot(set, 0, other.key, facts));
    expect(cameraPathOf(swapped, c1.id, { bounds: B })!.problem).toBe('spot-gone');
    // 디테일 컷 자신에 둔 경로도 바꾸기 뒤에 남는다
    const d = cut(s, 2);
    const own = must(setCameraPath(s, d.id, { from: { side: 'front', height: 'above' } }, facts));
    expect(must(swapSpot(own, 0, other.key, facts)).scenes.find((x) => x.id === d.id)!.cameraTrack.options.path?.from).toEqual({ side: 'front', height: 'above' });
    // 모델 버전: 그 서브모델이 없는 새 모델
    const dead = key.split(',').map((x) => Number(x.slice(9)));
    const to = { bounds: B, instances: model.instances.filter((i) => !dead.includes(i.submodel ?? -1)).map((i) => ({ id: i.id, step: i.step ?? null, submodel: i.submodel ?? null })) };
    const r = swapModel(set, 'model', 'model-v2', { bounds: B, instances: model.instances.map((i) => ({ id: i.id, step: i.step ?? null, submodel: i.submodel ?? null })) }, to);
    const sc = r.snapshot.scenes.find((x) => x.id === c1.id)!;
    expect(sc.cameraTrack.options.path?.to).toMatchObject({ kind: 'spot', gone: true });
    expect(steerTrack(r.snapshot, sc).problem).toBe('spot-gone');
    // 모델 교체 확인 목록: 끊기는 카메라 경로
    expect(r.report.cameraPaths).toEqual([{ sceneId: c1.id, name: c1.name }]);
    expect(swapModel(s, 'model', 'model-v2', null, to).report.cameraPaths).toEqual([]);
    expect(validateSnapshot(JSON.parse(JSON.stringify(r.snapshot))).ok).toBe(true);
  });

  it('flags a path whose camera goes into the model or whose subject leaves the safe zone', () => {
    const s = hero(); const sc = cut(s, 0);
    const kf = (position: [number, number, number], target: [number, number, number]): Keyframe[] => [{ targetId: 'camera', property: 'pose', frame: 0, value: { position, target, fov: 35 }, easing: 'linear' }];
    expect(cameraPathProblem(s, sc, kf([0, 90, 0], [0, 90, -10]), B, null)).toBe('inside-model');
    expect(cameraPathProblem(s, sc, kf([0, 90, 900], [900, 90, 900]), B, null)).toBe('off-frame');
    expect(cameraPathProblem(s, sc, kf([0, 90, 900], [0, 90, 0]), B, B)).toBe('off-frame'); // 안전영역보다 크게
    expect(cameraPathProblem(s, sc, kf([0, 90, 3000], [0, 90, 0]), B, B)).toBeNull();
  });

  it('style keeps your path and your height; Fine-tune keyframes win over it', () => {
    const s = hero(); const id = cut(s, 0).id;
    const set = must(setCameraPath(s, id, { from: { side: 'right', height: 'level' } }, facts));
    const styled = must(applyStyle(set, 'premium-product'));
    expect(styled.scenes.find((x) => x.id === id)!.cameraTrack.options.path).toEqual(set.scenes.find((x) => x.id === id)!.cameraTrack.options.path);
    expect(angles(firstPose(styled, id)).el).toBeCloseTo(CAMERA_PATH_CONFIG.heightDeg.level, 0);
    // 굳히면 지금 보이는 경로가 키프레임이 된다 — 그 뒤로는 키프레임이 이긴다
    const frozen = must(materializeCamera(set, id, B));
    expect(firstPose(frozen, id)).toEqual(firstPose(set, id));
    expect(cameraPathOf(frozen, id, { bounds: B })!.state).toBe('keyframes');
  });
});

describe('camera path: template switch rule', () => {
  it('a different cut structure sends every path back to Auto and says so', () => {
    const s = hero();
    const set = must(setCameraPath(s, cut(s, 0).id, { from: { side: 'right', height: 'above' } }, facts));
    const r = applyTemplate(set, 'hero-reveal', 'keep-content', { model, tour: { closeUps: 3, closeFirst: true } }); // 컷 구조가 다른 투어 (예전 Detail Shorts 자리)
    expect(r.snapshot.scenes.every((x) => !x.cameraTrack.options.path)).toBe(true);
    expect(r.reset).toContain('camera-path');
    expect(describeTemplateSwitch(r).changed).toContain('your camera paths (back to Auto)');
    // 빈 모습으로 돌아가도 알린다
    expect(previewTemplateSwitch(set, 'blank').reset).toContain('camera-path');
    expect(previewTemplateSwitch(s, 'blank').reset).not.toContain('camera-path');
    // 경로가 없으면 요약은 예전 그대로
    expect(applyTemplate(s, 'hero-reveal', 'keep-content', { model, tour: { closeUps: 3, closeFirst: true } }).reset).not.toContain('camera-path');
  });

  it('the same cut structure keeps each path on the same cut', () => {
    // 실제 단계가 있는 모델: 쇼케이스 · 설명서 홍보가 같은 컷 구조 (모델 장면 셋 — 템플릿 통합 A로 Satisfying Build가 없어졌다)
    const shape = (slug: string) => sortedScenes(buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, hasBuildSteps: true, model }).snapshot.scenes).map((x) => (x.kind === 'model' ? x.cameraTrack.preset === 'focus' : null)).join();
    const pairs = MEDIA_TEMPLATES.flatMap((a) => MEDIA_TEMPLATES.filter((b) => b.slug !== a.slug && shape(a.slug) === shape(b.slug)).map((b) => [a.slug, b.slug] as const));
    expect(pairs.length).toBeGreaterThan(0);
    const [from, to] = pairs[0]!;
    const s = buildProjectFromTemplate(from, { aspect: '9:16', hasModel: true, hasBuildSteps: true, model }).snapshot;
    const c = sortedScenes(s.scenes).find((x) => x.kind === 'model')!;
    const set = must(setCameraPath(s, c.id, { from: { side: 'back', height: 'above' } }, facts));
    const r = applyTemplate(set, to, 'keep-content', { model, hasBuildSteps: true });
    const n = sortedScenes(r.snapshot.scenes).find((x) => x.kind === 'model')!;
    expect(n.cameraTrack.options.path).toEqual({ from: { side: 'back', height: 'above' }, to: null });
    expect(r.kept).toContain('camera-path');
    expect(describeTemplateSwitch(r).kept).toContain('your camera paths');
    // 순수 함수: 경로가 없으면 같은 것
    expect(carryCameraPaths(s, r.snapshot).snapshot).toBe(r.snapshot);
  });
});

describe('camera path: focus height', () => {
  it('a detail end keeps the camera outside the model box (the same lift as detail cuts)', () => {
    const s = hero(); const c1 = cut(s, 0);
    for (const g of facts.groups) {
      const set = setCameraPath(s, c1.id, { to: { kind: 'spot', key: g.key } }, facts); if (!set.ok) continue;
      const to = set.snapshot.scenes.find((x) => x.id === c1.id)!.cameraTrack.options.path!.to!;
      expect(to.kind).toBe('spot');
      if (to.kind === 'spot') expect(to.elevationDeg).toBeGreaterThanOrEqual(DIRECTOR_CONFIG.focus.elevationDeg);
    }
  });
});
