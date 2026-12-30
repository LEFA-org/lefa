// WebGL · DOM 없이 ModelViewer를 통째로 띄우는 시험대. 렌더러와 glb 읽기만 가짜이고 OrbitControls · 부품 상태 · 색은 진짜다.
// 쓰는 시험 파일은 vi.mock으로 'three'의 WebGLRenderer · PMREMGenerator와 GLTFLoader를 아래 것으로 바꾼다
import { BoxGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector2 } from 'three';
import { vi } from 'vitest';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';

class FakeTarget {
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void) { let s = this.listeners.get(type); if (!s) { s = new Set(); this.listeners.set(type, s); } s.add(fn); }
  removeEventListener(type: string, fn: (e: unknown) => void) { this.listeners.get(type)?.delete(fn); }
  fire(type: string, e: Record<string, unknown> = {}) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ type, preventDefault() {}, ...e }); }
}
export class FakeCanvas extends FakeTarget {
  style: Record<string, string> = {};
  clientWidth = 800; clientHeight = 600;
  ownerDocument = new FakeTarget();
  setPointerCapture() {}
  releasePointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  getRootNode() { return this.ownerDocument; }
  remove() {}
}
export class FakeRenderer {
  domElement = new FakeCanvas();
  shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false };
  capabilities = { isWebGL2: false, maxTextureSize: 4096 };
  extensions = { has: () => false };
  outputColorSpace = ''; toneMapping = 0;
  private ratio = 1;
  setPixelRatio(r: number) { this.ratio = r; }
  getPixelRatio() { return this.ratio; }
  setSize() {}
  getSize(v: Vector2) { return v.set(800, 600); }
  getDrawingBufferSize(v: Vector2) { return v.set(800, 600); }
  render() {}
  getContext() { return { isContextLost: () => false }; }
  dispose() {}
}
export class FakePmrem {
  fromScene() { return { texture: null, dispose() {} }; }
  dispose() {}
}

/** 바퀴 넷(같은 부품 · 같은 인스턴스 묶음) + 차체(거울 배치처럼 인스턴싱이 아닌 메시) */
export const WHEELS = ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'];
export const BODY = 'body';
const places: [number, number, number][] = [[-20, 0, 20], [20, 0, 20], [-20, 0, -20], [20, 0, -20], [0, 10, 0]];
const parts = {
  colors: [{ code: 0, name: 'Black', hex: '#111111' }, { code: 4, name: 'Red', hex: '#cc0000' }],
  parts: [{ name: 'Wheel', design_id: '1' }, { name: 'Body', design_id: '2' }],
  instances: [...WHEELS, BODY].map((id, k) => ({ id, part: k < 4 ? 0 : 1, color: k < 4 ? 0 : 4, step: k === 4 ? 1 : k < 2 ? 2 : 3, transform: new Matrix4().makeTranslation(...places[k]!).toArray() })),
} as unknown as PartsFile;
const manifest = { counts: { triangles: 60 }, model: { bounds: { min: [-30, -10, -30], max: [30, 20, 30] } } } as unknown as Manifest;
const rig = {
  segments: [{ id: 0, instances: [...WHEELS] }, { id: 1, instances: [BODY] }],
  joints: [{ key: 'lift', parent: 0, child: 1, pivot: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], limits: [[-3, 3], [-3, 3], [-3, 3]] }],
} as unknown as RigFile;

export function fakeGltf() {
  const scene = new Group();
  const wheels = new InstancedMesh(new BoxGeometry(8, 8, 8), new MeshStandardMaterial({ color: '#111111' }), 4);
  const colors = new Float32Array(12);
  for (let k = 0; k < 4; k++) { wheels.setMatrixAt(k, new Matrix4().makeTranslation(...places[k]!)); colors.set([0.1, 0.1, 0.1], k * 3); }
  wheels.instanceColor = new InstancedBufferAttribute(colors, 3);
  wheels.userData = { instances: [0, 1, 2, 3] };
  const body = new Mesh(new BoxGeometry(30, 8, 30), new MeshStandardMaterial({ color: '#cc0000' }));
  body.position.set(...places[4]!); body.userData = { instances: [4] };
  scene.add(wheels, body);
  return { scene };
}

/** 시계 · 프레임을 손으로 돌린다 */
export function clock() {
  let now = 1000;
  const frames: (() => void)[] = [];
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames.push(f); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  /** ms만큼 시간을 보내고 한 프레임 */
  return (ms = 16) => { now += ms; const run = frames.splice(0); for (const f of run) f(); };
}

export async function makeViewer<V>(ModelViewer: new (host: HTMLElement) => V) {
  const step = clock();
  const host = { clientWidth: 800, clientHeight: 600, appendChild() {} } as unknown as HTMLElement;
  const viewer = new ModelViewer(host) as V & { load(url: string, m: Manifest, p: PartsFile, r: RigFile | null): Promise<void>; renderer: unknown };
  await viewer.load('model.glb', manifest, parts, rig);
  step();
  return { viewer, step, canvas: (viewer.renderer as unknown as FakeRenderer).domElement };
}

const pointer = (x: number, y: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, pageX: x, pageY: y, ctrlKey: false, metaKey: false, shiftKey: false });
export const press = (c: FakeCanvas, x = 400, y = 300) => c.fire('pointerdown', pointer(x, y));
export const move = (c: FakeCanvas, x: number, y: number) => c.ownerDocument.fire('pointermove', pointer(x, y));
export const release = (c: FakeCanvas, x = 400, y = 300) => c.ownerDocument.fire('pointerup', pointer(x, y));
export const wheel = (c: FakeCanvas, deltaY = -100) => c.fire('wheel', { deltaY, deltaMode: 0, clientX: 400, clientY: 300, ctrlKey: false });
