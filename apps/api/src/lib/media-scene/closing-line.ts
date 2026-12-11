// 엔딩 문구 (Quick "Closing line" · 브랜드의 끝맺는 말): 엔딩 카드의 행동 유도 줄(CTA_TRACK) 하나를 읽고 쓴다 — 엔딩 문구는 이 줄 하나뿐이다.
// 사람이 Quick에서 쓴 글이 이기고(브랜드를 입혀도 사람이 쓴 글은 그대로 — brand.ts), 비우면 작품 페이지 주소 줄로 돌아간다. 순수
import { ENDING_CONFIG } from '../media-direction-config';
import { CTA_TRACK, endingSpan, fitCodePoints } from './ending';
import { createClip, createTrack, removeClip, uniqueId, type OpResult } from './ops';
import { sortedScenes, type Clip, type ProjectSnapshot, type Track } from './schema';
import { safeZoneEdges, type SafeEdge } from './text';
import { SLOT_STYLE, fitEndingLink, linkBox, linkNeededLines, textColorOn, textRulesOf } from './templates';

/** 엔딩(마지막 장면)에서 보이는 행동 유도 줄과 그 클립 */
export function endingLineClip(s: ProjectSnapshot): { track: Track; clip: Clip } | null {
  const last = sortedScenes(s.scenes).at(-1); const track = s.tracks.find((t) => t.id === CTA_TRACK);
  const clip = last && track?.clips.find((c) => c.text && c.startFrame < last.startFrame + last.durationFrames && c.startFrame + c.durationFrames > last.startFrame);
  return track && clip ? { track, clip } : null;
}
/** 지금 영상의 엔딩 문구 (직접 쓴 글 · 브랜드가 채운 글). 주소 줄이거나 없으면 빈 글 */
export const endingLineOf = (s: ProjectSnapshot): string => { const c = endingLineClip(s)?.clip; return c?.text?.binding === 'custom' ? c.text.content : ''; };

/**
 * 엔딩 문구 쓰기. 직접 쓴 글은 정규식(행동 유도 말)에 걸리지 않아도 이긴다 — 같은 줄의 주소 줄을 대신한다 (한 화면에 행동 유도는 하나).
 * 비우면 모델이 있는 프로젝트는 작품 페이지 주소 줄(공개한 작품일 때만 보인다), 없으면 그 줄을 뺀다. 줄이 없던 프로젝트도 쓰면 엔딩에 만든다. 잠근 줄은 거절.
 * 글자 수는 코드포인트로 센다 (이모지 하나가 둘로 잘리지 않게). 한도(ENDING_CONFIG.lineMaxChars)를 넘어도 쓴 글은 지우지 않는다 — 입력칸의 위쪽 끝(lineInputMaxChars)까지 받고
 * 넘친 만큼은 closingLineState가 알린다 (설계 ED20 "Error · over the limit": 쓴 것은 그대로, 내보내기는 줄일 때까지 막힌다)
 */
export function setEndingLine(s: ProjectSnapshot, text: string): OpResult {
  const v = fitCodePoints(text.replace(/\s+/g, ' ').trimStart(), ENDING_CONFIG.lineInputMaxChars);
  const found = endingLineClip(s); const mine = !!v.trim();
  if (found) {
    const { track, clip } = found;
    if (track.locked || clip.locked) return { ok: false, reason: 'locked' };
    const toLink = !mine && s.assets.some((a) => a.kind === 'model');
    if (!mine && !toLink) { const r = removeClip(s, clip.id); return r.ok ? { ok: true, snapshot: fitEndingLink(r.snapshot) } : r; }
    const next = mine ? { binding: 'custom' as const, content: v } : { binding: 'work-link' as const, content: '' };
    if (clip.text?.binding === next.binding && clip.text.content === next.content) return { ok: true, snapshot: s };
    return { ok: true, snapshot: fitEndingLink({ ...s, tracks: s.tracks.map((t) => (t !== track ? t : { ...t, clips: t.clips.map((c) => (c === clip ? { ...c, text: next } : c)) })) }) };
  }
  const span = endingSpan(s);
  if (!mine || !span) return { ok: true, snapshot: s };
  const st = SLOT_STYLE.sub;
  const bg = sortedScenes(s.scenes)[0]?.environment.background ?? 'studio_dark';
  const clip = createClip({
    id: uniqueId(s, 'text-cta'), type: 'text', ...span, box: linkBox(s.aspect, 'sub', textRulesOf(s)), text: { binding: 'custom', content: v },
    textStyle: { size: st.size, weight: st.weight, color: textColorOn(bg), align: 'left' },
  });
  const own = s.tracks.find((t) => t.id === CTA_TRACK);
  if (own?.locked) return { ok: false, reason: 'locked' };
  const tracks = own ? s.tracks.map((t) => (t === own ? { ...t, clips: [...t.clips, clip] } : t)) : [...s.tracks, createTrack({ id: CTA_TRACK, type: 'text', name: 'Call to action', zIndex: 13, clips: [clip] })];
  return { ok: true, snapshot: fitEndingLink({ ...s, tracks }) };
}

/** 엔딩 문구 칸의 상태 (설계 ED20): 글자 수 · 한도 · 줄 수 · 안전영역 · 비웠을 때 보이는 것. 타이핑할 때마다 같은 스냅샷에서 다시 구한다. 순수 */
export type ClosingLineState = {
  /** 문구를 놓을 엔딩 카드(마지막 장면)가 있다 */
  ending: boolean;
  /** 쓴 글자 수(코드포인트) · 한도 · 넘쳤다 */
  chars: number; max: number; over: boolean;
  /** 쓴 글이 안전영역 폭에서 나뉘는 줄 수 (쓴 글이 없으면 0) */
  lines: number;
  /** 안전영역 점검 (쓴 글이 있을 때만): fits = 줄이 상자에 들고 상자가 안전영역 안, edges = 넘는 쪽, tooTall = 줄이 ENDING_CONFIG.linkLines를 넘는다 */
  zone: { fits: boolean; edges: SafeEdge[]; tooTall: boolean } | null;
  /** 비웠을 때 엔딩에 보이는 것: 'address' = 공개한 작품의 주소 · 'private' = 모델은 있는데 공개하지 않은 작품(주소를 보이지 않는다) · 'none' = 모델이 없거나 공개할 수 있는 작품이 아니다(샘플 · 올린 파일) */
  fallback: 'address' | 'private' | 'none';
  /** fallback이 'address'일 때 그 주소 */
  address: string | null;
};
/** ownWork = 프로젝트의 모델이 이 사람의 작품 버전이다 (샘플 · 올린 파일의 숨은 작품은 아니다 — 공개할 수 있는 작품이 없으니 "비공개"가 아니다). 기본 true */
export function closingLineState(s: ProjectSnapshot, ownWork = true): ClosingLineState {
  const ending = !!endingSpan(s);
  const found = endingLineClip(s); const text = endingLineOf(s);
  const chars = Array.from(text).length;
  const style = found?.clip.textStyle ?? SLOT_STYLE.sub;
  const lines = text.trim() ? linkNeededLines(s.aspect, text.trim(), style) : 0;
  const tooTall = lines > ENDING_CONFIG.linkLines;
  const edges = found?.clip.box ? safeZoneEdges(s.aspect, found.clip.box) : [];
  const hasModel = s.assets.some((a) => a.kind === 'model');
  return {
    ending, chars, max: ENDING_CONFIG.lineMaxChars, over: chars > ENDING_CONFIG.lineMaxChars, lines,
    zone: text.trim() ? { fits: !tooTall && !edges.length, edges, tooTall } : null,
    fallback: s.work.link ? 'address' : hasModel && ownWork ? 'private' : 'none',
    address: s.work.link ?? null,
  };
}
