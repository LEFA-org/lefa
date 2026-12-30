// Media Lab v2 프로젝트 그래프 (PRD 4.1 · 4.2): 타입 · 검증 · 프레임 도우미. 순수 — 웹 에디터와 내보내기가 같이 쓴다 (서버 전용 import 금지).
// 시간은 모두 정수 프레임. 장면 안의 카메라 · 애니메이션 프레임은 장면 시작 기준(로컬), 트랙의 클립은 프로젝트 기준(전역)
import { viewpointProblems } from './viewpoint-check';
import { MAX_VIEWPOINTS, type Viewpoint } from './viewpoints';
import { MEDIA_ASPECTS, MEDIA_BACKGROUNDS, MEDIA_CONFIG, type MediaAspect, type MediaBackground } from '../media-config';
import { AUDIO_KEY_CONFIG } from '../media-ft-audio-config';
import { STYLE_SLUGS, type StyleSlug } from '../media-direction-config';
import { LENGTH_CONFIG, LENGTH_MODES, maxTotalSecondsFor, type ProjectLength } from '../media-length-config';
import { LENS_CONFIG } from '../media-lens-config';
import { LIGHT_KEY_CONFIG } from '../media-light-key-config';
import { MOTION_CONFIG, MOTION_CURVES, type MotionCurve } from '../media-motion-config';
import { HIGHLIGHT_LOOK_CONFIG } from '../media-highlight-look-config';
import { ASSEMBLY_GROUPS_CONFIG } from '../media-assembly-groups-config';
import { ASEQ_FLOAT_RANGES, ASEQ_LUMP_RANGES, ASEQ_RANGES } from '../media-assembly-sequence-config';
import { GUIDED_RANGES } from '../media-assembly-guided-config';
import { ATMOSPHERE_SLUGS, FEEL_SLUGS, TEMPLATE_V3_CONFIG, type AtmosphereSlug, type FeelSlug } from '../media-template-v3-config';
import { TEXT_ANIM_CONFIG, TEXT_ANIM_DIRS, TEXT_ANIM_IN_OUT, TEXT_ANIM_LOOP, TEXT_STYLE_CONFIG, type TextAnim, type TextCorners } from '../media-text-style-config';
import { BACKGROUND_PHOTO_CONFIG, BACKGROUND_PHOTO_FITS, type BackgroundPhotoFit } from '../media-bgphoto-config';
import { PHYSICAL_CONFIG } from '../media-physical-p1-config';
import { P2_CONFIG } from '../media-physical-p2-config';
import { safeZoneEdges } from './text';
import { rescaleGainKeys, withGainKeys } from './gain-keys';
import { validAppliedBrand, type AppliedBrand } from './brand-data';
import { photoEditProblems, type PhotoEdit } from './photo-edit';
import { retouchProblems, type Retouch } from './retouch';
import { filmStateOk, type FilmState } from './film-state';
import { postProblems, type Post } from './post';
import { validFocus, validShots, validSpots, type DirectorShot, type DirectorSpot } from './director-data';
import { validCameraPath, type CameraPath } from './camera-path-data';
import { EXA_DISTANCE_LEVELS, type ExplodeLevel } from '../media-exploded-assembly-config';
import type { SequenceSettings } from './assembly-sequence/types';
import type { AssemblyGroup } from './assembly-sequence/types';

export { MEDIA_ASPECTS, type MediaAspect, MEDIA_BACKGROUNDS, type MediaBackground };

/** 스냅샷 판. 1 = 처음, 2 = 비율별 상자(Clip.boxes)를 더했다 — 읽을 때 migrateSnapshot으로 올린다 (DB 열은 그대로 JSON) */
export const SCENE_SCHEMA_VERSION = 2 as const;
/** 읽을 수 있는 판 (예전 것은 migrateSnapshot이 지금 판으로) */
export const SCENE_SCHEMA_VERSIONS = [1, 2] as const;
export const SCENE_FPS = [24, 25, 30, 60] as const;
export const DEFAULT_FPS: number = MEDIA_CONFIG.video.fps;

/** 길이 한도. TBD — 사람이 정하지 않은 임시값 (초 단위로 두고 fps에 맞춰 프레임으로 바꾼다) */
export const SCENE_LIMITS = {
  /** 장면 하나의 최소 길이 (ML-010) — 검증(validateSnapshot) · 편집(장면 길이 · 자르기 · 비트 맞추기)의 아래 끝. 1 → 0.5 (템플릿 개편 S12 — Detail Edit의 0.75초 컷 · 사람이 비트에 맞추는 짧은 컷). 이 값 하나를 바꾸면 된다 (editMinSceneFrames) */
  minSceneSeconds: 0.5,
  /** 템플릿 · 스타일이 컷 길이를 짤 때 지키는 아래 끝 (초 — minSceneFrames). 위 값을 0.5로 낮춰도 기존 템플릿의 컷 배치는 그대로 1초를 지킨다. Detail Edit만 위 값을 쓴다. TBD */
  layoutMinSceneSeconds: 1,
  /** 프로젝트 전체 최대 길이 (ML-010 · ML-025) — 내보내기 한도(EXPORT_LIMITS.maxSeconds)와 같은 값 하나 (media-length-config). TBD */
  maxTotalSeconds: LENGTH_CONFIG.maxTotalSeconds as number,
  /** 프로젝트 전체 최소 길이 */
  minTotalSeconds: 3,
  maxScenes: 30,
  /** 전환 효과의 최대 길이 (ML-022 — 장면 길이보다도 짧아야 한다) */
  maxTransitionSeconds: 2,
  /** 사용자 마커 수 (타임라인 눈금자의 깃발 — 영상에는 나오지 않는다). TBD */
  maxMarkers: 50,
  /** 마커 이름의 최대 글자 수. TBD */
  markerNameMax: 40,
  /** 글자 · 얹은 것 · 음원 줄을 종류마다 최대 몇 개까지 (붙여넣기 · 복제가 새 줄을 만들 때). TBD */
  maxTracksPerType: 8,
} as const;

export const secondsToFrames = (s: number, fps: number) => Math.round(s * fps);
export const framesToSeconds = (f: number, fps: number) => f / fps;
/** 템플릿 · 스타일이 컷 길이를 짤 때의 아래 끝 (프레임) — 기존 템플릿의 배치는 이 값(1초)을 그대로 쓴다. 검증 · 편집의 최소는 editMinSceneFrames (S12) */
export const minSceneFrames = (fps: number) => secondsToFrames(SCENE_LIMITS.layoutMinSceneSeconds, fps);
/** 검증 · 편집이 허용하는 장면의 최소 길이 (프레임) — SCENE_LIMITS.minSceneSeconds (0.5초) */
export const editMinSceneFrames = (fps: number) => secondsToFrames(SCENE_LIMITS.minSceneSeconds, fps);
/** 영상 전체의 최대 길이 (프레임): 조립 템플릿만 더 길다 (maxTotalSecondsFor — 다른 템플릿은 SCENE_LIMITS.maxTotalSeconds) */
export const maxTotalFrames = (fps: number, templateSlug?: string | null) => secondsToFrames(maxTotalSecondsFor(templateSlug), fps);
export const maxTransitionFrames = (fps: number) => secondsToFrames(SCENE_LIMITS.maxTransitionSeconds, fps);
/** '9:16' → 0.5625 (가로 / 세로) */
export const aspectRatio = (a: MediaAspect) => { const [w, h] = a.split(':').map(Number) as [number, number]; return w / h; };

// ── 기본 타입 ──
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w
/**
 * 모델 공간의 상자 (model-package Bounds와 같은 모양 — mm). hull = 모델이 실제로 닿는 바깥 점들 (camera.ts withSilhouette — 부품 위치로 잰 윤곽).
 * 있으면 구도 맞춤이 상자 여덟 꼭짓점 대신 이 점들로 맞춘다 (집 · 로봇처럼 상자 귀퉁이가 빈 모델이 화면에서 작아지지 않게). 저장하지 않는다 — 불러온 모델에서 늘 다시 만든다
 */
export type Bounds = { min: Vec3; max: Vec3; hull?: Vec3[] };
export const EASINGS = ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const;
export type Easing = (typeof EASINGS)[number];
/** 모션 엔진의 곡선 이름과 경로 (AnimationTrack.curve · path — 값 · 한도는 media-motion-config) */
export { MOTION_CURVES, type MotionCurve };
export type MotionPath = { kind: 'arc'; bulge: number };
export type CameraPose = { position: Vec3; target: Vec3; fov: number };

export const KEYFRAME_PROPERTIES = ['pose', 'offset', 'rotation', 'visible', 'opacity'] as const;
/** pose = 카메라(CameraPose) · offset(Vec3, mm) · rotation(Quat) · visible(boolean) · opacity(number) */
export type KeyframeProperty = (typeof KEYFRAME_PROPERTIES)[number];
export type KeyframeValue = number | boolean | Vec3 | Quat | CameraPose;
/** easing은 이 키프레임에서 다음 키프레임으로 가는 구간에 쓴다 */
/** tan: 카메라 자세 키프레임의 기울기 일곱 값(프레임당 — 바라보는 점 3 · FOV · 거리 · 방위각 · 고도, camera.ts smoothTangents). 이웃 키프레임에도 있으면 둘 사이를 위치 · 속도가 이어진 3차 곡선으로 잇는다 (프리셋이 만든 듬성한 경로). 없으면 easing으로 이 둘 사이만 */
export type Keyframe = { targetId: string; property: KeyframeProperty; frame: number; value: KeyframeValue; easing: Easing; tan?: number[] };
export const CAMERA_TARGET = 'camera';

// ── 장면 ──
export const CAMERA_PRESETS = ['orbit', 'zoom', 'dolly', 'pan', 'top', 'fly-through', 'focus'] as const;
export type CameraPreset = (typeof CAMERA_PRESETS)[number];
export type CameraPresetOptions = {
  /** 세로 시야각 (도) */
  fov: number; easing: Easing;
  /** orbit · top · fly-through가 도는 각 (도) */
  turnDeg: number;
  elevationDeg: number;
  /** 안전 프레이밍 여유 (1 = 경계구가 화면에 딱 맞음) — fill이 없을 때 */
  margin: number;
  /**
   * 상자 기준 맞춤 (판을 올리지 않고 더한 선택 필드 — 계획 3.1): 있으면 모델을 투영한 상자가 "장면의 글자를 피한 안전영역 자리"의 이 비율을 채운다
   * (camera.ts fitToBox — 가로 · 세로 중 먼저 닿는 쪽). 없으면 예전대로 경계구 + margin. 새로 만든 템플릿 프로젝트만 넣는다
   */
  fill?: number;
  /** dolly · zoom이 밀고 들어가는 정도 (0.08 = 8%) — 선택 필드. 없으면 예전 값 (dolly 1.5배 거리 → 1, zoom 1.35배 FOV → 1) */
  push?: number;
  /**
   * focus 프리셋이 바라보는 부품 묶음 (선택 필드 — 계획 3.2 디렉터): targetIds(인스턴스 id · 'submodel:<n>' · 'step:<n>'), 그 묶음의 상자(부품 원점 + 여유, mm),
   * 보는 방위각(도 — null이면 영웅 각도). 상자는 만들 때 모델에서 잰 값이다. 없으면 focus는 모델 전체를 본다
   */
  focus?: CameraFocus;
  /** 시작 방위각을 영웅 각도(heroAzimuth)에서 이만큼 돌린다 (도, 선택 필드 — 디렉터의 정면 · 반대쪽 3/4 컷). 정면을 바꾸면 같이 돈다 */
  yawOffsetDeg?: number;
  /**
   * 턴테이블 (선택 필드 — 조립 미리보기 · 설명서 홍보): 이 장면의 orbit은 옆 장면과 이어진 하나의 일정한 회전이다 (turnDeg = 초당 각도 × 장면 길이, 이징 linear — 방위각이 영상 프레임 번호의 일차식이라 다음 장면은 이 장면이 끝난 한 프레임 뒤의 방위각에서 시작).
   * 평가는 평소 orbit 그대로 — 이 표시는 카메라 거리를 이어진 장면 전체의 방위 범위에서 정할 때 (evaluate cameraFraming)와 스타일을 바꾼 뒤 이어진 값을 다시 맞출 때 (media-scene/turntable.ts rechainTurntable)만 읽는다
   */
  turntable?: true;
  /**
   * 조립 컷의 "지금 놓이는 부품" 따라가기 (선택 필드 — Build Story): 0..1. 있으면 조립 컷 카메라(build-follow)가 바라보는 점을 놓인 부품 전체의 가운데에서 지금 놓이는 부품 쪽으로 이만큼 옮긴다
   * (놓인 부품이 모두 화면 안에 드는 범위에서만). 없으면 놓인 부품 전체의 가운데 그대로 (조립 미리보기)
   */
  stepFocus?: number;
  /**
   * 조립 컷 거리 (선택 필드 — Build Story · Diorama): 0..1. 있으면 조립 컷 카메라(build-follow)가 놓인 부품 전체가 아니라 "지금 만드는 부분"(최근 부품)을 맞추는 거리까지 이만큼 다가가고,
   * 서브어셈블리가 끝난 긴 쉼(부품이 오지 않는 틈)에서는 놓인 부품 전체가 보이게 물러난다. stepFocus와 같이 쓴다. 없으면 놓인 부품 전체 (Build Story classic)
   */
  stepZoom?: number;
  /**
   * Quick "Camera path" (편집기 D9 — 판을 올리지 않고 더한 선택 필드): 사람이 고른 시작 방향 · 높이와 끝(모델 전체 · 디테일 묶음). 있으면 사람이 손댄 컷이다.
   * 나머지 옵션은 Auto(템플릿 · 스타일이 둔 값) 그대로 두고, 평가할 때 이것을 얹는다 (camera-path steerTrack · evaluate steeredScene) — 지우면 Auto로 돌아간다.
   * 키프레임이 있으면 키프레임이 이긴다. 얹은 경로가 디테일 칸이 꺼졌거나 모델 안 · 화면 밖이면 그 컷은 Auto로 돈다
   */
  path?: CameraPath;
  /**
   * 구도 계획 (선택 필드 — Cinematic Assembly): 있으면 키프레임이 비어 있을 때 이 구도들을 차례로 잇는 카메라 경로를 만든다 (camera-shots). 구도는 화면 비율과 상관없는 값이라
   * 비율을 바꿔도 맞춤이 따라간다. 사람이 키프레임을 만들면 키프레임이 이긴다. 구도의 방위 · 높이는 만들 때 가려지지 않게 · 모델 밖에 서게 정한 값이다
   */
  shots?: CameraShot[];
  /**
   * 카메라 시작 · 끝 지점 (선택 필드 — Template 편집기 장면 줄 아래, ./camera-ends): 사람이 정한 쪽 표시. 있고 키프레임이 정확히 처음 · 끝 둘이면 그 키프레임이 사람이 정한 시작 · 끝이다 (표시가 없는 쪽은 그때의 자동 자세를 굳힌 것).
   * 지점 자체는 새 형식이 아니라 카메라 키프레임이다 — 없으면 예전과 똑같다
   */
  ends?: { start?: true; end?: true };
};
/** 구도 하나: frame = 이 구도에 자리를 잡는 프레임(장면 로컬) · box = 맞출 상자(부품 묶음의 자리 + 여유, mm — 만들 때 모델에서 잰 값) · yawDeg · elevationDeg = 보는 방향 · fill = 안전영역을 채우는 비율 · driftDeg = 이 구도에서 다음 구도까지 천천히 도는 각 */
export type CameraShot = { frame: number; box: Bounds; yawDeg: number; elevationDeg: number; fill: number; driftDeg?: number; /** 이 구도가 끝나고 다음으로 옮겨 가는 데 쓰는 프레임 수(마지막 구도는 쓰지 않는다) */ travelFrames?: number };
export type CameraFocus = { targetIds: string[]; box: Bounds; yawDeg: number | null };
export const DEFAULT_CAMERA_OPTIONS: CameraPresetOptions = { fov: 35, easing: 'ease-in-out', turnDeg: 180, elevationDeg: 15, margin: 1.15 };
/** keyframes가 비어 있으면 preset과 실제 모델 상자로 그때그때 경로를 만든다 (모델 버전이 바뀌어도 프레이밍이 맞다). 편집하면 keyframes로 굳힌다 */
export type CameraTrack = { preset: CameraPreset | null; options: CameraPresetOptions; keyframes: Keyframe[] };

/** 빛 목록은 ./lighting (ML-018). flat은 나중에 더했다 — 저장된 값은 그대로 읽힌다 */
export const LIGHTING_PRESETS = ['studio-3-point', 'soft', 'top', 'dramatic', 'flat'] as const;
export type LightingPreset = (typeof LIGHTING_PRESETS)[number];
/** 조명 키 하나 (장면 안 상대 frame). easing = 이 키에서 다음 키까지의 곡선 (없으면 ease-in-out) — 값은 절대값, 방위는 접지 않는다 (0 → 360 = 한 바퀴) */
export type LightKey = { frame: number; intensity: number; azimuthDeg: number; warmth?: number; easing?: Easing };
/**
 * 렌즈 효과 (템플릿 개편 S11 — 선택 필드, 판 그대로): 3D 장면 하나의 피사계 심도(DOF)와 속도 블러. 없으면 효과가 한 줄도 돌지 않는다 (예전과 비트까지 같다).
 * dof.aperture 0..1 = 얕은 정도 (0 = 꺼짐). dof.focus = 초점 키 (장면 안 상대 frame, 엄격히 늘어난다) — at는 세계 좌표(mm)의 한 점 (초점면 = 카메라에서 그 점까지의 깊이) 또는 'target' (카메라가 바라보는 점).
 * 키 둘이면 Rack Focus (앞 키 → 뒤 키로 초점이 옮겨 간다), 비면 'target'에 맞춘다. motionBlur 0..1 = 속도 블러 양 (0 = 꺼짐) — 느린 장면은 0이고, 카메라가 빠르게 움직이는 프레임에서만 켜진다 (lens.ts motionBlurStrength)
 */
export type FocusKey = { frame: number; at: Vec3 | 'target'; easing?: Easing };
export type SceneLens = { dof?: { aperture: number; focus: FocusKey[] }; motionBlur?: number };
/**
 * 배경 사진 (선택 필드 — 판 그대로, ./background-image): 있으면 배경 프리셋 칠 대신 이 사진을 그린다 (화면에 고정된 2D 뒷판 — 3D 카메라와 무관). 없으면 예전과 똑같이 프리셋만 그린다.
 * assetId = 이 프로젝트의 사진 파일 (자산 목록 · 쓰는 파일에 든다), fit = cover(화면을 가득) | contain(사진 전체), scale = 확대 (1 = fit이 정한 크기),
 * offset = 확대로 넘치는 여유 대비 위치 비율 (-1..1, [0,0] = 가운데), brightness · saturation · contrast = 1이 그대로, blur = 0..1 (화면 짧은 변 대비), dim = 검은 막 0..1. 범위 = media-bgphoto-config
 */
export type BackgroundImage = { assetId: string; fit: BackgroundPhotoFit; scale: number; offset: [number, number]; brightness: number; saturation: number; contrast: number; blur: number; dim: number };
export type Environment = { background: MediaBackground; lighting: { preset: LightingPreset; intensity: number; azimuthDeg: number }; backgroundImage?: BackgroundImage };

export const TRANSITION_TYPES = ['cut', 'fade', 'cross-dissolve', 'slide', 'zoom'] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];
/**
 * 새 효과 (Fine-tune 슬라이스 D — 선택 필드): type은 위 5개 안에 그대로 두고 kind · dir를 더한다. validateSnapshot이 모르는 type을 거절하므로
 * type에 값을 더하면 아직 옛 코드가 도는 탭에서 프로젝트가 안 열린다. 옛 코드는 kind를 모르는 채 type(가까운 옛 종류)으로 그리고, 새 코드는 kind가 있으면 그것으로 그린다 (./transition)
 */
export const TRANSITION_KINDS = ['wipe', 'push', 'flash'] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];
/** 새 장면이 들어오는 쪽 (slide · wipe · push). 없으면 'right' — 지금의 slide 그대로 */
export const TRANSITION_DIRS = ['left', 'right', 'up', 'down'] as const;
export type TransitionDir = (typeof TRANSITION_DIRS)[number];
/** 장면으로 들어오는 전환 (Inspector "Transition in"). 장면 첫 durationFrames 동안 이전 장면의 마지막 프레임에서 넘어온다 */
export type Transition = { type: TransitionType; durationFrames: number; kind?: TransitionKind; dir?: TransitionDir };

/** highlight 트랙의 모양: 없음 = 예전 외곽선 look */
export const HIGHLIGHT_LOOKS = ['cinematic'] as const;
export type HighlightLook = (typeof HIGHLIGHT_LOOKS)[number];
/**
 * 조립이 시작하는 자리 (AnimationTrack.start — 선택 필드, 판을 올리지 않고 더함). 없으면 예전 그대로: 부품은 날아오기 전에 보이지 않다가 정한 방향(direction)에서 같은 거리를 날아온다.
 * 'explode' = 부품마다 모델 정보에서 정해지는 정돈된 분해 자리 (assembly-sequence/explode-layout — 무작위 없음): 트랙이 시작하기 전에도 그 자리에 보이고, 차례가 오면 제자리로 모인다.
 * mode = 배치 방식 (layered 기본: 층마다 위로 + 바깥으로 · radial: 바깥으로 · vertical: 위로만) · distance = 분해 간격 배수 (1 = 기본, ASEQ_RANGES.distance)
 */
export const EXPLODE_MODES = ['layered', 'radial', 'vertical'] as const;
export type ExplodeMode = (typeof EXPLODE_MODES)[number];
/**
 * 'table' (2026-12-24 — "퍼져서 모이기" 재설계) = 부품이 모델 옆 바닥에 겹치지 않게 펼쳐져 있다가 차례에 집혀 제자리로 옮겨 간다 (assembly-sequence/table-layout — 자리는 장면의 table 트랙들에서 정해진다: 떠나는 순서 · bag · side).
 * side = 펼친 자리가 모델의 어느 쪽인가 (0 = +z 앞 · 1 = +x · 2 = −z · 3 = −x) · bag = 묶음(구획) 번호 (0부터 — 먼저 조립하는 묶음이 모델에서 가장 멀다). mode · distance는 쓰지 않는다
 */
export const ASSEMBLE_START_KINDS = ['explode', 'table'] as const;
export const TABLE_BAG_MAX = 63;
export type AssembleStart = { kind: (typeof ASSEMBLE_START_KINDS)[number]; mode?: ExplodeMode; distance?: number; side?: 0 | 1 | 2 | 3; bag?: number };
export const ANIMATION_KINDS = ['assemble', 'explode', 'highlight', 'keyframes'] as const;
export type AnimationKind = (typeof ANIMATION_KINDS)[number];
export const ANIMATION_ORDERS = ['build-step', 'seeded', 'bottom-up'] as const;
export type AnimationOrder = (typeof ANIMATION_ORDERS)[number];
export const ANIMATION_DIRECTIONS = ['above', 'below', 'left', 'right', 'front', 'back', 'outward'] as const;
export type AnimationDirection = (typeof ANIMATION_DIRECTIONS)[number];
/** 서브모델을 가리키는 대상 · 열쇠 'submodel:<n>' */
export const SUBMODEL_KEY = /^submodel:(0|[1-9]\d{0,8})$/;
/**
 * 모델 애니메이션 (ML-014 · 015 · 016). frame은 장면 로컬. targetIds가 비면 모델 전체 — 인스턴스 id 또는 'submodel:<n>'.
 * 트랙이 끝나는 프레임(start + duration - 1)과 그 뒤에는 언제나 원래 transform이다
 */
export type AnimationTrack = {
  id: string; kind: AnimationKind; name: string;
  startFrame: number; durationFrames: number;
  targetIds: string[];
  order: AnimationOrder; unit: 'part' | 'submodel';
  direction: AnimationDirection; distanceStuds: number;
  /**
   * 서브모델별 방향 (판을 올리지 않고 더한 선택 필드): 열쇠 'submodel:<n>' → 그 서브모델의 부품이 오는 · 가는 쪽. 없는 서브모델은 direction을 따른다.
   * 없으면 예전 장면 그대로 (evaluate unitDir)
   */
  directions?: Record<string, AnimationDirection>;
  /**
   * 맞춤 방향 (선택 필드 — 판을 올리지 않고 더함): 부품이 오는 쪽의 단위 벡터 [x, y(위), z(앞)]. 있으면 direction · directions를 대신한다 (assembly-sequence의 Directional "custom").
   * 없으면 예전 그대로. direction은 옛 코드 탭이 읽을 수 있게 가장 가까운 값을 함께 둔다
   */
  directionVec?: Vec3;
  /**
   * 템플릿이 넣는 선택 필드 (판을 올리지 않고 더함): 움직이는 거리를 모델 상자 대각선의 이 비율까지로 줄인다 — 작은 모델이 분해 장면에서 점이 되지 않게.
   * 없으면 distanceStuds 그대로 (예전 장면). 사람이 거리를 고치면 빠진다 (motion-edit)
   */
  distanceFit?: number;
  /**
   * 부품마다 짧게 (선택 필드 — 조립만, 2026-12-22 조립 근본 수정): 있으면 부품 하나의 이동 거리 = min(트랙 거리, max(REACH_CONFIG.minMm, reach × 그 부품 상자 대각선)) —
   * 큰 부품은 조금 멀리, 작은 부품은 자리 바로 곁에서. 부품 상자를 모르면 트랙 거리 그대로. 없으면 모든 부품이 트랙 거리 그대로 · 순서도 예전 그대로(안쪽 먼저 없음).
   * 다만 길 검사(approach.ts — 겹친 쌍도 더 파고들면 막힘 · 막힌 부품은 페이드 대신 불투명 등장 · 떠 있는 부품 피하기)는 reach와 상관없이 저장된 모든 조립 트랙에 적용된다 — 예전 프로젝트도 장면이 조금 바뀐다
   */
  reach?: number;
  easing: Easing; seed: number; spinDeg: number;
  // ── 모션 엔진 (템플릿 개편 S7 — 모두 선택 필드, 판 올림 · 마이그레이션 없음. 없으면 예전 모습 그대로: evaluate 결과가 비트 단위로 같다) ──
  /** 이징 곡선 이름 (MOTION_CURVES). 있으면 easing 대신 쓴다 — 오버슈트 back-out 등은 옛 Easing enum에 못 더해(옛 코드 탭이 거절) 따로 둔다. 사람이 easing을 고치면 빠진다 (motion-edit) */
  curve?: MotionCurve;
  /** 곡선 경로: 직선 대신 옆으로 부푸는 호 하나 (2차 곡선). bulge = 이동 거리에 대한 부푸는 폭의 비율(부호 = 도는 쪽). 출발 · 도착은 직선과 같다 */
  path?: MotionPath;
  /**
   * 조립에서 부품이 오는 길 (선택 필드 — 판을 올리지 않고 더함): 없으면 부품이 이미 놓인 부품 · 바닥을 뚫지 않는 방향으로 온다 (모델에 부품 상자가 있을 때 — media-scene/approach:
   * 정한 방향이 막히면 위 → 기울인 위 → 옆 순으로 막히지 않는 첫 방향). 'free' = 예전처럼 정한 방향 직선으로만 (뚫어도 그대로)
   */
  approach?: 'free';
  /**
   * 조립이 시작하는 자리 (선택 필드 — 조립만): 없으면 부품은 날아오기 전까지 보이지 않고 direction · distanceStuds · distanceFit에서 날아온다 (예전 장면과 비트 단위로 같다).
   * 있으면 부품이 정돈된 분해 자리(AssembleStart)에 보이다가 차례에 제자리로 모인다. 곡선 경로(path)와 서브모델별 방향(directions)은 이때 쓰지 않는다
   */
  start?: AssembleStart;
  /**
   * 거꾸로 재생 (선택 필드 — 조립만): true면 이 트랙의 시간을 거울로 뒤집는다 — 트랙 구간 앞은 완성 모델 그대로, 구간 안에서 부품이 제자리를 떠나고(조립의 반대 순서), 구간 뒤는 떠난 모습(분해 자리 또는 사라진 모습)을 장면 끝까지 붙잡는다.
   * 구간의 첫 프레임은 모든 부품이 원래 transform이다. 한 장면에서 거꾸로인 트랙과 아닌 트랙이 같은 부품을 나누지 않는다 (통과 방지의 순서는 트랙 안의 앞 · 뒤 순서다)
   */
  reverse?: true;
  /**
   * 아직 놓이지 않은 부품 (선택 필드 — 조립만, Dynamic Assembly): true면 이 트랙의 targetIds는 이 장면 내내 보이지 않는다 (움직이지 않는다 — startFrame · durationFrames는 쓰지 않는다).
   * 여러 장면에 걸친 조립에서 뒤 장면에서 놓일 부품을 앞 장면에서 감추고, 앞 장면에서 놓인 부품은 아무 트랙도 없이 제자리에 남는다 (장면 사이 상태 이어받기). 없으면 예전과 비트 단위로 같다
   */
  unplaced?: true;
  /** 부품 사이 시간차 0..0.95 (조립만, 선택 필드): 0 = 트랙 안의 부품이 모두 동시에, 클수록 차례로 (부품 하나가 나는 시간 = 트랙의 1 − stagger). 없으면 예전 시간표 그대로 */
  stagger?: number;
  /**
   * 부유 (선택 필드 — 조립만, start와 함께 · Floating): 분해 자리에서 기다리는 부품이 아주 작게 위아래로 떠 있고(ampMm = 위아래 폭, hz = 초당 오르내림, 위상은 부품 id에서) 부품 id에서 정해지는 작은 각(최대 tiltDeg)으로 기울어 있다.
   * 부품이 날아오는 동안 둘 다 같은 비율로 줄어 도착(트랙 끝 · 부품이 놓이는 때)에서 정확히 0 — 끝 transform은 원래와 같다. 값은 프레임 번호만으로 정해진다 (순서 · 역재생에 같은 값)
   */
  float?: { ampMm: number; hz: number; tiltDeg: number };
  /**
   * 덩어리 (선택 필드 — 조립만 · Submodel): 이 트랙의 부품은 한 덩어리로 offset(mm, 제자리에서 본 조립 자리)만큼 떨어진 곳에서 조립되고(트랙 진행의 앞 from까지 — 부품 시간표가 그 안에 들어간다),
   * 그 뒤 from → 1 동안 덩어리 전체가 같은 offset으로 제자리까지 날아와 붙는다 (트랙의 곡선 — 결합 직전 감속). 트랙 끝(진행 1)에서 offset 0.
   * 덩어리 붙이기(Guided)는 덩어리 하나를 여러 트랙(부품 · 묶음마다)으로 만든다: build = 이 트랙의 부품이 옆자리에 다 놓이는 진행(부품 시간표가 [0, build]에 들어가고, from까지 그 자리에서 기다린다). 같은 offset(+ via)의 트랙이 한 덩어리다 —
   * 모두 같은 장면 프레임에 옮기기 시작해 끝난다. via = 옮기는 길이 거쳐 가는 점(제자리에서 본 오프셋) — 마지막 점이 누르기를 시작하는 자리고, press = 옮기는 시간 가운데 누르기 몫.
   * via가 있으면 트랙 곡선 대신 정해진 곡선을 써요 (한 덩어리의 트랙들이 같은 자리에 있어야 해서): 옮기기는 부드럽게 출발 · 멈춤, 누르기는 가속해 정확히 제자리
   */
  lump?: { offset: Vec3; from: number; build?: number; via?: Vec3[]; press?: number };
  /**
   * 끼우는 축으로 들어오기 (선택 필드 — 조립만 · Guided, 2026-12-24 조립 재설계 S1): 'axis'면 부품이 오는 방향 후보가 그 부품 자신의 로컬 축 6방향이다 (스터드 축 +Y 먼저 → 반대 → 옆 네 방향 — 막히지 않는 첫 방향, evaluate computeApproach).
   * 없으면 예전 그대로 (정한 방향 → 위 → 기울인 위 → 옆). 부품의 transform을 모르면 예전 방향. direction은 옛 코드 탭이 읽을 수 있게 그대로 둔다
   */
  insert?: 'axis';
  /**
   * 눌러 끼우기 (선택 필드 — 조립만 · Guided): 부품 하나의 비행을 운반 → 정렬 → 누르기 세 구간으로 나눈다. 운반 = 먼 자리에서 hoverMm 높이까지 감속하며 오고(이때만 부품이 돈다 — spinDeg), 정렬 = alignFrames 동안 거의 멈춘 듯 creep만큼 내려앉고,
   * 누르기 = pressFrames 동안 끼우는 축을 따라 가속해 정확히 제자리에 닿는다 (회전 0 · 오버슈트 없음). 구간이 비행보다 길면 같은 비율로 줄인다. listed = true면 트랙 안의 부품 순서가 targetIds 순서 그대로다
   * (planFor가 단계 · 높이로 다시 정렬하지 않는다). 없으면 예전 움직임 그대로
   */
  seat?: { hoverMm: number; alignFrames: number; pressFrames: number; creep?: number; listed?: true };
  /** 부품별 속도 편차 0..1 (조립만): 큰 부품은 느리게 · 작은 부품은 빠르게 난다 (같은 모델 · seed면 늘 같다). 없음 = 모두 같은 속도 */
  speedVar?: number;
  /** 스톱모션식 프레임 단위 이동: 초당 이만큼만 움직임이 바뀐다 (끝 프레임은 늘 제자리) */
  stepHz?: number;
  /** 동시에 나는 부품 수 상한 (조립만 — 큰 모델에서 프레임 시간이 폭증하지 않게 부품이 나는 시간을 줄인다). 없음 = 지금처럼 제한 없음 */
  maxMovingParts?: number;
  /** highlight: 나머지 부품을 흐리게 하는 정도 0..1 */
  dimOthers: number;
  /**
   * 조립의 개별 부품 하이라이트 (선택 필드 — Cinematic Assembly): 있으면 지금 날아오는 부품(막혀 제자리에서 나타나는 부품 포함)이 ModelState.highlight로 나간다.
   * dim = 나머지 부품이 어두워지는 정도 0..1 · strength = 세기 0..1 · lead = 비행 시작 앞(프레임)에서 · hold = 도착 뒤(프레임)까지 부드럽게 오르내린다. 동시에 나는 부품은 한 번에 합친다.
   * 없으면 하이라이트가 없다 — dimOthers는 highlight 종류만 읽으므로 이 필드가 없는 예전 장면은 비트 단위로 같다
   */
  spotlight?: { dim: number; strength: number; lead: number; hold: number };
  /**
   * highlight의 모양 (선택 필드 — 판을 올리지 않고 더함). 없으면 예전 모습 그대로 (외곽선 + 나머지를 회색으로 섞기).
   * 'cinematic' = 촬영 조명 느낌: 외곽선 없이 고른 부품에 빛이 모이고 (노출 · 은은한 림 라이트) 나머지는 같은 색을 어둡게 (viewer/highlight-look)
   */
  look?: HighlightLook;
  /** look이 있을 때 효과의 세기 0..1 (없으면 1). 한도는 HIGHLIGHT_LOOK_CONFIG (TBD) */
  strength?: number;
  /** kind = 'keyframes'일 때만: offset · rotation · visible */
  keyframes: Keyframe[];
  locked: boolean;
};

export type SceneKind = 'model' | 'media';
/** 사진 · 영상 장면의 느린 확대 (모델이 없을 때의 대체 — "gentle zoom") */
export type MediaPoint = { x: number; y: number };
/**
 * 사진 · 영상 장면의 느린 확대 (모델이 없을 때의 대체 — "gentle zoom"). 아래 선택 필드는 실물 창작자 P2 (Detail Reveal) — 없으면 예전 그대로 (가운데로 확대).
 * focus = 카메라가 보는 곳 (사진 안 0..1 좌표) 의 시작 · 끝: 보이는 범위가 사진 밖으로 나가면 사진 안으로 밀어 넣는다.
 * fromFit = 시작 크기가 "사진 전체가 보이는 크기"(fit) — zoomTo는 영상 칸을 채우는 크기(fill)에 대한 배율이고 zoomFrom은 쓰지 않는다.
 * moveFrames = 처음 이만큼(프레임)만 움직이고 나머지는 끝 모습으로 머문다 (없으면 장면 내내)
 */
export type MediaMotion = { zoomFrom: number; zoomTo: number; easing: Easing; focus?: { from: MediaPoint; to: MediaPoint }; fromFit?: boolean; moveFrames?: number };
/** 사진 · 영상을 화면에 놓는 법: fill = 화면을 채우고 넘치는 곳을 자른다, fit = 다 보이게 (남는 곳은 배경) */
export const MEDIA_FITS = ['fill', 'fit'] as const;
export type MediaFit = (typeof MEDIA_FITS)[number];
/** 영상이 장면보다 짧을 때: loop = 처음부터 되풀이, hold = 마지막 화면에서 멈춘다 */
export const MEDIA_ENDS = ['loop', 'hold'] as const;
export type MediaEnd = (typeof MEDIA_ENDS)[number];
/**
 * 사진 · 영상 장면의 놓는 법과 영상 자르기 (ML-004 · N4.5d). 없으면 기본값(fill · 처음부터 끝까지 · loop · 소리 끔) — 예전 스냅샷도 그대로 맞다.
 * inFrame · outFrame은 원본 안의 프레임(프로젝트 fps). outFrame null = 원본 끝까지
 */
export type MediaClip = { fit: MediaFit; inFrame: number; outFrame: number | null; end: MediaEnd; muted: boolean; /** 배속 (실물 창작자 P2 · 없으면 1배 · 1이 아니면 소리는 늘 꺼진다 — evaluate · videoAudioPlan) */ rate?: number };
/** 사진 장면 위에 얹는 글자: day = "Day n" (첫 사진의 글 날짜부터 센 일수 + 1) · before / after = Before & After의 이름표 */
export const MEDIA_SEQUENCE_LABELS = ['day', 'before', 'after'] as const;
export type MediaSequenceLabel = (typeof MEDIA_SEQUENCE_LABELS)[number];
/**
 * 사진 여러 장을 한 장면 안에서 차례로 보여 준다 (Build Timelapse — P1, 선택 필드 · 판 그대로). assetRefs 전부를 hz장/초로 넘기고 (사진 수는 장면 길이와 별개로
 * PHYSICAL_CONFIG.maxPhotos까지), blend = 사진이 바뀔 때 짧은 디졸브. label = 영상 위에 얹는 글자. 없으면 예전 장면 그대로 — 옛 화면은 첫 사진만 보여 준다.
 * evaluate()가 시간으로 assetId를 고르고 그리는 쪽은 그대로다 (media.assetId만 읽는다)
 */
export type MediaSequence = { hz: number; blend: boolean; label?: MediaSequenceLabel };
export type Scene = {
  id: string; name: string; order: number;
  startFrame: number; durationFrames: number;
  kind: SceneKind;
  /** 프로젝트 assets의 id. model 장면은 모델 자산 하나, media 장면은 사진/영상 하나 */
  assetRefs: string[];
  environment: Environment;
  cameraTrack: CameraTrack;
  mediaMotion: MediaMotion | null;
  /** media 장면만 (없으면 기본값 — media-clip DEFAULT_MEDIA_CLIP) */
  mediaClip?: MediaClip | null;
  /** media 장면만, 사진 여러 장을 차례로 (없으면 assetRefs[0] 하나) */
  mediaSequence?: MediaSequence;
  /**
   * media 장면만 (실물 창작자 P3 — Technique Tutorial · Photo carousel, 선택 필드 · 판 그대로): 사진 · 영상이 그려질 칸 (출력 화면 기준 0..1 상자). 없으면 화면 전체 — 예전 그대로.
   * 칸 밖은 자른다. 글자 아래에 사진을 놓는 슬라이드가 쓴다. 그리는 쪽은 media-export/render-plan의 mediaBoxRect 하나만 쓴다
   */
  mediaBox?: Box;
  /**
   * 조명 키프레임 (템플릿 개편 S5 — 선택 필드, 판 그대로): 3D 장면 안에서 빛의 밝기 · 방위 · 따뜻함이 시간에 따라 변한다. frame은 장면 안 상대 프레임, 엄격히 늘어난다.
   * 없거나 비면 environment.lighting 그대로 (예전과 같다). 있으면 프레임마다 키를 보간한 값이 environment.lighting을 대신한다 — 프리셋(빛의 배치)만 장면 것 (media-scene/light-keys lightingAt)
   */
  lightKeys?: LightKey[];
  /** 렌즈 효과 (S11 — 피사계 심도 · 속도 블러, 선택 필드 · 판 그대로). 3D 장면만. 없으면 효과 없음 — ./lens */
  lens?: SceneLens;
  /**
   * 이 장면의 조립 시퀀스 (선택 필드 — 판 그대로, assembly-sequence 모듈): 어떤 종류(레지스트리 이름)로 어떤 설정으로 만들었는지. 편집기가 "지금 무슨 시퀀스인지" 읽고, 바꾸면 그 장면의 조립 트랙만 다시 만든다.
   * 없으면 장면의 트랙에서 알아본다 (scene-sequence sceneSequenceOf). scoped = 모델 일부(이 장면에서 놓이는 부품)에만 적용한 장면 (Dynamic Assembly) — 부품 범위는 조립 트랙의 대상에서 읽는다
   */
  sequence?: SceneSequenceMeta;
  animationTracks: AnimationTrack[];
  transition: Transition;
};
/** endView = 장면의 끝에서 카메라가 보는 방위 · 높이 · 채움 (시퀀스를 다시 만들 때 같은 구도로 끝나게) */
export type SceneSequenceMeta = { kind: string; settings?: SequenceSettings; scoped?: true; endView?: { yawDeg: number; elevationDeg: number; fill: number } };

// ── 트랙 · 클립 (전역 프레임) ──
export const TRACK_TYPES = ['scene', 'text', 'overlay', 'audio', 'model-animation', 'camera'] as const;
export type TrackType = (typeof TRACK_TYPES)[number];
/** 저장되는 트랙은 text · overlay · audio. scene · camera · model-animation 줄은 장면에서 만들어 보여 준다 (timelineTracks) */
export const STORED_TRACK_TYPES = ['text', 'overlay', 'audio'] as const;
export type StoredTrackType = (typeof STORED_TRACK_TYPES)[number];

/** work-link = 작품 페이지 주소 (엔딩 카드의 행동 유도 — 계획 3.5). 불러올 때 서버가 work.link에 넣는다 — 공개한 작품이 없으면 숨는다 */
export const TEXT_BINDINGS = ['custom', 'title', 'creator', 'part-count', 'dimensions', 'build-progress', 'work-link', 'step-number'] as const;
export type TextBinding = (typeof TEXT_BINDINGS)[number];
/**
 * size는 짧은 변 1080 기준 px (media-layout과 같은 단위). 아래 선택 필드는 슬라이스 C(글자 모양)가 판을 올리지 않고 더한 것 — 없으면 없는 그대로 그린다 (예전 스냅샷도 맞다).
 * stroke = 외곽선 · shadow = 그림자 (blur · dx · dy는 1080 기준 px) · background = 글자 뒤 상자 (글자 상자 안쪽 — 자리 · 안전영역 계산은 그대로) ·
 * family = 글꼴 (media-text-style-config TEXT_FONTS의 id, 없으면 기본 Wanted Sans. 모르는 id는 기본 글꼴로 그린다)
 */
export type TextStyle = {
  size: number; weight: 400 | 500 | 700; color: string; align: 'left' | 'center' | 'right';
  stroke?: { width: number; color: string };
  shadow?: { color: string; blur: number; dx: number; dy: number };
  background?: { color: string; opacity: number; corners: TextCorners };
  family?: string;
};
/** 출력 화면 기준 0..1 상자 */
export type Box = { x: number; y: number; w: number; h: number };
/**
 * 비율별 자리 (v2 · ML-023): 프로젝트 비율이 아닌 비율에서 사람이 옮긴 상자. 프로젝트 비율의 자리는 늘 Clip.box —
 * 여기에 없는 비율은 box에서 다시 놓는다 (reflow.ts reflowSnapshot). 글자 · 얹은 것(overlay)만
 */
export type AspectBoxes = Partial<Record<MediaAspect, Box>>;
export const CLIP_SHAPES = ['rect', 'ellipse', 'lefa-mark'] as const;
export type ClipShape = (typeof CLIP_SHAPES)[number];
export type Clip = {
  id: string; type: TrackType;
  startFrame: number; durationFrames: number;
  /** 원본(음원 · 영상) 안의 시작 · 끝. P0는 속도 1이라 out - in = duration */
  inFrame: number; outFrame: number;
  targetIds: string[];
  opacity: number;
  fadeInFrames: number; fadeOutFrames: number;
  /**
   * 글자의 In · Out · Loop 움직임 (슬라이스 C — 글자 클립만, 선택 필드 · 판 그대로). 없으면 움직임 없음. fadeInFrames · fadeOutFrames는 그대로 읽는다:
   * in(out)이 없으면 그 길이의 Fade가 In(Out)이다 — 예전 프로젝트의 페이드가 그대로 나온다. in(out)이 있으면 그 슬롯의 페이드 길이는 무시한다 (./text-anim)
   */
  textAnim?: TextAnim;
  /** 글자 · 요소를 시계 방향으로 돌린 각도 (도, 상자 가운데 기준 — 슬라이스 B, 선택 필드 · 판 그대로). 없으면 0. 불러올 때 -180..180으로 정규화한다 (migrateSnapshot) */
  rotationDeg?: number;
  box: Box | null;
  /** v2: 다른 비율에서 따로 둔 자리 (없으면 box에서 다시 놓는다). 프로젝트 비율 자신은 들어가지 않는다 */
  boxes?: AspectBoxes;
  text: { binding: TextBinding; content: string } | null;
  textStyle: TextStyle | null;
  assetId: string | null;
  /** 'lefa-mark' = 엔딩 카드의 Lefa 로고 (media-outro-config LEFA_MARK — 글자 색으로 한 색 칠한다). 엔딩 카드(withOutro)만 쓴다 */
  shape: ClipShape | null;
  audioGain: number; muted: boolean;
  /**
   * 음원의 볼륨 점 (Fine-tune 슬라이스 D — 선택 필드 · 판 그대로, ./gain-keys): frame은 클립 시작 기준 0..durationFrames에서 엄격히 늘어나고, gain은 클립 볼륨(audioGain)에 대한 비율 0..1.
   * 선의 처음 · 끝은 저장하지 않는다 (gain 1) — 페이드는 fadeInFrames · fadeOutFrames가 따로 곱한다. 옛 코드는 이 필드를 모르는 채 키 없이 튼다
   */
  gainKeys?: GainKey[];
  /** 음원: 파일이 클립보다 짧으면 처음부터 되풀이해 채운다. 없으면 true (예전 저장본은 늘 되풀이했다) — false면 한 번 틀고 조용하다 */
  loop?: boolean;
  /** 사람이 미리보기에서 끌어 옮긴 글자 (Quick · Fine-tune). 있으면 템플릿 · 스타일 · 비율 · 불러오기가 자리를 다시 정하지 않는다 — 안전영역은 안내일 뿐. 없으면 false */
  moved?: boolean;
  /**
   * 조립 속도를 바꿔 직접 넣은 자막 · 효과음 · 내레이션이 줄에 다 안 들어갈 때 기억하는 원래 길이 (선택 필드 · 판 그대로, ../media-quick retimeClips).
   * durationFrames === shown인 동안만 읽는다 — 사람이 길이를 바꾸면 버린다
   */
  fullLength?: { frames: number; shown: number };
  /** 같은 경우에 밀거나 당긴 클립의 원래 자리(프레임, 정수가 아닐 수 있다). startFrame === shown인 동안만 읽는다 — 사람이 옮기면 버린다 */
  fullStart?: { at: number; shown: number };
  /** boxes 중 Quick 비율 바꾸기(setAspect)가 옮긴 글자의 옛 자리를 저절로 남긴 비율 — 사람이 그 비율에서 직접 둔 자리와 구분한다 (다시 옮기면 이것만 버린다). 없으면 [] */
  autoBoxes?: MediaAspect[];
  locked: boolean;
};
/** 볼륨 점 하나 (Clip.gainKeys) */
export type GainKey = { frame: number; gain: number };
/** 사용자 마커 (Fine-tune 타임라인): 영상 전체 프레임의 한 자리 + 이름(선택). 영상에는 나오지 않고, 스냅 · 이동 · 목록에만 쓴다 */
export type Marker = { frame: number; name?: string };
/** 마커 목록을 보여 주는 모양으로: 영상 안(0 ≤ frame < durationFrames)만, 프레임 순, 한 프레임에 하나 (겹치면 앞의 것 — 이름이 없으면 뒤의 이름을 받는다). 마커를 읽고 쓰는 곳은 모두 이 함수 하나를 거친다 */
export function normalizeMarkers(markers: readonly Marker[] | undefined, durationFrames: number): Marker[] {
  const out: Marker[] = [];
  for (const m of [...(markers ?? [])].sort((a, b) => a.frame - b.frame)) {
    if (m.frame < 0 || m.frame >= durationFrames) continue;
    const last = out[out.length - 1];
    if (last && last.frame === m.frame) { if (!last.name && m.name) out[out.length - 1] = { ...last, name: m.name }; continue; }
    out.push(m);
  }
  return out;
}
export type Track = { id: string; type: TrackType; name: string; zIndex: number; locked: boolean; hidden: boolean; clips: Clip[] };

// ── 프로젝트 ──
export const ASSET_KINDS = ['model', 'image', 'video', 'audio'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
/** 자산 목록 — 실제 파일 · 버전은 ProjectAsset(DB)이 들고, 스냅샷은 id와 종류만 */
export type AssetRef = {
  id: string; kind: AssetKind;
  /** 사진을 찍은 날이 아니라 Build Log 글의 날짜 (YYYY-MM-DD, 선택 필드 — 판 그대로). Day n 글자를 센다 (./photo-sequence). 없으면 날짜 없음 */
  date?: string;
};
export const DIMENSION_UNITS = ['studs', 'mm', 'cm', 'in'] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];
/** 작품 정보 (ML-019). 없는 값은 null — 지어내지 않는다 */
export type WorkInfo = {
  title: string | null; creator: string | null; partCount: number | null;
  dimensions: { length: number; width: number; height: number; unit: DimensionUnit } | null;
  /**
   * 모델 뒤의 공개 작품 페이지 주소 (https:// 없이 — 짧은 주소 "lefa.pics/r/<slug>" (ML-106), 판을 올리지 않고 더한 선택 필드 · 계획 3.5). 저장하지 않는다:
   * 불러올 때(loadProjectSnapshot) 서버가 실제 공개 상태로 넣고, 저장할 때 뺀다 — 비공개 · 초안 · 샘플 · 올린 모델 · 사진만이면 없다
   */
  link?: string | null;
};
export type ProjectSnapshot = {
  schemaVersion: typeof SCENE_SCHEMA_VERSION;
  aspect: MediaAspect; fps: number; durationFrames: number;
  work: WorkInfo;
  assets: AssetRef[];
  scenes: Scene[];
  tracks: Track[];
  templateSlug: string | null;
  /** 마지막으로 적용한 브랜드 프리셋 (ML-105 — ./brand). 없으면 아직 적용하지 않았다 — 예전 스냅샷도 그대로 맞다 */
  brand?: AppliedBrand | null;
  /** 연출 (계획 3.1 — ./direction). 없으면 정면을 고르지 않았다 — 예전 스냅샷도 그대로 맞다 (판은 그대로) */
  direction?: ProjectDirection;
  /** 사용자 마커 (타임라인 깃발 — 선택 필드, 판 올림 없음). 없으면 마커 없음 — 예전 스냅샷도 그대로 맞다. 저장은 프레임 순 · 한 프레임에 하나 (normalizeMarkers) */
  markers?: Marker[];
  /** 이미지 모드 보정 (Retouch — ./retouch). 없으면 보정 없음 (Original은 필드를 지운다) — 예전 스냅샷 · 영상 프로젝트는 필드가 없고 그리는 모습이 그대로다 (판 올림 없음) */
  retouch?: Retouch;
  /** 사진 편집 (PRD v3.1 R03 — ./photo-edit): 사진 자산 id → 자르기 · 밝기. 원본 파일은 그대로. 없으면 예전과 같다 */
  photoEdits?: Record<string, PhotoEdit>;
  /** 프레임 후처리 (S6 — ./post): 비네트 · 그레인 · 플래시 세기(0~1). 없으면 효과 없음 — 예전 스냅샷은 필드가 없고 그리는 모습이 그대로다 (판 올림 없음) */
  post?: Post;
  /** 영상 길이 설정 (Auto · Target · Manual — ./media-length-config). 없으면 Auto와 같이 읽되 저장된 장면은 건드리지 않는다 (선택 필드, 판 올림 없음) */
  length?: ProjectLength;
  /** 공통 관람 포인트 (PRD v3.1 — ./viewpoints). 배열 순서가 표시 순서. 없으면 포인트 없음 (선택 필드, 판 올림 없음) */
  viewpoints?: Viewpoint[];
  /** 포인트에서 만든 작업 (./viewpoint-ops): 카드뉴스 페이지 · 전체 → 포인트 영상 */
  viewpointFormat?: 'card-news' | 'tour-video';
  /** 만들 때 "전체 보기"를 뺐다 (카드의 전체 장 · 영상의 첫 장면 없음) */
  viewpointNoWhole?: boolean;
  /** 포인트 영상의 자막을 제목만 둔다 (3D 장면에서 만든 디테일 영상). 설명은 포인트에 남는다. 선택 필드 */
  viewpointTitleOnly?: boolean;
  /** 영상 프리셋의 상태: 확인한 자막 · 영상 속 날짜 (./film · ./film-state). 선택 필드 — 판 올림 없음 */
  film?: FilmState;
};
/**
 * frontYawDeg = 사람이 "앞"이라고 고른 쪽의 방위각 (도, -180..180, orbit 방위각과 같은 방향). null = 고르지 않음.
 * style = 고른 스타일 (계획 3.3 — ./style). 없거나 null = 스타일 없음 (템플릿 모습 그대로)
 */
export type ProjectDirection = {
  frontYawDeg: number | null;
  style?: StyleSlug | null;
  /** 디렉터의 샷 계획 (계획 3.2 — ./director). 디렉터 템플릿으로 만든 프로젝트만. 장면을 고쳐도 기록으로 남는다 */
  shots?: DirectorShot[];
  /** 디테일 칸마다 고른 부품 묶음 (Quick Create "Detail spots") */
  poi?: DirectorSpot[];
  /**
   * 실제 조립 단계가 없는 모델의 "보여주기용 조립" (계획 3.5 · 6장 결정 1 — Quick Create 스위치). true = 아래 → 위로 쌓는다(순서를 말하지 않는다),
   * false = 조립 장면 대신 외관 몽타주. 없으면 새로 만든 프로젝트는 false, 예전 프로젝트는 장면 그대로. 이제 쓰지 않는다 — buildFirst가 대신한다 (읽기만)
   */
  visualBuild?: boolean;
  /**
   * 쇼케이스의 "Build the model first" (템플릿 통합 S2 — 선택 필드, 판 올림 없음): true = 조립(실제 단계 또는 보여주기용), false = 완성된 모델의 짧은 컷.
   * 없으면 조립 장면이 조립하는지로 본다 (templates buildFirstOf)
   */
  buildFirst?: boolean;
  /**
   * 3D 모델이 아직 변환 중일 때 템플릿으로 만든 프로젝트 (편집기 D5 결정 9 — ./template-state): 그때는 조립 단계 · 부품 묶음을 몰라 대신한 장면이 들어 있다.
   * 모델이 준비되면 화면이 "템플릿을 다시 적용할까요?"를 묻는다 (저절로 하지 않는다). 다시 적용하거나 닫으면 지운다. 없으면 아니다 (예전 스냅샷도 그대로 맞다)
   */
  builtWhileConverting?: boolean;
  /**
   * 모델 투어의 배치를 사람이 고른 것 (템플릿 통합 B — Tour 묶음 Layout, 선택 필드 · 판 올림 없음): compact · walk. 없으면 Auto (만들 때 모델로 골랐다 — director autoTourLayout).
   * 다른 템플릿으로 바꾸면 지운다
   */
  tourLayout?: 'compact' | 'walk';
  // ── 템플릿 개편 V3 (S1 — 모두 선택 필드, 판 올림 · 마이그레이션 없음). 사람이 고른 값만 저장한다 — 없으면 템플릿 모습 그대로.
  //    템플릿을 바꿔도 남는지는 DIRECTION_CARRY(./direction-carry)가 키마다 정한다 (새 키를 분류하지 않으면 컴파일 오류)
  /** Mood(분위기 — 배경 · 조명 · 따뜻함만 바꾼다. 글자 · 카메라 · 리듬은 Style 몫). 이름이 atmosphere인 것은 mood가 style.ts MOOD_SCENES의 다른 뜻과 겹쳐서 */
  atmosphere?: AtmosphereSlug;
  /** Motion: Feel(Calm · Balanced · Bold — Style의 카메라 값 위에 곱하는 배율)과 템플릿별 Variant(그 템플릿이 정한 목록 안의 이름) */
  motion?: { feel?: FeelSlug; variant?: string; /** Exploded Assembly의 선택 (사람이 고른 값만): 분해 거리 · 분해로 끝내기 */ explode?: ExplodeLevel; endReverse?: true };
  /** 이벤트 효과음(합성): 켬 · 끔과 음량(0..1, 없으면 설정 기본) */
  sfx?: { on: boolean; volume?: number };
  /**
   * Build Story의 선택 (S14 — 판 올림 없음, 사람이 켠 것만 저장한다): stepLabel = 단계 표시("Step 12 / 187") · fadePrevious = 이전 부품 반투명 · pause = 서브모델 완성 시점에서 잠깐 멈춤.
   * 템플릿을 바꾸면 지운다 (Build Story로 다시 만들 때만 남는다 — templates keptDirection)
   */
  story?: { stepLabel?: boolean; fadePrevious?: boolean; pause?: boolean };
  /**
   * 조립을 떠나 있는 동안 기억해 두는 사용자의 조립 덩어리 · 속도 (선택 필드 · 판 올림 없음 · 조립이 아닌 템플릿에만 있다).
   * 조립 템플릿 안에서는 장면의 시퀀스 설정(groups · speed)이 가지고, 다른 템플릿(모델 투어 …)으로 바꿀 때 여기로 옮겨 두었다가 조립으로 돌아오면 그대로 적용하고 지운다 (assembly asmKeepOf · applyAsmKeep)
   */
  asmKeep?: { groups?: AssemblyGroup[]; speed?: number };
};

// ── 검증 ──
export type Issue = { path: string; code: IssueCode; severity: 'error' | 'warning'; message: string };
export type IssueCode =
  | 'type' | 'duplicate-id' | 'unknown-asset' | 'no-scenes' | 'too-many-scenes'
  | 'keyframe-order' | 'duplicate-keyframe' | 'keyframe-range'
  | 'overlapping-clips' | 'clip-range' | 'clip-in-out' | 'clip-type'
  | 'scene-gap' | 'scene-too-short' | 'total-too-long' | 'total-too-short' | 'duration-mismatch'
  | 'transition-too-long' | 'animation-range' | 'bad-fps' | 'safe-zone' | 'aspect-box'
  | 'too-many-gain-keys' | 'gain-key-range' | 'duplicate-gain-key' | 'gain-key-order';

type Obj = Record<string, unknown>;
class Checker {
  issues: Issue[] = [];
  err(path: string, code: IssueCode, message: string) { this.issues.push({ path, code, severity: 'error', message }); }
  obj(path: string, x: unknown): x is Obj { if (x && typeof x === 'object' && !Array.isArray(x)) return true; this.err(path, 'type', 'expected an object'); return false; }
  arr(path: string, x: unknown): x is unknown[] { if (Array.isArray(x)) return true; this.err(path, 'type', 'expected an array'); return false; }
  /** 글자 (NUL은 jsonb가 받지 않는다 — 저장 오류 대신 검증에서 막는다) */
  str(path: string, x: unknown, nonEmpty = false) { if (typeof x === 'string' && (!nonEmpty || x.length > 0) && !x.includes('\u0000')) return true; this.err(path, 'type', nonEmpty ? 'expected a non-empty string' : 'expected a string'); return false; }
  bool(path: string, x: unknown) { if (typeof x === 'boolean') return true; this.err(path, 'type', 'expected a boolean'); return false; }
  num(path: string, x: unknown, o: { int?: boolean; min?: number; max?: number } = {}) {
    const ok = typeof x === 'number' && Number.isFinite(x) && (!o.int || Number.isInteger(x)) && (o.min === undefined || x >= o.min) && (o.max === undefined || x <= o.max);
    if (!ok) this.err(path, 'type', `expected ${o.int ? 'an integer' : 'a number'}${o.min !== undefined ? ` ≥ ${o.min}` : ''}${o.max !== undefined ? ` ≤ ${o.max}` : ''}`);
    return ok;
  }
  frame(path: string, x: unknown, min = 0) { return this.num(path, x, { int: true, min }); }
  oneOf<T extends string | number>(path: string, x: unknown, list: readonly T[]) { if ((list as readonly unknown[]).includes(x)) return true; this.err(path, 'type', `expected one of ${list.join(', ')}`); return false; }
  box(path: string, x: unknown) { if (!this.obj(path, x)) return false; for (const k of ['x', 'y', 'w', 'h'] as const) this.num(`${path}.${k}`, x[k], { min: k === 'w' || k === 'h' ? 0 : -1, max: 2 }); return true; }
  vec(path: string, x: unknown, n = 3) { if (Array.isArray(x) && x.length === n && x.every((v) => typeof v === 'number' && Number.isFinite(v))) return true; this.err(path, 'type', `expected ${n} numbers`); return false; }
  nullable(x: unknown, f: () => boolean) { return x === null || f(); }
}

/** 조립 덩어리 (SequenceSettings.groups — assembly-sequence/groups): 수 · id(겹치지 않게) · 이름 · 부품 id · 각도('auto' 또는 방위 · 높이) · 속도(정해진 선택지). 없으면 통과 */
function checkGroups(c: Checker, path: string, groups: unknown) {
  if (groups === undefined || !c.arr(path, groups)) return;
  const G = ASSEMBLY_GROUPS_CONFIG;
  if (groups.length < 1 || groups.length > G.maxGroups) c.err(path, 'type', `expected 1 to ${G.maxGroups} groups`);
  const ids = new Set<string>(); let total = 0;
  groups.forEach((g, i) => {
    const q = `${path}.${i}`; if (!c.obj(q, g)) return;
    if (c.str(`${q}.id`, g.id, true)) { const id = g.id as string; if (id.length > G.idMax) c.err(`${q}.id`, 'type', `expected at most ${G.idMax} characters`); if (ids.has(id)) c.err(`${q}.id`, 'type', 'duplicate group id'); ids.add(id); }
    if (g.name !== undefined && c.str(`${q}.name`, g.name) && (g.name as string).length > G.nameMax) c.err(`${q}.name`, 'type', `expected at most ${G.nameMax} characters`);
    if (c.arr(`${q}.parts`, g.parts)) { total += g.parts.length; if (!g.parts.every((x) => typeof x === 'string' && x.length > 0 && x.length <= G.partIdMax && !x.includes('\u0000'))) c.err(`${q}.parts`, 'type', 'expected part ids'); }
    if (g.view !== 'auto' && c.obj(`${q}.view`, g.view)) { c.num(`${q}.view.yawDeg`, g.view.yawDeg, { min: -180, max: 180 }); c.num(`${q}.view.elevationDeg`, g.view.elevationDeg, G.elevationDeg); }
    c.oneOf(`${q}.speed`, g.speed, G.speeds);
  });
  if (total > G.maxPartIds) c.err(path, 'type', `expected at most ${G.maxPartIds} part ids`);
}

function checkKeyframeValue(c: Checker, path: string, prop: unknown, v: unknown) {
  switch (prop) {
    case 'pose': if (c.obj(path, v)) { c.vec(`${path}.position`, v.position); c.vec(`${path}.target`, v.target); c.num(`${path}.fov`, v.fov, { min: 5, max: 120 }); } return;
    case 'offset': c.vec(path, v); return;
    case 'rotation': c.vec(path, v, 4); return;
    case 'visible': c.bool(path, v); return;
    case 'opacity': c.num(path, v, { min: 0, max: 1 }); return;
  }
}
function checkKeyframes(c: Checker, path: string, list: unknown, maxFrame: number) {
  if (!c.arr(path, list)) return;
  list.forEach((k, i) => {
    const p = `${path}[${i}]`;
    if (!c.obj(p, k)) return;
    c.str(`${p}.targetId`, k.targetId, true); c.oneOf(`${p}.property`, k.property, KEYFRAME_PROPERTIES);
    c.frame(`${p}.frame`, k.frame); c.oneOf(`${p}.easing`, k.easing, EASINGS); if (k.tan !== undefined && !(Array.isArray(k.tan) && k.tan.length === 7 && k.tan.every((x) => typeof x === 'number' && Number.isFinite(x)))) c.err(`${p}.tan`, 'type', 'tan must be seven numbers');
    checkKeyframeValue(c, `${p}.value`, k.property, k.value);
    if (typeof k.frame === 'number' && k.frame >= maxFrame) c.err(`${p}.frame`, 'keyframe-range', `frame ${k.frame} is past the end (${maxFrame - 1})`);
  });
  for (const x of keyframeOrderIssues(list as Keyframe[])) c.issues.push({ ...x, path: `${path}${x.path}` });
}

/** 같은 대상 · 속성의 키프레임은 프레임이 엄격히 늘어나야 한다. 같으면 중복, 줄면 순서 오류 */
export function keyframeOrderIssues(list: Keyframe[]): Issue[] {
  const out: Issue[] = []; const last = new Map<string, number>();
  list.forEach((k, i) => {
    if (!k || typeof k.frame !== 'number') return;
    const key = `${k.targetId}\u0000${k.property}`; const prev = last.get(key);
    if (prev !== undefined && k.frame === prev) out.push({ path: `[${i}]`, code: 'duplicate-keyframe', severity: 'error', message: `two ${k.property} keyframes for ${k.targetId} at frame ${k.frame}` });
    else if (prev !== undefined && k.frame < prev) out.push({ path: `[${i}]`, code: 'keyframe-order', severity: 'error', message: `${k.property} keyframe for ${k.targetId} at frame ${k.frame} comes after frame ${prev}` });
    last.set(key, Math.max(prev ?? -Infinity, k.frame));
  });
  return out;
}

/** 한 트랙 안의 클립은 겹치지 않는다 (경계가 맞닿는 것은 괜찮다) */
export function overlappingClips(clips: Pick<Clip, 'id' | 'startFrame' | 'durationFrames'>[]): [string, string][] {
  const s = [...clips].sort((a, b) => a.startFrame - b.startFrame);
  const out: [string, string][] = [];
  for (let i = 1; i < s.length; i++) { const a = s[i - 1]!, b = s[i]!; if (a.startFrame + a.durationFrames > b.startFrame) out.push([a.id, b.id]); }
  return out;
}

/** 조명 키: 개수 한도 · frame 범위 · 엄격히 늘어남 · 값 범위 (밝기 0..3은 environment.lighting과 같다) */
function checkLightKeys(c: Checker, path: string, list: unknown, dur: number) {
  if (!c.arr(path, list)) return;
  if (list.length > LIGHT_KEY_CONFIG.maxKeys) c.err(path, 'type', `a scene has at most ${LIGHT_KEY_CONFIG.maxKeys} light keys`);
  let prev = -1;
  list.forEach((k, i) => {
    const p = `${path}[${i}]`;
    if (!c.obj(p, k)) return;
    c.frame(`${p}.frame`, k.frame); c.num(`${p}.intensity`, k.intensity, { min: 0, max: 3 });
    c.num(`${p}.azimuthDeg`, k.azimuthDeg, { min: LIGHT_KEY_CONFIG.azimuthDeg.min, max: LIGHT_KEY_CONFIG.azimuthDeg.max });
    if (k.warmth !== undefined) c.num(`${p}.warmth`, k.warmth, { min: -1, max: 1 });
    if (k.easing !== undefined) c.oneOf(`${p}.easing`, k.easing, EASINGS);
    if (typeof k.frame !== 'number') return;
    if (k.frame >= dur) c.err(`${p}.frame`, 'keyframe-range', `frame ${k.frame} is past the end (${dur - 1})`);
    if (k.frame === prev) c.err(p, 'duplicate-keyframe', `two light keys at frame ${k.frame}`);
    else if (k.frame < prev) c.err(p, 'keyframe-order', `light key at frame ${k.frame} comes after frame ${prev}`);
    prev = Math.max(prev, k.frame);
  });
}

/** 구도 계획 (options.shots): 프레임이 엄격히 늘어나는 구도들, 방위 · 높이 · 채움 · 상자가 숫자. 장면 안이어야 한다 (Cinematic Assembly) */
/** 구도 수의 위쪽. 2026-12-25: 64 → 256 (TBD — 따라가는 카메라가 부품 묶음마다 구도를 옮겨서, 부품이 1500개쯤인 모델은 64개로는 한 구도가 여러 곳을 넓게 잡는다. GUIDED_CONFIG.camera.follow.maxShots와 같이 정한다) */
const SHOTS_MAX = 256;
function checkShots(c: Checker, path: string, shots: unknown, dur: number) {
  if (!c.arr(path, shots)) return;
  if (shots.length > SHOTS_MAX) c.err(path, 'type', `at most ${SHOTS_MAX} camera shots`);
  let prev = -1;
  (shots as unknown[]).slice(0, SHOTS_MAX + 1).forEach((raw, i) => {
    const p = `${path}[${i}]`; const k = raw as Record<string, unknown>;
    if (!c.obj(p, k)) return;
    c.frame(`${p}.frame`, k.frame);
    if (typeof k.frame === 'number' && (k.frame <= prev || k.frame >= Math.max(1, dur))) c.err(`${p}.frame`, 'keyframe-order', 'camera shots go in order, inside the scene'); else if (typeof k.frame === 'number') prev = k.frame;
    c.num(`${p}.yawDeg`, k.yawDeg, { min: -3600, max: 3600 }); c.num(`${p}.elevationDeg`, k.elevationDeg, { min: -89, max: 89 }); c.num(`${p}.fill`, k.fill, { min: 0.05, max: 0.98 });
    if (k.driftDeg !== undefined) c.num(`${p}.driftDeg`, k.driftDeg, { min: -720, max: 720 });
    if (k.travelFrames !== undefined) c.num(`${p}.travelFrames`, k.travelFrames, { int: true, min: 0, max: 100000 });
    const b = k.box as { min?: unknown; max?: unknown } | undefined;
    const ok3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
    if (!b || !ok3(b.min) || !ok3(b.max) || (b.min as number[]).some((v, a) => v > (b.max as number[])[a]!)) c.err(`${p}.box`, 'type', 'expected the box a shot looks at');
  });
}
function checkLens(c: Checker, path: string, lens: unknown, dur: number) {
  if (!c.obj(path, lens)) return;
  const R = LENS_CONFIG.range;
  if (lens.motionBlur !== undefined) c.num(`${path}.motionBlur`, lens.motionBlur, { min: R.min, max: R.max });
  if (lens.dof === undefined) return;
  const d = lens.dof; if (!c.obj(`${path}.dof`, d)) return;
  c.num(`${path}.dof.aperture`, d.aperture, { min: R.min, max: R.max });
  if (!c.arr(`${path}.dof.focus`, d.focus)) return;
  if (d.focus.length > LENS_CONFIG.maxFocusKeys) c.err(`${path}.dof.focus`, 'type', `a scene has at most ${LENS_CONFIG.maxFocusKeys} focus keys`);
  let prev = -1;
  d.focus.forEach((k, i) => {
    const p = `${path}.dof.focus[${i}]`;
    if (!c.obj(p, k)) return;
    c.frame(`${p}.frame`, k.frame);
    if (k.at !== 'target') c.vec(`${p}.at`, k.at);
    if (k.easing !== undefined) c.oneOf(`${p}.easing`, k.easing, EASINGS);
    if (typeof k.frame !== 'number') return;
    if (k.frame >= dur) c.err(`${p}.frame`, 'keyframe-range', `frame ${k.frame} is past the end (${dur - 1})`);
    if (k.frame === prev) c.err(p, 'duplicate-keyframe', `two focus keys at frame ${k.frame}`);
    else if (k.frame < prev) c.err(p, 'keyframe-order', `focus key at frame ${k.frame} comes after frame ${prev}`);
    prev = Math.max(prev, k.frame);
  });
}

function checkScene(c: Checker, p: string, s: unknown, fps: number) {
  if (!c.obj(p, s)) return;
  c.str(`${p}.id`, s.id, true); c.str(`${p}.name`, s.name); c.num(`${p}.order`, s.order, { int: true, min: 0 });
  c.frame(`${p}.startFrame`, s.startFrame); c.frame(`${p}.durationFrames`, s.durationFrames, 1);
  c.oneOf(`${p}.kind`, s.kind, ['model', 'media'] as const);
  if (c.arr(`${p}.assetRefs`, s.assetRefs)) s.assetRefs.forEach((a, i) => c.str(`${p}.assetRefs[${i}]`, a, true));
  if (c.obj(`${p}.environment`, s.environment)) {
    const e = s.environment; c.oneOf(`${p}.environment.background`, e.background, MEDIA_BACKGROUNDS);
    if (e.backgroundImage !== undefined && c.obj(`${p}.environment.backgroundImage`, e.backgroundImage)) {
      const b = e.backgroundImage; const bp = `${p}.environment.backgroundImage`; const K = BACKGROUND_PHOTO_CONFIG;
      c.str(`${bp}.assetId`, b.assetId, true); c.oneOf(`${bp}.fit`, b.fit, BACKGROUND_PHOTO_FITS);
      c.num(`${bp}.scale`, b.scale, { min: K.scale.min, max: K.scale.max });
      if (c.vec(`${bp}.offset`, b.offset, 2)) (b.offset as number[]).forEach((v, i) => c.num(`${bp}.offset[${i}]`, v, { min: K.offset.min, max: K.offset.max }));
      for (const k of ['brightness', 'saturation', 'contrast', 'blur', 'dim'] as const) c.num(`${bp}.${k}`, b[k], { min: K[k].min, max: K[k].max });
    }
    if (c.obj(`${p}.environment.lighting`, e.lighting)) {
      c.oneOf(`${p}.environment.lighting.preset`, e.lighting.preset, LIGHTING_PRESETS);
      c.num(`${p}.environment.lighting.intensity`, e.lighting.intensity, { min: 0, max: 3 }); c.num(`${p}.environment.lighting.azimuthDeg`, e.lighting.azimuthDeg);
    }
  }
  const dur = typeof s.durationFrames === 'number' ? s.durationFrames : 0;
  if (s.lightKeys !== undefined) checkLightKeys(c, `${p}.lightKeys`, s.lightKeys, dur);
  if (s.lens !== undefined) checkLens(c, `${p}.lens`, s.lens, dur);
  if (c.obj(`${p}.cameraTrack`, s.cameraTrack)) {
    const t = s.cameraTrack; c.nullable(t.preset, () => c.oneOf(`${p}.cameraTrack.preset`, t.preset, CAMERA_PRESETS));
    if (c.obj(`${p}.cameraTrack.options`, t.options)) {
      const o = t.options; c.num(`${p}.cameraTrack.options.fov`, o.fov, { min: 10, max: 100 }); c.oneOf(`${p}.cameraTrack.options.easing`, o.easing, EASINGS);
      c.num(`${p}.cameraTrack.options.turnDeg`, o.turnDeg, { min: -1080, max: 1080 }); c.num(`${p}.cameraTrack.options.elevationDeg`, o.elevationDeg, { min: -89, max: 89 }); c.num(`${p}.cameraTrack.options.margin`, o.margin, { min: 1, max: 4 });
      if (o.fill !== undefined) c.num(`${p}.cameraTrack.options.fill`, o.fill, { min: 0.3, max: 0.95 });
      if (o.push !== undefined) c.num(`${p}.cameraTrack.options.push`, o.push, { min: 0, max: 1 });
      if (o.yawOffsetDeg !== undefined) c.num(`${p}.cameraTrack.options.yawOffsetDeg`, o.yawOffsetDeg, { min: -360, max: 360 });
      if (o.stepFocus !== undefined) c.num(`${p}.cameraTrack.options.stepFocus`, o.stepFocus, { min: 0, max: 1 });
      if (o.stepZoom !== undefined) c.num(`${p}.cameraTrack.options.stepZoom`, o.stepZoom, { min: 0, max: 1 });
      if (o.turntable !== undefined && o.turntable !== true) c.err(`${p}.cameraTrack.options.turntable`, 'type', 'expected true or nothing');
      if (o.focus !== undefined && !validFocus(o.focus)) c.err(`${p}.cameraTrack.options.focus`, 'type', 'expected a part group to look at');
      if (o.path !== undefined && !validCameraPath(o.path)) c.err(`${p}.cameraTrack.options.path`, 'type', 'expected where the camera starts and ends');
      if (o.ends !== undefined && !(o.ends && typeof o.ends === 'object' && Object.entries(o.ends).every(([k, v]) => (k === 'start' || k === 'end') && v === true))) c.err(`${p}.cameraTrack.options.ends`, 'type', 'expected which ends of the camera you set');
      if (o.shots !== undefined) checkShots(c, `${p}.cameraTrack.options.shots`, o.shots, dur);
    }
    checkKeyframes(c, `${p}.cameraTrack.keyframes`, t.keyframes, dur);
    if (Array.isArray(t.keyframes)) t.keyframes.forEach((k: Obj, i) => { if (k && (k.targetId !== CAMERA_TARGET || k.property !== 'pose')) c.err(`${p}.cameraTrack.keyframes[${i}]`, 'type', 'camera keyframes are pose keyframes on "camera"'); });
  }
  c.nullable(s.mediaMotion, () => {
    if (!c.obj(`${p}.mediaMotion`, s.mediaMotion)) return false;
    const m = s.mediaMotion; c.num(`${p}.mediaMotion.zoomFrom`, m.zoomFrom, { min: 0.5, max: 3 }); c.num(`${p}.mediaMotion.zoomTo`, m.zoomTo, { min: 0.5, max: 3 }); c.oneOf(`${p}.mediaMotion.easing`, m.easing, EASINGS);
    if (m.focus !== undefined && c.obj(`${p}.mediaMotion.focus`, m.focus)) for (const k of ['from', 'to'] as const) if (c.obj(`${p}.mediaMotion.focus.${k}`, m.focus[k])) {
      c.num(`${p}.mediaMotion.focus.${k}.x`, m.focus[k].x, { min: 0, max: 1 }); c.num(`${p}.mediaMotion.focus.${k}.y`, m.focus[k].y, { min: 0, max: 1 });
    }
    if (m.fromFit !== undefined) c.bool(`${p}.mediaMotion.fromFit`, m.fromFit);
    if (m.moveFrames !== undefined) c.frame(`${p}.mediaMotion.moveFrames`, m.moveFrames, 1);
    return true;
  });
  if (s.mediaSequence !== undefined) {
    if (c.obj(`${p}.mediaSequence`, s.mediaSequence)) {
      const q = s.mediaSequence; c.num(`${p}.mediaSequence.hz`, q.hz, { min: 0.05, max: 60 }); c.bool(`${p}.mediaSequence.blend`, q.blend);
      if (q.label !== undefined) c.oneOf(`${p}.mediaSequence.label`, q.label, MEDIA_SEQUENCE_LABELS);
    }
    if (s.kind !== 'media') c.err(`${p}.mediaSequence`, 'type', 'only a photo scene can show photos in turn');
    if (Array.isArray(s.assetRefs) && s.assetRefs.length > PHYSICAL_CONFIG.maxPhotos) c.err(`${p}.assetRefs`, 'type', `a scene shows at most ${PHYSICAL_CONFIG.maxPhotos} photos in turn`);
  }
  if (s.mediaBox !== undefined) { if (s.kind !== 'media') c.err(`${p}.mediaBox`, 'type', 'only a photo scene has a photo area'); else c.box(`${p}.mediaBox`, s.mediaBox); }
  if (s.mediaClip !== undefined) c.nullable(s.mediaClip, () => {
    if (!c.obj(`${p}.mediaClip`, s.mediaClip)) return false;
    const m = s.mediaClip; c.oneOf(`${p}.mediaClip.fit`, m.fit, MEDIA_FITS); c.frame(`${p}.mediaClip.inFrame`, m.inFrame);
    c.nullable(m.outFrame, () => c.frame(`${p}.mediaClip.outFrame`, m.outFrame, typeof m.inFrame === 'number' ? m.inFrame + 1 : 1));
    c.oneOf(`${p}.mediaClip.end`, m.end, MEDIA_ENDS); c.bool(`${p}.mediaClip.muted`, m.muted);
    if (m.rate !== undefined) c.num(`${p}.mediaClip.rate`, m.rate, { min: P2_CONFIG.speed.fine.min, max: P2_CONFIG.speed.fine.max });
    return true;
  });
  if (c.arr(`${p}.animationTracks`, s.animationTracks)) s.animationTracks.forEach((a, i) => {
    const q = `${p}.animationTracks[${i}]`;
    if (!c.obj(q, a)) return;
    c.str(`${q}.id`, a.id, true); c.oneOf(`${q}.kind`, a.kind, ANIMATION_KINDS); c.str(`${q}.name`, a.name);
    c.frame(`${q}.startFrame`, a.startFrame); c.frame(`${q}.durationFrames`, a.durationFrames, 1);
    if (c.arr(`${q}.targetIds`, a.targetIds)) a.targetIds.forEach((x, j) => c.str(`${q}.targetIds[${j}]`, x, true));
    c.oneOf(`${q}.order`, a.order, ANIMATION_ORDERS); c.oneOf(`${q}.unit`, a.unit, ['part', 'submodel'] as const);
    c.oneOf(`${q}.direction`, a.direction, ANIMATION_DIRECTIONS); c.num(`${q}.distanceStuds`, a.distanceStuds, { min: 0, max: 1000 });
    if (a.directions !== undefined && c.obj(`${q}.directions`, a.directions)) for (const [k, d] of Object.entries(a.directions)) {
      if (!SUBMODEL_KEY.test(k)) c.err(`${q}.directions`, 'type', `expected submodel:<n> keys, got ${k.slice(0, 40)}`);
      c.oneOf(`${q}.directions.${k.slice(0, 40)}`, d, ANIMATION_DIRECTIONS);
    }
    if (a.directionVec !== undefined && c.vec(`${q}.directionVec`, a.directionVec, 3)) { const v = a.directionVec as number[]; const len = Math.hypot(v[0]!, v[1]!, v[2]!); if (!(len > 0.5 && len < 1.5)) c.err(`${q}.directionVec`, 'type', 'expected a unit vector'); }
    if (a.distanceFit !== undefined) c.num(`${q}.distanceFit`, a.distanceFit, { min: 0.01, max: 4 });
    if (a.reach !== undefined) c.num(`${q}.reach`, a.reach, { min: 0.1, max: 20 });
    c.oneOf(`${q}.easing`, a.easing, EASINGS); c.num(`${q}.seed`, a.seed, { int: true }); c.num(`${q}.spinDeg`, a.spinDeg, { min: -720, max: 720 });
    if (a.curve !== undefined) c.oneOf(`${q}.curve`, a.curve, MOTION_CURVES);
    if (a.path !== undefined && c.obj(`${q}.path`, a.path)) { c.oneOf(`${q}.path.kind`, a.path.kind, ['arc'] as const); c.num(`${q}.path.bulge`, a.path.bulge, MOTION_CONFIG.path.bulge); }
    if (a.approach !== undefined) c.oneOf(`${q}.approach`, a.approach, ['free'] as const);
    if (a.start !== undefined) {
      if (a.kind !== 'assemble') c.err(`${q}.start`, 'type', 'only an assemble animation has a start position');
      if (c.obj(`${q}.start`, a.start)) {
        c.oneOf(`${q}.start.kind`, a.start.kind, ASSEMBLE_START_KINDS);
        if (a.start.mode !== undefined) c.oneOf(`${q}.start.mode`, a.start.mode, EXPLODE_MODES);
        if (a.start.distance !== undefined) c.num(`${q}.start.distance`, a.start.distance, { min: ASEQ_RANGES.distance.min, max: ASEQ_RANGES.distance.max });
        if (a.start.side !== undefined) c.num(`${q}.start.side`, a.start.side, { min: 0, max: 3, int: true });
        if (a.start.bag !== undefined) c.num(`${q}.start.bag`, a.start.bag, { min: 0, max: TABLE_BAG_MAX, int: true });
      }
    }
    if (a.reverse !== undefined) { if (a.reverse !== true) c.err(`${q}.reverse`, 'type', 'expected true'); if (a.kind !== 'assemble') c.err(`${q}.reverse`, 'type', 'only an assemble animation can play backwards'); }
    if (a.unplaced !== undefined) { if (a.unplaced !== true) c.err(`${q}.unplaced`, 'type', 'expected true'); if (a.kind !== 'assemble') c.err(`${q}.unplaced`, 'type', 'only an assemble animation can hold parts back'); }
    if (a.stagger !== undefined) { c.num(`${q}.stagger`, a.stagger, { min: ASEQ_RANGES.stagger.min, max: ASEQ_RANGES.stagger.max }); if (a.kind !== 'assemble') c.err(`${q}.stagger`, 'type', 'only an assemble animation has a part stagger'); }
    if (a.float !== undefined) {
      if (a.kind !== 'assemble' || !a.start) c.err(`${q}.float`, 'type', 'only an assemble animation with a start position can float');
      if (c.obj(`${q}.float`, a.float)) { c.num(`${q}.float.ampMm`, a.float.ampMm, ASEQ_FLOAT_RANGES.ampMm); c.num(`${q}.float.hz`, a.float.hz, ASEQ_FLOAT_RANGES.hz); c.num(`${q}.float.tiltDeg`, a.float.tiltDeg, ASEQ_FLOAT_RANGES.tiltDeg); }
    }
    if (a.lump !== undefined) {
      if (a.kind !== 'assemble' || a.start) c.err(`${q}.lump`, 'type', 'only an assemble animation without a start position can move as a lump');
      if (c.obj(`${q}.lump`, a.lump)) {
        const l = a.lump; const built = l.build !== undefined;
        c.num(`${q}.lump.from`, l.from, built ? ASEQ_LUMP_RANGES.built : ASEQ_LUMP_RANGES.from);
        const xyz = (path: string, v: unknown) => { if (!Array.isArray(v) || v.length !== 3) c.err(path, 'type', 'expected [x, y, z]'); else v.forEach((n, k) => c.num(`${path}[${k}]`, n, { min: -ASEQ_LUMP_RANGES.offsetMm, max: ASEQ_LUMP_RANGES.offsetMm })); };
        xyz(`${q}.lump.offset`, l.offset);
        if (built) { c.num(`${q}.lump.build`, l.build, ASEQ_LUMP_RANGES.built); if (typeof l.build === 'number' && typeof l.from === 'number' && l.build > l.from) c.err(`${q}.lump.build`, 'animation-range', 'parts must be built before the lump moves'); }
        if (l.via !== undefined) { if (!Array.isArray(l.via) || !l.via.length || l.via.length > ASEQ_LUMP_RANGES.viaMax) c.err(`${q}.lump.via`, 'type', 'expected 1 to 3 points'); else l.via.forEach((v, k) => xyz(`${q}.lump.via[${k}]`, v)); }
        if (l.press !== undefined) { c.num(`${q}.lump.press`, l.press, ASEQ_LUMP_RANGES.press); if (l.via === undefined) c.err(`${q}.lump.press`, 'type', 'press needs a via point'); }
      }
    }
    if (a.insert !== undefined) { c.oneOf(`${q}.insert`, a.insert, ['axis'] as const); if (a.kind !== 'assemble') c.err(`${q}.insert`, 'type', 'only an assemble animation has an insertion axis'); }
    if (a.seat !== undefined) {
      if (a.kind !== 'assemble' || a.start) c.err(`${q}.seat`, 'type', 'only an assemble animation without a start position can seat parts');
      if (c.obj(`${q}.seat`, a.seat)) {
        c.num(`${q}.seat.hoverMm`, a.seat.hoverMm, GUIDED_RANGES.hoverMm); c.num(`${q}.seat.alignFrames`, a.seat.alignFrames, GUIDED_RANGES.alignFrames); c.num(`${q}.seat.pressFrames`, a.seat.pressFrames, GUIDED_RANGES.pressFrames);
        if (a.seat.creep !== undefined) c.num(`${q}.seat.creep`, a.seat.creep, GUIDED_RANGES.creep);
        if (a.seat.listed !== undefined && a.seat.listed !== true) c.err(`${q}.seat.listed`, 'type', 'expected true');
      }
    }
    if (a.speedVar !== undefined) c.num(`${q}.speedVar`, a.speedVar, MOTION_CONFIG.speedVar);
    if (a.stepHz !== undefined) c.num(`${q}.stepHz`, a.stepHz, MOTION_CONFIG.stepHz);
    if (a.maxMovingParts !== undefined) c.num(`${q}.maxMovingParts`, a.maxMovingParts, { int: true, min: MOTION_CONFIG.maxMovingParts.min, max: MOTION_CONFIG.maxMovingParts.max });
    c.num(`${q}.dimOthers`, a.dimOthers, { min: 0, max: 1 }); c.bool(`${q}.locked`, a.locked);
    if (a.spotlight !== undefined && c.obj(`${q}.spotlight`, a.spotlight)) { c.num(`${q}.spotlight.dim`, a.spotlight.dim, { min: 0, max: 1 }); c.num(`${q}.spotlight.strength`, a.spotlight.strength, { min: 0, max: 1 }); c.num(`${q}.spotlight.lead`, a.spotlight.lead, { min: 0, max: 600 }); c.num(`${q}.spotlight.hold`, a.spotlight.hold, { min: 0, max: 600 }); }
    if (a.look !== undefined) c.oneOf(`${q}.look`, a.look, HIGHLIGHT_LOOKS);
    if (a.strength !== undefined) c.num(`${q}.strength`, a.strength, HIGHLIGHT_LOOK_CONFIG.strength);
    checkKeyframes(c, `${q}.keyframes`, a.keyframes, typeof a.durationFrames === 'number' ? a.durationFrames : 0);
    if (typeof a.startFrame === 'number' && typeof a.durationFrames === 'number' && a.startFrame + a.durationFrames > dur) c.err(q, 'animation-range', 'the animation runs past the end of its scene');
  });
  if (s.sequence !== undefined && c.obj(`${p}.sequence`, s.sequence)) {
    c.str(`${p}.sequence.kind`, s.sequence.kind, true);
    if (s.sequence.settings !== undefined && c.obj(`${p}.sequence.settings`, s.sequence.settings)) checkGroups(c, `${p}.sequence.settings.groups`, (s.sequence.settings as { groups?: unknown }).groups);
    if (s.sequence.scoped !== undefined && s.sequence.scoped !== true) c.err(`${p}.sequence.scoped`, 'type', 'expected true');
  }
  if (c.obj(`${p}.transition`, s.transition)) {
    c.oneOf(`${p}.transition.type`, s.transition.type, TRANSITION_TYPES); c.frame(`${p}.transition.durationFrames`, s.transition.durationFrames);
    if (s.transition.kind !== undefined) c.oneOf(`${p}.transition.kind`, s.transition.kind, TRANSITION_KINDS);
    if (s.transition.dir !== undefined) c.oneOf(`${p}.transition.dir`, s.transition.dir, TRANSITION_DIRS);
  }
  void fps;
}

/** #rrggbb 또는 #rrggbbaa (새 모양 필드의 색 — 그림 그리는 쪽이 그대로 CSS · 캔버스에 넘긴다) */
const HEX_COLOR = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
function hexColor(c: Checker, path: string, x: unknown) { if (typeof x === 'string' && HEX_COLOR.test(x)) return true; c.err(path, 'type', 'expected a colour like #rrggbb'); return false; }
/** 글자 모양의 선택 필드 (stroke · shadow · background · family) — 한도는 media-text-style-config (TBD) */
function checkTextLook(c: Checker, p: string, t: Obj) {
  const K = TEXT_STYLE_CONFIG;
  if (t.stroke !== undefined && c.obj(`${p}.stroke`, t.stroke)) {
    c.num(`${p}.stroke.width`, t.stroke.width, { min: K.stroke.width.min, max: K.stroke.width.max }); hexColor(c, `${p}.stroke.color`, t.stroke.color);
  }
  if (t.shadow !== undefined && c.obj(`${p}.shadow`, t.shadow)) {
    hexColor(c, `${p}.shadow.color`, t.shadow.color); c.num(`${p}.shadow.blur`, t.shadow.blur, { min: K.shadow.blur.min, max: K.shadow.blur.max });
    c.num(`${p}.shadow.dx`, t.shadow.dx, { min: K.shadow.offset.min, max: K.shadow.offset.max }); c.num(`${p}.shadow.dy`, t.shadow.dy, { min: K.shadow.offset.min, max: K.shadow.offset.max });
  }
  if (t.background !== undefined && c.obj(`${p}.background`, t.background)) {
    hexColor(c, `${p}.background.color`, t.background.color); c.num(`${p}.background.opacity`, t.background.opacity, { min: K.background.opacity.min, max: 1 });
    c.oneOf(`${p}.background.corners`, t.background.corners, K.background.corners);
  }
  // 글꼴 id: 모르는 id도 받는다 (글꼴을 나중에 빼도 저장된 프로젝트가 열려야 한다 — 그릴 때 기본 글꼴로)
  if (t.family !== undefined && (typeof t.family !== 'string' || !/^[a-z0-9-]{1,40}$/.test(t.family))) c.err(`${p}.family`, 'type', 'expected a font id like noto-serif');
}
function checkTextAnim(c: Checker, p: string, x: unknown) {
  if (!c.obj(p, x)) return;
  const A = TEXT_ANIM_CONFIG;
  for (const k of ['in', 'out'] as const) {
    const slot = x[k]; if (slot === undefined) continue;
    if (!c.obj(`${p}.${k}`, slot)) continue;
    c.oneOf(`${p}.${k}.preset`, slot.preset, TEXT_ANIM_IN_OUT); c.num(`${p}.${k}.frames`, slot.frames, { int: true, min: 1, max: A.maxFrames });
    if (slot.dir !== undefined) c.oneOf(`${p}.${k}.dir`, slot.dir, TEXT_ANIM_DIRS);
  }
  if (x.loop !== undefined && c.obj(`${p}.loop`, x.loop)) {
    c.oneOf(`${p}.loop.preset`, x.loop.preset, TEXT_ANIM_LOOP); c.num(`${p}.loop.cycleFrames`, x.loop.cycleFrames, { int: true, min: 1, max: A.maxFrames });
  }
}

/** 볼륨 점: 개수 한도 · frame 0..길이에서 엄격히 증가 · gain 0..1 (keyframeOrderIssues와 같은 방식 — 같으면 중복, 줄면 순서 오류) */
function checkGainKeys(c: Checker, p: string, list: unknown, dur: number) {
  if (!c.arr(p, list)) return;
  if (list.length > AUDIO_KEY_CONFIG.maxPoints) c.err(p, 'too-many-gain-keys', `at most ${AUDIO_KEY_CONFIG.maxPoints} volume points`);
  let prev = -1;
  list.forEach((k, i) => {
    if (!c.obj(`${p}[${i}]`, k)) return;
    c.frame(`${p}[${i}].frame`, k.frame); c.num(`${p}[${i}].gain`, k.gain, { min: 0, max: 1 });
    if (typeof k.frame !== 'number') return;
    if (k.frame > dur) c.err(`${p}[${i}].frame`, 'gain-key-range', 'the point is past the end of the clip');
    if (k.frame === prev) c.err(`${p}[${i}]`, 'duplicate-gain-key', `two volume points at frame ${k.frame}`);
    else if (k.frame < prev) c.err(`${p}[${i}]`, 'gain-key-order', `the volume point at frame ${k.frame} comes after frame ${prev}`);
    prev = Math.max(prev, k.frame);
  });
}

function checkClip(c: Checker, p: string, x: unknown) {
  if (!c.obj(p, x)) return;
  c.str(`${p}.id`, x.id, true); c.oneOf(`${p}.type`, x.type, TRACK_TYPES);
  c.frame(`${p}.startFrame`, x.startFrame); c.frame(`${p}.durationFrames`, x.durationFrames, 1);
  c.frame(`${p}.inFrame`, x.inFrame); c.frame(`${p}.outFrame`, x.outFrame);
  if (typeof x.inFrame === 'number' && typeof x.outFrame === 'number' && typeof x.durationFrames === 'number' && x.outFrame - x.inFrame !== x.durationFrames) c.err(p, 'clip-in-out', 'out - in must equal the clip length');
  if (c.arr(`${p}.targetIds`, x.targetIds)) x.targetIds.forEach((t, i) => c.str(`${p}.targetIds[${i}]`, t, true));
  c.num(`${p}.opacity`, x.opacity, { min: 0, max: 1 }); c.frame(`${p}.fadeInFrames`, x.fadeInFrames); c.frame(`${p}.fadeOutFrames`, x.fadeOutFrames);
  c.nullable(x.box, () => c.box(`${p}.box`, x.box));
  if (x.boxes !== undefined && c.obj(`${p}.boxes`, x.boxes)) {
    for (const [k, b] of Object.entries(x.boxes)) if (c.oneOf(`${p}.boxes`, k, MEDIA_ASPECTS)) c.box(`${p}.boxes.${k}`, b);
  }
  c.nullable(x.text, () => { if (!c.obj(`${p}.text`, x.text)) return false; c.oneOf(`${p}.text.binding`, x.text.binding, TEXT_BINDINGS); c.str(`${p}.text.content`, x.text.content); return true; });
  c.nullable(x.textStyle, () => {
    if (!c.obj(`${p}.textStyle`, x.textStyle)) return false; const t = x.textStyle;
    c.num(`${p}.textStyle.size`, t.size, { min: 4, max: 400 }); c.oneOf(`${p}.textStyle.weight`, t.weight, [400, 500, 700] as const); c.str(`${p}.textStyle.color`, t.color, true); c.oneOf(`${p}.textStyle.align`, t.align, ['left', 'center', 'right'] as const);
    checkTextLook(c, `${p}.textStyle`, t);
    return true;
  });
  if (x.textAnim !== undefined) checkTextAnim(c, `${p}.textAnim`, x.textAnim);
  c.nullable(x.assetId, () => c.str(`${p}.assetId`, x.assetId, true));
  c.nullable(x.shape, () => c.oneOf(`${p}.shape`, x.shape, CLIP_SHAPES));
  c.num(`${p}.audioGain`, x.audioGain, { min: 0, max: 2 }); c.bool(`${p}.muted`, x.muted); c.bool(`${p}.locked`, x.locked);
  if (x.loop !== undefined) c.bool(`${p}.loop`, x.loop);
  if (x.gainKeys !== undefined) checkGainKeys(c, `${p}.gainKeys`, x.gainKeys, typeof x.durationFrames === 'number' ? x.durationFrames : 0);
  if (x.moved !== undefined) c.bool(`${p}.moved`, x.moved);
  if (x.fullLength !== undefined && c.obj(`${p}.fullLength`, x.fullLength)) { c.frame(`${p}.fullLength.frames`, x.fullLength.frames, 1); c.frame(`${p}.fullLength.shown`, x.fullLength.shown, 1); }
  if (x.fullStart !== undefined && c.obj(`${p}.fullStart`, x.fullStart)) { c.num(`${p}.fullStart.at`, x.fullStart.at, { min: 0 }); c.frame(`${p}.fullStart.shown`, x.fullStart.shown); }
  if (x.rotationDeg !== undefined) c.num(`${p}.rotationDeg`, x.rotationDeg, { min: -180, max: 180 });
  if (x.autoBoxes !== undefined && c.arr(`${p}.autoBoxes`, x.autoBoxes)) x.autoBoxes.forEach((a, i) => c.oneOf(`${p}.autoBoxes[${i}]`, a, MEDIA_ASPECTS));
}

// ── 판 올리기 ──
/**
 * 저장된 스냅샷을 지금 판으로 (v1 → v2). 순수 · 멱등: 이미 지금 판이거나 스냅샷 모양이 아니면 같은 객체를 그대로 (모르는 것은 검증이 막는다).
 * v2는 더하기만 했다(Clip.boxes — 없으면 프로젝트 비율의 box에서 다시 놓는다) — v1의 값은 하나도 버리거나 바꾸지 않는다.
 * 판을 올리지 않고 더한 선택 필드(brand · direction · 카메라 옵션 fill · push)는 없어도 · 있어도 그대로 둔다 (검증이 값을 본다).
 * 읽을 때(loadProjectSnapshot · validateSnapshot) 올리고, DB에는 다음 저장 때 지금 판으로 쓴다
 */
export function migrateSnapshot(x: unknown): unknown {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  const o = x as Obj;
  const v2 = o.schemaVersion === 1 ? { ...o, schemaVersion: 2 } : o;
  return normalizeViewpoints(normalizeRotations(v2)) as unknown;
}

/** 관람 포인트: 빠진 제목 · 설명은 빈 문자열, 빈 목록은 그대로. 바꿀 것이 없으면 같은 객체 */
function normalizeViewpoints(o: Obj): Obj {
  if (!Array.isArray(o.viewpoints)) return o;
  let changed = false;
  const viewpoints = o.viewpoints.map((p) => {
    if (!p || typeof p !== 'object') return p;
    const v = p as Obj;
    if (v.title !== undefined && v.description !== undefined) return p;
    changed = true; return { ...v, title: v.title ?? '', description: v.description ?? '' };
  });
  return changed ? { ...o, viewpoints } : o;
}

/** 각도를 -180 < d ≤ 180으로 (180과 -180은 같은 각도) */
export const normalizeDeg = (d: number): number => { const m = ((d % 360) + 360) % 360; return m > 180 ? m - 360 : m; };
/** 클립의 rotationDeg를 정규화한다: 숫자가 아니거나 유한하지 않으면 버리고, 범위 밖이면 -180..180으로, 0은 지운다 (없는 것과 같다). 바꿀 것이 없으면 같은 객체 */
function normalizeRotations(o: Obj): Obj {
  if (!Array.isArray(o.tracks)) return o;
  let changed = false;
  const tracks = o.tracks.map((t) => {
    if (!t || typeof t !== 'object' || !Array.isArray((t as Obj).clips)) return t;
    let tc = false;
    const clips = ((t as Obj).clips as unknown[]).map((c) => {
      if (!c || typeof c !== 'object' || !('rotationDeg' in (c as Obj))) return c;
      const { rotationDeg: r, ...rest } = c as Obj;
      const n = typeof r === 'number' && Number.isFinite(r) ? normalizeDeg(r) : null;
      if (n !== null && n === r && n !== 0) return c;
      tc = true; return n === null || n === 0 ? rest : { ...rest, rotationDeg: n };
    });
    if (!tc) return t; changed = true; return { ...(t as Obj), clips };
  });
  return changed ? { ...o, tracks } : o;
}

/** 모양 · 범위 · 규칙을 모두 본다 (저장 전 · 불러온 뒤). 예전 판(SCENE_SCHEMA_VERSIONS)도 받아 지금 판으로 올린 것을 돌려준다 — ok면 그 snapshot을 쓴다 */
export function validateSnapshot(input: unknown): { ok: true; snapshot: ProjectSnapshot; warnings: Issue[] } | { ok: false; issues: Issue[] } {
  const c = new Checker();
  const x = migrateSnapshot(input);
  if (!c.obj('', x)) return { ok: false, issues: c.issues };
  if (x.schemaVersion !== SCENE_SCHEMA_VERSION) c.err('schemaVersion', 'type', `expected schema version ${SCENE_SCHEMA_VERSIONS.join(' or ')}`);
  c.oneOf('aspect', x.aspect, MEDIA_ASPECTS);
  if (!(SCENE_FPS as readonly unknown[]).includes(x.fps)) c.err('fps', 'bad-fps', `fps must be one of ${SCENE_FPS.join(', ')}`);
  const fps = typeof x.fps === 'number' && x.fps > 0 ? x.fps : DEFAULT_FPS;
  c.frame('durationFrames', x.durationFrames, 1);
  if (c.obj('work', x.work)) {
    const w = x.work; c.nullable(w.title, () => c.str('work.title', w.title)); c.nullable(w.creator, () => c.str('work.creator', w.creator));
    c.nullable(w.partCount, () => c.num('work.partCount', w.partCount, { int: true, min: 0 }));
    c.nullable(w.dimensions, () => {
      if (!c.obj('work.dimensions', w.dimensions)) return false; const d = w.dimensions;
      for (const k of ['length', 'width', 'height'] as const) c.num(`work.dimensions.${k}`, d[k], { min: 0 });
      return c.oneOf('work.dimensions.unit', d.unit, DIMENSION_UNITS);
    });
    // 주소: 한 줄, 빈칸 없이, 길이 한도 (서버가 넣는 값 — 모양만 본다)
    if (w.link !== undefined) c.nullable(w.link, () => {
      if (typeof w.link === 'string' && w.link.length > 0 && w.link.length <= 300 && !/[\s\u0000-\u001f]/.test(w.link)) return true;
      c.err('work.link', 'type', 'expected a work page address'); return false;
    });
  }
  if (c.arr('assets', x.assets)) x.assets.forEach((a, i) => { if (c.obj(`assets[${i}]`, a)) { c.str(`assets[${i}].id`, a.id, true); c.oneOf(`assets[${i}].kind`, a.kind, ASSET_KINDS); if (a.date !== undefined && !(typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date))) c.err(`assets[${i}].date`, 'type', 'expected a date like 2026-12-04'); } });
  if (c.arr('scenes', x.scenes)) x.scenes.forEach((s, i) => checkScene(c, `scenes[${i}]`, s, fps));
  const maxFocus = x.viewpoints !== undefined ? Math.max(P2_CONFIG.focus.maxPoints, MAX_VIEWPOINTS) : P2_CONFIG.focus.maxPoints;
  if (Array.isArray(x.scenes) && x.scenes.filter((s: Obj) => (s?.mediaMotion as Obj | undefined)?.focus).length > maxFocus) c.err('scenes', 'type', `at most ${maxFocus} scenes can look closer at a point`);
  if (x.viewpoints !== undefined) for (const [path, why] of viewpointProblems(x.viewpoints)) c.err(path, 'type', why);
  if (x.viewpointNoWhole !== undefined) c.bool('viewpointNoWhole', x.viewpointNoWhole);
  if (x.viewpointTitleOnly !== undefined) c.bool('viewpointTitleOnly', x.viewpointTitleOnly);
  if (x.film !== undefined && !filmStateOk(x.film)) c.err('film', 'type', 'unknown film settings');
  if (x.viewpointFormat !== undefined) c.oneOf('viewpointFormat', x.viewpointFormat, ['card-news', 'tour-video'] as const);
  if (c.arr('tracks', x.tracks)) x.tracks.forEach((t, i) => {
    const p = `tracks[${i}]`;
    if (!c.obj(p, t)) return;
    c.str(`${p}.id`, t.id, true); c.oneOf(`${p}.type`, t.type, STORED_TRACK_TYPES); c.str(`${p}.name`, t.name);
    c.num(`${p}.zIndex`, t.zIndex, { int: true }); c.bool(`${p}.locked`, t.locked); c.bool(`${p}.hidden`, t.hidden);
    if (c.arr(`${p}.clips`, t.clips)) t.clips.forEach((cl, j) => checkClip(c, `${p}.clips[${j}]`, cl));
  });
  c.nullable(x.templateSlug, () => c.str('templateSlug', x.templateSlug));
  if (x.brand !== undefined && x.brand !== null && !validAppliedBrand(x.brand)) c.err('brand', 'type', 'expected a brand preset');
  if (x.retouch !== undefined) for (const [path, why] of retouchProblems(x.retouch)) c.err(path, 'type', why);
  if (x.photoEdits !== undefined) for (const [path, why] of photoEditProblems(x.photoEdits)) c.err(path, 'type', why);
  if (x.post !== undefined) for (const [path, why] of postProblems(x.post)) c.err(path, 'type', why);
  // 영상 길이 설정 (선택): mode 값 · target일 때만 seconds(필수 · 한도 안) · fullBuild는 boolean
  if (x.length !== undefined && c.obj('length', x.length)) {
    const l = x.length;
    if (c.oneOf('length.mode', l.mode, LENGTH_MODES)) {
      if (l.mode === 'target') { if (l.seconds === undefined) c.err('length.seconds', 'type', 'a target length needs seconds'); else c.num('length.seconds', l.seconds, { min: SCENE_LIMITS.minTotalSeconds, max: maxTotalSecondsFor(typeof x.templateSlug === 'string' ? x.templateSlug : null) }); }
      else if (l.seconds !== undefined) c.err('length.seconds', 'type', 'seconds is only for a target length');
    }
    if (l.fullBuild !== undefined) c.bool('length.fullBuild', l.fullBuild);
  }
  if (x.direction !== undefined && c.obj('direction', x.direction)) {
    const d = x.direction;
    c.nullable(d.frontYawDeg, () => c.num('direction.frontYawDeg', d.frontYawDeg, { min: -180, max: 180 }));
    if (d.style !== undefined) c.nullable(d.style, () => c.oneOf('direction.style', d.style, STYLE_SLUGS));
    if (d.shots !== undefined && !validShots(d.shots)) c.err('direction.shots', 'type', 'expected a shot plan');
    if (d.poi !== undefined && !validSpots(d.poi)) c.err('direction.poi', 'type', 'expected detail spots');
    if (d.visualBuild !== undefined) c.bool('direction.visualBuild', d.visualBuild);
    if (d.buildFirst !== undefined) c.bool('direction.buildFirst', d.buildFirst);
    if (d.builtWhileConverting !== undefined) c.bool('direction.builtWhileConverting', d.builtWhileConverting);
    if (d.tourLayout !== undefined) c.oneOf('direction.tourLayout', d.tourLayout, ['compact', 'walk'] as const);
    // 템플릿 개편 V3 선택 필드 (옛 스냅샷은 필드가 없다 — 모르는 enum 값은 거절하므로 Mood는 5개를 다 받는다)
    if (d.atmosphere !== undefined) c.oneOf('direction.atmosphere', d.atmosphere, ATMOSPHERE_SLUGS);
    if (d.motion !== undefined && c.obj('direction.motion', d.motion)) {
      if (d.motion.feel !== undefined) c.oneOf('direction.motion.feel', d.motion.feel, FEEL_SLUGS);
      if (d.motion.explode !== undefined) c.oneOf('direction.motion.explode', d.motion.explode, EXA_DISTANCE_LEVELS);
      if (d.motion.endReverse !== undefined && d.motion.endReverse !== true) c.err('direction.motion.endReverse', 'type', 'expected true');
      const v = d.motion.variant;
      if (v !== undefined && !(typeof v === 'string' && v.length <= TEMPLATE_V3_CONFIG.variant.maxLength && TEMPLATE_V3_CONFIG.variant.pattern.test(v))) c.err('direction.motion.variant', 'type', 'expected a variant name');
    }
    if (d.asmKeep !== undefined && c.obj('direction.asmKeep', d.asmKeep)) {
      checkGroups(c, 'direction.asmKeep.groups', d.asmKeep.groups);
      if (d.asmKeep.speed !== undefined) c.num('direction.asmKeep.speed', d.asmKeep.speed, { min: 0.25, max: 2 });
    }
    if (d.story !== undefined && c.obj('direction.story', d.story)) {
      for (const k of ['stepLabel', 'fadePrevious', 'pause'] as const) if (d.story[k] !== undefined) c.bool(`direction.story.${k}`, d.story[k]);
    }
    if (d.sfx !== undefined && c.obj('direction.sfx', d.sfx)) {
      c.bool('direction.sfx.on', d.sfx.on);
      if (d.sfx.volume !== undefined) c.num('direction.sfx.volume', d.sfx.volume, TEMPLATE_V3_CONFIG.sfx.volume);
    }
  }
  if (x.markers !== undefined && c.arr('markers', x.markers)) {
    if (x.markers.length > SCENE_LIMITS.maxMarkers) c.err('markers', 'type', `at most ${SCENE_LIMITS.maxMarkers} markers`);
    x.markers.slice(0, SCENE_LIMITS.maxMarkers + 1).forEach((m, i) => {
      if (!c.obj(`markers[${i}]`, m)) return;
      c.frame(`markers[${i}].frame`, m.frame);
      if (m.name !== undefined && c.str(`markers[${i}].name`, m.name) && (m.name as string).length > SCENE_LIMITS.markerNameMax) c.err(`markers[${i}].name`, 'type', `a marker name is at most ${SCENE_LIMITS.markerNameMax} characters`);
    });
  }
  if (c.issues.length) return { ok: false, issues: c.issues };
  const snapshot = x as unknown as ProjectSnapshot;
  const rules = checkSnapshot(snapshot);
  const errors = rules.filter((r) => r.severity === 'error');
  return errors.length ? { ok: false, issues: rules } : { ok: true, snapshot, warnings: rules };
}

/** 모양이 맞는 스냅샷의 규칙 검사 — 에디터가 편집할 때마다 불러도 된다 (오류 + 경고) */
export function checkSnapshot(s: ProjectSnapshot): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, code: IssueCode, message: string, severity: Issue['severity'] = 'error') => out.push({ path, code, severity, message });
  // id는 프로젝트 안에서 하나
  const seen = new Set<string>();
  const id = (path: string, v: string) => { if (seen.has(v)) err(path, 'duplicate-id', `id "${v}" is used twice`); seen.add(v); };
  const assets = new Map(s.assets.map((a) => [a.id, a.kind]));
  s.assets.forEach((a, i) => id(`assets[${i}].id`, a.id));
  if (!s.scenes.length) err('scenes', 'no-scenes', 'a project needs at least one scene');
  if (s.scenes.length > SCENE_LIMITS.maxScenes) err('scenes', 'too-many-scenes', `at most ${SCENE_LIMITS.maxScenes} scenes`);
  const minScene = editMinSceneFrames(s.fps);
  let at = 0;
  sortedScenes(s.scenes).forEach((sc) => {
    const i = s.scenes.indexOf(sc); const p = `scenes[${i}]`;
    id(`${p}.id`, sc.id);
    if (sc.startFrame !== at) err(`${p}.startFrame`, 'scene-gap', `scene "${sc.name}" should start at frame ${at}`);
    if (sc.durationFrames < minScene) err(`${p}.durationFrames`, 'scene-too-short', `scenes are at least ${SCENE_LIMITS.minSceneSeconds} s`);
    for (const a of sc.assetRefs) if (!assets.has(a)) err(`${p}.assetRefs`, 'unknown-asset', `asset "${a}" is not in the project`);
    const bgImg = sc.environment?.backgroundImage;
    if (bgImg && (!assets.has(bgImg.assetId) || assets.get(bgImg.assetId) !== 'image')) err(`${p}.environment.backgroundImage.assetId`, 'unknown-asset', `background photo "${bgImg.assetId}" is not a photo in the project`);
    const prev = s.scenes.find((o) => o.startFrame + o.durationFrames === sc.startFrame && o !== sc);
    const t = sc.transition;
    if (t.type !== 'cut') {
      const limit = Math.min(maxTransitionFrames(s.fps), sc.durationFrames, prev ? prev.durationFrames : sc.durationFrames);
      if (t.durationFrames > limit) err(`${p}.transition.durationFrames`, 'transition-too-long', `the transition is longer than ${limit} frames`);
    }
    sc.animationTracks.forEach((a, j) => id(`${p}.animationTracks[${j}].id`, a.id));
    at = sc.startFrame + sc.durationFrames;
  });
  if (s.scenes.length && s.durationFrames !== at) err('durationFrames', 'duration-mismatch', `the project is ${at} frames long by its scenes`);
  if (s.durationFrames > maxTotalFrames(s.fps, s.templateSlug)) err('durationFrames', 'total-too-long', `videos are at most ${maxTotalSecondsFor(s.templateSlug)} s`);
  if (s.durationFrames < secondsToFrames(SCENE_LIMITS.minTotalSeconds, s.fps)) err('durationFrames', 'total-too-short', `videos are at least ${SCENE_LIMITS.minTotalSeconds} s`);
  s.tracks.forEach((t, i) => {
    const p = `tracks[${i}]`; id(`${p}.id`, t.id);
    t.clips.forEach((cl, j) => {
      const q = `${p}.clips[${j}]`; id(`${q}.id`, cl.id);
      if (cl.type !== t.type) err(`${q}.type`, 'clip-type', `a ${cl.type} clip on a ${t.type} track`);
      if (cl.startFrame + cl.durationFrames > s.durationFrames) err(q, 'clip-range', 'the clip runs past the end of the project');
      if (cl.assetId && !assets.has(cl.assetId)) err(`${q}.assetId`, 'unknown-asset', `asset "${cl.assetId}" is not in the project`);
      if (cl.type === 'text' && !cl.text) err(`${q}.text`, 'type', 'a text clip needs text');
      if (cl.type === 'audio' && (!cl.assetId || assets.get(cl.assetId) !== 'audio')) err(`${q}.assetId`, 'unknown-asset', 'an audio clip needs an audio asset');
      if ((cl.type === 'text' || cl.type === 'overlay') && cl.box) {
        const edges = safeZoneEdges(s.aspect, cl.box);
        if (edges.length) err(`${q}.box`, 'safe-zone', `outside the safe zone (${edges.join(', ')})`, 'warning');
      }
      if (cl.boxes) for (const [a, b] of Object.entries(cl.boxes) as [MediaAspect, Box][]) {
        if (cl.type !== 'text' && cl.type !== 'overlay') { err(`${q}.boxes`, 'aspect-box', 'only text and elements have a place per shape'); break; }
        if (a === s.aspect) { err(`${q}.boxes.${a}`, 'aspect-box', `the project is ${a} — its place is the clip box`); continue; }
        const edges = safeZoneEdges(a, b);
        if (edges.length) err(`${q}.boxes.${a}`, 'safe-zone', `outside the ${a} safe zone (${edges.join(', ')})`, 'warning');
      }
    });
    for (const [a, b] of overlappingClips(t.clips)) err(p, 'overlapping-clips', `clips "${a}" and "${b}" overlap on track "${t.name}"`);
  });
  return out;
}

/** order 순서 (같으면 startFrame) */
export function sortedScenes(scenes: Scene[]): Scene[] {
  return [...scenes].sort((a, b) => a.order - b.order || a.startFrame - b.startFrame);
}

/** 장면을 order대로 빈틈없이 다시 놓는다 (startFrame · order 재계산, 전체 길이 맞춤) */
export function layoutScenes(s: ProjectSnapshot): ProjectSnapshot {
  let at = 0;
  const scenes = sortedScenes(s.scenes).map((sc, i) => { const n = { ...sc, order: i, startFrame: at }; at += sc.durationFrames; return n; });
  return { ...s, scenes, durationFrames: at };
}

// ── fps 바꾸기 (PRD 4.2: 초를 지키고 충돌은 알린다) ──
export type FpsConflict =
  | { kind: 'keyframe-collision'; path: string; targetId: string; property: KeyframeProperty; frame: number; dropped: number }
  | { kind: 'clip-too-short'; path: string; clipId: string }
  | { kind: 'scene-too-short'; path: string; sceneId: string };

/** 끝점을 반올림해 길이를 정한다 — 이어진 장면 · 클립이 이어진 채로 남는다 */
const remapSpan = (start: number, dur: number, k: number) => { const s = Math.round(start * k); return { start: s, dur: Math.round((start + dur) * k) - s }; };

/** 키프레임 frame을 바꾸고, 같은 프레임으로 겹치면 나중 것(끝 자세)을 남긴다 */
export function remapKeyframes(list: Keyframe[], map: (f: number) => number, maxFrame: number, path: string, conflicts: FpsConflict[] | null): Keyframe[] {
  const out: Keyframe[] = []; const from: number[] = [];
  const at = new Map<string, number>();
  for (const k of list) {
    const frame = Math.min(maxFrame, Math.max(0, map(k.frame)));
    const key = `${k.targetId}\u0000${k.property}\u0000${frame}`;
    const prev = at.get(key);
    if (prev !== undefined) {
      // dropped = 버린 키프레임의 원래 프레임
      conflicts?.push({ kind: 'keyframe-collision', path, targetId: k.targetId, property: k.property, frame, dropped: from[prev]! });
      out[prev] = { ...k, frame }; from[prev] = k.frame;
      continue;
    }
    at.set(key, out.length); out.push({ ...k, frame }); from.push(k.frame);
  }
  return out;
}

/** 렌즈의 초점 키를 같이 옮긴다 (remapLightKeys와 같은 규칙). 초점 키가 없으면 그대로 */
export function remapLens(lens: SceneLens | undefined, map: (f: number) => number, maxFrame: number): SceneLens | undefined {
  if (!lens?.dof || lens.dof.focus.length === 0) return lens;
  const out: FocusKey[] = [];
  for (const k of lens.dof.focus) {
    const frame = Math.max(0, Math.min(maxFrame, map(k.frame)));
    if (out.length && out[out.length - 1]!.frame >= frame) out[out.length - 1] = { ...k, frame: out[out.length - 1]!.frame }; else out.push({ ...k, frame });
  }
  return { ...lens, dof: { ...lens.dof, focus: out } };
}

/** 장면 길이가 바뀔 때 키를 같이 옮긴다 (setSceneDuration · fps 바꾸기). map = 프레임 → 새 프레임, maxFrame = 새 마지막 프레임. 같은 프레임에 겹치면 나중 키를 남긴다 */
export function remapLightKeys(keys: LightKey[] | undefined, map: (f: number) => number, maxFrame: number): LightKey[] | undefined {
  if (!keys || keys.length === 0) return keys;
  const out: LightKey[] = [];
  for (const k of keys) {
    const frame = Math.max(0, Math.min(maxFrame, map(k.frame)));
    if (out.length && out[out.length - 1]!.frame >= frame) out[out.length - 1] = { ...k, frame: out[out.length - 1]!.frame }; else out.push({ ...k, frame });
  }
  return out;
}

/**
 * 구도 계획(options.shots)을 같이 옮긴다: 프레임은 엄격히 늘어나고 장면 안 — 같은 프레임에 모이면 나중 구도를 남긴다 (마지막 와이드가 살아남는다). 옮겨 가는 시간도 같은 비율로
 */
export function remapCameraShots(track: CameraTrack, map: (f: number) => number, maxFrame: number): CameraTrack {
  const shots = track.options.shots; if (!shots?.length) return track;
  const out: CameraShot[] = [];
  for (const shot of shots) {
    const frame = Math.max(0, Math.min(maxFrame, map(shot.frame)));
    const next = { ...shot, frame, ...(shot.travelFrames === undefined ? {} : { travelFrames: Math.max(0, map(shot.travelFrames)) }) };
    if (out.length && out[out.length - 1]!.frame >= frame) out[out.length - 1] = { ...next, frame: out[out.length - 1]!.frame }; else out.push(next);
  }
  return { ...track, options: { ...track.options, shots: out } };
}

/**
 * 덩어리 붙이기(lump.build) 트랙의 때를 같이 옮긴다. from · build는 트랙 구간 안의 비율인데 구간의 시작은 트랙마다 달라, 그대로 두면 반올림에 덩어리 부품이 서로 다른 때에 움직인다.
 * 장면 프레임으로 되돌려 k배(반올림하지 않는다 — 같은 덩어리는 같은 값)한 뒤 새 구간의 비율로 다시 센다. 끝 프레임은 트랙을 옮기는 쪽이 같게 맞춘다
 */
export function remapLump(a: AnimationTrack, start: number, dur: number, k: number): Pick<AnimationTrack, 'lump'> {
  if (a.lump?.build === undefined) return {};
  const { min, max } = ASEQ_LUMP_RANGES.built;
  const at = (ratio: number) => Math.max(min, Math.min(max, ((a.startFrame + ratio * (a.durationFrames - 1)) * k - start) / Math.max(1, dur - 1)));
  const from = at(a.lump.from);
  return { lump: { ...a.lump, from, build: Math.min(from, at(a.lump.build)) } };
}

export function remapFps(s: ProjectSnapshot, fps: number): { snapshot: ProjectSnapshot; conflicts: FpsConflict[] } {
  if (!(SCENE_FPS as readonly number[]).includes(fps)) throw new Error(`fps must be one of ${SCENE_FPS.join(', ')}`);
  if (fps === s.fps) return { snapshot: s, conflicts: [] };
  const k = fps / s.fps; const conflicts: FpsConflict[] = [];
  const scenes = s.scenes.map((sc, i) => {
    const p = `scenes[${i}]`;
    const span = remapSpan(sc.startFrame, sc.durationFrames, k);
    if (span.dur < editMinSceneFrames(fps)) conflicts.push({ kind: 'scene-too-short', path: p, sceneId: sc.id });
    const dur = Math.max(1, span.dur);
    const f = (x: number) => Math.round(x * k);
    return {
      ...sc, startFrame: span.start, durationFrames: dur,
      ...(sc.lightKeys ? { lightKeys: remapLightKeys(sc.lightKeys, f, dur - 1) } : {}),
      ...(sc.lens ? { lens: remapLens(sc.lens, f, dur - 1)! } : {}),
      cameraTrack: remapCameraShots({ ...sc.cameraTrack, keyframes: remapKeyframes(sc.cameraTrack.keyframes, f, dur - 1, `${p}.cameraTrack.keyframes`, conflicts) }, f, dur - 1),
      animationTracks: sc.animationTracks.map((a, j) => {
        const as = remapSpan(a.startFrame, a.durationFrames, k); const ad = Math.max(1, Math.min(as.dur, dur - as.start));
        return { ...a, ...remapLump(a, as.start, ad, k), startFrame: as.start, durationFrames: ad, keyframes: remapKeyframes(a.keyframes, f, ad - 1, `${p}.animationTracks[${j}].keyframes`, conflicts) };
      }),
      transition: { ...sc.transition, durationFrames: Math.round(sc.transition.durationFrames * k) },
      ...(sc.mediaClip ? { mediaClip: { ...sc.mediaClip, inFrame: f(sc.mediaClip.inFrame), outFrame: sc.mediaClip.outFrame === null ? null : Math.max(f(sc.mediaClip.inFrame) + 1, f(sc.mediaClip.outFrame)) } } : {}),
    };
  });
  const tracks = s.tracks.map((t, i) => ({
    ...t,
    clips: t.clips.map((cl, j) => {
      const span = remapSpan(cl.startFrame, cl.durationFrames, k);
      if (span.dur < 1) conflicts.push({ kind: 'clip-too-short', path: `tracks[${i}].clips[${j}]`, clipId: cl.id });
      const dur = Math.max(1, span.dur); const inFrame = Math.round(cl.inFrame * k);
      const frames = (n: number) => Math.max(1, Math.round(n * k));
      const a = cl.textAnim;
      // 글자 움직임의 길이(프레임)도 같이 (초가 그대로 — 한도는 클립 길이의 절반이라 새 길이에서 다시 줄여 읽는다 · text-anim effectiveAnim)
      const textAnim = a ? { ...(a.in ? { in: { ...a.in, frames: frames(a.in.frames) } } : {}), ...(a.out ? { out: { ...a.out, frames: frames(a.out.frames) } } : {}), ...(a.loop ? { loop: { ...a.loop, cycleFrames: frames(a.loop.cycleFrames) } } : {}) } : undefined;
      return withGainKeys({ ...cl, startFrame: span.start, durationFrames: dur, inFrame, outFrame: inFrame + dur, fadeInFrames: Math.round(cl.fadeInFrames * k), fadeOutFrames: Math.round(cl.fadeOutFrames * k), ...(textAnim ? { textAnim } : {}) }, rescaleGainKeys(cl.gainKeys, k, dur));
    }),
  }));
  // 사용자 마커도 같은 시각에 (프레임 번호만 새 fps로 — 겹치면 markersOf가 하나만 보인다)
  const base = layoutScenes({ ...s, fps, scenes, tracks });
  // 같은 프레임으로 모인 마커는 하나로 (normalizeMarkers — 앞의 것, 이름이 없으면 뒤의 이름)
  const markers = s.markers ? normalizeMarkers(s.markers.map((m) => ({ ...m, frame: Math.round(m.frame * k) })), base.durationFrames) : undefined;
  const snapshot = markers?.length ? { ...base, markers } : (() => { const { markers: _m, ...rest } = base; void _m; return rest; })();
  return { snapshot, conflicts };
}

/** 같은 대상 · 속성 · 프레임이면 바꾸고, 아니면 프레임 순서 자리에 넣는다 (검증 규칙을 늘 지킨다) */
export function upsertKeyframe(list: Keyframe[], k: Keyframe): Keyframe[] {
  const rest = list.filter((x) => !(x.targetId === k.targetId && x.property === k.property && x.frame === k.frame));
  const out = [...rest, k];
  return out.sort((a, b) => a.frame - b.frame);
}
export function removeKeyframe(list: Keyframe[], targetId: string, property: KeyframeProperty, frame: number): Keyframe[] {
  return list.filter((x) => !(x.targetId === targetId && x.property === property && x.frame === frame));
}

/** 타임라인 줄: 장면에서 만든 scene · camera · model-animation 줄 + 저장된 text · overlay · audio 트랙 (MLE01 순서) */
export function timelineTracks(s: ProjectSnapshot): Track[] {
  const base = (id: string, type: TrackType, sceneId: string, start: number, dur: number): Clip => ({
    id, type, startFrame: start, durationFrames: dur, inFrame: 0, outFrame: dur, targetIds: [sceneId], opacity: 1, fadeInFrames: 0, fadeOutFrames: 0,
    box: null, text: null, textStyle: null, assetId: null, shape: null, audioGain: 1, muted: false, locked: false,
  });
  const scenes = sortedScenes(s.scenes);
  const sceneRow: Track = { id: 'row:scenes', type: 'scene', name: 'Scenes', zIndex: 0, locked: false, hidden: false, clips: scenes.map((sc) => base(sc.id, 'scene', sc.id, sc.startFrame, sc.durationFrames)) };
  const cameraRow: Track = { id: 'row:camera', type: 'camera', name: 'Camera', zIndex: 0, locked: false, hidden: false, clips: scenes.filter((sc) => sc.kind === 'model').map((sc) => base(`${sc.id}:camera`, 'camera', sc.id, sc.startFrame, sc.durationFrames)) };
  const modelRow: Track = {
    id: 'row:model', type: 'model-animation', name: 'Model', zIndex: 0, locked: false, hidden: false,
    clips: scenes.flatMap((sc) => sc.animationTracks.map((a) => ({ ...base(a.id, 'model-animation', sc.id, sc.startFrame + a.startFrame, a.durationFrames), targetIds: a.targetIds, locked: a.locked }))),
  };
  return [sceneRow, cameraRow, modelRow, ...s.tracks];
}
