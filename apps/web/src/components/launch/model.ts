// Sample Car의 3D: 제품 뷰어(packages/viewer)의 재질 · 빛으로 GLB의 인스턴스를 부품 하나씩 떼어 놓는다.
// 랜딩(car3d.ts)과 정지 그림을 굽는 scripts/landing-assets.mjs가 같이 쓴다. three가 들어 있어 랜딩은 동적 import로만 부른다
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { partBoxes, plasticMaterial, setBevel, studioEnvironment } from '@lefa/viewer/plastic';
import { surfaceOf } from '@lefa/viewer/realism';

export type PartsFile = {
  parts: { designation: string; name: string; category?: string }[];
  colors: { code: number; name: string; rgb: string; alpha?: number | null }[];
  instances: { id: string; part: number; color: number; step?: number | null }[];
};
export type Pose = { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 };
export type Item = {
  k: number; g: THREE.Group; inst: PartsFile['instances'][number]; color: PartsFile['colors'][number]; part: PartsFile['parts'][number];
  size: THREE.Vector3; home: Pose; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3;
};

export const FOV = 22;

/** 렌더러 · 빛 · 그림자 바닥. WebGL을 못 쓰면 여기서 던진다 */
export function makeStage(canvas: HTMLCanvasElement, pixelRatio: number) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnvironment(), 0.02).texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 0.35));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(100, 220, 150); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 20, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12; sun.shadow.radius = 4;
  scene.add(sun);
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.2, color: 0x1b1d22 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.05; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 8000);
  return { renderer, scene, camera, floor, floorMat };
}

export async function loadItems(scene: THREE.Scene, glb: ArrayBuffer, parts: PartsFile): Promise<Item[]> {
  const gltf = await new GLTFLoader().parseAsync(glb, '');
  gltf.scene.updateMatrixWorld(true);
  const colorOf = new Map(parts.colors.map((c) => [c.code, c]));
  const found: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh); });
  const items: Item[] = [];
  for (const o of found) {
    const idx = (o.userData.instances ?? o.parent!.userData.instances) as number[];
    const levels = o.userData.levels ?? o.parent!.userData.levels;
    const geo = o.geometry; geo.computeBoundingBox();
    const center = geo.boundingBox!.getCenter(new THREE.Vector3()), size = geo.boundingBox!.getSize(new THREE.Vector3());
    const look = { bevel: { value: new THREE.Vector2(0.65, 1) }, ...partBoxes(geo.getAttribute('position'), geo.index, levels) };
    idx.forEach((k, slot) => {
      const inst = parts.instances[k]!, color = colorOf.get(inst.color)!, part = parts.parts[inst.part]!;
      const world = new THREE.Matrix4();
      const inm = o as THREE.InstancedMesh;
      if (inm.isInstancedMesh) { inm.getMatrixAt(slot, world); world.premultiply(o.matrixWorld); } else world.copy(o.matrixWorld);
      const base = (Array.isArray(o.material) ? o.material[0]! : o.material).clone() as THREE.MeshStandardMaterial;
      base.vertexColors = false; base.color.setStyle(color.rgb);
      if (color.alpha != null) { base.transparent = true; base.opacity = color.alpha; base.depthWrite = false; }
      const mat = plasticMaterial(base, surfaceOf(color, part), look); setBevel(mat, true);
      const mesh = new THREE.Mesh(geo, mat); mesh.position.copy(center).negate();
      mesh.castShadow = color.alpha == null; mesh.receiveShadow = true;
      const g = new THREE.Group(); g.add(mesh); scene.add(g);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      world.decompose(p, q, s);
      const at = center.clone().applyMatrix4(world);
      g.position.copy(at); g.quaternion.copy(q); g.scale.copy(s);
      items[k] = { k, g, inst, color, part, size, home: { p: at, q, s: s.clone() }, p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
    });
  }
  return items;
}

/** 방위(az) · 높이(el)의 카메라 축: f 앞(카메라 쪽) · r 오른쪽 · u 위 */
export function basis(az: number, el: number) {
  const f = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const r = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), u = new THREE.Vector3().crossVectors(f, r);
  return { f, r, u };
}
