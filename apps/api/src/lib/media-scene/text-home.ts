// 템플릿 글자 자리 (제목 · 둘째 줄 · 세부 · 엔딩 주소 줄): 글자 옮기기의 "원래 자리로"(text-move homeBox)와 모델 구도(evaluate cameraFraming)가 같이 쓴다.
// evaluate를 부르지 않는 잎 모듈 (templates · evaluate · text-move가 서로 순환하지 않게 title-slot 옆에 따로 뺐다)
import { MEDIA_CONFIG } from '../media-config';
import { ENDING_CONFIG } from '../media-direction-config';
import { CTA_TRACK } from './ending';
import { sortedScenes, type Box, type Clip, type MediaAspect, type ProjectSnapshot, type TextBinding, type Track } from './schema';
import { resolveText, safeZoneRect } from './text';
import { lineHeightFrac } from './text-edit';
import { wrappedLineCount } from './text-measure';
import { SLOT_STYLE, textRulesOf, titleSlotLines, titleSlotLinesOf, type Slot } from './title-slot';

const TRACK_SLOT: Record<string, Slot> = { 'track-text-title': 'title', 'track-text-sub': 'sub', 'track-text-detail': 'detail' };
const NAME_SLOT: Record<string, Slot> = { Title: 'title', 'Second line': 'sub', Details: 'detail' };
const BINDING_SLOT: Partial<Record<TextBinding, Slot>> = { title: 'title', creator: 'sub', 'part-count': 'detail', dimensions: 'detail', 'build-progress': 'detail' };

/** 템플릿 · Quick "Show in the video"가 만든 글자 줄(트랙)의 자리 이름 — 직접 더한 줄은 null */
const trackSlot = (t: Track): Slot | 'link' | null => (t.id === CTA_TRACK ? 'link' : TRACK_SLOT[t.id] ?? (/^track-text-\d+$/.test(t.id) ? NAME_SLOT[t.name] : undefined) ?? null);

/** 글자의 자리 이름: 줄(트랙)이 먼저, 없으면 바인딩. 직접 더한 글자(custom)는 null */
export function slotOf(t: Track, c: Clip): Slot | 'link' | null {
  if (t.id === CTA_TRACK || c.text?.binding === 'work-link') return 'link';
  return trackSlot(t) ?? (c.text ? BINDING_SLOT[c.text.binding] : undefined) ?? null;
}

/**
 * 엔딩 카드의 주소 줄 자리 (계획 3.5): 둘째 줄 크기 × lines줄(기본 ENDING_CONFIG.linkLines), 안전영역 아래쪽 — 엔딩에 제목이 있으면 제목 바로 위(above 'title'),
 * 없으면 둘째 줄 바로 위('sub'). 제목 · 둘째 줄은 다른 장면과 같은 자리에 둔다 (컷마다 제목이 움직이지 않게). text = 스타일의 글자 크기 (없으면 템플릿 것).
 * 아래 끝이 자리를 정한다 — 줄이 적으면 위 끝이 내려와서 글이 제목에 붙는다 (설계 ED26 "Proposed": 글은 아래 끝에 앉는다)
 */
export function linkBox(aspect: MediaAspect, above: 'title' | 'sub', text: { title: { size: number }; sub: { size: number } } = SLOT_STYLE, titleLines = 1, lines: number = ENDING_CONFIG.linkLines): Box {
  const z = safeZoneRect(aspect);
  const sub = lineHeightFrac(aspect, text.sub.size), title = lineHeightFrac(aspect, text.title.size) * titleLines;
  const h = sub * lines;
  return { x: z.x, y: z.y + z.h - sub - (above === 'title' ? title : 0) - h, w: z.w, h };
}

/** 엔딩 문구 · 주소 줄이 안전영역 폭에서 몇 줄로 나뉘나 (자르지 않은 줄 수 — 줄바꿈이 있으면 문단마다). 그리는 쪽 wrapText와 같은 나누기 */
export function linkNeededLines(aspect: MediaAspect, text: string, style: { size: number; weight: number }): number {
  const [w, h] = MEDIA_CONFIG.image.size[aspect];
  return wrappedLineCount(text, safeZoneRect(aspect).w * w, (style.size * Math.min(w, h)) / 1080, style.weight);
}

/**
 * 엔딩 주소 줄 · 엔딩 문구가 있어야 할 자리 (fitEndingLink가 맞추는 자리): 마지막 장면에 작품 이름이 있으면 그 위, 없으면 둘째 줄 위 (제목이 두 줄이면 그 두 줄 위),
 * 높이는 style로 잰 글이 나뉘는 줄 수만큼 (1..ENDING_CONFIG.linkLines — style이 없거나 글이 없으면 linkLines줄)
 */
export function endingLinkBox(s: ProjectSnapshot, c: Pick<Clip, 'text'>, style?: { size: number; weight: number }): Box | null {
  const last = sortedScenes(s.scenes).at(-1); if (!last) return null;
  const rules = textRulesOf(s);
  const inLast = (x: Clip) => x.startFrame < last.startFrame + last.durationFrames && x.startFrame + x.durationFrames > last.startFrame;
  const title = s.tracks.filter((t) => t.type === 'text' && !t.hidden).flatMap((t) => t.clips).find((x) => x.text?.binding === 'title' && inLast(x));
  const titleLines = title?.box ? titleSlotLinesOf(s.aspect, title.box, rules) ?? 1 : 1;
  const shown = c.text ? resolveText(c.text, s.work) : null;
  const lines = shown && style ? Math.min(ENDING_CONFIG.linkLines, linkNeededLines(s.aspect, shown, style)) : ENDING_CONFIG.linkLines;
  return linkBox(s.aspect, title ? 'title' : 'sub', rules, titleLines, lines);
}

/**
 * 이 글자의 템플릿 자리 (프로젝트 비율): 제목은 둘째 줄 바로 위(줄 수는 지금 글로), 둘째 줄은 안전영역 아래 끝, 세부는 위 끝,
 * 주소 줄 · 엔딩 문구는 엔딩 카드의 그 자리. style = 그 자리를 재는 글자 크기 · 굵기. 템플릿 자리가 없는 글자(직접 더한 글자) · 상자가 없는 글자는 null
 */
export function slotHomeBox(s: ProjectSnapshot, t: Track, c: Clip, style: { size: number; weight: number }): Box | null {
  if (!c.box) return null;
  const a = s.aspect; const z = safeZoneRect(a); const rules = textRulesOf(s); const lh = lineHeightFrac(a, style.size);
  switch (slotOf(t, c)) {
    case 'link': return endingLinkBox(s, c, style);
    case 'detail': return { x: z.x, y: z.y, w: z.w, h: lh };
    case 'sub': return { x: z.x, y: z.y + z.h - lh, w: z.w, h: lh };
    case 'title': {
      const text = c.text?.binding === 'title' ? s.work.title : c.text?.content;
      const n = titleSlotLines(a, text, style);
      return { x: z.x, y: z.y + z.h - lineHeightFrac(a, rules.sub.size) - n * lh, w: z.w, h: n * lh };
    }
    default: return null;
  }
}

/**
 * 모델 구도가 피하는 글자 상자 (evaluate sceneTextBoxes): 사람이 옮기지 않은 글자는 지금 상자, 사람이 옮긴 글자(Clip.moved)는 템플릿 글자 줄이면 그 템플릿 자리(스타일 글자 크기로) —
 * 글자를 어디로 옮기든 · 크기를 바꾸든 모델의 크기 · 자리가 그대로이고 글자는 모델 위에 얹힌다. 템플릿 글자 줄이 아닌 곳의 옮긴 글자(직접 더한 글자)는 피하지 않는다
 */
export function framingBox(s: ProjectSnapshot, t: Track, c: Clip): Box | null {
  if (!c.box) return null;
  if (!c.moved) return c.box;
  const slot = trackSlot(t);
  // 템플릿 글자 줄에 직접 쓴 글(custom)이 들어 있어도 그것은 직접 더한 글자 — 엔딩 문구(주소 줄 자리)만 custom도 템플릿 글자다
  if (!slot || (slot !== 'link' && c.text?.binding === 'custom')) return null;
  return slotHomeBox(s, t, c, textRulesOf(s)[slot === 'link' ? 'sub' : slot]);
}
