// 테두리 (Edges): 부품의 단단한 모서리에 가늘고 어두운 선 (레고 설명서 · LDView 느낌). 단계 · 굵기 · 색은 edge-look.ts.
//
// 어떻게 그리나 — 굵기가 있는 선을 인스턴싱 그대로:
//  - WebGL의 선(LINES)은 거의 모든 기기에서 1픽셀이라 굵기(얇게 1px · 또렷하게 2px × 화면 배율)를 낼 수 없다.
//  - three의 Line2/LineSegments2는 선분 하나를 인스턴스 하나로 그려서, 부품마다의 인스턴스 행렬(EXT_mesh_gpu_instancing)과 함께 쓸 수 없다.
//  - 그래서 부품 형상마다 EdgesGeometry를 한 번 뽑아, 선분 하나를 사각형(정점 4개 · 삼각형 2개)으로 펼친 "두꺼운 선" 형상을 만든다.
//    정점은 자기 끝점 · 반대 끝점 · 옆(±1)을 갖고, 셰이더가 화면에서 선 방향에 수직으로 굵기의 반만큼 민다.
//    이 형상은 보통 메시라서 부품 메시의 instanceMatrix · instanceColor를 그대로 함께 쓴다 —
//    포즈 · 조립 단계(크기 0) · 숨김 · X-ray(원래 자리를 비움) · 색 입히기 · 흐리게가 따로 손대지 않아도 따라온다.
//  - 면이 선을 덮지 않게 부품 재질은 polygonOffset으로 살짝 뒤로 민다 (plastic.ts). 선은 불투명이라 투명 부품 뒤의 선은 유리에 비쳐 보인다.
//  - 끄면 형상을 만들지도 않는다 (처음 켤 때 만든다). 그린 그림(preserveDrawingBuffer · 스냅샷)에 선이 그대로 들어간다.
import { BufferAttribute, BufferGeometry, DoubleSide, EdgesGeometry, InstancedMesh, Mesh, ShaderMaterial, Vector2 } from 'three';
import { EDGE_ANGLE, EDGE_FLOOR, EDGE_LOOK, edgeWidthPx, type EdgeMode } from './edge-look';

/** 형상의 단단한 모서리 → 두꺼운 선 형상 (선분마다 정점 4개: 이쪽 끝 · 반대 끝 · 옆) */
export function fatEdgeGeometry(src: BufferGeometry, angle = EDGE_ANGLE): BufferGeometry {
  const edges = new EdgesGeometry(src, angle);
  const p = edges.getAttribute('position').array as ArrayLike<number>;
  const n = Math.floor(p.length / 6);
  const pos = new Float32Array(n * 12); const other = new Float32Array(n * 12); const side = new Float32Array(n * 4);
  const index = n * 4 > 65535 ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = i * 6, b = a + 3;
    // v0 = A (+), v1 = A (−), v2 = B (+), v3 = B (−). 셰이더의 옆 방향은 "이쪽 → 반대쪽"에 수직이라 B 쪽은 뒤집힌다:
    // 화면에서 v0 = A + n, v1 = A − n, v2 = B − n, v3 = B + n → 삼각형 (0,1,2) · (0,2,3)
    for (let k = 0; k < 4; k++) {
      const [me, them] = k < 2 ? [a, b] : [b, a];
      const v = i * 4 + k;
      pos[v * 3] = p[me]!; pos[v * 3 + 1] = p[me + 1]!; pos[v * 3 + 2] = p[me + 2]!;
      other[v * 3] = p[them]!; other[v * 3 + 1] = p[them + 1]!; other[v * 3 + 2] = p[them + 2]!;
      side[v] = k % 2 === 0 ? 1 : -1;
    }
    const v = i * 4;
    index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  edges.dispose();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('other', new BufferAttribute(other, 3));
  g.setAttribute('side', new BufferAttribute(side, 1));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

const VERTEX = /* glsl */ `
uniform float width;
uniform vec2 resolution;
uniform float shade;
uniform float edgeFloor;
attribute vec3 other;
attribute float side;
varying vec3 vEdgeColor;
void main() {
  mat4 mv = modelViewMatrix;
#ifdef USE_INSTANCING
  mv = mv * instanceMatrix;
#endif
  vec4 a = mv * vec4(position, 1.0);
  vec4 b = mv * vec4(other, 1.0);
  // 카메라 앞면(near) 뒤로 넘어간 끝은 앞면까지 잘라 화면 방향을 바르게 (둘 다 뒤면 그리지 않는다)
  // 원근은 [2][3] = -1, 직교(Photo Mode)는 [2][3] = 0 — 근 평면의 시선 방향 z를 각각의 식으로
  float near = projectionMatrix[2][3] == 0.0 ? -(-1.0 - projectionMatrix[3][2]) / projectionMatrix[2][2] : projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);
  float zn = -near * 1.0001;
  if (a.z > zn && b.z > zn) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vEdgeColor = vec3(0.0); return; }
  if (a.z > zn) a = mix(a, b, (zn - a.z) / (b.z - a.z));
  if (b.z > zn) b = mix(b, a, (zn - b.z) / (a.z - b.z));
  vec4 ca = projectionMatrix * a;
  vec4 cb = projectionMatrix * b;
  vec2 half_ = resolution * 0.5;
  vec2 d = cb.xy / cb.w * half_ - ca.xy / ca.w * half_;
  float len = length(d);
  vec2 dir = len > 1e-5 ? d / len : vec2(1.0, 0.0);
  // 옆으로 굵기의 반, 끝은 반대쪽에서 멀어지게 반만큼 더 (모서리끼리 이음이 비지 않게)
  vec2 off = (vec2(-dir.y, dir.x) * side - dir) * (0.5 * width);
  ca.xy += off / half_ * ca.w;
  gl_Position = ca;
  vec3 c = vec3(1.0);
#ifdef USE_INSTANCING_COLOR
  c = instanceColor;
#endif
  // edge-look.ts edgeColor()와 같은 식
  vEdgeColor = max(clamp(c, 0.0, 1.0) * shade, vec3(edgeFloor));
}`;
const FRAGMENT = /* glsl */ `
varying vec3 vEdgeColor;
void main() {
  gl_FragColor = vec4(vEdgeColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function edgeMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'part-edges',
    uniforms: { width: { value: 1 }, resolution: { value: new Vector2(1, 1) }, shade: { value: EDGE_LOOK.thin.shade }, edgeFloor: { value: EDGE_FLOOR } },
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    side: DoubleSide, // 화면에서 민 사각형은 어느 쪽을 볼지 모른다
  });
}

export class PartEdges {
  readonly material = edgeMaterial();
  private readonly geometries = new Map<BufferGeometry, BufferGeometry>();
  private readonly pairs: [Mesh, Mesh][] = [];
  private mode: EdgeMode = 'off';
  /** 잠깐 숨긴다 (큰 모델에서 카메라가 움직이는 동안) */
  hold = false;

  get attached() { return this.pairs.length > 0; }

  /**
   * 부품 메시마다 선 묶음을 자식으로 단다 (같은 형상은 선 형상 하나를 같이 쓴다). 부품 메시만 넘긴다 —
   * 안에 묻힌 부품을 몸통만 그리는 묶음(밖에서 안 보인다) · 외곽선 · X-ray 쌍둥이에는 달지 않는다
   */
  attach(parts: Iterable<Mesh>) {
    const meshes = [...parts].filter((o) => !o.userData.partEdges);
    for (const o of meshes) {
      let geo = this.geometries.get(o.geometry);
      if (!geo) { geo = fatEdgeGeometry(o.geometry); this.geometries.set(o.geometry, geo); }
      let line: Mesh;
      if (o instanceof InstancedMesh) {
        const t = new InstancedMesh(geo, this.material, 0);
        t.instanceMatrix = o.instanceMatrix; // 같은 버퍼
        if (o.instanceColor) t.instanceColor = o.instanceColor;
        t.count = o.count;
        line = t;
      } else line = new Mesh(geo, this.material);
      line.raycast = () => {};
      line.castShadow = line.receiveShadow = false;
      line.frustumCulled = o.frustumCulled;
      line.userData.partEdges = true; o.userData.partEdges = true;
      o.add(line);
      this.pairs.push([o, line]);
    }
    this.sync();
  }

  setMode(mode: EdgeMode) {
    this.mode = mode;
    if (mode !== 'off') this.material.uniforms.shade!.value = EDGE_LOOK[mode].shade;
    this.sync();
  }

  /** 그리기 전에: 굵기(기기 픽셀)와 그리는 크기 */
  setViewport(pixelRatio: number, size: Vector2) {
    this.material.uniforms.width!.value = edgeWidthPx(this.mode, pixelRatio);
    (this.material.uniforms.resolution!.value as Vector2).copy(size);
  }

  /** 프레임마다: 부품 묶음의 개수 · 보임 · 경계를 따라간다 (안에 묻힌 부품을 몸통만 그리는 묶음은 개수가 바뀐다) */
  sync() {
    for (const [o, l] of this.pairs) {
      if (l instanceof InstancedMesh && o instanceof InstancedMesh) { l.count = o.count; if (o.boundingSphere) l.boundingSphere = o.boundingSphere; }
      l.visible = this.mode !== 'off' && !this.hold && o.visible;
    }
  }

  dispose() {
    for (const [o, l] of this.pairs) { l.removeFromParent(); delete o.userData.partEdges; }
    this.pairs.length = 0;
    for (const g of this.geometries.values()) g.dispose();
    this.geometries.clear();
    this.material.dispose();
  }
}
