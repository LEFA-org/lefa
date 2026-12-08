// 미리보기가 처음 여는 프레임 · 썸네일 프레임 (편집기 D5 — 템플릿 모드는 프레임 0이 아니라 제목이 다 보이는 프레임에서 연다). 순수
import { sortedScenes, type ProjectSnapshot } from './schema';
import { resolveText } from './text';

/**
 * 제목 프레임: 처음 보이는 작품 이름 글자(숨긴 줄 · 데이터가 없어 숨는 것은 빼고, 시작이 가장 이른 것)가 다 나타난 첫 프레임
 * (= 시작 + fadeInFrames — evaluate의 페이드가 1이 되는 프레임). 그 글자가 시작하는 장면 · 그 글자 · 영상 끝 안으로. 제목이 없으면 0
 */
export function titleFrameOf(s: ProjectSnapshot): number {
  let best: { start: number; frame: number } | null = null;
  for (const t of s.tracks) {
    if (t.type !== 'text' || t.hidden) continue;
    for (const c of t.clips) {
      if (c.text?.binding !== 'title' || c.durationFrames <= 0 || resolveText(c.text, s.work) === null) continue;
      if (best && c.startFrame >= best.start) continue;
      const sc = sortedScenes(s.scenes).find((x) => c.startFrame >= x.startFrame && c.startFrame < x.startFrame + x.durationFrames);
      const end = Math.min(c.startFrame + c.durationFrames, sc ? sc.startFrame + sc.durationFrames : Infinity, s.durationFrames) - 1;
      best = { start: c.startFrame, frame: Math.max(0, Math.min(end, c.startFrame + Math.max(0, c.fadeInFrames))) };
    }
  }
  return best?.frame ?? 0;
}

/** 장면 썸네일 프레임: 장면 가운데 (전역). 장면이 없으면 null */
export function sceneThumbFrame(s: Pick<ProjectSnapshot, 'scenes'>, sceneId: string): number | null {
  const sc = s.scenes.find((x) => x.id === sceneId);
  return sc ? sc.startFrame + Math.floor((sc.durationFrames - 1) / 2) : null;
}
