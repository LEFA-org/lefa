// 장면 하나의 조립 시퀀스 읽기 · 바꾸기 (순수 — 서버 템플릿 · 편집기가 같이 쓴다). 조립 시퀀스 모듈(./assembly-sequence)의 종류 · 설정을 장면에 남기고(Scene.sequence), 바꾸면 그 장면의 조립 트랙 · 구도만 다시 만든다.
// 글자 · 배경 · 길이 · 사람이 만든 카메라 키프레임 · 다른 종류의 트랙(키프레임 · 하이라이트)은 건드리지 않는다. 종류 목록 · 라벨 · 설정 범위는 레지스트리(listSequences)에서 읽는다 — 새 모듈이 등록되면 편집기가 그대로 따라온다.
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { DIRECTION_CONFIG } from '../media-direction-config';
import { ASM_SLUG } from '../media-assembly-config';
import { buildSequence, isSequenceKind, listSequences, sanitizeSettings, sequenceSpec, type AssemblySequence, type SequenceKind, type SequenceSettings, type SequenceSpec } from './assembly-sequence';
import type { ModelInfo } from './evaluate';
import type { OpResult } from './ops';
import type { AnimationTrack, CameraShot, FocusKey, ProjectSnapshot, Scene, SceneSequenceMeta } from './schema';

/** 레지스트리에 모듈이 없는 저장값의 안전한 기본 종류 */
export const FALLBACK_SEQUENCE_KIND: SequenceKind = 'sequential';
/** 종류가 바뀔 때 버리는 설정: 뜻이 모듈마다 다르다 (distance = Sequential은 모델 대각선 비율 · Exploded는 분해 간격 배수) */
const KIND_BOUND_SETTINGS = ['start', 'distance', 'direction', 'stagger'] as const;

const isAssemble = (a: AnimationTrack) => a.kind === 'assemble' && !a.unplaced;
/** 이 장면에서 실제로 움직이는 조립 트랙 (아직 놓이지 않은 부품을 가리는 트랙은 뺀다) */
export const assemblyTracksOf = (scene: Pick<Scene, 'animationTracks'>): AnimationTrack[] => scene.animationTracks.filter(isAssemble);
export const hasSequence = (scene: Pick<Scene, 'kind' | 'animationTracks'>): boolean => scene.kind === 'model' && assemblyTracksOf(scene).length > 0;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** 저장된 장면의 시퀀스: 남긴 종류가 레지스트리에 있으면 그것(설정은 spec으로 거른다), 없거나 모르면 트랙에서 알아본다 (분해 자리에서 시작하면 exploded, 아니면 sequential). 조립 트랙이 없으면 null */
export function sceneSequenceOf(scene: Scene): { kind: SequenceKind; settings: SequenceSettings; scoped: boolean; stored: boolean } | null {
  if (!hasSequence(scene)) return null;
  const m = scene.sequence; const tracks = assemblyTracksOf(scene);
  if (m && typeof m.kind === 'string' && isSequenceKind(m.kind)) return { kind: m.kind, settings: sanitizeSettings(m.settings, sequenceSpec(m.kind)!), scoped: m.scoped === true, stored: true };
  const inferred: SequenceKind = tracks.some((a) => a.start?.kind === 'explode') && isSequenceKind('exploded') ? 'exploded' : FALLBACK_SEQUENCE_KIND;
  return { kind: inferred, settings: {}, scoped: m?.scoped === true, stored: false };
}
/** 편집기 "Assembly sequence" 선택 상자의 종류. guided(설명서처럼)는 조립 재설계(MEDIA_ASSEMBLY_V1)가 켜진 조립 화면(조립 템플릿이거나 지금 장면이 guided)에서만 — 그 밖에는 listSequences() 그대로 */
export const sequenceChoices = (s: Pick<ProjectSnapshot, 'templateSlug'>, scene: Scene, assemblyV1: boolean): SequenceSpec[] =>
  listSequences({ guided: assemblyV1 && (s.templateSlug === ASM_SLUG || sceneSequenceOf(scene)?.kind === 'guided') });
/** 이 장면에서 움직이는 부품 id (조립 트랙의 대상 — 인스턴스 id · submodel:<n> · step:<n> 그대로) */
export const sceneScopeIds = (scene: Scene): string[] => [...new Set(assemblyTracksOf(scene).flatMap((a) => a.targetIds))];

/** 시퀀스의 끝 구도 (영웅 3/4 — 모델 정보 없이도 정해진다) */
export const heroEndView = (frontYawDeg?: number | null): NonNullable<SceneSequenceMeta['endView']> => ({ yawDeg: (frontYawDeg ?? 0) + DIRECTION_CONFIG.heroOffsetDeg, elevationDeg: ATPL_CONFIG.end.elevationDeg, fill: ATPL_CONFIG.end.fill });
const endViewOf = (m: SceneSequenceMeta | undefined, frontYawDeg?: number | null): NonNullable<SceneSequenceMeta['endView']> => {
  const e = m?.endView; return e && finite(e.yawDeg) && finite(e.elevationDeg) && finite(e.fill) ? { yawDeg: e.yawDeg, elevationDeg: e.elevationDeg, fill: e.fill } : heroEndView(frontYawDeg);
};

/** 구도 계획 → 초점 키 (지금 조립 중인 구도의 가운데로 초점이 옮겨 간다 — Cinematic Assembly와 같은 규칙, 구도가 많으면 12개까지만) */
export function focusKeysOf(shots: readonly CameraShot[]): FocusKey[] {
  const focus: FocusKey[] = []; const step = Math.max(1, Math.ceil(shots.length / 12));
  shots.forEach((s, i) => { if (i % step === 0 && (!focus.length || s.frame > focus[focus.length - 1]!.frame)) focus.push({ frame: s.frame, at: [0, 1, 2].map((k) => (s.box.min[k]! + s.box.max[k]!) / 2) as [number, number, number], easing: 'ease-in-out' }); });
  return focus;
}

/**
 * 장면 속 일부 부품만 조립하는 시퀀스(scoped — Dynamic Assembly의 구간)의 구도: 다음 구도로 옮겨 가는 시간을 마지막 부품이 놓이는 때부터로 줄인다 (이동 시간의 절반까지).
 * 조립 시퀀스는 카메라가 다음 구도로 먼저 출발하게 짜는데, 구간이 짧고 부품이 넓게 퍼진 모델(납작한 모델)에서는 막 놓인 부품이 그 사이 화면 밖으로 나가 있었다. 마지막 와이드로 가는 이동은 그대로 둔다
 */
const holdLastArrival = (seq: AssemblySequence): CameraShot[] => seq.shots.map((s, i, all) => {
  const next = all[i + 1]; if (!next || i + 2 >= all.length || s.travelFrames === undefined) return s;
  const holdEnd = Math.max(0, ...seq.tracks.filter((t) => t.startFrame < next.frame).map((t) => t.startFrame + t.durationFrames - 1));
  const travel = Math.min(s.travelFrames, Math.max(Math.ceil(s.travelFrames / 2), next.frame - holdEnd));
  return travel === s.travelFrames ? s : { ...s, travelFrames: travel };
});

/** 장면에 조립 시퀀스 결과를 얹는다: 조립 트랙 교체(아직 놓이지 않은 부품 트랙 · 다른 종류의 트랙은 그대로) · 구도 계획 · 초점 · 시퀀스 표시. 구도가 없는 결과는 구도를 건드리지 않는다 */
export function withSequence(scene: Scene, seq: AssemblySequence, meta: SceneSequenceMeta, aperture: number = ATPL_CONFIG.lens.aperture): Scene {
  const keep = scene.animationTracks.filter((a) => !isAssemble(a));
  const options = { ...scene.cameraTrack.options }; delete (options as { shots?: unknown }).shots;
  const shots = meta.scoped ? holdLastArrival(seq) : seq.shots;
  const cameraTrack = shots.length ? { ...scene.cameraTrack, options: { ...options, shots } } : scene.cameraTrack;
  const focus = focusKeysOf(shots);
  const lens = focus.length ? { ...(scene.lens ?? {}), dof: { aperture: scene.lens?.dof?.aperture ?? aperture, focus } } : scene.lens;
  return { ...scene, animationTracks: [...seq.tracks, ...keep], cameraTrack, ...(lens ? { lens } : {}), sequence: meta };
}

export type SequenceContext = {
  model: ModelInfo; fps: number; frontYawDeg?: number | null;
  /** 길이 설정의 Full Build · 목표에 맞춰 줄이는 중 · 하이라이트 세기 · 가까운 카메라 (템플릿이 쓰던 값 — 없으면 기본) */
  fullBuild?: boolean; compact?: boolean; /** 사람이 정한 길이 (Target · Manual) */ target?: boolean; spotlight?: SequenceInput['spotlight']; closeCamera?: boolean;
  /** 시간 배율 (조립 속도를 느리게 한 Auto — SequenceInput.timeScale) */
  timeScale?: number;
};
type SequenceInput = Parameters<typeof buildSequence>[1];

/** 시퀀스 종류 · 설정을 바꿔 이 장면의 조립만 다시 만든다. 조립 장면이 아니거나 종류를 모르면 null (아무것도 바꾸지 않는다) */
export function setSceneSequence(scene: Scene, change: { kind?: string; settings?: SequenceSettings }, ctx: SequenceContext): Scene | null {
  const cur = sceneSequenceOf(scene); if (!cur) return null;
  const kind = change.kind === undefined ? cur.kind : isSequenceKind(change.kind) ? change.kind : null; if (!kind) return null;
  const spec = sequenceSpec(kind)!;
  const base: Record<string, unknown> = { ...cur.settings };
  if (kind !== cur.kind) for (const k of KIND_BOUND_SETTINGS) delete base[k];
  const merged = change.settings === undefined ? base : { ...base, ...change.settings };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  const settings = sanitizeSettings(merged, spec);
  const seed = assemblyTracksOf(scene)[0]?.seed ?? 0;
  const endView = endViewOf(scene.sequence, ctx.frontYawDeg);
  const scope = cur.scoped ? sceneScopeIds(scene) : null;
  const seq = buildSequence(kind, {
    model: ctx.model, fps: ctx.fps, frames: scene.durationFrames, seed, idPrefix: `${scene.id}-anim`, endView,
    ...(ctx.fullBuild ? { fullBuild: true } : {}), ...(ctx.compact ? { compact: true } : {}), ...(ctx.target ? { target: true } : {}), ...(ctx.spotlight ? { spotlight: ctx.spotlight } : {}), ...(ctx.closeCamera ? { closeCamera: true } : {}), ...(ctx.timeScale !== undefined && ctx.timeScale !== 1 ? { timeScale: ctx.timeScale } : {}),
    ...(Object.keys(settings).length ? { settings } : {}), ...(scope ? { targetIds: scope } : {}),
  });
  // 만들 부품이 없으면(모델이 바뀌어 대상이 사라진 장면 등) 그대로 둔다 — 조립이 통째로 사라지지 않게
  if (!seq.tracks.length) return null;
  return withSequence(scene, seq, { kind, ...(Object.keys(settings).length ? { settings } : {}), ...(cur.scoped ? { scoped: true as const } : {}), endView });
}

/** 스냅샷으로 만든 시퀀스 만들기 입력: 모델 · fps · 정면 · Full Build · 사람이 정한 길이(Target · Manual) · (템플릿이 처음 만들 때 쓴 값 그대로) */
export function sequenceContextOf(s: Pick<ProjectSnapshot, 'fps' | 'direction' | 'length'>, model: ModelInfo): SequenceContext {
  return { model, fps: s.fps, frontYawDeg: s.direction?.frontYawDeg ?? null, ...(s.length?.fullBuild ? { fullBuild: true } : {}), ...(s.length?.mode === 'target' || s.length?.mode === 'manual' ? { target: true } : {}) };
}
/**
 * 장면 하나의 시퀀스 종류 · 설정을 바꾼 새 스냅샷 (편집기 — 한 번의 편집 = 되돌리기 한 단계). 그 장면의 조립 트랙 · 구도만 다시 만들고 글자 · 배경 · 길이 · 다른 장면은 그대로다.
 * 조립 장면이 아니거나 종류를 모르거나 만들 부품이 없으면 not-found (아무것도 바꾸지 않는다)
 */
export function setSnapshotSceneSequence(s: ProjectSnapshot, sceneId: string, change: { kind?: string; settings?: SequenceSettings }, model: ModelInfo): OpResult {
  const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const next = setSceneSequence(sc, change, sequenceContextOf(s, model)); if (!next) return { ok: false, reason: 'not-found' };
  return { ok: true, snapshot: { ...s, scenes: s.scenes.map((x) => (x.id === sceneId ? next : x)) } };
}
