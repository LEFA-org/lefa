// 장면 평가기 (PRD 4.2): evaluate(snapshot, frame) 하나를 미리보기와 내보내기가 같이 쓴다.
// 프레임만으로 결과가 정해진다 — 앞 프레임의 상태를 들고 있지 않으니 어디로 스크럽해도 처음부터 재생한 것과 같다. 무작위는 seed로만
import {
  add, boundsSphere, boxInView, cameraAt, cameraPresetKeyframes, clipPlanes, cross, ease, isIdentityQuat, lerp, normalize, projectBox, projectedAspect, QUAT_IDENTITY, quatFromAxisAngle, quatMultiply,
  regionAvoiding, scale, slerpQuat, sub, viewDir, type CameraFraming,
} from './camera';
import { APPROACH_CONFIG } from '../media-approach-config';
import { steerTrack, type CameraPathProblem } from './camera-path';
import type { CameraPath, CameraView } from './camera-path-data';
import { FULL_FRAME, endPoses, occupancy, viewKeyframes, viewPose } from './camera-view';
import { heroAzimuth } from './direction';
import { groupRotationOf, rotationAxisVector, type GroupRotation } from './group-rotation';
import {
  sortedScenes, type AnimationTrack, type Bounds, type CameraPose, type Clip, type Environment, type Keyframe, type ProjectSnapshot, type Quat,
  type CameraShot, type Scene, type SceneKind, type TextStyle, type TransitionType, type TransitionKind, type TransitionDir, type Vec3, type Box, type AnimationOrder,
} from './schema';
import { defaultFormat, projectModelBounds, resolveText, safeZoneRect, sizedWork, type TextFormatter } from './text';
import { clipMutedNow, clipRateOf, mediaClipOf, mediaSourceFrame } from './media-clip';
import { dayLabelOf, pillBox, PILL_STYLE, sequencePick } from './photo-sequence';
import type { ClipShape, HighlightLook, MediaFit } from './schema';
import { keyLight, lightRig, type LightRig } from './lighting';
import { lightingAt } from './light-keys';
import { anchorOf, leaderLine, type Leader } from './part-labels';
import { yieldedLinks } from './ending';
import { turntableRange } from './turntable';
import { transitionChoiceOf, transitionDirOf } from './transition';
import { keyFactorAt, type SecondsKey } from './gain-keys';
import { buildFollow, dioramaRegion, isBuildScene } from './build-follow';
import { shotKeyframes } from './camera-shots';
import { followsAssembly, showcaseFollowPlan, zoneHighlightAt, type ArrivalItem, type ShowcaseFollowPlan } from './showcase-follow';
import { liftOffCredit } from './credit';
import { photoEditOf } from './photo-edit';
import type { Retouch } from './retouch';
import { framePost, isNeutralPost, type FramePost } from './post';
import { dofAt, hasLens, motionBlurAt, type LensFrame } from './lens';
import { framingBox } from './text-home';
import { isMoving, textMotion, type TextMotion } from './text-anim';
import { CAMERA_PATH_CONFIG, CAMERA_VIEW_CONFIG, DIRECTION_CONFIG } from '../media-direction-config';
import { MEDIA_CONFIG } from '../media-config';
import { SHOWCASE_FOLLOW_CONFIG } from '../media-showcase-follow-config';
import { ATPL_CONFIG } from '../media-assembly-template-config';
import { DYA_SLUG } from '../media-dynamic-assembly-config';
import { ASM_SLUG } from '../media-assembly-config';
import { EXA_SLUG } from '../media-exploded-assembly-config';
import { MOTION_CONFIG } from '../media-motion-config';
import { solveApproaches, worldBoxesOf, type Approach, type ApproachReq, type ApproachStats, type LumpGroups } from './approach';
import { arcOffset, arcSide, flightFactor, overshootFloor, shrinkToCap, sizeRanks, steppedFrame, trackEase } from './motion-engine';
import { defaultVia, explodeLayout, explodeOffsetAt, explodePath, floatSwingMm, heldInPlace, type ExplodeLayout } from './assembly-sequence/explode-layout';
import { SPREAD_CONFIG } from '../media-assembly-spread-config';
import { tableLayout, tablePath, tableSeatLength, tableSeatPath, tableVia, type TableLayout } from './assembly-sequence/table-layout';
import { insertAxes, lumpPath, seatRemaining } from './assembly-sequence/seat';

/**
 * 모델 인스턴스 (model-package parts.json의 Instance를 그대로 넘겨도 된다). transform은 column-major 4x4.
 * color = LDraw 색 코드 (ModelInfo.colors), part = ModelInfo.parts의 칸 — 디렉터의 디테일 고르기(./director)만 읽는다
 */
export type ModelInstanceInfo = { id: string; step?: number | null; submodel?: number | null; transform?: readonly number[] | null; color?: number | null; part?: number | null };
/** parts.json의 색 · 부품 종류 · 서브모델 표와 analysis.json의 가시성 (인스턴스 id → 0..1). 모두 선택 — 없으면 디렉터가 그 점수를 건너뛴다 */
export type ModelColorInfo = { code: number; name: string; rgb: string; alpha?: number | null };
export type ModelPartInfo = { designation: string; name: string; category?: string; /** 부품 무게 (g — parts.json PartDef.weight_g, 부피에 비례). 있으면 Satisfying Build가 큰 부품 · 작은 부품의 움직임을 다르게 한다 */ weight_g?: number | null;
  /** 부품 종류의 로컬 상자 [minX, minY, minZ, maxX, maxY, maxZ] (mm, 부품 원점 기준 — model.glb 메시 POSITION accessor의 min / max). 있으면 조립에서 부품이 놓인 부품 · 바닥을 뚫지 않는 길로 온다 (./approach). 없으면 예전 방향 그대로 */
  box?: readonly number[] | null };
/** connections.json의 연결 하나 (부품 인스턴스 id 둘 + 종류 — stud · pin · axle · hinge · ball · clip · other). Guided가 "받침 없는 부품 금지"를 볼 때 쓴다 (없으면 부품 상자가 맞닿은 것으로 대신한다) */
export type ModelLink = { a: string; b: string; kind: string };
export type ModelExtras = { colors?: readonly ModelColorInfo[]; parts?: readonly ModelPartInfo[]; submodels?: readonly { id: number; name: string }[]; visibility?: Readonly<Record<string, number>> | null; links?: readonly ModelLink[] | null };
export type ModelInfo = { bounds: Bounds; instances: ModelInstanceInfo[] } & ModelExtras;
export type EvalContext = {
  /** 모델 자산 id → 모델 정보. 없으면 카메라는 기본 상자로, 부품 애니메이션은 없음 */
  models?: Record<string, ModelInfo>;
  /** 글자 문구 (웹은 t()). 미리보기와 내보내기가 같은 것을 넘긴다 */
  format?: TextFormatter;
  /** 영상 자산 id → 원본 길이 (프로젝트 fps의 프레임). 있으면 되풀이 · 멈춤을 그 길이로, 없으면 원본이 장면보다 길다고 본다 */
  mediaFrames?: Record<string, number>;
  /** 샘플 모델의 원작자 표기가 이 프레임에 그려진다 (끌 수 없다). 있으면 아래 끝 글자가 그 줄 높이만큼 안전영역 안에서 올라간다 (./credit) — 미리보기와 내보내기가 같이 넘긴다 */
  credit?: boolean;
};

/**
 * 불러온 모델(parts.json 부품 그대로) → 평가에 쓰는 모델 정보. 편집기 미리보기 · Quick · 내보내기가 모두 이것으로 만든다 —
 * 같은 부품 · 같은 순서 · 같은 칸이라 같은 프레임이 같은 그림이 된다 (test/media-scene-viewport)
 */
/**
 * 부품이 있는 모델 정보를 그 상자(bounds) 객체로 찾는다 — 카메라 구도는 상자만 받는 곳이 많아(뷰포트 · 키프레임 굳히기 …) 조립 컷의 따라가기(build-follow)가 놓인 부품을 알려면 여기서 찾는다.
 * 부품 없이 상자만 쓰는 점검(modelInfoOf(bounds, []))은 등록하지 않으니 같은 상자의 진짜 모델 정보를 덮어쓰지 않는다
 */
const modelOfBounds = new WeakMap<Bounds, ModelInfo>();
export function modelInfoOf(bounds: Bounds, instances: readonly ModelInstanceInfo[], extras: ModelExtras = {}): ModelInfo {
  const info: ModelInfo = {
    bounds, instances: instances.map((i) => ({ id: i.id, step: i.step ?? null, submodel: i.submodel ?? null, transform: i.transform ?? null, color: i.color ?? null, part: i.part ?? null })),
    ...(extras.colors ? { colors: extras.colors } : {}), ...(extras.parts ? { parts: extras.parts } : {}), ...(extras.submodels ? { submodels: extras.submodels } : {}),
    ...(extras.visibility ? { visibility: extras.visibility } : {}),
    ...(extras.links?.length ? { links: extras.links } : {}),
  };
  if (instances.length) modelOfBounds.set(bounds, info);
  return info;
}

/** 모델 정보가 없을 때 쓰는 상자 (mm, 32 × 40 × 32 스터드쯤) */
export const DEFAULT_BOUNDS: Bounds = { min: [-128, 0, -128], max: [128, 320, 128] };
export const STUD_MM = 8;

export type CameraState = CameraPose & {
  near: number; far: number; framing: 'model' | 'default-bounds';
  /** 바닥에 펼친 자리(AssembleStart 'table')가 있는 장면에서만 true: 모델보다 훨씬 넓은 자리를 담으니 뷰어가 모델 크기로 정한 거리 한도를 이 프레임에는 걸지 않는다. 없으면 키 자체가 없다 (예전과 같은 모양) */
  wide?: true;
  /** 렌즈 효과 (S11 — 피사계 심도 · 속도 블러): 장면에 Scene.lens가 있고 이 프레임에 켜질 것이 있을 때만. 없으면 키 자체가 없다 (예전과 같은 모양) */
  lens?: LensFrame;
};
/** opacity: X-ray(ML-102)로 비치게 그릴 때만 (0..1, 없으면 그대로) */
export type InstanceState = { offset: Vec3; rotation: Quat; visible: boolean; opacity?: number };
export type ModelState = {
  assetId: string | null;
  /** 원래 transform과 다른 인스턴스만 — 빈 객체면 원래 모습 그대로. offset은 모델 상자와 같은 공간(mm, y 위) */
  instances: Record<string, InstanceState>;
  /** 조립 애니메이션이 있는 장면에서 놓인 비율 0..1 (없으면 null — "62% placed") */
  assembled: number | null;
  highlight: { ids: string[]; amount: number; dimOthers: number; look?: HighlightLook; strength?: number } | null;
  /** 조립 · 분해 순서를 실제로 정한 것 (build-step을 골랐어도 단계 정보가 없으면 seeded) */
  orderSource: AnimationOrder | null;
};
/** video: 영상 장면이면 그 프레임에 보일 원본 위치 (프로젝트 fps의 프레임 · 초)와 소리 끔 */
export type MediaState = {
  assetId: string | null; zoom: number; fit: MediaFit;
  /** 그려질 칸 (출력 화면 기준 0..1 — Scene.mediaBox, 실물 창작자 P3). 없으면 화면 전체. 칸 밖은 자른다 */
  box?: Box;
  /** 사진 편집 (snapshot.photoEdits): 원본에서 쓰는 곳(0..1) · 밝기. 설정이 있는 사진만 */
  crop?: Box; brightness?: number;
  /** 카메라가 보는 곳 (사진 안 0..1) — Detail Reveal (P2). 없으면 가운데. 그리는 쪽은 media-export/render-plan의 mediaRect 하나만 쓴다 */
  focus?: { x: number; y: number };
  /** 있으면: 크기가 "사진 전체가 보이는 크기"에서 zoom(fill에 대한 배율)까지 이 비율(0..1)만큼 왔다 */
  fromFit?: number;
  /** rate = 영상 배속 (1이 아닐 때만). muted는 배속이 1이 아니면 늘 true */
  video: { sourceFrame: number; seconds: number; muted: boolean; rate?: number } | null;
};
export type SceneFrame = {
  sceneId: string; localFrame: number; kind: SceneKind; environment: Environment;
  camera: CameraState | null; model: ModelState | null; media: MediaState | null;
  /** 3D 장면의 빛 (environment.lighting + 이 프레임의 카메라, ./lighting). 사진 장면은 null */
  lights: LightRig | null;
};
export type OverlayState = {
  clipId: string; trackId: string; kind: 'text' | 'image' | 'shape'; zIndex: number; opacity: number;
  box: Box | null; text: string | null; textStyle: TextStyle | null; assetId: string | null; shape: ClipShape | null;
  /** 라벨(부품을 가리키는 글자 — ML-102)의 선: 상자 테두리 → 이 프레임에서 그 부품의 화면 위치 (0..1). 라벨이 아니면 없다, 가리킬 곳이 화면에 없으면 null */
  leader?: Leader | null;
  /**
   * 글자의 In · Out · Loop 움직임 (슬라이스 C — ./text-anim): 위치 · 크기 · 기울기 · 글자 보이기. 움직이는 프레임에서만 있다 (투명도는 opacity에 이미 들어 있다).
   * 미리보기와 내보내기가 이 값을 같이 그린다
   */
  motion?: TextMotion;
  /** 시계 방향으로 돌린 각도(도, 상자 가운데 기준 — 슬라이스 B). 돌리지 않았으면 없다. 미리보기(CSS)와 내보내기(캔버스)가 같은 값을 그린다 */
  rotationDeg?: number;
};
export type AudioState = { clipId: string; trackId: string; assetId: string; gain: number; sourceFrame: number };
/** type은 옛 5개 중 하나, kind · dir는 새 효과 (그릴 때는 transitionMix가 kind를 먼저 본다) */
export type TransitionState = { type: TransitionType; kind?: TransitionKind; dir: TransitionDir; progress: number; from: SceneFrame | null };
export type FrameState = SceneFrame & {
  frame: number; seconds: number; sceneIndex: number;
  overlays: OverlayState[]; audio: AudioState[]; transition: TransitionState | null;
  /** 이미지 모드 보정 (snapshot.retouch 그대로 — 있을 때만). 미리보기 · 내보내기 · 썸네일이 장면을 그린 직후 · 글자 전에 같은 applyRetouch로 그린다 */
  retouch?: Retouch;
  /** 프레임 후처리 (S6 — framePost): 그릴 것이 있을 때만. 미리보기 · 내보내기 · 썸네일이 장면 + 글자 앞에서 같은 값을 같은 함수(웹 post-paint)로 그린다 */
  post?: FramePost;
};

// ── seed ──
/** 문자열 + seed → [0, 1). 배열 순서와 상관없이 같은 키는 같은 값 */
export function seededUnit(seed: number, key: string): number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  // mulberry32 한 번
  let t = (h + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ── 모델 애니메이션 ──
/**
 * 부품이 든 서브모델 (오름차순). parts.json의 instances[].submodel은 그 부품을 바로 가진 서브모델이다 — 중첩된 서브모델(집 안의 창문 조립품)도 따로 센다.
 * 부모 정보는 없다 (parts.json submodels는 평탄한 목록)
 */
export function submodelsInUse(model: Pick<ModelInfo, 'instances'>): number[] {
  return [...new Set(model.instances.map((i) => i.submodel).filter((x): x is number => typeof x === 'number'))].sort((a, b) => a - b);
}
/**
 * 템플릿 조립의 단위 · 방향 기본값: 서브모델이 둘 이상이면 서브모델 단위로 바깥에서 날아와 붙고(director modelFacts의 "둘 이상" 규칙과 같은 문턱),
 * 아니면 예전처럼 부품이 위에서 떨어진다. 모델 정보가 없으면 예전 그대로
 */
export function assemblyMotionOf(model: Pick<ModelInfo, 'instances'> | null | undefined): Pick<AnimationTrack, 'unit' | 'direction'> {
  return model && submodelsInUse(model).length >= 2 ? { unit: 'submodel', direction: 'outward' } : { unit: 'part', direction: 'above' };
}

/** sub = 그 단위의 서브모델 (서브모델별 방향을 찾는 열쇠). 부품 단위면 그 부품의 서브모델. covers = 부품 자리의 가로(x · z) 범위에 모델 가운데가 든다 */
export type Unit = { key: string; ids: string[]; center: Vec3 | null; step: number; low: number; sub: number | null; covers: boolean; /** 부품 크기 대용 값 (speedVar — sizeOf의 합) */ weight: number };
/** 서브모델 단위 조립의 시간표 (단위마다 시작 · 길이 · 부품 하나의 fall, 트랙 진행 0..1). 계획마다 한 번 (subSchedule) */
type Slot = { start: number; dur: number; fall: number };
export type Plan = { units: Unit[]; rank: Map<string, number>; source: AnimationOrder; targetCount: number; schedule?: Slot[]; slots?: Map<string, PartSlot[]>; /** 인스턴스 id → 크기 대용 값 */ sizeById: Map<string, number> };
const plans = new WeakMap<ModelInfo, Map<string, Plan>>();

const position = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);

/** 모델 전체를 가리키는 대상 id (X-ray 키프레임처럼 대상이 꼭 있어야 하는 곳에서 — ML-102) */
export const ALL_PARTS = '*';

const single = new WeakMap<ModelInfo, Map<string, ModelInstanceInfo[]>>();
/** 대상 → 인스턴스 (빈 목록 · ALL_PARTS = 전체, 'submodel:<n>' = 그 서브모델, 'step:<n>' = 그 조립 단계의 부품) */
export function resolveTargets(model: ModelInfo, targetIds: string[]): ModelInstanceInfo[] {
  if (!targetIds.length || targetIds.includes(ALL_PARTS)) return model.instances;
  // 대상 하나(숨기기 키프레임 하나 = 단계 하나)는 프레임마다 불린다 — 모델마다 기억한다
  if (targetIds.length === 1) {
    let m = single.get(model); if (!m) { m = new Map(); single.set(model, m); }
    const hit = m.get(targetIds[0]!); if (hit) return hit;
    const list = matchOne(model, targetIds[0]!); m.set(targetIds[0]!, list);
    return list;
  }
  return matchTargets(model, targetIds);
}
/** 단계 · 서브모델 번호 → 인스턴스 (모델 순서 그대로, 한 번 훑어 만든다). 단계가 수백 개인 모델의 숨기기 트랙이 단계마다 모델 전체를 훑지 않게 */
type TargetIndex = { ids: Set<string>; step: Map<number, ModelInstanceInfo[]>; submodel: Map<number, ModelInstanceInfo[]> };
const indexes = new WeakMap<ModelInfo, TargetIndex>();
function targetIndex(model: ModelInfo): TargetIndex {
  let ix = indexes.get(model); if (ix) return ix;
  ix = { ids: new Set(), step: new Map(), submodel: new Map() };
  const add = (m: Map<number, ModelInstanceInfo[]>, k: number, i: ModelInstanceInfo) => { const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); };
  for (const i of model.instances) {
    ix.ids.add(i.id);
    if (i.step != null) add(ix.step, i.step, i);
    if (i.submodel != null) add(ix.submodel, i.submodel, i);
  }
  indexes.set(model, ix);
  return ix;
}
/** 대상 하나: matchTargets(model, [t])와 같은 결과 (같은 순서). 'step:<n>' · 'submodel:<n>'은 색인에서, 그 이름의 인스턴스 id가 있거나 다른 꼴이면 훑는다 */
function matchOne(model: ModelInfo, t: string): ModelInstanceInfo[] {
  const ix = targetIndex(model);
  const kind = t.startsWith('step:') ? 'step' : t.startsWith('submodel:') ? 'submodel' : null;
  if (!kind || ix.ids.has(t)) return matchTargets(model, [t]);
  return ix[kind].get(Number(t.slice(kind.length + 1))) ?? [];
}
function matchTargets(model: ModelInfo, targetIds: string[]): ModelInstanceInfo[] {
  const ids = new Set(targetIds);
  const subs = new Set(targetIds.filter((t) => t.startsWith('submodel:')).map((t) => Number(t.slice(9))));
  const steps = new Set(targetIds.filter((t) => t.startsWith('step:')).map((t) => Number(t.slice(5))));
  return model.instances.filter((i) => ids.has(i.id) || (i.submodel != null && subs.has(i.submodel)) || (i.step != null && steps.has(i.step)));
}

/**
 * 부품 크기 대용 값 (speedVar — "큰 부품은 느리게"): 부품 이름의 "n x m"(스터드 가로 · 세로) 넓이. parts.json에는 부품 크기가 없고(ModelInstanceInfo · ModelPartInfo 모두) 이름만 있어서 그것을 읽는다 —
 * 못 읽는 부품 (바퀴 · 미니피규어 …)은 MOTION_CONFIG.size.unknownStuds. 부품 종류마다 한 번만 읽는다
 */
const studAreas = new WeakMap<ModelInfo, Map<number, number>>();
function sizeOf(model: ModelInfo, i: ModelInstanceInfo): number {
  if (i.part == null) return MOTION_CONFIG.size.unknownStuds;
  let m = studAreas.get(model); if (!m) { m = new Map(); studAreas.set(model, m); }
  let v = m.get(i.part);
  if (v === undefined) { const hit = /(\d+)\s*x\s*(\d+)/i.exec(model.parts?.[i.part]?.name ?? ''); v = hit ? Number(hit[1]) * Number(hit[2]) : MOTION_CONFIG.size.unknownStuds; m.set(i.part, v); }
  return v;
}

/** 움직이는 단위와 순서. 같은 입력이면 늘 같은 결과 (모델 객체마다 기억) */
export function planFor(model: ModelInfo, a: AnimationTrack): Plan {
  // reach · start는 안쪽 먼저 · 층 묶음(inner)을 바꾼다 — 키에 넣어야 reach를 지운 트랙이 옛 순서를 캐시에서 받지 않는다
  const key = `${a.id}|${a.order}|${a.unit}|${a.seed}|${a.reach !== undefined}|${!!a.start}|${a.targetIds.join(',')}${a.seat?.listed || a.start?.kind === 'table' ? '|listed' : ''}`;
  let byModel = plans.get(model); if (!byModel) { byModel = new Map(); plans.set(model, byModel); }
  const hit = byModel.get(key); if (hit) return hit;
  const targets = resolveTargets(model, a.targetIds);
  const groups = new Map<string, ModelInstanceInfo[]>();
  const mc = boundsSphere(model.bounds).center;
  const sizeById = new Map(targets.map((i) => [i.id, sizeOf(model, i)] as const));
  for (const i of targets) {
    const k = a.unit === 'submodel' && i.submodel != null ? `submodel:${i.submodel}` : i.id;
    const g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]);
  }
  const units: Unit[] = [...groups].map(([k, list]) => {
    const ps = list.map(position).filter((p): p is Vec3 => !!p);
    const center = ps.length ? scale(ps.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3), 1 / ps.length) : null;
    const steps = list.map((i) => i.step).filter((s): s is number => typeof s === 'number');
    const covers = ps.length > 1 && [0, 2].every((x) => Math.min(...ps.map((p) => p[x]!)) <= mc[x]! && Math.max(...ps.map((p) => p[x]!)) >= mc[x]!);
    return { key: k, ids: list.map((i) => i.id), center, step: steps.length ? Math.min(...steps) : Infinity, low: ps.length ? Math.min(...ps.map((p) => p[1])) : 0, sub: list[0]!.submodel ?? null, covers, weight: list.reduce((sum, i) => sum + (sizeById.get(i.id) ?? 1), 0) };
  });
  let source: AnimationOrder = 'seeded';
  if (a.order === 'build-step' && units.some((u) => u.step !== Infinity)) source = 'build-step';
  if (a.order === 'bottom-up' && units.some((u) => u.center)) source = 'bottom-up';
  // 서브모델 단위: 서브모델 사이는 첫 단계 → 같으면 아래 → 위, 서브모델 안의 부품도 단계 → 아래 → 위 (조립은 그 순서로 하나씩 붙는다 — applyTrack)
  const grouped = a.unit === 'submodel';
  // 부품마다 짧게 오는 조립(reach — 조립 시퀀스 모듈 · 쇼케이스 Build) · 분해 자리에서 모이는 조립(start — 안쪽이 먼저 떠나야 바깥 부품이 떠 있는 이웃을 가로지르지 않는다): 같은 높이 · 같은 단계 안에서는 안쪽(모델 가운데에서 가로로 가까운 것)부터 — 속을 먼저 쌓고 껍데기가 나중 (2026-12-22). 예전 트랙(reach 없음)은 예전 그대로 섞는다
  // 층은 조립 시퀀스 모듈(structuralOrder)과 같은 기준: 부품 상자 아래 면 높이를 APPROACH_CONFIG.order.layerMm 단위로 (상자를 모르면 원점 높이).
  // 그래서 reach · start 트랙은 부품 상자가 순서(도착 프레임)도 정한다 — 상자 아래 면이 실제 받침 순서에 맞다 (원점 높이로 하면 Gingerbread Exploded 관통 1 → 12부품, 2026-12-23 시험)
  const inner = a.reach !== undefined || !!a.start; const rad = (x: { center?: Vec3 | null }) => (x.center ? Math.hypot(x.center[0] - mc[0]!, x.center[2] - mc[2]!) : 0);
  const wbo = inner ? worldBoxesOf(model) : null; const idxOf = inner ? instanceIndex(model) : null;
  const bottomOf = (id: string, fallback: number) => { const k = idxOf?.get(id); return wbo && k !== undefined && !Number.isNaN(wbo.box[k * 6]!) ? wbo.box[k * 6 + 1]! : fallback; };
  if (inner) for (const u of units) { let lo = Infinity; for (const id of u.ids) lo = Math.min(lo, bottomOf(id, u.low)); u.low = lo; } // 반복문 — 단위 하나가 수십만 부품이어도 인자 펼치기의 스택 한도에 안 걸린다
  const band = (low: number) => (inner ? Math.round(low / APPROACH_CONFIG.order.layerMm) : low);
  const byOrder = (x: { key: string; step: number; low: number; center?: Vec3 | null }, y: { key: string; step: number; low: number; center?: Vec3 | null }) =>
    (source === 'build-step' ? x.step - y.step : source === 'bottom-up' ? band(x.low) - band(y.low) : 0) || (grouped && source === 'build-step' ? band(x.low) - band(y.low) : 0)
    || (inner && source === 'build-step' && !grouped ? band(x.low) - band(y.low) : 0)
    || (inner && source !== 'seeded' ? rad(x) - rad(y) : 0)
    || (inner && source !== 'seeded' ? (idxOf!.get(x.key) ?? Infinity) - (idxOf!.get(y.key) ?? Infinity) || 0 : 0) // 속을 쌓는 순서는 structuralOrder처럼 모델 순서로 끝낸다 (seed와 상관없이 같은 조립)
    || seededUnit(a.seed, x.key) - seededUnit(a.seed, y.key) || (x.key < y.key ? -1 : 1);
  // listed(Guided의 눌러 끼우기 트랙): 부품 순서는 targetIds 순서 그대로 — 모듈이 받침 · 박자를 보고 정한 순서를 단계 · 높이로 다시 정렬하지 않는다
  // 펼친 자리에서 오는 트랙(Spread)도 같다 — seat 필드가 없어도 모듈이 정한 순서 그대로 (꽂힘 순서 · 안쪽부터가 묶음 안에서 뒤집히지 않게)
  if (a.seat?.listed || a.start?.kind === 'table') { const li = new Map(a.targetIds.map((id, i) => [id, i] as const)); units.sort((x, y) => (li.get(x.key) ?? Infinity) - (li.get(y.key) ?? Infinity) || (x.key < y.key ? -1 : 1)); } else units.sort(byOrder);
  if (grouped) for (const u of units) {
    if (u.ids.length < 2) continue;
    const list = groups.get(u.key)!.map((i) => ({ key: i.id, step: i.step ?? Infinity, low: bottomOf(i.id, position(i)?.[1] ?? 0), center: position(i) }));
    u.ids = list.sort(byOrder).map((x) => x.key);
  }
  const plan: Plan = { units, rank: new Map(units.map((u, i) => [u.key, i])), source, targetCount: targets.length, sizeById };
  byModel.set(key, plan);
  return plan;
}

const DIRS: Record<Exclude<AnimationTrack['direction'], 'outward'>, Vec3> = { above: [0, 1, 0], below: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, 1], back: [0, 0, -1] };
/**
 * 그 단위가 오는 쪽: 서브모델별 방향(directions['submodel:<n>'])이 있으면 그것, 없으면 트랙 방향. outward = 모델 가운데 → 단위 가운데.
 * 서브모델 단위 조립의 outward는 "제자리 쪽에서 날아와 붙는다": 아래에서는 오지 않고(바닥을 뚫고 올라오지 않게 — 낮은 것은 옆에서),
 * 모델 가운데를 덮는 몸체(집 · 몸통 — 부품 자리의 가로 범위에 모델 가운데가 든 것)는 위에서 온다
 */
function unitDir(a: AnimationTrack, u: Unit, center: Vec3): Vec3 {
  if (a.directionVec) return normalize(a.directionVec); // 검증은 길이 0.5~1.5까지 받는다 — 쓸 때 단위 길이로
  const dir = (u.sub !== null ? a.directions?.[`submodel:${u.sub}`] : undefined) ?? a.direction;
  if (dir !== 'outward') return DIRS[dir];
  if (!u.center) return DIRS.above;
  const v = sub(u.center, center);
  if (a.kind === 'assemble' && a.unit === 'submodel') {
    if (u.covers) return DIRS.above;
    v[1] = Math.max(0, v[1]);
  }
  const d = normalize(v);
  return d[0] === 0 && d[1] === 0 && d[2] === 0 ? DIRS.above : d;
}

/**
 * 그 서브모델이 날아오는 중인 트랙 진행(0..1). 방향을 바꾸고 미리보기를 그 프레임으로 옮겨 효과를 보이는 데 쓴다.
 * 서브모델 단위 조립: 그 서브모델 구간의 가운데. 부품 단위 조립: 그 서브모델 부품 중 가운데 순위인 부품이 떨어지는 구간의 가운데 (부품마다 제 구간이 있다).
 * 조립이 아니거나 그 서브모델이 이 모델 · 대상에 없으면 null
 */
export function submodelFlightProgress(model: ModelInfo, a: AnimationTrack, submodel: number): number | null {
  if (a.kind !== 'assemble') return null;
  const plan = planFor(model, a);
  if (a.unit === 'submodel') {
    const k = plan.units.findIndex((u) => u.sub === submodel);
    if (k < 0) return null;
    const sl = (plan.schedule ??= subSchedule(plan.units))[k]!;
    return sl.start + sl.dur / 2;
  }
  const mine = plan.units.filter((u) => u.sub === submodel);
  if (!mine.length) return null;
  const n = plan.units.length; const fall = n === 1 ? 1 : a.stagger !== undefined ? 1 - a.stagger : DIRECTION_CONFIG.assembly.fall.part;
  const r = plan.rank.get(mine[Math.floor(mine.length / 2)]!.key)!;
  return (n === 1 ? 0 : (r / (n - 1)) * (1 - fall)) + fall / 2;
}

/** 부품이 움직이는 거리 (mm): distanceStuds, distanceFit이 있으면 모델 상자 대각선의 그 비율까지 — 미리보기 · 내보내기 · 카메라 맞춤(motionBounds)이 같은 값 */
export function travelMm(a: Pick<AnimationTrack, 'distanceStuds' | 'distanceFit'>, bounds: Bounds): number {
  const d = a.distanceStuds * STUD_MM;
  return a.distanceFit === undefined ? d : Math.min(d, a.distanceFit * Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]));
}

/**
 * 부품(슬롯) 하나의 이동 거리 (mm): 트랙에 reach가 있으면 그 부품 상자 대각선 × reach (minMm 이상), 트랙 거리 · 모델 대각선 × maxDiagFrac 이하 — 부품은 자리 바로 곁에서 짧게 온다 (넓게 퍼지지 않는다).
 * reach가 없거나 · 슬롯이 여러 부품이거나 · 상자를 모르면 트랙 거리 그대로 (예전 장면과 같다)
 */
export function partTravelMm(model: ModelInfo, a: Pick<AnimationTrack, 'reach' | 'distanceStuds' | 'distanceFit'>, ids: readonly string[], dist = travelMm(a, model.bounds)): number {
  if (a.reach === undefined || ids.length !== 1) return dist;
  const w = worldBoxesOf(model); const k = instanceIndex(model).get(ids[0]!);
  if (!w || k === undefined || Number.isNaN(w.box[k * 6]!)) return dist;
  const o = k * 6; const pd = Math.hypot(w.box[o + 3]! - w.box[o]!, w.box[o + 4]! - w.box[o + 1]!, w.box[o + 5]! - w.box[o + 2]!);
  const R = APPROACH_CONFIG.reach; const b = model.bounds;
  return Math.min(dist, R.maxDiagFrac * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]), Math.max(R.minMm, a.reach * pd));
}

/** 트랙 안의 진행 0..1. 마지막 프레임(start + duration - 1)에서 정확히 1 — 여기서 모든 부품이 원래 자리 */
export function trackProgress(a: Pick<AnimationTrack, 'startFrame' | 'durationFrames'>, localFrame: number): number {
  return a.durationFrames <= 1 ? (localFrame >= a.startFrame ? 1 : -1) : (localFrame - a.startFrame) / (a.durationFrames - 1);
}

type Acc = Map<string, InstanceState>;
function touch(acc: Acc, id: string): InstanceState {
  let s = acc.get(id); if (!s) { s = { offset: [0, 0, 0], rotation: [...QUAT_IDENTITY], visible: true }; acc.set(id, s); }
  return s;
}
function move(acc: Acc, ids: string[], offset: Vec3, rotation: Quat | null, visible: boolean, opacity: number | null = null) {
  for (const id of ids) {
    const s = touch(acc, id);
    s.offset = add(s.offset, offset);
    if (rotation) s.rotation = quatMultiply(rotation, s.rotation);
    if (!visible) s.visible = false;
    // X-ray가 겹치면 더 비치는 쪽
    if (opacity !== null && opacity < 1) s.opacity = Math.max(0, Math.min(s.opacity ?? 1, opacity));
  }
}

/**
 * 서브모델 단위 조립의 시간표: 구간 길이 ∝ 부품 수^weightPower, 이웃한 둘은 짧은 쪽 구간의 overlap만큼 겹치고, 모두 합쳐 트랙(0..1)에 꼭 맞는다.
 * overlap ≤ 0.5면 셋째 서브모델은 첫째가 다 붙은 뒤에 시작한다 — 한 순간에 날아오는 서브모델은 둘까지.
 * 부품 하나의 fall = 구간 × fall (maxFall까지), 부품이 하나뿐이면 구간 전체. 마지막 부품은 구간 끝에 놓인다
 */
function subSchedule(units: readonly Unit[]): Slot[] {
  const C = DIRECTION_CONFIG.assembly.submodel;
  const w = units.map((u) => Math.max(1, u.ids.length) ** C.weightPower);
  const lap = w.slice(1).map((x, i) => C.overlap * Math.min(x, w[i]!));
  const k = 1 / (w.reduce((s, x) => s + x, 0) - lap.reduce((s, x) => s + x, 0));
  let at = 0;
  return units.map((u, i) => {
    const dur = w[i]! * k; const start = at;
    at += dur - (i < lap.length ? lap[i]! * k : 0);
    return { start, dur, fall: u.ids.length > 1 ? Math.min(dur * C.fall, C.maxFall) : dur };
  });
}

/**
 * 조립에서 한 번에 나는 것 하나: 부품 단위 = 단위 하나(ids 전부), 서브모델 단위 = 부품 하나(서브모델 안에서 계획 순서로 하나씩).
 * start · fall = 트랙 진행(0..1)에서 날기 시작하는 때와 나는 길이 — 모델 · 트랙마다 한 번 만든다. evaluate(applyTrack)와 도착 시각(arrivalFrames)이 같은 표를 읽는다.
 * lo · end = 이 슬롯이 놓일 수 있는 구간 (부품 단위는 트랙 전체 0..1, 서브모델 단위는 그 서브모델의 구간) — speedVar가 비행 시간을 늘려도 구간을 넘지 않는다
 */
export type PartSlot = { ids: string[]; u: Unit; start: number; fall: number; lo: number; end: number };
export function assemblySlots(plan: Plan, a: AnimationTrack): PartSlot[] {
  const key = `${a.speedVar ?? ''}|${a.maxMovingParts ?? ''}|${a.durationFrames}|${a.seed}|${a.stagger ?? ''}|${a.lump?.from ?? ''}|${a.lump?.build ?? ''}`;
  const hit = plan.slots?.get(key); if (hit) return hit;
  const n = plan.units.length;
  let slots: PartSlot[] = [];
  if (a.unit === 'submodel') {
    // 서브모델마다 제 구간에서 그 부품이 계획 순서로 하나씩 붙는다 (subSchedule)
    const sched = plan.schedule ??= subSchedule(plan.units);
    plan.units.forEach((u, k) => {
      const sl = sched[k]!; const m = u.ids.length;
      for (let j = 0; j < m; j++) slots.push({ ids: [u.ids[j]!], u, start: sl.start + (m > 1 ? (j / (m - 1)) * (sl.dur - sl.fall) : 0), fall: sl.fall, lo: sl.start, end: sl.start + sl.dur });
    });
  } else {
    // stagger(선택 필드): 부품 하나가 나는 시간 = 트랙의 (1 − stagger) — 0이면 모두 동시에. 없으면 예전 시간표
    const fall = n === 1 ? 1 : a.stagger !== undefined ? 1 - a.stagger : DIRECTION_CONFIG.assembly.fall.part;
    slots = plan.units.map((u, k) => ({ ids: u.ids, u, start: n === 1 ? 0 : (k / (n - 1)) * (1 - fall), fall, lo: 0, end: 1 }));
  }
  if (a.speedVar || a.maxMovingParts) {
    if (a.speedVar) {
      const weights = slots.map((x) => (a.unit === 'submodel' ? plan.sizeById.get(x.ids[0]!) ?? 1 : x.u.weight));
      const z = sizeRanks(weights);
      slots = slots.map((x, i) => {
        const fall = Math.min(x.end - x.lo, x.fall * flightFactor(a.speedVar!, z[i]!, seededUnit(a.seed + 3, a.unit === 'submodel' ? x.ids[0]! : x.u.key)));
        return { ...x, fall, start: Math.min(x.start, x.end - fall) };
      });
    }
    if (a.maxMovingParts) {
      const minFall = a.durationFrames > 1 ? Math.min(1, MOTION_CONFIG.maxMovingParts.minFlightFrames / (a.durationFrames - 1)) : 1;
      const t = shrinkToCap(slots.map((x) => ({ start: x.start, fall: x.fall })), slots.map((x) => x.ids.length), a.maxMovingParts, minFall);
      slots = slots.map((x, i) => ({ ...x, fall: t[i]!.fall }));
    }
    // 비행 시간을 줄이면 마지막 부품이 트랙 끝보다 일찍 놓여 끝에 멈춘 구간이 남는다 — 시작 · 길이를 같은 비율로 늘려 마지막이 트랙 끝에 놓이게 (겹침 구조 · 동시에 나는 수는 그대로)
    let last = 0; for (const x of slots) last = Math.max(last, x.start + x.fall);
    if (last > 0 && last < 1) slots = slots.map((x) => ({ ...x, start: x.start / last, fall: x.fall / last }));
  }
  // 덩어리(lump): 부품 시간표는 트랙 진행의 앞 from 안에 들어간다 — 그 뒤는 덩어리 전체가 날아와 붙는 시간
  if (a.lump) { const f = a.lump.build ?? a.lump.from; slots = slots.map((x) => ({ ...x, start: x.start * f, fall: x.fall * f, lo: x.lo * f, end: x.end * f })); }
  (plan.slots ??= new Map()).set(key, slots);
  return slots;
}

// ── 조립의 시작 자리 (AnimationTrack.start — ./assembly-sequence/explode-layout) ──
const instanceIndexes = new WeakMap<ModelInfo, Map<string, number>>();
/** 인스턴스 id → model.instances의 칸 (모델마다 한 번) */
function instanceIndex(model: ModelInfo): Map<string, number> {
  let m = instanceIndexes.get(model); if (!m) { m = new Map(); model.instances.forEach((i, k) => m!.set(i.id, k)); instanceIndexes.set(model, m); }
  return m;
}
const isTable = (a: AnimationTrack) => a.kind === 'assemble' && !a.unplaced && a.start?.kind === 'table';
const tables = new WeakMap<ModelInfo, WeakMap<readonly AnimationTrack[], { refs: readonly AnimationTrack[]; layout: TableLayout | null }>>();
/**
 * 바닥에 펼친 자리 (AssembleStart 'table'): 장면의 table 트랙들에서 떠나는 순서 · 묶음 · 쪽을 읽어 자리를 정한다 (assembly-sequence/table-layout). table 트랙이 없으면 null.
 * 트랙 목록(장면) · 모델마다 한 번 — 트랙 객체가 바뀌면 다시 계산한다. 계획(spread)도 구도를 잡을 때 이 함수를 부른다 (미리보기 · 내보내기와 같은 자리)
 */
export function tableLayoutOf(model: ModelInfo, tracks: readonly AnimationTrack[]): TableLayout | null {
  if (!tracks.some(isTable)) return null;
  let by = tables.get(model); if (!by) { by = new WeakMap(); tables.set(model, by); }
  const hit = by.get(tracks); if (hit && hit.refs.length === tracks.length && hit.refs.every((r, i) => r === tracks[i])) return hit.layout;
  const ix = instanceIndex(model); const bag = new Int32Array(model.instances.length); const deps: { i: number; t: number; ti: number; si: number }[] = []; let side: 0 | 1 | 2 | 3 | undefined;
  tracks.forEach((a, ti) => {
    if (!isTable(a)) return; side ??= a.start!.side ?? 0;
    const span = Math.max(0, a.durationFrames - 1);
    assemblySlots(planFor(model, a), a).forEach((sl, si) => { for (const id of sl.ids) { const k = ix.get(id); if (k !== undefined) { deps.push({ i: k, t: a.startFrame + sl.start * span, ti, si }); bag[k] = a.start!.bag ?? 0; } } });
  });
  deps.sort((x, y) => x.t - y.t || x.ti - y.ti || x.si - y.si || x.i - y.i);
  const layout = tableLayout(model, { order: deps.map((d) => d.i), bag, side: side ?? 0 });
  by.set(tracks, { refs: tracks.slice(), layout });
  return layout;
}
type StartPlace = {
  layout: ExplodeLayout; at: (id: string) => Vec3 | null; held: (id: string) => boolean;
  /** 기본 중간 지점 · 길 위의 자리 (left: 1 = 시작 자리 · 0 = 제자리) — 분해 자리는 두 구간, 바닥에 펼친 자리는 들어 올림 · 옮김 · 내려앉음 세 구간 */
  viaOf: (id: string, e: Vec3) => Vec3; pathOf: (id: string, e: Vec3, via: Vec3, left: number) => Vec3;
  /** 바닥에 펼친 자리면 부품의 들어 올리는 높이 (approach의 lift), 아니면 undefined */ liftOf: (id: string) => number | undefined;
};
/** 시작 자리가 있는 트랙의 부품별 오프셋 (분해 자리 · 바닥에 펼친 자리). 시작 자리가 없는 트랙이면 null. tracks = 이 트랙이 든 장면의 트랙 목록 (바닥에 펼친 자리는 장면 전체에서 정해진다) */
function startOf(model: ModelInfo, a: AnimationTrack, moved: ReadonlySet<string> | null = null, tracks: readonly AnimationTrack[] | null = null): StartPlace | null {
  if (!a.start) return null;
  const table = a.start.kind === 'table' && tracks ? tableLayoutOf(model, tracks) : null;
  const layout: ExplodeLayout = table ?? explodeLayout(model, a.start); const ix = instanceIndex(model);
  // 일부 부품만 움직이는 장면: 움직이지 않는 부품과 겹치게 되는 대기 자리는 제자리에서 기다린다
  const hold = moved ? heldInPlace(model, layout, moved) : null;
  return {
    layout, held: (id) => { const k = ix.get(id); return k !== undefined && !!hold?.[k]; }, at: (id) => { const k = ix.get(id); return k === undefined ? null : hold?.[k] ? [0, 0, 0] : explodeOffsetAt(layout, k); },
    viaOf: (id, e) => (table ? tableVia(table, ix.get(id) ?? -1) : defaultVia(layout, e)),
    pathOf: (id, e, via, left) => (table ? tablePath(e, via, table.lift[ix.get(id) ?? -1] ?? 0, left) : explodePath(e, via, left)),
    liftOf: (id) => (table ? table.lift[ix.get(id) ?? -1] ?? 0 : undefined),
  };
}
const movers = new WeakMap<readonly AnimationTrack[], WeakMap<ModelInfo, ReadonlySet<string> | null>>();
/** 시작 자리가 있는 조립 트랙들이 옮기는 부품 (모두 옮기면 null — 움직이지 않는 부품이 없다). 장면(트랙 목록) · 모델마다 한 번 */
function startMovers(model: ModelInfo, tracks: readonly AnimationTrack[]): ReadonlySet<string> | null {
  let byModel = movers.get(tracks); if (!byModel) { byModel = new WeakMap(); movers.set(tracks, byModel); }
  if (byModel.has(model)) return byModel.get(model)!;
  const set = new Set<string>(); let any = false;
  for (const a of tracks) if (a.kind === 'assemble' && a.start) { any = true; for (const i of resolveTargets(model, a.targetIds)) set.add(i.id); }
  // 아직 놓이지 않은 부품(unplaced)은 보이지 않으니 움직이지 않는 부품처럼 길을 막지 않는다 (대기 자리가 숨은 부품 때문에 제자리에 붙들리지 않게)
  if (any) for (const a of tracks) if (a.kind === 'assemble' && a.unplaced) for (const i of resolveTargets(model, a.targetIds)) set.add(i.id);
  const out = any && set.size < model.instances.length ? set : null;
  byModel.set(model, out);
  return out;
}

// ── 조립 접근 경로 (./approach): 부품이 이미 놓인 부품 · 바닥을 뚫지 않는 방향 ──
type SceneApproach = (Map<string, Approach> | null)[];
const approaches = new WeakMap<ModelInfo, WeakMap<readonly AnimationTrack[], { refs: readonly AnimationTrack[]; frames: number; by: SceneApproach | null }>>();
/**
 * 장면의 조립 트랙마다 부품(인스턴스 id) → 쓸 방향 · 호 정도 (막히지 않은 부품은 없다 = 정한 방향 그대로). 트랙 목록(장면)마다 한 번 — 프레임마다 계산하지 않는다.
 * "먼저 놓이는 부품" = 도착 시각(트랙 시작 + (슬롯 start + fall) × 트랙 길이)이 앞선 부품 + 어떤 조립 트랙의 대상도 아니고 숨겨지지도 않는 부품(처음부터 놓여 있다).
 * 숨기기 키프레임(visible = false, 다시 켜지 않는 것)의 대상은 그 장면에서 놓이지 않으니 막지 않는다. 모든 조립 트랙이 approach 'free'면 · 부품 상자를 모르면 null
 */
function approachOf(model: ModelInfo, tracks: readonly AnimationTrack[], sceneFrames: number): SceneApproach | null {
  if (!tracks.some((t) => t.kind === 'assemble' && t.approach !== 'free')) return null;
  let byTracks = approaches.get(model); if (!byTracks) { byTracks = new WeakMap(); approaches.set(model, byTracks); }
  const hit = byTracks.get(tracks);
  // 트랙 객체가 하나라도 바뀌었으면(편집은 새 객체) 다시 계산 — 같은 배열 안에서 객체만 바뀐 경우를 놓치지 않게 참조를 견준다
  if (hit && hit.frames === sceneFrames && hit.refs.length === tracks.length && hit.refs.every((r, i) => r === tracks[i])) return hit.by;
  const by = computeApproach(model, tracks, sceneFrames);
  byTracks.set(tracks, { refs: tracks.slice(), frames: sceneFrames, by });
  return by;
}
/** 마지막 접근 계산의 통계 (측정 · 테스트용 — 결과에는 영향이 없다) */
let approachStats: ApproachStats = { parts: 0, keptUserDir: 0, rerouted: 0, blocked: 0, skipped: 0, boxTests: 0 };
export const lastApproachStats = (): ApproachStats => approachStats;
function computeApproach(model: ModelInfo, tracks: readonly AnimationTrack[], sceneFrames: number): SceneApproach | null {
  approachStats = { parts: 0, keptUserDir: 0, rerouted: 0, blocked: 0, skipped: 0, boxTests: 0 };
  const w = worldBoxesOf(model); if (!w) return null;
  const slotAt = new Map<string, number>(); model.instances.forEach((i, k) => slotAt.set(i.id, k));
  const ord = new Float64Array(model.instances.length).fill(-1);
  // 장면 내내 가려진 부품 (숨기기 키프레임만 있고 다시 보이게 하는 키프레임이 없는 대상)
  for (const a of tracks) if (a.kind === 'keyframes') {
    const shown = new Set(a.keyframes.filter((k) => k.property === 'visible' && k.value === true).map((k) => k.targetId));
    for (const k of a.keyframes) if (k.property === 'visible' && k.value === false && !shown.has(k.targetId)) for (const i of resolveTargets(model, [k.targetId])) { const x = slotAt.get(i.id); if (x !== undefined) ord[x] = Infinity; }
  }
  // 아직 놓이지 않은 부품(unplaced 트랙)도 장면 내내 가려진 부품이다 — 막는 것으로 세지 않는다
  for (const a of tracks) if (a.kind === 'assemble' && a.unplaced) for (const i of resolveTargets(model, a.targetIds)) { const x = slotAt.get(i.id); if (x !== undefined) ord[x] = Infinity; }
  const startCache = new Map<AnimationTrack, ReturnType<typeof startOf>>(); const moved = startMovers(model, tracks);
  type Arrival = { t: number; tin: number; ti: number; si: number; ids: string[]; a: AnimationTrack; sl: PartSlot; /** 떠나는 때 (장면 프레임) */ dep: number };
  const arrivals: Arrival[] = [];
  tracks.forEach((a, ti) => {
    if (a.kind !== 'assemble' || a.unplaced) return;
    const slots = assemblySlots(planFor(model, a), a); const span = Math.max(0, a.durationFrames - 1);
    // 거꾸로(reverse) 트랙은 장면 시간의 거울에서 앞으로 간 시간으로 센다 — 먼저 놓이는 부품(= 나중에 떠나는 부품)이 막는 것은 앞으로 갈 때와 같다
    const base = a.reverse ? sceneFrames - a.startFrame - a.durationFrames : a.startFrame;
    // 덩어리(lump) 트랙의 부품은 덩어리가 제자리에 붙는 때(트랙 끝)에야 다른 부품에게 놓인 것이다 — 덩어리 안에서는 부품이 놓이는 때(tin)로 센다
    slots.forEach((sl, si) => { const tin = base + (sl.start + sl.fall) * span; arrivals.push({ t: a.lump ? base + span : tin, tin, ti, si, ids: sl.ids, a, sl, dep: base + sl.start * span }); });
  });
  arrivals.sort((x, y) => x.t - y.t || x.tin - y.tin || x.ti - y.ti || x.si - y.si);
  arrivals.forEach((r, rank) => { for (const id of r.ids) { const x = slotAt.get(id); if (x !== undefined) ord[x] = rank; } });
  // 덩어리 묶음: 부품마다 묶음 번호(트랙 번호 + 1) · 묶음 안의 도착 순서
  let lumps: LumpGroups | null = null; const inRank = new Map<Arrival, number>();
  // 덩어리 붙이기(lump.build)는 덩어리 하나가 여러 트랙이라 같은 offset · via로 같은 프레임에 붙는 트랙이 한 묶음이다. 그 밖의 덩어리는 트랙 하나가 묶음 하나
  const builtGroups = new Map<string, number>();
  const groupNo = (a: AnimationTrack, ti: number) => {
    if (a.lump!.build === undefined) return ti + 1;
    const key = JSON.stringify([a.lump!.offset, a.lump!.via ?? null, a.startFrame + a.durationFrames]); let g = builtGroups.get(key); if (g === undefined) builtGroups.set(key, (g = tracks.length + 1 + builtGroups.size)); return g;
  };
  if (arrivals.some((r) => r.a.lump)) {
    lumps = { of: new Int32Array(model.instances.length), ordIn: new Float64Array(model.instances.length).fill(-1) };
    [...arrivals].filter((r) => r.a.lump).sort((x, y) => x.tin - y.tin || x.ti - y.ti || x.si - y.si).forEach((r, k) => {
      inRank.set(r, k); for (const id of r.ids) { const x = slotAt.get(id); if (x !== undefined) { lumps!.of[x] = groupNo(r.a, r.ti); lumps!.ordIn[x] = k; } }
    });
  }
  /** t 프레임까지 놓인 도착의 수 (arrivals는 t 순서 — 도착 순서 ord가 이보다 작으면 그때 이미 놓였다) */
  const landedBy = (t: number) => { let lo = 0, hi = arrivals.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arrivals[mid]!.t <= t) lo = mid + 1; else hi = mid; } return lo; };
  const center = boundsSphere(model.bounds).center;
  const reqs: ApproachReq[] = []; const owner: { ti: number; ids: string[] }[] = [];
  // 분해 자리에서 기다리는 부품 (시작 자리가 있는 트랙): 자리 · 떠나는 때 — 날아오는 부품이 떠 있는 부품을 뚫지 않게 (approach WaitingParts)
  const waitOff = new Float64Array(model.instances.length * 3); const waitDep = new Float64Array(model.instances.length).fill(-Infinity); let anyWait = false;
  for (let rank = 0; rank < arrivals.length; rank++) {
    const r = arrivals[rank]!; if (r.a.approach === 'free') continue;
    const x = slotAt.get(r.ids[0]!); if (x === undefined) continue;
    const st = r.a.start ? (startCache.get(r.a) ?? startCache.set(r.a, startOf(model, r.a, moved, tracks)).get(r.a)!) : null;
    const vec = st ? st.at(r.ids[0]!) : null;
    if (st) {
      // 시작 자리가 있는 부품: 분해 자리 → 제자리 직선 하나만 본다 (다른 길로 돌면 분해 자리에서 보이던 부품이 튄다). 막히면 제자리에서 나타난다
      const len = vec ? Math.hypot(vec[0], vec[1], vec[2]) : 0;
      // 제자리에 붙들린 부품(heldInPlace — 분해 자리가 이웃과 겹쳐 제자리에서 기다리는 부품)은 움직이지 않고 장면 내내 제자리에 보인다 (targets 장면 확인 2026-12-23: 200부품 모두 0~끝 프레임 제자리) — 먼저 놓인 부품처럼 모든 길을 막는다 (도착 순서로 세면 그보다 먼저 오는 부품이 그 부품을 뚫었다)
      if (st.held(r.ids[0]!)) for (const id of r.ids) { const k = slotAt.get(id); if (k !== undefined) ord[k] = -1; }
      if (vec && !st.held(r.ids[0]!) && len > 0) { waitOff[x * 3] = vec[0]; waitOff[x * 3 + 1] = vec[1]; waitOff[x * 3 + 2] = vec[2]; waitDep[x] = r.dep; anyWait = true; }
      reqs.push({ idx: x, ord: rank, dep: r.dep, dir: vec && len > 0 ? [vec[0] / len, vec[1] / len, vec[2] / len] : DIRS.above, dist: len, bulge: 0, radial: null, fixed: true, ...(st.held(r.ids[0]!) ? { held: true } : {}), ...(vec ? (st.liftOf(r.ids[0]!) !== undefined ? { via: st.viaOf(r.ids[0]!, vec), lift: st.liftOf(r.ids[0]!)!, reach: Math.max(st.layout.clearMm, model.bounds.max[1] + st.layout.clearMm - w.box[x * 6 + 1]!) } : { via: defaultVia(st!.layout, vec), reach: st!.layout.clearMm }) : {}) });
    } else {
      const dist = partTravelMm(model, r.a, r.ids);
      const axes = r.a.insert === 'axis' ? insertAxes(model.instances[x]!.transform) : null; // 끼우는 축 (Guided): 부품 자신의 로컬 축 6방향이 후보의 전부
      reqs.push({ idx: x, ord: r.a.lump ? inRank.get(r)! : rank, ...(r.a.lump ? { group: groupNo(r.a, r.ti) } : {}), ...(r.a.lump?.build !== undefined ? { floorY: model.bounds.min[1]! - r.a.lump.offset[1]!, shift: r.a.lump.offset, done: landedBy(r.tin) } : {}), dir: axes ? axes[0]! : unitDir(r.a, r.sl.u, center), dist, bulge: r.a.path?.bulge ?? 0, radial: r.sl.u.center ? sub(r.sl.u.center, center) : null, ...(axes ? { axes } : {}) });
    }
    owner.push({ ti: r.ti, ids: r.ids });
  }
  if (!reqs.length) return null;
  const solved = solveApproaches(w, ord, model.bounds.min[1], reqs, approachStats, lumps, anyWait ? { off: waitOff, dep: waitDep } : null);
  const by: SceneApproach = tracks.map(() => null);
  solved.forEach((ap, k) => { if (!ap) return; const o = owner[k]!; const m = (by[o.ti] ??= new Map()); for (const id of o.ids) m.set(id, ap); });
  return by;
}

/** 키프레임 값 (offset · rotation · visible · opacity) — 처음 앞 · 끝 뒤는 붙잡는다 */
function keyValue(ks: Keyframe[], frame: number): Keyframe['value'] | null {
  if (!ks.length) return null;
  if (frame <= ks[0]!.frame) return ks[0]!.value;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!, b = ks[i + 1]!;
    if (frame >= a.frame && frame < b.frame) {
      const t = ease(a.easing, (frame - a.frame) / (b.frame - a.frame));
      if (typeof a.value === 'boolean') return a.value;
      if (typeof a.value === 'number' && typeof b.value === 'number') return lerp(a.value, b.value, t);
      if (Array.isArray(a.value) && Array.isArray(b.value) && a.value.length === 4) return slerpQuat(a.value as Quat, b.value as Quat, t);
      if (Array.isArray(a.value) && Array.isArray(b.value)) return [lerp(a.value[0]!, b.value[0]!, t), lerp(a.value[1]!, b.value[1]!, t), lerp(a.value[2]!, b.value[2]!, t)] as Vec3;
      return a.value;
    }
  }
  return ks[ks.length - 1]!.value;
}

/** 묶음 회전의 중심: 대상 부품 원점들의 상자 가운데 (없으면 모델 가운데). 모델 · 대상마다 기억 */
const pivots = new WeakMap<ModelInfo, Map<string, { ids: string[]; at: (Vec3 | null)[]; pivot: Vec3 }>>();
function groupOf(model: ModelInfo, targetIds: string[]) {
  const key = targetIds.join(',');
  let m = pivots.get(model); if (!m) { m = new Map(); pivots.set(model, m); }
  const hit = m.get(key); if (hit) return hit;
  const list = resolveTargets(model, targetIds); const at = list.map(position);
  const ps = at.filter((p): p is Vec3 => !!p);
  const pivot: Vec3 = ps.length
    ? [0, 1, 2].map((k) => (Math.min(...ps.map((p) => p[k]!)) + Math.max(...ps.map((p) => p[k]!))) / 2) as Vec3
    : boundsSphere(model.bounds).center;
  const g = { ids: list.map((i) => i.id), at, pivot };
  m.set(key, g);
  return g;
}
/** 회전 q로 벡터 돌리기 */
function rotateVec(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]]; const w = q[3];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, w)), cross(u, t));
}
/**
 * 묶음 회전 (ML-117, ./group-rotation): 부품마다 "자기 원점에서 돌리고 옮기기"(뷰어 setInstanceStates와 같은 합성)로 중심 둘레의 한 덩어리 회전을 만든다 —
 * 원점 c인 부품: 회전 q, offset = q(c - pivot) + pivot - c. amount = 이징을 지난 진행 0..1
 */
function rotateGroup(model: ModelInfo, a: AnimationTrack, turn: GroupRotation, amount: number, acc: Acc) {
  const q = quatFromAxisAngle(rotationAxisVector(turn.axis), (turn.degrees * amount * Math.PI) / 180);
  const g = groupOf(model, a.targetIds);
  g.ids.forEach((id, i) => {
    const c = g.at[i];
    move(acc, [id], c ? sub(add(rotateVec(q, sub(c, g.pivot)), g.pivot), c) : [0, 0, 0], q, true);
  });
}

/**
 * 조립의 개별 부품 하이라이트 (track.spotlight — Cinematic Assembly): 지금 날아오는 부품 (막혀 제자리에서 나타나는 부품 포함)의 ids를 하이라이트로 낸다.
 * 부품마다 [비행 시작 − lead, 도착 + hold] 구간에서 amount가 부드럽게 오르고(비행 앞) 내린다(도착 뒤 — 강조 해제). 시각은 assemblySlots(도착 시각 arrivalFrames와 같은 표)에서 읽고,
 * 프레임 하나의 값은 그 프레임만으로 정해진다 (순서 · 이전 프레임에 기대지 않는다 — 임의 프레임 · 역재생에서 같은 값). 동시에 나는 부품은 ids를 합치고 amount는 가장 센 쪽.
 * 이미 다른 하이라이트(highlight 종류 트랙)가 있으면 ids를 합치고 amount는 큰 쪽
 */
function spotlightApply(a: AnimationTrack, plan: Plan, localFrame: number, out: { highlight: ModelState['highlight'] }) {
  const sp = a.spotlight!; const span = Math.max(0, a.durationFrames - 1);
  if (localFrame < a.startFrame - sp.lead || localFrame > a.startFrame + span + sp.hold) return;
  let amount = 0; const ids: string[] = [];
  for (const sl of assemblySlots(plan, a)) {
    const t0 = a.startFrame + sl.start * span; const t1 = a.startFrame + (sl.start + sl.fall) * span;
    const k = localFrame < t0 ? (sp.lead > 0 ? (localFrame - (t0 - sp.lead)) / sp.lead : 0) : localFrame <= t1 ? 1 : sp.hold > 0 ? 1 - (localFrame - t1) / sp.hold : 0;
    if (!(k > 0)) continue;
    const m = k >= 1 ? 1 : k * k * (3 - 2 * k);
    amount = Math.max(amount, m); ids.push(...sl.ids);
  }
  if (!ids.length) return;
  const prev = out.highlight;
  out.highlight = prev
    ? { ...prev, ids: [...new Set([...prev.ids, ...ids])], amount: Math.max(prev.amount, amount), dimOthers: Math.max(prev.dimOthers, sp.dim), look: 'cinematic', strength: Math.max(prev.strength ?? 0, sp.strength) }
    : { ids, amount, dimOthers: sp.dim, look: 'cinematic', strength: sp.strength };
}

/** 부유(AnimationTrack.float): 부품 하나의 위아래 오프셋 — 프레임 번호와 부품 id만으로 정해진다. amount = 남은 비율(분해 자리에서 1 → 도착에서 0) */
function floatHover(a: AnimationTrack, id: string, localFrame: number, fps: number, amount: number): Vec3 {
  const f = a.float!; if (!(amount > 0) || !f.ampMm) return [0, 0, 0];
  return [0, f.ampMm * amount * Math.sin(2 * Math.PI * f.hz * (localFrame / fps) + seededUnit(a.seed + 7, id) * 2 * Math.PI), 0];
}
/** 기울임(AnimationTrack.float): 부품 id에서 정해지는 −tilt…+tilt 도 (세로축). 큰 부품은 귀퉁이가 움직이는 폭이 swingMm를 넘지 않게 각을 줄인다 */
function floatTilt(model: ModelInfo, a: AnimationTrack, layout: ExplodeLayout, id: string, amount: number): Quat | null {
  const f = a.float!; if (!(amount > 0) || !f.tiltDeg) return null;
  let cap = f.tiltDeg; const w = worldBoxesOf(model); const k = instanceIndex(model).get(id);
  if (w && k !== undefined && !Number.isNaN(w.box[k * 6]!)) { const o = k * 6; const r = Math.hypot(w.box[o + 3]! - w.box[o]!, w.box[o + 5]! - w.box[o + 2]!) / 2; if (r > 1e-6) cap = Math.min(cap, (Math.asin(Math.min(1, floatSwingMm(model, layout, 2 * f.ampMm)[k]! / r)) * 180) / Math.PI); }
  const deg = (seededUnit(a.seed + 5, id) * 2 - 1) * cap * amount;
  return deg ? quatFromAxisAngle([0, 1, 0], (deg * Math.PI) / 180) : null;
}

function applyTrack(model: ModelInfo, a: AnimationTrack, localFrame: number, sceneFrames: number, fps: number, acc: Acc, out: { assembled: number | null; highlight: ModelState['highlight']; source: AnimationOrder | null }, apprOf: (() => ReadonlyMap<string, Approach> | null) | null = null, moved: ReadonlySet<string> | null = null, tracks: readonly AnimationTrack[] | null = null) {
  // 아직 놓이지 않은 부품(unplaced — Dynamic Assembly): 이 장면 내내 보이지 않는다 (앞 장면에서 놓인 부품은 아무 트랙 없이 제자리에 남는다)
  if (a.kind === 'assemble' && a.unplaced) { if (a.targetIds.length) for (const i of resolveTargets(model, a.targetIds)) move(acc, [i.id], [0, 0, 0], null, false); return; }
  // 거꾸로 재생(reverse): 트랙 구간의 시간을 거울로 뒤집어 같은 계산을 한다 — 구간 앞은 끝 모습(완성), 구간 뒤는 처음 모습(떠난 모습)이 된다
  if (a.reverse && a.kind === 'assemble') localFrame = 2 * a.startFrame + a.durationFrames - 1 - localFrame;
  const p = trackProgress(a, steppedFrame(a, localFrame, fps));
  if (a.kind === 'highlight') {
    if (p < 0 || p >= 1 || !a.targetIds.length) return;
    const ramp = 0.15; const amount = p < ramp ? ease(a.easing, p / ramp) : p > 1 - ramp ? ease(a.easing, (1 - p) / ramp) : 1;
    if (amount > 0) out.highlight = { ids: resolveTargets(model, a.targetIds).map((i) => i.id), amount, dimOthers: a.dimOthers, ...(a.look ? { look: a.look } : {}), ...(a.strength !== undefined ? { strength: a.strength } : {}) };
    return;
  }
  const turn = groupRotationOf(a);
  if (turn) { if (p >= 0 && p < 1 && turn.degrees) rotateGroup(model, a, turn, ease(a.easing, p), acc); return; }
  if (a.kind === 'keyframes') {
    // 끝에서는 원래 transform — 장면 끝까지 가는 트랙은 마지막 프레임에서도 값을 붙잡는다 (조립 미리보기의 "아직 놓이지 않은 단계 숨기기"가 장면 마지막 한 프레임에 모델 전체를 보였다)
    if (p < 0 || p > 1 || (p === 1 && a.startFrame + a.durationFrames < sceneFrames)) return;
    const local = localFrame - a.startFrame;
    const byTarget = new Map<string, Keyframe[]>();
    for (const k of a.keyframes) { const l = byTarget.get(k.targetId); if (l) l.push(k); else byTarget.set(k.targetId, [k]); }
    for (const [target, ks] of byTarget) {
      const ids = resolveTargets(model, [target]).map((i) => i.id);
      const off = keyValue(ks.filter((k) => k.property === 'offset'), local) as Vec3 | null;
      const rot = keyValue(ks.filter((k) => k.property === 'rotation'), local) as Quat | null;
      const vis = keyValue(ks.filter((k) => k.property === 'visible'), local) as boolean | null;
      const op = keyValue(ks.filter((k) => k.property === 'opacity'), local) as number | null;
      move(acc, ids, off ?? [0, 0, 0], rot, vis ?? true, op);
    }
    return;
  }
  const plan = planFor(model, a);
  out.source = plan.source;
  const n = plan.units.length;
  if (!n) { if (a.kind === 'assemble') out.assembled = 1; return; }
  const dist = travelMm(a, model.bounds);
  const center = boundsSphere(model.bounds).center;
  const spin = (u: Unit, amount: number): Quat | null =>
    a.spinDeg && amount > 0 ? quatFromAxisAngle([0, 1, 0], ((seededUnit(a.seed + 1, u.key) < 0.5 ? -1 : 1) * a.spinDeg * amount * Math.PI) / 180) : null;
  // 부품이 오는 자리: 직선 (dir × dist × left), path가 있으면 옆으로 부푼 호를 더한다. left < 0(오버슈트)은 한도까지만
  // ap = 접근 경로가 정한 이 부품의 방향 · 호 정도 (./approach — 막히지 않으면 없다 = 정한 방향 그대로)
  const offsetOf = (u: Unit, left: number, ap?: Approach, d = dist): Vec3 => {
    const dir = ap?.dir ?? unitDir(a, u, center); const L = ap?.dist ?? d;
    const base = scale(dir, L * left);
    return a.path ? arcOffset(base, arcSide(dir, u.center ? sub(u.center, center) : null), a.path.bulge * (ap?.arc ?? 1), L, left) : base;
  };
  if (a.kind === 'assemble' && a.spotlight) spotlightApply(a, plan, localFrame, out);
  if (a.kind === 'assemble') {
    if (p >= 1) { out.assembled = 1; return; }
    let placed = 0;
    // 부품 단위: 부품(또는 단위)마다 제 구간에서 위에서 떨어진다 · 서브모델 단위("차곡차곡"): 서브모델마다 제 구간에서 그 부품이 계획 순서로 하나씩 붙는다, 서브모델마다 제 방향에서.
    // 한 순간에 날아오는 서브모델은 둘까지 (subSchedule). 시작 · 길이는 assemblySlots — 도착 시각(arrivalFrames)과 같은 표.
    // 동작이 바뀌었다: 서브모델 단위 변경(S3) 전의 unit:'submodel' 조립은 서브모델 하나가 통째로(모든 부품이 같은 offset) 0.25 동안 날아왔다 — 그렇게 저장된 트랙도 이제 이렇게 움직인다.
    // 편집기에 단위를 고르는 칸이 없어 그런 트랙은 템플릿 · 편집기로는 만들어지지 않았다 (분해의 서브모델 단위는 그대로 통째로)
    let appr: ReadonlyMap<string, Approach> | null | undefined; // 날고 있는 부품이 처음 나올 때 한 번 — 멈춘 프레임(다 놓였거나 아직 안 시작)은 접근 경로를 계산하지 않는다 (시작 자리가 있는 트랙은 처음부터)
    const st = startOf(model, a, moved, tracks); // 시작 자리(분해)가 있으면 아직 놓이지 않은 부품도 그 자리에 보인다 — 어느 길도 막혀 날아올 수 없는 부품(제자리에서 나타나는 부품)만 빼고
    if (st && appr === undefined) appr = apprOf ? apprOf() : null;
    for (const sl of assemblySlots(plan, a)) {
      const q = (p - sl.start) / sl.fall;
      if (p < 0 || q < 0) { // 아직 놓이지 않음
        if (st && !appr?.get(sl.ids[0]!)?.inplace && !appr?.get(sl.ids[0]!)?.loose) { for (const id of sl.ids) move(acc, [id], a.float ? add(st.at(id) ?? [0, 0, 0], floatHover(a, id, localFrame, fps, 1)) : st.at(id) ?? [0, 0, 0], a.float ? floatTilt(model, a, st.layout, id, 1) : null, true); } else move(acc, sl.ids, [0, 0, 0], null, false);
        continue;
      }
      if (q >= 1) { if (!a.lump) placed += sl.ids.length; continue; } // 덩어리의 부품은 덩어리가 제자리에 붙을 때(트랙 끝)에야 놓인 것이다
      if (appr === undefined) appr = apprOf ? apprOf() : null;
      const ap = appr?.get(sl.ids[0]!);
      const d = partTravelMm(model, a, sl.ids, dist);
      const left = overshootFloor(a, 1 - trackEase(a, q), ap?.dist ?? d);
      // 막힌 부품(approach inplace): 날아오지 않고 popAt에 제자리에 불투명하게 나타난다 — 뚫고 들어가지도, 비치지도(투명 → 불투명은 흰 배경과 섞여 밝아 보였다) 않는다
      if (ap?.inplace) { move(acc, sl.ids, [0, 0, 0], null, q >= APPROACH_CONFIG.inplace.popAt); continue; }
      // 바닥에 펼친 자리의 부품 (퍼져서 모이기 — 2026-12-25 주인 결정: 가져와서 "설명서처럼" 천천히 끼운다): 같은 길을 운반 → 정렬 → 누르기의 시간표로 지난다. 끼우는 구간(via → 제자리)에서 천천히 눌려 앉는다.
      // 시간표는 SPREAD_CONFIG.seat (트랙에 seat 필드를 두지 않는다 — 저장 스키마 그대로)
      if (st && st.liftOf(sl.ids[0]!) !== undefined) {
        const cfg = SPREAD_CONFIG.seat[a.stagger ? 'burst' : 'individual']; const frames = sl.fall * Math.max(1, a.durationFrames - 1);
        const seat = (hoverMax: number) => ({ hoverMm: Math.min(cfg.hoverMm, hoverMax), alignFrames: Math.round(cfg.alignSeconds * fps), pressFrames: Math.max(1, Math.round(cfg.pressSeconds * fps)), creep: cfg.creep });
        if (ap?.loose) { const L = ap.dist ?? d; move(acc, sl.ids, scale(ap.dir, seatRemaining(seat(L / 2), frames, q * frames, L, (x) => trackEase(a, x)).remain), null, true); continue; }
        for (const id of sl.ids) {
          const e = st.at(id) ?? [0, 0, 0]; const via = ap?.via ?? st.viaOf(id, e); const lift = st.liftOf(id) ?? 0; const len = tableSeatLength(e, via, lift);
          move(acc, [id], tableSeatPath(e, via, lift, seatRemaining(seat(len.hoverMax), frames, q * frames, len.total, (x) => trackEase(a, x)).remain), null, true);
        }
        continue;
      }
      if (st && ap?.loose) { move(acc, sl.ids, scale(ap.dir, (ap.dist ?? d) * left), null, true); continue; } // 분해 자리에서 오는 길이 막힌 부품: 막히지 않는 쪽에서 짧게
      if (st) { for (const id of sl.ids) { const e = st.at(id) ?? [0, 0, 0]; const l = overshootFloor(a, 1 - trackEase(a, q), Math.hypot(e[0], e[1], e[2])); const pos = st.pathOf(id, e, ap?.via ?? st.viaOf(id, e), l); move(acc, [id], a.float ? add(pos, floatHover(a, id, localFrame, fps, l)) : pos, a.float ? floatTilt(model, a, st.layout, id, l) : spin(sl.u, l), true); } continue; }
      if (a.seat) { // 눌러 끼우기 (Guided): 끼우는 축으로 운반 → 정렬 → 누르기. 회전은 운반 구간에서만 (끼울 자세로 돌려서 맞춘다) — evaluate의 다른 경로와 달리 부품 하나의 비행 프레임으로 센다
        const axis = ap?.dir ?? insertAxes(model.instances[instanceIndex(model).get(sl.ids[0]!) ?? -1]?.transform)?.[0] ?? unitDir(a, sl.u, center);
        const s = seatRemaining(a.seat, sl.fall * Math.max(1, a.durationFrames - 1), q * sl.fall * Math.max(1, a.durationFrames - 1), ap?.dist ?? d, (x) => trackEase(a, x));
        const turn = a.spinDeg && s.turn > 0 ? quatFromAxisAngle(axis, ((seededUnit(a.seed + 1, sl.u.key) < 0.5 ? -1 : 1) * a.spinDeg * s.turn * Math.PI) / 180) : null;
        move(acc, sl.ids, scale(axis, s.remain), turn, true);
        continue;
      }
      move(acc, sl.ids, offsetOf(sl.u, left, ap, d), spin(sl.u, left), true);
    }
    if (a.lump) { // 덩어리: 조립 자리에서 덩어리 전체가 같은 오프셋으로 제자리까지 (앞 from에서는 조립 자리 그대로)
      const t = Math.max(0, Math.min(1, (p - a.lump.from) / (1 - a.lump.from)));
      if (a.lump.via) { // 덩어리 붙이기: 옆자리 → 거쳐 가는 점 → 눌러 끼우기
        const at = lumpPath(a.lump.offset, a.lump.via, a.lump.press ?? 0.25, t);
        if (at[0] || at[1] || at[2]) move(acc, plan.units.flatMap((u) => u.ids), at, null, true);
      } else {
        const k = 1 - trackEase(a, t);
        if (k > 0) move(acc, plan.units.flatMap((u) => u.ids), [a.lump.offset[0] * k, a.lump.offset[1] * k, a.lump.offset[2] * k], null, true);
      }
    }
    out.assembled = plan.targetCount ? placed / plan.targetCount : 1;
    return;
  }
  // explode: 나갔다가 멈추고 돌아온다. 순서대로 조금씩 늦게 (최대 0.15) — p = 1에서 모두 원래 자리
  if (p < 0 || p >= 1) return;
  for (const u of plan.units) {
    const d = n === 1 ? 0 : (plan.rank.get(u.key)! / (n - 1)) * 0.15;
    const amount = trackEase(a, (p - d) / 0.3) * (1 - trackEase(a, (p - 0.55 - d) / 0.3));
    if (amount > 0) move(acc, u.ids, offsetOf(u, amount), spin(u, amount), true);
  }
}

/** 한 장면의 한 프레임에서 부품 상태 (evaluate의 model과 같다 — 카메라 · 글자 없이. 검증기 · 점검용) */
export function modelStateAt(scene: Scene, model: ModelInfo | null, localFrame: number, fps: number): ModelState { return modelState(scene, model, localFrame, fps); }
function modelState(scene: Scene, model: ModelInfo | null, localFrame: number, fps: number): ModelState {
  const out: { assembled: number | null; highlight: ModelState['highlight']; source: AnimationOrder | null } = { assembled: null, highlight: null, source: null };
  const acc: Acc = new Map();
  // 모델 정보가 없으면 부품을 움직이지 않고 진행률도 모른다 (null — 진행률 글자는 숨는다)
  if (model) {
    let all: SceneApproach | null | undefined;
    const sceneApproach = () => (all === undefined ? (all = approachOf(model, scene.animationTracks, scene.durationFrames)) : all);
    scene.animationTracks.forEach((a, i) => applyTrack(model, a, localFrame, scene.durationFrames, fps, acc, out, a.kind === 'assemble' && a.approach !== 'free' ? () => sceneApproach()?.[i] ?? null : null, startMovers(model, scene.animationTracks), scene.animationTracks));
  }
  const instances: Record<string, InstanceState> = {};
  for (const [id, s] of acc) {
    if (!s.visible || (s.opacity !== undefined && s.opacity < 1) || s.offset[0] !== 0 || s.offset[1] !== 0 || s.offset[2] !== 0 || !isIdentityQuat(s.rotation)) instances[id] = s;
  }
  return { assetId: modelAssetId(scene), instances, assembled: out.assembled, highlight: out.highlight, orderSource: out.source };
}

const modelAssetId = (scene: Scene) => (scene.kind === 'model' ? scene.assetRefs[0] ?? null : null);

// ── 장면 · 카메라 ──
const presetCache = new WeakMap<Scene, Map<string, Keyframe[]>>();
/** 조립 컷 따라가기(framing.build)는 계산해 둔 객체를 그대로 돌려주니 그 객체의 번호가 곧 키 */
const buildIds = new WeakMap<object, number>(); let buildCount = 0;
const buildId = (b: object) => { let n = buildIds.get(b); if (n === undefined) { n = ++buildCount; buildIds.set(b, n); } return n; };
/**
 * 장면의 카메라 키프레임: 저장된 것, 없으면 프리셋 + 실제 모델 상자. framing(시작 방위각 · 모델 자리)은 cameraFraming(snapshot, scene, bounds) —
 * 스냅샷이 있는 곳은 늘 sceneCameraKeys를 쓴다 (미리보기 · 내보내기 · 키프레임 굳히기가 같은 경로)
 */
export function sceneCameraKeyframes(scene: Scene, bounds: Bounds, aspect: ProjectSnapshot['aspect'], framing: CameraFraming = {}): Keyframe[] {
  if (scene.cameraTrack.keyframes.length || !scene.cameraTrack.preset) return scene.cameraTrack.keyframes;
  const r = framing.region, fb = framing.fitBounds;
  const key = `${aspect}|${bounds.min.join(',')}|${bounds.max.join(',')}|${bounds.hull ? `${bounds.hull.length}:${bounds.hull.flat().join(',')}` : ''}|${framing.azimuthDeg ?? ''}|${framing.turntable ? `${framing.turntable.fromDeg},${framing.turntable.toDeg}` : ''}|${r ? `${r.x},${r.y},${r.w},${r.h}` : ''}|${framing.shadow ? `${framing.shadow.azDeg},${framing.shadow.elDeg},${framing.shadow.heroDeg ?? ''}` : ''}|${fb ? `${fb.min.join(',')},${fb.max.join(',')}` : ''}|${framing.reference ? `${framing.reference.x},${framing.reference.y},${framing.reference.w},${framing.reference.h}` : ''}|${framing.build ? buildId(framing.build) : ''}|${framing.arc ?? ''}|${framing.shots ? buildId(framing.shots) : ''}|${framing.start ? JSON.stringify(framing.start) : ''}`;
  let m = presetCache.get(scene); if (!m) { m = new Map(); presetCache.set(scene, m); }
  let ks = m.get(key);
  if (!ks) {
    const o = scene.cameraTrack.options;
    // 구도 계획이 있으면 그 구도들을 잇는 경로 (Cinematic Assembly — camera-shots), 없으면 프리셋 (예전 장면은 이 줄이 아무 일도 안 한다)
    const plan = o.shots?.length ? o.shots : framing.shots?.length ? framing.shots : null; // 사람이 둔 구도 계획이 먼저, 없으면 쇼케이스가 계산한 따라가기 구도
    ks = plan ? shotKeyframes(plan, bounds, aspect, scene.durationFrames, o.fov, framing) : cameraPresetKeyframes(scene.cameraTrack.preset, bounds, aspect, scene.durationFrames, o, framing);
    m.set(key, ks);
  }
  return ks;
}

/**
 * 이 장면에서 보이는 글자 상자 (모델 자리를 정할 때 · 글자가 있는 장면인지). 데이터가 없어 숨는 글자 · 라벨(부품을 가리키는 글자)은 뺀다.
 * framing = 모델 구도용: 템플릿 글자 줄의 글자는 늘 템플릿 자리로 센다 (text-home framingBox) · 직접 더한 글자는 피하지 않는다 — 글자를 어떻게 움직이거나 고쳐도 모델이 줄거나 비켜서지 않고, 글자가 모델 위에 얹힌다
 */
export function sceneTextBoxes(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds | null, framing = false): { clipId: string; trackId: string; box: Box }[] {
  const work = sizedWork(snapshot.work, bounds);
  const live = { assembled: scene.animationTracks.some((a) => a.kind === 'assemble') ? 0 : null };
  const end = scene.startFrame + scene.durationFrames;
  const yielded = yieldedLinks(snapshot);
  return snapshot.tracks.flatMap((t) => (t.type !== 'text' || t.hidden ? [] : t.clips
    .filter((c) => c.box && c.text && !c.targetIds.length && c.startFrame < end && c.startFrame + c.durationFrames > scene.startFrame && !yielded.has(c.id) && resolveText(c.text, work, live) !== null)
    .flatMap((c) => { const box = framing ? framingBox(snapshot, t, c) : c.box; return box ? [{ clipId: c.id, trackId: t.id, box }] : []; })));
}

/** 부품이 움직여 모델 상자 밖으로 나가는 장면(분해)은 그만큼 넓힌 상자로 맞춘다 — 조립은 부품이 밖에서 들어오는 것이 연출이라 넓히지 않는다 */
function motionBounds(scene: Scene, bounds: Bounds): Bounds {
  let grow = 0;
  for (const a of scene.animationTracks) if (a.kind === 'explode') grow = Math.max(grow, travelMm(a, bounds));
  let out: Bounds = grow ? { min: [bounds.min[0] - grow, bounds.min[1] - grow, bounds.min[2] - grow], max: [bounds.max[0] + grow, bounds.max[1] + grow, bounds.max[2] + grow] } : bounds;
  // 분해 자리에서 시작하는 조립(start)은 분해 상태가 보이니 그 상자까지 넓힌다
  const started = scene.animationTracks.filter((a) => a.kind === 'assemble' && a.start);
  const model = started.length ? modelOfBounds.get(bounds) : undefined;
  if (model) for (const a of started) { const b = (a.start!.kind === 'table' ? tableLayoutOf(model, scene.animationTracks) : null)?.bounds ?? explodeLayout(model, a.start!).bounds; out = { min: out.min.map((v, k) => Math.min(v, b.min[k]!)) as Vec3, max: out.max.map((v, k) => Math.max(v, b.max[k]!)) as Vec3 }; }
  return out;
}

/**
 * 프리셋 카메라의 구도 입력 (계획 3.1): 시작 방위각 = heroAzimuth(정면 + 3/4). options.fill이 있는 장면만 모델 자리(글자를 피한 안전영역)와 맞출 상자를 더한다 —
 * 예전 장면은 방위각만 (정면을 고르지 않았으면 예전과 같은 35°)
 */
export function cameraFraming(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): CameraFraming {
  const f = modelFraming(snapshot, scene, bounds);
  // 조립 컷: 지금까지 놓인 부품에 맞춰 서서히 물러난다 (build-follow) — 놓인 부품을 알 수 있을 때(부품이 있는 모델 정보)만
  const b = f.turntable && isBuildScene(scene) ? buildFollowOf(snapshot, bounds)?.get(scene.id) : undefined;
  // 쇼케이스의 Build 장면: 지금 조립되는 부품을 따라가는 구도 (showcase-follow) — 사람이 만든 카메라(키프레임 · 경로)가 있으면 쓰지 않는다
  const shots = !b && followsAssembly(snapshot.templateSlug, scene) ? showcaseShotsOf(snapshot, scene, bounds) : null;
  return b ? { ...f, build: b } : shots ? { ...f, shots } : f;
}

/** 쇼케이스 따라가기 구도 (모델 · 조립 트랙 · 장면 길이 · 끝 자세마다 한 번 계산해 기억한다 — 프레임마다 · 비율마다 다시 풀지 않게). 모델 정보(부품)를 알 수 없으면 null = 예전 orbit 그대로 */
const showcaseCache = new WeakMap<ModelInfo, WeakMap<readonly AnimationTrack[], Map<string, ShowcaseFollowPlan | null>>>();
export const showcaseShotsOf = (snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): CameraShot[] | null => showcasePlanOf(snapshot, scene, bounds)?.shots ?? null;
export function showcasePlanOf(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): ShowcaseFollowPlan | null {
  const model = modelOfBounds.get(bounds); if (!model) return null;
  const sorted = sortedScenes(snapshot.scenes); const next = sorted[sorted.findIndex((x) => x.id === scene.id) + 1];
  const no = next && next.kind === 'model' && next.cameraTrack.preset === 'orbit' ? next.cameraTrack.options : null;
  const o = scene.cameraTrack.options;
  const end = { yawDeg: heroAzimuth(snapshot) + (no?.yawOffsetDeg ?? 0), elevationDeg: no?.elevationDeg ?? SHOWCASE_FOLLOW_CONFIG.endElevationDeg, fill: no?.fill ?? DIRECTION_CONFIG.fill.target };
  const key = `${snapshot.fps}|${scene.durationFrames}|${o.elevationDeg}|${end.yawDeg}|${end.elevationDeg}|${end.fill}|${o.yawOffsetDeg ?? 0}`;
  let byTracks = showcaseCache.get(model); if (!byTracks) { byTracks = new WeakMap(); showcaseCache.set(model, byTracks); }
  let m = byTracks.get(scene.animationTracks); if (!m) { m = new Map(); byTracks.set(scene.animationTracks, m); }
  if (m.has(key)) return m.get(key)!;
  const items: ArrivalItem[] = []; let flightMm = 0;
  for (const a of scene.animationTracks) {
    if (a.kind !== 'assemble') continue;
    flightMm = Math.max(flightMm, travelMm(a, model.bounds));
    const span = Math.max(0, a.durationFrames - 1);
    for (const sl of assemblySlots(planFor(model, a), a)) items.push({ ids: sl.ids, start: a.startFrame + sl.start * span, arrive: a.startFrame + (sl.start + sl.fall) * span });
  }
  const plan = showcaseFollowPlan({ model, fps: snapshot.fps, durationFrames: scene.durationFrames, items, flightMm, elevationDeg: o.elevationDeg, endView: end, yawOffsetDeg: o.yawOffsetDeg });
  m.set(key, plan);
  return plan;
}

/** 조립 컷 따라가기 (스냅샷 · 상자마다 한 번 계산해 기억한다 — 프레임마다 부르는 평가가 다시 재지 않게) */
const followCache = new WeakMap<ProjectSnapshot, WeakMap<Bounds, ReturnType<typeof buildFollow>>>();
function buildFollowOf(snapshot: ProjectSnapshot, bounds: Bounds): ReturnType<typeof buildFollow> | null {
  const model = modelOfBounds.get(bounds); if (!model) return null;
  let m = followCache.get(snapshot); if (!m) { m = new WeakMap(); followCache.set(snapshot, m); }
  let hit = m.get(bounds);
  if (!hit) {
    hit = buildFollow(snapshot, { bounds, instances: model.instances, framing: (sc) => modelFraming(snapshot, sc, bounds), placed: (sc, lf) => placedParts(model, sc, lf, snapshot.fps) });
    m.set(bounds, hit);
  }
  return hit;
}
/** 장면 안 localFrame에서 제자리에 놓인 부품 (숨었거나 날아오는 중인 것은 뺀다) */
function placedParts(model: ModelInfo, scene: Scene, localFrame: number, fps: number): ModelInstanceInfo[] {
  const st = modelState(scene, model, localFrame, fps).instances;
  return model.instances.filter((i) => { const s = st[i.id]; return !s || (s.visible && s.offset[0] === 0 && s.offset[1] === 0 && s.offset[2] === 0); });
}

/**
 * 조립 템플릿(Exploded · Dynamic Assembly)의 글자 없는 모델 장면(Hook · 조립 구간): 9:16에서 안전영역 아래 UI 띠 일부까지 써서 모델이 위로 쏠리지 않고 화면 가운데에 온다 (숫자는 media-assembly-template-config의 region916).
 * 글자가 있는 장면(Reveal · 엔딩 카드)과 다른 비율은 null (글자를 피한 자리 그대로)
 */
export function assemblyRegion(snapshot: Pick<ProjectSnapshot, 'aspect' | 'templateSlug'>, scene: Pick<Scene, 'kind'>, textBoxes: number): Box | null {
  return snapshot.aspect === '9:16' && (snapshot.templateSlug === EXA_SLUG || snapshot.templateSlug === DYA_SLUG || snapshot.templateSlug === ASM_SLUG) && scene.kind === 'model' && textBoxes === 0 ? { ...ATPL_CONFIG.region916 } : null;
}

/** 조립의 마지막 장면(구도 계획이 있는)이 처음 설 자리 = 바로 앞 장면의 모델 자리 · 기준. 마지막 장면이 아니거나 앞이 모델 장면이 아니면 null */
function revealStartOf(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): NonNullable<CameraFraming['start']> | null {
  const sorted = sortedScenes(snapshot.scenes); const i = sorted.findIndex((x) => x.id === scene.id);
  const prev = i > 0 && i === sorted.length - 1 ? sorted[i - 1]! : null;
  if (!prev || prev.kind !== 'model' || !prev.sequence || prev.cameraTrack.options.fill === undefined) return null;
  const f = modelFraming(snapshot, prev, bounds);
  return { region: f.region ?? null, reference: f.reference ?? null };
}

/** 모델 구도 (조립 컷 따라가기를 더하기 전) */
function modelFraming(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): CameraFraming {
  const o = scene.cameraTrack.options;
  // focus(디테일): 그 묶음의 상자를 그 묶음 쪽에서 — 채우는 비율은 fill(없으면 기본 목표)
  const focus = scene.cameraTrack.preset === 'focus' && scene.kind === 'model' ? o.focus ?? null : null;
  const azimuthDeg = focus?.yawDeg ?? heroAzimuth(snapshot) + (o.yawOffsetDeg ?? 0);
  if ((o.fill === undefined && scene.cameraTrack.preset !== 'focus') || scene.kind !== 'model') return { azimuthDeg };
  const fitBounds = focus ? focus.box : motionBounds(scene, bounds);
  // 턴테이블: 이어진 장면 전체의 방위 범위 — 모델 가로 : 세로는 그 범위에서 가장 넓게 보일 때로 (모델 자리 · 키 큰 모델 판단이 도는 동안 바뀌지 않게)
  const turntable = o.turntable && scene.cameraTrack.preset === 'orbit' ? turntableRange(snapshot, scene) : null;
  const modelAspect = turntable
    ? Math.max(...Array.from({ length: Math.ceil(Math.abs(turntable.toDeg - turntable.fromDeg) / 10) + 1 }, (_, i) => projectedAspect(fitBounds, viewDir(Math.min(turntable.toDeg, turntable.fromDeg + i * 10), o.elevationDeg))))
    : projectedAspect(fitBounds, viewDir(azimuthDeg, o.elevationDeg));
  // 키 큰 모델 (CAM06b): 세로가 먼저 닿는 모델은 모델 자리를 위 · 아래로 넓혀 맞춘다 — 글자는 그대로 피한다. 디테일 컷은 그대로
  const zone = !focus ? tallZone(snapshot.aspect, modelAspect) : null;
  const region = regionAvoiding(snapshot.aspect, sceneTextBoxes(snapshot, scene, bounds, true).map((x) => x.box), modelAspect, zone ?? undefined);
  // 카메라 호: 쇼케이스(cinematic-reveal)의 orbit 장면은 장면 안에서 고도 · 거리가 완만하게 변한다 (모델 투어 · 사람이 만든 orbit은 그대로)
  const arc = !focus && !o.turntable && scene.cameraTrack.preset === 'orbit' && snapshot.templateSlug === 'cinematic-reveal' ? { arc: 'scene' as const } : {};
  const dio = dioramaRegion(snapshot.aspect, scene) ?? (snapshot.templateSlug === EXA_SLUG || snapshot.templateSlug === DYA_SLUG || snapshot.templateSlug === ASM_SLUG ? assemblyRegion(snapshot, scene, sceneTextBoxes(snapshot, scene, bounds, true).length) : null); // Diorama의 Build 장면: 안전영역 아래 UI 띠까지 쓰는 모델 자리 (그 자리가 채움의 기준이기도 하다)
  // 조립 템플릿의 마지막 장면(Reveal)이 구도 계획을 가졌으면 첫 구도는 앞 장면(조립)이 끝난 자리에서 시작한다 — 글자가 생기며 모델 자리가 바뀌어도 끝 자세에서 튀지 않게
  const start = !focus && snapshot.templateSlug === ASM_SLUG && o.shots?.length ? revealStartOf(snapshot, scene, bounds) : null;
  return { azimuthDeg, region: dio ?? region, fitBounds, ...(start ? { start } : {}), shadow: { ...keyLight(scene.environment.lighting), heroDeg: heroAzimuth(snapshot) }, ...(dio ? { reference: dio } : zone ? { reference: zone } : {}), ...(turntable ? { turntable } : {}), ...arc };
}

/**
 * 키 큰 모델의 모델 자리 (CAMERA_VIEW_CONFIG.tall): 투영한 가로 : 세로가 tall.aspect보다 작고, 안전영역에서 세로가 먼저 닿으면 안전영역을 위 · 아래로 넓힌 상자.
 * 아니면 null (예전 그대로 — 안전영역)
 */
export function tallZone(aspect: ProjectSnapshot['aspect'], modelAspect: number): Box | null {
  const T = CAMERA_VIEW_CONFIG.tall; const z = safeZoneRect(aspect);
  const [W, H] = MEDIA_CONFIG.image.size[aspect];
  if (!(modelAspect < T.aspect) || (z.w * W) / modelAspect <= z.h * H) return null;
  const y0 = Math.max(0.02, z.y - T.extendTop), y1 = Math.min(0.98, z.y + z.h + T.extendBottom);
  return y1 - y0 > z.h + 1e-6 ? { x: z.x, y: y0, w: z.w, h: y1 - y0 } : null;
}

/** 사람이 고른 카메라 경로(options.path)를 얹은 장면. scene = 평가에 쓸 장면(경로를 쓸 수 없으면 Auto 그대로인 원래 장면), problem = 쓰지 못한 이유 */
export type SteeredScene = { scene: Scene; problem: CameraPathProblem | null };
const steerCache = new WeakMap<Scene, Map<string, Scene>>();
const pathCheckCache = new WeakMap<Keyframe[], CameraPathProblem | null>();
/**
 * 카메라 경로(Quick "Camera path")를 얹은 장면 (camera-path steerTrack) — 경로가 없으면 같은 장면 그대로 (예전과 100% 같다).
 * 얹은 경로는 그 장면의 실제 키프레임으로 점검한다: 컷 처음 ~ 끝의 자세마다 카메라가 모델 상자 밖이고(director focusOptions와 같은 1mm),
 * 맞출 상자(디테일 묶음 · 모델)가 화면 안 — 상자 기준 맞춤(fill · focus)이면 안전영역 안. 어기면 그 컷은 Auto로 돌고 problem이 화면의 "Needs a look"이 된다.
 * 장면 · 경로마다 같은 객체를 돌려준다 (프리셋 키프레임 캐시가 장면 객체에 붙는다)
 */
export function steeredScene(snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): SteeredScene {
  const path = scene.cameraTrack.options.path;
  if (!path) return { scene, problem: null };
  const r = steerTrack(snapshot, scene);
  if (r.problem) return { scene, problem: r.problem };
  if (r.track === scene.cameraTrack) return { scene, problem: null };
  let m = steerCache.get(scene); if (!m) { m = new Map(); steerCache.set(scene, m); }
  const k = JSON.stringify(r.track);
  let steered = m.get(k); if (!steered) { steered = { ...scene, cameraTrack: r.track }; m.set(k, steered); }
  const framing = cameraFraming(snapshot, steered, bounds);
  const keys = sceneCameraKeyframes(steered, bounds, snapshot.aspect, framing);
  let problem = pathCheckCache.get(keys);
  if (problem === undefined) { problem = cameraPathProblem(snapshot, steered, keys, bounds, framing.fitBounds ?? null, framing.reference ?? null); pathCheckCache.set(keys, problem); }
  if (problem) return { scene, problem };
  if (!path.start && !path.end) return { scene: steered, problem: null };
  const v = viewedScene(snapshot, steered, path, keys, bounds, framing);
  return v.problem ? { scene, problem: v.problem } : v;
}

/** 시점(Quick "Camera" D10)을 얹은 장면 — 시작 · 끝 자세 사이의 키프레임 (camera-view viewKeyframes). 같은 장면 · 같은 모델 상자면 같은 객체 */
const viewCache = new WeakMap<Scene, Map<string, SteeredScene>>();
function viewedScene(snapshot: ProjectSnapshot, steered: Scene, path: CameraPath, autoKeys: Keyframe[], bounds: Bounds, framing: CameraFraming): SteeredScene {
  const front = snapshot.direction?.frontYawDeg ?? 0;
  const k = `${JSON.stringify([path.start ?? null, path.end ?? null])}|${snapshot.aspect}|${front}|${bounds.min.join(',')}|${bounds.max.join(',')}|${bounds.hull?.length ?? 0}|${JSON.stringify(framing)}`;
  let m = viewCache.get(steered); if (!m) { m = new Map(); viewCache.set(steered, m); }
  const hit = m.get(k); if (hit) return hit;
  const ends = endPoses(autoKeys, steered.durationFrames)!;
  const poseOf = (v: CameraView) => viewPose(v, viewFit(v, bounds), snapshot.aspect, front, steered.cameraTrack.options.fov, framing.region ?? safeZoneRect(snapshot.aspect));
  const a = path.start ? poseOf(path.start) : ends[0]; const b = path.end ? poseOf(path.end) : ends[1];
  const o = steered.cameraTrack.options;
  const sweep = steered.cameraTrack.preset === 'fly-through' ? 1 : o.turnDeg;
  const keys = viewKeyframes(a, b, steered.durationFrames, o.easing, sweep);
  const problem = viewProblem(snapshot.aspect, steered.durationFrames, keys, bounds, path.start ?? path.end!, path.end ?? path.start!);
  // 쓰지 못하면 그 컷은 Auto (steeredScene이 원래 장면을 돌려준다)
  const out: SteeredScene = { scene: problem ? steered : { ...steered, cameraTrack: { ...steered.cameraTrack, keyframes: keys } }, problem };
  m.set(k, out);
  return out;
}
/** 시점이 맞추는 것: 고른 디테일 묶음의 상자, 없으면 모델 */
export const viewFit = (v: CameraView, bounds: Bounds): Bounds => v.detail?.focus.box ?? bounds;
/**
 * 시점 경로의 점검: 컷 처음 ~ 끝 자세마다 카메라가 모델 상자 안이면 'inside-model', 맞출 것이 화면에 하나도 걸치지 않으면 'off-frame'.
 * 사람이 고른 크기라 안전영역을 넘는 것은 괜찮다 (Fill the frame · 가까이)
 */
function viewProblem(aspect: ProjectSnapshot['aspect'], durationFrames: number, keys: Keyframe[], bounds: Bounds, a: CameraView, b: CameraView): CameraPathProblem | null {
  const C = CAMERA_PATH_CONFIG; const g = C.insideGapMm; const last = Math.max(0, durationFrames - 1);
  for (let i = 0; i < C.samples; i++) {
    const p = i / (C.samples - 1); const pose = cameraAt(keys, Math.round(p * last)); if (!pose) return null;
    if (pose.position.every((v, k) => v > bounds.min[k]! - g && v < bounds.max[k]! + g)) return 'inside-model';
    const o = occupancy(pose, viewFit(p < 0.5 ? a : b, bounds), aspect);
    if (!o || o.box.x > FULL_FRAME.w || o.box.y > FULL_FRAME.h || o.box.x + o.box.w < 0 || o.box.y + o.box.h < 0) return 'off-frame';
  }
  return null;
}
export function cameraPathProblem(snapshot: ProjectSnapshot, sc: Scene, keys: Keyframe[], bounds: Bounds, fitBounds: Bounds | null, zone: Box | null = null): CameraPathProblem | null {
  const C = CAMERA_PATH_CONFIG; const g = C.insideGapMm; const tol = C.offFrameTolerance;
  const last = Math.max(0, sc.durationFrames - 1); const safe = zone ?? safeZoneRect(snapshot.aspect);
  for (let i = 0; i < C.samples; i++) {
    const pose = cameraAt(keys, Math.round((i / (C.samples - 1)) * last)); if (!pose) return null;
    if (pose.position.every((v, k) => v > bounds.min[k]! - g && v < bounds.max[k]! + g)) return 'inside-model';
    // 상자 기준 맞춤이면 맞춘 상자가 안전영역 안, 예전 경계구 맞춤이면 모델이 화면 안
    if (fitBounds) {
      const b = projectBox(pose, fitBounds, snapshot.aspect);
      if (!b || b.x < safe.x - tol || b.y < safe.y - tol || b.x + b.w > safe.x + safe.w + tol || b.y + b.h > safe.y + safe.h + tol) return 'off-frame';
    } else if (!boxInView(pose, bounds, snapshot.aspect).inView) return 'off-frame';
  }
  return null;
}

/** 스냅샷 안 장면의 카메라 키프레임 (framing까지, 카메라 경로를 얹어) — evaluate · 키프레임 편집 · 뷰포트가 같이 쓴다 */
export const sceneCameraKeys = (snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): Keyframe[] => {
  const sc = steeredScene(snapshot, scene, bounds).scene;
  return sceneCameraKeyframes(sc, bounds, snapshot.aspect, cameraFraming(snapshot, sc, bounds));
};
/** 키프레임도 프리셋도 없는 장면의 자세 (영웅 각도에서 멈춘 orbit) */
export const restingPose = (snapshot: ProjectSnapshot, scene: Scene, bounds: Bounds): CameraPose =>
  cameraAt(cameraPresetKeyframes('orbit', bounds, snapshot.aspect, scene.durationFrames, { turnDeg: 0 }, { azimuthDeg: heroAzimuth(snapshot) }), 0)!;

export function evaluateScene(snapshot: ProjectSnapshot, scene: Scene, localFrame: number, ctx: EvalContext = {}): SceneFrame {
  const f = Math.max(0, Math.min(scene.durationFrames - 1, Math.floor(localFrame)));
  const base = { sceneId: scene.id, localFrame: f, kind: scene.kind, environment: scene.environment };
  if (scene.kind === 'media') {
    const m = scene.mediaMotion;
    const t = scene.durationFrames <= 1 ? 1 : f / (scene.durationFrames - 1);
    // 움직임은 처음 moveFrames 동안만 (그 뒤는 끝 모습으로 머문다 — Detail Reveal의 "이동 1초 + Hold time")
    const p = m ? (m.moveFrames ? Math.min(1, f / m.moveFrames) : t) : 0; const e = m ? ease(m.easing, p) : 0;
    // 사진 여러 장을 차례로 (mediaSequence — 실물 창작자 P1): 시간으로 사진을 고른다. 없으면 assetRefs[0] 하나
    const assetId = scene.mediaSequence ? sequencePick(scene, f, snapshot.fps).assetId : scene.assetRefs[0] ?? null; const clip = mediaClipOf(scene);
    const isVideo = !!assetId && snapshot.assets.some((a) => a.id === assetId && a.kind === 'video');
    const src = isVideo ? mediaSourceFrame(clip, f, ctx.mediaFrames?.[assetId!]) : 0; const rate = clipRateOf(clip);
    const zoom = !m ? 1 : m.fromFit ? m.zoomTo : lerp(m.zoomFrom, m.zoomTo, e);
    // 사진 편집 (photoEdits): 자른 곳 · 밝기. 가까이 보는 점(원본 좌표)은 자른 상자 기준으로 옮긴다
    const edit = isVideo ? null : photoEditOf(snapshot, assetId); const crop = edit?.crop;
    const inCrop = (v: number, at: number, len: number) => (crop ? Math.max(0, Math.min(1, (v - at) / len)) : v);
    return { ...base, camera: null, model: null, media: { assetId, zoom, fit: clip.fit, ...(scene.mediaBox ? { box: scene.mediaBox } : {}),
      ...(crop ? { crop } : {}), ...(edit?.brightness ? { brightness: edit.brightness } : {}),
      ...(m?.focus ? { focus: { x: inCrop(lerp(m.focus.from.x, m.focus.to.x, e), crop?.x ?? 0, crop?.w ?? 1), y: inCrop(lerp(m.focus.from.y, m.focus.to.y, e), crop?.y ?? 0, crop?.h ?? 1) } } : {}),
      ...(m?.fromFit ? { fromFit: e } : {}),
      video: isVideo ? { sourceFrame: src, seconds: src / snapshot.fps, muted: clipMutedNow(clip), ...(rate !== 1 ? { rate } : {}) } : null }, lights: null };
  }
  const id = modelAssetId(scene);
  const model = id ? ctx.models?.[id] ?? null : null;
  const bounds = model?.bounds ?? DEFAULT_BOUNDS;
  const keys = sceneCameraKeys(snapshot, scene, bounds);
  const pose = cameraAt(keys, f) ?? restingPose(snapshot, scene, bounds);
  // 바닥에 펼친 자리가 있는 장면은 펼친 부품까지 보이는 거리로 (모델 상자만으로 자르면 카메라 쪽에 펼친 부품이 잘린다)
  // 바닥에 펼친 자리가 있는 장면(조립 스타일 "퍼져서 모이기")은 펼친 자리까지 담는다: 자르는 면도 그 상자로, 카메라는 모델 크기에 묶인 거리 한도 밖까지 물러날 수 있다 (wide)
  const table = model ? tableLayoutOf(model, scene.animationTracks) : null;
  const camera: CameraState = { ...pose, ...clipPlanes(pose, table?.bounds ?? bounds), framing: model ? 'model' : 'default-bounds', ...(table ? { wide: true as const } : {}) };
  // 렌즈 효과 (S11): 켜진 장면만 — 꺼진 장면은 이 줄이 아무 일도 안 한다 (cameraAt를 한 번 더 부르지도 않는다)
  if (hasLens(scene)) {
    // 조립 순서를 보여 주는 장면(설명서처럼 · 퍼져서 모이기)은 처음부터 끝까지 또렷하게 — 초점 흐림을 쓰지 않는다 (2026-12-25 주인). 저장된 프로젝트에도 바로 적용된다
    const dof = scene.sequence?.kind === 'guided' || scene.sequence?.kind === 'spread' ? null : dofAt(scene.lens, pose, f);
    const mb = scene.lens!.motionBlur ? motionBlurAt(scene.lens, f > 0 ? cameraAt(keys, f - 1) : null, pose, bounds, snapshot.fps) : null;
    if (dof || mb) camera.lens = { ...(dof ? { dof } : {}), ...(mb ? { motionBlur: mb } : {}) };
  }
  const ms = modelState(scene, model, f, snapshot.fps);
  // 쇼케이스의 Build 장면: 지금 조립 중인 구역에 하이라이트 (showcase-follow의 구역 — 구도와 같은 계획). 다른 하이라이트(highlight 트랙)가 있으면 ids를 합치고 amount는 큰 쪽
  if (model && followsAssembly(snapshot.templateSlug, scene)) {
    const plan = showcasePlanOf(snapshot, scene, bounds); const zh = plan ? zoneHighlightAt(plan.zones, f) : null;
    if (zh) {
      const H = SHOWCASE_FOLLOW_CONFIG.highlight; const prev = ms.highlight;
      ms.highlight = prev ? { ...prev, ids: [...new Set([...prev.ids, ...zh.ids])], amount: Math.max(prev.amount, zh.amount), dimOthers: Math.max(prev.dimOthers, H.dim), look: 'cinematic', strength: Math.max(prev.strength ?? 0, H.strength) }
        : { ids: zh.ids, amount: zh.amount, dimOthers: H.dim, look: 'cinematic', strength: H.strength };
    }
  }
  return { ...base, camera, model: ms, media: null, lights: lightRig(lightingAt(scene, f), pose, { heroDeg: heroAzimuth(snapshot), background: scene.environment.background }) };
}

/** 그 프레임의 장면 (끝 뒤는 마지막 장면) */
export function sceneAt(snapshot: ProjectSnapshot, frame: number): { scene: Scene; index: number } | null {
  const scenes = sortedScenes(snapshot.scenes);
  if (!scenes.length) return null;
  for (let i = 0; i < scenes.length; i++) { const s = scenes[i]!; if (frame < s.startFrame + s.durationFrames) return { scene: s, index: i }; }
  return { scene: scenes[scenes.length - 1]!, index: scenes.length - 1 };
}

// ── 클립 ──
const fadeFactor = (c: Clip, frame: number) => {
  const into = frame - c.startFrame, left = c.startFrame + c.durationFrames - 1 - frame;
  let k = 1;
  if (c.fadeInFrames > 0 && into < c.fadeInFrames) k = Math.min(k, (into + 1) / (c.fadeInFrames + 1));
  if (c.fadeOutFrames > 0 && left < c.fadeOutFrames) k = Math.min(k, (left + 1) / (c.fadeOutFrames + 1));
  return k;
};
const active = (c: Clip, frame: number) => frame >= c.startFrame && frame < c.startFrame + c.durationFrames;

/**
 * 프로젝트의 한 프레임 (전역, 0부터). 범위를 넘으면 처음 · 끝으로. 장면이 없으면 null
 */
export function evaluate(snapshot: ProjectSnapshot, frame: number, ctx: EvalContext = {}): FrameState | null {
  const f = Math.max(0, Math.min(snapshot.durationFrames - 1, Math.floor(frame)));
  const at = sceneAt(snapshot, f);
  if (!at) return null;
  const { scene, index } = at;
  const sf = evaluateScene(snapshot, scene, f - scene.startFrame, ctx);
  // 전환: 장면 첫 durationFrames 동안. 이전 장면은 마지막 프레임 그대로 (첫 장면이면 배경에서)
  let transition: TransitionState | null = null;
  const tr = scene.transition;
  if (tr.type !== 'cut' && tr.durationFrames > 0 && sf.localFrame < tr.durationFrames) {
    const prev = index > 0 ? sortedScenes(snapshot.scenes)[index - 1]! : null;
    transition = { type: tr.type, ...(transitionChoiceOf(tr) !== tr.type ? { kind: tr.kind! } : {}), dir: transitionDirOf(tr), progress: sf.localFrame / tr.durationFrames, from: prev ? evaluateScene(snapshot, prev, prev.durationFrames - 1, ctx) : null };
  }
  // 사진이 바뀌는 순간의 짧은 디졸브 (장면 안 — 장면 사이 전환과 같은 그리기를 쓴다. 이 프레임의 앞 사진이 from)
  if (!transition && scene.mediaSequence?.blend && sf.media) {
    const pick = sequencePick(scene, sf.localFrame, snapshot.fps);
    if (pick.prev) transition = { type: 'cross-dissolve', dir: transitionDirOf({}), progress: pick.progress, from: { ...sf, media: { ...sf.media, assetId: pick.prev, video: null } } };
  }
  const overlays: OverlayState[] = [];
  const audio: AudioState[] = [];
  // 크기 글자: 직접 넣은 값, 없으면 모델 상자에서 잰 값 (ML-019)
  const work = sizedWork(snapshot.work, projectModelBounds(snapshot, ctx.models));
  // 라벨의 선 (ML-102): 3D 장면에서 그 부품(숨긴 것은 빼고)의 이 프레임 자리 가운데 → 화면. 모델 정보가 없으면 선이 없다
  const model = sf.kind === 'model' && sf.camera && sf.model?.assetId ? ctx.models?.[sf.model.assetId] ?? null : null;
  const leaderOf = (c: Clip): Leader | null => {
    if (!model || !c.box || !sf.camera) return null;
    const states = sf.model!.instances;
    const pts = resolveTargets(model, c.targetIds).flatMap((i) => {
      const s = states[i.id]; const p = position(i);
      return !p || (s && !s.visible) ? [] : [s ? add(p, s.offset) : p];
    });
    return leaderLine(c.box, anchorOf(pts, sf.camera, snapshot.aspect));
  };
  snapshot.tracks.forEach((t, ti) => {
    if (t.hidden) return;
    for (const c of t.clips) {
      if (!active(c, f)) continue;
      if (t.type === 'audio') {
        if (!c.assetId) continue;
        audio.push({ clipId: c.id, trackId: t.id, assetId: c.assetId, gain: c.muted ? 0 : c.audioGain * fadeFactor(c, f) * keyFactorAt(c.gainKeys, f - c.startFrame, c.durationFrames), sourceFrame: c.inFrame + (f - c.startFrame) });
        continue;
      }
      let text: string | null = null;
      if (t.type === 'text') {
        if (!c.text) continue;
        if (c.text.binding === 'work-link' && yieldedLinks(snapshot).has(c.id)) continue; // 사람이 쓴 행동 유도가 같은 때 있으면 주소 줄은 물러난다 (./ending)
        text = resolveText(c.text, work, { assembled: sf.model?.assembled ?? null }, ctx.format);
        if (text === null) continue; // 데이터가 없으면 숨긴다
      }
      // textAnim이 있는 글자만 움직임 식으로 (없으면 예전 페이드 식 그대로 — fadeFactor)
      const motion = t.type === 'text' && c.textAnim ? textMotion(c, f, snapshot.fps) : null;
      overlays.push({
        clipId: c.id, trackId: t.id, kind: t.type === 'text' ? 'text' : c.assetId ? 'image' : 'shape', zIndex: t.zIndex * 1000 + ti,
        opacity: c.opacity * (motion ? motion.alpha : fadeFactor(c, f)), box: c.box, text, textStyle: c.textStyle, assetId: c.assetId, shape: c.shape,
        ...(t.type === 'text' && c.targetIds.length ? { leader: leaderOf(c) } : {}),
        ...(motion && isMoving(motion) ? { motion } : {}),
        ...(c.rotationDeg ? { rotationDeg: c.rotationDeg } : {}),
      });
    }
  });
  // 사진 장면 위 알약 (Day n · Before · After): 글자 클립 없이 장면에서 만든다 — 사진 열여덟 장에 글자 클립 열여덟 개를 두지 않는다. 날짜가 없거나 순서가 어긋나면 Day는 빠진다
  const label = scene.mediaSequence?.label;
  if (label && sf.kind === 'media') {
    const day = label === 'day' ? dayLabelOf(snapshot, scene, sf.media?.assetId ?? null) : null;
    const text = label === 'day' ? (day === null ? null : (ctx.format ?? defaultFormat)({ binding: 'day', n: day })) : (ctx.format ?? defaultFormat)({ binding: label });
    if (text !== null) overlays.push({ clipId: `${scene.id}-pill`, trackId: 'media-pill', kind: 'text', zIndex: 20_000_000, opacity: 1, box: pillBox(snapshot.aspect), text, textStyle: PILL_STYLE, assetId: null, shape: null });
  }
  overlays.sort((a, b) => a.zIndex - b.zIndex);
  if (ctx.credit) {
    const texts = overlays.filter((o) => o.kind === 'text' && o.box);
    const lifted = liftOffCredit(texts.map((o) => o.box), snapshot.aspect);
    texts.forEach((o, i) => { o.box = lifted[i]!; });
  }
  const post = snapshot.post ? framePost(snapshot, f) : null;
  return { ...sf, frame: f, seconds: f / snapshot.fps, sceneIndex: index, overlays, audio, transition, ...(snapshot.retouch ? { retouch: snapshot.retouch } : {}), ...(post && !isNeutralPost(post) ? { post } : {}) };
}

/** 내보내기의 오디오 믹스 계획 (초 단위). 소리를 끈 클립 · 숨긴 트랙은 뺀다 — 음원이 없어도 무음으로 정상 출력 (ML-021) */
export function audioMix(snapshot: ProjectSnapshot): { clipId: string; assetId: string; startS: number; offsetS: number; durationS: number; gain: number; fadeInS: number; fadeOutS: number; loop: boolean; keys?: SecondsKey[] }[] {
  const s = (n: number) => n / snapshot.fps;
  return snapshot.tracks.filter((t) => t.type === 'audio' && !t.hidden).flatMap((t) => t.clips.filter((c) => c.assetId && !c.muted && c.audioGain > 0).map((c) => ({
    clipId: c.id, assetId: c.assetId!, startS: s(c.startFrame), offsetS: s(c.inFrame), durationS: s(c.durationFrames), gain: c.audioGain, fadeInS: s(c.fadeInFrames), fadeOutS: s(c.fadeOutFrames),
    loop: c.loop !== false,
    // 볼륨 점 (초, 클립 시작 기준) — 있는 클립에만
    ...(c.gainKeys?.length ? { keys: c.gainKeys.map((k) => ({ at: s(k.frame), gain: k.gain })) } : {}),
  })));
}
