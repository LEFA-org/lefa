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

/** 제목 · 둘째 줄 · 세부의 자리 (프로젝트 비율). style = 그 자리를 재는 글자 크기 · 굵기 — 제목 줄 수는 그 글(작품 이름 · 직접 쓴 글)을 그 크기로 나눈 줄 수 */
function textSlotBox(s: ProjectSnapshot, slot: Slot, c: Pick<Clip, 'text'>, style: { size: number; weight: number }): Box {
  const a = s.aspect; const z = safeZoneRect(a); const rules = textRulesOf(s); const lh = lineHeightFrac(a, style.size);
  switch (slot) {
    case 'detail': return { x: z.x, y: z.y, w: z.w, h: lh };
    case 'sub': return { x: z.x, y: z.y + z.h - lh, w: z.w, h: lh };
    case 'title': {
      const text = c.text?.binding === 'title' ? s.work.title : c.text?.content;
      const n = titleSlotLines(a, text, style);
      return { x: z.x, y: z.y + z.h - lineHeightFrac(a, rules.sub.size) - n * lh, w: z.w, h: n * lh };
    }
  }
}

/**
 * 이 글자의 원래 자리 (프로젝트 비율 — "원래 자리로"): 제목은 둘째 줄 바로 위(줄 수는 지금 글로), 둘째 줄은 안전영역 아래 끝, 세부는 위 끝,
 * 주소 줄 · 엔딩 문구는 엔딩 카드의 그 자리(줄 수 · 위치는 부르는 쪽이 fitEndingLink로 맞춘다). style = 그 자리를 재는 글자 크기 · 굵기.
 * 템플릿 자리가 없는 글자(직접 더한 글자) · 상자가 없는 글자는 null
 */
export function slotHomeBox(s: ProjectSnapshot, t: Track, c: Clip, style: { size: number; weight: number }): Box | null {
  if (!c.box) return null;
  const slot = slotOf(t, c);
  return !slot ? null : slot === 'link' ? linkBox(s.aspect, 'sub', textRulesOf(s)) : textSlotBox(s, slot, c, style);
}

/**
 * 구도용 엔딩 주소 줄 · 엔딩 문구 자리: 마지막 장면에 제목 글자 줄의 글자가 있으면 그 제목 위(줄 수는 제목 글로 — 두 줄 제목이면 두 줄 위), 없으면 둘째 줄 위.
 * 높이는 그 상자의 줄 수만큼 (1..linkLines) — 템플릿이 처음 놓은 높이(linkLines줄)도, 스타일 · 문구가 맞춘 높이(fitEndingLink)도 있어서 상자가 가진 줄 수를 그대로 따른다.
 * 줄 수는 크기를 바꿔도(resizeTextBox) 옮겨도 그대로다 — 상자의 자리 · 크기는 보지 않는다
 */
function framingLinkBox(s: ProjectSnapshot, c: Clip): Box {
  const last = sortedScenes(s.scenes).at(-1); const rules = textRulesOf(s);
  const title = last ? s.tracks.filter((t) => t.type === 'text' && !t.hidden && trackSlot(t) === 'title').flatMap((t) => t.clips)
    .find((x) => x.box && x.startFrame < last.startFrame + last.durationFrames && x.startFrame + x.durationFrames > last.startFrame) : undefined;
  const titleLines = title ? titleSlotLines(s.aspect, title.text?.binding === 'title' ? s.work.title : title.text?.content, rules.title) : 1;
  const lines = Math.max(1, Math.min(ENDING_CONFIG.linkLines, Math.round(c.box!.h / lineHeightFrac(s.aspect, c.textStyle?.size ?? rules.sub.size))));
  return linkBox(s.aspect, title ? 'title' : 'sub', rules, titleLines, lines);
}

/** 구도용 글자 상자 하나 (프로젝트 비율): 템플릿 글자 줄이면 그 템플릿 자리, 아니면 null. 클립의 지금 상자 · 크기 · 굵기 · 옮김 표시는 보지 않는다 */
function slotFramingBox(s: ProjectSnapshot, t: Track, c: Clip): Box | null {
  const slot = trackSlot(t);
  if (!slot || !c.box) return null;
  const rules = textRulesOf(s);
  return slot === 'link' ? framingLinkBox(s, c) : textSlotBox(s, slot, c, rules[slot]);
}

/**
 * 템플릿 글자 줄의 글자만, 모두 템플릿 자리에 안 옮긴 채(Clip.moved · 비율별로 따로 둔 자리 · 저절로 남긴 자리 없이) 놓은 스냅샷 — 글자를 어떻게 움직이거나 고쳤는지 지운 "손 안 댄 템플릿 배치".
 * 다른 비율로 다시 놓을 때(reflowSnapshot) 이것을 같이 다시 놓아 그 비율에서의 손 안 댄 자리를 구한다 (reflow의 위아래 순서 맞추기까지 똑같이)
 */
export function templateLayout(s: ProjectSnapshot): ProjectSnapshot {
  return {
    ...s,
    tracks: s.tracks.flatMap((t) => {
      if (t.type !== 'text' || !trackSlot(t)) return [];
      return [{ ...t, clips: t.clips.flatMap((c) => {
        const box = slotFramingBox(s, t, c);
        if (!box) return [];
        const { moved: _m, boxes: _b, autoBoxes: _a, ...rest } = c; void _m; void _b; void _a;
        return [{ ...rest, box }];
      }) }];
    }),
  };
}

// 다른 비율로 다시 놓은 스냅샷(reflowSnapshot의 결과)마다, 그 비율에서의 손 안 댄 템플릿 글자 자리 (처음 쓸 때 구한다)
const VIEW_FRAMING = new WeakMap<ProjectSnapshot, () => Map<string, Box>>();
const VIEW_FRAMING_MEMO = new WeakMap<ProjectSnapshot, Map<string, Box>>();
/** reflowSnapshot이 다시 놓은 스냅샷에 "손 안 댄 자리"를 구하는 법을 붙인다 */
export function setViewFraming(view: ProjectSnapshot, untouched: () => Map<string, Box>): void { VIEW_FRAMING.set(view, untouched); }

/**
 * 모델 구도가 피하는 글자 상자 (evaluate sceneTextBoxes → cameraFraming). **글자를 어떻게 움직이거나 고쳐도 모델 구도는 그대로여야** 하므로 템플릿 글자 줄(제목 · 둘째 줄 · 세부 ·
 * 엔딩 주소 줄 · 엔딩 문구)의 글자는 클립의 지금 상자 · 크기 · 굵기 · 옮김 표시를 보지 않고 늘 "손 안 댄 템플릿 배치"의 자리로 센다 —
 * 끌기 · 화살표 · Position 프리셋 · 다른 비율에서 끌기 · 크기 · 굵기 · 직접 쓴 글로 바꾸기 모두 같다. 손 안 댄 프로젝트는 처음부터 그 자리라 예전 구도와 같다:
 * 프로젝트 비율에서는 템플릿 자리 그대로, 다른 비율로 다시 놓은 스냅샷에서는 reflowSnapshot이 붙여 둔 그 비율의 손 안 댄 자리.
 * 템플릿 글자 줄이 아닌 글자(Text 탭 · 글자 카드로 직접 더한 글자 · 브랜드 손잡이)는 모델 위에 얹는 글자라 피하지 않는다 (null)
 */
export function framingBox(s: ProjectSnapshot, t: Track, c: Clip): Box | null {
  const lazy = VIEW_FRAMING.get(s);
  if (!lazy) return slotFramingBox(s, t, c);
  let m = VIEW_FRAMING_MEMO.get(s); if (!m) { m = lazy(); VIEW_FRAMING_MEMO.set(s, m); }
  return m.get(c.id) ?? null;
}
