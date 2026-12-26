// 작품 정보 글자(제목 · 만든 이 · 부품 수 · 크기 · 주소 줄)가 마지막 장면보다 먼저 시작해 있으면 마지막 장면으로 다시 놓는다 (2026-12-26 주인: "글자는 영상 마지막에").
// 장면 길이가 달라진 뒤(엔진이 바뀐 다음의 템플릿 다시 만들기 등) 옛 시간에 남은 글자가 조립 중간에 뜨던 것. 잠근 글자 · 사람이 쓴 자막은 그대로. 순수 · 결정적.
import { ENDING_CONFIG } from '../media-direction-config';
import { CTA_TRACK } from './ending';
import { createTrack, uniqueId } from './ops';
import { secondsToFrames, sortedScenes, type Clip, type ProjectSnapshot, type Track } from './schema';
import { fitsOnTrack } from './text-edit';

/** 마지막 장면 안에서 글자가 시작하는 자리 (장면 길이의 비율 — 템플릿과 같은 값) */
const FROM: Readonly<Record<string, number>> = { title: 0.15, creator: 0.25, 'part-count': 0.35, dimensions: 0.15, 'work-link': 0.1, custom: 0.1 };

export function anchorEndingTexts(s: ProjectSnapshot): ProjectSnapshot {
  const last = sortedScenes(s.scenes).at(-1); if (!last) return s;
  const end = last.startFrame + last.durationFrames; const dur = last.durationFrames;
  const info = (t: Track, c: Clip) => !!c.text && (c.text.binding === 'custom' ? t.id === CTA_TRACK : c.text.binding in FROM);
  const stale = (t: Track, c: Clip) => t.type === 'text' && !t.locked && !c.locked && info(t, c) && c.startFrame < last.startFrame;
  const moving = s.tracks.flatMap((t) => t.clips.filter((c) => stale(t, c)).map((c) => ({ t, c })));
  if (!moving.length) return s;
  const gone = new Set(moving.map((m) => m.c.id));
  // 이미 마지막 장면에 같은 정보가 있으면 옛것은 지운다 (두 번 보이지 않게)
  const have = new Set(s.tracks.flatMap((t) => (t.type === 'text' ? t.clips.filter((c) => !gone.has(c.id) && c.startFrame >= last.startFrame && info(t, c)).map((c) => c.text!.binding) : [])));
  let tracks: Track[] = s.tracks.map((t) => (t.clips.some((c) => gone.has(c.id)) ? { ...t, clips: t.clips.filter((c) => !gone.has(c.id)) } : t));
  for (const { t, c } of moving) {
    const binding = c.text!.binding; if (have.has(binding)) continue;
    have.add(binding);
    const start = last.startFrame + Math.min(Math.round(FROM[binding]! * dur), Math.max(0, dur - secondsToFrames(ENDING_CONFIG.minSeconds, s.fps)));
    const d = end - start;
    const clip: Clip = { ...c, startFrame: start, durationFrames: d, outFrame: c.inFrame + d, fadeInFrames: Math.min(c.fadeInFrames, Math.floor(d / 3)), fadeOutFrames: Math.min(c.fadeOutFrames, d) };
    const own = tracks.find((x) => x.id === t.id)!;
    let to = fitsOnTrack(own, start, d) ? own : tracks.find((x) => x.type === 'text' && !x.locked && x.id !== CTA_TRACK && !x.hidden === !own.hidden && fitsOnTrack(x, start, d));
    if (!to) { to = createTrack({ id: uniqueId({ ...s, tracks }, 'track-text'), type: 'text', name: own.name, zIndex: own.zIndex, hidden: own.hidden }); tracks = [...tracks, to]; }
    const target = to;
    tracks = tracks.map((x) => (x === target ? { ...x, clips: [...x.clips, clip].sort((a, b) => a.startFrame - b.startFrame) } : x));
  }
  return { ...s, tracks };
}
