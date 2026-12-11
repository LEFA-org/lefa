// 제목 자리 (편집기 D5 결정 7): 글자 자리의 크기 · 제목 줄 수 재기 — templates(만들 때) · reflow(다른 비율로 놓을 때) · legacy-zone이 같이 쓴다.
// 템플릿 · reflow가 서로를 부르지 않게 따로 뺐다 (순환 import 없음)
import { MEDIA_CONFIG } from '../media-config';
import { STYLE_CONFIG, TITLE_CONFIG, type StyleSlug } from '../media-direction-config';
import type { Box, Clip, MediaAspect, ProjectSnapshot } from './schema';
import { safeZoneRect } from './text';
import { lineHeightFrac } from './text-edit';
import { wrappedLineCount } from './text-measure';

export type Slot = 'title' | 'sub' | 'detail';
// 글자 자리: 안전영역 안 — 제목 · 둘째 줄은 아래, 세부(부품 수 · 진행률)는 위
export const SLOT_STYLE: Record<Slot, { size: number; weight: 400 | 500 | 700 }> = { title: { size: 72, weight: 700 }, sub: { size: 36, weight: 500 }, detail: { size: 40, weight: 500 } };

// ── 긴 제목 (편집기 D5 결정 7): 제목 자리는 같은 크기로 TITLE_CONFIG.maxLines줄까지. 줄 수는 그리는 쪽과 같은 wrapText로 잰다 (./text-measure)
/** 글이 제목 자리 폭(안전영역 폭)에서 몇 줄인지 — 자르지 않은 줄 수. 글이 없으면 1. style = 그 글자의 크기 · 굵기 */
export function titleNeededLines(aspect: MediaAspect, text: string | null | undefined, style: { size: number; weight: number } = SLOT_STYLE.title): number {
  const t = text?.trim(); if (!t) return 1;
  const [w, h] = MEDIA_CONFIG.image.size[aspect];
  return wrappedLineCount(t, safeZoneRect(aspect).w * w, (style.size * Math.min(w, h)) / 1080, style.weight);
}
/** 제목 자리 상자의 줄 수 (1..maxLines) — 한 줄로 들어가면 한 줄만 (모델 자리를 덜 가린다) */
export const titleSlotLines = (aspect: MediaAspect, text: string | null | undefined, style: { size: number; weight: number } = SLOT_STYLE.title): number =>
  Math.min(TITLE_CONFIG.maxLines, titleNeededLines(aspect, text, style));
const SLOT_EPS = 1e-3;
/**
 * 상자가 제목 자리(안전영역 폭, 아래 끝이 둘째 줄 바로 위)에 놓여 있으면 그 줄 수, 아니면 null (사람이 옮기거나 크기를 바꾼 것).
 * text = 그 자리를 정한 글자 크기 (스타일이 있으면 스타일 것)
 */
export function titleSlotLinesOf(aspect: MediaAspect, box: Box, text: { title: { size: number }; sub: { size: number } } = SLOT_STYLE, eps = SLOT_EPS): number | null {
  const z = safeZoneRect(aspect); const sub = lineHeightFrac(aspect, text.sub.size); const lh = lineHeightFrac(aspect, text.title.size);
  if (Math.abs(box.x - z.x) > eps || Math.abs(box.w - z.w) > eps || Math.abs(box.y + box.h - (z.y + z.h - sub)) > eps) return null;
  const n = Math.round(box.h / lh);
  return n >= 1 && n <= TITLE_CONFIG.maxLines && Math.abs(box.h - n * lh) <= eps ? n : null;
}
/** 지금 스타일(없으면 템플릿)의 글자 크기 */
export const textRulesOf = (s: Pick<ProjectSnapshot, 'direction'>) => {
  const style = s.direction?.style as StyleSlug | null | undefined;
  return style && STYLE_CONFIG.styles[style] ? STYLE_CONFIG.styles[style].text : SLOT_STYLE;
};

/**
 * 제목 자리 그대로인 작품 이름 글자가 다른 비율(to)에서 필요한 줄 수 — reflowSnapshot이 다른 비율로 내보내 · 볼 때 쓴다
 * (프로젝트 비율에서 한 줄이던 제목이 좁은 비율에서 두 줄이 돼도 상자에 다 들어간다). 제목 자리가 아니면(사람이 옮기거나 크기를 바꾼 것 · 잠근 것) null
 */
export function titleLinesIn(s: ProjectSnapshot, c: Clip, to: MediaAspect): number | null {
  if (c.locked || c.moved || !c.box || !c.textStyle || c.text?.binding !== 'title' || c.targetIds.length) return null;
  const box = c.box; const style = c.textStyle;
  return [textRulesOf(s), SLOT_STYLE].some((r) => r.title.size === style.size && titleSlotLinesOf(s.aspect, box, r) !== null) ? titleSlotLines(to, s.work.title, style) : null;
}
