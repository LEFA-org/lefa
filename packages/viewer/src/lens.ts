// 렌즈 효과(템플릿 개편 S11): 피사계 심도(DOF)와 속도 블러를 뷰어가 그린 3D 한 장에 거는 후처리. 장면이 정한 값(media-scene lens.ts → viewport.ts ViewerLens)만 받는다 — 숫자는 여기에 없다.
// - 켜지지 않은 프레임은 이 파일이 아무것도 하지 않는다 (뷰어가 평소의 renderer.render 한 번 — 셰이더 패스 · 렌더 타깃 생성 0)
// - 켜진 프레임: 장면을 깊이 텍스처가 있는 렌더 타깃(MSAA)에 그리고 → 화면 가득 사각형 하나로 DOF → (둘 다 켜졌으면 한 장 더) 속도 블러 → 화면. 마지막 패스가 톤매핑 · 색 공간 변환을 한다 (평소 그리기와 같은 결과)
// - 알파를 지킨다: 3D 한 장은 투명 배경이라 흐려져도 모델 가장자리가 투명하게 번지고, 배경(그라디언트)은 나중에 2D로 합성된다. 색은 알파가 곱해진(premultiplied) 채로 섞는다
// - 소프트웨어 GL(SwiftShader 등)이거나 렌더 타깃을 못 만들면 건너뛰고 평소 그림 (안전하게 효과 없음)
import {
  DepthStencilFormat, DepthTexture, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, ShaderMaterial, UnsignedInt248Type, Vector2, Vector3, WebGLRenderTarget,
  Matrix4, type Camera, type Scene, type WebGLRenderer,
} from 'three';

type Vec3 = [number, number, number];
/** media-scene viewport.ts의 ViewerLens와 같은 모양 (뷰어는 api를 읽지 않는다). 반경은 짧은 변 비율 */
export type LensView = {
  dof?: { focusDistance: number; aperture: number; maxRadiusFrac: number; inFocusFrac: number; rampFrac: number; taps: number };
  motionBlur?: { strength: number; shutter: number; maxRadiusFrac: number; taps: number; prev: { position: Vec3; target: Vec3; fov: number } };
};
export type LensPolicy = {
  /** false면 렌즈 효과를 그리지 않는다 (평소 그림) */
  enabled: boolean;
  /** 이 식에 맞는 렌더러(소프트웨어 GL)면 건너뛴다. null = 건너뛰지 않는다 (시험에서 강제로 켤 때) */
  skipRenderer: RegExp | null;
};

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** 둘 다 쓰는 조각: 픽셀마다 고정된 무늬(interleaved gradient noise — 시간에 따라 바뀌지 않는다, 같은 프레임은 늘 같은 그림) */
const COMMON = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** 마지막 패스에서만: 알파 곱한 선형색 → 평소 그리기와 같은 톤매핑 · 색 공간 → 다시 알파 곱한 색 */
const FINISH = /* glsl */ `
#ifdef LENS_FINAL
  vec3 base = acc.a > 0.0001 ? acc.rgb / acc.a : vec3(0.0);
  gl_FragColor = vec4(base, acc.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
#else
  gl_FragColor = acc;
#endif
`;

const DOF_FRAG = /* glsl */ `
#include <packing>
${COMMON}
uniform float uNear, uFar, uFocus, uMaxCoc, uInFocus, uRamp;
float depthMM(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
// 흐림 반경(화소): 초점면과의 깊이 차이 비율이 inFocus 안이면 0, ramp에서 가장 크다
float cocOf(float z) { return smoothstep(uInFocus, uRamp, abs(z - uFocus) / uFocus) * uMaxCoc; }
vec2 vogel(int i, float rot) { float r = sqrt((float(i) + 0.5) / float(TAPS)); float a = float(i) * 2.399963 + rot; return r * vec2(cos(a), sin(a)); }
void main() {
  vec4 c0 = texture2D(tColor, vUv);
  float rot = ign(gl_FragCoord.xy) * 6.2831853;
  vec4 acc;
  if (c0.a < 0.004) {
    // 아무것도 없는 화소: 주변의 흐린 물체가 덮어 오는 만큼만 번진다 (그 물체의 흐림 반경이 이 화소까지 닿을 때, 면적으로 나눠 에너지를 지킨다)
    float R = uMaxCoc; vec4 sum = vec4(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec2 o = vogel(i, rot) * R; vec2 uv = vUv + o / uRes;
      vec4 q = texture2D(tColor, uv);
      if (q.a < 0.004) continue;
      float cq = cocOf(depthMM(uv));
      float cover = clamp(cq - length(o), 0.0, 1.0);
      sum += q * (cover * min(16.0, (R * R) / max(cq * cq, 1.0)));
    }
    acc = sum / float(TAPS);
  } else {
    float z0 = depthMM(vUv); float R = cocOf(z0);
    if (R < 0.5) { acc = c0; }
    else {
      vec4 sum = c0; float wsum = 1.0;
      for (int i = 0; i < TAPS; i++) {
        vec2 o = vogel(i, rot) * R; vec2 uv = vUv + o / uRes;
        vec4 q = texture2D(tColor, uv);
        float w = 1.0;
        if (q.a >= 0.004) {
          float zq = depthMM(uv);
          // 더 가까운 물체는 자기 흐림 반경이 이 화소까지 닿을 때만 섞인다 (또렷한 앞 물체의 색이 뒤 흐린 화소로 번지지 않게)
          if (zq < z0 * 0.98 && cocOf(zq) < length(o)) w = 0.0;
        }
        sum += q * w; wsum += w;
      }
      acc = sum / wsum;
    }
  }
  ${FINISH}
}`;

const MB_FRAG = /* glsl */ `
${COMMON}
uniform mat4 uInvVP, uPrevVP;
uniform float uBgDepth, uScale, uMaxPx;
void main() {
  float d = texture2D(tDepth, vUv).x;
  // 모델이 없는 화소(깊이 1)는 카메라가 바라보는 점의 깊이에 있다고 본다 — 모델 가장자리의 번짐이 자연스럽게 이어진다
  float dd = d >= 0.99999 ? uBgDepth : d;
  vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, dd * 2.0 - 1.0, 1.0); w /= w.w;
  vec4 p = uPrevVP * w; vec2 prevUv = (p.xy / p.w) * 0.5 + 0.5;
  vec2 v = (vUv - prevUv) * uScale;
  float px = length(v * uRes);
  if (px > uMaxPx) v *= uMaxPx / px;
  float j = ign(gl_FragCoord.xy);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < TAPS; i++) acc += texture2D(tColor, vUv + v * ((float(i) + j) / float(TAPS) - 0.5));
  acc /= float(TAPS);
  ${FINISH}
}`;

export class LensPipeline {
  private rt: WebGLRenderTarget | null = null;
  private mid: WebGLRenderTarget | null = null;
  private quad: Mesh;
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mats = new Map<string, ShaderMaterial>();
  private prevCam = new PerspectiveCamera();
  private size = new Vector2();
  private ok: boolean | null = null;
  private tmp = new Matrix4();
  /** 마지막으로 렌즈 패스를 그린 프레임에 쓴 시간 (측정용 — 켜졌을 때만 갱신) */
  lastMs = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    this.quad = new Mesh(new PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
  }

  /** 이 기기에서 렌즈 효과를 그릴 수 있는가 (한 번만 판단): 소프트웨어 GL이 아니고, 반 · 실수 렌더 타깃이 된다 */
  supported(policy: LensPolicy): boolean {
    if (this.ok !== null && !policy.skipRenderer) return this.ok;
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const soft = !!policy.skipRenderer && policy.skipRenderer.test(name);
    const ext = this.renderer.extensions;
    this.ok = !soft && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
    return this.ok;
  }

  private target(w: number, h: number, withDepth: boolean): WebGLRenderTarget {
    const t = new WebGLRenderTarget(w, h, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: withDepth, stencilBuffer: withDepth, samples: withDepth ? Math.min(4, this.renderer.capabilities.maxSamples) : 0 });
    if (withDepth) { t.depthTexture = new DepthTexture(w, h); t.depthTexture.format = DepthStencilFormat; t.depthTexture.type = UnsignedInt248Type; }
    return t;
  }
  private ensure(w: number, h: number, needMid: boolean) {
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.rt = this.target(w, h, true); }
    if (needMid && (!this.mid || this.mid.width !== w || this.mid.height !== h)) { this.mid?.dispose(); this.mid = this.target(w, h, false); }
  }

  private material(kind: 'dof' | 'mb', final: boolean, taps: number): ShaderMaterial {
    const key = `${kind}${final ? 'F' : ''}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new ShaderMaterial({
        defines: { TAPS: taps, ...(final ? { LENS_FINAL: '' } : {}) },
        uniforms: {
          tColor: { value: null }, tDepth: { value: null }, uRes: { value: new Vector2() }, uNear: { value: 1 }, uFar: { value: 1000 }, uFocus: { value: 1 }, uMaxCoc: { value: 0 }, uInFocus: { value: 0.03 }, uRamp: { value: 0.4 },
          uInvVP: { value: new Matrix4() }, uPrevVP: { value: new Matrix4() }, uBgDepth: { value: 1 }, uScale: { value: 0 }, uMaxPx: { value: 0 },
        },
        vertexShader: VERT, fragmentShader: kind === 'dof' ? DOF_FRAG : MB_FRAG, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: true,
      });
      this.mats.set(key, m);
    }
    if (m.defines.TAPS !== taps) { m.defines.TAPS = taps; m.needsUpdate = true; }
    return m;
  }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.cam);
  }

  /**
   * 렌즈 효과를 걸어 그린다. true = 그렸다, false = 건너뜀(호출한 쪽이 평소 그림을 그린다 — 이때 렌더러 상태는 건드리지 않았다).
   * lookAt = 카메라가 바라보는 점 (모델이 없는 화소의 깊이 기준)
   */
  render(scene: Scene, camera: PerspectiveCamera, lookAt: Vector3, lens: LensView, policy: LensPolicy): boolean {
    if (!policy.enabled || (!lens.dof && !lens.motionBlur) || !this.supported(policy)) return false;
    const t0 = performance.now();
    const r = this.renderer; const prevTarget = r.getRenderTarget();
    try {
      r.getDrawingBufferSize(this.size);
      const w = Math.max(1, Math.floor(this.size.x)), h = Math.max(1, Math.floor(this.size.y));
      const both = !!lens.dof && !!lens.motionBlur;
      this.ensure(w, h, both);
      const rt = this.rt!;
      // 1) 장면 → 깊이가 있는 렌더 타깃 (톤매핑 · 색 공간 변환은 마지막 패스가 한다)
      r.setRenderTarget(rt); r.render(scene, camera);
      let color = rt.texture;
      const common = (m: ShaderMaterial) => { const u = m.uniforms; u.tDepth!.value = rt.depthTexture; (u.uRes!.value as Vector2).set(w, h); };
      // 2) DOF
      if (lens.dof) {
        const D = lens.dof; const m = this.material('dof', !lens.motionBlur, D.taps); const u = m.uniforms;
        common(m); u.tColor!.value = color; u.uNear!.value = camera.near; u.uFar!.value = camera.far; u.uFocus!.value = Math.max(1, D.focusDistance);
        u.uMaxCoc!.value = D.aperture * D.maxRadiusFrac * Math.min(w, h); u.uInFocus!.value = D.inFocusFrac; u.uRamp!.value = D.rampFrac;
        this.pass(m, lens.motionBlur ? this.mid : null);
        if (lens.motionBlur) color = this.mid!.texture;
      }
      // 3) 속도 블러
      if (lens.motionBlur) {
        const M = lens.motionBlur; const m = this.material('mb', true, M.taps); const u = m.uniforms;
        camera.updateMatrixWorld(true);
        const pc = this.prevCam; pc.aspect = camera.aspect; pc.near = camera.near; pc.far = camera.far; pc.fov = M.prev.fov;
        pc.position.set(...M.prev.position); pc.up.set(0, 1, 0); pc.lookAt(...M.prev.target); pc.updateProjectionMatrix(); pc.updateMatrixWorld(true);
        (u.uPrevVP!.value as Matrix4).multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse);
        (u.uInvVP!.value as Matrix4).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
        u.uBgDepth!.value = lookAt.clone().project(camera as Camera).z * 0.5 + 0.5;
        common(m); u.tColor!.value = color; u.uScale!.value = M.strength * M.shutter; u.uMaxPx!.value = M.maxRadiusFrac * Math.min(w, h);
        this.pass(m, null);
      }
      this.lastMs = performance.now() - t0;
      return true;
    } catch (e) {
      // 렌더 타깃 · 셰이더가 안 되는 기기: 이 뒤로는 건너뛴다 (평소 그림)
      this.ok = false; console.warn('Lens effects are off on this device', e);
      return false;
    } finally { r.setRenderTarget(prevTarget); }
  }

  dispose() {
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.mid?.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.quad.geometry.dispose();
  }
}
