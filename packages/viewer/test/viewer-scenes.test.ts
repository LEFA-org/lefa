// 장면 보기 · 투어의 엔진 (PRD R17 · R18): 직접 조작 알림, 전환 보간 · 취소, 여러 부품 선택, 장면 적용 · 원래대로, 움직임 줄이기
import { Box3Helper, InstancedMesh, Mesh, type MeshStandardMaterial } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelViewer, type CameraState, type SceneView } from '../src/viewer';
import { BODY, WHEELS, makeViewer, move, press, release, wheel } from './viewer-harness';

vi.mock('three', async (original) => {
  const h = await import('./viewer-harness');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: h.FakeRenderer, PMREMGenerator: h.FakePmrem };
});
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', async () => {
  const h = await import('./viewer-harness');
  return { GLTFLoader: class { loadAsync() { return Promise.resolve(h.fakeGltf()); } } };
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const setup = () => makeViewer<ModelViewer>(ModelViewer);

const near = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, digits));
const sameCamera = (a: CameraState, b: CameraState) => { near(a.position, b.position); near(a.target, b.target); expect(a.fov).toBeCloseTo(b.fov, 6); };
const FRONT: CameraState = { position: [0, 20, 150], target: [0, 0, 0], fov: 30 };
const SIDE: CameraState = { position: [150, 20, 0], target: [0, 0, 0], fov: 50 };

const meshes = (v: ModelViewer) => { const out: Mesh[] = []; v.scene.traverse((o) => { if (o instanceof Mesh && o.userData.instances) out.push(o); }); return out; };
const wheelsMesh = (v: ModelViewer) => meshes(v).find((m) => m instanceof InstancedMesh) as InstancedMesh;
const bodyMesh = (v: ModelViewer) => meshes(v).find((m) => !(m instanceof InstancedMesh))!;
const colorOf = (v: ModelViewer, k: number) => [...(wheelsMesh(v).instanceColor!.array as Float32Array).slice(k * 3, k * 3 + 3)];
const drawn = (v: ModelViewer, k: number) => (wheelsMesh(v).instanceMatrix.array as Float32Array)[k * 16] !== 0;
/** 화면에 그려지는 것 전부: 부품 상태 · 색 · 재질 + 그 위에 얹은 것(외곽선 · 비치는 쌍둥이 · 선택 상자) */
function look(v: ModelViewer) {
  const w = wheelsMesh(v); const b = bodyMesh(v); const bm = b.material as MeshStandardMaterial;
  const extras: string[] = [];
  v.scene.traverse((o) => {
    if (o instanceof Box3Helper) extras.push(`box ${o.box.min.toArray()} ${o.box.max.toArray()}`);
    else if (o instanceof Mesh && (o.parent === w || o.parent === b) && o.visible) extras.push('twin');
  });
  return {
    matrices: [...(w.instanceMatrix.array as Float32Array)], colors: [...(w.instanceColor!.array as Float32Array)],
    body: { material: bm, visible: b.visible, matrix: b.matrix.toArray(), emissive: bm.emissive.getHex(), opacity: bm.opacity }, extras,
  };
}
const sameLook = (a: ReturnType<typeof look>, b: ReturnType<typeof look>) => { expect(a.body.material).toBe(b.body.material); expect(a).toEqual(b); };

describe('direct manipulation (R18)', () => {
  it('a drag stops the running transition at once and says so once', async () => {
    const { viewer: v, step, canvas } = await setup();
    v.setCamera(FRONT);
    const started = vi.fn(); v.onNavigateStart = started;
    v.setCamera(SIDE, 1000); step(100);
    press(canvas); move(canvas, 460, 300); move(canvas, 480, 300);
    expect(started).toHaveBeenCalledTimes(1);
    const held = v.getCamera();
    release(canvas); step(2000);
    // 전환이 덮어쓰지 않는다: 끝난 자리(SIDE)로 가지 않는다 (남는 것은 끌던 감쇠뿐)
    expect(Math.abs(v.getCamera().position[0] - SIDE.position[0])).toBeGreaterThan(20);
    expect(v.getCamera().fov).toBeCloseTo(held.fov, 6);
  });

  it('the wheel counts too, and a click without movement does not', async () => {
    const { viewer: v, step, canvas } = await setup();
    v.setCamera(FRONT);
    const started = vi.fn(); v.onNavigateStart = started;
    v.setCamera(SIDE, 1000); step(100);
    press(canvas); release(canvas); step(2000);
    expect(started).not.toHaveBeenCalled();
    sameCamera(v.getCamera(), SIDE);
    v.setCamera(FRONT, 1000); step(100);
    wheel(canvas); step(2000);
    expect(started).toHaveBeenCalledTimes(1);
    expect(v.getCamera().position[0]).toBeGreaterThan(20);
  });

  it('the app moving the camera is not a manipulation', async () => {
    const { viewer: v, step } = await setup();
    const started = vi.fn(); v.onNavigateStart = started;
    v.setCamera(FRONT); v.setCamera(SIDE, 500); step(250); step(500); v.zoomBy(0.5, 0); v.autoRotate = true; step(100);
    expect(started).not.toHaveBeenCalled();
  });
});

describe('transitions', () => {
  it('drops the glide left over from a drag, so the camera lands where it was sent', async () => {
    const { viewer: v, step, canvas } = await setup();
    v.setCamera(FRONT); press(canvas); move(canvas, 520, 300); release(canvas);
    v.setCamera(SIDE); step(); step(); step();
    sameCamera(v.getCamera(), SIDE);
  });

  it('interpolates the field of view as well as the place', async () => {
    const { viewer: v, step } = await setup();
    v.setCamera(FRONT); v.setCamera(SIDE, 1000); step(500);
    expect(v.getCamera().fov).toBeGreaterThan(31); expect(v.getCamera().fov).toBeLessThan(49);
    step(600);
    sameCamera(v.getCamera(), SIDE);
    expect(v.camera.projectionMatrix.elements[5]).toBeCloseTo(1 / Math.tan((25 * Math.PI) / 180), 6);
  });

  it('a second call cancels the first, with its roll', async () => {
    const { viewer: v, step } = await setup();
    v.setCamera(FRONT); v.setCamera(SIDE, 1000, { roll: 40 }); step(500);
    const mid = v.roll; expect(mid).toBeGreaterThan(5);
    v.setCamera(FRONT, 1000); step(1100);
    sameCamera(v.getCamera(), FRONT); expect(v.roll).toBeCloseTo(mid, 6);
    v.setCamera(SIDE, 1000, { roll: 40 }); step(500); v.setCamera(FRONT, 0); step(1000);
    sameCamera(v.getCamera(), FRONT);
  });

  it('applyShotCamera interpolates the orthographic zoom and the roll', async () => {
    const { viewer: v, step } = await setup();
    v.setCamera(FRONT); v.setOrthographic(true);
    const from = v.orthoView!;
    v.applyShotCamera({ ...FRONT, roll: 20, projection: 'orthographic', orthoHalfHeight: from / 4 }, 800 / 600, 1000);
    expect(v.orthoZoom).toBeCloseTo(1, 6); expect(v.roll).toBeCloseTo(0, 6);
    step(500);
    expect(v.orthoZoom).toBeGreaterThan(1.1); expect(v.orthoZoom).toBeLessThan(3.9);
    expect(v.roll).toBeGreaterThan(1); expect(v.roll).toBeLessThan(19);
    step(600);
    expect(v.orthoZoom).toBeCloseTo(4, 6); expect(v.roll).toBeCloseTo(20, 6); expect(v.orthoView).toBeCloseTo(from / 4, 6);
  });
});

describe('selecting several parts', () => {
  it('colours and boxes each of them; single select works as before', async () => {
    const { viewer: v } = await setup();
    const rest = look(v);
    v.select(WHEELS[0]!);
    expect(v.selectedId).toBe(WHEELS[0]); expect(v.selectedIds).toEqual([WHEELS[0]]);
    v.selectMany([WHEELS[1]!, WHEELS[2]!, WHEELS[1]!, 'nope']);
    expect(v.selectedIds).toEqual([WHEELS[1], WHEELS[2]]); expect(v.selectedId).toBe(WHEELS[1]);
    expect(colorOf(v, 0)).toEqual([...rest.colors.slice(0, 3)]);
    expect(colorOf(v, 1)).not.toEqual([...rest.colors.slice(3, 6)]);
    expect(look(v).extras.filter((e) => e.startsWith('box'))).toHaveLength(2);
    v.setStep(2); v.setStep(null); // 다시 그려도 그대로
    expect(look(v).extras.filter((e) => e.startsWith('box'))).toHaveLength(2);
    v.select(null);
    sameLook(look(v), rest); expect(v.selectedId).toBeNull(); expect(v.selectedIds).toEqual([]);
  });

  it('a photo hides them all and puts them all back', async () => {
    const { viewer: v } = await setup();
    v.selectMany([WHEELS[1]!, BODY]);
    const before = look(v);
    const restore = (v as unknown as { beginShot(s: null, w: number, h: number, t: boolean): () => void }).beginShot(null, 100, 100, false);
    expect(v.selectedIds).toEqual([]);
    restore();
    expect(v.selectedIds).toEqual([WHEELS[1], BODY]); sameLook(look(v), before);
  });
});

const oneWheel: SceneView = { camera: { ...SIDE }, aspect: 800 / 600, highlight: [WHEELS[0]!], color: '#00ff00', othersOpacity: 0.2 };

describe('applyScene / restoreScene (R17)', () => {
  it('shows exactly the picked wheel: the other identical wheels are see-through', async () => {
    const { viewer: v } = await setup();
    v.setCamera(FRONT);
    const rest = look(v);
    expect(v.applyScene(oneWheel)).toEqual({ missing: [] });
    expect(v.sceneActive).toBe(true);
    sameCamera(v.getCamera(), SIDE);
    expect([0, 1, 2, 3].map((k) => drawn(v, k))).toEqual([true, false, false, false]);
    expect((bodyMesh(v).material as MeshStandardMaterial).opacity).toBeCloseTo(0.2);
    expect(bodyMesh(v).material).not.toBe(rest.body.material);
    const [r, g] = colorOf(v, 0); expect(g!).toBeGreaterThan(r!); // 강조색
    const outlines: number[] = [];
    wheelsMesh(v).children.forEach((c) => { const m = (c as InstancedMesh).material as MeshStandardMaterial; if (c.visible && m.colorWrite && m.stencilWrite && m.color.getHex() === 0x00ff00) outlines.push((c as InstancedMesh).count); });
    expect(outlines).toEqual([1]);
  });

  it('without a chosen colour the picked parts keep their own colour; with one they are tinted', async () => {
    const { viewer: v } = await setup();
    const own = colorOf(v, 0);
    v.applyScene({ ...oneWheel, color: undefined });
    expect(colorOf(v, 0)).toEqual(own);
    v.applyScene(oneWheel);
    expect(colorOf(v, 0)).not.toEqual(own);
    v.applyScene({ ...oneWheel, color: undefined });
    expect(colorOf(v, 0)).toEqual(own);
    // 장면 보기가 아닌 강조(Media Lab)는 그대로 살짝 밝게
    v.restoreScene();
    v.setInstanceStates(null, { ids: [WHEELS[0]!], dimOthers: 0, amount: 1 });
    expect(colorOf(v, 0)[0]).toBeGreaterThan(own[0]!);
  });

  it('restores camera, visibility, materials and selection exactly', async () => {
    const { viewer: v, step } = await setup();
    v.setCamera(FRONT); v.setRoll(10); step(); v.autoRotate = false; v.selectMany([WHEELS[3]!]); v.setHot([WHEELS[2]!]); v.setOrthographic(true, { zoom: 2 });
    const before = { look: look(v), view: v.getView() };
    v.applyScene({ ...oneWheel, camera: { ...SIDE, roll: -15 } });
    expect(v.selectedIds).toEqual([]); expect(v.orthographic).toBe(false); expect(v.roll).toBeCloseTo(-15);
    v.select(WHEELS[0]!);
    expect(v.restoreScene()).toBe(true);
    expect(v.sceneActive).toBe(false);
    sameCamera(v.getCamera(), before.view.camera);
    expect(v.roll).toBeCloseTo(10); expect(v.orthographic).toBe(true); expect(v.orthoZoom).toBeCloseTo(2);
    expect(v.selectedIds).toEqual([WHEELS[3]]); expect(v.ghostLook).toBe('xray');
    sameLook(look(v), before.look);
    expect(v.restoreScene()).toBe(false);
  });

  it('nothing highlighted = camera only, nothing turns see-through; unknown ids are reported, not replaced', async () => {
    const { viewer: v } = await setup();
    const rest = look(v);
    expect(v.applyScene({ camera: SIDE, othersOpacity: 0 })).toEqual({ missing: [] });
    sameLook(look(v), rest);
    expect(v.applyScene({ camera: SIDE, highlight: ['gone'], othersOpacity: 0 })).toEqual({ missing: ['gone'] });
    sameLook(look(v), rest);
  });

  it('moving to the next scene keeps the camera from before the first one', async () => {
    const { viewer: v, step, canvas } = await setup();
    v.setCamera(FRONT);
    const rest = look(v);
    v.applyScene(oneWheel, { ms: 500 }); step(100);
    v.applyScene({ ...oneWheel, highlight: [BODY], camera: { ...FRONT, fov: 45 } }, { ms: 500 }); step(600);
    expect(drawn(v, 0)).toBe(false); expect((bodyMesh(v).material as MeshStandardMaterial).opacity).toBe(1);
    expect(v.getCamera().fov).toBeCloseTo(45);
    // 직접 돌린 뒤 같은 장면을 다시 적용하면 저장한 구도로 돌아간다 (투어 재개)
    press(canvas); move(canvas, 500, 300); release(canvas);
    v.applyScene({ ...oneWheel, highlight: [BODY], camera: { ...FRONT, fov: 45 } }); step();
    sameCamera(v.getCamera(), { ...FRONT, fov: 45 });
    v.restoreScene(); step();
    sameCamera(v.getCamera(), FRONT); sameLook(look(v), rest);
  });

  it('can leave the outline off, and boxes a see-through part where it really is', async () => {
    const { viewer: v } = await setup();
    const outlines = () => wheelsMesh(v).children.filter((c) => c.visible && ((c as InstancedMesh).material as MeshStandardMaterial).stencilWrite).length;
    v.applyScene({ ...oneWheel, outline: false });
    expect(outlines()).toBe(0);
    v.applyScene({ ...oneWheel, color: undefined });
    expect(outlines()).toBeGreaterThan(0);
    v.select(WHEELS[1]!);
    const box = v.scene.children.find((o): o is Box3Helper => o instanceof Box3Helper)!.box;
    expect(box.min.x).toBeGreaterThan(10); expect(box.max.x).toBeLessThan(30);
  });

  it('during a step view or a pose it shows the whole model at rest, then puts the step and pose back', async () => {
    const { viewer: v } = await setup();
    v.setPose({ lift: [0, 1, 0] }); v.setStep(2, true);
    const before = look(v);
    expect(drawn(v, 2)).toBe(false);
    const rest = bodyMesh(v).matrix.clone();
    v.applyScene({ camera: SIDE });
    expect([0, 1, 2, 3].map((k) => drawn(v, k))).toEqual([true, true, true, true]);
    expect(bodyMesh(v).matrix.equals(rest)).toBe(false);
    v.restoreScene();
    sameLook(look(v), before);
  });

  it('changing the step, pose or part states ends the scene look first; restoreScene still returns the camera', async () => {
    const { viewer: v } = await setup();
    v.setCamera(FRONT); v.select(WHEELS[1]!);
    v.applyScene(oneWheel);
    v.setStep(2);
    expect(v.sceneActive).toBe(true);
    expect([0, 1, 2, 3].map((k) => drawn(v, k))).toEqual([true, true, false, false]);
    expect((bodyMesh(v).material as MeshStandardMaterial).opacity).toBe(1);
    expect(v.selectedIds).toEqual([WHEELS[1]]);
    sameCamera(v.getCamera(), SIDE);
    expect(v.restoreScene()).toBe(true);
    sameCamera(v.getCamera(), FRONT);
    expect(drawn(v, 2)).toBe(false); // 새로 고른 단계는 남는다
  });

  it('puts back part states that were on before the scene', async () => {
    const { viewer: v } = await setup();
    v.setInstanceStates({ [WHEELS[2]!]: { offset: [0, 30, 0], rotation: [0, 0, 0, 1], visible: true }, [WHEELS[3]!]: { offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: false } }, { ids: [BODY], dimOthers: 0.5, amount: 1 });
    const before = look(v);
    v.applyScene(oneWheel); v.restoreScene();
    sameLook(look(v), before);
  });
});

describe('reduced motion', () => {
  it('makes every transition instant', async () => {
    const { viewer: v, step } = await setup();
    v.reducedMotion = true;
    v.setCamera(SIDE, 1000, { roll: 10 });
    sameCamera(v.getCamera(), SIDE); expect(v.roll).toBeCloseTo(10);
    v.setRoll(0, 1000); expect(v.roll).toBeCloseTo(0);
    v.applyScene({ camera: FRONT }, { ms: 1000 });
    sameCamera(v.getCamera(), FRONT);
    v.restoreScene({ ms: 1000 }); step(0);
    sameCamera(v.getCamera(), SIDE);
  });
});
