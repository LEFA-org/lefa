// Media Lab v2의 빛과 강조 외곽선 (ML-018 · ML-016). 장면 평가기(evaluate)가 정한 빛 목록을 그대로 놓고, 강조할 부품 둘레에 화면 두께가 같은 외곽선을 그린다.
// 미리보기 · 내보내기가 같은 뷰어로 그리니 여기만 맞으면 화면과 파일이 같다
import { AlwaysStencilFunc, BackSide, Color, DirectionalLight, DoubleSide, HemisphereLight, KeepStencilOp, MeshBasicMaterial, NotEqualStencilFunc, ReplaceStencilOp, Vector2, Vector3, type Material, type Scene, type WebGLRenderer } from 'three';
import type { Vec3 } from './viewer';

/** media-scene/lighting의 LightRig와 같은 모양 (뷰어는 앱 코드를 모른다) */
export type LightRig = {
  hemisphere: { sky: string; ground: string; intensity: number };
  environment: number;
  lights: { color: string; intensity: number; direction: Vec3 }[];
  /** 바닥(그림자만 받는 면)의 그림자 불투명도 · 색 (어두운 배경은 짙게). 없으면 기본 (FLOOR_DEFAULT) */
  floor?: { opacity: number; color: string };
};
/** 바닥 그림자의 기본: 공개 뷰어 · 밝은 배경 */
export const FLOOR_DEFAULT = { opacity: 0.22, color: '#1b1d22' };

/** 그림자 지도 한 변 (픽셀) */
export const SHADOW_MAP = 2048;

/** 뷰어의 기본 빛 (작품 화면 · 스튜디오). setLights(null)이면 이것으로 돌아간다 */
export const DEFAULT_LOOK = { hemisphere: { sky: 0xffffff, ground: 0x404040, intensity: 0.35 }, sun: { intensity: 1.9, position: [1, 2, 1.5] as Vec3 }, environment: 0.7 };

/**
 * 방향(모델 → 빛, 단위 벡터)을 방위 · 고도 각각 stepDeg 격자로 맞춘다. 그림자를 던지는 빛이 장면 안 조명 키프레임으로 움직이는 동안 미리보기가 그림자 지도를 다시 그리는 횟수를 줄이는 데 쓴다
 * (격자를 넘을 때만 지도를 다시 그린다). 결과는 방향 하나로만 정해진다 — 같은 프레임은 어떤 순서로 봐도 같은 그림. stepDeg가 0 이하면 그대로
 */
export function snapDirection(d: Vec3, stepDeg: number): Vec3 {
  if (!(stepDeg > 0)) return d;
  const len = Math.hypot(d[0], d[1], d[2]); if (len < 1e-9) return d;
  const s = (stepDeg * Math.PI) / 180;
  const el = Math.round(Math.asin(Math.max(-1, Math.min(1, d[1] / len))) / s) * s, az = Math.round(Math.atan2(d[0], d[2]) / s) * s;
  const c = Math.cos(el); const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [r(Math.sin(az) * c), r(Math.sin(el)), r(Math.cos(az) * c)];
}

/** 반구광 하나 + 방향광 여럿. 방향광은 모자라면 더 만들고 남으면 끈다 (지우고 다시 만들면 셰이더를 다시 짠다) */
export class SceneLights {
  readonly hemisphere: HemisphereLight;
  readonly directional: DirectionalLight[] = [];
  /** 모델 한가운데와 반지름. 방향광은 여기를 바라보고, 첫 방향광의 그림자 상자가 여기에 맞는다 */
  private focus = { center: new Vector3(), radius: 0 };
  private dirs: Vec3[] = [];
  /** 그림자를 던지는 첫 방향광의 방향을 이 각(도) 격자로 맞춘다 — 0이면 그대로 (내보내기 · 공개 뷰어). 미리보기만 켠다 (setStep) */
  private stepDeg = 0;
  constructor(private scene: Scene) {
    const d = DEFAULT_LOOK;
    this.hemisphere = new HemisphereLight(d.hemisphere.sky, d.hemisphere.ground, d.hemisphere.intensity);
    scene.add(this.hemisphere);
    this.sun(0);
    this.apply(null);
  }
  private sun(i: number): DirectionalLight {
    let l = this.directional[i];
    if (!l) { l = new DirectionalLight(0xffffff, 0); this.directional[i] = l; this.scene.add(l, l.target); if (i === 0) l.castShadow = true; }
    return l;
  }
  /** 방향광의 자리: 모델 중심에서 방향 쪽으로 멀리. 방향(position → target)이 같으니 빛은 그대로고, 그림자 상자만 모델에 맞는다 */
  private place(i: number) {
    const l = this.directional[i]!; const { center, radius } = this.focus;
    if (radius <= 0) { l.position.set(...(this.dirs[i] ?? [0, 1, 0])); return; } // 모델이 없으면 원점에서의 방향 그대로
    const d = new Vector3(...this.dirs[i]!).normalize();
    l.target.position.copy(center); l.target.updateMatrixWorld();
    l.position.copy(center).addScaledVector(d, Math.max(radius, 1) * 3);
    if (i !== 0 || radius <= 0) return;
    const c = l.shadow.camera; const r = radius * 1.05;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = radius * 0.5; c.far = radius * 5.5; c.updateProjectionMatrix();
    l.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP); l.shadow.bias = -0.0004; l.shadow.normalBias = radius * 0.0015; l.shadow.radius = 3;
  }
  /** 빛이 바뀌었는지 보는 값 (그림자 지도를 다시 그릴지) */
  /** 첫 방향광의 격자 (도, 0 = 끔). 바꾸면 다음 apply부터 */
  setStep(deg: number) { this.stepDeg = deg > 0 ? deg : 0; }
  signature(): string {
    // 격자를 켜면 그림자 지도에는 그림자를 던지는 첫 빛만 본다 (나머지 빛이 움직여도 지도는 그대로 — 위치는 격자 안에서 같다)
    if (this.stepDeg > 0) { const l = this.directional[0]; return l ? `${l.visible ? 1 : 0}${l.position.x.toFixed(2)},${l.position.y.toFixed(2)},${l.position.z.toFixed(2)}` : ''; }
    return this.directional.map((l) => `${l.visible ? 1 : 0}${l.position.x.toFixed(2)},${l.position.y.toFixed(2)},${l.position.z.toFixed(2)}`).join(';');
  }
  /** 모델이 바뀌면 부른다 */
  fit(center: Vector3, radius: number) {
    this.focus = { center: center.clone(), radius };
    this.directional.forEach((_, i) => this.place(i));
  }
  apply(rig: LightRig | null) {
    const d = DEFAULT_LOOK;
    if (!rig) {
      this.hemisphere.color.set(d.hemisphere.sky); this.hemisphere.groundColor.set(d.hemisphere.ground); this.hemisphere.intensity = d.hemisphere.intensity;
      const s = this.sun(0); s.color.set(0xffffff); s.intensity = d.sun.intensity; this.dirs[0] = d.sun.position; this.place(0); s.visible = true;
      for (const l of this.directional.slice(1)) { l.visible = false; l.intensity = 0; }
      this.scene.environmentIntensity = d.environment;
      return;
    }
    this.hemisphere.color.set(rig.hemisphere.sky); this.hemisphere.groundColor.set(rig.hemisphere.ground); this.hemisphere.intensity = rig.hemisphere.intensity;
    // 방향광의 방향 = position → target(원점). target을 장면에 넣지 않아도 원점이다
    rig.lights.forEach((spec, i) => { const l = this.sun(i); l.color.set(spec.color); l.intensity = spec.intensity; this.dirs[i] = i === 0 ? snapDirection(spec.direction, this.stepDeg) : spec.direction; this.place(i); l.visible = true; });
    for (const l of this.directional.slice(rig.lights.length)) { l.visible = false; l.intensity = 0; }
    this.scene.environmentIntensity = rig.environment;
  }
}

/** 외곽선 색 · 두께 (짧은 변의 이 비율 — 1080px 출력에서 5px쯤, 미리보기도 같은 비율이라 같아 보인다. 아주 작은 미리보기도 2px은) */
export const OUTLINE_COLOR = new Color('#ffc233');
export const OUTLINE_WIDTH = 0.005;
export const OUTLINE_MIN_PX = 2;
/** 관람 장면의 외곽선: 부품 모서리에서 끊겨 거칠어 보이지 않게 얇게 (TBD) */
export const VIEW_OUTLINE_WIDTH = 0.0018;
export const VIEW_OUTLINE_MIN_PX = 1.5;
export const outlinePx = (width: number, height: number, thin = false) => (thin
  ? Math.max(VIEW_OUTLINE_MIN_PX, Math.min(width, height) * VIEW_OUTLINE_WIDTH)
  : Math.max(OUTLINE_MIN_PX, Math.min(width, height) * OUTLINE_WIDTH));

/** 스텐실 값: 강조한 부품의 실루엣 (외곽선은 그 밖에만 — 유리처럼 비치는 부품도 속이 칠해지지 않는다). 렌더러는 stencil: true */
export const OUTLINE_STENCIL = 1;
/** X-ray(ML-102) 부품의 가장자리: 강조 외곽선과 같은 방법, 다른 색 · 다른 스텐실 값 (둘이 함께 있어도 서로 지우지 않는다) */
export const XRAY_EDGE = new Color('#8fd0ff');
export const XRAY_STENCIL = 2;
/** 실루엣 가리개: 색 · 깊이는 쓰지 않고 스텐실만 (가려진 부분도 — 외곽선 자체는 깊이 검사를 받는다). 불투명 차례라 외곽선보다 먼저 그려진다 */
export function outlineMaskMaterial(stencil = OUTLINE_STENCIL): MeshBasicMaterial {
  return new MeshBasicMaterial({
    colorWrite: false, depthWrite: false, depthTest: false, side: DoubleSide,
    stencilWrite: true, stencilRef: stencil, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp, stencilZFail: ReplaceStencilOp, stencilFail: ReplaceStencilOp,
  });
}

/**
 * 뒤집은 껍질 외곽선: 부품의 뒷면만, 화면에서 법선 방향으로 outlinePx만큼 밀어 그리고, 실루엣(스텐실) 밖에만 남긴다.
 * 인스턴싱이든 아니든 같은 재질. 두께는 그리기 직전에 렌더러 크기로 맞춘다 (updateOutline)
 */
export function outlineMaterial(color: Color = OUTLINE_COLOR, stencil = OUTLINE_STENCIL): MeshBasicMaterial {
  const m = new MeshBasicMaterial({
    color, side: BackSide, toneMapped: false, transparent: true, opacity: 1,
    stencilWrite: true, stencilWriteMask: 0, stencilRef: stencil, stencilFunc: NotEqualStencilFunc, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
  });
  const uniforms = { uOutlinePx: { value: 3 }, uViewport: { value: new Vector2(1, 1) } };
  m.userData.outline = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uOutlinePx;\nuniform vec2 uViewport;\nvoid main() {').replace('#include <project_vertex>', [
      '#include <project_vertex>',
      '  vec3 oN = normal;',
      '  #ifdef USE_INSTANCING',
      '    oN = mat3( instanceMatrix ) * oN;',
      '  #endif',
      '  vec4 cN = projectionMatrix * vec4( normalMatrix * oN, 0.0 );',
      '  float oL = length( cN.xy );',
      '  if ( oL > 1e-6 ) gl_Position.xy += cN.xy / oL * uOutlinePx * 2.0 / uViewport * gl_Position.w;',
    ].join('\n'));
  };
  return m;
}

const size = new Vector2();
/** 렌더러가 그리는 크기에 맞춰 두께를 정한다 (픽셀 비율을 바꾸거나 출력 크기가 달라도 같은 비율) */
export function updateOutline(m: MeshBasicMaterial, r: WebGLRenderer, thin = false) {
  const u = m.userData.outline as { uOutlinePx: { value: number }; uViewport: { value: Vector2 } };
  r.getDrawingBufferSize(size);
  u.uViewport.value.set(Math.max(1, size.x), Math.max(1, size.y));
  u.uOutlinePx.value = outlinePx(size.x, size.y, thin);
}

/**
 * X-ray 부품의 몸: 원래 재질(색 · 빛 받는 법)을 그대로 복사해 비치게 — 깊이는 쓰지 않아 뒤의 부품이 보인다. 불투명도는 그리는 쪽이 opacity로 정한다.
 * 인스턴스 색(instanceColor)은 원래처럼 쓴다 (W1A 색 고침: 인스턴스 색 읽기 · 쓰기는 viewer instanceColorAt · setInstanceColor)
 */
export function xrayMaterial(base: Material): Material {
  const m = base.clone();
  m.transparent = true; m.depthWrite = false; m.opacity = 1;
  // 둥근 모서리 · 알갱이 셰이더(plastic.ts)와 그 #define은 clone이 옮기지 않는다 — 같은 uniform · define을 그대로 쓴다
  if (base.userData.lefaLook) { m.onBeforeCompile = base.onBeforeCompile; m.userData.lefaLook = base.userData.lefaLook; m.defines = { ...base.defines }; }
  return m;
}
