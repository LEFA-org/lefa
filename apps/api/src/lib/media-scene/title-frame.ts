// 편집기가 처음 보여 줄 프레임 (D5 ED01 "title in view"): 작품 이름 글자가 다 보이는 첫 프레임. 없으면 0.
// 이름 글자 클립마다 들어오는 페이드가 끝나는 프레임을 후보로, evaluate()로 그 프레임에 글자가 실제로 다 보이는지 확인한다 (숨긴 트랙 · 빈 이름은 빠진다)
import { evaluate } from './evaluate';
import type { ProjectSnapshot } from './schema';

export function titleFrameOf(snapshot: ProjectSnapshot): number {
  const candidates = snapshot.tracks
    .filter((t) => t.type === 'text' && !t.hidden)
    .flatMap((t) => t.clips.filter((c) => c.text?.binding === 'title' && c.opacity > 0).map((c) => ({ c, f: c.startFrame + Math.min(c.fadeInFrames, Math.max(0, c.durationFrames - 1)) })))
    .sort((a, b) => a.f - b.f);
  for (const { c, f } of candidates) {
    if (f < 0 || f >= snapshot.durationFrames) continue;
    const ov = evaluate(snapshot, f)?.overlays.find((o) => o.clipId === c.id);
    if (ov && ov.opacity >= c.opacity) return f;
  }
  return 0;
}
