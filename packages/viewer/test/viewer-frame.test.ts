// setFrame: 화면의 일부를 구도의 틀로 삼는다 (작품 랜딩 · 전시 — 옆에 글을 두고 모델은 틀 안에)
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelViewer } from '../src/viewer';
import { makeViewer } from './viewer-harness';

vi.mock('three', async (original) => {
  const h = await import('./viewer-harness');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: h.FakeRenderer, PMREMGenerator: h.FakePmrem };
});
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', async () => {
  const h = await import('./viewer-harness');
  return { GLTFLoader: class { loadAsync() { return Promise.resolve(h.fakeGltf()); } } };
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const camera = (v: ModelViewer) => (v as unknown as { camera: PerspectiveCamera }).camera;
/** 보는 점이 800×600 화면의 어디에 그려지는지 */
const at = (v: ModelViewer) => {
  const c = camera(v); c.updateMatrixWorld(true);
  const q = new Vector3(...v.getCamera().target).project(c);
  return [((q.x + 1) / 2) * 800, ((1 - q.y) / 2) * 600];
};

describe('setFrame', () => {
  it('puts the point of view in the middle of the frame and back again', async () => {
    const { viewer: v, step } = await makeViewer<ModelViewer>(ModelViewer);
    expect(at(v)[0]).toBeCloseTo(400, 3);
    v.setFrame({ x: 0.5, y: 0.1, w: 0.5, h: 0.5 }); step();
    expect(at(v)[0]).toBeCloseTo(600, 3);
    expect(at(v)[1]).toBeCloseTo(210, 3);
    v.setFrame(null); step();
    expect(at(v)[0]).toBeCloseTo(400, 3);
    expect(at(v)[1]).toBeCloseTo(300, 3);
    expect(camera(v).aspect).toBeCloseTo(800 / 600, 6);
  });

  it('keeps the frame after the camera moves and the field of view changes', async () => {
    const { viewer: v, step } = await makeViewer<ModelViewer>(ModelViewer);
    v.setFrame({ x: 0, y: 0, w: 0.4, h: 1 });
    v.setCamera({ position: [0, 20, 150], target: [0, 0, 0], fov: 30 }); step();
    expect(at(v)[0]).toBeCloseTo(160, 3);
  });

  it('frames a saved shot by the frame’s shape, not the screen’s', async () => {
    const { viewer: v } = await makeViewer<ModelViewer>(ModelViewer);
    // 틀 = 400×600 (화면비 2:3), 저장한 틀은 4:3 → 세로 시야각을 넓혀 다 담는다
    v.setFrame({ x: 0, y: 0, w: 0.5, h: 1 });
    v.applyShotCamera({ position: [0, 20, 150], target: [0, 0, 0], fov: 30 }, 4 / 3);
    const half = Math.tan((v.getCamera().fov * Math.PI) / 360);
    expect(half).toBeCloseTo(Math.tan((30 * Math.PI) / 360) * 2, 6);
  });
});

describe('partCorners', () => {
  it('gives the eight corners of every part where it is drawn', async () => {
    const { viewer: v } = await makeViewer<ModelViewer>(ModelViewer);
    const c = v.partCorners();
    expect(c).toHaveLength(5 * 8);
    // 바퀴 (±20, 0, ±20)에 8짜리 상자, 차체 (0, 10, 0)에 30×8×30
    expect([0, 1, 2].map((i) => Math.round(Math.max(...c.map((p) => p[i]!))))).toEqual([24, 14, 24]);
    expect([0, 1, 2].map((i) => Math.round(Math.min(...c.map((p) => p[i]!))))).toEqual([-24, -4, -24]);
  });
});
