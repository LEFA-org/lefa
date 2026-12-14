// 비율 바꾸기 · 다른 비율로 내보내기의 글자 자리 (ML-023 · ML-110): 글자 상자를 새 비율의 안전영역 안으로 다시 놓는다. 순수 · 결정적.
// Quick Create의 비율 바꾸기(setAspect)와 내보내기(export-run · 내보내기 점검)가 이 함수 하나를 쓴다 — 미리보기와 결과가 같은 자리.
// 규칙: 가로는 안전영역 안의 같은 비율 자리 · 같은 비율 폭. 세로는 가까운 쪽 가장자리(위 · 아래 · 가운데)에서 같은 비율 거리.
// 높이는 줄 수 × 새 비율의 줄 높이 (글자 크기는 짧은 변 기준이라 비율마다 화면 비율이 다르다). 같이 보이던 글자의 위아래 순서는 지키고 겹치지 않게 —
// 다 들어가지 않으면 안전영역 안에 두는 것이 먼저다 (글자가 안전영역 밖으로 나가는 일은 없다).
// 스냅샷 v2: 사람이 그 비율에서 옮긴 자리(Clip.boxes[비율])가 있으면 다시 놓지 않고 그 자리를 쓴다 — 편집기 미리보기 · 내보내기 · 점검이 모두 reflowSnapshot 하나로 본다
// 사람이 끌어 옮긴 글자(Clip.moved): 위아래 순서 맞추기에 넣지 않는다. 안전영역 안이면 같은 규칙, 밖에 둔 글자는 안으로 밀지 않는다 (안전영역은 안내 — 화면 밖으로만 사라지지 않게)
import { isTechniqueTemplate, setTechnique } from './photo-p3';
import type { OpResult } from './ops';
import { setViewFraming, templateLayout } from './text-home';
import { titleLinesIn } from './title-slot';
import { safeZoneRect, textOutsideSafeZone } from './text';
import { boxLines, clampBoxOnScreen, lineHeightFrac } from './text-edit';
import type { AspectBoxes, Box, Clip, MediaAspect, ProjectSnapshot } from './schema';

/** textStyle이 없을 때 그리는 크기 (scene-render와 같은 값) */
export const REFLOW_DEFAULT_TEXT_SIZE = 48;
const e = 1e-6;

/** 글자가 아닌 상자(그림 · 도형): 옛 안전영역 안의 같은 비율 자리 · 크기 */
export function mapBox(box: Box, from: MediaAspect, to: MediaAspect): Box {
  if (from === to) return box;
  const a = safeZoneRect(from), b = safeZoneRect(to);
  return { x: b.x + ((box.x - a.x) / a.w) * b.w, y: b.y + ((box.y - a.y) / a.h) * b.h, w: (box.w / a.w) * b.w, h: (box.h / a.h) * b.h };
}

/** lines = 새 비율에서 필요한 줄 수를 이미 알 때 (제목 자리 — 옛 비율의 줄 수가 아니라 새 비율에서 잰 것) */
export type ReflowItem = { id: string; box: Box; size: number; startFrame: number; durationFrames: number; lines?: number };

/**
 * 글자 상자 하나의 새 자리 (순서 맞추기 전) — 새 안전영역 안. free = 사람이 안전영역 밖에 둔 글자: 넘은 쪽은 그 바깥 띠(안전영역 가장자리 ~ 화면 끝)의
 * 같은 비율 자리, 넘지 않은 쪽은 안전영역 기준 자리 그대로 — 안전영역 안으로 밀지 않고 화면 안에만 남긴다 (9:16 아래 띠의 글자는 1:1 · 16:9에서도 안전영역 아래)
 */
export function reflowTextBox(box: Box, size: number, from: MediaAspect, to: MediaAspect, lines?: number, free = false): Box {
  if (from === to) return box;
  const a = safeZoneRect(from), b = safeZoneRect(to);
  const w = Math.min(b.w, (Math.min(box.w, a.w) / a.w) * b.w);
  const h = Math.min(b.h, lineHeightFrac(to, size) * (lines ?? boxLines(from, box, size)));
  const cx = b.x + ((box.x + box.w / 2 - a.x) / a.w) * b.w;
  const top = (box.y - a.y) / a.h, bottom = (a.y + a.h - box.y - box.h) / a.h;
  const y = Math.abs(top - bottom) < e ? b.y + ((box.y + box.h / 2 - a.y) / a.h) * b.h - h / 2
    : top < bottom ? b.y + top * b.h
    : b.y + b.h - bottom * b.h - h;
  if (!free) return clampInto(b, { x: cx - w / 2, y, w, h });
  /** 바깥 띠 안의 비율 (띠가 없으면 0 — 가장자리에) */
  const band = (d: number, m: number) => (m > e ? d / m : 0);
  const aB = a.y + a.h, bB = b.y + b.h, aR = a.x + a.w, bR = b.x + b.w;
  const fy = box.y + box.h > aB + e ? bB + band(box.y + box.h - aB, 1 - aB) * (1 - bB) - h
    : box.y < a.y - e ? b.y - band(a.y - box.y, a.y) * b.y
    : y;
  const fx = box.x + box.w > aR + e ? bR + band(box.x + box.w - aR, 1 - aR) * (1 - bR) - w
    : box.x < a.x - e ? b.x - band(a.x - box.x, a.x) * b.x
    : cx - w / 2;
  return clampBoxOnScreen({ x: fx, y: fy, w, h });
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
  const next = items.map((i) => reflowTextBox(i.box, i.size, from, to, i.lines));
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

/** 그 비율의 따로 둔 자리를 뺀 클립 (남은 것이 없으면 boxes 자체를 뺀다) */
function dropAspectBox(c: Clip, a: MediaAspect): Clip {
  if (!c.boxes || !(a in c.boxes)) return c;
  const { [a]: _gone, ...rest } = c.boxes; void _gone;
  const { boxes: _old, ...clip } = c; void _old;
  return withoutAuto(Object.keys(rest).length ? { ...clip, boxes: rest } : clip, a);
}
/** 저절로 남긴 자리 표시(autoBoxes)에서 그 비율을 뺀다 (빈 목록이면 필드째) */
export function withoutAuto(c: Clip, a: MediaAspect): Clip {
  if (!c.autoBoxes?.includes(a)) return c;
  const left = c.autoBoxes.filter((x) => x !== a); const { autoBoxes: _a, ...rest } = c; void _a;
  return left.length ? { ...rest, autoBoxes: left } : rest;
}

/** reflowSnapshot의 다시 놓기 (아래 설명) */
function reflowView(s: ProjectSnapshot, to: MediaAspect): ProjectSnapshot {
  const texts: (ReflowItem & { clip: Clip })[] = [];
  const free = new Map<Clip, Box>();
  for (const t of s.tracks) if (t.type === 'text') for (const c of t.clips) if (c.box && !c.boxes?.[to]) {
    // 옮긴 글자: 위아래 순서 맞추기에서 뺀다. 안전영역 안이면 안전영역 기준 자리(위 · 아래 · 가운데 기준 — 9:16의 비대칭을 지킨다), 밖이면 밖 그대로
    if (c.moved) { free.set(c, reflowTextBox(c.box, c.textStyle?.size ?? REFLOW_DEFAULT_TEXT_SIZE, s.aspect, to, undefined, textOutsideSafeZone(s.aspect, c.box))); continue; }
    const lines = titleLinesIn(s, c, to);
    texts.push({ id: c.id, box: c.box, size: c.textStyle?.size ?? REFLOW_DEFAULT_TEXT_SIZE, startFrame: c.startFrame, durationFrames: c.durationFrames, clip: c, ...(lines !== null ? { lines } : {}) });
  }
  const boxes = reflowTextBoxes(texts, s.aspect, to);
  const moved = new Map([...texts.map((x, k) => [x.clip, boxes[k]!] as const), ...free]);
  const tracks = s.tracks.map((t) => ({
    ...t, clips: t.clips.map((c) => {
      const own = c.boxes?.[to];
      if (own) return dropAspectBox({ ...c, box: own }, to);
      return !c.box ? c : { ...c, box: moved.get(c) ?? mapBox(c.box, s.aspect, to) };
    }),
  }));
  return { ...s, aspect: to, tracks };
}

/**
 * 스냅샷을 다른 비율로: 그 비율에서 따로 둔 자리(boxes[to])가 있으면 그것, 없으면 글자 상자는 reflowTextBoxes(따로 둔 것은 빼고), 그림 · 도형 상자는
 * 같은 비율 자리. 상자가 없는 클립 · 오디오는 그대로. 새 비율의 자리는 box가 되고 boxes에서는 빠진다 (다른 비율의 따로 둔 자리는 그대로 남는다 —
 * Quick Create가 프로젝트 비율을 바꿔도 사람이 놓은 자리를 잃지 않는다). 같은 비율이면 같은 객체를 돌려준다
 */
export function reflowSnapshot(s: ProjectSnapshot, to: MediaAspect): ProjectSnapshot {
  if (s.aspect === to) return s;
  // Technique Tutorial · Photo carousel (P3): 글자 · 사진 칸의 자리가 비율마다 따로 계산된다 (글자 아래 사진 칸) — 일반 다시 놓기 대신 그 비율의 자리로 다시 만든다
  if (isTechniqueTemplate(s.templateSlug)) { const r = setTechnique({ ...s, aspect: to }, {}, s.aspect); if (r.ok) return r.snapshot; }
  const view = reflowView(s, to);
  // 모델 구도(cameraFraming)가 피하는 글자 자리: 글자를 어떻게 움직이거나 고쳤든 손 안 댄 템플릿 배치를 같은 규칙으로 다시 놓은 자리 (text-home framingBox)
  setViewFraming(view, () => new Map(reflowView(templateLayout(s), to).tracks.flatMap((t) => t.clips.flatMap((c) => (c.box ? [[c.id, c.box] as const] : [])))));
  return view;
}

/** 그 비율에서 보이는 자리 (편집기 · 점검): 프로젝트 비율이면 box, 따로 둔 자리가 있으면 그것, 아니면 다시 놓은 자리. 클립이 없으면 null */
export function aspectBoxOf(s: ProjectSnapshot, clipId: string, aspect: MediaAspect): Box | null {
  const view = reflowSnapshot(s, aspect);
  for (const t of view.tracks) for (const c of t.clips) if (c.id === clipId) return c.box;
  return null;
}

/** 이 클립이 그 비율에서 따로 둔 자리를 가졌는지 ("Reset for this shape"를 보일지) */
export const hasAspectBox = (c: Pick<Clip, 'boxes'>, aspect: MediaAspect) => !!c.boxes?.[aspect];

/**
 * 비율별 자리 고치기 (ML-023): 프로젝트 비율이면 기본 상자(box)를, 다른 비율이면 그 비율의 따로 둔 자리(boxes[aspect])를 쓴다.
 * box = null이면 그 비율의 따로 둔 자리를 지운다 — "Reset for this shape" (다시 box에서 놓인다). 글자 · 얹은 것만, 잠긴 것은 거절
 */
export function setAspectBox(s: ProjectSnapshot, clipId: string, aspect: MediaAspect, box: Box | null): OpResult {
  const track = s.tracks.find((t) => t.clips.some((c) => c.id === clipId));
  const c = track?.clips.find((x) => x.id === clipId);
  if (!track || !c) return { ok: false, reason: 'not-found' };
  if (track.locked || c.locked) return { ok: false, reason: 'locked' };
  if (c.type !== 'text' && c.type !== 'overlay') return { ok: false, reason: 'out-of-range' };
  let next: Clip;
  if (aspect === s.aspect) {
    if (!box) return { ok: false, reason: 'out-of-range' };
    next = { ...c, box };
  } else if (!box) {
    next = dropAspectBox(c, aspect);
    if (next === c) return { ok: true, snapshot: s };
  } else {
    // 사람이 그 비율에서 직접 둔 자리 — 저절로 남긴 표시를 뗀다
    const boxes: AspectBoxes = { ...c.boxes, [aspect]: box };
    next = withoutAuto({ ...c, boxes }, aspect);
  }
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === track ? { ...t, clips: t.clips.map((x) => (x === c ? next : x)) } : t)) } };
}
