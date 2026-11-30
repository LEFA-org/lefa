// LEFA 3D 뷰어 — model.glb(EXT_mesh_gpu_instancing)를 그리고, 부품을 안정 ID로 고르고, 주석 핀 위치와 포즈를 다룬다.
// 브라우저 전용. 인스턴스 순서 규칙: 노드 안의 인스턴스는 parts.json 인덱스 오름차순 (= node.extras.instances)
import {
  ACESFilmicToneMapping, Box3, Box3Helper, Color, HemisphereLight, DirectionalLight, InstancedMesh, Matrix4, Mesh, type Object3D,
  BufferGeometry, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type MeshStandardMaterial,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import { segmentMatrices, segmentOf, type JointAngles } from './pose';

declare module 'three' { interface BufferGeometry { computeBoundsTree: typeof computeBoundsTree; disposeBoundsTree: typeof disposeBoundsTree } }
// three-mesh-bvh: 부품 형상마다 BVH를 만들어 클릭 · 핀 가림 검사를 빠르게
BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
Mesh.prototype.raycast = acceleratedRaycast;

export type Vec3 = [number, number, number];
export type CameraState = { position: Vec3; target: Vec3; fov: number };
export type Hit = { index: number; id: string; localPoint: Vec3; localNormal: Vec3 | null; world: Vec3 };
export type Pin = { number: number; partId: string; localPoint: Vec3; status: 'open' | 'resolved' | 'needs_review' };
export type ScreenPin = Pin & { x: number; y: number; visible: boolean; behind: boolean };

type Slot = { mesh: InstancedMesh | Mesh; slot: number };
const HIGHLIGHT = new Color('#ff5a4d');
const ZERO = new Matrix4().makeScale(0, 0, 0);

export class ModelViewer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 1, 10000);
  readonly controls: OrbitControls;
  private root: Object3D | null = null;
  private parts: PartsFile | null = null;
  private rig: RigFile | null = null;
  private slots: Slot[][] = []; // parts.json 인덱스 → 그려지는 자리
  private rest: Matrix4[] = []; // parts.json 인덱스 → 정지 변환
  private posed: Matrix4[] = [];
  private indexOfId = new Map<string, number>();
  private selected: number | null = null;
  private selectBox: Box3Helper | null = null;
  private home: CameraState | null = null;
  private autoHome: CameraState | null = null;
  private bounds: Box3 | null = null;
  private raf = 0;
  private dirty = true;
  private ro: ResizeObserver;
  private anim: { from: CameraState; to: CameraState; t0: number; ms: number } | null = null;
  private pinList: Pin[] = [];
  /** 핀을 바꾸면 다음 프레임에 화면 위치를 다시 알린다 (카메라가 그대로여도) */
  get pins(): Pin[] { return this.pinList; }
  set pins(p: Pin[]) { this.pinList = p; this.dirty = true; }
  onFrame: ((pins: ScreenPin[]) => void) | null = null;

  constructor(readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    host.appendChild(this.renderer.domElement);
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.7;
    this.scene.add(new HemisphereLight(0xffffff, 0x404040, 0.6));
    const sun = new DirectionalLight(0xffffff, 1.4); sun.position.set(1, 2, 1.5); this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const loop = () => { this.raf = requestAnimationFrame(loop); this.tick(); };
    loop();
  }

  async load(glbUrl: string, manifest: Manifest, parts: PartsFile, rig: RigFile | null, onProgress?: (f: number) => void): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(glbUrl, (e) => e.total && onProgress?.(e.loaded / e.total));
    this.parts = parts; this.rig = rig;
    this.indexOfId = new Map(parts.instances.map((i, k) => [i.id, k]));
    this.rest = parts.instances.map((i) => new Matrix4().fromArray(i.transform));
    this.posed = this.rest.map((m) => m.clone());
    this.slots = parts.instances.map(() => []);
    gltf.scene.updateMatrixWorld(true);
    const seen = new Set<BufferGeometry>();
    gltf.scene.traverse((o) => {
      const idx = (o.userData?.instances ?? o.parent?.userData?.instances) as number[] | undefined;
      if (!(o instanceof Mesh) || !idx) return;
      if (!seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.computeBoundsTree(); }
      if (o instanceof InstancedMesh) {
        idx.forEach((k, slot) => this.slots[k]?.push({ mesh: o, slot }));
        if (!o.instanceColor) return;
        (o.material as MeshStandardMaterial).vertexColors = false;
      } else if (idx[0] !== undefined) this.slots[idx[0]]!.push({ mesh: o, slot: -1 });
    });
    this.root = gltf.scene;
    this.scene.add(gltf.scene);
    const b = manifest.model.bounds;
    const c = new Vector3(...b.min).add(new Vector3(...b.max)).multiplyScalar(0.5);
    const size = new Vector3(...b.max).sub(new Vector3(...b.min)).length();
    this.camera.near = size / 500; this.camera.far = size * 20; this.camera.updateProjectionMatrix();
    const dist = size / 2 / Math.tan((this.camera.fov * Math.PI) / 360) * 1.05;
    const dir = new Vector3(1, 0.6, 1.25).normalize();
    this.home = { position: c.clone().addScaledVector(dir, dist).toArray() as Vec3, target: c.toArray() as Vec3, fov: 40 };
    this.autoHome = this.home; this.bounds = new Box3(new Vector3(...b.min), new Vector3(...b.max));
    this.controls.maxDistance = size * 6; this.controls.minDistance = size / 60;
    this.setCamera(this.home);
  }

  get instanceCount() { return this.parts?.instances.length ?? 0; }

  // ── 카메라
  getCamera(): CameraState {
    return { position: this.camera.position.toArray() as Vec3, target: this.controls.target.toArray() as Vec3, fov: this.camera.fov };
  }
  setCamera(c: CameraState, ms = 0) {
    if (ms > 0) { this.anim = { from: this.getCamera(), to: c, t0: performance.now(), ms }; return; }
    this.anim = null;
    this.camera.position.set(...c.position); this.controls.target.set(...c.target);
    if (this.camera.fov !== c.fov) { this.camera.fov = c.fov; this.camera.updateProjectionMatrix(); }
    this.controls.update(); this.dirty = true;
  }
  resetCamera(ms = 450) { if (this.home) this.setCamera(this.home, ms); }
  /**
   * 주인이 정한 기본 시점 (05-06)을 처음 · Reset의 시점으로 쓴다. 이 모델에 맞지 않는 값(숫자가 아님, 모델에서 너무 멀거나 가까움)이면
   * 쓰지 않고 false — 모델 크기로 정한 시점이 그대로 남는다. null이면 그 시점으로 되돌린다
   */
  setHome(c: CameraState | null): boolean {
    if (!this.autoHome) return false;
    if (!c) { this.home = this.autoHome; return true; }
    const ok = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
    if (!ok(c.position) || !ok(c.target) || !(c.fov >= 10 && c.fov <= 100)) return false;
    const target = new Vector3(...c.target); const dist = new Vector3(...c.position).distanceTo(target);
    const box = this.bounds!; const size = box.getSize(new Vector3()).length();
    if (box.clone().expandByScalar(size).distanceToPoint(target) > 0 || dist < this.controls.minDistance || dist > this.controls.maxDistance) return false;
    this.home = { position: [...c.position], target: [...c.target], fov: c.fov };
    return true;
  }
  /** 가까이(f < 1) · 멀리(f > 1) — 보는 점은 그대로 */
  zoomBy(f: number, ms = 250) {
    const c = this.getCamera(); const t = new Vector3(...c.target);
    const pos = new Vector3(...c.position).sub(t).multiplyScalar(f);
    const len = Math.min(Math.max(pos.length(), this.controls.minDistance), this.controls.maxDistance);
    this.setCamera({ ...c, position: t.clone().add(pos.setLength(len)).toArray() as Vec3 }, ms);
  }
  /** 끌어서 돌리기 켜기 · 끄기 */
  set orbit(on: boolean) { this.controls.enableRotate = on; }
  /** 부품 하나가 화면 가운데 오도록 */
  focus(id: string, ms = 450) {
    const box = this.boxOf(id);
    if (!box) return;
    const c = box.getCenter(new Vector3()); const r = Math.max(box.getSize(new Vector3()).length(), 8);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = Math.max(r * 3, this.camera.near * 20);
    this.setCamera({ position: c.clone().addScaledVector(dir, dist).toArray() as Vec3, target: c.toArray() as Vec3, fov: this.camera.fov }, ms);
  }

  // ── 고르기
  /** 화면 좌표(요소 기준 px)에서 맞은 부품 */
  pick(x: number, y: number): Hit | null {
    if (!this.root) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.firstHitOnly = true;
    ray.setFromCamera(new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1), this.camera);
    const hit = ray.intersectObject(this.root, true).find((h) => h.object.visible);
    if (!hit) return null;
    const o = hit.object as Mesh;
    const index = this.indexOfHit(o, hit.instanceId);
    if (index === undefined || !this.parts) return null;
    const world = this.instanceWorld(o, hit.instanceId);
    const inv = world.clone().invert();
    const local = hit.point.clone().applyMatrix4(inv);
    const localNormal = hit.face ? hit.face.normal.clone().normalize().toArray() as Vec3 : null;
    return { index, id: this.parts.instances[index]!.id, localPoint: round(local.toArray() as Vec3), localNormal: localNormal && round(localNormal), world: hit.point.toArray() as Vec3 };
  }

  /** 부품 id가 없는 모델: 맞은 표면 점 (모델 좌표) */
  pickSurface(x: number, y: number): Vec3 | null {
    if (!this.root) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster(); ray.firstHitOnly = true;
    ray.setFromCamera(new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1), this.camera);
    const hit = ray.intersectObject(this.root, true).find((h) => h.object.visible);
    return hit ? round(hit.point.clone().applyMatrix4(this.root.matrixWorld.clone().invert()).toArray() as Vec3) : null;
  }

  /** 부품이 화면에서 차지하는 사각형 (요소 기준 px) — 마우스를 올린 부품의 점선 테두리 */
  screenRect(id: string): { x: number; y: number; w: number; h: number } | null {
    const box = this.boxOf(id); if (!box) return null;
    const w = this.host.clientWidth; const h = this.host.clientHeight;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const q = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
      if (q.z > 1) return null;
      const sx = (q.x + 1) / 2 * w, sy = (1 - q.y) / 2 * h;
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  select(id: string | null) {
    const prev = this.selected;
    this.selectBox?.removeFromParent(); this.selectBox = null;
    this.selected = id === null ? null : this.indexOfId.get(id) ?? null;
    if (prev !== null) this.repaint(prev);
    if (this.selected !== null) {
      this.repaint(this.selected);
      const box = this.boxOf(id!);
      if (box) { this.selectBox = new Box3Helper(box.expandByScalar(0.6), HIGHLIGHT); this.scene.add(this.selectBox); }
    }
    this.dirty = true;
  }

  /** 여러 부품에 색을 입힌다 (연결 보기 · 버전 비교). 빈 맵이면 원래대로 */
  setTints(tints: Map<string, string>) {
    const old = [...this.tint.keys()];
    this.tint = new Map([...tints].flatMap(([id, c]) => { const k = this.indexOfId.get(id); return k === undefined ? [] : [[k, new Color(c)] as const]; }));
    for (const k of new Set([...old, ...this.tint.keys()])) this.repaint(k);
    this.dirty = true;
  }
  get selectedId(): string | null { return this.selected === null ? null : this.parts!.instances[this.selected]!.id; }

  /** 같은 부품(디자인 번호)인 인스턴스 수 */
  sameParts(id: string): number {
    const i = this.indexOfId.get(id); if (i === undefined || !this.parts) return 0;
    const part = this.parts.instances[i]!.part;
    return this.parts.instances.filter((x) => x.part === part).length;
  }

  // ── 포즈
  setPose(joints: JointAngles) {
    if (!this.rig || !this.parts) return;
    const segs = segmentMatrices(this.rig, joints); const of = segmentOf(this.rig);
    this.parts.instances.forEach((inst, k) => {
      const seg = of.get(inst.id); const m = seg === undefined ? null : segs.get(seg);
      this.posed[k] = m ? m.clone().multiply(this.rest[k]!) : this.rest[k]!.clone();
      this.write(k);
    });
    this.afterWrite();
  }

  // ── 조립 단계: n단계까지 쌓인 모습만 보인다 (null이면 전부)
  private hidden: boolean[] = [];
  setStep(n: number | null) {
    if (!this.parts) return;
    this.parts.instances.forEach((inst, k) => {
      const h = n !== null && inst.step != null && inst.step > n;
      if (h !== !!this.hidden[k]) { this.hidden[k] = h; this.write(k); }
    });
    this.afterWrite();
  }
  private write(k: number) {
    const m = this.hidden[k] ? ZERO : this.posed[k]!;
    for (const s of this.slots[k]!) {
      if (s.mesh instanceof InstancedMesh) { s.mesh.setMatrixAt(s.slot, m); s.mesh.instanceMatrix.needsUpdate = true; }
      else { s.mesh.matrixAutoUpdate = false; s.mesh.matrix.copy(this.posed[k]!); s.mesh.visible = !this.hidden[k]; s.mesh.matrixWorldNeedsUpdate = true; }
    }
  }
  private afterWrite() {
    for (const o of new Set(this.slots.flat().map((s) => s.mesh))) if (o instanceof InstancedMesh) { o.computeBoundingSphere(); o.computeBoundingBox(); }
    if (this.selected !== null) this.select(this.selectedId);
    this.dirty = true;
  }

  // ── 핀
  pinWorld(p: Pin): Vector3 | null {
    // 표면 핀 (부품 id 없음): localPoint가 모델 좌표
    if (!p.partId && this.root) return new Vector3(...p.localPoint).applyMatrix4(this.root.matrixWorld);
    const k = this.indexOfId.get(p.partId);
    if (k === undefined || !this.root) return null;
    return new Vector3(...p.localPoint).applyMatrix4(this.root.matrixWorld.clone().multiply(this.posed[k]!));
  }

  /** 스냅샷 (PNG data URL) */
  snapshot(): string { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.controls.dispose();
    this.root?.traverse((o) => { if (o instanceof Mesh) { o.geometry.disposeBoundsTree?.(); o.geometry.dispose(); } });
    this.renderer.dispose(); this.renderer.domElement.remove();
  }

  // ── 내부
  private indexOfHit(o: Mesh, instanceId?: number): number | undefined {
    const idx = (o.userData?.instances ?? o.parent?.userData?.instances) as number[] | undefined;
    return o instanceof InstancedMesh ? idx?.[instanceId ?? -1] : idx?.[0];
  }
  private instanceWorld(o: Mesh, slot?: number): Matrix4 {
    if (o instanceof InstancedMesh && slot !== undefined) { const m = new Matrix4(); o.getMatrixAt(slot, m); return o.matrixWorld.clone().multiply(m); }
    return o.matrixWorld.clone();
  }
  private boxOf(id: string): Box3 | null {
    const k = this.indexOfId.get(id); const s = k === undefined ? undefined : this.slots[k]?.[0];
    if (!s) return null;
    const g = s.mesh.geometry; if (!g.boundingBox) g.computeBoundingBox();
    return g.boundingBox!.clone().applyMatrix4(s.mesh instanceof InstancedMesh ? this.instanceWorld(s.mesh, s.slot) : s.mesh.matrixWorld);
  }
  private tint = new Map<number, Color>();
  private base = new Map<string, Color>();
  private repaint(k: number) {
    const t = this.tint.get(k); const sel = this.selected === k;
    for (const s of this.slots[k] ?? []) {
      const key = `${s.mesh.uuid}:${s.slot}`;
      if (s.mesh instanceof InstancedMesh && s.mesh.instanceColor) {
        if (!this.base.has(key)) { const c = new Color(); s.mesh.getColorAt(s.slot, c); this.base.set(key, c); }
        const c = this.base.get(key)!.clone();
        if (t) c.lerp(t, 0.75);
        if (sel) c.lerp(HIGHLIGHT, 0.65);
        s.mesh.setColorAt(s.slot, c); s.mesh.instanceColor.needsUpdate = true;
      } else {
        const m = s.mesh.material as MeshStandardMaterial;
        if (!this.base.has(key)) this.base.set(key, m.emissive.clone());
        m.emissive.copy(sel ? HIGHLIGHT.clone().multiplyScalar(0.5) : t ? t.clone().multiplyScalar(0.45) : this.base.get(key)!);
      }
    }
  }
  private resize() {
    const w = this.host.clientWidth || 1; const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }
  private tick() {
    if (this.anim) {
      const t = Math.min(1, (performance.now() - this.anim.t0) / this.anim.ms); const e = 1 - (1 - t) ** 3;
      const lerp = (a: Vec3, b: Vec3) => a.map((v, i) => v + (b[i]! - v) * e) as Vec3;
      const { from, to } = this.anim;
      this.camera.position.set(...lerp(from.position, to.position)); this.controls.target.set(...lerp(from.target, to.target));
      if (t >= 1) this.anim = null;
      this.dirty = true;
    }
    if (this.controls.update()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    if (this.onFrame) this.onFrame(this.screenPins());
  }
  private screenPins(): ScreenPin[] {
    const w = this.host.clientWidth; const h = this.host.clientHeight;
    const toCam = new Vector3();
    return this.pins.map((p) => {
      const v = this.pinWorld(p);
      if (!v) return { ...p, x: 0, y: 0, visible: false, behind: false };
      toCam.copy(this.camera.position).sub(v);
      const q = v.clone().project(this.camera);
      const visible = q.z < 1 && Math.abs(q.x) <= 1.05 && Math.abs(q.y) <= 1.05;
      // 가려졌는지: 카메라 → 핀 사이에 다른 부품이 있으면 흐리게
      let behind = false;
      if (visible && this.root) {
        const ray = new Raycaster(this.camera.position, v.clone().sub(this.camera.position).normalize(), 0, toCam.length() - 1.5);
        // 핀이 붙은 부품 자신은 빼고 본다 (핀 점이 부품 표면 · 안쪽에 있으니까)
        const own = this.indexOfId.get(p.partId);
        behind = ray.intersectObject(this.root, true).some((h) => this.indexOfHit(h.object as Mesh, h.instanceId) !== own);
      }
      return { ...p, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h, visible, behind };
    });
  }
}

const round = (v: Vec3): Vec3 => v.map((x) => Math.round(x * 100) / 100) as Vec3;
