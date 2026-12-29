// 이미지 모드 보정 (Retouch — 계약안 §3 · §4): 프로젝트의 선택 필드 하나 + 프리셋 표 + 픽셀 계산 한 개.
// 순수 — 웹 미리보기 · 내보내기 · 썸네일이 같은 applyRetouch를 부른다 (CLAUDE.md "미리보기와 내보내기는 같은 순수 함수"). 서버 전용 import 금지.
// 숫자는 모두 ../media-retouch-config (TBD). 프리셋 = 이 필드의 값 묶음이라 프리셋 표를 나중에 고쳐도 저장한 이미지는 안 바뀐다
import { RETOUCH_CONFIG } from '../media-retouch-config';
import type { ProjectSnapshot } from './schema';

/** 스포트라이트: 빛이 모이는 자리 (x, y는 0..1 = 화면 비율, size = 그대로 두는 반지름 · 짧은 변 단위), strength = 바깥을 얼마나 어둡게 */
export type RetouchSpot = { x: number; y: number; size: number; strength: number };
/**
 * 프로젝트의 보정 값 (ProjectSnapshot.retouch). 없으면 보정 없음 (Original = 필드를 지운다).
 * 밝기 · 대비 · 채도 · 색온도는 0이 변화 없음. amount는 모든 값에 곱해져서 0이면 원본과 같다 (spot.strength도)
 */
export type Retouch = {
  /** 프리셋 id (칩 선택 표시에만 쓴다). 값을 직접 고쳤으면 null */
  preset: string | null;
  amount: number;
  brightness: number; contrast: number; saturation: number; warmth: number;
  fade: number; vignette: number;
  spot?: RetouchSpot;
};

export const RETOUCH_PRESET_IDS = Object.keys(RETOUCH_CONFIG.presets) as RetouchPresetId[];
export type RetouchPresetId = keyof typeof RETOUCH_CONFIG.presets;
/** 칩 이름 (영어 문장이 번역 키 — i18n 카탈로그는 화면 조각에서) */
export const RETOUCH_PRESET_NAMES: Record<RetouchPresetId, string> = {
  original: 'Original', vignette: 'Vignette', spotlight: 'Spotlight', warm: 'Warm', cool: 'Cool', vivid: 'Vivid', matte: 'Matte', mono: 'Mono',
};
export const isRetouchPreset = (id: unknown): id is RetouchPresetId => typeof id === 'string' && Object.prototype.hasOwnProperty.call(RETOUCH_CONFIG.presets, id);

/** 프리셋의 값 묶음 (amount는 받은 값 또는 1). Original은 null — 필드를 지우라는 뜻이다 */
export function presetRetouch(id: RetouchPresetId, amount = 1): Retouch | null {
  const p = RETOUCH_CONFIG.presets[id] as Partial<Retouch> | null;
  if (!p) return null;
  const { spot, ...rest } = p;
  return { preset: id, amount: clamp(amount, RETOUCH_CONFIG.ranges.amount.min, RETOUCH_CONFIG.ranges.amount.max),
    brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, ...rest, ...(spot ? { spot: { ...spot } } : {}) };
}

/**
 * 보정을 넣거나(값) 지운다(null). 지울 때 `retouch: undefined`가 아니라 필드 자체를 뺀다 (sameContent가 Object.keys로 비교).
 * 바꿀 것이 없으면 같은 객체
 */
export function withRetouch<S extends { retouch?: Retouch }>(s: S, r: Retouch | null): S {
  if (r === null) {
    if (s.retouch === undefined) return s;
    const { retouch: _drop, ...rest } = s; void _drop; return rest as S;
  }
  return { ...s, retouch: r };
}

/** 프리셋을 고른다 (Original이면 지운다). 이미 고른 보정의 세기는 새 프리셋에도 이어 쓴다 */
export function setRetouchPreset<S extends { retouch?: Retouch }>(s: S, id: RetouchPresetId, keepAmount = false): S {
  return withRetouch(s, presetRetouch(id, keepAmount ? s.retouch?.amount ?? 1 : 1));
}
/** 세기만 바꾼다 (보정이 없으면 같은 객체). 소수 둘째 자리까지 */
export function setRetouchAmount<S extends { retouch?: Retouch }>(s: S, amount: number): S {
  if (!s.retouch) return s;
  const a = Math.round(clamp(amount, RETOUCH_CONFIG.ranges.amount.min, RETOUCH_CONFIG.ranges.amount.max) * 100) / 100;
  return a === s.retouch.amount ? s : { ...s, retouch: { ...s.retouch, amount: a } };
}

/** 그리는 값이 하나도 없는지 (amount 0 · 모든 값 0) — applyRetouch가 화소를 읽지 않아도 되는 경우 */
export function isNeutralRetouch(r: Retouch | null | undefined): boolean {
  if (!r || r.amount <= 0) return true;
  return r.brightness === 0 && r.contrast === 0 && r.saturation === 0 && r.warmth === 0 && r.fade === 0 && r.vignette === 0 && !(r.spot && r.spot.strength > 0);
}

/** 세기를 슬라이더 퍼센트(0~100, 정수)로 — 보정이 없으면 0 */
export const retouchPercent = (r: Retouch | null | undefined): number => (r ? Math.round(clamp(r.amount, RETOUCH_CONFIG.ranges.amount.min, RETOUCH_CONFIG.ranges.amount.max) * 100) : 0);
/** 화면에서 골라진 타일: 보정이 없으면 'original', 직접 고친 값(preset null · 모르는 id)이면 null (아무 타일도 선택 표시를 하지 않는다) */
export const selectedRetouchPreset = (r: Retouch | null | undefined): RetouchPresetId | null => (!r ? 'original' : r.preset && isRetouchPreset(r.preset) && r.preset !== 'original' ? r.preset : null);
/** 닫힌 머리글의 한 줄 재료 (영어 이름 + 세기 %): 보정 없음이면 null → "Original". 직접 고친 값은 이름 없이 세기만 */
export const retouchLabel = (r: Retouch | null | undefined): { name: string | null; pct: number } | null => (!r ? null : { name: selectedRetouchPreset(r) ? RETOUCH_PRESET_NAMES[selectedRetouchPreset(r)!] : null, pct: retouchPercent(r) });
/** 슬라이더 퍼센트(숫자가 아니거나 범위 밖이어도 안으로)를 세기(0..1, 소수 둘째 자리)로 */
export const retouchAmountFromPercent = (pct: number): number => (Number.isFinite(pct) ? Math.round(clamp(pct / 100, RETOUCH_CONFIG.ranges.amount.min, RETOUCH_CONFIG.ranges.amount.max) * 100) / 100 : RETOUCH_CONFIG.ranges.amount.max);

/**
 * 타일 그림을 다시 그려야 하는지의 키: 보정을 뺀 "그림 입력"만 본다 — 장면(사진 · 카메라 · 빛 · 배경) · 비율 · 앞면.
 * 보정 · 글자 · 로고가 바뀌어도 키는 그대로라 타일이 다시 계산되지 않는다 (타일은 보정 전 그림에서 만든다). 같은 그림이면 같은 키
 */
export function retouchBaseKey(s: ProjectSnapshot): string {
  const text = JSON.stringify([s.scenes, s.aspect, s.direction?.frontYawDeg ?? null, ...(s.photoEdits ? [s.photoEdits] : [])]);
  let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `${s.aspect}|${(h >>> 0).toString(36)}|${text.length}`;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 모양 · 범위 검사 (validateSnapshot이 부른다). 틀린 곳마다 [경로, 이유] */
export function retouchProblems(x: unknown): [string, string][] {
  const out: [string, string][] = [];
  if (!x || typeof x !== 'object' || Array.isArray(x)) return [['retouch', 'expected a retouch object']];
  const o = x as Record<string, unknown>; const R = RETOUCH_CONFIG.ranges;
  const num = (path: string, v: unknown, r: { min: number; max: number }) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) out.push([path, 'expected a number']);
    else if (v < r.min || v > r.max) out.push([path, `expected ${r.min} to ${r.max}`]);
  };
  if (o.preset !== null && !(typeof o.preset === 'string' && o.preset.length <= RETOUCH_CONFIG.presetIdMax && /^[a-z0-9-]+$/.test(o.preset))) out.push(['retouch.preset', 'expected a preset id or null']);
  for (const k of ['amount', 'brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette'] as const) num(`retouch.${k}`, o[k], R[k]);
  if (o.spot !== undefined) {
    if (!o.spot || typeof o.spot !== 'object' || Array.isArray(o.spot)) out.push(['retouch.spot', 'expected a spot object']);
    else for (const k of ['x', 'y', 'size', 'strength'] as const) num(`retouch.spot.${k}`, (o.spot as Record<string, unknown>)[k], R.spot[k]);
  }
  return out;
}

/** ImageData와 같은 모양 (웹의 ImageData · 테스트의 평범한 객체 모두) — data는 RGBA 8비트 */
export type RetouchPixels = { data: Uint8ClampedArray; width: number; height: number };

/**
 * 보정을 화소에 그린다 (제자리). 순서: 밝기 → 대비 → 채도 → 색온도 → 들뜨기(fade) → 비네팅 → 스포트.
 * - amount가 모든 값에 곱해진다 (0이면 아무것도 읽지 않고 돌아온다). 알파는 건드리지 않고, 알파 0 화소는 건너뛴다.
 * - 비네팅 · 스포트의 거리는 짧은 변 기준으로 정규화한다: 같은 값이면 해상도 · 비율이 달라도 같은 모양(원)이다 — 미리보기(캔버스 크기)와 내보내기(1080 등)가 같은 모양
 * - ctx.filter는 쓰지 않는다 (브라우저마다 지원이 달라 미리보기와 내보내기가 어긋날 수 있다)
 */
export function applyRetouch(img: RetouchPixels, r: Retouch | null | undefined): void {
  if (!r || isNeutralRetouch(r)) return;
  const { data, width: w, height: h } = img; const C = RETOUCH_CONFIG.curve;
  if (w <= 0 || h <= 0) return;
  const a = r.amount;
  const bright = r.brightness * a * C.brightnessGain, contrast = 1 + r.contrast * a, sat = 1 + r.saturation * a, warm = r.warmth * a, fade = r.fade * a, vig = r.vignette * a;
  const kr = 1 + warm * C.warmthRed, kg = 1 + warm * C.warmthGreen, kb = 1 - warm * C.warmthBlue;
  const spot = r.spot && r.spot.strength > 0 ? r.spot : null; const spotStrength = spot ? spot.strength * a : 0;
  const short = Math.min(w, h);
  const colour = bright !== 0 || contrast !== 1 || sat !== 1 || warm !== 0 || fade !== 0;
  const vignetteOn = vig > 0, spotOn = spotStrength > 0;
  const sx = spot ? spot.x * w : 0, sy = spot ? spot.y * h : 0;
  for (let y = 0; y < h; y++) {
    const dy = (y + 0.5 - h / 2) / short, sdy = spot ? (y + 0.5 - sy) / short : 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] === 0) continue;
      let R = data[i]! / 255, G = data[i + 1]! / 255, B = data[i + 2]! / 255;
      if (colour) {
        R += bright; G += bright; B += bright;
        if (contrast !== 1) { R = (R - 0.5) * contrast + 0.5; G = (G - 0.5) * contrast + 0.5; B = (B - 0.5) * contrast + 0.5; }
        if (sat !== 1) { const l = R * C.luma.r + G * C.luma.g + B * C.luma.b; R = l + (R - l) * sat; G = l + (G - l) * sat; B = l + (B - l) * sat; }
        if (warm !== 0) { R *= kr; G *= kg; B *= kb; }
        if (fade !== 0) { const k = 1 - fade; R = fade + R * k; G = fade + G * k; B = fade + B * k; }
      }
      let dark = 1;
      if (vignetteOn) { const dx = (x + 0.5 - w / 2) / short; dark *= 1 - vig * smooth(C.vignette.inner, C.vignette.outer, Math.hypot(dx, dy)); }
      if (spotOn) { const dx = (x + 0.5 - sx) / short; dark *= 1 - spotStrength * smooth(spot!.size * C.spot.featherIn, spot!.size * C.spot.featherOut, Math.hypot(dx, sdy)); }
      if (dark !== 1) { R *= dark; G *= dark; B *= dark; }
      // Uint8ClampedArray가 0..255로 자르고 반올림한다
      data[i] = R * 255; data[i + 1] = G * 255; data[i + 2] = B * 255;
    }
  }
}
