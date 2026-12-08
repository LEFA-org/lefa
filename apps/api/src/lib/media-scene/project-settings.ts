// 프로젝트 전체 값과 장면별 값 (편집기 D5 ED05 · ED08 — 아무것도 고르지 않았을 때의 Project 패널, "All scenes" · "3 scenes differ").
// 새 필드 없이 장면에서 읽는다: 배경은 장면마다 있고(environment.background), 프로젝트 배경 = 모든 장면이 같은 값일 때 그 값.
// 순수 ops — ops.ts처럼 새 스냅샷을 돌려준다. 편집기는 결과를 history.commit 한 번으로 넣는다 (되돌리기 한 단계)
import { STYLE_SLUGS, type StyleSlug } from '../media-direction-config';
import type { OpResult } from './ops';
import { sortedScenes, type MediaAspect, type MediaBackground, type ProjectSnapshot } from './schema';
import { readableOn } from './templates';

const bgAt = (s: Pick<ProjectSnapshot, 'scenes'>, frame: number): MediaBackground | null => {
  const list = sortedScenes(s.scenes);
  return (list.find((sc) => frame < sc.startFrame + sc.durationFrames) ?? list.at(-1))?.environment.background ?? null;
};
/** 템플릿 글자색(흰색 · 검정)을 그 글자가 시작하는 장면의 배경에 맞춘다 — 사람이 고른 다른 색은 그대로 (템플릿 바꾸기 · 스타일과 같은 규칙) */
function readableTexts(s: ProjectSnapshot): ProjectSnapshot {
  let changed = false;
  const tracks = s.tracks.map((t) => {
    if (t.type !== 'text') return t;
    const clips = t.clips.map((c) => { const bg = bgAt(s, c.startFrame); const x = bg ? readableOn(c, bg) : c; if (x !== c) changed = true; return x; });
    return clips.every((c, i) => c === t.clips[i]) ? t : { ...t, clips };
  });
  return changed ? { ...s, tracks } : s;
}

/** 모든 장면의 배경 (장면마다 따로 둔 것도 덮는다 — "All scenes"). 템플릿 글자색은 배경에 맞춘다 */
export function setProjectBackground(s: ProjectSnapshot, bg: MediaBackground): OpResult {
  if (s.scenes.every((sc) => sc.environment.background === bg)) return { ok: true, snapshot: s };
  return { ok: true, snapshot: readableTexts({ ...s, scenes: s.scenes.map((sc) => ({ ...sc, environment: { ...sc.environment, background: bg } })) }) };
}

/** 장면 하나의 배경 ("This scene"). 그 장면에서 시작하는 템플릿 글자색을 맞춘다 */
export function setSceneBackground(s: ProjectSnapshot, sceneId: string, bg: MediaBackground): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId);
  if (!sc) return { ok: false, reason: 'not-found' };
  if (sc.environment.background === bg) return { ok: true, snapshot: s };
  return { ok: true, snapshot: readableTexts({ ...s, scenes: s.scenes.map((x) => (x === sc ? { ...x, environment: { ...x.environment, background: bg } } : x)) }) };
}

export type BackgroundScope = {
  /** 모든 장면이 같은 배경이면 그 값 ("All scenes"), 다르면 null */
  project: MediaBackground | null;
  /** 가장 많은 장면이 쓰는 배경 (같으면 앞 장면 것) — 장면이 없으면 null. 다를 때 "3 scenes differ"의 기준 */
  base: MediaBackground | null;
  /** base와 다른 배경을 쓰는 장면 (장면 순서) */
  overrides: string[];
};
export function backgroundScope(s: Pick<ProjectSnapshot, 'scenes'>): BackgroundScope {
  const list = sortedScenes(s.scenes);
  const count = new Map<MediaBackground, number>();
  for (const sc of list) count.set(sc.environment.background, (count.get(sc.environment.background) ?? 0) + 1);
  let base: MediaBackground | null = null;
  for (const sc of list) { const b = sc.environment.background; if (base === null || count.get(b)! > count.get(base)!) base = b; }
  const overrides = list.filter((sc) => sc.environment.background !== base).map((sc) => sc.id);
  return { project: base !== null && !overrides.length ? base : null, base, overrides };
}

export type ProjectDefaults = {
  aspect: MediaAspect;
  /** 전체 길이 (초, 소수 한 자리) · 프레임 */
  seconds: number; durationFrames: number; fps: number;
  background: BackgroundScope;
  /** 고른 스타일 (없으면 null — 템플릿 모습) */
  style: StyleSlug | null;
  /** 첫 음원 클립 (음원 트랙의 첫 클립). 없으면 null — "Add music" */
  music: { clipId: string; trackId: string; assetId: string; gain: number; muted: boolean } | null;
  templateSlug: string | null;
};
/** 아무것도 고르지 않았을 때 Project 패널이 보이는 값 (ED05). 바꾸는 op는 보고서 · ./index 주석에 */
export function projectDefaults(s: ProjectSnapshot): ProjectDefaults {
  const style = s.direction?.style;
  const t = s.tracks.find((x) => x.type === 'audio' && x.clips.some((c) => c.assetId));
  const c = t?.clips.find((x) => x.assetId);
  return {
    aspect: s.aspect, seconds: Math.round((s.durationFrames / s.fps) * 10) / 10, durationFrames: s.durationFrames, fps: s.fps,
    background: backgroundScope(s),
    style: style && (STYLE_SLUGS as readonly string[]).includes(style) ? style : null,
    music: t && c ? { clipId: c.id, trackId: t.id, assetId: c.assetId!, gain: c.audioGain, muted: c.muted } : null,
    templateSlug: s.templateSlug,
  };
}
