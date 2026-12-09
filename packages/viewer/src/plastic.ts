// 실제 레고처럼 보이는 재질 · 빛 (ABS 플라스틱). 사진 조사에서 얻은 특징:
//  - 색이 아주 진하고 순하다 (ACES는 채도를 죽여 Neutral 톤매핑을 쓴다)
//  - 윗면 · 스터드 꼭대기에 소프트박스의 길고 부드러운 하이라이트가 비친다 (거칠기 0.3쯤의 새틴 광택 + 얇은 클리어코트)
//  - 벽돌끼리 맞닿은 틈 · 스터드 밑이 어둡다 (그림자)
//  - 투명 부품은 색을 띤 맑은 유리처럼 반짝인다
import { BackSide, Color, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Mesh, PlaneGeometry, Scene, SphereGeometry, ShaderMaterial, type Material } from 'three';

/** 불투명 · 일반 도료 재질의 값 (한 곳에서만 고친다) */
export const PLASTIC = {
  roughness: 0.32,
  clearcoat: 0.35,
  clearcoatRoughness: 0.22,
  /** 비치는 부품은 더 매끈하다 */
  glassRoughness: 0.08,
  envMapIntensity: 1,
};

/**
 * litor-pack의 glb는 재질이 거칠기 0.4의 MeshStandardMaterial이다. 같은 색 · 투명도에 플라스틱 광택(클리어코트)을 얹은 재질로 바꾼다.
 * 금속(metalness > 0.5: 크롬 · 메탈릭)은 그대로 둔다 — 거울처럼 비치는 것이 맞다
 */
export function plasticMaterial(base: Material): Material {
  if (!(base instanceof MeshStandardMaterial) || base instanceof MeshPhysicalMaterial) return base;
  const m = new MeshPhysicalMaterial();
  m.name = base.name; m.color.copy(base.color); m.vertexColors = base.vertexColors;
  m.side = base.side; m.transparent = base.transparent; m.opacity = base.opacity; m.depthWrite = base.depthWrite;
  m.metalness = base.metalness; m.roughness = base.roughness; m.envMapIntensity = PLASTIC.envMapIntensity;
  m.userData = { ...base.userData };
  m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1; // 모서리 선이 면에 묻히지 않게 면을 살짝 뒤로
  if (base.metalness > 0.5) { m.roughness = Math.max(0.05, base.roughness); return m; }
  if (base.transparent) { m.roughness = PLASTIC.glassRoughness; m.clearcoat = 1; m.clearcoatRoughness = 0.05; m.specularIntensity = 1; return m; }
  m.roughness = PLASTIC.roughness; m.clearcoat = PLASTIC.clearcoat; m.clearcoatRoughness = PLASTIC.clearcoatRoughness;
  return m;
}

/**
 * 사진 스튜디오 같은 환경: 은은한 그라데이션 하늘 + 사각 소프트박스 몇 개. 평평한 윗면에 사각 하이라이트가 비치고
 * 옆면은 부드럽게 어두워진다 (RoomEnvironment보다 대비가 크고 하이라이트가 길다). PMREMGenerator.fromScene에 넣는다
 */
export function studioEnvironment(): Scene {
  const scene = new Scene();
  const dome = new Mesh(new SphereGeometry(50, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { top: { value: new Color(0.95, 0.96, 1.0) }, mid: { value: new Color(0.55, 0.56, 0.6) }, bottom: { value: new Color(0.2, 0.2, 0.22) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float h; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; void main(){ vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.7)) : mix(mid, bottom, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0); }',
  }));
  scene.add(dome);
  const box = (w: number, h: number, power: number, pos: [number, number, number], tint = 0xffffff) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power), side: 2 }));
    m.position.set(...pos); m.lookAt(0, 0, 0); scene.add(m);
  };
  box(30, 22, 9, [-26, 30, 24]); // 키: 왼쪽 위 앞
  box(14, 30, 3.5, [34, 8, 10], 0xdfe8ff); // 채움: 오른쪽, 약간 차갑게
  box(40, 8, 6, [0, 36, -30]); // 뒤 위 띠: 윤곽을 살리는 림
  box(26, 26, 3, [0, 46, 0]); // 위
  return scene;
}
