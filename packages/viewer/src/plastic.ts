// 실제 레고처럼 보이는 재질 · 빛 (ABS 플라스틱). 사진 조사에서 얻은 특징:
//  - 색이 아주 진하고 순하다 (ACES는 채도를 죽여 Neutral 톤매핑을 쓴다)
//  - 윗면 · 스터드 꼭대기에 소프트박스의 길고 부드러운 하이라이트가 비친다 (거칠기 0.3쯤의 새틴 광택 + 얇은 클리어코트)
//  - 벽돌끼리 맞닿은 틈 · 스터드 밑이 어둡다 (그림자)
//  - 투명 부품은 색을 띤 맑은 유리처럼 반짝인다
//  - 크롬은 거울처럼, 진주색은 은은한 금속빛, 고무(타이어)는 거칠고 무광 — 겉면 값은 realism.ts REALISM 한 곳에
//  - 모서리는 살짝 둥글어 빛이 가늘게 걸린다 (가짜 bevel — 아래 patchLook)
import { BackSide, Box3, Color, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Mesh, PlaneGeometry, Scene, SphereGeometry, ShaderMaterial, Vector2, Vector3, Vector4, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import { ABS, finishForMaterial, REALISM, type Surface } from './realism';

/** 불투명 · 일반 도료 재질의 값 — REALISM.finishes에서 (예전 이름 그대로 둔다) */
export const PLASTIC = {
  roughness: REALISM.finishes.abs.roughness,
  clearcoat: REALISM.finishes.abs.clearcoat,
  clearcoatRoughness: REALISM.finishes.abs.clearcoatRoughness,
  /** 비치는 부품은 더 매끈하다 */
  glassRoughness: REALISM.finishes.transparent.roughness,
  envMapIntensity: 1,
};

/**
 * 부품 재질의 셰이더 값. bevel은 뷰어 하나의 모든 재질이 같은 객체를 쓴다 (x: 폭 mm, y: 세기). 켜고 끄기는 setBevel(#define).
 * 상자는 부품 형상마다: body = 몸통만(litor-pack extras.levels[2], 스터드 · 튜브 없음), full = 온전한 모양
 */
export type PartLook = { bevel: { value: Vector2 }; body: Box3; full: Box3 };

/**
 * litor-pack의 glb는 재질이 거칠기 0.4의 MeshStandardMaterial이다. 같은 색 · 투명도에 겉면(surface)의 값을 얹은 재질로 바꾼다.
 * 금속(metalness > 0.5: 다른 변환기의 크롬 · 메탈릭)은 그대로 거울처럼 둔다. look을 주면 둥근 모서리 · 알갱이 셰이더를 붙인다
 */
export function plasticMaterial(base: Material, surface: Surface = ABS, look?: PartLook): Material {
  if (!(base instanceof MeshStandardMaterial) || base instanceof MeshPhysicalMaterial) return base;
  const m = new MeshPhysicalMaterial();
  m.name = base.name; m.color.copy(base.color); m.vertexColors = base.vertexColors;
  m.side = base.side; m.transparent = base.transparent; m.opacity = base.opacity; m.depthWrite = base.depthWrite;
  m.metalness = base.metalness; m.roughness = base.roughness; m.envMapIntensity = PLASTIC.envMapIntensity;
  m.userData = { ...base.userData };
  m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1; // 모서리 선이 면에 묻히지 않게 면을 살짝 뒤로
  if (base.metalness > 0.5) { m.roughness = Math.max(0.05, base.roughness); return m; }
  const finish = finishForMaterial(surface.finish, base.transparent);
  const f = REALISM.finishes[finish];
  m.roughness = f.roughness; m.metalness = f.metalness; m.clearcoat = f.clearcoat; m.clearcoatRoughness = f.clearcoatRoughness; m.specularIntensity = f.specularIntensity; m.envMapIntensity = f.envMapIntensity;
  m.userData.finish = finish;
  if (look) patchLook(m, look, f.fleck && surface.fleck ? { ...f.fleck, color: REALISM.fleckColors[surface.fleck] } : null);
  return m;
}

/**
 * 둥근 모서리 (R3 · 가짜 bevel) — 형상을 늘리지 않고 셰이더에서 법선만 휜다. 고른 방법과 이유:
 *  - fwidth(normal)로 화면에서 모서리 찾기: 안 된다. 레고 부품의 단단한 모서리는 정점이 나뉘어 있어(면마다 법선) 삼각형 안에서는 법선이 일정하고,
 *    미분은 같은 삼각형 안에서만 계산되므로 모서리에서 값이 튀지 않는다.
 *  - 테두리 형상(EdgesGeometry)에 밝은 띠: 화면에서 민 띠는 모서리 양쪽으로 반씩 걸려 실루엣 밖(배경)에도 빛이 번진다. 면 쪽으로만 그리려면
 *    이웃 면 법선을 형상에 더 실어야 하고, 형상 · 그리기 호출이 테두리만큼 는다 (1만 부품에서 선이 그리기를 9 → 21ms로 늘렸다).
 *  - 고른 것 — 부품 상자 기준: 모서리 대부분이 부품 상자(몸통 상자 · 스터드까지 상자)의 면이 만나는 곳에 있다.
 *    조각마다 부품 좌표(인스턴싱 전)로 각 상자 면까지 거리를 재서, widthMm 안이고 그 면과 거의 수직인 면이면 법선을 그 면 쪽으로 휜다.
 *    → 브릭 · 플레이트 · 타일 윗변 · 옆 모서리, 스터드 윗테두리(스터드 옆면이 꼭대기 면에 닿는 곳), 밑면 테두리, 테크닉 구멍 테두리가 잡힌다.
 *    스터드 밑동처럼 오목한 곳은 상자 밖(몸통 위)이라 휘지 않는다. 경사면 · 상자 안쪽의 모서리는 잡지 못한다 (테두리 선이 맡는다).
 *  - 재질 하나의 셰이더라 인스턴싱 · 포즈 · 단계(크기 0) · 숨김 · 강조 · 흐리게 · X-ray(재질을 복사할 때 함께) · 스냅샷이 그대로 따라온다.
 *    ID 버퍼 · 그림자 · 테두리 선은 자기 재질이라 상관없다. Standard는 #define이 없어 #130과 같은 셰이더다 (setBevel).
 *  - 한 픽셀이 bevel 폭보다 넓어지면(멀리서 본 큰 모델) 서서히 끈다 — 반짝이거나 계단지지 않게.
 * 알갱이(speckle · glitter): 부품 좌표의 작은 셀마다 해시로 일부를 금속 알갱이로. 셀이 픽셀보다 작아지면 평균 색으로 바꿔 반짝임을 막는다.
 * customProgramCacheKey는 기본(onBeforeCompile 소스) + defines라 부품 재질들이 셰이더 몇 개(알갱이 · 둥근 모서리 있고 없고)를 같이 쓴다 (값은 재질마다 uniform)
 */
function patchLook(m: MeshPhysicalMaterial, look: PartLook, fleck: { cellMm: number; fraction: number; roughness: number; color: string } | null) {
  const uniforms = {
    lefaBevel: look.bevel,
    lefaBodyMin: { value: look.body.min.clone() }, lefaBodyMax: { value: look.body.max.clone() },
    lefaFullMin: { value: look.full.min.clone() }, lefaFullMax: { value: look.full.max.clone() },
    lefaFleck: { value: fleck ? new Vector4(1 / fleck.cellMm, fleck.fraction, fleck.roughness, 1) : new Vector4(0, 0, 0, 0) },
    lefaFleckColor: { value: new Color(fleck?.color ?? '#ffffff') },
  };
  m.userData.lefaLook = uniforms;
  if (fleck) m.defines = { ...m.defines, LEFA_FLECK: '' };
  m.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms) => lefaShader(sh, uniforms);
}

/**
 * 품질을 바꾼다: Realistic이면 둥근 모서리 코드를 셰이더에 넣는다 (#define — Standard는 #130과 같은 일만 해서 그리기 비용이 그대로다.
 * uniform으로 끄기만 하면 1만 부품에서 정점마다 늘어난 계산으로 그리기가 9.5 → 11.8ms였다). 바꾸면 셰이더를 한 번 다시 만든다
 */
export function setBevel(m: Material, on: boolean) {
  if (!m.userData.lefaLook || ('LEFA_BEVEL' in (m.defines ?? {})) === on) return;
  const d = { ...m.defines }; if (on) d.LEFA_BEVEL = ''; else delete d.LEFA_BEVEL;
  m.defines = d; m.needsUpdate = true;
}

const VERTEX_HEAD = /* glsl */ `#if defined( LEFA_BEVEL ) || defined( LEFA_FLECK )
  varying vec3 vLefaObj;
#endif
#ifdef LEFA_BEVEL
  varying vec3 vLefaAX;
  varying vec3 vLefaAY;
  varying vec3 vLefaAZ;
#endif
void main() {`;
const VERTEX_BODY = /* glsl */ `#include <project_vertex>
  #if defined( LEFA_BEVEL ) || defined( LEFA_FLECK )
    vLefaObj = transformed;
  #endif
  #ifdef LEFA_BEVEL
    mat3 lefaN = normalMatrix;
    #ifdef USE_INSTANCING
      lefaN = lefaN * mat3( instanceMatrix );
    #endif
    vLefaAX = lefaN[ 0 ]; vLefaAY = lefaN[ 1 ]; vLefaAZ = lefaN[ 2 ];
  #endif`;
const FRAGMENT_HEAD = /* glsl */ `#if defined( LEFA_BEVEL ) || defined( LEFA_FLECK )
  varying vec3 vLefaObj;
#endif
#ifdef LEFA_FLECK
  uniform vec4 lefaFleck;
  uniform vec3 lefaFleckColor;
#endif
#ifdef LEFA_BEVEL
uniform vec2 lefaBevel;
uniform vec3 lefaBodyMin;
uniform vec3 lefaBodyMax;
uniform vec3 lefaFullMin;
uniform vec3 lefaFullMax;
varying vec3 vLefaAX;
varying vec3 vLefaAY;
varying vec3 vLefaAZ;
// n: 보기 공간 법선. 부품 상자의 면마다 (몸통 안이면 몸통 상자, 몸통 밖 — 스터드 — 이면 온전한 상자) 거리를 재고,
// 그 면과 거의 수직인 면이 그 면에 widthMm 안으로 다가가면 법선을 그 면 쪽으로 휜다
vec3 lefaBend( vec3 n ) {
  float w = lefaBevel.x;
  vec3 p = vLefaObj;
  vec3 lo = p - lefaBodyMin; vec3 hi = lefaBodyMax - p;
  lo = mix( p - lefaFullMin, lo, step( -0.01, lo ) );
  hi = mix( lefaFullMax - p, hi, step( -0.01, hi ) );
  vec3 rLo = 1.0 - smoothstep( vec3( 0.0 ), vec3( w ), max( lo, 0.0 ) );
  vec3 rHi = 1.0 - smoothstep( vec3( 0.0 ), vec3( w ), max( hi, 0.0 ) );
  vec3 ax = normalize( vLefaAX ); vec3 ay = normalize( vLefaAY ); vec3 az = normalize( vLefaAZ );
  vec3 c = abs( vec3( dot( n, ax ), dot( n, ay ), dot( n, az ) ) );
  vec3 g = 1.0 - smoothstep( 0.25, 0.5, c );
  vec3 b = ( rHi - rLo ) * g;
  float px = length( fwidth( p ) );
  float fade = 1.0 - smoothstep( 0.5 * w, 1.5 * w, px );
  return normalize( n + ( b.x * ax + b.y * ay + b.z * az ) * lefaBevel.y * fade );
}
#endif
void main() {`;
const FLECK = /* glsl */ `#include <metalnessmap_fragment>
  #ifdef LEFA_FLECK
    // 셀마다 해시로 알갱이를 둘지 · 셀 안 어디에 둘지 정하고, 둥근 알갱이 (반지름 = 셀의 0.28)
    vec3 lefaQ = vLefaObj * lefaFleck.x;
    float lefaH = fract( sin( dot( floor( lefaQ ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
    vec3 lefaC = 0.25 + 0.5 * fract( vec3( lefaH * 13.1, lefaH * 71.7, lefaH * 29.3 ) );
    float lefaOn = step( 1.0 - lefaFleck.y, lefaH ) * ( 1.0 - smoothstep( 0.22, 0.3, length( fract( lefaQ ) - lefaC ) ) );
    lefaOn = mix( lefaOn, lefaFleck.y * 0.2, smoothstep( 0.35, 1.0, length( fwidth( vLefaObj ) ) * lefaFleck.x ) ) * lefaFleck.w;
    diffuseColor.rgb = mix( diffuseColor.rgb, lefaFleckColor, lefaOn );
    metalnessFactor = mix( metalnessFactor, 1.0, lefaOn );
    roughnessFactor = mix( roughnessFactor, lefaFleck.z, lefaOn );
  #endif`;
const BEND = /* glsl */ `#include <normal_fragment_maps>
  #ifdef LEFA_BEVEL
    normal = lefaBend( normal );
  #endif`;
const BEND_CLEARCOAT = /* glsl */ `#include <clearcoat_normal_fragment_begin>
  #if defined( LEFA_BEVEL ) && defined( USE_CLEARCOAT )
    clearcoatNormal = normal;
  #endif`;

function lefaShader(sh: WebGLProgramParametersWithUniforms, uniforms: Record<string, { value: unknown }>) {
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader.replace('void main() {', VERTEX_HEAD).replace('#include <project_vertex>', VERTEX_BODY);
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', FRAGMENT_HEAD)
    .replace('#include <metalnessmap_fragment>', FLECK)
    .replace('#include <normal_fragment_maps>', BEND)
    .replace('#include <clearcoat_normal_fragment_begin>', BEND_CLEARCOAT);
}

/**
 * 부품 형상의 두 상자: 온전한 모양과 몸통만 (litor-pack extras.levels[2]개 인덱스 — 스터드 · 튜브를 뺀 앞부분).
 * levels가 없거나 몸통이 비면 몸통 = 온전. 위치 버퍼마다 한 번만 센다 (같은 부품의 묶음들이 위치 버퍼를 같이 쓴다)
 */
const boxCache = new WeakMap<object, { body: Box3; full: Box3 }>();
export function partBoxes(position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }, index: { count: number; getX(i: number): number } | null, levels?: readonly number[] | null): { body: Box3; full: Box3 } {
  const key = position as object;
  const hit = boxCache.get(key);
  if (hit) return hit;
  const v = new Vector3();
  const full = new Box3();
  for (let i = 0; i < position.count; i++) full.expandByPoint(v.set(position.getX(i), position.getY(i), position.getZ(i)));
  const body = new Box3();
  const n = levels && index && levels[2]! > 0 ? Math.min(levels[2]!, index.count) : 0;
  for (let i = 0; i < n; i++) { const k = index!.getX(i); body.expandByPoint(v.set(position.getX(k), position.getY(k), position.getZ(k))); }
  const out = { body: body.isEmpty() ? full.clone() : body, full };
  boxCache.set(key, out);
  return out;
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

/**
 * 크롬 전용 환경: 크롬은 비친 것이 곧 겉모습이라, 회색 하늘만 비치면 무광 회색 금속처럼 보인다.
 * 어두운 방 + 눈높이 조금 위를 두르는 밝은 띠(위에서 내려다본 옆면이 비추는 방향) + 세로 소프트박스 · 위 띠 — 옆면에 밝은 줄과 어두운 면이 번갈아 비쳐 "거울"로 읽힌다 (크롬이 있는 모델에서만 만든다)
 */
export function chromeEnvironment(): Scene {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(50, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { top: { value: new Color(0.55, 0.56, 0.6) }, mid: { value: new Color(0.16, 0.16, 0.18) }, bottom: { value: new Color(0.03, 0.03, 0.035) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float h; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; void main(){ vec3 c = h > 0.0 ? mix(mid, top, pow(h, 1.5)) : mix(mid, bottom, pow(-h, 0.4)); c += vec3(1.5) * smoothstep(0.22, 0.28, h) * (1.0 - smoothstep(0.42, 0.5, h)); gl_FragColor = vec4(c, 1.0); }',
  })));
  const box = (w: number, h: number, power: number, pos: [number, number, number]) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(0xffffff).multiplyScalar(power), side: 2 }));
    m.position.set(...pos); m.lookAt(0, 0, 0); scene.add(m);
  };
  box(7, 40, 6, [-30, 10, 34]); // 왼쪽 앞 세로 띠
  box(7, 40, 4, [36, 10, 22]); // 오른쪽 세로 띠
  box(6, 40, 3, [-10, 10, -44]); // 뒤
  box(44, 8, 2.5, [0, 40, 8]); // 위 가로 띠
  return scene;
}
