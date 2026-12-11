// Quick "Camera" 시점 (편집기 D10 · CAM01~07 — media-scene/camera-view · camera-view-edit · evaluate steeredScene): 순수, DB 없음.
// 방향 각 · 높이 ↔ 방위각 · 고도, 크기(가로 점유율) · Fill the frame(키 큰 모델은 세로가 먼저) · 크기 단추 · 작아 보임 안내, 자동 저장 · 되돌리기,
// Fine-tune 키프레임 잠금 · Use Quick camera, 디테일 · Needs a look, 저장 모양(선택 필드 — 판 그대로), 모델 바꾸기, 키 큰 모델의 Auto 구도
import { describe, expect, it } from 'vitest';
import { CAMERA_PATH_CONFIG, CAMERA_VIEW_CONFIG } from '../src/lib/media-direction-config';
import {
  aimsAtDetail, buildProjectFromTemplate, editingFrame, updateScene, problemSide, cameraAt, cameraCutState, editPoseAt, setCameraPath, viewPoseOf, cameraFraming, commit, createHistory, detailSlots, evaluate, materializeCamera, modelFacts, modelInfoOf, occupancy,
  pickViewDetail, poseAngles, projectBox, readView, resetCameraPath, safeZoneRect, sceneCameraKeys, setCameraView, setFrontYaw, setSpotOn, sideAt, sizeChoiceOf, sortedScenes,
  steeredScene, swapModel, undo, useQuickCamera, validateSnapshot, viewKeyframes, viewNow, viewPose, viewSizeFor, withSilhouette,
  type Bounds, type CameraPose, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { isFullModelShot } from '../src/lib/media-scene/quality';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** 부품을 상자 안에 고르게 놓은 합성 모델 (w × h × d mm, 바닥 y = 0). 서브모델 넷 · 단계 여덟 */
function boxModel(w: number, h: number, d: number): ModelInfo {
  const list: ModelInstanceInfo[] = []; const vis: Record<string, number> = {};
  for (let i = 0; i < 420; i++) {
    const u = (i % 7) / 6, v = Math.floor(i / 7) / 59, q = (i % 5) / 4;
    list.push({ id: String(i), submodel: 1 + (i % 4), color: i % 3 ? 71 : 4, part: 0, step: 1 + Math.floor(i / 55), transform: at(-w / 2 + u * w, v * h, -d / 2 + q * d) });
    vis[String(i)] = 0.3 + (i % 10) / 15;
  }
  const b = withSilhouette({ min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] }, list);
  return modelInfoOf(b, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }],
    submodels: [0, 1, 2, 3, 4].map((id) => ({ id, name: id ? `Robot - part${id}` : 'Robot.ldr' })), visibility: vis,
  });
}
const wide = boxModel(260, 180, 220);
/** Voltron처럼 키 큰 모델 (가로 : 세로 ≈ 0.4) */
const tall = boxModel(200, 480, 150);
const build = (m: ModelInfo, slug: 'hero-reveal' | 'satisfying-build' = 'hero-reveal') =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, model: m, title: 'Robot', creator: 'mira', partCount: m.instances.length, hasBuildSteps: true }).snapshot;
const ctxOf = (m: ModelInfo) => ({ models: { model: m } });
const cut = (s: ProjectSnapshot, i: number) => sortedScenes(s.scenes).filter((x) => x.kind === 'model')[i]!;
const poseAt = (s: ProjectSnapshot, m: ModelInfo, frame: number): CameraPose => { const c = evaluate(s, frame, ctxOf(m))!.camera!; return { position: c.position, target: c.target, fov: c.fov }; };
const first = (s: ProjectSnapshot, m: ModelInfo, id: string) => poseAt(s, m, s.scenes.find((x) => x.id === id)!.startFrame);
const lastOf = (s: ProjectSnapshot, m: ModelInfo, id: string) => { const sc = s.scenes.find((x) => x.id === id)!; return poseAt(s, m, sc.startFrame + sc.durationFrames - 1); };
const near = (a: CameraPose, b: CameraPose, tol: number) => a.position.every((v, k) => Math.abs(v - b.position[k]!) < tol) && a.target.every((v, k) => Math.abs(v - b.target[k]!) < tol);

describe('camera view: Auto stays the default', () => {
  it('a cut with no view evaluates exactly as before; editing then resetting both views gives the same snapshot and the same camera', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    for (const sc of s.scenes) expect(steeredScene(s, sc, B).scene).toBe(sc);
    const set = must(setCameraView(s, id, 'start', { angleDeg: 60 }, B));
    expect(cameraCutState(set, id, B)!.state).toBe('custom');
    const back = must(setCameraView(set, id, 'start', null, B));
    expect(JSON.stringify(back)).toBe(JSON.stringify(s));
    expect(sceneCameraKeys(back, back.scenes.find((x) => x.id === id)!, B)).toEqual(sceneCameraKeys(s, cut(s, 0), B));
    expect(cameraCutState(s, id, B)!.state).toBe('auto');
  });

  it('starting an edit from Auto keeps the picture: the seeded view rebuilds the Auto start pose', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const seeded = viewNow(s, id, 'start', B)!;
    const set = must(setCameraView(s, id, 'start', {}, B));
    expect(set.scenes.find((x) => x.id === id)!.cameraTrack.options.path!.start).toBeTruthy();
    const a = first(s, wide, id), b = first(set, wide, id);
    const dist = Math.hypot(...[0, 1, 2].map((k) => a.position[k]! - a.target[k]!));
    expect(near(a, b, dist * 0.02)).toBe(true);
    // 끝은 Auto 그대로
    expect(near(lastOf(s, wide, id), lastOf(set, wide, id), dist * 0.02)).toBe(true);
    expect(seeded.size).toBeGreaterThan(0.3);
  });
});

describe('camera view: angle · height · size', () => {
  it('Angle is measured from the front (right = +) and Height is the camera elevation; turning the front turns the view', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const set = must(setCameraView(s, id, 'start', { angleDeg: 90, heightDeg: 20 }, B));
    const p = poseAngles(first(set, wide, id));
    expect(p.az).toBeCloseTo(90, 0); expect(p.el).toBeCloseTo(20, 0);
    const turned = must(setFrontYaw(set, 30));
    expect(poseAngles(first(turned, wide, id)).az).toBeCloseTo(120, 0);
    const left = must(setCameraView(s, id, 'start', { angleDeg: -40, heightDeg: 20 }, B));
    expect(poseAngles(first(left, wide, id)).az).toBeCloseTo(-40, 0);
    // 읽기는 같은 값
    const st = cameraCutState(left, id, B)!;
    expect(st.start.angleDeg).toBeCloseTo(-40, 5); expect(st.start.heightDeg).toBeCloseTo(20, 5); expect(st.start.custom).toBe(true); expect(st.end.custom).toBe(false);
  });

  it('Size is the share of the frame width the model fills (what the preview shows)', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    for (const size of [0.5, 0.7, 0.9]) {
      const set = must(setCameraView(s, id, 'start', { angleDeg: 30, heightDeg: 15, size }, B));
      const o = occupancy(first(set, wide, id), B, '9:16')!;
      expect(o.w).toBeCloseTo(size, 2);
      expect(cameraCutState(set, id, B)!.start.fillW).toBeCloseTo(size, 2);
    }
  });

  it('readView and viewPose agree (pose → view → pose)', () => {
    const B = wide.bounds; const region = safeZoneRect('9:16');
    const v = { angleDeg: -55, heightDeg: 25, size: 0.62, pan: [0.05, -0.04] as [number, number] };
    const p = viewPose(v, B, '9:16', 10, 35, region);
    const r = readView(p, B, '9:16', 10, region);
    expect(r.angleDeg).toBeCloseTo(-55, 0); expect(r.heightDeg).toBeCloseTo(25, 0); expect(r.size).toBeCloseTo(0.62, 2);
    expect(r.pan![0]).toBeCloseTo(0.05, 2); expect(r.pan![1]).toBeCloseTo(-0.04, 2);
  });

  it('keeps the model inside the frame when it fits, even with a big pan', () => {
    const B = wide.bounds; const p = viewPose({ angleDeg: 0, heightDeg: 10, size: 0.8, pan: [0.35, 0] }, B, '9:16', 0, 35, safeZoneRect('9:16'));
    const b = projectBox(p, B, '9:16')!;
    expect(b.x + b.w).toBeLessThanOrEqual(0.981); expect(b.x).toBeGreaterThanOrEqual(0.019);
  });
});

describe('camera view: Model size in frame and Fill the frame', () => {
  it('Fill the frame: a tall model stops at the height limit, a wide one at the width limit', () => {
    const F = CAMERA_VIEW_CONFIG.fillFrame;
    const t = build(tall); const tid = cut(t, 0).id;
    const tf = must(setCameraView(t, tid, 'start', { size: viewSizeFor(t, tid, 'start', 'fill', tall.bounds) }, tall.bounds));
    const to = occupancy(first(tf, tall, tid), tall.bounds, '9:16')!;
    expect(to.h).toBeCloseTo(F.height, 1); expect(to.w).toBeLessThan(F.width);
    const w = build(wide); const wid = cut(w, 0).id;
    const wf = must(setCameraView(w, wid, 'start', { size: viewSizeFor(w, wid, 'start', 'fill', wide.bounds) }, wide.bounds));
    const wo = occupancy(first(wf, wide, wid), wide.bounds, '9:16')!;
    expect(wo.w).toBeCloseTo(F.width, 1); expect(wo.h).toBeLessThan(F.height);
  });

  it('Small · Medium · Large are 50 · 70 · 90% of the width, but never past Fill the frame (a tall model)', () => {
    const w = build(wide); const wid = cut(w, 0).id;
    expect(viewSizeFor(w, wid, 'start', 'medium', wide.bounds)).toBe(CAMERA_VIEW_CONFIG.sizes.medium);
    expect(viewSizeFor(w, wid, 'start', 'small', wide.bounds)).toBe(CAMERA_VIEW_CONFIG.sizes.small);
    const t = build(tall); const tid = cut(t, 0).id;
    const fill = viewSizeFor(t, tid, 'start', 'fill', tall.bounds);
    expect(viewSizeFor(t, tid, 'start', 'large', tall.bounds)).toBe(fill);
    expect(fill).toBeLessThan(CAMERA_VIEW_CONFIG.sizes.large);
    expect(sizeChoiceOf(0.7)).toBe('medium'); expect(sizeChoiceOf(0.81)).toBeNull();
  });

  it('“Model looks small?” shows when width and height are both under the hint, and Fill the frame clears it', () => {
    const t = build(tall); const B = tall.bounds; const id = cut(t, 0).id;
    const small = must(setCameraView(t, id, 'start', { size: 0.25 }, B));
    const st = cameraCutState(small, id, B)!;
    expect(st.start.fillW).toBeLessThan(CAMERA_VIEW_CONFIG.smallHint); expect(st.start.fillH).toBeLessThan(CAMERA_VIEW_CONFIG.smallHint);
    expect(st.small).toBe(true);
    const big = must(setCameraView(small, id, 'start', { size: viewSizeFor(small, id, 'start', 'fill', B) }, B));
    expect(cameraCutState(big, id, B)!.small).toBe(false);
  });

  it('Fit model returns to the size Auto would use at this angle', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const auto = cameraCutState(s, id, B)!.start;
    expect(viewSizeFor(s, id, 'start', 'fit', B)).toBeCloseTo(auto.fillW, 1);
  });
});

describe('camera view: the move between start and end', () => {
  it('orbits from the start view to the end view (azimuth, height and size change together), ends exactly on both', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const set = must(setCameraView(must(setCameraView(s, id, 'start', { angleDeg: -60, heightDeg: 10, size: 0.5 }, B)), id, 'end', { angleDeg: 40, heightDeg: 30, size: 0.8 }, B));
    const a = poseAngles(first(set, wide, id)), b = poseAngles(lastOf(set, wide, id));
    expect(a.az).toBeCloseTo(-60, 0); expect(b.az).toBeCloseTo(40, 0); expect(a.el).toBeCloseTo(10, 0); expect(b.el).toBeCloseTo(30, 0);
    const sc = set.scenes.find((x) => x.id === id)!;
    const mid = poseAngles(poseAt(set, wide, sc.startFrame + Math.floor(sc.durationFrames / 2)));
    expect(mid.az).toBeGreaterThan(-60); expect(mid.az).toBeLessThan(40);
    expect(isFullModelShot(sc, set, B)).toBe(true);
  });

  it('viewKeyframes: frames go up, 10° steps, the opposite side turns the way Auto turned', () => {
    const p = (az: number): CameraPose => ({ position: [Math.sin((az * Math.PI) / 180) * 500, 100, Math.cos((az * Math.PI) / 180) * 500], target: [0, 50, 0], fov: 35 });
    const ks = viewKeyframes(p(0), p(180), 90, 'ease-in-out', -1);
    expect(ks[0]!.frame).toBe(0); expect(ks[ks.length - 1]!.frame).toBe(89);
    for (let i = 1; i < ks.length; i++) expect(ks[i]!.frame).toBeGreaterThan(ks[i - 1]!.frame);
    expect(ks.length).toBeGreaterThanOrEqual(19);
    expect(poseAngles(cameraAt(ks, 45)!).az).toBeLessThan(0); // 왼쪽(−)으로 돈다
    expect(viewKeyframes(p(0), p(5), 1, 'linear')).toHaveLength(1);
  });

  it('the playhead picks the side: first half = start, second half = end', () => {
    expect(sideAt({ startFrame: 30, durationFrames: 60 }, 30)).toBe('start');
    expect(sideAt({ startFrame: 30, durationFrames: 60 }, 59)).toBe('start');
    expect(sideAt({ startFrame: 30, durationFrames: 60 }, 60)).toBe('end');
  });
});

describe('camera view: autosave and undo', () => {
  it('each drag is one undo step (same coalesce key), Undo puts the Auto camera back', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    let h = createHistory(s);
    const key = `camera-drag:${id}:1`;
    for (const a of [10, 20, 30, 40]) h = commit(h, must(setCameraView(h.present, id, 'start', { angleDeg: a }, B)), { coalesceKey: key });
    expect(h.past).toHaveLength(1);
    expect(cameraCutState(h.present, id, B)!.start.angleDeg).toBe(40);
    h = undo(h);
    expect(h.present).toBe(s);
    expect(cameraCutState(h.present, id, B)!.state).toBe('auto');
  });

  it('Reset to auto (the whole cut) drops both views', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const set = must(setCameraView(must(setCameraView(s, id, 'start', { angleDeg: 10 }, B)), id, 'end', { angleDeg: 50 }, B));
    expect(JSON.stringify(must(resetCameraPath(set, id)))).toBe(JSON.stringify(s));
  });
});

describe('camera view: Fine-tune keyframes win', () => {
  it('a cut with keyframes reads Keyframes, refuses Quick edits, and Use Quick camera gives it back', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const set = must(setCameraView(s, id, 'start', { angleDeg: 70 }, B));
    const frozen = must(materializeCamera(set, id, B));
    expect(frozen.scenes.find((x) => x.id === id)!.cameraTrack.keyframes.length).toBeGreaterThan(0);
    // 굳힌 키프레임은 시점 그대로 (Open in Fine-tune으로 이어서 고친다)
    expect(poseAngles(first(frozen, wide, id)).az).toBeCloseTo(70, 0);
    const st = cameraCutState(frozen, id, B)!;
    expect(st.state).toBe('keyframes'); expect(st.start.custom).toBe(false);
    expect(setCameraView(frozen, id, 'start', { angleDeg: 0 }, B)).toEqual({ ok: false, reason: 'locked' });
    const back = must(useQuickCamera(frozen, id));
    expect(back.scenes.find((x) => x.id === id)!.cameraTrack.keyframes).toEqual([]);
    expect(cameraCutState(back, id, B)!.state).toBe('custom');
  });
});

/** media-director.test.ts와 같은 합성 모델 (디테일 칸이 생긴다): 몸통 · 위쪽 안테나 · 왼쪽 앞 바퀴 · 안 보이는 엔진 · 오른쪽 뒤 손잡이 */
function rover(): ModelInfo {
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

describe('camera view: Zoom to a detail and Needs a look', () => {
  const wide = rover();
  const s = build(wide); const B = wide.bounds; const facts = modelFacts(wide)!;
  const slots = detailSlots(s).filter((x) => x.chosen);

  it('the end view zooms to a detail spot: that group fills the detail size and the cut is no longer a full-model shot', () => {
    expect(slots.length).toBeGreaterThan(0);
    const id = cut(s, 0).id; const key = slots[0]!.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'end', key, facts, B));
    const st = cameraCutState(set, id, B)!;
    expect(st.state).toBe('custom'); expect(st.end.detail?.key).toBe(key);
    const box = set.scenes.find((x) => x.id === id)!.cameraTrack.options.path!.end!.detail!.focus.box;
    const o = occupancy(lastOf(set, wide, id), box, '9:16')!;
    expect(o.w).toBeCloseTo(CAMERA_VIEW_CONFIG.detailSize, 1);
    expect(isFullModelShot(set.scenes.find((x) => x.id === id)!, set, B)).toBe(false);
    // 모델 전체로 돌아가기
    const whole = must(pickViewDetail(set, id, 'end', null, facts, B));
    expect(cameraCutState(whole, id, B)!.end.detail).toBeNull();
  });

  it('the size buttons on a detail view stop before the camera would go inside the model; the read-out names the spot', () => {
    const id = cut(s, 0).id; const key = slots[0]!.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'end', key, facts, B));
    for (const which of ['large', 'fill'] as const) {
      const big = must(setCameraView(set, id, 'end', { size: viewSizeFor(set, id, 'end', which, B) }, B));
      const st = cameraCutState(big, id, B)!;
      expect(st.end.inside).toBe(false); expect(st.problem).toBeNull();
    }
    const d = cameraCutState(set, id, B)!.end.detail!;
    expect(d.spot).toBe(slots[0]!.spot);
  });

  it('turning that spot off makes the cut “Needs a look” and it runs on Auto until fixed', () => {
    const id = cut(s, 0).id; const slot = slots[0]!; const key = slot.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'end', key, facts, B));
    const off = must(setSpotOn(set, slot.spot, false, facts));
    const st = cameraCutState(off, id, B)!;
    expect(st.state).toBe('error'); expect(st.problem).toBe('spot-off');
    const sc = off.scenes.find((x) => x.id === id)!;
    expect(steeredScene(off, sc, B).scene).toBe(sc);
  });

  it('a detail view so close the camera is inside the model is “Needs a look” (inside-model) and the cut uses Auto', () => {
    const id = cut(s, 0).id; const key = slots[0]!.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'end', key, facts, B));
    const close = must(setCameraView(set, id, 'end', { size: CAMERA_VIEW_CONFIG.size.max, heightDeg: 0 }, B));
    const st = cameraCutState(close, id, B)!;
    expect(st.end.inside).toBe(true);
    expect(st.state).toBe('error'); expect(st.problem).toBe('inside-model');
    const sc = close.scenes.find((x) => x.id === id)!;
    expect(sceneCameraKeys(close, sc, B)).toEqual(sceneCameraKeys(s, cut(s, 0), B));
  });

  it('swapping to a model version without the detail parts marks the view gone (Needs a look)', () => {
    const id = cut(s, 0).id; const key = slots[0]!.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'end', key, facts, B));
    const dead = new Set(slots[0]!.chosen!.targetIds);
    const smaller = modelInfoOf(wide.bounds, wide.instances.filter((i) => !dead.has(i.id) && !(i.submodel !== undefined && [...dead].includes(`submodel:${i.submodel}`))), {});
    const r = swapModel(set, 'model', 'model2', wide, smaller);
    const end = r.snapshot.scenes.find((x) => x.id === id)!.cameraTrack.options.path!.end!;
    expect(end.detail!.gone).toBe(true);
    expect(r.report.cameraPaths.map((x) => x.sceneId)).toContain(id);
  });
});

describe('camera view: review fixes', () => {
  it('the editing pose is only laid over the preview when paused on that view’s own frame (not while playing, not on another frame or cut)', () => {
    const s = build(wide); const B = wide.bounds; const c1 = cut(s, 0); const c2 = cut(s, 1);
    const set = must(setCameraView(s, c1.id, 'start', { angleDeg: 90 }, B));
    const target = { sceneId: c1.id, side: 'start' as const };
    expect(editPoseAt(set, target, B, c1.startFrame, false)).toEqual(viewPoseOf(set, c1.id, 'start', B));
    expect(editPoseAt(set, target, B, c1.startFrame, true)).toBeNull();
    expect(editPoseAt(set, target, B, c1.startFrame + 5, false)).toBeNull();
    expect(editPoseAt(set, target, B, c2.startFrame, false)).toBeNull();
    expect(editPoseAt(set, { sceneId: c1.id, side: 'end' }, B, c1.startFrame + c1.durationFrames - 1, false)).not.toBeNull();
    expect(editPoseAt(set, null, B, c1.startFrame, false)).toBeNull();
  });

  it('Fit model on a tall model gives the size Auto uses (the stretched model area, not the plain safe zone)', () => {
    const t = build(tall, 'satisfying-build'); const B = tall.bounds; const id = cut(t, 0).id;
    expect(cameraFraming(t, cut(t, 0), B).reference).toBeTruthy();
    const auto = cameraCutState(t, id, B)!.start;
    expect(viewSizeFor(t, id, 'start', 'fit', B)).toBeCloseTo(auto.fillW, 1);
    const fitted = must(setCameraView(t, id, 'start', { angleDeg: auto.angleDeg, size: viewSizeFor(t, id, 'start', 'fit', B), pan: [0, 0] }, B));
    expect(occupancy(first(fitted, tall, id), B, '9:16')!.h).toBeCloseTo(auto.fillH, 1);
  });

  it('Needs a look names the side to fix and the spot to turn on — also for an old To on a detail spot', () => {
    const m = rover(); const s = build(m); const B = m.bounds; const facts = modelFacts(m)!; const id = cut(s, 0).id;
    const slot = detailSlots(s).find((x) => x.chosen)!; const key = slot.chosen!.targetIds.join(',');
    // 예전 To(D9)가 디테일 칸 → 그 칸을 끄면 끝 시점 · 그 칸
    const old = must(setCameraPath(s, id, { to: { kind: 'spot', key } }, facts));
    const off = must(setSpotOn(old, slot.spot, false, facts));
    const st = cameraCutState(off, id, B)!;
    expect(st.problem).toBe('spot-off'); expect(st.errorSide).toBe('end'); expect(st.errorSpot?.key).toBe(key); expect(st.errorSpot?.spot).toBe(slot.spot);
    // 시작 시점 디테일이 모델 안 → 시작 시점
    const v = must(pickViewDetail(s, id, 'start', key, facts, B));
    const close = must(setCameraView(v, id, 'start', { size: CAMERA_VIEW_CONFIG.size.max, heightDeg: 0 }, B));
    const st2 = cameraCutState(close, id, B)!;
    expect(st2.problem).toBe('inside-model'); expect(st2.errorSide).toBe('start'); expect(st2.errorSpot).toBeNull();
    // 그 쪽을 Fit model 하면 풀린다
    const fixed = must(setCameraView(close, id, 'start', { size: viewSizeFor(close, id, 'start', 'fit', B), pan: [0, 0] }, B));
    expect(cameraCutState(fixed, id, B)!.problem).toBeNull();
  });

  it('a start view on a detail makes the cut a detail cut (aimsAtDetail agrees with isFullModelShot)', () => {
    const m = rover(); const s = build(m); const B = m.bounds; const facts = modelFacts(m)!; const id = cut(s, 0).id;
    const key = detailSlots(s).find((x) => x.chosen)!.chosen!.targetIds.join(',');
    const set = must(pickViewDetail(s, id, 'start', key, facts, B));
    const sc = set.scenes.find((x) => x.id === id)!;
    expect(aimsAtDetail(sc, set)).toBe(false === isFullModelShot(sc, set, B));
    expect(aimsAtDetail(sc, set)).toBe(true);
  });
});

describe('camera view: follow-up review (#167)', () => {
  it('Needs a look points at the spot that is really off: start A · end B, turn B off → end/B; an old To still on with a start detail off → start', () => {
    const m = rover(); const s = build(m); const B = m.bounds; const facts = modelFacts(m)!; const id = cut(s, 0).id;
    const slots = detailSlots(s).filter((x) => x.chosen);
    expect(slots.length).toBeGreaterThanOrEqual(2);
    const [a, b] = [slots[0]!, slots[1]!]; const key = (x: typeof a) => x.chosen!.targetIds.join(',');
    const both = must(pickViewDetail(must(pickViewDetail(s, id, 'start', key(a), facts, B)), id, 'end', key(b), facts, B));
    const offB = cameraCutState(must(setSpotOn(both, b.spot, false, facts)), id, B)!;
    expect(offB.problem).toBe('spot-off'); expect(offB.errorSide).toBe('end'); expect(offB.errorSpot?.key).toBe(key(b));
    const offA = cameraCutState(must(setSpotOn(both, a.spot, false, facts)), id, B)!;
    expect(offA.errorSide).toBe('start'); expect(offA.errorSpot?.key).toBe(key(a));
    // 예전 To(B, 켜져 있음) + 시작 시점 디테일 A를 끔 → 시작 · A (켜진 To를 고르지 않는다)
    const old = must(pickViewDetail(must(setCameraPath(s, id, { to: { kind: 'spot', key: key(b) } }, facts)), id, 'start', key(a), facts, B));
    const st = cameraCutState(must(setSpotOn(old, a.spot, false, facts)), id, B)!;
    expect(st.problem).toBe('spot-off'); expect(st.errorSide).toBe('start'); expect(st.errorSpot?.key).toBe(key(a));
  });

  it('the fallback side when no single view is at fault: old From (+To) → start, To only → end, two fine views whose move goes wrong → none', () => {
    const s = build(wide); const B = wide.bounds; const sc = cut(s, 0);
    expect(problemSide(s, sc, { from: { side: 'left', height: 'below' }, to: { kind: 'model' } }, 'inside-model', B).side).toBe('start');
    expect(problemSide(s, sc, { from: { side: 'left', height: 'below' }, to: null }, 'off-frame', B).side).toBe('start');
    expect(problemSide(s, sc, { from: null, to: { kind: 'model' } }, 'inside-model', B).side).toBe('end');
    const fine = { angleDeg: 0, heightDeg: 15, size: 0.6 };
    expect(problemSide(s, sc, { from: null, to: null, start: fine, end: { ...fine, angleDeg: 120 } }, 'inside-model', B)).toEqual({ side: null, spot: null });
    // 한쪽 시점이 실제로 모델 안이면 그쪽
    const m = rover(); const r = build(m); const facts = modelFacts(m)!; const id = cut(r, 0).id;
    const key = detailSlots(r).find((x) => x.chosen)!.chosen!.targetIds.join(',');
    const close = must(setCameraView(must(pickViewDetail(r, id, 'end', key, facts, m.bounds)), id, 'end', { size: CAMERA_VIEW_CONFIG.size.max, heightDeg: 0 }, m.bounds));
    const path = close.scenes.find((x) => x.id === id)!.cameraTrack.options.path!;
    expect(problemSide(close, close.scenes.find((x) => x.id === id)!, path, 'inside-model', m.bounds).side).toBe('end');
  });

  it('the editing frame drops the incoming fade, so the start view is what the preview shows (export is unchanged)', () => {
    const s0 = build(wide); const B = wide.bounds; const c2 = cut(s0, 1);
    const s = must(updateScene(s0, c2.id, { transition: { type: 'fade', durationFrames: 12 } }));
    const set = must(setCameraView(s, c2.id, 'start', { angleDeg: 90 }, B));
    const ev = evaluate(set, c2.startFrame, ctxOf(wide))!;
    expect(ev.transition?.progress).toBe(0);
    const pose = viewPoseOf(set, c2.id, 'start', B)!;
    const shown = editingFrame(ev, pose, B);
    expect(shown.transition).toBeNull();
    expect(shown.camera!.position).toEqual(pose.position);
    // 원래 평가(내보내기)는 그대로
    expect(evaluate(set, c2.startFrame, ctxOf(wide))!.transition).not.toBeNull();
  });
});

describe('camera view: the camera never goes under the floor', () => {
  it('Height min is the floor level (0°), a lower value is clamped when set, and a saved below-floor value still opens, clamped', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    expect(CAMERA_VIEW_CONFIG.height.min).toBe(0);
    const set = must(setCameraView(s, id, 'start', { angleDeg: 30, heightDeg: -10, size: 0.7 }, B));
    expect(viewNow(set, id, 'start', B)!.heightDeg).toBe(0);
    expect(poseAngles(viewPoseOf(set, id, 'start', B)!).el).toBeGreaterThanOrEqual(-0.01);
    // 예전 프로젝트: 저장된 값이 −8° (예전 Below) — 검증은 통과하고, 읽을 때와 카메라 자세 모두 바닥 높이로
    const old = JSON.parse(JSON.stringify(set)); old.scenes.find((y: { id: string }) => y.id === id).cameraTrack.options.path.start.heightDeg = -8;
    expect(validateSnapshot(old).ok).toBe(true);
    expect(viewNow(old, id, 'start', B)!.heightDeg).toBe(0);
    expect(poseAngles(viewPoseOf(old, id, 'start', B)!).el).toBeGreaterThanOrEqual(-0.01);
    expect(poseAngles(first(old, wide, id)).el).toBeGreaterThanOrEqual(-0.01);
    // 예전 From의 Below도 더 이상 바닥 밑으로 내려가지 않는다
    expect(CAMERA_PATH_CONFIG.heightDeg.below).toBeGreaterThanOrEqual(CAMERA_VIEW_CONFIG.height.min);
  });
});

describe('camera view: stored as optional fields', () => {
  it('validates (schema version unchanged) and rejects bad views', () => {
    const s = build(wide); const B = wide.bounds; const id = cut(s, 0).id;
    const set = must(setCameraView(s, id, 'end', { angleDeg: 45, heightDeg: 20, size: 0.7, pan: [0.1, 0] }, B));
    expect(validateSnapshot(JSON.parse(JSON.stringify(set))).ok).toBe(true);
    expect(set.schemaVersion).toBe(s.schemaVersion);
    const bad = (end: unknown) => { const x = JSON.parse(JSON.stringify(set)); x.scenes.find((y: { id: string }) => y.id === id).cameraTrack.options.path.end = end; return validateSnapshot(x).ok; };
    expect(bad({ angleDeg: 45, heightDeg: 95, size: 0.7 })).toBe(false);
    expect(bad({ angleDeg: 45, heightDeg: 20, size: 0 })).toBe(false);
    expect(bad({ angleDeg: 45, heightDeg: 20, size: 0.7, pan: [2, 0] })).toBe(false);
    expect(bad({ angleDeg: 45, heightDeg: 20, size: 0.7, detail: { name: null, focus: { targetIds: [], box: B, yawDeg: null } } })).toBe(false);
    expect(bad({ angleDeg: 45, heightDeg: 20, size: 0.7 })).toBe(true);
    const none = JSON.parse(JSON.stringify(set)); none.scenes.find((y: { id: string }) => y.id === id).cameraTrack.options.path = { from: null, to: null };
    expect(validateSnapshot(none).ok).toBe(false);
  });
});

describe('Auto framing for tall models (CAM06b)', () => {
  const heightShare = (m: ModelInfo, s: ProjectSnapshot) => {
    const sc = cut(s, 0); return occupancy(first(s, m, sc.id), m.bounds, '9:16')!;
  };
  it('a tall model gets a taller model area (the safe zone stretched up and down), a wide one keeps the old framing', () => {
    const t = build(tall, 'satisfying-build'); const w = build(wide, 'satisfying-build');
    const ft = cameraFraming(t, cut(t, 0), tall.bounds); const fw = cameraFraming(w, cut(w, 0), wide.bounds);
    expect(ft.reference).toBeTruthy(); expect(fw.reference).toBeUndefined();
    expect(ft.reference!.h).toBeGreaterThan(safeZoneRect('9:16').h);
    const o = heightShare(tall, t);
    // 예전 구도(안전영역 = 화면 높이 51%)는 이 모델을 세로 37%로 그렸다
    expect(o.h).toBeGreaterThan(0.42);
    expect(o.box.y).toBeGreaterThanOrEqual(0); expect(o.box.y + o.box.h).toBeLessThanOrEqual(1);
  });
  it('Fill the frame takes the same tall model to the height limit', () => {
    const t = build(tall, 'satisfying-build'); const id = cut(t, 0).id;
    const f = must(setCameraView(t, id, 'start', { size: viewSizeFor(t, id, 'start', 'fill', tall.bounds) }, tall.bounds));
    expect(heightShare(tall, f).h).toBeCloseTo(CAMERA_VIEW_CONFIG.fillFrame.height, 1);
  });
});

describe('safe-area guide for the model (advice only)', () => {
  it('shows only when the whole-model box leaves the 9:16 safe zone, never changes the framing, and is off on other aspects', () => {
    const t = build(tall, 'satisfying-build'); const w = build(wide, 'satisfying-build'); const id = cut(t, 0).id;
    const st = cameraCutState(t, id, tall.bounds)!;
    // 키 큰 모델의 Auto는 안전영역을 위 · 아래로 넓혀 맞춘다 → 안전영역 밖으로 나간다 (안내만 — 구도는 그대로)
    const o = occupancy(first(t, tall, id), tall.bounds, '9:16')!; const z = safeZoneRect('9:16');
    const beyond = o.box.y < z.y - 0.01 || o.box.y + o.box.h > z.y + z.h + 0.01;
    expect(beyond).toBe(true); expect(st.start.outsideSafe).toBe(true); expect(st.outsideSafe).toBe(st.start.outsideSafe || st.end.outsideSafe);
    // 가로로 넓은 모델은 안전영역 안
    expect(cameraCutState(w, cut(w, 0).id, wide.bounds)!.outsideSafe).toBe(false);
    // 사람이 모델을 키우면(Fill the frame의 세로 한계) 안내가 뜨고, 줄이면 사라진다
    const big = must(setCameraView(w, cut(w, 0).id, 'start', { size: CAMERA_VIEW_CONFIG.size.max }, wide.bounds));
    expect(cameraCutState(big, cut(big, 0).id, wide.bounds)!.start.outsideSafe).toBe(true);
    const small = must(setCameraView(w, cut(w, 0).id, 'start', { size: CAMERA_VIEW_CONFIG.sizes.small }, wide.bounds));
    expect(cameraCutState(small, cut(small, 0).id, wide.bounds)!.start.outsideSafe).toBe(false);
  });
});

void ({} as Bounds);
