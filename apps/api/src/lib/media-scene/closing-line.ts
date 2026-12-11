// 엔딩 문구 (Quick "Closing line" · 브랜드의 끝맺는 말): 엔딩 카드의 행동 유도 줄(CTA_TRACK) 하나를 읽고 쓴다 — 엔딩 문구는 이 줄 하나뿐이다.
// 사람이 Quick에서 쓴 글이 이기고(브랜드를 입혀도 사람이 쓴 글은 그대로 — brand.ts), 비우면 작품 페이지 주소 줄로 돌아간다. 순수
import { ENDING_CONFIG } from '../media-direction-config';
import { CTA_TRACK, endingSpan, escapeRe, fitCodePoints, hasAddress, staleLinkIn, workAddressesIn } from './ending';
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
  if (!mine) return { ok: true, snapshot: s };
  return placeEndingLine(s, { binding: 'custom', content: v });
}

/** 엔딩에 끝 글 줄을 새로 둔다 (엔딩 구간 · 주소 줄 자리 · 둘째 줄 크기). 엔딩이 없으면 그대로, 잠근 줄은 거절 */
function placeEndingLine(s: ProjectSnapshot, text: { binding: 'custom' | 'work-link'; content: string }): OpResult {
  const span = endingSpan(s);
  if (!span) return { ok: true, snapshot: s };
  const st = SLOT_STYLE.sub;
  const bg = sortedScenes(s.scenes)[0]?.environment.background ?? 'studio_dark';
  const clip = createClip({
    id: uniqueId(s, 'text-cta'), type: 'text', ...span, box: linkBox(s.aspect, 'sub', textRulesOf(s)), text,
    textStyle: { size: st.size, weight: st.weight, color: textColorOn(bg), align: 'left' },
  });
  const own = s.tracks.find((t) => t.id === CTA_TRACK);
  if (own?.locked) return { ok: false, reason: 'locked' };
  const tracks = own ? s.tracks.map((t) => (t === own ? { ...t, clips: [...t.clips, clip] } : t)) : [...s.tracks, createTrack({ id: CTA_TRACK, type: 'text', name: 'Call to action', zIndex: 13, clips: [clip] })];
  return { ok: true, snapshot: fitEndingLink({ ...s, tracks }) };
}

/**
 * 끝 글 스위치 (템플릿 통합 C · 설계 TPL04 · TPL04b — Words 목록의 보통 글 항목 하나): 끄면 엔딩의 끝 글 줄을 뺀다 (미리보기에서 그 글자를 지운 것 · removeText와 같다 —
 * 쓴 글도 같이 사라지고 되돌리기로 돌아온다). 켜면 줄이 없을 때 작품 주소 줄을 둔다 (모델이 있을 때 — 공개하지 않은 작품은 보이지 않는다. 모델이 없으면 그대로 —
 * 칸에 쓰면 그 글로 생긴다). 이미 그 상태면 같은 스냅샷, 잠근 줄은 거절
 */
export function setEndingLineShown(s: ProjectSnapshot, on: boolean): OpResult {
  const found = endingLineClip(s);
  if (on) return found || !s.assets.some((a) => a.kind === 'model') ? { ok: true, snapshot: s } : placeEndingLine(s, { binding: 'work-link', content: '' });
  if (!found) return { ok: true, snapshot: s };
  if (found.track.locked || found.clip.locked) return { ok: false, reason: 'locked' };
  const r = removeClip(s, found.clip.id);
  return r.ok ? { ok: true, snapshot: fitEndingLink(r.snapshot) } : r;
}

/** 끝 글에 이 작품의 주소가 낱말로 들어 있다 ("Link added" — 단추가 넣었든 사람이 쳤든. 주소 뒤에 글자가 이어지면 다른 주소다) */
export const hasInstructionsLink = (s: ProjectSnapshot): boolean => !!s.work.link && hasAddress(endingLineOf(s), s.work.link);

/**
 * 글에서 Lefa 작품 주소(짧은 · 긴 주소 · extra)와 바로 앞의 라벨("Instructions:" · "설명서:" · "説明書:" — 낱말 하나 + 쌍점)을 빼고, 남은 구분자(·) · 빈칸을 정리한다.
 * 화면 언어를 바꾼 뒤에 빼도 라벨이 남지 않는다. 순수
 */
function withoutAddresses(text: string, extra: (string | null | undefined)[] = []): string {
  let out = text;
  for (const a of new Set([...workAddressesIn(text), ...extra.filter((x): x is string => !!x)])) out = out.replace(new RegExp(`(?:\\S+[:：]\\s*)?${escapeRe(a)}(?![A-Za-z0-9])`, 'g'), '');
  return out.replace(/\s*·\s*(?:·\s*)+/g, ' · ').replace(/^\s*·\s*/, '').replace(/\s*·\s*$/, '').replace(/\s+/g, ' ').trim();
}

/**
 * "Add my instructions link" (템플릿 통합 C · 설계 TPL04b): line(= "Instructions: <작품 주소>" — 화면 언어로 만든 글)을 끝 글에 넣는다. 쓴 글이 있으면 바꾸지 않고 그 뒤에 붙인다
 * (문장 끝 부호 뒤는 한 칸, 아니면 " · "). 주소는 작품 페이지 주소(work.link — 공개한 내 작품일 때만 서버가 넣는다. 새 칸 · 새 바인딩은 없다). 이미 들어 있으면 그대로.
 * 주소가 없으면(비공개 · 샘플 · 올린 모델 · 사진만) not-found, 붙이면 입력칸 위쪽 끝(lineInputMaxChars)을 넘어 주소가 잘리면 too-long (한도 lineMaxChars는 넘어도 된다 — 빨간 표시)
 */
export function addInstructionsLink(s: ProjectSnapshot, line: string): OpResult {
  if (!s.work.link) return { ok: false, reason: 'not-found' };
  if (hasInstructionsLink(s)) return { ok: true, snapshot: s };
  // 이 작품의 다른 꼴 주소(긴 주소) · 더는 열리지 않는 옛 주소는 빼고 넣는다 — 주소가 둘이 되지 않게
  const now = withoutAddresses(endingLineOf(s));
  const next = !now ? line : `${now}${/[.!?。！？:：]$/.test(now) ? ' ' : ' · '}${line}`;
  if (Array.from(next).length > ENDING_CONFIG.lineInputMaxChars) return { ok: false, reason: 'too-long' };
  const shown = setEndingLineShown(s, true);
  return shown.ok ? setEndingLine(shown.snapshot, next) : shown;
}

/**
 * "Remove the link": 끝 글에서 작품 주소(지금 주소 · 더는 열리지 않는 옛 주소 · 긴 주소)와 그 앞의 라벨을 뺀다 — 화면 언어가 달라도 ("설명서:"가 남지 않는다).
 * 남는 글이 없으면 비운다 (공개 작품은 주소 줄 "View on Lefa"로 돌아간다). 주소가 없으면 같은 스냅샷
 */
export function removeInstructionsLink(s: ProjectSnapshot): OpResult {
  const now = endingLineOf(s);
  if (!hasInstructionsLink(s) && !workAddressesIn(now).length) return { ok: true, snapshot: s };
  return setEndingLine(s, withoutAddresses(now, [s.work.link]));
}

/** 설명서 링크 단추의 상태: ready = 넣을 수 있다 · added = 들어 있다 · 아니면 못 넣는 까닭 (no-ending = 엔딩 카드 없음 · no-model = 3D 모델 없음(사진만) · sample · uploaded · private) */
export type InstructionsLinkState = 'ready' | 'added' | 'no-ending' | 'no-model' | 'sample' | 'uploaded' | 'private';
export function instructionsLinkState(s: ProjectSnapshot, model: { sample?: boolean; uploaded?: boolean } | null | undefined): InstructionsLinkState {
  if (!endingSpan(s)) return 'no-ending';
  if (s.work.link) return hasInstructionsLink(s) ? 'added' : 'ready';
  if (!model || !s.assets.some((a) => a.kind === 'model')) return 'no-model';
  return model.sample ? 'sample' : model.uploaded ? 'uploaded' : 'private';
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
  /** 끝 글 스위치 (TPL04b): 엔딩에 끝 글 줄이 있고 보일 것이 있다 (쓴 글 · 공개 주소 · 비공개 작품의 주소 자리). 올린 모델 · 샘플 · 사진만인데 쓴 글이 없으면 꺼짐 */
  on: boolean;
  /** 쓴 글의 Lefa 작품 주소가 더는 공개 작품을 열지 않는다 (공개를 내림 · 작품을 지움 — staleLinkIn) */
  staleLink: boolean;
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
  const fallback = s.work.link ? 'address' : hasModel && ownWork ? 'private' : 'none';
  return {
    ending, chars, max: ENDING_CONFIG.lineMaxChars, over: chars > ENDING_CONFIG.lineMaxChars, lines,
    zone: text.trim() ? { fits: !tooTall && !edges.length, edges, tooTall } : null,
    fallback, address: s.work.link ?? null,
    on: !!found && (!!text.trim() || fallback !== 'none'),
    staleLink: staleLinkIn(text, s.work.link),
  };
}
