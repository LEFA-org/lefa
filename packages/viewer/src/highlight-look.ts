// 부품 하이라이트의 cinematic look: 실제 촬영에서 조명을 비추는 느낌 (외곽선 · 형광색 · 과한 Bloom 없이).
// 고른 부품은 노출이 조금 오르고 가장자리에 약한 림 라이트가 얹히며, 나머지 부품은 회색으로 섞지 않고 "같은 색을 어둡게" (그림자 속에 있는 느낌).
// 미리보기 · 내보내기가 같은 뷰어로 그리니 여기만 맞으면 화면과 파일이 같다. 숫자는 모두 TBD (사람이 보고 정하지 않은 첫 값)
import { AdditiveBlending, Color, ShaderMaterial, type Material } from 'three';

/** 장면의 highlight가 정하는 look: 없으면 예전 외곽선 look과 비트 단위로 같다 */
export type HighlightLookName = 'cinematic';

export const HIGHLIGHT_LOOK = {
  /** 고른 부품의 노출: 밝기 × (1 + exposure × amount × strength) */
  exposure: 0.15,
  /** 나머지 부품의 밝기 하한 (dimOthers × amount × strength가 1이어도 완전히 검게 묻히지 않게) */
  minBrightness: 0.12,
  /** 나머지 부품의 채도를 줄이는 비율 (dim 정도에 곱한다, 0이면 채도 그대로) */
  dimDesaturate: 0.1,
  /** 림 라이트: power = 가장자리 쏠림(클수록 가는 띠), intensity = 가장 센 곳의 더하는 양, whiteMix = 부품색에 섞는 흰색 비율 */
  rim: { power: 3, intensity: 0.32, whiteMix: 0.7 },
  /** 외곽선 헤어라인의 불투명도 (0 = 없음 — 기본). 0보다 크면 amount × strength × hairline으로 가는 선이 얹힌다 */
  hairline: 0,
};
export type HighlightLookConfig = typeof HIGHLIGHT_LOOK;

const LUMA = [0.2126, 0.7152, 0.0722] as const;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** strength 입력을 0..1로: 없음 · null · NaN · 숫자가 아닌 값은 기본 1, 범위 밖은 끝으로 (Infinity는 1, -Infinity는 0) */
export function cinematicStrength(x: unknown): number { return typeof x === 'number' && !Number.isNaN(x) ? clamp01(x) : 1; }

/** 부품 색 c를 (제자리에서) 바꾼다: dim = 나머지 부품의 어두운 정도 (dimOthers × amount × strength), hot = 고른 부품의 정도 (amount × strength). 둘 다 0이면 그대로 */
export function cinematicTint(c: Color, hot: number, dim: number, cfg: HighlightLookConfig = HIGHLIGHT_LOOK): Color {
  if (dim > 0) {
    const d = clamp01(dim);
    const y = c.r * LUMA[0] + c.g * LUMA[1] + c.b * LUMA[2]; const k = cfg.dimDesaturate * d;
    const f = Math.max(cfg.minBrightness, 1 - d);
    c.setRGB((c.r + (y - c.r) * k) * f, (c.g + (y - c.g) * k) * f, (c.b + (y - c.b) * k) * f);
  }
  if (hot > 0) c.multiplyScalar(1 + cfg.exposure * clamp01(hot));
  return c;
}

/** 림 라이트 재질: 시선과 면이 비스듬한 곳(프레넬)만 더하는 빛. 깊이는 원래 면 위에 (polygonOffset), 쓰지 않고, 가산 혼합. 정도 uAmount = amount × strength */
export function rimMaterial(cfg: HighlightLookConfig = HIGHLIGHT_LOOK): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    toneMapped: false,
    uniforms: { uAmount: { value: 0 }, uPower: { value: cfg.rim.power }, uIntensity: { value: cfg.rim.intensity }, uWhite: { value: cfg.rim.whiteMix } },
    vertexShader: [
      'varying vec3 vN; varying vec3 vV; varying vec3 vC;',
      'void main() {',
      '  vec3 n = normal; vec4 p = vec4( position, 1.0 );',
      '  vC = vec3( 1.0 );',
      '  #ifdef USE_INSTANCING',
      '    n = mat3( instanceMatrix ) * n; p = instanceMatrix * p;',
      '  #endif',
      '  #ifdef USE_INSTANCING_COLOR',
      '    vC = instanceColor;',
      '  #endif',
      '  vec4 mv = modelViewMatrix * p;',
      '  vN = normalize( normalMatrix * n ); vV = -mv.xyz;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uAmount; uniform float uPower; uniform float uIntensity; uniform float uWhite;',
      'varying vec3 vN; varying vec3 vV; varying vec3 vC;',
      'void main() {',
      '  float f = pow( 1.0 - clamp( abs( dot( normalize( vN ), normalize( vV ) ) ), 0.0, 1.0 ), uPower );',
      '  vec3 col = mix( vC, vec3( 1.0 ), uWhite );',
      '  gl_FragColor = vec4( col * f * uIntensity * uAmount, 1.0 );',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
  });
}
export function setRimAmount(m: Material, amount: number) { (m as ShaderMaterial).uniforms.uAmount!.value = amount; }
