// Make it yours 5묶음의 연산 (템플릿 개편 S2 — 계약서 4장): Mood(direction.atmosphere) · Feel(direction.motion.feel) · Variant · 효과음(direction.sfx).
// 순수 — 화면 · 테스트가 같이 쓴다. 저장은 사람이 고른 값만 한다 (아무것도 안 고르면 direction에 아무것도 남지 않는다 = 템플릿 모습).
// Mood는 배경 · 조명만 바꾼다 (글자 · 카메라 · 리듬은 Style 몫). Feel은 Style의 카메라 값(턴 각도 · 밀기) 위에 곱한다.
import { ATMOSPHERES_FIRST_PUBLIC, FEEL_SLUGS, type AtmosphereSlug, type FeelSlug } from '../media-template-v3-config';
import { TPLV3_SHELL_CONFIG } from '../media-tplv3-shell-config';
import type { MediaBackground } from '../media-config';
import { STORY_DEFAULT_VARIANT } from '../media-story-config';
import { ASM_DEFAULT_STYLE, ASM_SLUG } from '../media-assembly-config';
import type { OpResult } from './ops';
import type { ProjectDirection, ProjectSnapshot, Scene } from './schema';
import { lookWithMood, repaintLook, withoutEmptyDirection } from './style';
import { findTemplate, templateMetaOf } from './templates';
import { rechainTurntable, turntableSpeedOf } from './turntable';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
type Light = { preset: string; intensity: number; azimuthDeg: number };
const sameLight = (a: Light, b: Light) => a.preset === b.preset && a.intensity === b.intensity && a.azimuthDeg === b.azimuthDeg;

// ── Mood
/** 화면에 내보내는 Mood (첫 공개 3종 중 값이 있는 것) */
export const PUBLIC_ATMOSPHERES: readonly AtmosphereSlug[] = ATMOSPHERES_FIRST_PUBLIC.filter((a) => !!TPLV3_SHELL_CONFIG.atmosphere[a]);
export const isAtmosphere = (x: unknown): x is AtmosphereSlug => typeof x === 'string' && !!TPLV3_SHELL_CONFIG.atmosphere[x as AtmosphereSlug];
/** 지금 고른 Mood (없으면 null — 템플릿 모습) */
export const atmosphereOf = (s: Pick<ProjectSnapshot, 'direction'>): AtmosphereSlug | null => (isAtmosphere(s.direction?.atmosphere) ? s.direction!.atmosphere! : null);
/** Mood가 정하는 배경 · 조명 (없으면 null) */
export const atmosphereLook = (slug: AtmosphereSlug | null | undefined): { background: MediaBackground; lighting: Light & { preset: import('./lighting').Lighting['preset'] } } | null => {
  const c = slug ? TPLV3_SHELL_CONFIG.atmosphere[slug] : undefined;
  return c ? { background: c.background, lighting: { ...c.lighting } } : null;
};

export type AtmosphereConflict = 'background' | 'lighting';
/** 템플릿이 추천하는 Mood · Feel (없으면 null) */
const tplDefaultsOf = (s: Pick<ProjectSnapshot, 'templateSlug'>) => templateMetaOf(findTemplate(s.templateSlug ?? '')).defaults;
/** 지금 장면에 입혀진 Mood: 사람이 고른 것, 없으면 템플릿 추천 (둘 다 없으면 null) */
export const effectiveAtmosphere = (s: Pick<ProjectSnapshot, 'templateSlug' | 'direction'>): AtmosphereSlug | null => atmosphereOf(s) ?? (isAtmosphere(tplDefaultsOf(s).atmosphere) ? tplDefaultsOf(s).atmosphere! : null);

/** direction에 Mood를 넣거나(null이면 뺀다). 아무것도 안 남으면 direction을 지운다 */
export function withAtmosphere(d: ProjectDirection | undefined, slug: AtmosphereSlug | null): ProjectDirection | undefined {
  const rest: ProjectDirection = { ...(d ?? { frontYawDeg: null }) }; delete rest.atmosphere;
  return withoutEmptyDirection(slug ? { ...rest, atmosphere: slug } : rest);
}
const putDirection = (s: ProjectSnapshot, d: ProjectDirection | undefined): ProjectSnapshot => { const out = { ...s }; if (d) out.direction = d; else delete out.direction; return out; };

/** 사람이 Mood · Style 값에서 따로 바꿔 둔 배경 · 조명 중 이 Mood가 바꾸려는 것 — 화면이 있을 때만 먼저 묻는다 (Style의 styleConflicts와 같은 방식) */
export function atmosphereConflicts(s: ProjectSnapshot, next: AtmosphereSlug | null): AtmosphereConflict[] {
  const cur = lookWithMood(s, effectiveAtmosphere(s)); const to = lookWithMood(s, next ?? tplMoodFallback(s));
  const out: AtmosphereConflict[] = [];
  if (s.scenes.some((sc) => sc.environment.background !== cur.background && sc.environment.background !== to.background)) out.push('background');
  if (s.scenes.some((sc) => !sameLight(sc.environment.lighting, cur.lighting) && !sameLight(sc.environment.lighting, to.lighting))) out.push('lighting');
  return out;
}
/** Default(null)를 고르면 템플릿 추천이 있으면 그 Mood, 없으면 입히지 않은 모습 */
const tplMoodFallback = (s: Pick<ProjectSnapshot, 'templateSlug'>): AtmosphereSlug | null => (isAtmosphere(tplDefaultsOf(s).atmosphere) ? tplDefaultsOf(s).atmosphere! : null);

/**
 * Mood 고르기 (null = Default: 템플릿 · Style 모습으로 — 템플릿이 추천한 Mood가 있으면 그것). 한 번이 되돌리기 한 단계.
 * replaceCustom이면 사람이 고른 배경 · 조명도 Mood 것으로 (화면이 물은 뒤). store:false는 direction에 남기지 않고 입힌다 — 템플릿이 추천한 Mood를 굽는 것(restoreLookMotion이 쓴다)
 */
export function applyAtmosphere(s: ProjectSnapshot, slug: AtmosphereSlug | null, o: { replaceCustom?: boolean; store?: boolean } = {}): OpResult {
  if (slug !== null && !isAtmosphere(slug)) return { ok: false, reason: 'out-of-range' };
  if (o.store === false) return { ok: true, snapshot: slug ? repaintLook(s, lookWithMood(s, null), lookWithMood(s, slug), o.replaceCustom) : s }; // 구워 입히기 — 새로 만든 모습(입히지 않은 것)에서
  if (atmosphereOf(s) === slug && !o.replaceCustom) return { ok: true, snapshot: s };
  const cur = lookWithMood(s, effectiveAtmosphere(s)); const next = lookWithMood(s, slug ?? tplMoodFallback(s));
  return { ok: true, snapshot: putDirection(repaintLook(s, cur, next, o.replaceCustom), withAtmosphere(s.direction, slug)) };
}

// ── Feel
export const isFeel = (x: unknown): x is FeelSlug => (FEEL_SLUGS as readonly unknown[]).includes(x);
/** 지금 고른 Feel (없으면 null — 템플릿 모습) */
export const feelOf = (s: Pick<ProjectSnapshot, 'direction'>): FeelSlug | null => (isFeel(s.direction?.motion?.feel) ? s.direction!.motion!.feel! : null);
/** 지금 장면에 입혀진 Feel: 사람이 고른 것, 없으면 템플릿 추천 */
export const effectiveFeel = (s: Pick<ProjectSnapshot, 'templateSlug' | 'direction'>): FeelSlug | null => feelOf(s) ?? (isFeel(tplDefaultsOf(s).feel) ? tplDefaultsOf(s).feel! : null);
const feelMult = (f: FeelSlug | null) => TPLV3_SHELL_CONFIG.feel[f ?? 'balanced'];

/** direction.motion을 바꾼다 (feel · variant 중 하나). 비면 motion을 지운다 */
function withMotion(d: ProjectDirection | undefined, patch: { feel?: FeelSlug | null; variant?: string | null }): ProjectDirection | undefined {
  const rest: ProjectDirection = { ...(d ?? { frontYawDeg: null }) };
  const m = { ...(rest.motion ?? {}) } as NonNullable<ProjectDirection['motion']>;
  if (patch.feel !== undefined) { if (patch.feel) m.feel = patch.feel; else delete m.feel; }
  if (patch.variant !== undefined) { if (patch.variant) m.variant = patch.variant; else delete m.variant; }
  if (Object.keys(m).length) rest.motion = m; else delete rest.motion;
  return withoutEmptyDirection(rest);
}

/** 프리셋 카메라(키프레임 없는 모델 장면)의 턴 각도 · 밀기에 배율 비를 곱한다. 사람이 손댄 카메라(키프레임)는 건드리지 않는다. 이어진 턴테이블은 초당 각도를 바꾸고 다시 잇는다 (Style과 같은 방식) */
function scaleCamera(s: ProjectSnapshot, ro: number, rp: number): ProjectSnapshot {
  if (ro === 1 && rp === 1) return s;
  const scenes = s.scenes.map((sc): Scene => {
    if (sc.kind !== 'model' || !sc.cameraTrack.preset || sc.cameraTrack.keyframes.length) return sc;
    const op = sc.cameraTrack.options;
    const options = { ...op, turnDeg: clamp(op.turnDeg * ro, -1080, 1080), ...(op.push !== undefined ? { push: clamp(op.push * rp, 0, 1) } : {}) };
    return { ...sc, cameraTrack: { ...sc.cameraTrack, options } };
  });
  const spin = turntableSpeedOf(s.scenes, s.fps);
  return { ...s, scenes: !spin ? scenes : rechainTurntable(scenes, s.fps, { from: spin, to: spin * ro }) };
}
const ratio = (from: FeelSlug | null, to: FeelSlug | null) => ({ ro: feelMult(to).orbit / feelMult(from).orbit, rp: feelMult(to).push / feelMult(from).push });

/**
 * Feel 고르기 (null = 템플릿 모습 — 템플릿이 추천한 Feel이 있으면 그것). 지금 입혀진 배율에서 새 배율로 곱한다.
 * store:false는 direction에 남기지 않고 입힌다 (템플릿 추천을 굽는 것 — 새로 만든 장면은 Balanced 배율에서 시작)
 */
export function applyFeel(s: ProjectSnapshot, feel: FeelSlug | null, o: { store?: boolean } = {}): OpResult {
  if (feel !== null && !isFeel(feel)) return { ok: false, reason: 'out-of-range' };
  if (o.store === false) { const { ro, rp } = ratio(null, feel); return { ok: true, snapshot: scaleCamera(s, ro, rp) }; }
  if (feelOf(s) === feel) return { ok: true, snapshot: s };
  const { ro, rp } = ratio(effectiveFeel(s), feel ?? (isFeel(tplDefaultsOf(s).feel) ? tplDefaultsOf(s).feel! : null));
  return { ok: true, snapshot: putDirection(scaleCamera(s, ro, rp), withMotion(s.direction, { feel })) };
}

// ── 템플릿 바꾸기 (style.ts previewTemplateSwitchStyled): 벗기고 → 템플릿 → Style → 다시 입히기
/** 지금 입혀진 Mood · Feel(고른 것 · 템플릿 추천 모두)을 벗고 direction의 고른 값도 뺀다 — 새 템플릿 위에 restoreLookMotion이 다시 입힌다 */
export function stripLookMotion(s: ProjectSnapshot): ProjectSnapshot {
  const mood = effectiveAtmosphere(s); const feel = effectiveFeel(s);
  let out = mood ? repaintLook(s, lookWithMood(s, mood), lookWithMood(s, null)) : s;
  const { ro, rp } = ratio(feel, null); out = scaleCamera(out, ro, rp);
  let d = s.direction;
  if (d?.atmosphere) d = withAtmosphere(d, null);
  if (d?.motion?.feel) d = withMotion(d, { feel: null });
  return putDirection(out, d);
}
/** 새 템플릿 위에 입힌다: explicit(사람이 고른 값)은 저장하고, 없으면 템플릿이 추천한 값을 굽는다 (저장하지 않는다 — 사람이 고른 값만 저장) */
export function restoreLookMotion(s: ProjectSnapshot, explicit: { atmosphere: AtmosphereSlug | null; feel: FeelSlug | null }): ProjectSnapshot {
  let out = s;
  const mood = explicit.atmosphere ?? tplMoodFallback(s); const feel = explicit.feel ?? (isFeel(tplDefaultsOf(s).feel) ? tplDefaultsOf(s).feel! : null);
  if (mood) out = repaintLook(out, lookWithMood(out, null), lookWithMood(out, mood));
  if (feel) { const { ro, rp } = ratio(null, feel); out = scaleCamera(out, ro, rp); }
  let d = out.direction;
  if (explicit.atmosphere) d = withAtmosphere(d, explicit.atmosphere);
  if (explicit.feel) d = withMotion(d, { feel: explicit.feel });
  return d === out.direction ? out : putDirection(out, d);
}

// ── Variant
/** 이 템플릿이 정한 Variant 목록 (없으면 빈 목록 — 화면은 Variant 줄을 숨긴다) */
export const variantsOf = (s: Pick<ProjectSnapshot, 'templateSlug'>) => templateMetaOf(findTemplate(s.templateSlug ?? '')).variants;
export const variantOf = (s: Pick<ProjectSnapshot, 'direction' | 'templateSlug'>): string | null => {
  const v = s.direction?.motion?.variant; return v && variantsOf(s).some((x) => x.slug === v) ? v : null;
};
/** Variant 고르기 (null = 템플릿 기본). 그 템플릿이 정한 목록 밖의 이름은 거절한다. 장면을 다시 짜는 일은 그 템플릿의 레시피 몫(S3 · S4 …) — 여기는 사람이 고른 값을 저장한다 */
export function setVariant(s: ProjectSnapshot, variant: string | null, force = false): OpResult {
  if (!force && variant !== null && !variantsOf(s).some((x) => x.slug === variant)) return { ok: false, reason: 'out-of-range' };
  // Build Story의 classic은 기본 모습이라 저장하지 않는다 (값 없음 = classic — 예전 스냅샷과 같게)
  const saved = (s.templateSlug === 'build-story' && variant === STORY_DEFAULT_VARIANT) || (s.templateSlug === ASM_SLUG && variant === ASM_DEFAULT_STYLE) ? null : variant;
  const d = withMotion(s.direction, { variant: saved });
  const out: ProjectSnapshot = { ...s }; if (d) out.direction = d; else delete out.direction;
  return { ok: true, snapshot: out };
}

// ── 효과음 (합성 엔진은 S8 — 여기는 켬 · 음량 저장만)
export const sfxOf = (s: Pick<ProjectSnapshot, 'direction'>): { on: boolean; volume: number } | null => {
  const x = s.direction?.sfx; return x ? { on: x.on, volume: x.volume ?? TPLV3_SHELL_CONFIG.sfxDefaultVolume } : null;
};
export function setSfx(s: ProjectSnapshot, sfx: { on: boolean; volume?: number } | null): OpResult {
  const rest: ProjectDirection = { ...(s.direction ?? { frontYawDeg: null }) }; delete rest.sfx;
  const d = withoutEmptyDirection(sfx ? { ...rest, sfx: { on: sfx.on, ...(sfx.volume !== undefined ? { volume: clamp(sfx.volume, 0, 1) } : {}) } } : rest);
  const out: ProjectSnapshot = { ...s }; if (d) out.direction = d; else delete out.direction;
  return { ok: true, snapshot: out };
}

/** 사람이 이 묶음에서 직접 고른 값이 있는지 (머리글 아이콘의 점 — 템플릿 추천에는 점이 없다) */
export const choseLook = (s: ProjectSnapshot) => !!(s.direction?.style || s.direction?.atmosphere);
export const choseMotion = (s: ProjectSnapshot) => !!s.direction?.motion || !!s.direction?.story;
