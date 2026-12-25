// Media Lab v2 · Quick Create (D4 MLQ01 · MLQ02 · MLM02): 짧은 편집 목록이 스냅샷에 하는 일. 순수 — 웹이 그대로 쓴다 (서버 전용 import 금지).
// ops.ts처럼 새 스냅샷을 돌려주고, 규칙을 어기면 바꾸지 않고 이유를 돌려준다. 사용자의 글자 · 음원은 끄기 전에는 지우지 않는다
import { MEDIA_CONFIG } from './media-config';
import { CHECK_CONFIG, DIRECTION_CONFIG } from './media-direction-config';
import {
  DEFAULT_CAMERA_OPTIONS, backgroundImageIds, addClip, addScene, addTrack, applyTemplate, convertSize, createClip, createScene, createTrack, duplicateScene, hasManualSize, layoutScenes, mergeConflict, markSaved, editMinSceneFrames, maxTotalFrames,
  removeClip, removeScene, resetHistory, roundSize, safeZoneRect, sameContent, sceneTextBoxes, secondsToFrames, setFrontYaw, setProjectBackground, setSceneDuration, sizeUnitOf, sortedScenes, textColorOn, uniqueId, updateScene,
  resolveText, sizedWork, type Bounds, type Box, type CameraPreset, type Clip, type DimensionUnit, type History, type MediaAspect, type MediaBackground, type MediaMotion, type MediaTemplateSlug, type ModelInfo, type OpResult, type ProjectSnapshot,
  type Scene, type TemplatePart, type TextBinding, type Track, type WorkInfo,
} from './media-scene';
import { withResizedKeys } from './media-scene/gain-keys';
import { reflowSnapshot } from './media-scene/reflow';
import { fitsOnTrack } from './media-scene/text-edit';
import { protectInfo, protectLast } from './media-scene/ending';
import { rechainTurntable, turntableSpeedOf } from './media-scene/turntable';
export {
  addInstructionsLink, closingLineState, endingLineOf, hasInstructionsLink, instructionsLinkState, removeInstructionsLink, setEndingLine, setEndingLineShown,
  type ClosingLineState, type InstructionsLinkState,
} from './media-scene/closing-line';
import { endingFrames, fitEndingLink, fitTitleBoxes, titleSlotLines, type TemplateBuildOptions } from './media-scene/templates';
import type { TourOptions } from './media-scene/director';
import type { StoryOptions } from './media-scene/build-story';
import { lengthCustomMaxSecondsFor } from './media-length-config';
import { fitClipsToTotal } from './media-scene/photo-templates';
import { markManual } from './media-scene/length-mode';
import { carriedDirection } from './media-scene/direction-carry';
import type { DirectorSpot } from './media-scene/director-data';

/** Quick Create에서 고르는 배경 (MLQ01의 네 칸 + 햇살 — Playful Build 스타일의 배경) */
export const QUICK_BACKGROUNDS: MediaBackground[] = ['studio_dark', 'studio_light', 'warm_paper', 'brick_red', 'sunny'];
/** "Show in the video" 스위치 (MLQ01) */
export const QUICK_BINDINGS = ['title', 'creator', 'part-count', 'dimensions'] as const;
export type QuickBinding = (typeof QUICK_BINDINGS)[number];
/** 자동 저장을 기다리는 시간 (ms) */
export const AUTOSAVE_DELAY_MS = 800;

const ok = (snapshot: ProjectSnapshot): OpResult => ({ ok: true, snapshot });

/** 작품 이름 · 창작자 이름 (글자는 이 값에 묶여 있어 모든 장면이 같이 바뀐다). 이름이 바뀌면 제목 자리의 줄 수(한 줄 · 두 줄)를 맞춘다 (결정 7) */
export function setWork(s: ProjectSnapshot, patch: Partial<Pick<WorkInfo, 'title' | 'creator'>>): OpResult {
  const clean = (v: string | null | undefined) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trimStart().slice(0, 120) || null : null);
  const work = { ...s.work };
  if ('title' in patch) work.title = clean(patch.title);
  if ('creator' in patch) work.creator = clean(patch.creator);
  const next = { ...s, work };
  return ok(work.title !== s.work.title ? fitTitleBoxes(next) : next);
}

/** 모든 장면의 배경. 템플릿이 정한 글자색(흰색 · 검정)은 배경에 맞춰 같이 바꾼다 — 사용자가 고른 다른 색은 그대로 */
export const setBackground = (s: ProjectSnapshot, bg: MediaBackground): OpResult => setProjectBackground(s, bg);
export const backgroundOf = (s: ProjectSnapshot): MediaBackground => sortedScenes(s.scenes)[0]?.environment.background ?? 'studio_dark';

/**
 * 비율 바꾸기: 글자는 새 비율의 안전영역 안으로 다시 놓고(reflow — 다른 비율로 내보낼 때와 같은 함수), 그림 상자는 옛 안전영역 안의 같은 자리로.
 * 사람이 끌어 옮긴 글자(Clip.moved)는 안전영역 안으로 밀지 않고 같은 비율 자리로 옮기며, 옛 비율의 자리는 그 비율의 따로 둔 자리(boxes)로 남긴다 — 돌아오면 그 자리 그대로
 */
export function setAspect(s: ProjectSnapshot, aspect: MediaAspect): OpResult {
  if (aspect === s.aspect) return ok(s);
  // 새 비율에서 제목이 한 줄 · 두 줄인지 먼저 맞추고 (결정 7 — 제목 자리 그대로인 것만, 주소 줄도) 옮긴다 — reflow가 위아래 순서를 지켜 겹치지 않게
  const next = reflowSnapshot(fitTitleBoxes(s, aspect), aspect);
  const was = new Map(s.tracks.flatMap((t) => t.clips).filter((c) => c.moved && c.box).map((c) => [c.id, c.box!]));
  if (!was.size) return ok(next);
  return ok({ ...next, tracks: next.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => { const b = was.get(c.id); return b ? { ...c, boxes: { ...c.boxes, [s.aspect]: b }, autoBoxes: [...(c.autoBoxes ?? []).filter((a) => a !== s.aspect), s.aspect] } : c; }) })) });
}

/** 전체 길이: 장면 · 글자 · 음원을 같은 비율로 늘이고 줄인다 (장면 최소 길이 · 전체 한도를 지킨다) */
export function setLength(s: ProjectSnapshot, seconds: number): OpResult {
  const r = setLengthRaw(s, seconds);
  // 턴테이블(조립 미리보기 · 설명서 홍보): 장면 길이가 장면마다 다르게 늘고 줄어도 회전은 같은 빠르기로 이어진다 — 초당 각도는 그대로, 영웅 각도가 다시 영상 가운데에
  const spin = turntableSpeedOf(sortedScenes(s.scenes), s.fps);
  return r.ok && spin && r.snapshot !== s ? { ...r, snapshot: { ...r.snapshot, scenes: rechainTurntable(r.snapshot.scenes, r.snapshot.fps, { from: spin, to: spin, centerFrames: r.snapshot.durationFrames }) } } : r;
}
function setLengthRaw(s: ProjectSnapshot, seconds: number): OpResult {
  const total = secondsToFrames(seconds, s.fps);
  if (total === s.durationFrames) return ok(s);
  const scenes = sortedScenes(s.scenes); const min = editMinSceneFrames(s.fps);
  if (total > maxTotalFrames(s.fps, s.templateSlug)) return { ok: false, reason: 'too-long' };
  if (total < min * scenes.length) return { ok: false, reason: 'too-short' };
  const k = total / s.durationFrames;
  // 끝점을 반올림해 합이 정확히 total. 최소보다 짧으면 가장 긴 장면에서 빌린다
  const ends = scenes.map((sc) => Math.round((sc.startFrame + sc.durationFrames) * k)); ends[ends.length - 1] = total;
  const durs0 = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < durs0.length; i++) while (durs0[i]! < min) { const j = durs0.indexOf(Math.max(...durs0)); durs0[j]!--; durs0[i]!++; }
  // 엔딩 카드 (계획 3.5): 짧게 줄여도 마지막 장면은 목표 길이(지금이 더 짧으면 지금 길이) 아래로 줄이지 않는다 — 다른 장면에서 빌린다
  const lastNow = scenes.at(-1)!.durationFrames;
  // 글자가 보이는 장면은 읽을 만큼 (점검 rhythm 2초 — 10초로 줄여도 제목 장면이 1초가 되지 않게). 글자 없는 장면에서 빌린다
  const info = scenes.map((sc) => sceneTextBoxes(s, sc, null).length > 0);
  const durs = protectInfo(protectLast(durs0, min, Math.min(lastNow, endingFrames(s.fps))), info, min, secondsToFrames(CHECK_CONFIG.rhythm.infoMinSeconds, s.fps), Math.min(lastNow, endingFrames(s.fps)));
  const keptEnding = durs !== durs0;
  // 장면부터 (클립 없이 — 중간 길이에서 클립이 잘리지 않게), 그다음 클립을 같은 비율로 옮긴다
  let base: ProjectSnapshot = { ...s, tracks: [] };
  for (let i = 0; i < scenes.length; i++) {
    const r = setSceneDuration(base, scenes[i]!.id, durs[i]!);
    if (!r.ok) return r;
    base = r.snapshot;
  }
  // 엔딩을 지켰으면 글자 · 음원은 장면에 붙여 옮긴다 (엔딩 글자가 엔딩과 같이 길어진다)
  if (keptEnding) return ok(retimeClips(s, layoutScenes(base)));
  const span = (start: number, dur: number) => { const a = Math.min(total - 1, Math.round(start * k)); return { start: a, dur: Math.max(1, Math.min(total, Math.round((start + dur) * k)) - a) }; };
  const tracks = s.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => {
      const x = span(c.startFrame, c.durationFrames);
      return withResizedKeys(c, { ...c, startFrame: x.start, durationFrames: x.dur, outFrame: c.inFrame + x.dur, fadeInFrames: Math.min(c.fadeInFrames, x.dur), fadeOutFrames: Math.min(c.fadeOutFrames, x.dur) });
    }),
  }));
  return ok(layoutScenes({ ...base, tracks }));
}
export const lengthSeconds = (s: ProjectSnapshot) => Math.round(s.durationFrames / s.fps);

/** 지금 영상에 나오는 작품 정보 글자 */
export function shownBindings(s: ProjectSnapshot): Record<QuickBinding, boolean> {
  const has = (b: TextBinding) => s.tracks.some((t) => t.type === 'text' && t.clips.some((c) => c.text?.binding === b));
  return { title: has('title'), creator: has('creator'), 'part-count': has('part-count'), dimensions: has('dimensions') };
}

// 새로 켠 글자의 자리 (템플릿과 같은 규칙: 제목 · 둘째 줄은 안전영역 아래, 세부는 위)
type Slot = 'title' | 'sub' | 'detail';
const SLOT_OF: Record<QuickBinding, Slot> = { title: 'title', creator: 'sub', 'part-count': 'detail', dimensions: 'detail' };
const SLOT_STYLE: Record<Slot, { size: number; weight: 400 | 500 | 700 }> = { title: { size: 72, weight: 700 }, sub: { size: 36, weight: 500 }, detail: { size: 40, weight: 500 } };
function slotBox(aspect: MediaAspect, slot: Slot, titleLines = 1): Box {
  const z = safeZoneRect(aspect); const [w, h] = MEDIA_CONFIG.image.size[aspect];
  const lh = (px: number) => (px * 1.3 * (Math.min(w, h) / 1080)) / h;
  const sub = lh(SLOT_STYLE.sub.size), title = lh(SLOT_STYLE.title.size) * titleLines, detail = lh(SLOT_STYLE.detail.size);
  if (slot === 'detail') return { x: z.x, y: z.y, w: z.w, h: detail };
  if (slot === 'sub') return { x: z.x, y: z.y + z.h - sub, w: z.w, h: sub };
  return { x: z.x, y: z.y + z.h - sub - title, w: z.w, h: title };
}

/**
 * 작품 정보 글자 켜기 · 끄기. 끄면 그 글자를 모두 뺀다. 켜면 마지막 장면에 하나 — 같은 자리 트랙이 비어 있으면 거기, 아니면 새 트랙.
 * 값이 없는 정보(크기 등)도 켤 수 있지만 값이 생길 때까지 화면에 나오지 않는다 (지어내지 않는다)
 */
export function setShown(s: ProjectSnapshot, binding: QuickBinding, on: boolean, bounds: Bounds | null = null): OpResult {
  if (shownBindings(s)[binding] === on) return ok(s);
  if (!on) {
    let cur = s;
    for (const t of s.tracks) for (const c of t.clips) if (t.type === 'text' && c.text?.binding === binding) {
      const r = removeClip(cur, c.id); if (!r.ok) return r; cur = r.snapshot;
    }
    return ok(fitEndingLink(cur));
  }
  const last = sortedScenes(s.scenes).at(-1)!;
  const slot = SLOT_OF[binding]; const st = SLOT_STYLE[slot];
  const start = last.startFrame + Math.round(last.durationFrames * 0.15); const end = last.startFrame + last.durationFrames;
  const clip = createClip({
    id: uniqueId(s, `text-${binding}`), type: 'text', startFrame: start, durationFrames: end - start,
    fadeInFrames: Math.min(secondsToFrames(0.3, s.fps), Math.floor((end - start) / 3)),
    box: slotBox(s.aspect, slot, slot === 'title' ? titleSlotLines(s.aspect, s.work.title) : 1), text: { binding, content: '' },
    textStyle: { size: st.size, weight: st.weight, color: textColorOn(backgroundOf(s)), align: 'left' },
  });
  if (slot === 'detail') clip.box = belowText(s, clip, bounds);
  const slotTrack = s.tracks.find((t) => t.id === `track-text-${slot}`);
  if (slotTrack) { const r = addClip(s, slotTrack.id, clip); if (r.ok) return fitted(r); }
  const names: Record<Slot, string> = { title: 'Title', sub: 'Second line', detail: 'Details' };
  const t = addTrack(s, 'text', names[slot]);
  if (!t.ok) return t;
  return fitted(addClip(t.snapshot, t.trackId!, { ...clip, id: uniqueId(t.snapshot, `text-${binding}`) }));
}
/**
 * 새 세부 글자(부품 수 · 크기)의 자리: 같은 때 보이는 다른 글자와 겹치면 (세부 자리는 안전영역 맨 위라 같은 장면의 부품 수 · 브랜드의 끝맺는 말과 겹친다) 그 아래로.
 * 한계: 아래로 내렸는데 안전영역 아래 끝을 넘으면 처음 자리 그대로 둔다 (겹쳐 보인다 — 세부 글자가 위쪽 자리 하나뿐이라서. 점검의 글자 겹침이 알린다)
 */
function belowText(s: ProjectSnapshot, clip: Clip, bounds: Bounds | null): Box {
  const z = safeZoneRect(s.aspect); const end = clip.startFrame + clip.durationFrames; let box = clip.box!;
  const work = sizedWork(s.work, bounds); // 모델에서 잰 크기 글자도 겹침을 본다 (모델 상자를 아는 화면이 넘긴다)
  const others = s.tracks.filter((t) => t.type === 'text' && !t.hidden).flatMap((t) => t.clips)
    .filter((c) => c.box && c.text && c.startFrame < end && c.startFrame + c.durationFrames > clip.startFrame && resolveText(c.text, work, { assembled: null }) !== null);
  const hits = (b: Box, o: Box) => b.x < o.x + o.w - 1e-9 && o.x < b.x + b.w - 1e-9 && b.y < o.y + o.h - 1e-9 && o.y < b.y + b.h - 1e-9;
  for (let i = 0; i <= others.length; i++) {
    const hit = others.find((c) => hits(box, c.box!)); if (!hit) break;
    box = { ...box, y: hit.box!.y + hit.box!.h };
  }
  return box.y + box.h <= z.y + z.h + 1e-9 ? box : clip.box!;
}
/**
 * 미리보기에서 고른 글자 지우기 (슬라이스 TM): 고른 클립 하나만 뺀다 (되돌리기 한 단계). 작품 정보 글자(이름 · 만든 이 · 부품 수 · 크기)가 그 바인딩의
 * 마지막 하나였으면 Words의 스위치를 끈 것과 같다(setShown — off로 알린다, 다시 켜면 돌아온다). 잠긴 것은 거절
 */
export function removeText(s: ProjectSnapshot, clipId: string): OpResult & { off?: QuickBinding } {
  const t = s.tracks.find((x) => x.type === 'text' && x.clips.some((c) => c.id === clipId)); const c = t?.clips.find((x) => x.id === clipId);
  if (!t || !c) return { ok: false, reason: 'not-found' };
  if (t.locked || c.locked) return { ok: false, reason: 'locked' };
  const b = c.text?.binding;
  const last = !!b && (QUICK_BINDINGS as readonly string[]).includes(b) && s.tracks.every((x) => x.type !== 'text' || x.clips.every((y) => y === c || y.text?.binding !== b));
  if (last) { const r = setShown(s, b as QuickBinding, false); return r.ok ? { ...r, off: b as QuickBinding } : r; }
  const r = removeClip(s, clipId);
  return r.ok ? ok(fitEndingLink(r.snapshot)) : r;
}

/**
 * 지운 글자 되돌리기 (토스트의 Undo): 지운 뒤(after)에 다른 편집이 있었으면 이력 한 단계를 되돌리면 그 편집이 사라진다 — 지금 스냅샷(now)에
 * 지우기 전(before)에만 있던 글자 클립을 그 줄로 다시 넣는다 (줄이 없으면 그 줄째로). 겹쳐서 못 넣으면 거절. 주소 줄 자리는 맞춘다
 */
export function restoreRemovedText(now: ProjectSnapshot, before: ProjectSnapshot, after: ProjectSnapshot): OpResult {
  const ids = (x: ProjectSnapshot) => new Set(x.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const kept = ids(after); const has = ids(now);
  // 원래 자리로: 줄 안에서는 지우기 전 순서(없던 클립과는 시작 프레임), 사라진 줄은 지우기 전 줄 순서 자리
  const trackRank = new Map(before.tracks.map((t, i) => [t.id, i]));
  let cur = now;
  for (const t of before.tracks) for (const c of t.clips) {
    if (t.type !== 'text' || kept.has(c.id) || has.has(c.id)) continue;
    const own = cur.tracks.find((x) => x.id === t.id);
    if (!own) {
      const at = cur.tracks.findIndex((x) => (trackRank.get(x.id) ?? Infinity) > trackRank.get(t.id)!);
      const tracks = [...cur.tracks]; tracks.splice(at < 0 ? tracks.length : at, 0, { ...t, clips: [c] });
      cur = { ...cur, tracks }; continue;
    }
    const r = addClip(cur, own.id, c); if (!r.ok) return r;
    const rank = new Map(t.clips.map((x, i) => [x.id, i]));
    const laterThan = (x: Clip) => (rank.has(x.id) ? rank.get(x.id)! > rank.get(c.id)! : x.startFrame > c.startFrame);
    cur = { ...r.snapshot, tracks: r.snapshot.tracks.map((x) => {
      if (x.id !== own.id) return x;
      const rest = x.clips.filter((y) => y.id !== c.id); const i = rest.findIndex(laterThan);
      rest.splice(i < 0 ? rest.length : i, 0, c); return { ...x, clips: rest };
    }) };
  }
  return ok(cur === now ? now : fitEndingLink(cur));
}

/** 엔딩의 작품 이름이 생기거나 없어지면 주소 줄 자리를 맞춘다 (계획 3.5 — 겹치지 않게) */
const fitted = (r: OpResult): OpResult => (r.ok ? ok(fitEndingLink(r.snapshot)) : r);

/**
 * 글자를 고친 뒤 미리보기를 그 글자가 보이는 프레임으로 (evaluate는 글자 클립의 시간 안에서만 그린다 — 재생 헤드가 구간 밖이면 고쳐도 안 보인다).
 * match에 맞는 글자 중 지금(frame) 보이는 것이 있으면 null (옮기지 않는다). 없으면 가장 가까운 글자가 다 나타난 프레임 (titleFrameOf와 같은 규칙). 값이 비어 숨는 글자 · 글자가 없으면 null
 */
export function revealFrame(s: ProjectSnapshot, match: (c: Clip, t: Track) => boolean, frame: number, bounds: Bounds | null = null): number | null {
  const work = sizedWork(s.work, bounds);
  let best: { gap: number; at: number } | null = null;
  for (const t of s.tracks) {
    if (t.type !== 'text' || t.hidden) continue;
    for (const c of t.clips) {
      if (!c.text || c.durationFrames <= 0 || !match(c, t) || resolveText(c.text, work, { assembled: null }) === null) continue;
      const end = c.startFrame + c.durationFrames;
      if (frame >= c.startFrame && frame < end) return null;
      const gap = frame < c.startFrame ? c.startFrame - frame : frame - end + 1;
      if (!best || gap < best.gap) best = { gap, at: Math.min(c.startFrame + Math.max(0, c.fadeInFrames), end - 1, s.durationFrames - 1) };
    }
  }
  return best?.at ?? null;
}

/** "Which side is the front?" 네 면 — 모델 자신의 축 기준 나침반 각도 (camera.ts orbit 방위각과 같은 방향: 0 = +Z 앞, 90 = +X 오른쪽) */
export const FRONT_SIDES = ['front', 'right', 'back', 'left'] as const;
export type FrontSide = (typeof FRONT_SIDES)[number];
export const FRONT_YAW: Record<FrontSide, number> = { front: 0, right: 90, back: 180, left: -90 };
/** 지금 고른 면. 고르지 않았으면(없음 · null) 앞 — 시작 각도가 예전과 같다. 네 면이 아닌 각도면 null */
export function frontSideOf(s: ProjectSnapshot): FrontSide | null {
  const y = s.direction?.frontYawDeg ?? 0;
  // 같은 방향인지는 360° 둘레로 본다 (180 = -180)
  return FRONT_SIDES.find((k) => Math.abs(((((FRONT_YAW[k] - y) % 360) + 540) % 360) - 180) < 1e-6) ?? null;
}
/** 앞으로 고른 면 (되돌리기 한 단계) */
export const setFrontSide = (s: ProjectSnapshot, side: FrontSide): OpResult => setFrontYaw(s, FRONT_YAW[side]);

/** 음원: 고른 음원을 처음부터 끝까지 한 줄 (끝에서 1초 동안 줄어든다). null이면 음원 클립을 모두 뺀다 */
export function setMusic(s: ProjectSnapshot, assetId: string | null): OpResult {
  let cur: ProjectSnapshot = { ...s, tracks: s.tracks.filter((t) => t.type !== 'audio') };
  if (!assetId) return ok(cur);
  if (!cur.assets.some((a) => a.id === assetId)) cur = { ...cur, assets: [...cur.assets, { id: assetId, kind: 'audio' }] };
  else if (cur.assets.find((a) => a.id === assetId)!.kind !== 'audio') return { ok: false, reason: 'out-of-range' };
  const t = addTrack(cur, 'audio', 'Music');
  if (!t.ok) return t;
  return addClip(t.snapshot, t.trackId!, createClip({ id: uniqueId(t.snapshot, 'music'), type: 'audio', startFrame: 0, durationFrames: cur.durationFrames, assetId, audioGain: 0.8, fadeOutFrames: Math.min(secondsToFrames(1, s.fps), cur.durationFrames) }));
}
export const musicOf = (s: ProjectSnapshot): string | null => s.tracks.find((t) => t.type === 'audio')?.clips[0]?.assetId ?? null;

// ── 크기 글자 (ML-019 · N4.4e): 직접 넣는 값과 단위. 값이 없으면 evaluate()가 모델 상자에서 잰다 (sizedWork)
/** 단위 고르기 (Quick · Text 패널). 이 순서로 보인다 */
export const SIZE_UNITS: DimensionUnit[] = ['cm', 'mm', 'in', 'studs'];
const SIZE_MAX = 100_000;
/**
 * 직접 넣은 크기. null이면 지우고 모델에서 잰 값으로 돌아간다(단위는 그대로). 빈 칸 · 0은 0으로 둔다 —
 * 셋이 다 차야 글자에 쓰이고, 그전에는 모델에서 잰 값(있으면)이 보인다
 */
export function setSize(s: ProjectSnapshot, d: { length: number; width: number; height: number } | null): OpResult {
  const unit = sizeUnitOf(s.work);
  const c = (v: number) => (Number.isFinite(v) && v > 0 ? Math.min(SIZE_MAX, roundSize(v, unit)) : 0);
  const dimensions = d ? { length: c(d.length), width: c(d.width), height: c(d.height), unit } : { length: 0, width: 0, height: 0, unit };
  return ok({ ...s, work: { ...s.work, dimensions } });
}
/** 단위 바꾸기: 직접 넣은 값이 다 있으면 같은 크기로 바꿔 적는다 */
export function setSizeUnit(s: ProjectSnapshot, unit: DimensionUnit): OpResult {
  const d = s.work.dimensions;
  if (d?.unit === unit) return ok(s);
  const dimensions = d && hasManualSize(d) ? convertSize(d, unit) :{ length: d?.length ?? 0, width: d?.width ?? 0, height: d?.height ?? 0, unit };
  return ok({ ...s, work: { ...s.work, dimensions } });
}
/** 크기를 직접 넣어 영상에 보이게: 값을 넣고, 셋이 처음 다 찼을 때 크기 글자가 꺼져 있었으면 켠다 (되돌리기 한 단계) */
export function typeSize(s: ProjectSnapshot, d: { length: number; width: number; height: number }): OpResult {
  const r = setSize(s, d); if (!r.ok) return r;
  return hasManualSize(r.snapshot.work.dimensions) && !hasManualSize(s.work.dimensions) && !shownBindings(s).dimensions ? setShown(r.snapshot, 'dimensions', true) : r;
}

// ── 스토리보드 (IA 4.4 · N4.4c): 장면 더하기 · 복제 · 지우기 · 길이 · 장면마다 기본 설정. 글자 · 음원은 장면을 따라 옮긴다 (지우지 않는다)
/** 길이를 지켜야 하는 클립: 사람이 직접 넣은 자막, 끝까지 가지 않는 음원(효과음 · 내레이션) */
const keepsLength = (type: Track['type'], c: Clip, prevTotal: number) => (type === 'audio' ? c.startFrame + c.durationFrames < prevTotal : c.text?.binding === 'custom');
/** 그 클립의 원래 길이: 줄에 다 안 들어가 줄여 놓은 동안에는 기억해 둔 값 (그 뒤 사람이 길이를 바꿨으면 지금 길이) */
const fullFrames = (c: Clip) => (c.fullLength?.shown === c.durationFrames ? c.fullLength.frames : c.durationFrames);
/** 그 클립의 원래 자리: 밀거나 당겨 놓은 동안에는 기억해 둔 값 (그 뒤 사람이 옮겼으면 지금 자리). 장면을 따라 비율로 옮긴 값이라 정수가 아닐 수 있다 */
const fullPlace = (c: Clip) => (c.fullStart?.shown === c.startFrame ? c.fullStart.at : c.startFrame);
/** 원래 길이 · 자리를 기억해 둔다 — 지금 값이 원래 값이면 지운다 */
const remember = (clip: Clip, frames: number, at: number): Clip => {
  const { fullLength: _length, fullStart: _start, ...c } = clip; void _length; void _start;
  return { ...c, ...(frames === c.durationFrames ? {} : { fullLength: { frames, shown: c.durationFrames } }), ...(Math.abs(at - c.startFrame) < 1e-6 ? {} : { fullStart: { at, shown: c.startFrame } }) };
};
/**
 * 한 줄에서 길이를 지켜야 하는 클립(keep = 원래 길이 · 원래 자리)을 원래 길이로 두고 원래 자리에 놓는다: 나머지 클립은 그대로 두고, 덮지 않게 시작만 밀거나 당긴다.
 * row는 옮긴(비율 매핑) 결과를 시작 순으로 (was = 옮기기 전 클립 — 페이드 · 볼륨 점은 여기서 가져온다). 다 안 들어가는 자리가 하나라도 있으면 null — 그 줄은 비율 매핑 그대로 쓴다
 */
function fitRow(row: { clip: Clip; was: Clip; keep: { frames: number; at: number } | null }[], limit: number): Clip[] | null {
  const out = row.map((x) => x.clip);
  let lo = 0;
  for (let i = 0; i < row.length; i++) {
    if (row[i]!.keep === null) { lo = Math.max(lo, out[i]!.startFrame + out[i]!.durationFrames); continue; }
    let j = i; while (j < row.length && row[j]!.keep !== null) j++;
    const hi = row[j]?.clip.startFrame ?? limit;
    const run = row.slice(i, j).map((x) => x.keep!); const want = run.map((x) => x.frames);
    if (want.reduce((a, d) => a + d, 0) > hi - lo) return null;
    let end = lo;
    const at = run.map((x, k) => { const a = Math.max(Math.round(x.at), end); end = a + x.frames; return a; }); // 앞에서 밀고
    let next = hi;
    for (let k = want.length - 1; k >= 0; k--) { next = at[k] = Math.min(at[k]!, next - want[k]!); } // 뒤에서 당긴다
    want.forEach((d, k) => { out[i + k] = resized(row[i + k]!.was, at[k]!, d); });
    i = j - 1;
  }
  return out;
}
const resized = (c: Clip, startFrame: number, d: number): Clip => withResizedKeys(c, { ...c, startFrame, durationFrames: d, outFrame: c.inFrame + d, fadeInFrames: Math.min(c.fadeInFrames, d), fadeOutFrames: Math.min(c.fadeOutFrames, d) });
/**
 * 장면이 바뀐 뒤(더하기 · 지우기 · 길이) 클립을 장면에 붙여 옮긴다: 장면 안의 자리는 같은 비율로, 지운 장면에 있던 클립은 그다음 장면 앞으로
 * (같은 줄에서 겹치면 다른 줄로). 끝까지 가던 음원은 새 끝까지.
 * keepLengths(조립 속도를 바꿀 때): 직접 넣은 자막과 끝까지 가지 않는 음원(효과음 · 내레이션)은 길이를 두고 같은 줄에서 밀고 당긴다.
 * 원래 길이가 다 안 들어가는 줄은 비율 매핑 그대로. 바뀐 길이 · 자리의 원래 값은 클립에 기억해 두고(fullLength · fullStart) 들어갈 자리가 생기면 되돌린다
 */
export function retimeClips(prev: ProjectSnapshot, next: ProjectSnapshot, o: { keepLengths?: boolean } = {}): ProjectSnapshot {
  const old = sortedScenes(prev.scenes); const now = new Map(next.scenes.map((x) => [x.id, x]));
  const total = next.durationFrames;
  const gone = (i: number) => { for (let k = i + 1; k < old.length; k++) { const n = now.get(old[k]!.id); if (n) return n.startFrame; } return total; };
  /** 옛 프레임 경계 → 새 경계 (정수가 아닐 수 있다). end면 그 앞 프레임이 있는 장면 기준 (장면 끝이 다음 장면으로 넘어가지 않게) */
  const place = (f: number, end: boolean): number => {
    const g = end ? f - 1 : f;
    let i = old.findIndex((x) => g < x.startFrame + x.durationFrames); if (i < 0) i = old.length - 1;
    const o = old[i]!; const n = now.get(o.id);
    if (!n) return gone(i);
    return n.startFrame + (f - o.startFrame) * (n.durationFrames / o.durationFrames);
  };
  const map = (f: number, end: boolean): number => Math.round(place(f, end));
  const moved: { trackId: string; clip: Clip }[] = [];
  for (const t of prev.tracks) for (const c of t.clips) {
    const end = c.startFrame + c.durationFrames;
    let a = map(c.startFrame, false); let b = t.type === 'audio' && end >= prev.durationFrames ? total : map(end, true);
    if (b - a < 1) { const d = Math.min(c.durationFrames, total); a = Math.max(0, Math.min(a, total - d)); b = a + d; }
    a = Math.min(a, total - 1); b = Math.max(a + 1, Math.min(b, total));
    moved.push({ trackId: t.id, clip: resized(c, a, b - a) });
  }
  if (o.keepLengths) {
    const was = new Map(prev.tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
    for (const t of prev.tracks) {
      // 끝까지 가지 않던 음원이 새 끝에 닿으면 다음부터 배경음으로 읽힌다 — 한 프레임 앞에서 멈춘다
      const limit = t.type === 'audio' ? total - 1 : total;
      const mine = moved.filter((m) => m.trackId === t.id).sort((x, y) => x.clip.startFrame - y.clip.startFrame);
      const row = mine.map(({ clip }) => {
        const c = was.get(clip.id)!;
        const full = keepsLength(t.type, c, prev.durationFrames) ? { frames: fullFrames(c), at: Math.max(0, Math.min(place(fullPlace(c), false), limit - 1)) } : null;
        const inside = full === null || clip.startFrame + clip.durationFrames <= limit;
        return { clip: inside ? clip : resized(clip, Math.min(clip.startFrame, limit - 1), Math.max(1, limit - clip.startFrame)), was: c, keep: full && { frames: Math.min(full.frames, limit), at: full.at }, full };
      });
      if (row.every((x) => x.keep === null)) continue;
      const fit = fitRow(row, limit);
      row.forEach((x, i) => { const clip = fit?.[i] ?? x.clip; mine[i]!.clip = x.full === null ? clip : remember(clip, x.full.frames, x.full.at); });
    }
  }
  // 같은 줄에서 겹치면: 들어갈 수 있는 같은 종류의 줄, 없으면 새 줄 (먼저 시작한 클립이 제자리)
  let tracks: Track[] = prev.tracks.map((t) => ({ ...t, clips: [] }));
  for (const { trackId, clip } of [...moved].sort((x, y) => x.clip.startFrame - y.clip.startFrame)) {
    const own = tracks.find((t) => t.id === trackId)!;
    let to = own.locked || fitsOnTrack(own, clip.startFrame, clip.durationFrames) ? own : tracks.find((t) => t.type === own.type && fitsOnTrack(t, clip.startFrame, clip.durationFrames));
    if (!to) {
      to = createTrack({ id: uniqueId({ ...next, tracks }, `track-${own.type}`), type: own.type, name: own.name, zIndex: own.zIndex, hidden: own.hidden });
      tracks = [...tracks, to];
    }
    const target = to;
    tracks = tracks.map((t) => (t === target ? { ...t, clips: [...t.clips, clip] } : t));
  }
  // 줄 안의 클립 순서는 원래대로
  const rank = new Map(moved.map((m, i) => [m.clip.id, i]));
  return { ...next, tracks: tracks.map((t) => ({ ...t, clips: [...t.clips].sort((x, y) => rank.get(x.id)! - rank.get(y.id)!) })) };
}
/** 장면만 바꾸는 동작을 클립 없이 돌리고(중간에 클립이 잘리지 않게), 클립을 장면에 붙여 옮긴다 */
function withRetime<R extends OpResult>(s: ProjectSnapshot, op: (x: ProjectSnapshot) => R): R {
  const r = op({ ...s, tracks: [] });
  return (r.ok ? { ...r, snapshot: retimeClips(s, r.snapshot) } : r) as R;
}

/** 장면을 더하고 · 지우고 · 복제하면 영상 전체 길이가 손으로 바뀐 것이다: 길이 설정은 Manual (칩으로 Auto · 목표를 다시 고르면 돌아간다) */
const manualResult = <R extends OpResult>(r: R): R => (r.ok ? { ...r, snapshot: markManual(r.snapshot) } : r);
/** 장면 더하기: 고른 장면(없으면 마지막) 뒤에, 같은 내용 · 배경으로 3초 */
export function addQuickScene(s: ProjectSnapshot, after?: string): OpResult & { sceneId?: string } {
  const last = sortedScenes(s.scenes).at(-1);
  const at = after ?? last?.id;
  return manualResult(withRetime(s, (x) => addScene(x, at ? { after: at } : {})));
}
export const duplicateQuickScene = (s: ProjectSnapshot, sceneId: string): OpResult & { sceneId?: string } => manualResult(withRetime(s, (x) => duplicateScene(x, sceneId)));
/** 장면 지우기. 마지막 하나는 지우지 않는다 — 영상에는 장면이 하나 있어야 한다 */
export function removeQuickScene(s: ProjectSnapshot, sceneId: string): OpResult {
  if (!s.scenes.some((x) => x.id === sceneId)) return { ok: false, reason: 'not-found' };
  if (s.scenes.length <= 1) return { ok: false, reason: 'last-scene' };
  return manualResult(withRetime(s, (x) => removeScene(x, sceneId)));
}
/** 장면 길이 (초, 0.5초 단위로 맞춘다). 전체 길이도 그만큼 바뀐다 */
export function setQuickSceneLength(s: ProjectSnapshot, sceneId: string, seconds: number): OpResult {
  if (!Number.isFinite(seconds)) return { ok: false, reason: 'out-of-range' };
  const sec = Math.round(seconds * 2) / 2;
  const r = withRetime(s, (x) => setSceneDuration(x, sceneId, secondsToFrames(sec, s.fps)));
  return r.ok ? { ...r, snapshot: markManual(r.snapshot) } : r; // 장면 길이를 손으로 바꾸면 영상 길이는 Manual
}
export const sceneSeconds = (s: ProjectSnapshot, sc: Pick<Scene, 'durationFrames'>) => Math.round((sc.durationFrames / s.fps) * 10) / 10;
/** 이 장면을 늘릴 수 있는 최대 길이 (초) — 전체 한도 안에서 */
export const maxSceneSeconds = (s: ProjectSnapshot, sc: Pick<Scene, 'durationFrames'>) => Math.floor(((maxTotalFrames(s.fps, s.templateSlug) - s.durationFrames + sc.durationFrames) / s.fps) * 2) / 2;
export const minSceneSeconds = (s: ProjectSnapshot) => Math.ceil((editMinSceneFrames(s.fps) / s.fps) * 2) / 2;

/** 장면 이름 (비우면 그대로) */
export function renameQuickScene(s: ProjectSnapshot, sceneId: string, name: string): OpResult {
  const n = name.replace(/\s+/g, ' ').trimStart().slice(0, 60);
  return n.trim() ? updateScene(s, sceneId, { name: n }) : ok(s);
}
/** 3D 장면의 카메라 프리셋: 고친 키프레임은 버리고 프리셋 경로로 (모델 상자에 맞춰 안전한 화면에서 시작) */
export function setSceneCamera(s: ProjectSnapshot, sceneId: string, preset: CameraPreset): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  if (sc.cameraTrack.preset === preset && !sc.cameraTrack.keyframes.length) return ok(s);
  return updateScene(s, sceneId, { cameraTrack: { ...sc.cameraTrack, preset, keyframes: [] } });
}
/** 사진 장면의 움직임 (MLQ01 "gentle zoom") */
export const SCENE_MOTIONS = {
  'zoom-in': { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' }, 'zoom-out': { zoomFrom: 1.08, zoomTo: 1, easing: 'ease-in-out' }, still: null,
} as const satisfies Record<string, MediaMotion | null>;
export type SceneMotion = keyof typeof SCENE_MOTIONS;
export function sceneMotionOf(sc: Pick<Scene, 'mediaMotion'>): SceneMotion {
  const m = sc.mediaMotion;
  if (!m || m.zoomFrom === m.zoomTo) return 'still';
  return m.zoomTo > m.zoomFrom ? 'zoom-in' : 'zoom-out';
}
export function setSceneMotion(s: ProjectSnapshot, sceneId: string, motion: SceneMotion): OpResult {
  const m = SCENE_MOTIONS[motion];
  return updateScene(s, sceneId, { mediaMotion: m ? { ...m } : null });
}
/** 장면이 보여 줄 것: 모델 또는 사진 · 영상 하나 (프로젝트에 있는 파일만) */
export function setSceneSource(s: ProjectSnapshot, sceneId: string, assetId: string): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId); const a = s.assets.find((x) => x.id === assetId);
  if (!sc || !a || a.kind === 'audio') return { ok: false, reason: 'not-found' };
  if (sc.assetRefs[0] === assetId) return ok(s);
  const kind: Scene['kind'] = a.kind === 'model' ? 'model' : 'media';
  return updateScene(s, sceneId, { kind, assetRefs: [assetId], mediaMotion: kind === 'media' ? sc.mediaMotion ?? { ...SCENE_MOTIONS['zoom-in'] } : null });
}

/** 템플릿 바꾸기 미리 보기 (MLQ02): 새 스냅샷과 남는 것 · 템플릿 것으로 돌아가는 것. 'blank'는 장면 하나로 (목적 "Blank") */
export function previewTemplateSwitch(s: ProjectSnapshot, slug: MediaTemplateSlug | 'blank', o: { hasBuildSteps?: boolean; model?: ModelInfo | null; /** Build Story의 선택 */ story?: Partial<StoryOptions>; tour?: TourOptions; spots?: DirectorSpot[]; videoSeconds?: Record<string, number>; /** Technique Tutorial · Photo carousel: 사람이 고른 단계 사진 (P3) */ steps?: { photo: string | null; caption?: string; parts?: string }[]; /** Infinite Loop의 Variant */ variant?: string; /** Cinematic의 Mood (direction.atmosphere) */ atmosphere?: string; /** 영상 길이 설정 (칩으로 고른 것 — media-scene/length) */ length?: TemplateBuildOptions['length'] } = {}): { snapshot: ProjectSnapshot; kept: TemplatePart[]; reset: TemplatePart[] } {
  if (slug === 'blank') return blankSwitch(s);
  const r = applyTemplate(s, slug, 'keep-content', o);
  return { snapshot: r.snapshot, kept: r.kept, reset: r.reset };
}
/**
 * 빈 모습으로: 장면은 전체 길이의 장면 하나(모델이 있으면 모델 · 돌기, 없으면 첫 사진), 템플릿 없음.
 * 글자 · 음원 · 자산 · 작품 정보 · 비율 · 길이 · 배경은 그대로
 */
function blankSwitch(s: ProjectSnapshot): { snapshot: ProjectSnapshot; kept: TemplatePart[]; reset: TemplatePart[] } {
  const first = sortedScenes(s.scenes)[0];
  const model = s.scenes.find((x) => x.kind === 'model' && x.assetRefs[0])?.assetRefs[0] ?? s.assets.find((a) => a.kind === 'model')?.id;
  // 사진이 없으면 영상 (영상만 있는 프로젝트가 빈 3D 장면이 되지 않게). 로고처럼 얹는 그림으로만 쓰는 사진은 장면에 넣지 않는다 (applyTemplate과 같다)
  const inScenes = new Set(s.scenes.flatMap((x) => x.assetRefs));
  const overlayOnly = new Set(s.tracks.flatMap((t) => (t.type === 'overlay' ? t.clips.map((c) => c.assetId) : [])).concat(backgroundImageIds(s)).filter((id): id is string => !!id && !inScenes.has(id)));
  const photo = s.assets.find((a) => a.kind === 'image' && !overlayOnly.has(a.id))?.id;
  const pic = photo ?? s.assets.find((a) => a.kind === 'video')?.id;
  const media = !model && !!pic;
  const scene = createScene({
    id: 'scene-1', name: 'Scene 1', durationFrames: Math.min(s.durationFrames, Math.round(lengthCustomMaxSecondsFor(null) * s.fps)), kind: media ? 'media' : 'model', assetRefs: model ? [model] : pic ? [pic] : [],
    ...(first ? { environment: first.environment } : {}), mediaMotion: media && photo ? { ...SCENE_MOTIONS['zoom-in'] } : null,
    // 모델은 상자 기준 맞춤으로 (템플릿 장면과 같다): 남은 글자를 피하고 긴 · 납작한 모델도 화면을 채운다 — 맞춤 없는 예전 경계구 맞춤은 글자 위에 모델을 둔다
    cameraTrack: media ? { preset: null, options: { ...DEFAULT_CAMERA_OPTIONS }, keyframes: [] } : { preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS, fill: DIRECTION_CONFIG.fill.target }, keyframes: [] },
  });
  // 템플릿의 샷 계획 · 디테일 칸 · 보여주기용 조립은 빈 모습에 없다 (정면 · 스타일은 사람이 고른 것이라 남는다)
  // 사람이 고른 값(carry — 정면 · 스타일 · Mood · Feel · 효과음)만 남는다. 보여주기용 조립 스위치(visualBuild · buildFirst)도 빈 모습에는 없다
  const { visualBuild: _v, buildFirst: _b, ...dir } = carriedDirection(s.direction);
  void _v; void _b;
  const direction = s.direction ? (Object.keys(dir).length === 1 && dir.frontYawDeg === null ? undefined : dir) : undefined;
  // 조립(본편 600초)에서 나오면 템플릿 없음의 한도(180초)에 맞춘다 — 목표 길이도 같이
  const bodyMax = lengthCustomMaxSecondsFor(null);
  const length = s.length?.mode === 'target' && s.length.seconds !== undefined && s.length.seconds > bodyMax ? { ...s.length, seconds: bodyMax } : s.length;
  const laid = layoutScenes({ ...s, scenes: [scene], templateSlug: null, direction, ...(length ? { length } : {}) });
  const snapshot = laid.durationFrames < s.durationFrames ? fitClipsToTotal(laid) : laid; // 줄어든 끝을 넘는 글자 · 음악은 끝 안으로
  if (!direction) delete snapshot.direction;
  const has = (type: Track['type']) => s.tracks.some((t) => t.type === type && t.clips.length > 0);
  const kept: TemplatePart[] = [];
  if (has('text')) kept.push('text');
  if (has('overlay')) kept.push('overlays');
  if (has('audio')) kept.push('music');
  if (s.assets.length) kept.push('assets');
  kept.push('work-info', 'aspect', 'length', 'background');
  // 사람이 고른 카메라 경로(Quick "Camera path")는 장면 하나로 돌아가며 Auto가 된다 — 있었으면 알림에 말한다
  const paths = s.scenes.some((x) => x.cameraTrack.options.path);
  return { snapshot, kept, reset: ['scenes', 'camera', 'model-animation', 'transitions', ...(paths ? ['camera-path' as const] : [])] };
}

/**
 * 미리보기에서 조립을 보이는 법: 뷰어는 "n단계까지" 만 그릴 수 있다 — 지금 놓인 부품 수만큼 단계 순서로 센 단계를 돌려준다.
 * 단계 정보가 없거나 조립 중이 아니면 null (완성 모습)
 */
export function assemblyStep(steps: (number | null | undefined)[], model: { assembled: number | null; instances: Record<string, { visible: boolean }> } | null): number | null {
  if (!model || model.assembled === null) return null;
  const known = steps.filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
  if (!known.length) return null;
  // 조립이 끝나도 뒤 단계를 숨긴 장면(디렉터의 조립 소개)은 그 단계까지
  const hidden = Object.values(model.instances).filter((i) => !i.visible).length;
  if (model.assembled >= 1 && !hidden) return null;
  const placed = Math.max(0, steps.length - hidden);
  return placed === 0 ? known[0]! - 1 : known[Math.min(placed, known.length) - 1]!;
}

// ── 자동 저장
export type SaveState = 'saved' | 'saving' | 'conflict' | 'error';
export type SaveResult = { ok: true; revision: number } | { ok: false; code: 'not_found' | 'invalid' | 'conflict' | 'rate_limited'; current?: { revision: number; snapshot: ProjectSnapshot } };
/** 저장이 너무 잦다고(rate_limited) 하면 이만큼 기다렸다가 다시 보낸다 — 그동안 "Saving…", 편집은 그대로 남는다 */
export const SAVE_RETRY_MS = 5_000;

/**
 * 저장 응답을 받은 뒤: 받아들여졌으면 보낸 상태를 저장된 것으로 (그 사이 고친 것은 dirty로 남아 다시 저장된다).
 * 충돌이면 mergeConflict로 — 내용이 같으면 서버 revision만 받고, 다르면 conflict (덮어쓰지 않는다). 너무 잦으면(rate_limited) 그대로 두고 다시 저장
 */
export function afterSave(h: History<ProjectSnapshot>, sent: ProjectSnapshot, r: SaveResult): { history: History<ProjectSnapshot>; state: SaveState; latest: { revision: number; snapshot: ProjectSnapshot } | null } {
  if (r.ok) return { history: markSaved(h, sent, r.revision), state: 'saved', latest: null };
  if (r.code === 'rate_limited') return { history: h, state: 'saving', latest: null }; // 고친 것은 그대로 (dirty) — 조금 뒤 다시 저장
  if (r.code !== 'conflict' || !r.current) return { history: h, state: 'error', latest: null };
  const m = mergeConflict({ baseRevision: h.baseRevision, snapshot: h.present, dirty: h.present !== h.saved }, r.current);
  if (m.kind === 'clean' && m.action === 'take-remote') {
    const same = sameContent(h.present, r.current.snapshot);
    return { history: same ? markSaved(h, h.present, r.current.revision) : takeLatest(h, r.current), state: 'saved', latest: null };
  }
  return { history: h, state: 'conflict', latest: r.current };
}
/** 충돌에서 "최신 불러오기": 서버 것으로 바꾸고 이력을 비운다 */
export const takeLatest = (h: History<ProjectSnapshot>, latest: { revision: number; snapshot: ProjectSnapshot }) => resetHistory(h, latest.snapshot, latest.revision);
