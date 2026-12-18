// ShotSnapshot (Photo Mode PRD v1 §4): 촬영 순간에 고정되는 설정 한 벌 — 스키마 · 렌더러 판 · 모델 좌표계 · 카메라 · 프레임 · 환경 · 재질 · 초점 부품.
// 프리셋이 바뀌어도 기존 촬영값은 그대로 유지된다 (저장 후에는 읽기만). 이 파일이 정본 계약이다 — 서버(photo_results.snapshot jsonb)와 웹 · 뷰어가 같은 모양을 쓴다.
//
// 좌표계: 모델 공간(mm, y 위) — media-scene의 Bounds · Vec3와 같다. 카메라 회전 = position → target 방향 + 롤(rollDeg, 시선 축 둘레, 0 = 수평).
// 정면 frontYawDeg = 모델의 정면이 보이는 카메라 방위(도, 0° = +z 쪽, +는 +x 쪽 — media-scene viewDir 방위와 같다). null = 모르는 상태 (임시 정면은 추천 구도에서 현재 시선으로 잡는다).
//
// 검증 규칙(parseShotSnapshot): 알 수 없는 필드와 틀린 타입 · 유한하지 않은 수는 거절한다. 범위를 벗어난 수는 거절하지 않고 붙잡는다(clamped에 기록). 정규화는 멱등이다 (parse(parse(x)) = parse(x)).
// zod 같은 새 의존성 없이 손으로 쓴 검증기다 (저장소의 cleanDerivation 방식). 서버 전용 import 금지 — 웹이 그대로 읽는다.
import type { Vec3 } from '../media-scene/schema';
import {
  PHOTO_ASPECTS, PHOTO_CONFIG, SHOT_SNAPSHOT_MAX_BYTES, PHOTO_ENVIRONMENTS, PHOTO_LENSES, PHOTO_MATERIALS, PHOTO_QUALITIES, PHOTO_SOLIDS,
  type PhotoAspect, type PhotoEnvironment, type PhotoLens, type PhotoMaterial, type PhotoQuality, type PhotoSolid,
} from './photo-look-config';

/** 스키마 판. 모양이 달라지면 올리고, 읽는 쪽은 migrate 길을 둔다 */
export const SHOT_SNAPSHOT_VERSION = 1 as const;
/** 모델 좌표계 이름 (단위 mm · y 위). 다른 좌표계는 받지 않는다 */
export const SHOT_SPACE = 'model-mm-y-up' as const;

export type ShotProjection = { kind: 'perspective'; fovDeg: number } | { kind: 'orthographic'; /** 화면에 보이는 세로 길이 (mm) */ height: number };
export type ShotCamera = { position: Vec3; target: Vec3; /** 시선 축 둘레 회전 (도, -180 < r ≤ 180). 0 = 수평 맞춤 */ rollDeg: number; projection: ShotProjection };
export type ShotFrame = {
  aspect: PhotoAspect;
  /** 가로 / 세로. 고정 비율이면 그 비율, 'current'면 촬영 순간 뷰어 장면 영역의 비율 */
  ratio: number;
};
export type ShotLook = {
  environment: PhotoEnvironment;
  /** environment가 'solid'일 때만 있다 */
  solid: PhotoSolid | null;
  /** 조명 밝기 (Media Lab 범위) */
  brightness: number;
  /** 빛 방향: 정면 기준 (Media Lab 조명 방위와 같은 뜻, -180..180) */
  azimuthDeg: number;
  /** 바닥 그림자 켬 — 투명 배경이 켜져 있으면 실제로는 꺼진다. 값은 보관해 두었다가 투명을 끄면 복구한다 */
  shadow: boolean;
  /** 투명 배경 출력 */
  transparent: boolean;
};
export type ShotModel = {
  space: typeof SHOT_SPACE;
  /** 촬영한 모델 버전 (revisions.id) — 알 수 없으면 null */
  revisionId: string | null;
  frontYawDeg: number | null;
  /** 촬영 순간의 모델 상자 (mm) — 개인 프리셋(P1)이 상대 각도로 바꿀 때 쓴다. 없으면 null */
  bounds: { min: Vec3; max: Vec3 } | null;
};
export type ShotSnapshot = {
  v: typeof SHOT_SNAPSHOT_VERSION;
  /** 렌더러 판 (PHOTO_CONFIG.rendererVersion) */
  renderer: string;
  model: ShotModel;
  camera: ShotCamera;
  /** 렌즈 이름 (표시용; 시야각은 camera.projection이 정본). 직교면 null */
  lens: PhotoLens | null;
  frame: ShotFrame;
  /** 요청한 출력 품질 (실제 출력 크기는 PhotoResult가 가진다 — 재시도로 낮아질 수 있다) */
  quality: PhotoQuality;
  look: ShotLook;
  material: PhotoMaterial;
  /** 초점 부품 (선택). 접사 · 강조의 기준 */
  focus: { partId: string | null };
  /** 선택 효과 — P1 자리. 지금은 'none'만 받는다 */
  effect: { kind: 'none' };
};

export type ShotParse = { ok: true; snapshot: ShotSnapshot; /** 범위를 벗어나 붙잡은 필드 경로 */ clamped: string[] } | { ok: false; errors: string[] };

const round = (v: number, d: number) => { const k = 10 ** d; const r = Math.round(v * k) / k; return Object.is(r, -0) ? 0 : r; };
const wrap180 = (d: number) => { const w = ((((d + 180) % 360) + 360) % 360) - 180; return w === -180 ? 180 : w; };

/** 검증 도우미: 오류와 붙잡은 곳을 모은다 */
class Ctx {
  errors: string[] = []; clamped: string[] = [];
  err(p: string, m: string) { this.errors.push(`${p}: ${m}`); }
  obj(p: string, v: unknown, keys: readonly string[]): Record<string, unknown> | null {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) { this.err(p, 'object expected'); return null; }
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!keys.includes(k)) this.err(`${p}.${k}`, 'unknown field');
    for (const k of keys) if (!(k in o)) this.err(`${p}.${k}`, 'required');
    return o;
  }
  num(p: string, v: unknown, min: number, max: number, digits: number): number | null {
    if (typeof v !== 'number' || !Number.isFinite(v)) { this.err(p, 'finite number expected'); return null; }
    const c = Math.min(max, Math.max(min, v)); if (c !== v) this.clamped.push(p);
    return round(c, digits);
  }
  oneOf<T extends string>(p: string, v: unknown, list: readonly T[]): T | null {
    if (typeof v === 'string' && (list as readonly string[]).includes(v)) return v as T;
    this.err(p, `one of ${list.join(' | ')}`); return null;
  }
  bool(p: string, v: unknown): boolean | null { if (typeof v === 'boolean') return v; this.err(p, 'boolean expected'); return null; }
  str(p: string, v: unknown, max: number): string | null {
    if (typeof v !== 'string' || v.length === 0 || v.length > max || /[\u0000-\u001f]/.test(v)) { this.err(p, `string 1..${max} chars, no control characters`); return null; }
    return v;
  }
  vec3(p: string, v: unknown, max: number): Vec3 | null {
    if (!Array.isArray(v) || v.length !== 3) { this.err(p, '[x, y, z] expected'); return null; }
    const out = v.map((x, i) => this.num(`${p}[${i}]`, x, -max, max, 3));
    return out.every((x) => x !== null) ? (out as Vec3) : null;
  }
}

/**
 * 받은 값(JSON 등)을 ShotSnapshot으로 검증 · 정규화한다. 알 수 없는 필드 · 틀린 타입 · NaN은 거절, 범위 밖 수는 붙잡는다.
 * 정규화: 수는 반올림(좌표 mm 3자리 · 각도 2자리), 롤은 (-180, 180], 고정 비율의 ratio는 비율표 값으로, 직교면 lens null, 단색이 아니면 solid null (단색이면 빠진 solid는 기본색)
 */
export function parseShotSnapshot(input: unknown): ShotParse {
  const c = new Ctx(); const C = PHOTO_CONFIG;
  try { if (JSON.stringify(input).length > SHOT_SNAPSHOT_MAX_BYTES) return { ok: false, errors: [`snapshot: larger than ${SHOT_SNAPSHOT_MAX_BYTES} bytes`] }; } catch { return { ok: false, errors: ['snapshot: not serializable'] }; }
  const top = c.obj('snapshot', input, ['v', 'renderer', 'model', 'camera', 'lens', 'frame', 'quality', 'look', 'material', 'focus', 'effect']);
  if (!top) return { ok: false, errors: c.errors };
  if (top.v !== SHOT_SNAPSHOT_VERSION) c.err('snapshot.v', `schema version ${SHOT_SNAPSHOT_VERSION} expected`);
  const renderer = c.str('snapshot.renderer', top.renderer, 40);

  // 모델
  let model: ShotModel | null = null;
  const m = c.obj('snapshot.model', top.model, ['space', 'revisionId', 'frontYawDeg', 'bounds']);
  if (m) {
    const before = c.errors.length;
    if (m.space !== SHOT_SPACE) c.err('snapshot.model.space', `${SHOT_SPACE} expected`);
    const revisionId = m.revisionId === null ? null : c.str('snapshot.model.revisionId', m.revisionId, C.idMax);
    const yaw = m.frontYawDeg === null ? null : c.num('snapshot.model.frontYawDeg', m.frontYawDeg, -1e6, 1e6, 2);
    let bounds: ShotModel['bounds'] = null;
    if (m.bounds !== null) {
      const b = c.obj('snapshot.model.bounds', m.bounds, ['min', 'max']);
      if (b) {
        const min = c.vec3('snapshot.model.bounds.min', b.min, C.coordMax), max = c.vec3('snapshot.model.bounds.max', b.max, C.coordMax);
        if (min && max) { if (min.some((x, i) => x > max[i]!)) c.err('snapshot.model.bounds', 'min must not exceed max'); else bounds = { min, max }; }
      }
    }
    if (c.errors.length === before) model = { space: SHOT_SPACE, revisionId, frontYawDeg: yaw === null ? null : wrap180(yaw), bounds };
  }

  // 카메라
  let camera: ShotCamera | null = null;
  const cam = c.obj('snapshot.camera', top.camera, ['position', 'target', 'rollDeg', 'projection']);
  if (cam) {
    const position = c.vec3('snapshot.camera.position', cam.position, C.coordMax), target = c.vec3('snapshot.camera.target', cam.target, C.coordMax);
    const roll = c.num('snapshot.camera.rollDeg', cam.rollDeg, -1e6, 1e6, 2);
    let projection: ShotProjection | null = null;
    const pr = typeof cam.projection === 'object' && cam.projection !== null && !Array.isArray(cam.projection) ? (cam.projection as Record<string, unknown>) : null;
    if (!pr) c.err('snapshot.camera.projection', 'object expected');
    else if (pr.kind === 'perspective') {
      const o = c.obj('snapshot.camera.projection', pr, ['kind', 'fovDeg']);
      const fov = o ? c.num('snapshot.camera.projection.fovDeg', o.fovDeg, C.fovDeg.min, C.fovDeg.max, 2) : null;
      if (fov !== null) projection = { kind: 'perspective', fovDeg: fov };
    } else if (pr.kind === 'orthographic') {
      const o = c.obj('snapshot.camera.projection', pr, ['kind', 'height']);
      const h = o ? c.num('snapshot.camera.projection.height', o.height, C.orthoHeight.min, C.orthoHeight.max, 3) : null;
      if (h !== null) projection = { kind: 'orthographic', height: h };
    } else c.err('snapshot.camera.projection.kind', 'perspective | orthographic');
    if (position && target && roll !== null && projection) {
      if (Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]) < C.minTargetDistance) c.err('snapshot.camera', 'position and target must differ');
      else camera = { position, target, rollDeg: wrap180(roll), projection };
    }
  }

  // 렌즈 · 프레임 · 품질 · 재질
  const lensRaw = top.lens === null ? null : c.oneOf('snapshot.lens', top.lens, PHOTO_LENSES);
  const fr = c.obj('snapshot.frame', top.frame, ['aspect', 'ratio']);
  let frame: ShotFrame | null = null;
  if (fr) {
    const aspect = c.oneOf('snapshot.frame.aspect', fr.aspect, PHOTO_ASPECTS);
    const ratio = c.num('snapshot.frame.ratio', fr.ratio, C.currentRatio.min, C.currentRatio.max, 4);
    if (aspect && ratio !== null) frame = { aspect, ratio: aspect === 'current' ? ratio : round(C.ratios[aspect], 4) };
  }
  const quality = c.oneOf('snapshot.quality', top.quality, PHOTO_QUALITIES);
  const material = c.oneOf('snapshot.material', top.material, PHOTO_MATERIALS);

  // 환경
  let look: ShotLook | null = null;
  const lk = c.obj('snapshot.look', top.look, ['environment', 'solid', 'brightness', 'azimuthDeg', 'shadow', 'transparent']);
  if (lk) {
    const environment = c.oneOf('snapshot.look.environment', lk.environment, PHOTO_ENVIRONMENTS);
    const solidRaw = lk.solid === null ? null : c.oneOf('snapshot.look.solid', lk.solid, PHOTO_SOLIDS);
    const brightness = c.num('snapshot.look.brightness', lk.brightness, C.lighting.intensity.min, C.lighting.intensity.max, 3);
    const azimuth = c.num('snapshot.look.azimuthDeg', lk.azimuthDeg, -1e6, 1e6, 2);
    const shadow = c.bool('snapshot.look.shadow', lk.shadow), transparent = c.bool('snapshot.look.transparent', lk.transparent);
    if (environment && brightness !== null && azimuth !== null && shadow !== null && transparent !== null) {
      look = { environment, solid: environment === 'solid' ? (solidRaw ?? C.defaultSolid) : null, brightness, azimuthDeg: wrap180(azimuth), shadow, transparent };
    }
  }

  // 초점 · 효과
  const fo = c.obj('snapshot.focus', top.focus, ['partId']);
  const partId = fo ? (fo.partId === null ? null : c.str('snapshot.focus.partId', fo.partId, C.idMax)) : null;
  const ef = c.obj('snapshot.effect', top.effect, ['kind']);
  if (ef && ef.kind !== 'none') c.err('snapshot.effect.kind', "only 'none' is supported in this version");

  if (c.errors.length || !renderer || !model || !camera || !frame || !quality || !material || !look) return { ok: false, errors: c.errors.length ? c.errors : ['snapshot: invalid'] };
  const lens = camera.projection.kind === 'perspective' ? lensRaw : null;
  return { ok: true, clamped: c.clamped, snapshot: { v: SHOT_SNAPSHOT_VERSION, renderer, model, camera, lens, frame, quality, look, material, focus: { partId }, effect: { kind: 'none' } } };
}

/** 이미 검증한 값인지만 빠르게 (타입 가드) — 서버는 저장 전 parseShotSnapshot을 쓴다 */
export const isShotSnapshot = (v: unknown): v is ShotSnapshot => parseShotSnapshot(v).ok;

/** 두 스냅샷이 같은 촬영인지 (정규화한 JSON이 같다) — 멱등 저장 · "이미 저장한 컷은 설정이 같으면 재사용"(P1)에 쓴다 */
export function sameShot(a: ShotSnapshot, b: ShotSnapshot): boolean { return JSON.stringify(a) === JSON.stringify(b); }
