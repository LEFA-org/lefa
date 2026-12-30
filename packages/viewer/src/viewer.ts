// LEFA 3D 뷰어 — model.glb(EXT_mesh_gpu_instancing)를 그리고, 부품을 안정 ID로 고르고, 주석 핀 위치와 포즈를 다룬다.
// 브라우저 전용. 인스턴스 순서 규칙: 노드 안의 인스턴스는 parts.json 인덱스 오름차순 (= node.extras.instances)
import {
  NeutralToneMapping, PCFSoftShadowMap, ShadowMaterial, PlaneGeometry, Box3, Box3Helper, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MOUSE, TOUCH, type Object3D,
  BufferGeometry, MeshBasicMaterial, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
  FloatType, LinearSRGBColorSpace, Quaternion, UnsignedByteType, type Intersection, type Material, type MeshStandardMaterial, type Side,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import { isHeavyModel, type EdgeMode } from './edge-look';
import { PartEdges } from './edges';
import { LensPipeline, type LensPolicy, type LensView } from './lens';
import { PHOTO_CONFIG } from './photo-config';
import { PhotoCamera } from './photo-camera';
import {
  ShotError, ViewStack, classifyCaptureError, clampFov, clampOrthoZoom, containRegion, focusDistance, frameScale, lensDistance, orthoHalfHeight, paintPhotoBackground, planCapture, shotFov, viewFov,
  type CaptureLimits, type CaptureOptions, type CaptureResult, type FocusResult, type LensName, type PhotoLook, type ShotCamera, type ShotView,
} from './photo';
import { chromeEnvironment, partBoxes, plasticMaterial, setBevel, studioEnvironment, type PartLook } from './plastic';
import { ABS, REALISM, surfaceKey, surfaceOf, type Quality, type Surface } from './realism';
import { segmentMatrices, segmentOf, type JointAngles } from './pose';
import { cinematicStrength, cinematicTint, HIGHLIGHT_LOOK, rimMaterial, setRimAmount, type HighlightLookName } from './highlight-look';
import { FLOOR_DEFAULT, OUTLINE_COLOR, OUTLINE_STENCIL, outlineMaskMaterial, outlineMaterial, SceneLights, updateOutline, XRAY_EDGE, XRAY_STENCIL, xrayMaterial, type LightRig } from './scene-look';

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
/** Media Lab v2 장면 상태 (media-scene evaluate의 ModelState.instances): 원래 자리에서 옮긴 만큼 (모델 공간 mm) · 부품 원점 기준 회전 · 보임 · 비치는 정도(X-ray, 없으면 그대로) */
export type InstanceState = { offset: Vec3; rotation: [number, number, number, number]; visible: boolean; opacity?: number };
/** look 없음 = 예전 외곽선 look. look 'cinematic' = 촬영 조명 느낌 (외곽선 없이 노출 · 림 라이트, 나머지는 같은 색을 어둡게 — highlight-look). strength 0..1 (없으면 1).
 * color · outline · viewing은 look 없는 강조에만: color면 외곽선을 그 색으로 · 부품도 그 색 쪽으로, outline false면 외곽선 없이.
 * viewing(관람 장면)은 color가 없으면 부품 색을 그대로 두고, 외곽선을 얇게 그린다 */
export type SceneHighlight = { ids: string[]; dimOthers: number; amount: number; look?: HighlightLookName; strength?: number; color?: string; outline?: boolean; viewing?: boolean };
/**
 * 관람 장면 (PRD R17): 카메라(getShotCamera가 준 값)와 강조. camera는 aspect 화면비 틀 기준이라 저장할 때의 aspect를 함께 둔다 (없으면 지금 화면).
 * highlight = 강조할 인스턴스 ID (비었거나 없으면 카메라만), outline 기본 true, color 없으면 뷰어의 기본 강조색, othersOpacity = 강조하지 않은 부품의 불투명도 0..1 (기본 1)
 */
export type SceneView = { camera: ShotCamera; aspect?: number; highlight?: string[]; outline?: boolean; color?: string; othersOpacity?: number };
/** Media Lab v2 한 프레임 (media-scene evaluate의 SceneFrame에서): 카메라 · 빛 · 부품 상태 · 강조. 미리보기와 내보내기가 같은 함수로 그린다 */
export type SceneFrameView = {
  camera: CameraState & { near: number; far: number; /** true = 이 프레임은 모델보다 훨씬 넓은 자리를 담는다 (조립 "퍼져서 모이기"의 바닥에 펼친 부품): 모델 크기로 정한 거리 한도를 걸지 않는다 */ wide?: boolean };
  lights: LightRig | null;
  instances: Record<string, InstanceState> | null;
  highlight: SceneHighlight | null;
  /** 렌즈 효과 (S11 — 피사계 심도 · 속도 블러): 이 프레임에 켜질 때만. 없으면 평소 그림 (셰이더 패스 0) */
  lens?: LensView;
};
/** 끌어서 다루기: 끔 · 돌리기(Orbit) · 옮기기(Move). 휠은 둘 다 가까이 · 멀리 */
export type Navigation = 'off' | 'orbit' | 'pan';
export type { LightRig, EdgeMode, Quality };
/** Photo Mode (PM-03 · 04): 카메라의 한 구도 — 위치 · 시야각에 롤 · 직교(확대율)까지. 이전 구도 스택이 이 값을 쌓는다 */
export type ViewState = { camera: CameraState; roll: number; ortho: number | null };

type Slot = { mesh: InstancedMesh | Mesh; slot: number };
const HIGHLIGHT = new Color('#ff5a4d');
/** 조립 단계 (10-03): 이번 단계에 새로 들어온 부품의 테두리 · 앞 단계까지 쌓인 부분을 눌러 두는 색과 정도 */
const STEP_OUTLINE = new Color('#ffc233');
const STEP_DIM = new Color('#6b7080');
const STEP_DIM_AMOUNT = 0.62;
/** 강조(ML-016)한 부품을 살짝 밝게 — 색을 바꾸지 않고 흰색 쪽으로 조금 */
const EMPHASIS = new Color('#ffffff');
const EMPHASIS_AMOUNT = 0.16;
/** 장면 강조색(SceneHighlight.color)을 부품 색에 섞는 정도 (TBD) */
const SCENE_TINT = 0.5;
const ZERO = new Matrix4().makeScale(0, 0, 0);

/** 부품 상태 → 그리는 법 (ML-102): 숨김이 먼저, 보이는데 opacity < 1이면 비치게(alpha 0..1), 아니면 그대로 */
export function partLook(s: InstanceState | null | undefined): { hidden: boolean; alpha: number | null } {
  if (!s) return { hidden: false, alpha: null };
  if (!s.visible) return { hidden: true, alpha: null };
  return { hidden: false, alpha: s.opacity !== undefined && s.opacity < 1 ? Math.max(0, s.opacity) : null };
}

/**
 * 비치게 그릴 부품을 메시 · 정도별로 묶는다: 메시마다 [alpha, (부품, 자리)[]] — alpha는 0.01 단위 (한 메시에 묶음이 많아지지 않게), 진한 것부터.
 * 묶음마다 투명 쌍둥이 하나 — 원래 메시의 그 자리는 크기 0으로 비운다
 */
export function ghostGroups<M>(ghost: ReadonlyMap<number, number>, slotsOf: (k: number) => readonly { mesh: M; slot: number }[]): Map<M, [number, { k: number; slot: number }[]][]> {
  const by = new Map<M, Map<number, { k: number; slot: number }[]>>();
  for (const [k, a] of ghost) {
    const alpha = Math.round(a * 100) / 100;
    for (const s of slotsOf(k)) {
      let m = by.get(s.mesh); if (!m) { m = new Map(); by.set(s.mesh, m); }
      const l = m.get(alpha); if (l) l.push({ k, slot: s.slot }); else m.set(alpha, [{ k, slot: s.slot }]);
    }
  }
  return new Map([...by].map(([mesh, m]) => [mesh, [...m].sort((x, y) => y[0] - x[0])]));
}
/** 외곽선 한 벌 (강조 · X-ray 가장자리): 그리는 메시마다 [실루엣 가리개, 외곽선] 쌍둥이 · 재질 · 색 · 스텐실 값 */
type Silhouette = { twins: Map<Mesh, [Mesh, Mesh]>; mat: MeshBasicMaterial | null; mask: MeshBasicMaterial | null; color: Color; stencil: number };
/** 카메라가 움직이는 동안 핀 가림을 다시 보는 간격 — 멈추면 바로 한 번 더 본다 */
const OCCLUSION_MS = 100;
/** 이보다 삼각형이 많으면 보이는 부품도 밑면 튜브를 빼고 그린다 (안에 묻힌 부품은 몸통만 그린 뒤로 센다) */
const FULL_DETAIL_TRIANGLES = 2_000_000;

/**
 * 안에 묻힌 부품을 몸통만 (litor-pack extras.levels — 온전 · 튜브 없이 · 몸통만, 앞의 것이 뒤의 것의 앞부분).
 * 한 부품 종류 · 색 묶음마다 온전한 묶음(full)과 같은 형상 버퍼를 앞부분만 그리는 쌍둥이(body)를 둔다.
 * 완성 모습에서는 밖에서 안 보이는 복사본(analysis.json 가시성 0)이 body로, 조립 단계 · 포즈에서는 드러나므로 모두 full로.
 * 그리지 않는 복사본을 크기 0으로 남기면 정점 계산은 그대로라, 묶음마다 그리는 것만 앞에 모아 count로 자른다
 */
type Simplified = { full: InstancedMesh; body: InstancedMesh; members: number[]; color: Map<number, Color> };

/**
 * GPU ID 버퍼 (05-12): 부품마다 번호(parts.json 인덱스 + 1)를 색으로 칠한 장면을 화면 밖에 그린다.
 * 고르기 · 핀 가림은 레이캐스트 대신 그 픽셀을 읽는다. 장면이 바뀐 뒤 처음 읽을 때만 다시 그린다.
 * float 렌더 타깃을 쓸 수 있으면(WebGL2 + EXT_color_buffer_float) 알파에 카메라 깊이를 함께 적어 가림을 깊이로 판정한다
 */
class IdBuffer {
  readonly scene = new Scene();
  readonly target: WebGLRenderTarget;
  readonly depth: boolean;
  private twins: [Mesh, Mesh][] = []; // [원래 메시, ID 메시]
  private mats = new Map<Side, MeshBasicMaterial>();
  private owned: Material[] = [];
  private px: Float32Array | Uint8Array;
  fresh = false;

  constructor(r: WebGLRenderer, slots: Slot[][], extra: InstancedMesh[] = []) {
    this.depth = r.capabilities.isWebGL2 && r.extensions.has('EXT_color_buffer_float');
    this.target = new WebGLRenderTarget(1, 1, { type: this.depth ? FloatType : UnsignedByteType });
    this.px = this.depth ? new Float32Array(4) : new Uint8Array(4);
    const meshes = new Map<Mesh, number>(); // 그리는 메시 → (인스턴싱이 아니면) 그 부품의 인덱스
    slots.forEach((ss, k) => ss.forEach((s) => meshes.set(s.mesh, k)));
    for (const o of extra) if (!meshes.has(o)) meshes.set(o, -1);
    for (const [o, k] of meshes) {
      // 투명 부품도 막는 것으로 본다 (레이캐스트와 같음). 면 방향은 원래 재질을 따른다
      const side = (o.material as Material).side;
      if (o instanceof InstancedMesh) {
        const t = new InstancedMesh(o.geometry, this.mat(side), o.instanceMatrix.count);
        t.instanceMatrix = o.instanceMatrix; // 같은 버퍼 — 포즈 · 단계(크기 0)가 그대로 따라온다
        t.instanceColor = new InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count * 3), 3);
        this.syncIds(o, t);
        this.add(o, t);
      } else {
        const m = this.material(side);
        m.color.setRGB(...encode(k + 1), LinearSRGBColorSpace);
        this.add(o, new Mesh(o.geometry, m));
      }
    }
  }
  /** 묶음 안 순서대로 부품 번호를 칠한다 (안에 묻힌 부품을 몸통만 그리는 묶음은 단계 · 포즈에 따라 순서가 바뀐다) */
  private syncIds(o: InstancedMesh, t: InstancedMesh) {
    const idx = (o.userData?.instances ?? o.parent?.userData?.instances) as number[];
    const ids = t.instanceColor!.array as Float32Array;
    idx.forEach((k, slot) => ids.set(encode(k + 1), slot * 3));
    t.instanceColor!.needsUpdate = true; t.count = o.count; t.userData.layout = o.userData.layout;
  }
  private mat(side: Side) {
    let m = this.mats.get(side);
    if (!m) { m = this.material(side); this.mats.set(side, m); }
    return m;
  }
  private material(side: Side) {
    const m = new MeshBasicMaterial({ side, toneMapped: false });
    // 알파 = 카메라 앞쪽으로 잰 깊이 (불투명이라 섞이지 않고 그대로 남는다)
    if (this.depth) m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vIdDepth;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vIdDepth = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vIdDepth;\nvoid main() {').replace(/}\s*$/, '  gl_FragColor.a = vIdDepth;\n}');
    };
    this.owned.push(m);
    return m;
  }
  private add(o: Mesh, t: Mesh) { t.matrixAutoUpdate = false; t.matrixWorldAutoUpdate = false; this.twins.push([o, t]); this.scene.add(t); }

  setSize(w: number, h: number) { this.target.setSize(w, h); this.fresh = false; }

  /** 지금 장면 그대로 다시 그린다 (원래 장면의 matrixWorld가 최신이어야 한다) */
  draw(r: WebGLRenderer, camera: PerspectiveCamera) {
    for (const [o, t] of this.twins) {
      t.matrixWorld.copy(o.matrixWorld); t.visible = o.visible;
      if (o instanceof InstancedMesh && t instanceof InstancedMesh) {
        t.boundingSphere = o.boundingSphere; t.boundingBox = o.boundingBox;
        if (t.userData.layout !== o.userData.layout) this.syncIds(o, t);
      }
    }
    const clear = r.getClearColor(new Color()); const alpha = r.getClearAlpha(); const prev = r.getRenderTarget();
    r.setRenderTarget(this.target); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, camera);
    r.setRenderTarget(prev); r.setClearColor(clear, alpha);
    this.fresh = true;
  }

  /** (x, y) 픽셀의 부품 번호(0 = 아무것도 없음)와 깊이(없으면 null). 화면 좌표는 요소 기준 px */
  read(r: WebGLRenderer, x: number, y: number): { id: number; depth: number | null } {
    const W = this.target.width, H = this.target.height;
    // 픽셀 (i, j)는 [i, i+1) 구간 — 반올림하면 반 픽셀 어긋나 경계의 핀을 옆 부품으로 읽는다
    const px = Math.max(0, Math.min(W - 1, Math.floor(x))), py = Math.max(0, Math.min(H - 1, H - 1 - Math.floor(y)));
    r.readRenderTargetPixels(this.target, px, py, 1, 1, this.px);
    const b = (i: number) => (this.depth ? Math.round(this.px[i]! * 255) : this.px[i]!);
    return { id: b(0) | (b(1) << 8) | (b(2) << 16), depth: this.depth ? this.px[3]! : null };
  }

  dispose() { this.target.dispose(); for (const m of this.owned) m.dispose(); for (const [, t] of this.twins) if (t instanceof InstancedMesh) t.dispose(); }
}

/** 번호 → 8비트씩 RGB (0~1). 렌더 타깃이 선형이라 그대로 바이트(또는 바이트/255)가 된다 */
const encode = (n: number): [number, number, number] => [(n & 255) / 255, ((n >> 8) & 255) / 255, ((n >> 16) & 255) / 255];

export class ModelViewer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PhotoCamera(40, 1, 1, 10000);
  readonly controls: OrbitControls;
  private root: Object3D | null = null;
  private parts: PartsFile | null = null;
  private rig: RigFile | null = null;
  private slots: Slot[][] = []; // parts.json 인덱스 → 그려지는 자리
  private rest: Matrix4[] = []; // parts.json 인덱스 → 정지 변환
  private posed: Matrix4[] = [];
  private indexOfId = new Map<string, number>();
  private selected = new Set<number>(); // 고른 순서대로
  private selectBoxes: Box3Helper[] = [];
  private home: CameraState | null = null;
  private autoHome: CameraState | null = null;
  private bounds: Box3 | null = null;
  private raf = 0;
  private dirty = true;
  private ro: ResizeObserver;
  /** 진행 중인 카메라 전환. roll(라디안) · zoom(직교 확대율)은 함께 바꿀 때만 [처음, 끝] */
  private anim: { from: CameraState; to: CameraState; t0: number; ms: number; roll: [number, number] | null; zoom: [number, number] | null } | null = null;
  /** 손으로 끄는 중 (controls의 start ~ end) · 이번 손짓을 이미 알렸는지 · 우리가 controls.update()를 부르는 중 (그때의 change는 손짓이 아니다) */
  private held = false;
  private navigated = false;
  private selfUpdate = false;
  private pinList: Pin[] = [];
  /** 핀을 바꾸면 다음 프레임에 화면 위치를 다시 알린다 (카메라가 그대로여도) */
  get pins(): Pin[] { return this.pinList; }
  set pins(p: Pin[]) { this.pinList = p; this.dirty = true; this.behindOf.clear(); this.occAt = -Infinity; }
  onFrame: ((pins: ScreenPin[]) => void) | null = null;
  /** 핀 가림 판정: GPU ID 버퍼(기본) · 레이캐스트(성능 측정 · 정확도 비교용). 부품 id가 없는 표면 핀은 늘 레이캐스트 */
  pinOcclusion: 'gpu' | 'ray' = 'gpu';
  private ids: IdBuffer | null = null;
  private simplified: Simplified[] = [];
  private inside = new Set<number>(); // 밖에서 안 보이는 부품 (parts.json 인덱스)
  private stepNow: number | null = null;
  private posedNow = false;
  private behindOf = new Map<number, boolean>(); // 핀 번호 → 마지막 가림 판정
  private occAt = -Infinity;
  private occPending = false;
  private lights: SceneLights;
  private partEdges = new PartEdges();
  private edgeMode: EdgeMode = 'off';
  private partMeshes: Mesh[] = [];
  private triangles = 0;
  private drawSize = new Vector2();
  private edgesHeld = false; // 큰 모델에서 움직이는 동안 테두리를 숨겼다
  private lastView = new Matrix4();
  private casters: InstancedMesh[] = [];
  private shadowSig = '';
  private floor: Mesh | null = null;
  private floorLook: { opacity: number; color: string } = FLOOR_DEFAULT;
  private resolutionScale = 1;
  /** 둥근 모서리: 모든 부품 재질이 같이 쓰는 uniform (x 폭 mm, y 세기). 켜고 끄기는 재질의 #define (setQuality) */
  private bevel = { value: new Vector2(REALISM.bevel.widthMm, REALISM.bevel.strength) };
  private qualityNow: Quality = 'standard';
  private pmrem: PMREMGenerator;
  private chromeEnv: WebGLRenderTarget | null = null;

  constructor(readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true }); // stencil: 강조 외곽선 (scene-look)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // 모델이 바뀔 때만 다시 그린다 (shadowSignature) — 카메라만 도는 동안은 그림자 지도를 그대로 쓴다
    this.renderer.toneMapping = NeutralToneMapping; // ACES는 채도를 죽인다 — 레고 색은 진하다
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    host.appendChild(this.renderer.domElement);
    this.pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(studioEnvironment(), 0.02).texture;
    this.lights = new SceneLights(this.scene);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.autoRotateSpeed = 1.5;
    this.controls.addEventListener('start', () => { this.held = true; this.navigated = false; });
    this.controls.addEventListener('change', () => { this.dirty = true; if (this.held && !this.selfUpdate) this.userNavigated(); });
    this.controls.addEventListener('end', () => { this.held = false; this.onNavigateEnd?.(this.getCamera()); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    // 촬영이 컨텍스트 손실을 오류 코드로 구분한다 (기존 동작은 그대로 — 막지 않고 알기만)
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.resize();
    const loop = () => { this.raf = requestAnimationFrame(loop); this.tick(); };
    loop();
  }

  /** visibility: analysis.json의 부품 id → 밖에서 보이는 정도. 0인 부품은 완성 모습에서 몸통만 그린다 */
  async load(glbUrl: string, manifest: Manifest, parts: PartsFile, rig: RigFile | null, onProgress?: (f: number) => void, visibility?: Record<string, number> | null): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(glbUrl, (e) => e.total && onProgress?.(e.loaded / e.total));
    this.parts = parts; this.rig = rig;
    this.indexOfId = new Map(parts.instances.map((i, k) => [i.id, k]));
    this.rest = parts.instances.map((i) => new Matrix4().fromArray(i.transform));
    this.posed = this.rest.map((m) => m.clone());
    this.slots = parts.instances.map(() => []);
    // 겉면 (R1): parts.json의 색 번호 · 이름과 부품 이름으로. 한 묶음에 겉면이 섞여 있으면 겉면마다 묶음을 나눈다
    const colorOf = new Map(parts.colors.map((c) => [c.code, c]));
    const surfaces = parts.instances.map((i) => surfaceOf(colorOf.get(i.color), parts.parts[i.part]));
    const surfaceOfMesh = splitBySurface(gltf.scene, (k) => surfaces[k] ?? ABS);
    gltf.scene.updateMatrixWorld(true);
    const seen = new Set<BufferGeometry>();
    gltf.scene.traverse((o) => {
      const idx = (o.userData?.instances ?? o.parent?.userData?.instances) as number[] | undefined;
      if (!(o instanceof Mesh) || !idx) return;
      // indirect: 인덱스 버퍼의 순서를 그대로 둔다 — 단계(extras.levels)는 그 앞부분이다
      if (!seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.computeBoundsTree({ indirect: true }); }
      o.castShadow = o.receiveShadow = true;
      this.partMeshes.push(o);
      const levels = (o.userData?.levels ?? o.parent?.userData?.levels) as number[] | undefined;
      const look: PartLook = { bevel: this.bevel, ...partBoxes(o.geometry.getAttribute('position'), o.geometry.index, levels) };
      const surface = surfaceOfMesh.get(o) ?? ABS;
      o.material = Array.isArray(o.material) ? o.material.map((m) => plasticMaterial(m, surface, look)) : plasticMaterial(o.material, surface, look);
      if (o instanceof InstancedMesh) {
        idx.forEach((k, slot) => this.slots[k]?.push({ mesh: o, slot }));
        if (!o.instanceColor) return;
        (o.material as MeshStandardMaterial).vertexColors = false;
      } else if (idx[0] !== undefined) this.slots[idx[0]]!.push({ mesh: o, slot: -1 });
    });
    // 크롬은 자기 환경(어두운 방 + 밝은 띠)을 비춘다 — 크롬이 있을 때만 한 번 만든다
    const chrome = this.partMeshes.flatMap((o) => (Array.isArray(o.material) ? o.material : [o.material])).filter((m) => m.userData.finish === 'chrome') as MeshStandardMaterial[];
    if (chrome.length) {
      this.chromeEnv ??= this.pmrem.fromScene(chromeEnvironment(), 0.01);
      for (const m of chrome) m.envMap = this.chromeEnv.texture;
    }
    this.root = gltf.scene;
    this.scene.add(gltf.scene);
    this.setQuality(this.qualityNow);
    this.inside = new Set(visibility ? parts.instances.flatMap((i, k) => (visibility[i.id] === 0 ? [k] : [])) : []);
    this.simplify(gltf.scene);
    this.triangles = manifest.counts.triangles;
    this.setEdges(this.edgeMode);
    if (this.slots.some((s) => s.length)) { this.ids = new IdBuffer(this.renderer, this.slots, this.simplified.map((g) => g.body)); this.resize(); }
    const b = manifest.model.bounds;
    const c = new Vector3(...b.min).add(new Vector3(...b.max)).multiplyScalar(0.5);
    const size = new Vector3(...b.max).sub(new Vector3(...b.min)).length();
    this.camera.near = size / 500; this.camera.far = size * 20; this.camera.updateProjectionMatrix();
    const dist = size / 2 / Math.tan((this.camera.fov * Math.PI) / 360) * 1.05;
    const dir = new Vector3(1, 0.6, 1.25).normalize();
    this.home = { position: c.clone().addScaledVector(dir, dist).toArray() as Vec3, target: c.toArray() as Vec3, fov: 40 };
    this.autoHome = this.home; this.bounds = new Box3(new Vector3(...b.min), new Vector3(...b.max));
    this.lights.fit(c, size / 2);
    this.placeFloor(b.min[1], c, size);
    this.orbitMax = size * 6; this.controls.maxDistance = this.orbitMax; this.controls.minDistance = size / 60;
    this.setCamera(this.home);
  }

  get instanceCount() { return this.parts?.instances.length ?? 0; }

  // ── 테두리 (Edges): 부품의 단단한 모서리에 어두운 선. 처음은 끔 (Media Lab · 성능 측정은 그대로) — 작품 화면이 얇게 · 주인 기본값 · 이 기기에서 고른 것을 넘긴다
  /** 지금 그리는 단계 */
  get edges(): EdgeMode { return this.edgeMode; }
  /** 아주 큰 모델 (삼각형 EDGE_HEAVY_TRIANGLES 넘음): 화면이 처음에 테두리를 끄고 이유를 알린다. 뷰어는 넘긴 단계를 그대로 그린다 */
  get heavy(): boolean { return isHeavyModel(this.triangles); }
  /** 테두리 단계를 바꾼다. 처음 켤 때 부품 형상마다 선 형상을 만든다 (끄면 아무것도 만들지 않는다). 불러오기 전에 불러도 된다 */
  setEdges(mode: EdgeMode) {
    this.edgeMode = mode;
    if (mode !== 'off' && this.root && !this.partEdges.attached) this.partEdges.attach(this.partMeshes);
    this.partEdges.setMode(mode);
    this.dirty = true;
  }
  // ── 품질 (R5): Standard = #130까지의 모습, Realistic = + 둥근 모서리. 처음은 Standard (Media Lab · 성능 측정 · 스냅샷은 그대로) —
  // 작품 화면이 기기 · 모델로 정한 것(realism.ts autoQuality)을 넘긴다. 바꾸면 부품 셰이더를 한 번 다시 만든다 (불러오기 전에 불러도 된다)
  get quality(): Quality { return this.qualityNow; }
  setQuality(q: Quality) {
    this.qualityNow = q;
    // X-ray 쌍둥이 · 몸통만 묶음도 부품 메시 아래에 있거나 같은 재질을 쓴다
    this.root?.traverse((o) => { if (o instanceof Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) setBevel(m, q === 'realistic'); });
    this.dirty = true;
  }
  /** 지금 몸통만 그리는 복사본 수 (안에 묻힌 부품, 완성 모습일 때만) */
  get simplifiedCopies() { return this.simplified.reduce((n, g) => n + g.body.count, 0); }

  // ── 카메라
  getCamera(): CameraState {
    return { position: this.camera.position.toArray() as Vec3, target: this.controls.target.toArray() as Vec3, fov: this.camera.fov };
  }
  /**
   * 카메라를 옮긴다. ms > 0이면 위치 · 보는 점 · 시야각(주면 롤 · 직교 확대율도)을 그 시간 동안 함께 바꾼다. 다시 부르거나 사람이 직접 끌면 이전 전환은 그 자리에서 멈춘다
   */
  setCamera(c: CameraState, ms = 0, o: { roll?: number; zoom?: number } = {}) {
    if (this.reducedMotion) ms = 0;
    const from = this.getCamera();
    const roll = o.roll === undefined ? null : this.rollTo(o.roll);
    const zoom = o.zoom === undefined ? null : clampOrthoZoom(o.zoom);
    const fov = Number.isFinite(c.fov) ? c.fov : from.fov; // 저장값에 시야각이 없으면 그대로
    this.anim = null;
    if (roll !== null) this.rollAnim = null;
    this.dropMomentum();
    if (ms > 0) {
      this.anim = { from, to: { ...c, fov }, t0: performance.now(), ms, roll: roll === null ? null : [this.rollRad, roll], zoom: zoom === null ? null : [this.orthoZoomV, zoom] };
      return;
    }
    this.camera.position.set(...c.position); this.controls.target.set(...c.target);
    this.setCameraFov(fov);
    if (roll !== null) this.rollRad = roll;
    if (zoom !== null) this.orthoZoomV = zoom;
    this.updateControls(); this.dirty = true;
    if (this.orthoOn) this.syncOrtho(true);
  }
  private setCameraFov(fov: number) { if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }
  /** 끌다 남은 감쇠(미끄러짐)를 버린다 — 남아 있으면 옮긴 자리에서 조금 더 밀린다 */
  private dropMomentum() {
    if (!this.controls.enableDamping) return;
    const position = this.camera.position.clone(); const target = this.controls.target.clone();
    this.controls.enableDamping = false; this.updateControls(); this.controls.enableDamping = true;
    this.camera.position.copy(position); this.controls.target.copy(target);
  }
  /** 사람이 직접 돌리기 · 확대 · 옮기기로 카메라를 움직였다: 전환을 멈추고 손짓마다 한 번 알린다 */
  private userNavigated() {
    this.anim = null; this.rollAnim = null;
    if (this.navigated) return;
    this.navigated = true; this.onNavigateStart?.();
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
  /** 천천히 돌기 (S1 · SHW-07): 한 바퀴에 40초쯤. 끌고 있는 동안은 OrbitControls가 알아서 멈춘다 */
  get autoRotate() { return this.controls.autoRotate; }
  set autoRotate(on: boolean) { this.controls.autoRotate = on; this.dirty = true; }
  /** 한 바퀴: 느리게 80초 · 보통 40초 · 빠르게 20초쯤 */
  set rotateSpeed(s: 'slow' | 'medium' | 'fast') { this.controls.autoRotateSpeed = s === 'slow' ? 0.75 : s === 'fast' ? 3 : 1.5; }
  /**
   * Media Lab 편집기 뷰포트 도구 (MLE01 Orbit · Move): 끌면 돌리기 또는 옮기기, 휠은 가까이 · 멀리. 끄면 카메라는 부르는 쪽(장면)이 정한다.
   * 놓는 순간의 카메라를 onNavigateEnd로 알린다 — 미끄러짐(damping)은 끈다 (놓은 자리 = 저장할 자리)
   */
  set navigation(n: Navigation) {
    const c = this.controls;
    c.enabled = n !== 'off';
    if (n === 'off') return;
    c.enableDamping = false; c.autoRotate = false; c.enableRotate = true; c.enablePan = true; c.enableZoom = true;
    c.mouseButtons = n === 'pan' ? { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE } : { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    c.touches = n === 'pan' ? { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE } : { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
  }
  /**
   * 사람이 직접 돌리기 · 확대 · 옮기기를 시작해 카메라가 실제로 움직인 순간 (누르기만 한 것 · 앱이 옮긴 것은 아니다). 진행 중이던 전환은 이미 멈췄다.
   * 휠은 한 칸마다 온다. 투어를 일시 정지하는 데 쓴다
   */
  onNavigateStart: (() => void) | null = null;
  /** 움직임 줄이기 (PRD R18): true면 모든 카메라 전환(setCamera · setRoll · 접사 · 장면 적용 …)의 시간을 0으로 */
  reducedMotion = false;
  /** 끌기 · 휠을 마친 뒤의 카메라 (navigation이 켜져 있을 때) */
  onNavigateEnd: ((c: CameraState) => void) | null = null;
  /** 화면 픽셀의 이 비율로 그린다 (0.5 = 미리보기 반 해상도, R-02). 고르기 · 핀 가림은 그대로 CSS 픽셀 */
  setResolutionScale(k: number) {
    const v = Math.max(0.25, Math.min(1, k));
    if (v === this.resolutionScale) return;
    this.resolutionScale = v;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * v); this.resize();
  }
  /** 장면 빛 (ML-018 — media-scene lightRig). null이면 뷰어의 기본 빛 */
  /**
   * 빛이 장면 안 조명 키프레임으로 움직이는 동안 그림자를 다시 그리는 최소 방위 · 고도 변화 (도, 0 = 매번 정확히). 미리보기만 켠다 — 내보내기 · 공개 뷰어는 0이라 프레임마다 정확히 그린다.
   * 켜면 그림자를 던지는 첫 빛의 방향이 이 격자로 맞춰져 (snapDirection) 같은 프레임은 같은 그림이다
   */
  setShadowStep(deg: number) { this.lights.setStep(deg); }
  setLights(rig: LightRig | null) { this.rigNow = rig; this.lights.apply(rig); this.setFloorLook(rig?.floor ?? FLOOR_DEFAULT); this.dirty = true; }
  /** 바닥 그림자의 불투명도 · 색 (장면 빛이 정한다 — 어두운 배경에서 그림자가 배경에 묻히지 않게). 모델을 다시 올려도 이어진다 */
  private setFloorLook(look: { opacity: number; color: string }) {
    this.floorLook = look;
    const m = this.floor?.material as ShadowMaterial | undefined;
    if (m) { m.opacity = look.opacity; m.color.set(look.color); }
  }
  /** Media Lab v2 한 프레임: 카메라(보이는 거리 포함) · 빛 · 부품 상태 · 강조. 편집기 미리보기와 내보내기가 이것 하나로 그린다 */
  /** 손으로 돌릴 때의 가장 먼 거리 (모델 크기 기준). 장면 프레임이 wide면 그 프레임 동안만 푼다 */
  private orbitMax = Infinity;
  showSceneFrame(f: SceneFrameView) {
    this.controls.maxDistance = f.camera.wide ? Infinity : this.orbitMax;
    this.setCamera({ position: f.camera.position, target: f.camera.target, fov: f.camera.fov });
    this.camera.near = f.camera.near; this.camera.far = f.camera.far; this.camera.updateProjectionMatrix();
    this.rigNow = f.lights; this.lights.apply(f.lights); this.setFloorLook(f.lights?.floor ?? FLOOR_DEFAULT);
    this.setInstanceStates(f.instances, f.highlight);
    this.lensView = f.lens ?? null;
    this.dirty = true;
  }
  // ── 렌즈 효과 (S11): 장면 프레임이 값을 주면 renderFrame이 DOF · 속도 블러를 건다. 값이 없으면 평소 renderer.render 한 번 (비용 0)
  private lensView: LensView | null = null;
  private lensPipe: LensPipeline | null = null;
  private lensPolicy: LensPolicy = { enabled: true, skipRenderer: /swiftshader|llvmpipe|software|softpipe/i };
  /** 렌즈 효과를 켜고 끈다 · 소프트웨어 렌더러 판별식을 바꾼다 (시험에서 강제로 켤 때 skipRenderer: null). 미리보기가 재생 중에만 끄는 데도 쓴다 */
  setLensPolicy(p: Partial<LensPolicy>) { this.lensPolicy = { ...this.lensPolicy, ...p }; this.dirty = true; }
  /** 지금 이 프레임에 렌즈 효과가 그려졌는지 · 걸린 시간 (측정 · 시험용) */
  lensState: { drawn: boolean; ms: number } = { drawn: false, ms: 0 };
  /**
   * 그리기 한 번 (미리보기 · 내보내기 · 썸네일이 모두 이것): 렌즈 값이 있고 이 기기에서 되면 DOF · 속도 블러를 걸고, 아니면 평소 그림.
   * 외부에서 renderer.render를 직접 부르면 렌즈 효과가 빠진다 — 3D 장면은 이것으로
   */
  renderFrame() {
    if (this.orthoOn) { this.renderOrtho(); return; }
    const l = this.lensView;
    if (l) {
      this.lensPipe ??= new LensPipeline(this.renderer);
      const drawn = this.lensPipe.render(this.scene, this.camera, this.controls.target, l, this.lensPolicy);
      this.lensState = { drawn, ms: drawn ? this.lensPipe.lastMs : 0 };
      if (drawn) return;
    } else this.lensState = { drawn: false, ms: 0 };
    this.renderer.render(this.scene, this.camera);
  }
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
  /** 비치는(X-ray) 부품도 누르게 한다 — 기본은 꺼짐 (비친 부품은 눌리지 않고 그 뒤의 부품이 눌린다). 켜면 비친 부품과 보통 부품 중 눈에 가까운 쪽이 눌린다 */
  ghostPick = false;
  /**
   * 고를 수 있는 부품을 이 id들로 좁힌다 (기본 null = 모든 부품). 켜면 pick은 그 부품들만 보고, 앞을 가린 다른 부품은 지나쳐서 그 뒤의 부품이 눌린다 (ghostPick보다 먼저 본다).
   * 덩어리 나누기 화면에서 덩어리를 고르면 그 덩어리의 부품만 잡게 한다 — 다른 화면은 null이라 그대로다
   */
  pickOnly: ReadonlySet<string> | null = null;
  /** 화면 좌표(요소 기준 px)에서 맞은 부품 */
  pick(x: number, y: number): Hit | null {
    if (this.pickOnly) return this.pickAmong(x, y, this.pickOnly);
    const solid = this.pickSolid(x, y);
    if (!this.ghostPick || !this.ghost.size || !this.root || !this.parts) return solid;
    const ray = this.rayAt(x, y);
    const depthOf = (p: readonly number[]) => (p[0]! - ray.ray.origin.x) * ray.ray.direction.x + (p[1]! - ray.ray.origin.y) * ray.ray.direction.y + (p[2]! - ray.ray.origin.z) * ray.ray.direction.z;
    const probe = new Mesh(); let best: { k: number; hit: Intersection; mesh: Mesh; world: Matrix4 } | null = null;
    for (const k of this.ghost.keys()) {
      for (const s of this.slots[k] ?? []) {
        // 원래 메시의 그 자리는 비워져 있다 (X-ray는 쌍둥이가 그린다) — 쌍둥이와 같은 자리 (메시 월드 × 부품의 지금 자리)로 쏜다
        const world = s.mesh instanceof InstancedMesh ? s.mesh.matrixWorld.clone().multiply(this.posed[k]!) : s.mesh.matrixWorld.clone();
        const out: Intersection[] = []; probe.geometry = s.mesh.geometry; probe.material = s.mesh.material; probe.matrixWorld.copy(world);
        probe.raycast(ray, out);
        if (out[0] && (!best || out[0].distance < best.hit.distance)) best = { k, hit: out[0], mesh: s.mesh, world };
      }
    }
    if (!best) return solid;
    if (solid && depthOf(solid.world) <= depthOf(best.hit.point.toArray())) return solid;
    const local = best.hit.point.clone().applyMatrix4(best.world.clone().invert());
    const normal = best.hit.face ? best.hit.face.normal.clone().normalize().toArray() as Vec3 : null;
    return { index: best.k, id: this.parts.instances[best.k]!.id, localPoint: round(local.toArray() as Vec3), localNormal: normal && round(normal), world: best.hit.point.toArray() as Vec3 };
  }
  /** 정한 부품들만 레이캐스트해 가장 가까운 것 (그 밖의 부품은 앞을 가려도 지나친다) */
  private pickAmong(x: number, y: number, ids: ReadonlySet<string>): Hit | null {
    if (!this.root || !this.parts) return null;
    const ray = this.rayAt(x, y); const probe = new Mesh();
    let best: { k: number; hit: Intersection; world: Matrix4 } | null = null;
    this.parts.instances.forEach((inst, k) => {
      if (!ids.has(inst.id) || this.hidden[k]) return;
      for (const s of this.slots[k] ?? []) {
        const world = this.instanceWorld(s.mesh, s.slot >= 0 ? s.slot : undefined);
        const out: Intersection[] = []; probe.geometry = s.mesh.geometry; probe.material = s.mesh.material; probe.matrixWorld.copy(world);
        probe.raycast(ray, out);
        if (out[0] && (!best || out[0].distance < best.hit.distance)) best = { k, hit: out[0], world: world.clone() };
      }
    });
    if (!best) return null;
    const b = best as { k: number; hit: Intersection; world: Matrix4 };
    const local = b.hit.point.clone().applyMatrix4(b.world.clone().invert());
    const normal = b.hit.face ? b.hit.face.normal.clone().normalize().toArray() as Vec3 : null;
    return { index: b.k, id: this.parts.instances[b.k]!.id, localPoint: round(local.toArray() as Vec3), localNormal: normal && round(normal), world: b.hit.point.toArray() as Vec3 };
  }
  private pickSolid(x: number, y: number): Hit | null {
    if (!this.root || !this.parts) return null;
    const ray = this.rayAt(x, y);
    let hit: Intersection | undefined; let index: number | undefined;
    if (this.ids) {
      // ID 버퍼로 부품을 찾고, 정확한 점은 그 부품 하나에만 레이캐스트
      const k = this.idAt(x, y).id - 1;
      if (k < 0) return null;
      const probe = new Mesh();
      for (const s of this.slots[k] ?? []) {
        const out: Intersection[] = [];
        probe.geometry = s.mesh.geometry; probe.material = s.mesh.material;
        probe.matrixWorld.copy(this.instanceWorld(s.mesh, s.slot >= 0 ? s.slot : undefined));
        probe.raycast(ray, out);
        if (out[0] && (!hit || out[0].distance < hit.distance)) hit = { ...out[0], object: s.mesh, instanceId: s.slot >= 0 ? s.slot : undefined };
      }
      // 테두리 픽셀이라 그 부품에 안 맞으면 아래에서 장면 전체에 다시 쏜다
      index = k;
    }
    if (!hit) {
      hit = ray.intersectObject(this.root, true).find((h) => h.object.visible);
      if (!hit) return null;
      index = this.indexOfHit(hit.object as Mesh, hit.instanceId);
    }
    if (index === undefined) return null;
    const o = hit.object as Mesh;
    const world = this.instanceWorld(o, hit.instanceId);
    const inv = world.clone().invert();
    const local = hit.point.clone().applyMatrix4(inv);
    const localNormal = hit.face ? hit.face.normal.clone().normalize().toArray() as Vec3 : null;
    return { index, id: this.parts.instances[index]!.id, localPoint: round(local.toArray() as Vec3), localNormal: localNormal && round(localNormal), world: hit.point.toArray() as Vec3 };
  }

  /** 부품 id가 없는 모델: 맞은 표면 점 (모델 좌표) */
  pickSurface(x: number, y: number): Vec3 | null {
    if (!this.root) return null;
    const hit = this.rayAt(x, y).intersectObject(this.root, true).find((h) => h.object.visible);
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

  select(id: string | null) { this.selectMany(id === null ? [] : [id]); }
  /** 여러 부품을 함께 고른다 (select와 같은 색 · 부품마다 상자). 모르는 ID는 빼고, 빈 목록이면 고르기 해제 */
  selectMany(ids: readonly string[]) {
    const prev = this.selected;
    for (const box of this.selectBoxes) box.removeFromParent();
    this.selectBoxes = [];
    this.selected = new Set(ids.flatMap((id) => { const k = this.indexOfId.get(id); return k === undefined ? [] : [k]; }));
    for (const k of new Set([...prev, ...this.selected])) this.repaint(k);
    for (const id of this.selectedIds) {
      const box = this.boxOf(id);
      if (box) { const helper = new Box3Helper(box.expandByScalar(0.6), HIGHLIGHT); this.selectBoxes.push(helper); this.scene.add(helper); }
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
  /** 고른 부품 (여럿이면 첫 번째) */
  get selectedId(): string | null { return this.selectedIds[0] ?? null; }
  get selectedIds(): string[] { return [...this.selected].map((k) => this.parts!.instances[k]!.id); }

  /** 같은 부품(디자인 번호)인 인스턴스 수 */
  sameParts(id: string): number {
    const i = this.indexOfId.get(id); if (i === undefined || !this.parts) return 0;
    const part = this.parts.instances[i]!.part;
    return this.parts.instances.filter((x) => x.part === part).length;
  }

  // ── 포즈
  setPose(joints: JointAngles) {
    if (!this.rig || !this.parts) return;
    this.dropSceneLook();
    this.jointsNow = { ...joints };
    const posed = Object.values(joints).some((v) => v.some((x) => Math.abs(x) > 1e-6));
    if (posed !== this.posedNow) { this.posedNow = posed; this.relayout(); }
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
  private dim = new Set<number>(); // 앞 단계까지 쌓인 부품 (눌러 둔다)
  private hot = new Set<number>(); // 목록에서 가리킨 부품 (강조)
  private stepBox: Box3Helper | null = null;
  /** emphasize: 이번 단계(n)에 새로 들어온 부품만 제 색 + 테두리, 앞 단계까지 쌓인 것은 흐리게 (설명서 보기). 끄면 쌓인 모습 그대로 */
  setStep(n: number | null, emphasize = false) {
    if (!this.parts) return;
    this.dropSceneLook();
    this.stepEmphasis = emphasize;
    if ((n === null) !== (this.stepNow === null)) { this.stepNow = n; this.relayout(); }
    this.stepNow = n;
    this.parts.instances.forEach((inst, k) => {
      const h = n !== null && inst.step != null && inst.step > n;
      if (h !== !!this.hidden[k]) { this.hidden[k] = h; this.write(k); }
    });
    this.afterWrite();
    this.markStep(n, emphasize);
  }
  /** 단계 강조: 새 부품을 둘러싼 테두리 + 앞 단계 부품 흐리게. 바뀐 부품만 다시 칠한다 */
  private markStep(n: number | null, emphasize: boolean) {
    const old = new Set(this.dim);
    const fresh: number[] = [];
    this.dim = new Set();
    if (emphasize && n !== null) this.parts!.instances.forEach((inst, k) => {
      if (this.hidden[k]) return;
      if (inst.step === n) fresh.push(k); else this.dim.add(k);
    });
    // 이번 단계에 새 부품이 없으면 (단계 번호만 건너뛴 모델) 흐리게 할 이유도 없다
    if (!fresh.length) this.dim = new Set();
    for (const k of new Set([...old, ...this.dim])) this.repaint(k);
    this.stepBox?.removeFromParent(); this.stepBox = null;
    if (fresh.length) {
      const box = new Box3();
      for (const k of fresh) { const b = this.boxOf(this.parts!.instances[k]!.id); if (b) box.union(b); }
      if (!box.isEmpty()) { this.stepBox = new Box3Helper(box.expandByScalar(0.6), STEP_OUTLINE); this.scene.add(this.stepBox); }
    }
    this.dirty = true;
  }
  /** 이 부품들을 강조한다 (설명서 목록에서 한 줄을 가리킬 때). 빈 목록이면 원래대로 */
  setHot(ids: string[]) {
    const old = [...this.hot];
    this.hot = new Set(ids.flatMap((id) => { const k = this.indexOfId.get(id); return k === undefined ? [] : [k]; }));
    for (const k of new Set([...old, ...this.hot])) this.repaint(k);
    this.dirty = true;
  }
  // ── Media Lab v2 장면 상태: 내보내기 · 미리보기가 프레임마다 evaluate()의 결과를 넘긴다
  private sceneTouched = new Set<number>();
  private sceneMoved = false;
  private sceneDim = new Map<number, number>();
  private sceneColor: Color | null = null;
  private sceneOutline = true;
  private sceneViewing = false;
  private sceneHot = new Map<number, number>(); // 강조한 부품 → 정도 (외곽선 · 살짝 밝게)
  /** 지금 장면의 강조가 cinematic look인가 (바뀌면 영향받는 부품 색을 다시 쓴다) */
  private sceneCinematic = false;
  /** cinematic 림 라이트: 그리는 메시마다 쌍둥이 하나 (고른 부품만 · 외곽선 쌍둥이와 달리 마스크 없이 하나) */
  private rimTwins = new Map<Mesh, Mesh>();
  private rimMat: ReturnType<typeof rimMaterial> | null = null;
  private hotLine: Silhouette = { twins: new Map(), mat: null, mask: null, color: OUTLINE_COLOR, stencil: OUTLINE_STENCIL };
  // X-ray (ML-102): 비치는 부품 → 정도. 원래 메시의 자리는 비우고 투명 재질 쌍둥이로 그린다 (인스턴싱이 아닌 메시는 재질을 잠깐 바꾼다) + 가장자리 외곽선
  private ghost = new Map<number, number>();
  private ghosts = new Map<Mesh, InstancedMesh[]>();
  private swapped = new Map<Mesh, Material>();
  /**
   * 비치는 부품을 그리는 법. 'xray'(기본): 겹친 부품이 모두 비쳐 겹겹이 쌓이고 가장자리에 외곽선. 'faint': 맨 앞 겹만 옅게 (깊이만 먼저 기록해 뒤 겹을 걸러낸다) · 외곽선 없음 —
   * 안쪽의 불투명한 부품이 또렷이 보여야 할 때. 부품 상태(setInstanceStates)를 정하기 전에 바꾼다
   */
  ghostLook: 'xray' | 'faint' = 'xray';
  private ghostDepth = new Map<Mesh, InstancedMesh[]>();
  private xrayLine: Silhouette = { twins: new Map(), mat: null, mask: null, color: XRAY_EDGE, stencil: XRAY_STENCIL };
  /**
   * 부품마다 옮김 · 회전 · 숨김 · X-ray (null이면 모두 원래대로). highlight (ML-016): 고른 부품에 외곽선 + 살짝 밝게, 나머지는 흐리게 (dimOthers × amount).
   * 원래 재질은 건드리지 않는다 (인스턴스 색 · 외곽선 쌍둥이만).
   * 바뀐 부품만 다시 쓴다. 조립 단계 · 포즈와 함께 쓰지 않는다 (장면 상태가 그 자리를 덮는다)
   */
  setInstanceStates(states: Record<string, InstanceState> | null, highlight: SceneHighlight | null = null) {
    if (!this.parts) return;
    this.dropSceneLook();
    this.statesNow = states || highlight ? { states, highlight } : null;
    const next = new Set<number>();
    for (const id of Object.keys(states ?? {})) { const k = this.indexOfId.get(id); if (k !== undefined) next.add(k); }
    const moved = next.size > 0;
    // 비치는 부품을 먼저 정한다 (write가 그 자리를 비운다)
    const ghost = new Map<number, number>();
    for (const k of next) { const a = partLook(states![this.parts.instances[k]!.id]).alpha; if (a !== null) ghost.set(k, a); }
    this.ghost = ghost;
    if (moved !== this.sceneMoved) { this.sceneMoved = moved; this.relayout(); }
    const q = new Quaternion(); const m = new Matrix4(); const c = new Vector3();
    for (const k of new Set([...this.sceneTouched, ...next])) {
      const s = next.has(k) ? states![this.parts.instances[k]!.id]! : null;
      const rest = this.rest[k]!;
      if (!s) { this.posed[k] = rest.clone(); this.hidden[k] = false; this.write(k); continue; }
      c.setFromMatrixPosition(rest);
      q.set(s.rotation[0], s.rotation[1], s.rotation[2], s.rotation[3]);
      // 원래 자리 → 부품 원점에서 돌리고 → offset만큼 옮긴다
      m.makeTranslation(-c.x, -c.y, -c.z).premultiply(new Matrix4().makeRotationFromQuaternion(q)).premultiply(new Matrix4().makeTranslation(c.x + s.offset[0], c.y + s.offset[1], c.z + s.offset[2]));
      this.posed[k] = m.clone().multiply(rest);
      this.hidden[k] = !s.visible;
      this.write(k);
    }
    this.sceneTouched = next;
    this.afterWrite();
    // cinematic이면 정도에 strength를 곱해 둔다 (dim = dimOthers × amount × strength, hot = amount × strength). 아니면 예전 값 그대로
    const cin = highlight?.look === 'cinematic';
    const str = cin ? cinematicStrength(highlight!.strength) : 1;
    const dim = new Map<number, number>();
    if (highlight && highlight.amount > 0 && highlight.dimOthers > 0) {
      const keep = new Set(highlight.ids.flatMap((id) => { const k = this.indexOfId.get(id); return k === undefined ? [] : [k]; }));
      const a = Math.max(0, Math.min(1, highlight.dimOthers * highlight.amount * str));
      if (a > 0) this.parts.instances.forEach((_, k) => { if (!keep.has(k)) dim.set(k, a); });
    }
    const hot = new Map<number, number>();
    if (highlight && highlight.amount > 0) for (const id of highlight.ids) { const k = this.indexOfId.get(id); const h = Math.min(1, highlight.amount) * str; if (k !== undefined && h > 0) hot.set(k, h); }
    const old = this.sceneDim; this.sceneDim = dim;
    const oldHot = this.sceneHot; this.sceneHot = hot;
    const color = !cin && highlight?.color ? new Color(highlight.color) : null;
    const viewing = !cin && !!highlight?.viewing;
    const lookChanged = cin !== this.sceneCinematic || viewing !== this.sceneViewing || color?.getHex() !== this.sceneColor?.getHex(); this.sceneCinematic = cin; this.sceneColor = color; this.sceneViewing = viewing;
    this.sceneOutline = highlight?.outline !== false;
    this.hotLine.color = color ?? OUTLINE_COLOR; this.hotLine.mat?.color.copy(this.hotLine.color);
    for (const k of new Set([...old.keys(), ...dim.keys(), ...oldHot.keys(), ...hot.keys()])) if (lookChanged || old.get(k) !== dim.get(k) || oldHot.get(k) !== hot.get(k)) this.repaint(k);
    this.drawOutline();
    this.drawXray();
    this.dirty = true;
  }
  /** X-ray 부품: 메시 · 정도마다 투명 쌍둥이 (같은 형상, 그 부품의 지금 색 · 자리), 인스턴싱이 아닌 메시는 투명 재질로 바꿔 끼운다. 가장자리는 외곽선으로 */
  private drawXray() {
    const by = ghostGroups(this.ghost, (k) => this.slots[k] ?? []);
    for (const [mesh, pool] of this.ghosts) { const n = by.get(mesh)?.length ?? 0; pool.forEach((t, i) => { if (i >= n) t.visible = false; }); }
    for (const pool of this.ghostDepth.values()) for (const d of pool) d.visible = false;
    const c = new Color();
    const flat = new Map<Mesh, number>();
    for (const [mesh, groups] of by) {
      if (!(mesh instanceof InstancedMesh)) { flat.set(mesh, groups[0]![0]); continue; }
      let pool = this.ghosts.get(mesh); if (!pool) { pool = []; this.ghosts.set(mesh, pool); }
      groups.forEach(([alpha, list], i) => {
        let t = pool[i];
        if (!t) {
          t = new InstancedMesh(mesh.geometry, xrayMaterial(mesh.material as Material), mesh.instanceMatrix.count);
          t.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
          // 메시의 자식 — 같은 월드 행렬. 고르기 · 가림 검사에는 끼지 않는다 (비친 부품 뒤의 부품을 고를 수 있다)
          t.frustumCulled = false; t.raycast = () => undefined; t.renderOrder = 3;
          mesh.add(t); pool.push(t);
        }
        const g = t;
        (g.material as Material).opacity = alpha;
        list.forEach(({ k, slot }, j) => { g.setMatrixAt(j, this.posed[k]!); setInstanceColor(g, j, mesh.instanceColor ? instanceColorAt(mesh, slot, c) : c.set(0xffffff)); });
        g.count = list.length; g.instanceMatrix.needsUpdate = true; g.visible = true;
        if (this.ghostLook === 'faint') {
          // 깊이만 먼저 쓰는 쌍둥이 (색은 안 쓴다): 같은 형상 · 같은 자리 · 같은 셰이더라 깊이가 똑같다 → 색을 그릴 때 맨 앞 겹만 통과한다
          const dp = this.ghostDepth.get(mesh) ?? []; this.ghostDepth.set(mesh, dp);
          let d = dp[i];
          if (!d) {
            const dm = xrayMaterial(mesh.material as Material); dm.colorWrite = false; dm.depthWrite = true;
            d = new InstancedMesh(mesh.geometry, dm, mesh.instanceMatrix.count);
            d.instanceMatrix = g.instanceMatrix; d.instanceColor = g.instanceColor;
            d.frustumCulled = false; d.raycast = () => undefined; d.renderOrder = 2;
            mesh.add(d); dp[i] = d;
          }
          d.count = list.length; d.visible = true;
        }
      });
    }
    for (const [mesh, orig] of [...this.swapped]) if (!flat.has(mesh)) { (mesh.material as Material).dispose(); mesh.material = orig; this.swapped.delete(mesh); }
    for (const [mesh, alpha] of flat) {
      if (!this.swapped.has(mesh)) { this.swapped.set(mesh, mesh.material as Material); mesh.material = xrayMaterial(mesh.material as Material); }
      (mesh.material as Material).opacity = alpha;
    }
    this.drawSilhouette(this.xrayLine, this.ghostLook === 'faint' ? new Map() : new Map([...this.ghost.keys()].map((k) => [k, 1])));
  }
  /** 강조한 부품의 외곽선. cinematic이면 외곽선 쌍둥이를 만들지 않고 (설정 hairline이 0보다 크면 가는 선만) 림 라이트를 얹는다 */
  private drawOutline() {
    if (!this.sceneCinematic) {
      // look 없는 강조는 늘 예전 경로 그대로 (cinematic을 쓴 적이 있어도) — 림은 숨기기만
      this.drawSilhouette(this.hotLine, this.sceneOutline === false ? new Map() : this.sceneHot);
      if (this.rimTwins.size) this.drawRim(new Map());
      return;
    }
    const hair = HIGHLIGHT_LOOK.hairline > 0 ? new Map([...this.sceneHot].map(([k, a]) => [k, a * HIGHLIGHT_LOOK.hairline])) : new Map<number, number>();
    this.drawSilhouette(this.hotLine, hair);
    this.drawRim(this.sceneHot);
  }
  /** cinematic 림 라이트: 고른 부품이 그려지는 메시마다 쌍둥이 하나 (같은 형상 · 그 부품의 자리 · 그 부품의 지금 색에 흰색을 섞어 가장자리에만 더한다) */
  private drawRim(parts: ReadonlyMap<number, number>) {
    const by = new Map<Mesh, { k: number; slot: number }[]>();
    let amount = 0;
    for (const [k, a] of parts) {
      if (this.hidden[k] || this.ghost.has(k)) continue;
      amount = Math.max(amount, a);
      for (const s of this.slots[k] ?? []) { const l = by.get(s.mesh); const e = { k, slot: s.slot }; if (l) l.push(e); else by.set(s.mesh, [e]); }
    }
    for (const [mesh, t] of this.rimTwins) if (!by.has(mesh)) t.visible = false;
    if (!by.size) return;
    const mat = this.rimMat ??= rimMaterial();
    setRimAmount(mat, amount);
    const c = new Color();
    for (const [mesh, list] of by) {
      let t = this.rimTwins.get(mesh);
      if (!t) {
        if (mesh instanceof InstancedMesh) {
          const it = new InstancedMesh(mesh.geometry, mat, mesh.instanceMatrix.count);
          it.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
          t = it;
        } else t = new Mesh(mesh.geometry, mat);
        // 메시의 자식 — 같은 월드 행렬. 고르기 · 가림 검사에는 끼지 않는다
        t.frustumCulled = false; t.raycast = () => undefined; t.renderOrder = 2;
        mesh.add(t); this.rimTwins.set(mesh, t);
      }
      if (t instanceof InstancedMesh && mesh instanceof InstancedMesh) {
        list.forEach(({ k, slot }, i) => { t.setMatrixAt(i, this.posed[k]!); setInstanceColor(t, i, mesh.instanceColor ? instanceColorAt(mesh, slot, c) : c.set(0xffffff)); });
        t.count = list.length; t.instanceMatrix.needsUpdate = true;
      }
      t.visible = true;
    }
  }
  /** 부품들의 외곽선: 그 부품이 그려지는 메시마다 쌍둥이 하나 (같은 형상 · 그 부품의 자리 행렬, 고른 것만). 숨긴 부품은 빼고, 정도는 가장 큰 것 */
  private drawSilhouette(line: Silhouette, parts: ReadonlyMap<number, number>) {
    const by = new Map<Mesh, number[]>();
    let amount = 0;
    for (const [k, a] of parts) {
      if (this.hidden[k]) continue;
      amount = Math.max(amount, a);
      for (const s of this.slots[k] ?? []) { const l = by.get(s.mesh); if (l) l.push(k); else by.set(s.mesh, [k]); }
    }
    for (const [mesh, pair] of line.twins) if (!by.has(mesh)) for (const t of pair) t.visible = false;
    if (!by.size) return;
    const mat = line.mat ??= outlineMaterial(line.color, line.stencil);
    const mask = line.mask ??= outlineMaskMaterial(line.stencil);
    mat.opacity = amount;
    for (const [mesh, ks] of by) {
      let pair = line.twins.get(mesh);
      if (!pair) {
        const make = (material: typeof mat, order: number) => {
          const t = mesh instanceof InstancedMesh ? new InstancedMesh(mesh.geometry, material, mesh.instanceMatrix.count) : new Mesh(mesh.geometry, material);
          // 메시의 자식 — 같은 월드 행렬을 그대로 받는다. 고르기 · 가림 검사에는 끼지 않는다
          t.frustumCulled = false; t.raycast = () => undefined; t.renderOrder = order;
          mesh.add(t); return t;
        };
        pair = [make(mask, 1), make(mat, 2)];
        pair[1].onBeforeRender = (r) => updateOutline(mat, r, line === this.hotLine && this.sceneViewing);
        line.twins.set(mesh, pair);
      }
      // 장면 보기: 외곽선을 비치는 부품의 깊이(renderOrder 2)보다 먼저 — 뒤에 있는 강조 부품의 테두리가 지워지지 않게
      if (line === this.hotLine) pair[1].renderOrder = this.under || this.applying ? 1.5 : 2;
      for (const twin of pair) {
        if (twin instanceof InstancedMesh && mesh instanceof InstancedMesh) {
          // 그 부품의 지금 자리 (X-ray 부품은 원래 메시에서 비워 두었으니 메시의 행렬이 아니라)
          ks.forEach((k, i) => twin.setMatrixAt(i, this.posed[k]!));
          twin.count = ks.length; twin.instanceMatrix.needsUpdate = true;
        }
        twin.visible = true;
      }
    }
  }
  private write(k: number) {
    const m = this.hidden[k] || this.ghost.has(k) ? ZERO : this.posed[k]!;
    for (const s of this.slots[k]!) {
      if (s.mesh instanceof InstancedMesh) { s.mesh.setMatrixAt(s.slot, m); s.mesh.instanceMatrix.needsUpdate = true; }
      else { s.mesh.matrixAutoUpdate = false; s.mesh.matrix.copy(this.posed[k]!); s.mesh.visible = !this.hidden[k]; s.mesh.matrixWorldNeedsUpdate = true; }
    }
  }
  private afterWrite() {
    for (const o of new Set(this.slots.flat().map((s) => s.mesh))) if (o instanceof InstancedMesh) { o.computeBoundingSphere(); o.computeBoundingBox(); }
    if (this.selected.size) this.selectMany(this.selectedIds);
    this.dirty = true;
  }

  // ── 관람 장면 (PRD R17 · R18): 카메라 + 강조를 한 번에, 끝나면 원래대로
  private stepEmphasis = false;
  private jointsNow: JointAngles = {};
  private statesNow: { states: Record<string, InstanceState> | null; highlight: SceneHighlight | null } | null = null;
  /** 첫 applyScene 앞의 카메라 · 천천히 돌기 (restoreScene이 되돌린다) */
  private session: { view: ViewState; autoRotate: boolean } | null = null;
  /** 장면의 강조를 걸기 앞의 부품 상태 · 선택. null이면 장면 강조가 걸려 있지 않다 */
  private under: {
    selected: string[]; hot: string[]; step: number | null; emphasize: boolean; joints: JointAngles;
    states: ModelViewer['statesNow']; ghostLook: 'xray' | 'faint';
  } | null = null;
  private applying = false;
  /** applyScene부터 restoreScene까지 true */
  get sceneActive(): boolean { return this.session !== null; }
  /**
   * 장면 하나를 보여 준다. 처음 부를 때의 카메라 · 천천히 돌기 · 선택을 간직하고, 이어서 부르면(이전 · 다음 · 재개) 그 값은 그대로 두고 장면만 바꾼다.
   * 조립 단계 · 포즈 · 부품 상태가 켜져 있으면 잠시 걷고 완성 모습(정지 자세)에 강조한다 — 강조할 부품이 숨거나 옮겨져 있지 않게.
   * 장면이 켜진 동안 setStep · setPose · setInstanceStates를 부르면 장면 강조를 먼저 걷고 원래 상태 위에 적용한다 (카메라 복원은 restoreScene에 남는다).
   * ms = 카메라 전환 시간 (강조는 바로). 돌려주는 missing = 이 모델에 없는 ID (다른 부품으로 대신하지 않는다). 모델을 올리기 전이면 null
   */
  applyScene(scene: SceneView, o: { ms?: number } = {}): { missing: string[] } | null {
    if (!this.root || !this.parts) return null;
    this.session ??= { view: this.getView(), autoRotate: this.autoRotate };
    this.dropSceneLook();
    const under: NonNullable<ModelViewer['under']> = {
      selected: this.selectedIds, hot: [...this.hot].map((k) => this.parts!.instances[k]!.id), step: this.stepNow, emphasize: this.stepEmphasis,
      joints: this.jointsNow, states: this.statesNow, ghostLook: this.ghostLook,
    };
    this.autoRotate = false;
    this.selectMany([]); this.setHot([]);
    if (under.states) this.setInstanceStates(null);
    if (this.posedNow) this.setPose({});
    if (this.stepNow !== null) this.setStep(null);
    const ids = [...new Set(scene.highlight ?? [])];
    const found = ids.filter((id) => this.indexOfId.has(id));
    if (found.length) {
      const opacity = Math.max(0, Math.min(1, scene.othersOpacity ?? 1));
      const keep = new Set(found);
      const faded: InstanceState = { offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: true, opacity };
      this.ghostLook = 'faint'; // 주변은 맨 앞 겹만 옅게, 가장자리 선 없이
      this.applying = true;
      this.setInstanceStates(
        opacity < 1 ? Object.fromEntries(this.parts.instances.filter((i) => !keep.has(i.id)).map((i) => [i.id, faded])) : null,
        { ids: found, dimOthers: 0, amount: 1, color: scene.color, outline: scene.outline ?? true, viewing: true },
      );
      this.applying = false;
    }
    this.under = under;
    this.applyShotCamera(scene.camera, scene.aspect ?? this.hostAspect(), o.ms ?? 0);
    return { missing: ids.filter((id) => !this.indexOfId.has(id)) };
  }
  /** 장면 보기를 끝낸다: 첫 applyScene 앞의 카메라(투영 · 롤까지) · 천천히 돌기 · 가시성 · 재질 · 선택으로. 장면이 없었으면 false */
  restoreScene(o: { ms?: number } = {}): boolean {
    const s = this.session; if (!s) return false;
    this.dropSceneLook();
    this.session = null;
    this.setView(s.view, o.ms ?? 0);
    this.autoRotate = s.autoRotate;
    return true;
  }
  private dropSceneLook() {
    const u = this.under; if (!u) return;
    this.under = null; // 먼저 비운다 — 아래의 set…이 다시 들어오지 않게
    this.setInstanceStates(null);
    this.ghostLook = u.ghostLook;
    if (Object.keys(u.joints).length) this.setPose(u.joints);
    if (u.step !== null) this.setStep(u.step, u.emphasize);
    if (u.states) this.setInstanceStates(u.states.states, u.states.highlight);
    this.selectMany(u.selected); this.setHot(u.hot);
  }

  // ── 핀
  pinWorld(p: Pin): Vector3 | null {
    // 표면 핀 (부품 id 없음): localPoint가 모델 좌표
    if (!p.partId && this.root) return new Vector3(...p.localPoint).applyMatrix4(this.root.matrixWorld);
    const k = this.indexOfId.get(p.partId);
    if (k === undefined || !this.root) return null;
    return new Vector3(...p.localPoint).applyMatrix4(this.root.matrixWorld.clone().multiply(this.posed[k]!));
  }

  /** 부품마다 지금 놓인 상자의 여덟 모서리. 화면에 맞춰 다가갈 때 모델 전체 상자보다 빈틈없이 잡는다 */
  partCorners(): [number, number, number][] {
    this.root?.updateMatrixWorld(true);
    return (this.parts?.instances ?? []).flatMap(({ id }) => {
      const b = this.boxOf(id);
      return b ? Array.from({ length: 8 }, (_, k): [number, number, number] => [k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z]) : [];
    });
  }

  /** 스냅샷 (PNG data URL) */
  snapshot(): string { this.prepareEdges(false); this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }

  // ══ Photo Mode 촬영 엔진 (PRD v1 PM-03 · 04 · 07 · 08) ══
  // 아래는 모두 새 메서드다. 쓰지 않으면 (직교 · 롤 · 룩 · 촬영 · 접사 모두 꺼짐) 위의 어느 경로도 달라지지 않는다.
  // 숫자는 photo-config.ts, 순수한 식은 photo.ts, 직교 투영은 photo-camera.ts
  private rigNow: LightRig | null = null;
  private lookNow: PhotoLook | null = null;
  private floorOn = true;
  private floorForcedOff = false;
  private rollRad = 0;
  private rollAnim: { from: number; to: number; t0: number; ms: number } | null = null;
  private orthoOn = false;
  private orthoZoomV = 1;
  private readonly viewStack = new ViewStack<ViewState>();
  private capturing = false;
  private contextLost = false;
  private readonly onContextLost = () => { this.contextLost = true; };
  private readonly onContextRestored = () => { this.contextLost = false; };
  /** 더블클릭 접사가 끝났을 때 (setDoubleClickFocus로 켠 경우) */
  onFocus: ((r: FocusResult) => void) | null = null;
  private dblHandler: ((e: MouseEvent) => void) | null = null;

  /** OrbitControls를 갱신하고 롤을 얹는다 (롤 0이면 controls.update() 그대로) */
  private updateControls(): boolean {
    this.selfUpdate = true;
    const changed = this.controls.update();
    this.selfUpdate = false;
    if (this.rollRad !== 0) this.camera.rotateZ(this.rollRad);
    return changed;
  }
  private hostAspect() {
    const f = this.frameRect;
    return ((this.host.clientWidth || 1) * (f?.w ?? 1)) / ((this.host.clientHeight || 1) * (f?.h ?? 1));
  }

  // ── 촬영 룩 (PM-05 · 06)
  /** 촬영 룩을 통째로 적용한다: 조명 · 바닥 · 배경(촬영 PNG에 칠한다) · 품질. 카메라 · 선택 부품은 건드리지 않는다. null이면 뷰어 기본으로 */
  setLook(look: PhotoLook | null) { this.lookNow = look; this.applyLook(look); }
  get look(): PhotoLook | null { return this.lookNow; }
  private applyLook(look: PhotoLook | null) {
    const l = look ?? {};
    this.rigNow = l.lights ?? null; this.lights.apply(this.rigNow);
    const f = l.floor ?? this.rigNow?.floor ?? FLOOR_DEFAULT;
    this.floorOn = !(l.floor === null || (l.floor && l.floor.visible === false));
    this.setFloorLook({ opacity: f.opacity, color: f.color });
    this.syncFloor();
    if (l.quality && l.quality !== this.qualityNow) this.setQuality(l.quality);
    this.dirty = true;
  }
  private syncFloor() { if (this.floor) this.floor.visible = this.floorOn && !this.floorForcedOff; }

  // ── 카메라: 롤 · 직교 · 렌즈 (PM-03)
  /** 카메라 롤 (도, 시선을 축으로 한 기울기). 0이 수평 */
  get roll(): number { return (this.rollRad * 180) / Math.PI; }
  setRoll(degrees: number, ms = 0) {
    if (this.reducedMotion) ms = 0;
    const to = this.rollTo(degrees);
    if (this.anim) this.anim.roll = null;
    if (ms > 0) { this.rollAnim = { from: this.rollRad, to, t0: performance.now(), ms }; this.dirty = true; return; }
    this.rollAnim = null; this.rollRad = to; this.dirty = true;
  }
  /** 지금 롤에서 degrees까지 가까운 쪽으로 간 값 (라디안) */
  private rollTo(degrees: number): number {
    const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
    const to = this.rollRad + (wrap(degrees - this.roll) * Math.PI) / 180;
    return Math.abs(to) < 1e-9 ? 0 : to;
  }
  /** 수평 맞춤: 롤을 0으로 */
  levelHorizon(ms: number = PHOTO_CONFIG.focus.ms) { this.setRoll(0, ms); }
  private stepRoll() {
    const a = this.rollAnim!; const t = Math.min(1, (performance.now() - a.t0) / a.ms); const e = 1 - (1 - t) ** 3;
    this.rollRad = a.from + (a.to - a.from) * e;
    if (t >= 1) { this.rollAnim = null; if (Math.abs(this.rollRad) < 1e-9) this.rollRad = 0; }
    this.dirty = true;
  }
  /** 직교 카메라 (PM-02 등각 · PM-03). 켤 때 보는 점 평면의 크기가 원근과 같다 (zoom 1). 휠은 보는 점까지의 거리로 확대한다 */
  get orthographic(): boolean { return this.orthoOn; }
  get orthoZoom(): number { return this.orthoZoomV; }
  /** 지금 직교가 보이는 세로 절반 (월드 길이). 원근이면 null */
  get orthoView(): number | null { return this.orthoOn ? this.camera.orthoHalfHeight : null; }
  setOrthographic(on: boolean, o?: { zoom?: number }) {
    if (o?.zoom !== undefined) this.orthoZoomV = clampOrthoZoom(o.zoom);
    else if (on && !this.orthoOn) this.orthoZoomV = 1;
    if (this.anim) this.anim.zoom = null;
    this.orthoOn = on;
    if (on) this.syncOrtho(true); else { this.camera.orthoHalfHeight = null; this.camera.updateProjectionMatrix(); }
    this.dirty = true;
  }
  /** 직교 확대율 (1 = 켤 때와 같은 크기, 클수록 가까이) */
  set orthoZoom(z: number) { if (this.anim) this.anim.zoom = null; this.orthoZoomV = clampOrthoZoom(z); if (this.orthoOn) this.syncOrtho(true); this.dirty = true; }
  /** 직교의 세로 절반을 보는 점까지의 거리 · 시야각 · 확대율로 맞춘다 (매 프레임) */
  private syncOrtho(force = false) {
    const half = orthoHalfHeight(this.camera.position.distanceTo(this.controls.target), this.camera.fov, this.orthoZoomV);
    if (force || half !== this.camera.orthoHalfHeight) { this.camera.orthoHalfHeight = half; this.camera.updateProjectionMatrix(); }
  }
  private renderOrtho() {
    this.syncOrtho(); this.lensState = { drawn: false, ms: 0 }; // 렌즈 효과(DOF)는 원근의 깊이 식이라 직교에서는 건너뛴다
    this.camera.isOrthographicCamera = true; // 렌더러가 시선 방향을 화소마다가 아니라 늘 같게 계산한다 (그리는 동안만 — OrbitControls는 원근으로 안다)
    try { this.renderer.render(this.scene, this.camera); } finally { this.camera.isOrthographicCamera = false; }
  }
  /** 시야각(렌즈). keepFraming(기본)이면 보는 점의 화면 크기를 지키도록 거리도 옮긴다 */
  setFov(fov: number, o: { keepFraming?: boolean } = {}) {
    const next = clampFov(fov); const c = this.getCamera();
    let position = c.position;
    if (o.keepFraming !== false) {
      const t = new Vector3(...c.target); const off = new Vector3(...c.position).sub(t);
      const dist = Math.min(Math.max(lensDistance(off.length(), c.fov, next), this.controls.minDistance), this.controls.maxDistance);
      position = t.addScaledVector(off.setLength(1), dist).toArray() as Vec3;
    }
    this.setCamera({ position, target: c.target, fov: next });
  }
  /** 렌즈 3종 (광각 · 표준 · 망원) 또는 시야각 숫자. 숫자는 photo-config의 임시값 — 앱의 정본 값을 setFov로 넘겨도 된다 */
  setLens(lens: LensName | number, o?: { keepFraming?: boolean }) { this.setFov(typeof lens === 'number' ? lens : PHOTO_CONFIG.lens[lens], o); }

  // ── 구도: 저장 · 되돌림 · 촬영 프레임 기준으로 바꾸기
  getView(): ViewState { return { camera: this.getCamera(), roll: this.roll, ortho: this.orthoOn ? this.orthoZoomV : null }; }
  setView(v: ViewState, ms = 0) {
    this.setOrthographic(v.ortho !== null); // 투영은 바로 바꾸고 (직교로 켤 때는 같은 크기에서 시작) 확대율 · 롤은 카메라와 함께
    this.setCamera(v.camera, ms, { roll: v.roll, zoom: v.ortho ?? undefined });
  }
  /** 지금 구도를 이전 구도 스택에 쌓는다 (접사 · 큰 구도 변경 앞에서) */
  pushView() { this.viewStack.push(this.getView()); }
  /** 이전 구도로 (접사 전 카메라 복원). 쌓인 게 없으면 false */
  previousView(ms: number = PHOTO_CONFIG.focus.ms): boolean {
    const v = this.viewStack.pop(); if (!v) return false;
    this.setView(v, ms); return true;
  }
  get viewDepth(): number { return this.viewStack.depth; }
  clearViews() { this.viewStack.clear(); }
  /** 지금 화면을 화면비 aspect(가로/세로, 기본 지금 화면)의 촬영 프레임 기준 카메라로 — 보이는 화면 한가운데를 그 비율로 자른다. 이 값이 captureShot · 저장에 들어간다 */
  getShotCamera(aspect: number = this.hostAspect()): ShotCamera {
    const c = this.getCamera(); const ha = this.hostAspect();
    const shot: ShotCamera = { position: c.position, target: c.target, fov: shotFov(c.fov, ha, aspect), roll: this.roll, projection: this.orthoOn ? 'orthographic' : 'perspective' };
    if (this.orthoOn) shot.orthoHalfHeight = orthoHalfHeight(new Vector3(...c.position).distanceTo(new Vector3(...c.target)), c.fov, this.orthoZoomV) * frameScale(ha, aspect);
    return shot;
  }
  /** getShotCamera의 거꾸로: 저장한 촬영 카메라를 지금 화면에 다시 연다 */
  applyShotCamera(cam: ShotCamera, aspect: number = this.hostAspect(), ms = 0) {
    const ha = this.hostAspect(); const fov = clampFov(viewFov(cam.fov, ha, aspect));
    let zoom: number | undefined;
    if (cam.projection === 'orthographic') {
      const dist = new Vector3(...cam.position).distanceTo(new Vector3(...cam.target));
      const viewHalf = cam.orthoHalfHeight !== undefined ? cam.orthoHalfHeight / frameScale(ha, aspect) : orthoHalfHeight(dist, fov, 1);
      zoom = orthoHalfHeight(dist, fov, 1) / viewHalf;
    }
    this.setOrthographic(cam.projection === 'orthographic');
    this.setCamera({ position: cam.position, target: cam.target, fov }, ms, { roll: cam.roll ?? 0, zoom });
  }

  // ── 접사 (PM-04)
  /**
   * 화면 좌표(요소 기준 px)의 표면을 회전 중심으로 가까이 간다. 맞은 부품이 있으면 부품 크기로 거리를 정하고, 부품 식별자가 없는 표면이면 교차점으로 중심만 옮긴다 (거리 그대로).
   * 빈 공간이면 아무것도 하지 않고 null (이전 구도도 쌓지 않는다). 가려진 내부를 노출하지 않는다 — 화면에 보이는 첫 표면만 쓴다
   */
  focusPick(x: number, y: number, o: { ms?: number; select?: boolean } = {}): FocusResult | null {
    if (!this.root || !this.parts) return null;
    const ms = o.ms ?? PHOTO_CONFIG.focus.ms;
    const c = this.getCamera(); const cur = new Vector3(...c.position); const tgt = new Vector3(...c.target);
    const hit = this.pick(x, y);
    if (hit) {
      const world = new Vector3(...hit.world); const box = this.boxOf(hit.id);
      const want = box ? focusDistance(box.getSize(new Vector3()).length(), this.camera.near) : cur.distanceTo(tgt);
      const dist = Math.min(Math.max(want, this.controls.minDistance), this.controls.maxDistance);
      this.pushView();
      this.setCamera({ position: world.clone().addScaledVector(cur.clone().sub(tgt).normalize(), dist).toArray() as Vec3, target: world.toArray() as Vec3, fov: c.fov }, ms);
      if (o.select) this.select(hit.id);
      return { kind: 'part', id: hit.id, world: world.toArray() as Vec3 };
    }
    const world = this.rayAt(x, y).intersectObject(this.root, true).find((h) => h.object.visible)?.point;
    if (!world) return null;
    this.pushView();
    this.setCamera({ position: cur.add(world.clone().sub(tgt)).toArray() as Vec3, target: world.toArray() as Vec3, fov: c.fov }, ms);
    return { kind: 'surface', id: null, world: world.toArray() as Vec3 };
  }
  /** 더블클릭으로 접사 (기본 꺼짐). 끝나면 onFocus */
  setDoubleClickFocus(on: boolean) {
    const el = this.renderer.domElement;
    if (this.dblHandler) { el.removeEventListener('dblclick', this.dblHandler); this.dblHandler = null; }
    if (!on) return;
    this.dblHandler = (e) => { const r = el.getBoundingClientRect(); const f = this.focusPick(e.clientX - r.left, e.clientY - r.top); if (f) this.onFocus?.(f); };
    el.addEventListener('dblclick', this.dblHandler);
  }

  // ── 촬영 (PM-07 · 08)
  /** 이 기기에서 한 번에 그릴 수 있는 크기 · 타일 · 출력 한도 */
  captureLimits(): CaptureLimits {
    const gl = this.renderer.getContext(); const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[];
    const maxDim = Math.min(this.renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, vp[0] ?? Infinity, vp[1] ?? Infinity);
    return { ...PHOTO_CONFIG.capture, maxDim };
  }
  /**
   * 누른 순간의 장면으로 PNG 한 장. shot의 카메라 · 룩이 없으면 지금 것으로 (카메라는 화면비 틀로 자른다 — getShotCamera). 선택 윤곽 · 강조 · 단계 상자는 빼고 (핀 · 가이드는 DOM이라 애초에 없다),
   * renderFrame으로 그려 렌즈(DOF) · 조명 룩이 화면과 같다. transparent면 바닥(그림자)과 배경을 빼고 조명은 그대로.
   * 크기가 기기 한도를 넘으면 타일로 나눠 그린다 (setViewOffset — 렌즈 효과가 켜져 있으면 타일 경계가 어긋나므로 TOO_LARGE).
   * 그리는 동안 화면의 캔버스 크기를 바꾸지만 모두 한 번의 동기 작업이라 중간 모습이 보이지 않고, 끝나면 원래 크기 · 카메라 · 룩으로 한 번 다시 그린다.
   * 실패는 ShotError(code)로: 호출한 화면이 코드에 따라 안내 · 작은 크기 재시도를 정한다. 기존 snapshot()은 그대로다
   */
  async captureShot(shot: ShotView | null, o: CaptureOptions): Promise<CaptureResult> {
    if (!this.root || !this.parts) throw new ShotError('NOT_READY', 'The model is not loaded yet.');
    if (this.capturing) throw new ShotError('BUSY', 'A photo is already being taken.');
    if (this.contextLost || this.renderer.getContext().isContextLost()) throw new ShotError('CONTEXT_LOST', 'The graphics context was lost.');
    const { width, height } = o.size;
    const plan = planCapture(o.size, this.captureLimits());
    if (plan.mode === 'tiled' && (shot?.lens ?? this.lensView)) throw new ShotError('TOO_LARGE', 'Lens effects need a smaller size than this device can draw in one piece.');
    if (o.signal?.aborted) throw new ShotError('ABORTED');
    const transparent = !!o.transparent;
    this.capturing = true;
    let out: HTMLCanvasElement | null = null;
    try {
      const t0 = performance.now();
      out = document.createElement('canvas'); out.width = width; out.height = height;
      const c2d = out.getContext('2d');
      if (!c2d || out.width !== width || out.height !== height) throw new ShotError('OUT_OF_MEMORY', 'The browser could not allocate the picture.');
      const bg = transparent ? undefined : (shot?.look ? shot.look.background : this.lookNow?.background);
      paintPhotoBackground(c2d, width, height, bg);
      const restore = this.beginShot(shot, width, height, transparent);
      const gl = this.renderer.getContext();
      try {
        const r = this.renderer; r.setPixelRatio(1);
        const edgePr = width / Math.max(1, containRegion({ width: this.host.clientWidth || 1, height: this.host.clientHeight || 1 }, width / height).width);
        const draw = (tw: number, th: number, dx: number, dy: number) => {
          r.setSize(tw, th, false);
          const b = r.getDrawingBufferSize(new Vector2());
          if (b.x !== tw || b.y !== th) throw new ShotError('TOO_LARGE', 'This browser cannot draw a picture this large.');
          this.camera.updateMatrixWorld(true); this.prepareEdges(false, edgePr); this.updateShadows(); this.renderFrame();
          if (gl.getError() === gl.OUT_OF_MEMORY) throw new ShotError('OUT_OF_MEMORY', 'Not enough memory to draw this size.');
          c2d.drawImage(r.domElement, 0, 0, tw, th, dx, dy, tw, th);
        };
        if (plan.mode === 'single') { this.camera.clearViewOffset(); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); draw(width, height, 0, 0); }
        else for (const t of plan.tiles) { this.camera.setViewOffset(width, height, t.x, t.y, t.width, t.height); draw(t.width, t.height, t.x, t.y); }
      } catch (e) {
        throw classifyCaptureError(e, { contextLost: this.contextLost || this.renderer.getContext().isContextLost() });
      } finally { restore(); }
      const t1 = performance.now();
      if (o.signal?.aborted) throw new ShotError('ABORTED');
      const png = out;
      const blob = await new Promise<Blob | null>((res) => { try { png.toBlob(res, 'image/png'); } catch { res(null); } });
      if (!blob) throw new ShotError('ENCODE_FAILED', 'The browser could not make the PNG.');
      return { blob, width, height, tiles: plan.mode === 'tiled' ? plan.tiles.length : 1, ms: { render: t1 - t0, encode: performance.now() - t1 } };
    } finally {
      if (out) { out.width = 0; out.height = 0; } // 큰 캔버스의 메모리를 바로 돌려준다
      this.capturing = false;
    }
  }
  /** 촬영 직전 상태를 저장하고 shot의 카메라 · 룩을 걸고 화면 UI(선택 · 강조 · 단계 상자)를 숨긴다. 돌려주는 함수가 모두 되돌리고 화면을 한 번 다시 그린다 */
  private beginShot(shot: ShotView | null, w: number, h: number, transparent: boolean): () => void {
    const r = this.renderer; const cam = this.camera;
    const saved = {
      pixelRatio: r.getPixelRatio(), size: r.getSize(new Vector2()), view: cam.view ? { ...cam.view } : null, aspect: cam.aspect, fov: cam.fov,
      pos: cam.position.clone(), target: this.controls.target.clone(), roll: this.rollRad, ortho: this.orthoOn, zoom: this.orthoZoomV, half: cam.orthoHalfHeight,
      rig: this.rigNow, floor: this.floorLook, floorOn: this.floorOn, quality: this.qualityNow, lens: this.lensView,
      selected: this.selectedIds, hot: [...this.hot].map((k) => this.parts!.instances[k]!.id), stepBox: this.stepBox?.visible ?? true,
    };
    // 화면 UI는 결과에 넣지 않는다 (선택 윤곽 · 선택 색 · 목록에서 가리킨 강조 · 단계 상자)
    if (saved.selected.length) this.select(null);
    if (saved.hot.length) this.setHot([]);
    if (this.stepBox) this.stepBox.visible = false;
    if (shot?.look) this.applyLook(shot.look);
    if (shot && 'lens' in shot) this.lensView = shot.lens ?? null;
    this.floorForcedOff = transparent; this.syncFloor();
    // 카메라: 촬영 프레임 기준 값으로 (shot이 없으면 지금 화면을 이 화면비로 자른 것). 컨트롤러는 거치지 않는다 — 감쇠가 구도를 옮기지 않게
    const sc = shot?.camera ?? this.getShotCamera(w / h);
    cam.position.set(...sc.position); this.controls.target.set(...sc.target);
    cam.fov = clampFov(sc.fov); cam.aspect = w / h;
    const dist = cam.position.distanceTo(this.controls.target);
    this.orthoOn = sc.projection === 'orthographic';
    if (this.orthoOn) { this.orthoZoomV = sc.orthoHalfHeight ? orthoHalfHeight(dist, cam.fov, 1) / sc.orthoHalfHeight : 1; cam.orthoHalfHeight = orthoHalfHeight(dist, cam.fov, this.orthoZoomV); } else cam.orthoHalfHeight = null;
    cam.clearViewOffset(); cam.updateProjectionMatrix();
    cam.lookAt(this.controls.target); cam.rotateZ(((sc.roll ?? 0) * Math.PI) / 180); cam.updateMatrixWorld(true);
    return () => {
      cam.position.copy(saved.pos); this.controls.target.copy(saved.target);
      cam.fov = saved.fov; cam.aspect = saved.aspect; cam.view = saved.view; cam.orthoHalfHeight = saved.half;
      this.orthoOn = saved.ortho; this.orthoZoomV = saved.zoom; cam.updateProjectionMatrix();
      cam.lookAt(saved.target); if (saved.roll !== 0) cam.rotateZ(saved.roll); cam.updateMatrix(); cam.updateMatrixWorld(true);
      r.setPixelRatio(saved.pixelRatio); r.setSize(saved.size.x, saved.size.y, false);
      this.rigNow = saved.rig; this.lights.apply(saved.rig); this.setFloorLook(saved.floor); this.floorOn = saved.floorOn; this.floorForcedOff = false; this.syncFloor();
      if (saved.quality !== this.qualityNow) this.setQuality(saved.quality);
      this.lensView = saved.lens;
      if (this.stepBox) this.stepBox.visible = saved.stepBox;
      if (saved.hot.length) this.setHot(saved.hot);
      if (saved.selected.length) this.selectMany(saved.selected);
      this.dirty = true;
      try { this.prepareEdges(false); this.updateShadows(); this.renderFrame(); } catch { /* 다음 프레임이 다시 그린다 */ }
    };
  }

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost); this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.setDoubleClickFocus(false);
    this.root?.traverse((o) => { if (o instanceof Mesh) { o.geometry.disposeBoundsTree?.(); o.geometry.dispose(); } });
    for (const line of [this.hotLine, this.xrayLine]) {
      for (const pair of line.twins.values()) for (const t of pair) if (t instanceof InstancedMesh) t.dispose();
      line.mat?.dispose(); line.mask?.dispose();
    }
    for (const t of this.rimTwins.values()) if (t instanceof InstancedMesh) t.dispose();
    this.rimMat?.dispose();
    for (const pool of this.ghosts.values()) for (const t of pool) { (t.material as Material).dispose(); t.dispose(); }
    for (const [mesh, orig] of this.swapped) { (mesh.material as Material).dispose(); mesh.material = orig; }
    this.partEdges.dispose(); this.lensPipe?.dispose(); this.ids?.dispose(); this.chromeEnv?.dispose(); this.pmrem.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }

  // ── 안에 묻힌 부품은 몸통만
  private simplify(root: Object3D) {
    this.simplified = [];
    const all: InstancedMesh[] = [];
    root.traverse((o) => { if (o instanceof InstancedMesh) all.push(o); });
    for (const full of all) {
      const levels = (full.userData?.levels ?? full.parent?.userData?.levels) as [number, number, number] | undefined;
      const members = [...((full.userData?.instances ?? full.parent?.userData?.instances) as number[] | undefined ?? [])];
      if (!levels || !full.instanceColor || !(levels[2] > 0 && levels[2] < levels[0]) || !members.some((k) => this.inside.has(k))) continue;
      // 같은 형상 버퍼, 몸통까지만
      const g = new BufferGeometry();
      for (const [name, a] of Object.entries(full.geometry.attributes)) g.setAttribute(name, a);
      g.setIndex(full.geometry.index); g.setDrawRange(0, levels[2]);
      g.boundingBox = full.geometry.boundingBox; g.boundingSphere = full.geometry.boundingSphere;
      const body = new InstancedMesh(g, full.material, members.length);
      body.instanceColor = new InstancedBufferAttribute(new Float32Array(members.length * 3), 3);
      body.position.copy(full.position); body.quaternion.copy(full.quaternion); body.scale.copy(full.scale);
      body.frustumCulled = full.frustumCulled; body.userData = { levels, instances: [] };
      full.parent!.add(body);
      const color = new Map(members.map((k, slot) => [k, instanceColorAt(full, slot, new Color())]));
      full.userData = { ...full.userData, instances: members };
      this.simplified.push({ full, body, members, color });
    }
    this.relayout();
    // 그래도 크면 보이는 부품도 튜브를 빼고 (같은 형상을 쓰는 묶음 모두)
    let triangles = 0;
    this.root?.traverse((o) => {
      const l = (o.userData?.levels ?? o.parent?.userData?.levels) as [number, number, number] | undefined;
      if (l && o instanceof Mesh) triangles += (o.geometry.drawRange.count === Infinity ? l[0] : Math.min(l[0], o.geometry.drawRange.count)) / 3 * (o instanceof InstancedMesh ? o.count : 1);
    });
    if (triangles > FULL_DETAIL_TRIANGLES) this.root?.traverse((o) => {
      const l = (o.userData?.levels ?? o.parent?.userData?.levels) as [number, number, number] | undefined;
      if (l && o instanceof Mesh && o.geometry.drawRange.count === Infinity && l[1] > 0) o.geometry.setDrawRange(0, l[1]);
    });
  }
  /** 완성 모습(단계 · 포즈 없음)이면 안에 묻힌 복사본을 body로, 아니면 모두 full로 — 그리는 것만 앞에 모은다 */
  private relayout() {
    if (!this.simplified.length) return;
    const simple = this.stepNow === null && !this.posedNow && !this.sceneMoved;
    const touched = new Set<number>();
    for (const g of this.simplified) {
      const lists: [InstancedMesh, number[]][] = [[g.full, []], [g.body, []]];
      for (const k of g.members) lists[simple && this.inside.has(k) ? 1 : 0]![1].push(k);
      for (const [mesh, list] of lists) {
        mesh.userData.instances = list; mesh.userData.layout = (mesh.userData.layout ?? 0) + 1;
        mesh.count = list.length; mesh.visible = list.length > 0;
        list.forEach((k, slot) => {
          this.slots[k] = (this.slots[k] ?? []).filter((s) => s.mesh !== g.full && s.mesh !== g.body).concat({ mesh, slot });
          setInstanceColor(mesh, slot, g.color.get(k)!);
          touched.add(k);
        });
        mesh.instanceColor!.needsUpdate = true;
        for (const key of [...this.base.keys()]) if (key.startsWith(`${mesh.uuid}:`)) this.base.delete(key);
      }
    }
    for (const k of touched) this.write(k);
    this.afterWrite();
    for (const k of touched) if (this.tint.has(k) || this.selected.has(k) || this.dim.has(k) || this.hot.has(k) || this.sceneDim.has(k) || this.sceneHot.has(k)) this.repaint(k);
    if (this.sceneHot.size) this.drawOutline();
    if (this.ghost.size) this.drawXray();
    if (this.ids) this.ids.fresh = false;
    this.dirty = true;
  }

  // ── 내부
  private rayAt(x: number, y: number): Raycaster {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster(); ray.firstHitOnly = true;
    if (this.orthoOn) {
      // 직교: 광선은 모두 시선과 나란하다 (원근 카메라로 알고 쏘면 화면 끝에서 어긋난다)
      ray.ray.origin.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1, -1).unproject(this.camera);
      ray.ray.direction.set(0, 0, -1).transformDirection(this.camera.matrixWorld);
      ray.camera = this.camera;
      return ray;
    }
    ray.setFromCamera(new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1), this.camera);
    return ray;
  }
  /** ID 버퍼에서 읽기 — 마지막으로 그린 뒤 장면이 바뀌었으면 먼저 다시 그린다 */
  private idAt(x: number, y: number) {
    const ids = this.ids!;
    if (!ids.fresh) { this.scene.updateMatrixWorld(); ids.draw(this.renderer, this.camera); }
    return ids.read(this.renderer, x, y);
  }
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
    // 비치는(X-ray) 부품은 원래 메시의 자리가 비어 있다 — 부품의 지금 자리로
    const world = !(s.mesh instanceof InstancedMesh) ? s.mesh.matrixWorld : this.ghost.has(k!) ? s.mesh.matrixWorld.clone().multiply(this.posed[k!]!) : this.instanceWorld(s.mesh, s.slot);
    return g.boundingBox!.clone().applyMatrix4(world);
  }
  /** 강조한 부품 색을 강조색 쪽으로 섞는 정도: 고른 색이 없는 관람 장면은 원래 색 그대로 */
  private hotTint() { return this.sceneColor ? SCENE_TINT : this.sceneViewing ? 0 : EMPHASIS_AMOUNT; }
  private tint = new Map<number, Color>();
  private base = new Map<string, Color>();
  private repaint(k: number) {
    const t = this.tint.get(k); const sel = this.selected.has(k) || this.hot.has(k); const dim = this.dim.has(k);
    for (const s of this.slots[k] ?? []) {
      const key = `${s.mesh.uuid}:${s.slot}`;
      if (s.mesh instanceof InstancedMesh && s.mesh.instanceColor) {
        if (!this.base.has(key)) { this.base.set(key, instanceColorAt(s.mesh, s.slot, new Color())); }
        const c = this.base.get(key)!.clone();
        if (dim) c.lerp(STEP_DIM, STEP_DIM_AMOUNT);
        if (this.sceneCinematic) cinematicTint(c, this.sceneHot.get(k) ?? 0, this.sceneDim.get(k) ?? 0);
        else {
          const sd = this.sceneDim.get(k); if (sd) c.lerp(STEP_DIM, sd);
          const hot = this.sceneHot.get(k); if (hot) c.lerp(this.sceneColor ?? EMPHASIS, this.hotTint() * hot);
        }
        if (t) c.lerp(t, 0.75);
        if (sel) c.lerp(HIGHLIGHT, 0.65);
        setInstanceColor(s.mesh, s.slot, c);
      } else {
        const m = s.mesh.material as MeshStandardMaterial;
        if (!this.base.has(key)) this.base.set(key, m.emissive.clone());
        const hot = this.sceneCinematic || !this.hotTint() ? undefined : this.sceneHot.get(k);
        m.emissive.copy(sel ? HIGHLIGHT.clone().multiplyScalar(0.5) : t ? t.clone().multiplyScalar(0.45) : hot ? (this.sceneColor ?? EMPHASIS).clone().multiplyScalar(this.hotTint() * hot) : this.base.get(key)!);
      }
    }
  }
  /** 모델 아래 바닥: 그림자만 받는다 (배경은 그대로 비친다). 모서리 선 · 고르기에는 끼지 않는다 */
  private placeFloor(minY: number, c: Vector3, size: number) {
    this.floor?.removeFromParent();
    const f = new Mesh(new PlaneGeometry(size * 8, size * 8), new ShadowMaterial({ opacity: this.floorLook.opacity, color: new Color(this.floorLook.color), depthWrite: false }));
    f.rotation.x = -Math.PI / 2; f.position.set(c.x, minY - size * 0.0005, c.z); f.receiveShadow = true; f.raycast = () => {}; f.renderOrder = -1; f.visible = this.floorOn && !this.floorForcedOff;
    this.floor = f; this.scene.add(f);
  }
  /** 그림자 지도는 모델(행렬 · 개수 · 보임)이 바뀐 프레임에만 다시 그린다 */
  private updateShadows() {
    if (!this.casters.length) { this.root?.traverse((o) => { if (o instanceof InstancedMesh && o.castShadow) this.casters.push(o); }); }
    let sig = '';
    for (const m of this.casters) sig += `${m.instanceMatrix.version}.${m.count}.${m.visible ? 1 : 0},`;
    sig += `${this.lights.signature()}`;
    if (sig !== this.shadowSig) { this.shadowSig = sig; this.renderer.shadowMap.needsUpdate = true; }
  }
  /**
   * 그리기 직전: 선 묶음이 부품 묶음의 개수 · 보임을 따라가고, 굵기를 지금 화면 배율 · 크기에 맞춘다.
   * 아주 큰 모델(heavy — 보는 사람이 "Turn on anyway"로 켠 경우)은 카메라가 움직이는 동안 선을 숨기고 멈추면 다시 그린다
   * (perf: 1만 부품 · 삼각형 490만에서 선을 켜면 그리기 17–21ms → 움직이는 동안은 끈 것과 같은 9ms)
   */
  private prepareEdges(moving: boolean, pixelRatio?: number) {
    this.edgesHeld = false;
    if (this.edgeMode === 'off') return;
    this.edgesHeld = moving && this.heavy;
    this.partEdges.hold = this.edgesHeld;
    this.partEdges.sync(); this.partEdges.setViewport(pixelRatio ?? this.renderer.getPixelRatio(), this.renderer.getDrawingBufferSize(this.drawSize));
  }
  private resize() {
    const w = this.host.clientWidth || 1; const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.applyFrame(); this.dirty = true;
    this.ids?.setSize(w, h); // 고르기 · 가림에는 CSS 픽셀이면 충분하다 (모바일 메모리)
  }
  private applyFrame() {
    const w = this.host.clientWidth || 1; const h = this.host.clientHeight || 1; const f = this.frameRect;
    // 틀이 화면인 것처럼 구도를 잡고, 화면 전체는 그 틀의 바깥까지 이어서 그린다
    if (f) this.camera.setViewOffset(f.w * w, f.h * h, -f.x * w, -f.y * h, w, h);
    else { this.camera.clearViewOffset(); this.camera.aspect = w / h; }
    this.camera.updateProjectionMatrix();
  }
  private frameRect: { x: number; y: number; w: number; h: number } | null = null;
  /**
   * 화면의 일부(화면에 대한 비율)를 구도의 틀로 삼는다: 보는 점이 그 틀의 가운데에 오고 시야각 · 화면비가 틀의 것이 된다. 그림은 화면 전체에 그린다.
   * 옆에 글을 두는 화면(작품 랜딩 · 전시)에서 모델이 글을 피하게 한다. null = 화면 전체
   */
  setFrame(rect: { x: number; y: number; w: number; h: number } | null) {
    const a = this.frameRect;
    if (a === rect || (a && rect && a.x === rect.x && a.y === rect.y && a.w === rect.w && a.h === rect.h)) return;
    this.frameRect = rect ? { ...rect } : null; this.applyFrame(); this.dirty = true;
  }
  private tick() {
    if (this.anim) {
      const t = Math.min(1, (performance.now() - this.anim.t0) / this.anim.ms); const e = 1 - (1 - t) ** 3;
      const lerp = (a: Vec3, b: Vec3) => a.map((v, i) => v + (b[i]! - v) * e) as Vec3;
      const { from, to, roll, zoom } = this.anim;
      const mix = (a: number, b: number) => a + (b - a) * e;
      this.camera.position.set(...lerp(from.position, to.position)); this.controls.target.set(...lerp(from.target, to.target));
      this.setCameraFov(mix(from.fov, to.fov));
      if (roll) this.rollRad = mix(...roll);
      if (zoom) this.orthoZoomV = mix(...zoom);
      if (t >= 1) this.anim = null;
      this.dirty = true;
    }
    if (this.rollAnim) this.stepRoll();
    if (this.updateControls()) this.dirty = true;
    if (!this.dirty) {
      // 움직임이 멈췄다: 움직이는 동안 숨긴 테두리를 다시 그린다 (아래로 이어서)
      if (!this.edgesHeld) {
        // 미뤄 둔 가림 판정을 지금 화면으로 한 번
        if (this.occPending && this.onFrame) { this.occPending = false; this.occAt = performance.now(); this.onFrame(this.screenPins(true)); }
        return;
      }
    }
    this.dirty = false;
    this.camera.updateMatrix();
    const moving = !this.camera.matrix.equals(this.lastView); this.lastView.copy(this.camera.matrix);
    this.prepareEdges(moving);
    this.updateShadows();
    this.renderFrame();
    if (this.ids) this.ids.fresh = false;
    if (this.onFrame) {
      // 핀 위치는 매 프레임, 가림은 OCCLUSION_MS마다 (그 사이엔 마지막 판정)
      const now = performance.now(); const occ = now - this.occAt >= OCCLUSION_MS;
      if (occ) this.occAt = now;
      this.occPending = !occ;
      this.onFrame(this.screenPins(occ));
    }
  }
  private screenPins(occlusion: boolean): ScreenPin[] {
    const w = this.host.clientWidth; const h = this.host.clientHeight;
    return this.pins.map((p) => {
      const v = this.pinWorld(p);
      if (!v) return { ...p, x: 0, y: 0, visible: false, behind: false };
      const q = v.clone().project(this.camera);
      const visible = q.z < 1 && Math.abs(q.x) <= 1.05 && Math.abs(q.y) <= 1.05;
      const x = (q.x + 1) / 2 * w, y = (1 - q.y) / 2 * h;
      // 가려졌는지: 카메라 → 핀 사이에 다른 부품이 있으면 흐리게
      if (occlusion || !this.behindOf.has(p.number)) this.behindOf.set(p.number, visible && this.isBehind(p, v, x, y));
      return { ...p, x, y, visible, behind: visible && this.behindOf.get(p.number)! };
    });
  }
  private isBehind(p: Pin, v: Vector3, x: number, y: number): boolean {
    if (!this.root) return false;
    // 핀이 붙은 부품 자신은 빼고 본다 (핀 점이 부품 표면 · 안쪽에 있으니까)
    const own = this.indexOfId.get(p.partId);
    if (this.ids && own !== undefined && this.pinOcclusion === 'gpu') {
      // 핀 픽셀에 보이는 게 다른 부품이고, 깊이를 알면 그게 핀보다 앞(1.5mm 넘게)에 있을 때만 가렸다
      const { id, depth } = this.idAt(x, y);
      if (id === 0 || id === own + 1) return false;
      return depth === null || depth < -v.clone().applyMatrix4(this.camera.matrixWorldInverse).z - 1.5;
    }
    // 직교는 카메라 자리가 아니라 핀에서 시선 반대쪽으로 거슬러 본다
    const fwd = this.orthoOn ? this.camera.getWorldDirection(new Vector3()) : null;
    const from = fwd ? v.clone().addScaledVector(fwd, -this.camera.far) : this.camera.position;
    const toCam = from.clone().sub(v);
    const ray = new Raycaster(from, v.clone().sub(from).normalize(), 0, toCam.length() - 1.5);
    return ray.intersectObject(this.root, true).some((h) => this.indexOfHit(h.object as Mesh, h.instanceId) !== own);
  }
}

/**
 * 한 묶음(InstancedMesh — 부품 종류 · 투명도마다)의 복사본들 겉면이 섞여 있으면(같은 1×1 둥근 플레이트가 빨강과 진주 금색) 겉면마다 묶음을 나눈다.
 * 가장 많은 겉면은 원래 묶음에 남고, 나머지는 같은 형상 · 재질 · 부모의 새 묶음이 된다 (행렬 · 색 · extras.instances는 그 복사본만, 순서 그대로).
 * 겉면이 하나뿐인 묶음(거의 모든 모델)은 건드리지 않는다 — 그리기 호출은 겉면이 섞인 묶음에서만 는다.
 * 인스턴싱이 아닌 메시(거울 배치)는 그 복사본의 겉면. 돌려주는 것: 그리는 메시 → 겉면
 */
export function splitBySurface(root: Object3D, surfaceAt: (k: number) => Surface): Map<Mesh, Surface> {
  const out = new Map<Mesh, Surface>();
  const meshes: Mesh[] = [];
  root.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  for (const o of meshes) {
    const idx = (o.userData?.instances ?? o.parent?.userData?.instances) as number[] | undefined;
    if (!idx?.length) continue;
    if (!(o instanceof InstancedMesh)) { out.set(o, surfaceAt(idx[0]!)); continue; }
    const groups = new Map<string, { s: Surface; slots: number[] }>();
    idx.forEach((k, slot) => {
      if (slot >= o.count) return;
      const s = surfaceAt(k); const key = surfaceKey(s);
      const g = groups.get(key); if (g) g.slots.push(slot); else groups.set(key, { s, slots: [slot] });
    });
    const list = [...groups.values()].sort((a, b) => b.slots.length - a.slots.length);
    if (list.length <= 1) { out.set(o, list[0]?.s ?? ABS); continue; }
    const [keep, ...rest] = list as [typeof list[0], ...typeof list];
    const m = new Matrix4();
    const take = (t: InstancedMesh, slots: number[]) => {
      const c = o.instanceColor;
      const color = c ? new InstancedBufferAttribute(new Float32Array(slots.length * c.itemSize), c.itemSize) : null;
      const matrix = new InstancedBufferAttribute(new Float32Array(slots.length * 16), 16);
      slots.forEach((slot, i) => {
        o.getMatrixAt(slot, m); m.toArray(matrix.array, i * 16);
        if (c && color) for (let j = 0; j < c.itemSize; j++) color.array[i * c.itemSize + j] = c.array[slot * c.itemSize + j]!;
      });
      return { matrix, color, instances: slots.map((s) => idx[s]!) };
    };
    for (const g of rest) {
      const d = take(o, g.slots);
      const t = new InstancedMesh(o.geometry, o.material, g.slots.length);
      t.instanceMatrix = d.matrix; t.instanceColor = d.color;
      t.name = o.name; t.position.copy(o.position); t.quaternion.copy(o.quaternion); t.scale.copy(o.scale); t.frustumCulled = o.frustumCulled;
      t.userData = { ...o.userData, levels: o.userData?.levels ?? o.parent?.userData?.levels, instances: d.instances };
      o.parent!.add(t);
      out.set(t, g.s);
    }
    const d = take(o, keep.slots);
    o.instanceMatrix = d.matrix; o.instanceColor = d.color; o.count = keep.slots.length;
    o.userData = { ...o.userData, levels: o.userData?.levels ?? o.parent?.userData?.levels, instances: d.instances };
    out.set(o, keep.s);
  }
  return out;
}

/**
 * 인스턴스 색 읽기 · 쓰기. litor-pack의 glb는 인스턴스 색이 RGBA(itemSize 4)라 three의 getColorAt/setColorAt(늘 3칸씩)을 쓰면
 * 두 번째 복사본부터 옆 칸을 읽어 색이 뒤섞인다 (흐리게 · 강조 · 색 입히기가 엉뚱한 색). itemSize를 따르는 getX/setXYZ로
 */
export function instanceColorAt(m: InstancedMesh, i: number, c: Color): Color {
  const a = m.instanceColor!; return c.setRGB(a.getX(i), a.getY(i), a.getZ(i));
}
export function setInstanceColor(m: InstancedMesh, i: number, c: Color) {
  const a = m.instanceColor!; a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true;
}

const round = (v: Vec3): Vec3 => v.map((x) => Math.round(x * 100) / 100) as Vec3;
