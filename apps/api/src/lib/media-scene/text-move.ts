// 미리보기에서 글자를 고르고 옮기기 (Quick · Fine-tune 공통 — 슬라이스 TM): 안전영역은 안내일 뿐이라 어디로든 옮길 수 있고(화면 밖으로 사라지지만 않게),
// 옮긴 글자는 Clip.moved로 표시해 템플릿 · 스타일 · 비율 · 불러오기가 다시 놓지 않는다. "원래 자리로"는 템플릿 자리를 지금 규칙(스타일 · 비율)으로 다시 구한다. 순수
import { CTA_TRACK } from './ending';
import { evaluate, type EvalContext } from './evaluate';
import type { OpResult } from './ops';
import { REFLOW_DEFAULT_TEXT_SIZE, reflowSnapshot, setAspectBox } from './reflow';
import type { Box, Clip, MediaAspect, ProjectSnapshot, TextBinding, Track } from './schema';
import { fitEndingLink, linkBox } from './templates';
import { safeZoneRect } from './text';
import { clampBoxOnScreen, clampToSafe, lineHeightFrac } from './text-edit';
import { textRulesOf, titleSlotLines, type Slot } from './title-slot';

const TRACK_SLOT: Record<string, Slot> = { 'track-text-title': 'title', 'track-text-sub': 'sub', 'track-text-detail': 'detail' };
const NAME_SLOT: Record<string, Slot> = { Title: 'title', 'Second line': 'sub', Details: 'detail' };
const BINDING_SLOT: Partial<Record<TextBinding, Slot>> = { title: 'title', creator: 'sub', 'part-count': 'detail', dimensions: 'detail', 'build-progress': 'detail' };

function locate(s: ProjectSnapshot, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of s.tracks) for (const clip of track.clips) if (clip.id === clipId) return { track, clip };
  return null;
}

/** 템플릿 · Quick "Show in the video"가 둔 글자의 자리 이름: 줄(트랙)이 먼저, 없으면 바인딩 */
function slotOf(t: Track, c: Clip): Slot | 'link' | null {
  if (t.id === CTA_TRACK || c.text?.binding === 'work-link') return 'link';
  return TRACK_SLOT[t.id] ?? (/^track-text-\d+$/.test(t.id) ? NAME_SLOT[t.name] : undefined) ?? (c.text ? BINDING_SLOT[c.text.binding] : undefined) ?? null;
}

/**
 * 이 글자의 원래 자리 (프로젝트 비율): 템플릿과 같은 규칙 — 제목은 둘째 줄 바로 위(줄 수는 지금 글로), 둘째 줄은 안전영역 아래 끝, 세부는 위 끝,
 * 주소 줄 · 엔딩 문구는 엔딩 카드의 그 자리(fitEndingLink가 맞춘다). 크기는 지금 글자 크기, 아래 둘째 줄 높이는 지금 스타일 것.
 * 템플릿 자리가 없는 글자(직접 더한 글자)는 지금 상자를 안전영역 안으로
 */
export function homeBox(s: ProjectSnapshot, t: Track, c: Clip): Box | null {
  if (!c.box) return null;
  const a = s.aspect; const z = safeZoneRect(a); const rules = textRulesOf(s);
  const size = c.textStyle?.size ?? REFLOW_DEFAULT_TEXT_SIZE; const lh = lineHeightFrac(a, size);
  switch (slotOf(t, c)) {
    case 'link': return linkBox(a, 'sub', rules);
    case 'detail': return { x: z.x, y: z.y, w: z.w, h: lh };
    case 'sub': return { x: z.x, y: z.y + z.h - lh, w: z.w, h: lh };
    case 'title': {
      const text = c.text?.binding === 'title' ? s.work.title : c.text?.content;
      const n = titleSlotLines(a, text, { size, weight: c.textStyle?.weight ?? rules.title.weight });
      return { x: z.x, y: z.y + z.h - lineHeightFrac(a, rules.sub.size) - n * lh, w: z.w, h: n * lh };
    }
    default: return clampToSafe(a, c.box);
  }
}

/** 글자 하나를 그 비율에서 box 자리로 (끌어 옮기기 · 화살표 키). 안전영역 밖도 된다 — 화면 안에만 남긴다. 옮긴 글자로 표시한다. 잠긴 것 · 글자가 아닌 것은 거절 */
export function moveTextTo(s: ProjectSnapshot, clipId: string, aspect: MediaAspect, box: Box): OpResult {
  const at = locate(s, clipId); if (!at) return { ok: false, reason: 'not-found' };
  if (at.track.locked || at.clip.locked) return { ok: false, reason: 'locked' };
  if (at.clip.type !== 'text' || !at.clip.box) return { ok: false, reason: 'out-of-range' };
  // 다른 비율에서 옮기면 그 비율의 따로 둔 자리만 (옮긴 표시는 붙이지 않는다 — update-clip-in과 같다).
  // 프로젝트 비율에서 옮기면 옮긴 표시를 붙이고, 비율을 오가며 저절로 남긴 자리(autoBoxes)만 버린다 — 그 비율도 새 자리에서 다시 놓인다. 사람이 그 비율에서 직접 둔 자리는 남는다
  if (aspect !== s.aspect) return setAspectBox(s, clipId, aspect, clampBoxOnScreen(box));
  const mark = (c: Clip): Clip => ({ ...dropAutoBoxes(c), moved: true });
  const marked = { ...s, tracks: s.tracks.map((t) => (t !== at.track ? t : { ...t, clips: t.clips.map((c) => (c === at.clip ? mark(c) : c)) })) };
  return setAspectBox(marked, clipId, aspect, clampBoxOnScreen(box));
}

/** 글자 하나를 한 줄 높이(그 글자 크기)만큼 위(-1) · 아래(1)로 (끝 글 도구의 위로 · 아래로 — 설계 TPL04 · TPLM03). moveTextTo와 같다: 옮긴 표시 · 화면 안에만 */
export function moveTextLine(s: ProjectSnapshot, clipId: string, dir: -1 | 1): OpResult {
  const at = locate(s, clipId); if (!at?.clip.box) return { ok: false, reason: 'not-found' };
  const step = lineHeightFrac(s.aspect, at.clip.textStyle?.size ?? REFLOW_DEFAULT_TEXT_SIZE);
  return moveTextTo(s, clipId, s.aspect, { ...at.clip.box, y: at.clip.box.y + dir * step });
}

/** 비율 바꾸기가 저절로 남긴 자리(autoBoxes 비율의 boxes)와 그 표시를 버린다 — 사람이 다른 비율에서 직접 둔 자리는 남는다 */
function dropAutoBoxes(c: Clip): Clip {
  const { autoBoxes: auto, boxes, ...rest } = c;
  const kept = Object.fromEntries(Object.entries(boxes ?? {}).filter(([a]) => !auto?.includes(a as MediaAspect)));
  return { ...rest, ...(Object.keys(kept).length ? { boxes: kept } : {}) };
}

/**
 * Fine-tune Position 프리셋(프로젝트 비율 · 안전영역 안 아홉 자리): 상자를 box로 놓고 옮긴 표시를 지운다. 비율 바꾸기가 저절로 남긴 자리도 버린다 —
 * 다른 비율에 다녀와도 옛 자리(안전영역 밖일 수 있다)로 돌아가지 않고 이 자리에서 다시 놓인다. 잠긴 것 · 글자가 아닌 것은 거절
 */
export function placeText(s: ProjectSnapshot, clipId: string, box: Box): OpResult {
  const at = locate(s, clipId); if (!at) return { ok: false, reason: 'not-found' };
  if (at.track.locked || at.clip.locked) return { ok: false, reason: 'locked' };
  if (at.clip.type !== 'text') return { ok: false, reason: 'out-of-range' };
  const { moved: _m, ...rest } = dropAutoBoxes(at.clip); void _m;
  const clip: Clip = { ...rest, box };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t !== at.track ? t : { ...t, clips: t.clips.map((c) => (c === at.clip ? clip : c)) })) } };
}

/**
 * "원래 자리로": 옮긴 표시와 비율마다 따로 둔 자리를 지우고 템플릿 자리(homeBox)로. 엔딩 카드의 주소 줄 · 엔딩 문구는 fitEndingLink가 줄 수 · 위치를 맞춘다.
 * 잠긴 것은 거절, 상자가 없는 것은 not-found
 */
export function resetTextPosition(s: ProjectSnapshot, clipId: string): OpResult {
  const at = locate(s, clipId); if (!at) return { ok: false, reason: 'not-found' };
  if (at.track.locked || at.clip.locked) return { ok: false, reason: 'locked' };
  const home = homeBox(s, at.track, at.clip); if (!home) return { ok: false, reason: 'not-found' };
  const { moved: _m, boxes: _b, autoBoxes: _a, ...rest } = at.clip; void _m; void _b; void _a;
  const clip: Clip = { ...rest, box: home };
  return { ok: true, snapshot: fitEndingLink({ ...s, tracks: s.tracks.map((t) => (t !== at.track ? t : { ...t, clips: t.clips.map((c) => (c === at.clip ? clip : c)) })) }) };
}

/**
 * 그 프레임에 보이는 글자 중 (x, y)(화면 0..1)에 있는 것 — 겹치면 위에 그려진 것(evaluate의 그리는 순서로 나중 것). 없으면 null.
 * aspect가 프로젝트 비율이 아니면 그 비율로 다시 놓은 자리에서 찾는다. ctx = 미리보기와 같은 것 (모델 정보 · 문구 · 원작자 줄)
 */
export function textClipAt(s: ProjectSnapshot, frame: number, x: number, y: number, aspect: MediaAspect = s.aspect, ctx: EvalContext = {}): string | null {
  const fs = evaluate(aspect === s.aspect ? s : reflowSnapshot(s, aspect), frame, ctx);
  const texts = fs?.overlays.filter((o) => o.kind === 'text' && o.box && o.text && o.opacity > 0) ?? [];
  for (let i = texts.length - 1; i >= 0; i--) {
    const b = texts[i]!.box!;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return texts[i]!.clipId;
  }
  return null;
}
