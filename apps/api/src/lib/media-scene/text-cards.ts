// 글자 카드 (슬라이스 C — FT-C05 · C06): 연결 글자(작품 이름 · 제작자 · 부품 수 · 작품 주소) 1~3줄을 재생 헤드에 한 번에 넣는다.
// 넣은 뒤에는 평범한 글자 클립이라 하나씩 고치고 지울 수 있고, 연결 글자라서 작품이 바뀌면 영상도 따라 바뀐다. 한 스냅샷 = 되돌리기 한 단계.
// 값이 없는 줄(예: 비공개 작품의 작품 주소)은 그 줄만 빼고 넣는다 — dropped가 무엇을 뺐는지 알려 준다. 줄이 하나도 남지 않으면 넣지 않는다
import { TEXT_ANIM_CONFIG, TEXT_CARD_LIMITS, TEXT_CARDS, type TextCardId, type TextCardLine } from '../media-text-style-config';
import { TEXT_EDIT_CONFIG } from '../media-editor-text-config';
import { MEDIA_CONFIG } from '../media-config';
import { createClip, uniqueId, type OpError } from './ops';
import { secondsToFrames, type Box, type Clip, type ProjectSnapshot, type TextBinding, type TextStyle } from './schema';
import { availableBindings, defaultFormat, resolveText, safeZoneRect } from './text';
import { addClipToFreeTrack, clampBoxOnScreen, lineHeightFrac, spanAt, textLinesNeeded } from './text-edit';
import { applyLook } from './text-look';

export type CardLineBinding = TextCardLine['binding'];
export type CardResult =
  | { ok: true; snapshot: ProjectSnapshot; clipIds: string[]; trackIds: string[]; dropped: CardLineBinding[] }
  | { ok: false; reason: 'empty' | 'full' | OpError; dropped: CardLineBinding[] };

/** 카드에 넣을 수 있는 줄 (작품에 값이 있는 것) · 못 넣는 줄. 카드 고르는 화면이 "값이 없어요"를 미리 보여 줄 때도 쓴다 */
export function cardLines(s: Pick<ProjectSnapshot, 'work'>, id: TextCardId): { use: readonly TextCardLine[]; dropped: CardLineBinding[] } {
  const has = availableBindings(s.work);
  const use = TEXT_CARDS[id].lines.filter((l) => has[l.binding]);
  return { use, dropped: TEXT_CARDS[id].lines.filter((l) => !has[l.binding]).map((l) => l.binding) };
}

/** 줄 수: 카드 줄의 글자가 상자 폭에 들어가려면 몇 줄인가 (Look의 배경 상자 안쪽 여백까지 — text-edit textLinesNeeded) */
function linesNeeded(s: ProjectSnapshot, line: TextCardLine, widthFrac: number): number {
  const text = resolveText({ binding: line.binding, content: '' }, s.work, { assembled: null }, defaultFormat) ?? '';
  return textLinesNeeded(s.aspect, text, widthFrac, applyLook({ size: line.size, weight: line.weight, color: '#ffffff', align: 'left' }, line.look));
}

/**
 * 카드를 재생 헤드(frame)에 넣는다. 줄은 위에서 아래로 쌓고 카드의 anchor 자리 기준: 아래(bottom-*)는 안전영역 아래 끝에 맞춰 위로 쌓고, 가운데는 안전영역 가운데.
 * 줄마다 Look(Looks 칩과 같은 것)과 들어오는 움직임, 시작은 stagger만큼씩 늦춘다. 색: Look이 정하지 않으면 o.color (배경에 맞춘 글자 색)
 */
export function addTextCard(s: ProjectSnapshot, id: TextCardId, frame: number, o: { color?: string } = {}): CardResult {
  const spec = TEXT_CARDS[id]; const { use, dropped } = cardLines(s, id);
  if (!use.length) return { ok: false, reason: 'empty', dropped };
  const z = safeZoneRect(s.aspect); const [pw, ph] = MEDIA_CONFIG.image.size[s.aspect];
  const w = z.w * TEXT_EDIT_CONFIG.boxWidth; const x = spec.align === 'center' ? z.x + (z.w - w) / 2 : z.x;
  const rows = use.map((l) => ({ l, n: linesNeeded(s, l, w) }));
  const heights = rows.map(({ l, n }) => lineHeightFrac(s.aspect, l.size) * n);
  const gap = (l: TextCardLine) => (spec.gapEm * l.size * (Math.min(pw, ph) / 1080)) / ph;
  const total = heights.reduce((a, b) => a + b, 0) + rows.slice(0, -1).reduce((a, { l }) => a + gap(l), 0);
  let y = spec.anchor === 'middle-center' ? z.y + (z.h - total) / 2 : z.y + z.h - total;
  let snap = s; const clipIds: string[] = []; const trackIds: string[] = [];
  for (const [i, { l }] of rows.entries()) {
    const box: Box = clampBoxOnScreen({ x, y, w, h: heights[i]! }); y += heights[i]! + gap(l);
    const base: TextStyle = { size: l.size, weight: l.weight, color: o.color ?? '#ffffff', align: spec.align };
    const span = spanAt(snap, frame + Math.round(spec.stagger * i * s.fps), l.seconds);
    const frames = Math.min(Math.max(1, secondsToFrames(TEXT_ANIM_CONFIG.defaultSeconds, s.fps)), Math.max(1, Math.floor(span.durationFrames * TEXT_ANIM_CONFIG.maxShare)));
    const fadeOut = Math.min(secondsToFrames(TEXT_ANIM_CONFIG.cardFadeOutSeconds, s.fps), Math.floor(span.durationFrames * TEXT_ANIM_CONFIG.maxShare));
    const fade = l.anim.preset === 'fade';
    const clip: Clip = createClip({
      id: uniqueId(snap, 'text'), type: 'text', ...span, box, text: { binding: l.binding as TextBinding, content: '' }, textStyle: applyLook(base, l.look),
      fadeInFrames: fade ? frames : 0, fadeOutFrames: fadeOut,
      ...(fade ? {} : { textAnim: { in: { preset: l.anim.preset, frames, ...(l.anim.dir ? { dir: l.anim.dir } : {}) } } }),
    });
    const r = addClipToFreeTrack(snap, clip);
    if (!r.ok || !r.clipId || !r.trackId) return { ok: false, reason: r.ok ? 'not-found' : r.reason, dropped };
    snap = r.snapshot; clipIds.push(r.clipId); trackIds.push(r.trackId);
  }
  // 글자 줄(트랙)이 너무 많아지면 거절 (카드를 되풀이해 넣어도 끝없이 늘지 않게)
  if (snap.tracks.filter((t) => t.type === 'text').length > Math.max(TEXT_CARD_LIMITS.maxTextTracks, s.tracks.filter((t) => t.type === 'text').length)) return { ok: false, reason: 'full', dropped };
  return { ok: true, snapshot: snap, clipIds, trackIds, dropped };
}

/** 쓰는 곳이 "그 줄은 왜 없나"를 말할 때: 값이 없는 연결 글자 이름 (번역 키는 웹의 BINDING_LABEL) */
export const missingLines = (s: Pick<ProjectSnapshot, 'work'>, id: TextCardId): CardLineBinding[] => cardLines(s, id).dropped;
