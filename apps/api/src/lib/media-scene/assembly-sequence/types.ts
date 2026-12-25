// 조립 시퀀스 모듈의 공통 인터페이스. 모듈 하나 = (입력 SequenceInput → 출력 AssemblySequence)인 순수 함수 + 설정 범위(SequenceSpec). 등록은 ./index의 SEQUENCE_MODULES 한 줄.
// 새 모듈(Directional · Layer · Wave · Floating · Submodel …)은 이 파일의 타입만 맞추면 되고, 템플릿은 buildSequence(kind, input)만 부른다 (모듈 파일을 직접 가져오지 않는다).
import type { CasSpotlightLevel } from '../../media-cinematic-assembly-config';
import type { ModelInfo } from '../evaluate';
import type { AnimationDirection, AnimationTrack, Bounds, CameraShot, MediaAspect, MotionCurve } from '../schema';

/** 순서의 출처: build-step = 실제 조립 단계 · submodel · spatial = 추정 (검증된 순서가 아니다) */
export type SequenceSource = 'build-step' | 'submodel' | 'spatial';

/**
 * 모든 모듈이 같이 쓰는 설정 — 전부 선택 필드. 없으면(또는 비어 있으면) 모듈의 기본 동작 그대로다 (비트 단위로 같다).
 * 모듈마다 읽는 설정은 SequenceSpec.supports가 말한다: 읽지 않는 설정은 buildSequence가 버린다. 범위는 SequenceSpec.ranges · ASEQ_RANGES (TBD).
 */
export type SequenceSettings = {
  /** 조립 속도 배율: 같은 동작이 1/speed의 시간에 끝나고 남는 시간은 마지막 모습을 붙잡는다 */
  speed?: number;
  /** 부품 사이 시간차 0..0.95: 0 = 한 묶음 안에서 모두 동시에, 클수록 차례로 */
  stagger?: number;
  /** 시작 위치: 'in-place-offset' = 제자리 근처(정한 방향 · 거리에서 날아온다) · 'explode' = 정돈된 분해 자리에서 모인다 (AnimationTrack.start). 모듈마다 고를 수 있는 값은 spec.startChoices */
  start?: 'in-place-offset' | 'explode';
  /** 이동 거리: Sequential = 모델 대각선의 비율 · Exploded = 분해 간격 배수 */
  distance?: number;
  /** 이동 방향: Sequential = 날아오는 쪽 · Exploded = above(위로 층층이) · outward(바깥으로) — 값이 없으면 둘을 섞은 기본 배치 */
  direction?: AnimationDirection;
  /** 회전 강도 (도): 부품이 날아오며 도는 각도 */
  rotation?: number;
  /** 동시에 조립되는 부품 수 상한 */
  concurrency?: number;
  /** 가속 · 감속 곡선 이름 (오버슈트 곡선 back-out은 쓰지 않는다) */
  ease?: MotionCurve;
  /** 결합 효과 0..1: 마지막에 짧고 정밀하게 붙는 정도 (ease가 없을 때 감속 곡선을 고른다) */
  snap?: number;
  /** 하이라이트: 지금 날아오는 부품을 빛으로 (CAS의 spotlight) — 'off' = 끈다 */
  spotlight?: CasSpotlightLevel | 'off';
  /** 거꾸로 (분해 연출): 같은 시퀀스를 시간 반대로 — 첫 프레임은 완성 모델, 끝은 분해 모습 */
  reverse?: boolean;
  /** 적용 대상: 인스턴스 id · 'submodel:<n>' · 'step:<n>' (evaluate resolveTargets와 같다). 없으면 모델 전체. 나머지 부품은 처음부터 제자리에 있다 */
  targets?: string[];
  // ── Directional · Layer · Wave 모듈이 읽는 설정 (전부 선택 — 없으면 모듈 기본) ──
  /** Directional: 순서를 방향 축의 좌표 순으로 (방향이 오는 쪽의 부품부터 쓸고 가듯) — 없으면 실제 조립 순서 (단계 → 서브모델 → 공간) */
  sweep?: boolean;
  /** Directional custom 방향: 부품이 오는 쪽의 방위각 (도, 0 = 앞 · 90 = 오른쪽 · 180 = 뒤 · 270 = 왼쪽)과 높이각 (도, 90 = 위 · −90 = 아래) */
  angle?: number; elevation?: number;
  /** Layer: 층을 나누는 축 (기본 y = 높이) · 층 수 (없으면 부품 수 · 높이로 자동) */
  axis?: 'x' | 'y' | 'z'; layers?: number;
  /** Wave: 파동이 시작하는 자리 (모델 바닥 가운데 · 위 가운데 · 한가운데 · 앞쪽 모서리 · 뒤쪽 모서리) */
  origin?: 'base-center' | 'top-center' | 'center' | 'front-corner' | 'back-corner';
  /**
   * Guided · Spread: 사용자가 정한 조립 덩어리 (2026-12-25 — ./groups). 배열 순서 = 조립 순서 (엔진이 바꾸지 않는다). 없으면 지금의 자동 순서 그대로 (비트 단위로 같다).
   * 모델에 없는 부품 id는 무시하고, 어느 덩어리에도 없는 부품은 마지막 덩어리에 든다
   */
  groups?: AssemblyGroup[];
};
/** 덩어리의 촬영 각도: 'auto' = 지금의 따라가는 카메라 · 각도 = 그 방위(도, 0 = 앞 · 90 = 오른쪽) · 높이(도)로 고정 (안 보이는 부품이 있어도 돌리지 않는다) */
export type AssemblyGroupView = 'auto' | { yawDeg: number; elevationDeg: number };
/** 조립 덩어리 하나. speed = 이 덩어리의 속도 (ASSEMBLY_GROUPS_CONFIG.speeds: 느리게 0.5 · 보통 1 · 빠르게 2) */
export type AssemblyGroup = { id: string; name?: string; parts: string[]; view: AssemblyGroupView; speed: number };
/** 사용자 순서가 받침을 어기는 곳: 이 덩어리의 부품 parts개가 받치는 부품(needs의 덩어리에 있다)보다 먼저 놓인다 — 화면이 보여 준다 (엔진은 순서를 바꾸지 않는다) */
export type GroupWarning = { groupId: string; kind: 'support'; parts: number; needs: string[] };
/** 계획에 쓰인 덩어리 (빈 덩어리는 빠진다): 부품 수 · [startFrame, endFrame) = 첫 부품 출발 ~ 마지막 부품 도착 (장면 프레임) */
export type SeqUserGroup = { id: string; name?: string; parts: number; view: AssemblyGroupView; speed: number; startFrame: number; endFrame: number };
export type SequenceSettingKey = keyof SequenceSettings;
export const SEQUENCE_SETTING_KEYS = ['speed', 'stagger', 'start', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets', 'sweep', 'angle', 'elevation', 'axis', 'layers', 'origin', 'groups'] as const satisfies readonly SequenceSettingKey[];

export type SequenceInput = {
  model: ModelInfo; fps: number;
  /** 조립 시퀀스가 쓸 장면 안 프레임 수 (장면 길이 — 마지막 부품은 tail 프레임 전에 놓인다) */
  frames: number;
  seed: number; idPrefix: string;
  /** 모든 부품을 개별로 (그룹 상한 없음 — 시간이 모자라면 뒤쪽을 더 묶는다) */
  fullBuild?: boolean;
  /** 하이라이트 세기 · 카메라 거리 (사람이 고른 값 — 없으면 기본) */
  spotlight?: CasSpotlightLevel; closeCamera?: boolean;
  /** 마지막 구도(완성 모델 와이드)가 보는 방위 · 높이 · 채움 — Reveal 장면의 처음과 같게 (모델 정보가 같으면 이어진다) */
  endView: { yawDeg: number; elevationDeg: number; fill: number };
  /** 이 시간(초)에 맞춰 줄이는 중인가 (목표 길이 — 그룹 수 · 개별 부품 수 · 구도 수를 줄인다). 그냥 자동이면 false */
  compact?: boolean;
  /** 장면 길이를 사람이 정했다 (Target · 손으로 맞춘 길이): 남는 시간을 간격으로 채운다 (Guided만 읽는다) */
  target?: boolean;
  /** 덩어리 붙이기 (Guided — 큰 서브 조립을 옆에서 만들어 붙인다). 없으면 GUIDED_CONFIG.lump.enabled. 속도 상한을 재는 쪽과 검증이 끈다 */
  sideBuild?: boolean;
  /** 화면 비율 (Spread만 읽는다 — 가로 화면이면 펼친 자리를 모델 옆에, 아니면 앞에 둔다). 없으면 세로로 본다 */
  aspect?: MediaAspect;
  /** 시간 배율 (Guided · Spread — 없으면 1): 조립 속도를 느리게(1 미만) 했을 때 템플릿이 1 ÷ 속도를 준다. 간격과 비행이 함께 느려진다 (간격만 벌어져 멈춘 그림이 생기지 않게) */
  timeScale?: number;
  /** 공통 설정 (buildSequence가 spec에 맞게 걸러 모듈에 넘긴다) */
  settings?: SequenceSettings;
  /** settings.targets를 풀어 낸 인스턴스 id (buildSequence가 채운다 — 모듈은 이 목록의 부품만 움직인다). 없으면 모델 전체 */
  targetIds?: readonly string[];
};
export type SeqBeat = { kind: 'feature' | 'burst' | 'run'; ids: string[]; group: number; startFrame: number; durationFrames: number };
export type SeqGroup = { index: number; parts: number; startFrame: number; endFrame: number; composition: number };
/** 회전 박자 (Guided): 부품이 하나도 날지 않는 구간 [frame, frame + durationFrames) — 카메라는 이 안에서만 구도를 바꾼다 (화면으로는 모델을 돌린 것과 같다). 쇼케이스 Build 카메라(S3)가 읽는다 */
export type SeqTurn = { frame: number; durationFrames: number; fromYawDeg: number; toYawDeg: number };
/** 조립 구역 하나 (Guided — 구역이 둘 이상일 때만). box = 구역 부품 상자의 합, [startFrame, endFrame) = 제 차례의 첫 부품 출발 ~ 마지막 부품 도착 (나중에 마무리하는 부품은 넣지 않아 구역끼리 겹치지 않아요) */
export type SeqZone = { index: number; objects: number[]; parts: number; ids: string[]; box: Bounds; startFrame: number; endFrame: number };
export type AssemblySequence = {
  tracks: AnimationTrack[]; shots: CameraShot[]; groups: SeqGroup[]; beats: SeqBeat[]; source: SequenceSource;
  /** 구도(composition) 수 · 따로 나오는 부품(개별 하이라이트) 수 · 개별로 나오는 부품 수 (fullBuild) */
  compositions: number; featureCount: number; individualParts: number;
  /** 마지막 부품이 놓이는 프레임 (장면 로컬 — 거꾸로면 마지막 부품이 떠나는 프레임) */
  lastArrival: number;
  /** 조립할 부품 수 (단계 없는 부품은 처음부터 놓여 있어 세지 않는다) */
  parts: number;
  /** buildSequence가 채운다: 모듈 이름 · 거꾸로 여부 · 걸러 낸 설정 (화면이 "지금 무슨 시퀀스인지" 읽는 곳) · 분해 상태 전체 상자 (Exploded) */
  /** Guided: 회전 박자 구간들 (없으면 빈 목록) · 시간을 아끼지 않은 자연스러운 총 프레임 수 (마지막 부품이 놓이는 프레임 + 끝 멈춤 — 길이 Auto가 읽는다) · 계획이 쓴 숫자 (받침 없이 놓인 부품 수 · 개별 부품 수 · 시간이 모자라 간격을 줄였는가) */
  turns?: SeqTurn[]; zones?: SeqZone[]; naturalFrames?: number; /** 자연 길이에서 면에 더 쓰는 시간을 뺀 값 (guided) */ paceFrames?: number; guided?: { unsupported: number; individual: number; bursts: number; pairs: number; compressed: boolean; supportSource: 'links+boxes' | 'boxes' | 'links' | 'none' };
  /** 덩어리(settings.groups)로 만든 계획일 때만: 쓰인 덩어리와 그 시간 · 사용자 순서가 받침을 어기는 곳 */
  userGroups?: SeqUserGroup[]; groupWarnings?: GroupWarning[];
  /** 이 모델로는 못 만들어 다른 모듈로 대신 만들었다면 그 모듈 이름 (Submodel: 서브모델이 없거나 하나뿐 · 덩어리로 못 나르면 'sequential') */
  fallback?: string;
  kind?: string; reversed?: boolean; settings?: SequenceSettings; explodedBounds?: { min: [number, number, number]; max: [number, number, number] };
};

/** 설정 하나의 범위 · 기본 (화면 슬라이더 · 검증이 읽는다). 숫자는 TBD (media-assembly-sequence-config) */
export type SettingRange = { min: number; max: number; default?: number };
export type SequenceSpec = {
  /** 모듈 이름 (등록 열쇠 · 장면 트랙 이름 접두) */
  kind: string;
  /** 화면 문구 (영어 문장 = 번역 키, i18n media-seq) */
  label: string; description: string;
  /** 이 모듈이 읽는 설정 (나머지는 buildSequence가 버린다) */
  supports: readonly SequenceSettingKey[];
  /** 숫자 설정의 범위 (supports에 든 것만) */
  ranges: Partial<Record<'speed' | 'stagger' | 'distance' | 'rotation' | 'concurrency' | 'snap' | 'angle' | 'elevation' | 'layers', SettingRange>>;
  /** 고를 수 있는 축 · 파동 자리 (없으면 그 설정은 이 모듈에 없다) */
  axisChoices?: readonly NonNullable<SequenceSettings['axis']>[]; originChoices?: readonly NonNullable<SequenceSettings['origin']>[];
  /** 고를 수 있는 시작 위치 · 이동 방향 (없으면 그 설정은 고를 값이 하나뿐) */
  startChoices: readonly NonNullable<SequenceSettings['start']>[];
  directionChoices: readonly AnimationDirection[];
  /** true면 화면의 시퀀스 목록(listSequences)에 나오지 않는다 — 모듈 · 저장된 장면(Scene.sequence.kind)은 그대로 쓸 수 있다 (조립 스타일 UI가 연결되기 전의 새 모듈) */
  hidden?: true;
};
export type SequenceModule = { spec: SequenceSpec; build: (input: SequenceInput) => AssemblySequence };
/** 트랙 없는 빈 결과 (모델이 없거나 조립할 부품이 없을 때) */
export const emptySequence = (source: SequenceSource = 'spatial'): AssemblySequence => ({ tracks: [], shots: [], groups: [], beats: [], source, compositions: 0, featureCount: 0, individualParts: 0, lastArrival: 0, parts: 0 });
