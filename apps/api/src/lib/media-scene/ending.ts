// 엔딩 카드 (계획 3.5 · 문서 3장 "엔딩 2~3초 이상, CTA 한 개" · 5장 레시피의 마지막 컷): 작품 이름 · 만든 이 · 행동 유도 하나.
// 행동 유도는 작품 페이지 주소(work-link 바인딩 — 영상은 링크를 걸 수 없어 글자로)이고, 사람이 쓴 행동 유도("Where to get it" · 브랜드의 끝맺는 말)가
// 같은 때 보이면 주소 줄이 물러난다 — 한 화면에 행동 유도는 하나 (품질 점검 ending 규칙과 같은 판단). 순수 — 미리보기 · 내보내기 · 점검이 같이 쓴다
import { ENDING_CONFIG } from '../media-direction-config';
import { OUTRO_IDS } from '../media-outro-config';
import { SHORT_LINKS } from '../short-link-config';
import { secondsToFrames, sortedScenes, type ProjectSnapshot, type Track } from './schema';

/** 브랜드 손잡이(@이름) 글자 줄 — 행동 유도로 세지 않는다 (엔딩 문구는 CTA_TRACK의 한 줄뿐이고 손잡이는 이름표다) */
export const BRAND_HANDLE_TRACK = 'track-text-brand-handle';

/** 앞에서부터 코드포인트 max개까지 (이모지 · 일부 한자가 둘로 잘려 깨지지 않게) */
export const fitCodePoints = (v: string, max: number) => { const a = Array.from(v); return a.length <= max ? v : a.slice(0, max).join(''); };

/** 템플릿이 만든 엔딩의 행동 유도 트랙 (작품 페이지 주소 줄 또는 사람이 쓴 "Where to get it") */
export const CTA_TRACK = 'track-text-cta';

/** 행동을 부르는 글자 (엔딩의 CTA 개수 · 주소 줄이 물러날지): 주소 · @이름 · 흔한 동사 */
const CTA = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|pics|net|org|io|co|kr|jp)\b|@\w|\b(view|visit|follow|subscribe|shop|buy|order|download|watch|see more|learn more|check out|get it|link in bio)\b|보러|구독|팔로우|링크|구매|フォロー|リンク|チェック|購入)/i;
export const isCallToAction = (text: string) => CTA.test(text);

/**
 * 엔딩 행동 유도 줄이 보이는 때: 마지막 장면 안에서, 적어도 ENDING_CONFIG.minSeconds초 보이게 시작을 당긴다 (템플릿이 이 줄을 만들 때와 같은 규칙).
 * fadeInFrames = 0.3초 (장면의 1/3 안으로). 장면이 없으면 null
 */
export function endingSpan(s: Pick<ProjectSnapshot, 'scenes' | 'fps'>): { startFrame: number; durationFrames: number; fadeInFrames: number } | null {
  const last = sortedScenes(s.scenes).at(-1); if (!last) return null;
  const dur = last.durationFrames; const minText = secondsToFrames(ENDING_CONFIG.minSeconds, s.fps);
  const startFrame = last.startFrame + Math.min(Math.round(0.1 * dur), Math.max(0, dur - minText));
  const durationFrames = last.startFrame + dur - startFrame;
  return { startFrame, durationFrames, fadeInFrames: Math.min(secondsToFrames(0.3, s.fps), Math.floor(durationFrames / 3)) };
}

const OUTRO_TRACKS = new Set<string>(Object.values(OUTRO_IDS));
const yielded = new WeakMap<Track[], Set<string>>();
/**
 * 물러나는 주소 줄 (클립 id): 숨기지 않은 글자 트랙에서 같은 때 보이는 "직접 쓴 글"이 행동 유도이면 주소 줄은 보이지 않는다.
 * 사람이 쓴 말이 이긴다 — 템플릿의 "Where to get it" · 브랜드의 끝맺는 말 · 손잡이(@이름). 같은 tracks면 같은 결과 (기억한다)
 */
export function yieldedLinks(s: Pick<ProjectSnapshot, 'tracks'>): Set<string> {
  const hit = yielded.get(s.tracks); if (hit) return hit;
  const out = new Set<string>();
  // 브랜드 엔딩 크레딧 카드의 글(Designed by @핸들 · 링크 줄)은 따지지 않는다 — 카드의 @핸들은 이름표라 행동 유도가 아니고, 링크 줄은 늘 보인다
  const texts = s.tracks.filter((t) => t.type === 'text' && !t.hidden && !OUTRO_TRACKS.has(t.id)).flatMap((t) => t.clips);
  const links = texts.filter((c) => c.text?.binding === 'work-link');
  if (links.length) {
    // 행동 유도 줄(CTA_TRACK)에 사람이 쓴 문구는 정규식에 걸리지 않아도 행동 유도다 — "내 문구가 이긴다" (Quick의 Closing line)
    const mine = new Set(s.tracks.filter((t) => t.id === CTA_TRACK && !t.hidden).flatMap((t) => t.clips));
    const handle = new Set(s.tracks.filter((t) => t.id === BRAND_HANDLE_TRACK).flatMap((t) => t.clips));
    const ctas = texts.filter((c) => c.text?.binding === 'custom' && !!c.text.content.trim() && !handle.has(c) && (isCallToAction(c.text.content) || mine.has(c)));
    for (const l of links) if (ctas.some((c) => c.startFrame < l.startFrame + l.durationFrames && l.startFrame < c.startFrame + c.durationFrames)) out.add(l.id);
  }
  yielded.set(s.tracks, out);
  return out;
}

/** 정규식 안에 글을 그대로 넣을 때 */
export const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lefa 작품 주소 꼴: 짧은 주소 <호스트>/r/<slug>(slug 글자 · 길이는 SHORT_LINKS) · 긴 주소 <호스트>/projects/<uuid>. 뒤에 글자 · 숫자가 이어지면 주소가 아니다 */
const WORK_ADDRESS = new RegExp(`(?:https?://)?[A-Za-z0-9.-]+(?::\\d+)?/(?:r/[${SHORT_LINKS.alphabet}]{${SHORT_LINKS.length},${SHORT_LINKS.longLength}}|projects/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![A-Za-z0-9])`, 'g');
/** 글 안의 Lefa 작품 주소들 (짧은 · 긴 주소, 쓴 그대로) */
export const workAddressesIn = (text: string): string[] => text.match(WORK_ADDRESS) ?? [];
/** 글에 이 주소가 낱말로 들어 있다 (주소 뒤에 글자 · 숫자가 이어지면 다른 주소 — "…/r/abc1234"는 "…/r/abc123"이 아니다) */
export const hasAddress = (text: string, address: string): boolean => new RegExp(`${escapeRe(address)}(?![A-Za-z0-9])`).test(text);
/**
 * 끝 글의 주소가 더는 공개 작품을 열지 않는다 (공개를 내림 · 작품을 지움 · 다른 작품의 옛 주소): 글에 Lefa 작품 주소가 있는데 work.link(지금 공개한 이 작품의 주소)가 없거나
 * 그 주소가 아니다. 영상에 "Page not found" 링크가 박히지 않게 끝 글 칸 · 내보내기 점검이 알린다 (막지 않는다). 순수
 */
export function staleLinkIn(text: string, link: string | null | undefined): boolean {
  return workAddressesIn(text).some((a) => a.replace(/^https?:\/\//, '') !== link);
}

/**
 * 작품 페이지 주소를 넣거나(공개한 작품이 있을 때 — 서버가 불러올 때) 뺀다(null — 저장할 때 · 공개하지 않은 작품).
 * 바뀌는 것이 없으면 같은 객체 — 주소가 없는 예전 스냅샷은 그대로다
 */
export function withWorkLink<S extends Pick<ProjectSnapshot, 'work'>>(s: S, link: string | null): S {
  if (link) return s.work.link === link ? s : { ...s, work: { ...s.work, link } };
  if (!('link' in s.work)) return s;
  const { link: _gone, ...work } = s.work; void _gone;
  return { ...s, work };
}

/**
 * 글자가 있는 장면(info)을 적어도 infoMin 프레임까지 늘린다 (점검의 rhythm "글자가 있는 장면은 2초 이상" — 10초 같은 짧은 영상에서 제목 장면이 1초가 되지 않게).
 * 빌리는 곳: 자기 바닥(글자 장면 infoMin · 다른 장면 min · 마지막 장면은 지금 길이와 lastMin 중 짧은 것)보다 가장 많이 남는 장면에서 한 프레임씩. 합은 그대로,
 * 빌릴 곳이 없으면 거기서 멈춘다. 모든 글자 장면이 이미 길면 같은 배열 (20 · 30초 영상은 그대로)
 */
export function protectInfo(frames: number[], info: readonly boolean[], min: number, infoMin: number, lastMin: number): number[] {
  const floor = frames.map((f, i) => Math.max(info[i] ? infoMin : min, i === frames.length - 1 ? Math.min(f, lastMin) : 0));
  if (frames.every((f, i) => !info[i] || f >= infoMin)) return frames;
  const out = [...frames];
  for (let i = 0; i < out.length; i++) while (info[i] && out[i]! < infoMin) {
    let j = -1;
    for (let k = 0; k < out.length; k++) if (k !== i && out[k]! > floor[k]! && (j < 0 || out[k]! - floor[k]! > out[j]! - floor[j]!)) j = k;
    if (j < 0) return out;
    out[j]!--; out[i]!++;
  }
  return out;
}

/**
 * 글자 없는 장면(마지막 장면 빼고)을 max 프레임까지로 줄이고 남는 시간을 글자 장면에 준다 (점검 rhythm "글자 없는 장면은 4초 이하" — 긴 영상에서 템플릿 비율대로
 * 늘이면 디테일 · 조립 컷이 5~7초가 된다). 한 프레임씩 가장 짧은 글자 장면에. 글자 장면이 없으면 그대로. 합은 그대로, 바뀐 것이 없으면 같은 배열
 */
export function capMood(frames: number[], info: readonly boolean[], max: number): number[] {
  const last = frames.length - 1;
  const takers = frames.map((_, i) => i).filter((i) => info[i]);
  if (!takers.length || frames.every((f, i) => info[i] || i === last || f <= max)) return frames;
  const out = [...frames];
  for (let i = 0; i < last; i++) while (!info[i] && out[i]! > max) {
    const j = takers.reduce((a, b) => (out[b]! < out[a]! ? b : a));
    out[i]!--; out[j]!++;
  }
  return out;
}

/**
 * 장면 길이(프레임) 목록에서 마지막 장면을 want 프레임까지 늘린다 — 다른 장면 중 가장 긴 것에서 한 프레임씩, 장면 최소 길이(min)는 지킨다.
 * 합은 그대로. 이미 길면 그대로 (같은 배열)
 */
export function protectLast(frames: number[], min: number, want: number): number[] {
  if (frames.length < 2 || frames.at(-1)! >= want) return frames;
  const out = [...frames]; const last = out.length - 1;
  while (out[last]! < want) {
    let j = -1;
    for (let i = 0; i < last; i++) if (out[i]! > min && (j < 0 || out[i]! > out[j]!)) j = i;
    if (j < 0) break;
    out[j]!--; out[last]!++;
  }
  return out;
}
