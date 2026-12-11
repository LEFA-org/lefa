// Media Lab v2 편집기 · Text · Audio 패널(MLE04 · MLE05)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지). TBD = 사람이 정하지 않은 임시값
import type { TextBinding, TextStyle } from './media-scene/schema';

export const TEXT_PRESET_IDS = ['title', 'subtitle', 'work-info', 'cta', 'caption'] as const;
export type TextPresetId = (typeof TEXT_PRESET_IDS)[number];
/** 글자 자리: 안전영역 안의 아홉 곳 (MLE04 Place · Position) */
export const TEXT_PLACES = ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;
export type TextPlace = (typeof TEXT_PLACES)[number];

export type TextPreset = {
  binding: TextBinding; style: TextStyle; place: TextPlace;
  /** 상자에 들어가는 줄 수 (넘치면 내보내기 · 미리보기 모두 …) */
  lines: number;
  /** 처음 길이 (초) */
  seconds: number;
};

/** MLE04 왼쪽 목록 (Title · Subtitle · Work info · Call to action · Caption). 크기는 짧은 변 1080 기준 px — 템플릿 글자와 같은 단위. TBD */
export const TEXT_PRESETS: Record<TextPresetId, TextPreset> = {
  title: { binding: 'title', style: { size: 72, weight: 700, color: '#ffffff', align: 'left' }, place: 'bottom-left', lines: 1, seconds: 4 },
  subtitle: { binding: 'creator', style: { size: 36, weight: 500, color: '#ffffff', align: 'left' }, place: 'bottom-left', lines: 1, seconds: 4 },
  'work-info': { binding: 'part-count', style: { size: 40, weight: 500, color: '#ffffff', align: 'left' }, place: 'top-left', lines: 1, seconds: 4 },
  cta: { binding: 'custom', style: { size: 56, weight: 700, color: '#ffffff', align: 'center' }, place: 'bottom-center', lines: 2, seconds: 4 },
  caption: { binding: 'custom', style: { size: 40, weight: 400, color: '#ffffff', align: 'center' }, place: 'bottom-center', lines: 2, seconds: 4 },
};

export const TEXT_EDIT_CONFIG = {
  /** 새 글자 상자의 폭 (안전영역 폭에 대한 비율). TBD */
  boxWidth: 0.8,
  /** 글자 색 (MLE04 Colour). 템플릿이 쓰는 흰색 · 잉크를 포함한다. TBD */
  colours: [
    { name: 'White', hex: '#ffffff' },
    { name: 'Ink', hex: '#161616' },
    { name: 'Paper', hex: '#f3efe6' },
    { name: 'Brick red', hex: '#e5674f' },
    { name: 'Yellow', hex: '#f2c94c' },
    { name: 'Sky blue', hex: '#7cc4f2' },
  ] as readonly { name: string; hex: string }[],
  /** 글자 크기 범위 (schema는 4 ~ 400). TBD */
  size: { min: 16, max: 200 },
  /** 위치 숫자 칸 · 화살표 키가 한 번에 옮기는 양 (화면에 대한 %) — Shift면 5배 */
  nudgePct: 1,
  /** 끌어 옮긴 글자 상자가 화면 안에 남겨야 하는 몫 (상자 폭 · 높이에 대한 비율) — 안전영역 밖은 되지만 화면 밖으로 사라지지는 않게. TBD */
  keepOnScreen: 0.25,
} as const;

export const AUDIO_EDIT_CONFIG = {
  /** 음원을 더할 때의 소리 크기 (0..1) · 끝 페이드 (초). 템플릿 음악과 같다. TBD */
  gain: 0.8,
  fadeOutSeconds: 1,
  /** Volume 칸의 최대 (%). schema는 200까지 받지만 찢어지는 소리를 막는다. TBD */
  maxVolumePct: 100,
} as const;
