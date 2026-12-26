// "조립" 템플릿의 조립 속도 슬라이더 (설계 4.1 — Make it yours · Motion). 값은 장면의 시퀀스 설정 speed에 남는다 (새 필드 없음). 순수 · 결정적 — 편집기가 그대로 쓴다.
//   Auto   : 조립 구간 = 자연 길이 ÷ 속도 (영상 길이가 바뀐다). 길이와 조립 내용만 템플릿을 그 속도로 만든 것에서 가져오고, 나머지(전환 · 조명 · 카메라 · 글자 · 음악 · 마커)는 지금 것을 새 길이에 맞춰 옮긴다.
//            효과음 · 내레이션은 길이를 두고 시작만 옮기고, 직접 넣은 자막은 표시 시간이 줄지 않는다 (영상 끝까지 가는 배경 음악은 새 끝까지).
//   Target : 길이가 속도를 정한다 (바꾸지 않는다).
//   Manual : 장면 길이는 사람 것 — 조립 장면의 트랙 · 구도만 다시 만든다. 속도를 올리면 조립이 먼저 끝나고 완성 모습이 남는다 (1 미만은 없다).
import { ASM_PACE, ASM_SLUG, asmSpeedFrom, asmStyleFrom } from '../media-assembly-config';
import { retimeClips } from '../media-quick';
import { ASSEMBLY_GROUPS_CONFIG } from '../media-assembly-groups-config';
import { asmGroupsOf, asmHoldMaxSpeed, asmMaxSpeed, asmSafeSeconds, asmSpeedOf, assemblyCapSeconds, naturalAssemblySeconds, slowScaleOf } from './assembly';
import { groupWarnings, recommendGroups, sanitizeGroups, type AssemblyGroup, type GroupWarning } from './assembly-sequence';
import { naturalSpreadSeconds } from './assembly-spread';
import type { ModelInfo } from './evaluate';
import { lengthOf } from './length-mode';
import { withGainKeys } from './gain-keys';
import { setSceneDuration, type OpResult } from './ops';
import { anchorEndingTexts } from './ending-anchor';
import { assemblyTracksOf, hasSequence, sequenceContextOf, setSceneSequence, setSnapshotSceneSequence } from './scene-sequence';
import { sortedScenes, type Clip, type ProjectSnapshot, type Scene } from './schema';
import { previewTemplateSwitchStyled } from './style';

export type AsmPaceView = {
  mode: 'auto' | 'target' | 'manual';
  value: number; min: number; max: number; step: number;
  /** 조립이 걸리는 시간 (초): Auto = 조립 장면 길이 · Manual = 마지막 부품이 놓일 때까지 */
  seconds: number;
  /** 사람이 정한 길이(Target · Manual 장면)가 이 모델에서 부품이 서로 뚫지 않는 길이보다 짧다 — 길이는 맞추고 편집기에만 한 줄 알린다 */
  overlap: boolean;
  /** 느린 쪽 끝(min)이 길이 한도 때문에 ASM_PACE.min보다 올라가 있다 — 그보다 느리게 하면 본편 한도에 걸려 느려지지 않는다 (화면이 알린다) */
  slowLimited: boolean;
};
const assemblySceneOf = (s: ProjectSnapshot): Scene | undefined => s.scenes.find((x) => x.sequence && hasSequence(x));

/** 슬라이더에 보일 값. 조립 템플릿이 아니거나 조립 장면이 없으면 null. model을 주면 "설명서처럼"의 빠른 쪽 끝이 그 모델의 값이 된다 (asmMaxSpeed) */
export function asmPaceView(s: ProjectSnapshot, model: ModelInfo | null = null): AsmPaceView | null {
  const sc = s.templateSlug === ASM_SLUG ? assemblySceneOf(s) : undefined;
  if (!sc) return null;
  const { mode, fullBuild } = lengthOf(s); const style = asmStyleFrom(s.direction?.motion?.variant);
  const slow = mode === 'auto' && model ? asmMinSpeed(model, { fps: s.fps, style, groups: asmGroupsOf(s), ...(fullBuild ? { fullBuild } : {}) }) : null;
  const min = mode === 'manual' ? ASM_PACE.default : slow ? slow.min : ASM_PACE.min;
  const frames = mode === 'manual' ? Math.max(0, ...assemblyTracksOf(sc).map((t) => t.startFrame + t.durationFrames)) : sc.durationFrames;
  const guided = style === 'guided';
  const sceneSeconds = sc.durationFrames / s.fps;
  const max = !guided || mode === 'target' ? ASM_PACE.max : mode === 'manual' ? asmHoldMaxSpeed(model, sceneSeconds) : asmMaxSpeed(model, { fps: s.fps, ...(fullBuild ? { fullBuild } : {}) });
  const overlap = guided && mode !== 'auto' && !!model && sceneSeconds < asmSafeSeconds(model);
  return { mode, value: Math.min(max, Math.max(min, asmSpeedOf(s))), min, max, step: ASM_PACE.step, seconds: Math.max(1, Math.round(frames / s.fps)), overlap, slowLimited: !!slow?.limited };
}

const slowMemo = new WeakMap<ModelInfo, Map<string, WeakMap<object, { min: number; limited: boolean }>>>(); const NO_GROUPS = {};
/**
 * Auto의 느린 쪽 끝: 조립 구간(자연 길이 ÷ 속도)이 본편 한도 안에 드는 가장 느린 칸 — 그보다 느리게 하면 길이가 한도에 막혀 느려지지 않는다.
 * limited = 한도 때문에 ASM_PACE.min까지 못 내려간다. 모델 · 덩어리마다 한 번만 잰다
 */
export function asmMinSpeed(model: ModelInfo, o: { fps: number; style: string; groups?: AssemblyGroup[] | null; fullBuild?: boolean }): { min: number; limited: boolean } {
  if (!model.instances.length) return { min: ASM_PACE.min, limited: false };
  const key = `${o.fps}|${o.style}|${o.fullBuild === true}`; const byKey = slowMemo.get(model) ?? new Map<string, WeakMap<object, { min: number; limited: boolean }>>(); slowMemo.set(model, byKey);
  const byGroups = byKey.get(key) ?? new WeakMap<object, { min: number; limited: boolean }>(); byKey.set(key, byGroups);
  const hit = byGroups.get(o.groups ?? NO_GROUPS); if (hit) return hit;
  const cap = assemblyCapSeconds(); const groups = o.groups?.length ? { groups: o.groups } : {};
  const nat = o.style === 'exploded' ? naturalSpreadSeconds(model, o.fps, groups) : naturalAssemblySeconds(model, o.fullBuild === true, { fps: o.fps, ...groups });
  let min: number = ASM_PACE.default;
  for (let v: number = ASM_PACE.min; v < ASM_PACE.default - 1e-9; v += ASM_PACE.step) if (nat / v <= cap + 1e-9) { min = v; break; }
  const out = { min, limited: min > ASM_PACE.min }; byGroups.set(o.groups ?? NO_GROUPS, out); return out;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 편집기의 시퀀스 칸에서 고른 것 (종류 · 속도 아닌 설정 · 섞기). 템플릿이 만든 것과 같은지 볼 때 쓴다 */
const picked = (sc: Scene): string => {
  const { speed: _speed, groups: _groups, ...rest } = sc.sequence!.settings ?? {}; void _speed; void _groups; // 속도 · 덩어리는 템플릿이 만든다 (조립 섹션의 값)
  return JSON.stringify([sc.sequence!.kind, !!sc.sequence!.scoped, Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)), assemblyTracksOf(sc)[0]?.seed]);
};

/** 템플릿이 만든 조립 내용(조립 트랙 · 구도 · 초점)을 지금 장면에 얹는다. 카메라 · 렌즈의 나머지 설정은 그대로 (사람이 끈 구도 · 초점은 다시 켜지 않는다) */
function takeAssembly(sc: Scene, want: Scene): Scene {
  const options = { ...sc.cameraTrack.options };
  if (options.shots) { if (want.cameraTrack.options.shots) options.shots = want.cameraTrack.options.shots; else delete options.shots; }
  const focus = want.lens?.dof?.focus;
  return {
    ...sc, sequence: want.sequence!, cameraTrack: { ...sc.cameraTrack, options },
    animationTracks: [...assemblyTracksOf(want), ...sc.animationTracks.filter((a) => a.kind !== 'assemble')],
    ...(sc.lens?.dof && focus ? { lens: { ...sc.lens, dof: { ...sc.lens.dof, focus } } } : {}),
  };
}

/** 시퀀스 칸에서 고른 장면: 고른 종류 · 설정 그대로 새 길이에 다시 만든다 (템플릿처럼 속도가 1이 아니면 길이를 채운다). 만들 수 없으면 null */
function rebuildPicked(s: ProjectSnapshot, sc: Scene, speed: number, model: ModelInfo): Scene | null {
  const next = setSceneSequence(sc, { settings: { speed: undefined } }, { ...sequenceContextOf(s, model), ...(speed !== ASM_PACE.default ? { target: true } : {}), ...(speed < 1 ? { timeScale: slowScaleOf(speed) } : {}) });
  if (!next?.sequence || speed === ASM_PACE.default) return next;
  return { ...next, sequence: { ...next.sequence, settings: { ...next.sequence.settings, speed } } };
}

/** 마커와 음악의 볼륨 점도 화면을 따라간다: 있던 장면 안의 같은 비율 자리로 (retimeClips의 클립과 같은 규칙 — 볼륨 점을 잘라 내지 않아 되돌리면 돌아온다) */
function movePoints(prev: ProjectSnapshot, next: ProjectSnapshot): ProjectSnapshot {
  const old = sortedScenes(prev.scenes);
  const at = (frame: number): number => {
    const o = old.find((x) => frame < x.startFrame + x.durationFrames) ?? old.at(-1)!;
    const n = next.scenes.find((x) => x.id === o.id)!;
    return n.startFrame + Math.round((frame - o.startFrame) * (n.durationFrames / o.durationFrames));
  };
  const had = new Map(prev.tracks.flatMap((t) => t.clips.flatMap((c) => (c.gainKeys?.length ? [[c.id, c] as const] : []))));
  const keys = (c: Clip): Clip => {
    const was = had.get(c.id); if (!was || was.durationFrames === c.durationFrames) return c; // 길이를 둔 음원의 점은 소리를 따라간다
    // 끝까지 가는 배경음은 화면의 자리를, 줄이거나 되돌린 효과음 · 내레이션은 클립 안의 같은 비율 자리를 따라간다
    const bed = was.startFrame + was.durationFrames >= prev.durationFrames;
    const to = (frame: number) => (bed ? at(was.startFrame + frame) - c.startFrame : Math.round(frame * (c.durationFrames / was.durationFrames)));
    const moved = was.gainKeys!.map((k) => ({ frame: clamp(to(k.frame), 0, c.durationFrames), gain: k.gain }));
    return withGainKeys(c, moved.filter((k, i) => i === 0 || k.frame > moved[i - 1]!.frame));
  };
  return {
    ...next, tracks: had.size ? next.tracks.map((t) => ({ ...t, clips: t.clips.map(keys) })) : next.tracks,
    ...(prev.markers?.length ? { markers: prev.markers.map((m) => ({ ...m, frame: Math.min(next.durationFrames - 1, at(m.frame)) })) } : {}),
  };
}

/**
 * Auto에서 속도만 바꾼다: built(템플릿을 그 속도로 만든 것)에서 장면 길이와 조립 내용만 가져온다.
 * 장면별 설정(전환 · 조명 · 배경 · 카메라 · 렌즈)은 지금 것, 글자 · 음악 · 마커는 장면에 붙여 옮긴다 (글자를 새로 넣지 않는다 — 되돌리면 제자리)
 */
function retimeAssembly(s: ProjectSnapshot, built: ProjectSnapshot, speed: number, model: ModelInfo): OpResult {
  const wanted = new Map(built.scenes.map((x) => [x.id, x]));
  let x: ProjectSnapshot = { ...s, tracks: [] }; // 클립은 장면 길이를 다 바꾼 뒤에 한 번에 옮긴다
  for (const sc of s.scenes) {
    const to = wanted.get(sc.id)?.durationFrames;
    if (to === undefined || to === sc.durationFrames) continue;
    const r = setSceneDuration(x, sc.id, to); if (!r.ok) return r;
    x = r.snapshot;
  }
  const scenes = x.scenes.map((sc) => {
    const want = wanted.get(sc.id);
    if (!sc.sequence || !hasSequence(sc) || !want?.sequence) return sc;
    const was = s.scenes.find((y) => y.id === sc.id)!;
    return (picked(was) === picked(want) ? null : rebuildPicked(s, sc, speed, model)) ?? takeAssembly(sc, want);
  });
  return { ok: true, snapshot: anchorEndingTexts(movePoints(s, retimeClips(s, { ...x, scenes }, { keepLengths: true }))) };
}

/** 조립 속도를 바꾼 새 스냅샷 (한 번의 편집 = 되돌리기 한 단계). Target이거나 조립 템플릿이 아니면 out-of-range · 만들 수 없으면 not-found (아무것도 바꾸지 않는다) */
export function setAsmSpeed(s: ProjectSnapshot, speed: number, c: { model: ModelInfo; hasBuildSteps?: boolean }): OpResult {
  const view = asmPaceView(s, c.model);
  if (!view || view.mode === 'target') return { ok: false, reason: 'out-of-range' };
  const v = clamp(asmSpeedFrom(speed), view.min, view.max);
  if (view.mode === 'manual') return setSnapshotSceneSequence(s, assemblySceneOf(s)!.id, { settings: { speed: v === ASM_PACE.default ? undefined : v } }, c.model);
  const r = previewTemplateSwitchStyled(s, ASM_SLUG, { model: c.model, ...(c.hasBuildSteps !== undefined ? { hasBuildSteps: c.hasBuildSteps } : {}), variant: asmStyleFrom(s.direction?.motion?.variant), asmSpeed: v });
  return r.snapshot.templateSlug === ASM_SLUG ? retimeAssembly(s, r.snapshot, v, c.model) : { ok: false, reason: 'not-found' };
}

// ── 조립 덩어리 (assembly-sequence/groups — 2026-12-25): 편집기가 그대로 쓴다. 저장 = 조립 장면의 시퀀스 설정 groups ──

export type AsmGroupsView = {
  /** 저장된 덩어리가 있는가 (없으면 groups는 추천 — 그대로 두면 자동 순서와 같다) */
  stored: boolean;
  groups: AssemblyGroup[];
  /** 지금 순서가 받침을 어기는 곳 (덩어리마다 — 엔진은 순서를 바꾸지 않는다) */
  warnings: GroupWarning[];
  /** 덩어리 수의 위쪽 · 고를 수 있는 속도 · 고정 각도의 높이 범위 */
  maxGroups: number; speeds: readonly number[]; elevationDeg: { min: number; max: number };
};
/** 화면에 보일 덩어리: 저장된 것, 없으면 추천. 조립 템플릿이 아니거나 조립 장면이 없으면 null */
export function asmGroupsView(s: ProjectSnapshot, model: ModelInfo): AsmGroupsView | null {
  if (s.templateSlug !== ASM_SLUG || !assemblySceneOf(s)) return null;
  const stored = asmGroupsOf(s); const groups = stored ?? recommendGroups(model);
  return { stored: !!stored, groups, warnings: stored ? groupWarnings(model, stored) : [], maxGroups: ASSEMBLY_GROUPS_CONFIG.maxGroups, speeds: ASSEMBLY_GROUPS_CONFIG.speeds, elevationDeg: { ...ASSEMBLY_GROUPS_CONFIG.elevationDeg } };
}
/**
 * 덩어리를 바꾼 새 스냅샷 (한 번의 편집 = 되돌리기 한 단계). null = 지운다 (자동 순서).
 * Auto · Target: 템플릿을 그 덩어리로 다시 만든 것에서 길이와 조립 내용만 가져온다 (속도를 바꿀 때와 같은 경로 — 덩어리 속도 · 고정 각도의 틈만큼 Auto 길이가 달라진다).
 * Manual: 장면 길이는 사람 것 — 조립 장면의 트랙 · 구도만 다시 만든다. 조립 템플릿이 아니거나 만들 수 없으면 not-found
 */
export function setAsmGroups(s: ProjectSnapshot, groups: readonly AssemblyGroup[] | null, c: { model: ModelInfo; hasBuildSteps?: boolean }): OpResult {
  const sc = s.templateSlug === ASM_SLUG ? assemblySceneOf(s) : undefined;
  if (!sc) return { ok: false, reason: 'not-found' };
  const next = groups ? sanitizeGroups(groups) ?? null : null;
  if (lengthOf(s).mode === 'manual') return setSnapshotSceneSequence(s, sc.id, { settings: { groups: next ?? undefined } }, c.model);
  const r = previewTemplateSwitchStyled(s, ASM_SLUG, { model: c.model, ...(c.hasBuildSteps !== undefined ? { hasBuildSteps: c.hasBuildSteps } : {}), variant: asmStyleFrom(s.direction?.motion?.variant), asmGroups: next });
  return r.snapshot.templateSlug === ASM_SLUG ? retimeAssembly(s, r.snapshot, asmSpeedOf(s), c.model) : { ok: false, reason: 'not-found' };
}
