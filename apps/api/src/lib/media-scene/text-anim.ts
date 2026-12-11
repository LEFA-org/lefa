// 글자의 In · Out · Loop 움직임 (슬라이스 C — FT-C03 · C04). 순수 · 프레임 결정: 같은 (클립, 프레임)은 늘 같은 그림 — 어디로 스크럽해도 같고,
// 미리보기(PreviewText)와 내보내기(scene-render paintOverlay)가 evaluate()가 준 같은 값을 그린다.
// 예전 페이드(fadeInFrames · fadeOutFrames)는 In · Out의 Fade로 읽는다: 슬롯이 없으면 그 길이의 Fade — 투명도 식이 예전과 같다 (evaluate의 fadeFactor)
import { TEXT_ANIM_CONFIG, TEXT_ANIM_NAMES, type TextAnim, type TextAnimDir, type TextAnimPreset, type TextAnimSlot, type TextLoopSlot } from '../media-text-style-config';
import type { Clip } from './schema';

/** 움직임 한 프레임의 값. 위치 · 크기는 글자 높이(em)에 대한 값이라 출력 크기와 상관없다 */
export type TextMotion = {
  /** 투명도에 곱한다 (예전 페이드 식 그대로 — 슬롯이 Fade일 때) */
  alpha: number;
  /** 가로 · 세로 이동 (em, 오른쪽 · 아래가 +) · 크기 배율 · 기울기(도) */
  dx: number; dy: number; scale: number; rotate: number;
  /** 글자 단위 보이기: type = 앞에서부터 progress만큼의 글자만 · letters = 글자마다 차례로 번져 나타남. 없으면 다 보인다 */
  reveal: { kind: 'type' | 'letters'; progress: number } | null;
};
export const NO_MOTION: TextMotion = { alpha: 1, dx: 0, dy: 0, scale: 1, rotate: 0, reveal: null };

/** 효과로 쓰는 슬롯 — 클립 길이 안에서 길이를 정리한 것 (예전 페이드는 정리하지 않는다 — 예전 식 그대로) */
export type EffectiveAnim = { in: TextAnimSlot | null; out: TextAnimSlot | null; loop: TextLoopSlot | null; legacyIn: boolean; legacyOut: boolean };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 클립의 In · Out · Loop: textAnim의 슬롯이 먼저, 없으면 예전 페이드 길이의 Fade. 새 슬롯의 길이는 클립 길이의 maxShare까지로 줄여 In과 Out이 겹치지 않는다.
 * 슬롯도 페이드도 없으면 null
 */
export function effectiveAnim(c: Pick<Clip, 'durationFrames' | 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'>): EffectiveAnim {
  const a = c.textAnim; const cap = Math.max(1, Math.floor(c.durationFrames * TEXT_ANIM_CONFIG.maxShare));
  const fit = (s: TextAnimSlot | undefined): TextAnimSlot | null => (s ? { ...s, frames: clamp(Math.round(s.frames), 1, cap) } : null);
  const legacy = (n: number): TextAnimSlot | null => (n > 0 ? { preset: 'fade', frames: n } : null);
  const i = fit(a?.in); const o = fit(a?.out);
  return { in: i ?? legacy(c.fadeInFrames), out: o ?? legacy(c.fadeOutFrames), loop: a?.loop ?? null, legacyIn: !i && c.fadeInFrames > 0, legacyOut: !o && c.fadeOutFrames > 0 };
}

const easeOut = (p: number) => 1 - (1 - p) ** 3;
const backOut = (p: number) => { const k = TEXT_ANIM_CONFIG.pop.overshoot; const q = p - 1; return 1 + (k + 1) * q ** 3 + k * q ** 2; };
const dirVec: Record<TextAnimDir, [number, number]> = { below: [0, 1], above: [0, -1], left: [-1, 0], right: [1, 0] };
export const defaultDir = (p: TextAnimPreset): TextAnimDir | undefined => TEXT_ANIM_NAMES[p].dir;

/** 슬롯 하나의 움직임. v = 얼마나 나타나 있나 (0 숨음 → 1 다 보임) — In은 올라가고 Out은 내려간다. 같은 식이라 Out은 In을 거꾸로 돌린 것이다 */
function slotMotion(slot: TextAnimSlot, v: number): TextMotion {
  const A = TEXT_ANIM_CONFIG; const e = easeOut(v);
  switch (slot.preset) {
    case 'fade': return { ...NO_MOTION, alpha: v };
    case 'rise': case 'slide': {
      const [x, y] = dirVec[slot.dir ?? defaultDir(slot.preset)!]; const d = A.distanceEm[slot.preset] * (1 - e);
      return { ...NO_MOTION, alpha: slot.preset === 'rise' ? e : Math.min(1, e * A.slideAlphaBoost), dx: x * d, dy: y * d };
    }
    case 'pop': return { ...NO_MOTION, alpha: Math.min(1, v * A.popAlphaRate), scale: A.pop.from + (1 - A.pop.from) * backOut(v) };
    case 'typewriter': return { ...NO_MOTION, reveal: { kind: 'type', progress: v } };
    case 'letters': return { ...NO_MOTION, reveal: { kind: 'letters', progress: v } };
  }
}

/** 한 글자의 투명도 (letters): 글자 i가 n개 중 몇 번째인지로 — progress가 0이면 모두 0, 1이면 모두 1 */
export const letterAlpha = (progress: number, i: number, n: number): number => clamp((progress * (n + TEXT_ANIM_CONFIG.letterSpread) - i) / TEXT_ANIM_CONFIG.letterSpread, 0, 1);
/** 보이는 글자 수 (typewriter): progress가 0이면 0, 1이면 n */
export const typedCount = (progress: number, n: number): number => clamp(Math.ceil(progress * n - 1e-9), 0, n);

/** Loop의 움직임: 한 바퀴(cycleFrames)마다 되풀이, In이 끝난 뒤부터 Out이 시작하기 전까지, 앞뒤로 rampSeconds에 걸쳐 서서히 */
function loopMotion(loop: TextLoopSlot, into: number, from: number, to: number, fps: number): TextMotion {
  const L = TEXT_ANIM_CONFIG.loop; const ramp = Math.max(1, Math.round(L.rampSeconds * fps));
  const env = clamp((into - from) / ramp, 0, 1) * clamp((to - into) / ramp, 0, 1);
  if (env <= 0) return NO_MOTION;
  const s = Math.sin((2 * Math.PI * (into - from)) / Math.max(1, loop.cycleFrames)) * env;
  switch (loop.preset) {
    case 'float': return { ...NO_MOTION, dy: -L.floatEm * s };
    case 'pulse': return { ...NO_MOTION, scale: 1 + L.pulse * s };
    case 'sway': return { ...NO_MOTION, rotate: L.swayDeg * s };
  }
}

/**
 * 그 프레임(프로젝트 전역)의 글자 움직임. 클립 밖이면 NO_MOTION. 투명도는 In · Out 중 작은 쪽 (예전 페이드와 같다 — 한쪽만 있으면 그쪽).
 * 예전 페이드의 v는 (이미 지난 프레임 + 1) / (길이 + 1) — fadeFactor와 같은 식
 */
export function textMotion(c: Pick<Clip, 'startFrame' | 'durationFrames' | 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'>, frame: number, fps: number): TextMotion {
  const into = frame - c.startFrame; const left = c.startFrame + c.durationFrames - 1 - frame;
  if (into < 0 || left < 0) return NO_MOTION;
  const a = effectiveAnim(c);
  const vIn = a.in && into < a.in.frames ? (into + 1) / (a.in.frames + 1) : 1;
  const vOut = a.out && left < a.out.frames ? (left + 1) / (a.out.frames + 1) : 1;
  const mi = a.in && vIn < 1 ? slotMotion(a.in, vIn) : NO_MOTION;
  const mo = a.out && vOut < 1 ? slotMotion(a.out, vOut) : NO_MOTION;
  const lp = a.loop ? loopMotion(a.loop, into, a.in?.frames ?? 0, c.durationFrames - 1 - (a.out?.frames ?? 0), fps) : NO_MOTION;
  return {
    alpha: Math.min(mi.alpha, mo.alpha),
    dx: mi.dx + mo.dx + lp.dx, dy: mi.dy + mo.dy + lp.dy, scale: mi.scale * mo.scale * lp.scale, rotate: lp.rotate,
    reveal: mi.reveal ?? mo.reveal,
  };
}

/** 움직임이 그림을 바꾸나 (투명도 말고 — 위치 · 크기 · 기울기 · 글자 보이기). evaluate가 OverlayState.motion을 넣을지 정한다 */
export const isMoving = (m: TextMotion): boolean => m.dx !== 0 || m.dy !== 0 || m.scale !== 1 || m.rotate !== 0 || m.reveal !== null;

/** UI: 슬롯이 가질 수 있는 가장 긴 길이 (프레임) — 클립 길이의 절반 */
export const maxAnimFrames = (durationFrames: number): number => Math.max(1, Math.floor(durationFrames * TEXT_ANIM_CONFIG.maxShare));

/**
 * UI: In · Out · Loop 중 하나를 바꾼 textAnim (Fade는 예전 필드 fadeInFrames · fadeOutFrames에 둔다 — 한 가지로만 저장해서 읽는 곳이 하나다).
 * slot = null → 그 칸을 비운다 (예전 페이드도 0으로). 반환: 클립에 합칠 patch
 */
export function setAnimSlot(c: Pick<Clip, 'durationFrames' | 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'>, which: 'in' | 'out', slot: TextAnimSlot | null): Pick<Clip, 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'> {
  const max = maxAnimFrames(c.durationFrames);
  const next = slot ? { ...slot, frames: clamp(Math.round(slot.frames), 1, max) } : null;
  const prev = c.textAnim ?? {};
  const rest: TextAnim = { ...(which === 'in' ? (prev.out ? { out: prev.out } : {}) : (prev.in ? { in: prev.in } : {})), ...(prev.loop ? { loop: prev.loop } : {}) };
  const fade = which === 'in' ? 'fadeInFrames' : 'fadeOutFrames';
  const other = which === 'in' ? 'fadeOutFrames' : 'fadeInFrames';
  // 반대쪽의 합이 클립을 넘지 않게 (예전 페이드는 둘의 합이 길이를 넘지 않는다)
  const otherFrames = Math.min(c[other], Math.max(0, c.durationFrames - (next && next.preset === 'fade' ? next.frames : 0)));
  const patch: Pick<Clip, 'fadeInFrames' | 'fadeOutFrames' | 'textAnim'> = { fadeInFrames: c.fadeInFrames, fadeOutFrames: c.fadeOutFrames };
  patch[fade] = next && next.preset === 'fade' ? next.frames : 0;
  patch[other] = otherFrames;
  if (next && next.preset !== 'fade') rest[which] = next;
  return { ...patch, textAnim: Object.keys(rest).length ? rest : undefined };
}

/** UI: Loop 칸 바꾸기. null = 비움 */
export function setLoopSlot(c: Pick<Clip, 'textAnim'>, loop: TextLoopSlot | null): { textAnim: TextAnim | undefined } {
  const rest: TextAnim = { ...(c.textAnim?.in ? { in: c.textAnim.in } : {}), ...(c.textAnim?.out ? { out: c.textAnim.out } : {}), ...(loop ? { loop } : {}) };
  return { textAnim: Object.keys(rest).length ? rest : undefined };
}

/** 클립을 나눌 때: 앞 조각은 Out을, 뒤 조각은 In을 잃는다 (예전 페이드와 같다 — splitClip) */
export function splitTextAnim(c: Pick<Clip, 'textAnim'>, side: 'left' | 'right'): { textAnim?: TextAnim } {
  const a = c.textAnim; if (!a) return {};
  const rest: TextAnim = { ...(side === 'left' && a.in ? { in: a.in } : {}), ...(side === 'right' && a.out ? { out: a.out } : {}), ...(a.loop ? { loop: a.loop } : {}) };
  return Object.keys(rest).length ? { textAnim: rest } : { textAnim: undefined };
}
