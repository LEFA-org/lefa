// 부품 숨기기 · X-ray · 라벨 (ML-102). 순수 — 편집기는 결과를 update-scene · 스냅샷 하나(되돌리기 한 단계)로 넣고, 미리보기 · 내보내기는 같은 evaluate()로 그린다.
// 스키마는 그대로 쓴다 (새 종류를 만들지 않는다):
//  - 숨기기 = 'keyframes' 애니메이션의 visible:false 키프레임, X-ray = 같은 애니메이션의 opacity 키프레임 (대상마다 하나, 장면 로컬 프레임 0).
//    track.targetIds는 키프레임 대상과 같게 둔다 (타임라인 · 모델 버전 바꾸기가 대상을 본다). 모델 전체는 ALL_PARTS ('*')
//  - 라벨 = targetIds가 있는 text 클립. 글자 상자는 그대로 두고, 프레임마다 그 부품의 화면 위치까지 선을 긋는다 (./part-labels, evaluate의 OverlayState.leader)
import { MEDIA_CONFIG } from '../media-config';
import { ALL_PARTS } from './evaluate';
import { createAnimationTrack, createClip, uniqueId, type OpResult } from './ops';
import { MOTION_EDIT_CONFIG, type MotionResult } from './motion-edit';
import type { Point } from './part-labels';
import { secondsToFrames, type AnimationTrack, type Box, type Clip, type Keyframe, type MediaAspect, type ProjectSnapshot, type TextStyle } from './schema';
import { addClipToFreeTrack, clampToSafe, lineHeightFrac, spanAt } from './text-edit';

/** TBD — 사람이 정하지 않은 임시값 */
export const PART_EFFECT_CONFIG = {
  /** 새 X-ray의 불투명도 (0 = 다 비침, 1 = 그대로) */
  xrayOpacity: 0.25,
  /** X-ray 불투명도 범위 (편집 칸) */
  xrayRange: { min: 0.05, max: 0.9 },
  /** 새 라벨이 보이는 시간 (초) */
  labelSeconds: 3,
  /** 라벨 글자 (짧은 변 1080 기준 px) */
  labelStyle: { size: 40, weight: 700, align: 'left' } as const,
  /** 라벨 상자 폭 (안전영역 폭에 대한 비율) */
  labelWidth: 0.42,
  /** 상자와 부품 사이 (화면 짧은 변에 대한 비율) */
  labelGap: 0.08,
  /** 라벨 글자 길이 */
  labelMaxChars: 120,
} as const;

export type PartEffect = 'hide' | 'xray';
export const PART_EFFECTS = ['hide', 'xray'] as const satisfies readonly PartEffect[];
export const PART_EFFECT_NAME: Record<PartEffect, string> = { hide: 'Hide', xray: 'X-ray' };

/** 숨기기 · X-ray 애니메이션인지 ('keyframes' 중 visible:false 키프레임만 · opacity 키프레임만 가진 것). 아니면 null */
export function partEffectOf(a: Pick<AnimationTrack, 'kind' | 'keyframes'>): PartEffect | null {
  if (a.kind !== 'keyframes' || !a.keyframes.length) return null;
  if (a.keyframes.every((k) => k.property === 'visible' && k.value === false)) return 'hide';
  if (a.keyframes.every((k) => k.property === 'opacity' && typeof k.value === 'number')) return 'xray';
  return null;
}
/** X-ray 불투명도 (첫 키프레임 값) */
export const xrayOpacityOf = (a: Pick<AnimationTrack, 'keyframes'>): number => (typeof a.keyframes[0]?.value === 'number' ? (a.keyframes[0].value as number) : PART_EFFECT_CONFIG.xrayOpacity);

const clampOpacity = (v: number) => Math.max(PART_EFFECT_CONFIG.xrayRange.min, Math.min(PART_EFFECT_CONFIG.xrayRange.max, v));
/** 효과의 키프레임: 대상마다 하나 (대상이 없으면 모델 전체) */
export function effectKeyframes(effect: PartEffect, targetIds: string[], opacity: number = PART_EFFECT_CONFIG.xrayOpacity): Keyframe[] {
  const targets = targetIds.length ? [...new Set(targetIds)] : [ALL_PARTS];
  return targets.map((targetId): Keyframe => (effect === 'hide'
    ? { targetId, property: 'visible', frame: 0, value: false, easing: 'linear' }
    : { targetId, property: 'opacity', frame: 0, value: clampOpacity(opacity), easing: 'linear' }));
}

const findScene = (s: ProjectSnapshot, id: string) => s.scenes.find((x) => x.id === id) ?? null;
const fail = (reason: 'not-found' | 'out-of-range' | 'locked') => ({ ok: false as const, reason });

/** 숨기기 · X-ray 더하기: 재생 헤드에서 시작 (모델 애니메이션과 같은 길이 규칙). 숨기기는 대상이 있어야 한다 — 모델 전체를 숨기면 장면이 빈다 */
export function addPartEffect(snapshot: ProjectSnapshot, sceneId: string, effect: PartEffect, localFrame: number, targetIds: string[]): MotionResult<AnimationTrack[]> & { id?: string } {
  const sc = findScene(snapshot, sceneId); if (!sc) return fail('not-found');
  if (sc.kind !== 'model' || (effect === 'hide' && !targetIds.length)) return fail('out-of-range');
  const len = Math.max(1, Math.min(sc.durationFrames, secondsToFrames(MOTION_EDIT_CONFIG.newAnimationSeconds, snapshot.fps)));
  const start = Math.max(0, Math.min(sc.durationFrames - len, Math.round(localFrame)));
  const id = uniqueId(snapshot, 'anim');
  const a = createAnimationTrack({ id, kind: 'keyframes', name: PART_EFFECT_NAME[effect], startFrame: start, durationFrames: len, targetIds: [...new Set(targetIds)], keyframes: effectKeyframes(effect, targetIds) });
  return { ok: true, value: [...sc.animationTracks, a], id };
}

/** 숨기기 · X-ray 고치기: 종류 · 대상 · 불투명도 (키프레임을 다시 만든다). 시간은 updateAnimation으로 */
export function updatePartEffect(snapshot: ProjectSnapshot, sceneId: string, id: string, patch: { effect?: PartEffect; targetIds?: string[]; opacity?: number }): MotionResult<AnimationTrack[]> {
  const sc = findScene(snapshot, sceneId); const a = sc?.animationTracks.find((x) => x.id === id);
  if (!sc || !a) return fail('not-found');
  const now = partEffectOf(a); if (!now) return fail('not-found');
  if (a.locked) return fail('locked');
  const effect = patch.effect ?? now; const targetIds = patch.targetIds ? [...new Set(patch.targetIds)] : a.targetIds;
  if (effect === 'hide' && !targetIds.length) return fail('out-of-range');
  if (patch.opacity !== undefined && !Number.isFinite(patch.opacity)) return fail('out-of-range');
  const opacity = patch.opacity ?? xrayOpacityOf(a);
  const name = a.name === PART_EFFECT_NAME[now] ? PART_EFFECT_NAME[effect] : a.name;
  const next: AnimationTrack = { ...a, name, targetIds, keyframes: effectKeyframes(effect, targetIds, opacity) };
  return { ok: true, value: sc.animationTracks.map((x) => (x === a ? next : x)) };
}

// ── 라벨 ──
/**
 * 새 라벨 상자: 그 점의 위쪽(위가 좁으면 아래), 점이 화면 오른쪽 반이면 왼쪽으로 — 안전영역 안으로 민다 (SNS 화면이 가리는 자리에 걸치지 않게).
 * 점을 모르면 안전영역 위 가운데
 */
export function labelBox(aspect: MediaAspect, anchor: Point | null, size: number = PART_EFFECT_CONFIG.labelStyle.size): Box {
  const [W, H] = MEDIA_CONFIG.image.size[aspect];
  const h = lineHeightFrac(aspect, size);
  const z = clampToSafe(aspect, { x: 0, y: 0, w: 1, h: 1 });
  const w = z.w * PART_EFFECT_CONFIG.labelWidth;
  if (!anchor) return clampToSafe(aspect, { x: z.x + (z.w - w) / 2, y: z.y, w, h });
  const gx = (PART_EFFECT_CONFIG.labelGap * Math.min(W, H)) / W, gy = (PART_EFFECT_CONFIG.labelGap * Math.min(W, H)) / H;
  const x = anchor.x > 0.5 ? anchor.x - gx - w : anchor.x + gx;
  const above = anchor.y - gy - h;
  const y = above >= z.y ? above : anchor.y + gy;
  return clampToSafe(aspect, { x, y, w, h });
}

/** text 클립이 라벨인지 (가리키는 부품이 있다) */
export const isLabel = (c: Pick<Clip, 'type' | 'targetIds'>) => c.type === 'text' && c.targetIds.length > 0;

/**
 * 라벨 더하기: frame(전역)에서 PART_EFFECT_CONFIG.labelSeconds 동안, 그 부품을 가리키는 글자 (직접 쓴 글자 — 비면 숨는다).
 * anchor는 지금 프레임에서 부품의 화면 위치 (상자를 그 옆에 놓는다). 겹치지 않는 글자 트랙, 없으면 "Labels" 트랙
 */
export function addPartLabel(s: ProjectSnapshot, frame: number, targetIds: string[], text: string, o: { anchor?: Point | null; color?: string } = {}): OpResult & { clipId?: string; trackId?: string } {
  const content = text.trim().slice(0, PART_EFFECT_CONFIG.labelMaxChars);
  if (!targetIds.length || !content) return { ok: false, reason: 'out-of-range' };
  const st = PART_EFFECT_CONFIG.labelStyle;
  const style: TextStyle = { size: st.size, weight: st.weight, align: st.align, color: o.color ?? '#161616' };
  const span = spanAt(s, frame, PART_EFFECT_CONFIG.labelSeconds);
  const clip = createClip({
    id: uniqueId(s, 'label'), type: 'text', ...span, targetIds: [...new Set(targetIds)],
    fadeInFrames: Math.min(secondsToFrames(0.2, s.fps), Math.floor(span.durationFrames / 3)),
    box: labelBox(s.aspect, o.anchor ?? null, st.size), text: { binding: 'custom', content }, textStyle: style,
  });
  return addClipToFreeTrack(s, clip, 'Labels');
}

/** 라벨이 가리키는 것 · 글자 고치기 (그 클립만). 대상을 비우면 거절 — 라벨이 아니라 그냥 글자가 되니 Text 패널에서 */
export function updatePartLabel(s: ProjectSnapshot, clipId: string, patch: { targetIds?: string[]; text?: string }): OpResult {
  const t = s.tracks.find((x) => x.clips.some((c) => c.id === clipId)); const c = t?.clips.find((x) => x.id === clipId);
  if (!t || !c || !isLabel(c)) return { ok: false, reason: 'not-found' };
  if (t.locked || c.locked) return { ok: false, reason: 'locked' };
  if (patch.targetIds && !patch.targetIds.length) return { ok: false, reason: 'out-of-range' };
  const content = patch.text === undefined ? null : patch.text.trim().slice(0, PART_EFFECT_CONFIG.labelMaxChars);
  if (content === '') return { ok: false, reason: 'out-of-range' };
  const next: Clip = { ...c, ...(patch.targetIds ? { targetIds: [...new Set(patch.targetIds)] } : {}), ...(content !== null ? { text: { binding: 'custom', content } } : {}) };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((x) => (x === t ? { ...x, clips: x.clips.map((y) => (y === c ? next : y)) } : x)) } };
}
