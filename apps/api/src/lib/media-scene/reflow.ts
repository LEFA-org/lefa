// 비율 바꾸기 · 다른 비율로 내보내기의 글자 자리 (ML-023 · ML-110): 글자 상자를 새 비율의 안전영역 안으로 다시 놓는다. 순수 · 결정적.
// Quick Create의 비율 바꾸기(setAspect)와 내보내기(export-run · 내보내기 점검)가 이 함수 하나를 쓴다 — 미리보기와 결과가 같은 자리.
// 규칙: 가로는 안전영역 안의 같은 비율 자리 · 같은 비율 폭. 세로는 가까운 쪽 가장자리(위 · 아래 · 가운데)에서 같은 비율 거리.
// 높이는 줄 수 × 새 비율의 줄 높이 (글자 크기는 짧은 변 기준이라 비율마다 화면 비율이 다르다). 같이 보이던 글자의 위아래 순서는 지키고 겹치지 않게 —
// 다 들어가지 않으면 안전영역 안에 두는 것이 먼저다 (글자가 안전영역 밖으로 나가는 일은 없다)
import { safeZoneRect } from './text';
import { boxLines, lineHeightFrac } from './text-edit';
import type { Box, Clip, MediaAspect, ProjectSnapshot } from './schema';

/** textStyle이 없을 때 그리는 크기 (scene-render와 같은 값) */
export const REFLOW_DEFAULT_TEXT_SIZE = 48;
const e = 1e-6;

/** 글자가 아닌 상자(그림 · 도형): 옛 안전영역 안의 같은 비율 자리 · 크기 */
export function mapBox(box: Box, from: MediaAspect, to: MediaAspect): Box {
  if (from === to) return box;
  const a = safeZoneRect(from), b = safeZoneRect(to);
  return { x: b.x + ((box.x - a.x) / a.w) * b.w, y: b.y + ((box.y - a.y) / a.h) * b.h, w: (box.w / a.w) * b.w, h: (box.h / a.h) * b.h };
}

export type ReflowItem = { id: string; box: Box; size: number; startFrame: number; durationFrames: number };

/** 글자 상자 하나의 새 자리 (순서 맞추기 전) — 늘 새 안전영역 안 */
export function reflowTextBox(box: Box, size: number, from: MediaAspect, to: MediaAspect): Box {
  if (from === to) return box;
  const a = safeZoneRect(from), b = safeZoneRect(to);
  const w = Math.min(b.w, (Math.min(box.w, a.w) / a.w) * b.w);
  const h = Math.min(b.h, lineHeightFrac(to, size) * boxLines(from, box, size));
  const cx = b.x + ((box.x + box.w / 2 - a.x) / a.w) * b.w;
  const top = (box.y - a.y) / a.h, bottom = (a.y + a.h - box.y - box.h) / a.h;
  const y = Math.abs(top - bottom) < e ? b.y + ((box.y + box.h / 2 - a.y) / a.h) * b.h - h / 2
    : top < bottom ? b.y + top * b.h
    : b.y + b.h - bottom * b.h - h;
  return clampInto(b, { x: cx - w / 2, y, w, h });
}

const clampInto = (z: Box, x: Box): Box => ({
  ...x, x: Math.max(z.x, Math.min(z.x + z.w - x.w, x.x)), y: Math.max(z.y, Math.min(z.y + z.h - x.h, x.y)),
});
const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - e && b0 < a1 - e;

/**
 * 글자 상자 여럿을 새 비율로. 같은 때 보이고 가로로 겹치는 두 글자가 옛 비율에서 위아래로 놓여 있었으면(겹치지 않게) 새 비율에서도 그 순서 ·
 * 겹치지 않게 민다 (아래로 먼저, 넘치면 위로). 그래도 들어가지 않으면 안전영역 안에 둔다. 돌려주는 순서는 받은 순서
 */
export function reflowTextBoxes(items: ReflowItem[], from: MediaAspect, to: MediaAspect): Box[] {
  if (from === to) return items.map((i) => i.box);
  const z = safeZoneRect(to);
  const next = items.map((i) => reflowTextBox(i.box, i.size, from, to));
  // 옛 비율의 위 → 아래 (같으면 id) 순서
  const order = items.map((_, k) => k).sort((p, q) => items[p]!.box.y - items[q]!.box.y || (items[p]!.id < items[q]!.id ? -1 : items[p]!.id > items[q]!.id ? 1 : 0));
  const above = (i: number, j: number) => {
    const A = items[i]!, B = items[j]!;
    return A.box.y + A.box.h <= B.box.y + e
      && overlap(A.startFrame, A.startFrame + A.durationFrames, B.startFrame, B.startFrame + B.durationFrames)
      && overlap(A.box.x, A.box.x + A.box.w, B.box.x, B.box.x + B.box.w);
  };
  // 아래로: 위에 있던 글자의 끝 아래로
  for (let p = 0; p < order.length; p++) {
    const j = order[p]!;
    for (let q = 0; q < p; q++) { const i = order[q]!; if (above(i, j)) next[j]!.y = Math.max(next[j]!.y, next[i]!.y + next[i]!.h); }
  }
  // 위로: 넘친 것을 안전영역 안으로, 위에 있던 글자를 그 위로
  for (let p = order.length - 1; p >= 0; p--) {
    const i = order[p]!;
    next[i]!.y = Math.min(next[i]!.y, z.y + z.h - next[i]!.h);
    for (let q = p + 1; q < order.length; q++) { const j = order[q]!; if (above(i, j)) next[i]!.y = Math.min(next[i]!.y, next[j]!.y - next[i]!.h); }
  }
  return next.map((b) => clampInto(z, b));
}

/**
 * 스냅샷을 다른 비율로: 글자 상자는 reflowTextBoxes, 그림 · 도형 상자는 같은 비율 자리. 상자가 없는 클립 · 오디오는 그대로.
 * 같은 비율이면 같은 객체를 돌려준다
 */
export function reflowSnapshot(s: ProjectSnapshot, to: MediaAspect): ProjectSnapshot {
  if (s.aspect === to) return s;
  const texts: (ReflowItem & { clip: Clip })[] = [];
  for (const t of s.tracks) if (t.type === 'text') for (const c of t.clips) if (c.box) {
    texts.push({ id: c.id, box: c.box, size: c.textStyle?.size ?? REFLOW_DEFAULT_TEXT_SIZE, startFrame: c.startFrame, durationFrames: c.durationFrames, clip: c });
  }
  const boxes = reflowTextBoxes(texts, s.aspect, to);
  const moved = new Map(texts.map((x, k) => [x.clip, boxes[k]!]));
  const tracks = s.tracks.map((t) => ({
    ...t, clips: t.clips.map((c) => (!c.box ? c : { ...c, box: moved.get(c) ?? mapBox(c.box, s.aspect, to) })),
  }));
  return { ...s, aspect: to, tracks };
}
