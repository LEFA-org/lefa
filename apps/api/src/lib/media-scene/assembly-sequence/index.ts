// 조립 시퀀스 모듈 레지스트리 — 재사용 가능한 독립 모듈. 템플릿 · 편집기는 buildSequence(kind, input)만 부른다.
//
// 새 모듈 추가: (1) <이름>.ts에 (input: SequenceInput) => AssemblySequence 순수 함수를 쓴다 (2) 아래 SEQUENCE_MODULES에 { spec, build } 한 줄 (3) spec.supports에 읽는 설정만 적는다 (4) i18n media-seq에 label · description.
// 모듈은 설정(SequenceSettings)을 읽되 설정이 없으면 기본 동작이다. 공통으로 buildSequence가 하는 일: 설정 거르기(sanitizeSettings) · 적용 대상(targets) 풀기 · 속도(speed)로 시간 줄이기 · 거꾸로(reverse). 그 밖은 모듈이 한다.
// 화면은 listSequences()로 종류 · 라벨 · 설정 범위를 읽는다.
import { ASEQ_CONFIG as C, ASEQ_FLOAT_RANGES as FR, ASEQ_RANGES as R } from '../../media-assembly-sequence-config';
import { resolveTargets, type ModelInfo } from '../evaluate';
import { directionalPlan } from './directional';
import { explodedPlan } from './exploded';
import { floatingPlan } from './floating';
import { guidedPlan } from './guided';
import { layerPlan } from './layer';
import { reverseSequence } from './reverse';
import { sanitizeSettings, withTrackSettings } from './settings';
import { sequentialPlan } from './sequential';
import { spreadPlan } from './spread';
import { submodelPlan } from './submodel';
import { wavePlan } from './wave';
import type { AssemblySequence, SequenceInput, SequenceModule, SequenceSettings, SequenceSpec } from './types';

export type { AssemblyGroup, AssemblyGroupView, AssemblySequence, GroupWarning, SeqBeat, SeqGroup, SeqTurn, SeqUserGroup, SequenceInput, SequenceModule, SequenceSettings, SequenceSettingKey, SequenceSource, SequenceSpec, SettingRange } from './types';
export { groupSpeedFrom, groupViewFrom, groupWarnings, mergeGroups, moveGroup, moveParts, planGroups, recommendGroups, sanitizeGroups, splitGroup, updateGroup, type GroupPlan, type PlannedGroup } from './groups';
export { SEQUENCE_SETTING_KEYS, emptySequence } from './types';
export { explodeLayout, explodeOffsetAt, type ExplodeLayout } from './explode-layout';
export { reverseSequence, reverseShots } from './reverse';
export { sanitizeSettings, snapCurve } from './settings';
export { explodedPlan, explodeModeOf, explodeStartOf } from './exploded';
export { floatingPlan } from './floating';
export { guidedPlan, guidedNaturalFrames, guidedPaceFrames } from './guided';
export { spreadPlan, spreadNaturalFrames, spreadBags } from './spread';
export { tableLayout, tablePath, tableVia, tableSideOf, type TableLayout, type TableSpec } from './table-layout';
export { guidedOrder, supportGraph } from './guided-order';
export { insertAxes, studAxis, seatRemaining } from './seat';
export { submodelPlan } from './submodel';
export { sequentialPlan, orderParts } from './sequential';
export { directionalPlan, directionalDir } from './directional';
export { layerPlan, layerCount } from './layer';
export { wavePlan, waveOrigin, ringCount } from './wave';

/** 설정 이름표 · 선택지 이름표 (영어 문장이 번역 키 — apps/web/src/i18n/{ko,ja}/media-seq.ts). UI를 만드는 쪽이 t()에 그대로 넘긴다 */
export const SEQUENCE_SETTING_LABELS: Readonly<Record<keyof SequenceSettings, string>> = {
  speed: 'Assembly speed', stagger: 'Part-to-part delay', start: 'Starting layout', distance: 'Spread distance', direction: 'Approach direction', rotation: 'Part spin',
  concurrency: 'Parts moving at once', ease: 'Motion curve', snap: 'Snap feel', spotlight: 'Highlight on parts', reverse: 'Play in reverse', targets: 'Parts to include',
  sweep: 'Sweep along the direction', angle: 'Custom direction angle', elevation: 'Custom direction height', axis: 'Layer axis', layers: 'Number of layers', origin: 'Wave starting point', groups: 'Build groups',
};
export const SEQUENCE_CHOICE_LABELS: Readonly<Record<string, string>> = {
  'in-place-offset': 'Appear near the spot', explode: 'Exploded layout',
  above: 'Drop in from above', below: 'Rise from below', left: 'Slide in from the left', right: 'Slide in from the right', front: 'Come in from the front', back: 'Come in from behind', outward: 'Fly in from the sides',
  x: 'Left to right', y: 'Bottom to top', z: 'Front to back',
  'base-center': 'Base center', 'top-center': 'Top center', center: 'Middle of the model', 'front-corner': 'Front corner', 'back-corner': 'Back corner',
};

const COMMON = { speed: { min: R.speed.min, max: R.speed.max, default: R.speed.default }, rotation: { min: R.rotation.min, max: R.rotation.max, default: 0 }, concurrency: { min: R.concurrency.min, max: R.concurrency.max }, snap: { min: R.snap.min, max: R.snap.max } } as const;
const SEQUENTIAL_SPEC: SequenceSpec = {
  kind: 'sequential', label: 'Sequential', description: 'Parts appear one by one, or in small bursts, and snap into place.',
  supports: ['speed', 'start', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets'],
  ranges: { ...COMMON, distance: { min: 0.02, max: 1, default: 0.16 } },
  startChoices: ['in-place-offset'], directionChoices: ['above', 'below', 'left', 'right', 'front', 'back', 'outward'],
};
const FLOATING_SPEC: SequenceSpec = {
  kind: 'floating', label: 'Floating', description: 'Parts drift calmly in the air above the model, then glide together and settle into place.',
  supports: ['speed', 'stagger', 'start', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets'],
  ranges: { ...COMMON, rotation: { min: R.rotation.min, max: FR.tiltDeg.max, default: C.float.tiltDeg }, stagger: { min: R.stagger.min, max: R.stagger.max, default: C.float.timing.partStagger }, distance: { min: R.distance.min, max: R.distance.max, default: 1 } },
  startChoices: ['explode'], directionChoices: ['above', 'outward'],
};
const SUBMODEL_SPEC: SequenceSpec = {
  kind: 'submodel', label: 'Submodel', description: 'Each submodel is built on its own, then the finished pieces join the main body.',
  supports: ['speed', 'stagger', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets'],
  ranges: { ...COMMON, stagger: { min: R.stagger.min, max: R.stagger.max, default: C.submodel.timing.partStagger }, distance: { min: 0.02, max: 1, default: 0.16 } },
  startChoices: ['in-place-offset'], directionChoices: ['above', 'below', 'left', 'right', 'front', 'back', 'outward'],
};
const EXPLODED_SPEC: SequenceSpec = {
  kind: 'exploded', label: 'Exploded', description: 'Parts hover in a tidy exploded layout, then gather into place group by group.',
  supports: ['speed', 'stagger', 'start', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets'],
  ranges: { ...COMMON, stagger: { min: R.stagger.min, max: R.stagger.max }, distance: { min: R.distance.min, max: R.distance.max, default: 1 } },
  startChoices: ['explode'], directionChoices: ['above', 'outward'],
};

/** Sequential: 설정이 없으면 sequentialPlan 그대로 (비트 단위로 같다). 설정은 트랙에 걸리는 것만 읽는다 (회전 · 동시 부품 수 · 곡선 · 방향 · 거리 · 하이라이트) */
function buildSequential(o: SequenceInput): AssemblySequence {
  const S = o.settings ?? {}; const tset = o.targetIds ? new Set(o.targetIds) : null;
  const model: ModelInfo = tset ? { ...o.model, instances: o.model.instances.filter((i) => tset.has(i.id)) } : o.model;
  const spotlight = S.spotlight === 'off' ? undefined : S.spotlight ?? o.spotlight;
  const seq = sequentialPlan({ ...o, model, ...(spotlight ? { spotlight } : {}) });
  if (!Object.keys(S).length && !tset) return seq;
  const tracks = seq.tracks.map((t) => {
    const { spotlight, ...rest } = withTrackSettings(t, S);
    return { ...rest, ...(S.direction ? { direction: S.direction } : {}), ...(S.distance !== undefined ? { distanceFit: S.distance } : {}), ...(spotlight && S.spotlight !== 'off' ? { spotlight } : {}) };
  });
  return { ...seq, tracks };
}

const DIRECTIONAL_SPEC: SequenceSpec = {
  kind: 'directional', label: 'Directional', description: 'Parts arrive from one direction and join in place.',
  supports: ['speed', 'stagger', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets', 'sweep', 'angle', 'elevation'],
  ranges: { ...COMMON, stagger: { min: R.stagger.min, max: R.stagger.max }, distance: { min: 0.02, max: 1, default: 0.12 }, angle: { ...R.angle }, elevation: { ...R.elevation } },
  startChoices: [], directionChoices: ['above', 'below', 'left', 'right', 'front', 'back'],
};
const LAYER_SPEC: SequenceSpec = {
  kind: 'layer', label: 'Layer', description: 'The model is built layer by layer, each layer a quick burst with a short pause between.',
  supports: ['speed', 'stagger', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets', 'axis', 'layers'],
  ranges: { ...COMMON, stagger: { min: R.stagger.min, max: R.stagger.max }, distance: { min: 0.02, max: 1, default: 0.2 }, layers: { ...R.layers } },
  startChoices: [], directionChoices: ['above', 'below', 'left', 'right', 'front', 'back'], axisChoices: ['y', 'x', 'z'],
};
const WAVE_SPEC: SequenceSpec = {
  kind: 'wave', label: 'Wave', description: 'Parts assemble in a ripple that spreads outward from one point.',
  supports: ['speed', 'stagger', 'distance', 'direction', 'rotation', 'concurrency', 'ease', 'snap', 'spotlight', 'reverse', 'targets', 'origin'],
  ranges: { ...COMMON, stagger: { min: R.stagger.min, max: R.stagger.max }, distance: { min: 0.02, max: 1, default: 0.2 } },
  startChoices: [], directionChoices: ['above', 'below', 'left', 'right', 'front', 'back'], originChoices: ['base-center', 'top-center', 'center', 'front-corner', 'back-corner'],
};

const GUIDED_SPEC: SequenceSpec = {
  kind: 'guided', label: 'By the manual', description: 'Parts go in the way a person builds from the instructions: one at a time along their own axis, then pressed in.',
  supports: ['speed', 'rotation', 'spotlight', 'groups'],
  ranges: { speed: COMMON.speed, rotation: { min: R.rotation.min, max: 45, default: 18 } },
  startChoices: [], directionChoices: [], hidden: true, // 조립 재설계가 켜진 조립 화면에서만 선택 상자에 나온다 (listSequences({ guided: true }) — scene-sequence의 sequenceChoices)
};

const SPREAD_SPEC: SequenceSpec = {
  kind: 'spread', label: 'Spread and gather', description: 'Every part is laid out on the floor, then built up beside it.',
  supports: ['speed', 'groups'], ranges: { speed: COMMON.speed },
  startChoices: [], directionChoices: [], hidden: true, // "조립" 템플릿의 스타일(퍼져서 모이기)이 고른다 — 선택 상자에는 나오지 않는다
};

export const SEQUENCE_MODULES: Readonly<Record<string, SequenceModule>> = {
  sequential: { spec: SEQUENTIAL_SPEC, build: buildSequential },
  exploded: { spec: EXPLODED_SPEC, build: explodedPlan },
  directional: { spec: DIRECTIONAL_SPEC, build: directionalPlan },
  layer: { spec: LAYER_SPEC, build: layerPlan },
  wave: { spec: WAVE_SPEC, build: wavePlan },
  floating: { spec: FLOATING_SPEC, build: floatingPlan },
  submodel: { spec: SUBMODEL_SPEC, build: (o) => submodelPlan(o, buildSequential) },
  guided: { spec: GUIDED_SPEC, build: guidedPlan },
  spread: { spec: SPREAD_SPEC, build: spreadPlan },
};
export type SequenceKind = 'sequential' | 'exploded' | 'directional' | 'layer' | 'wave' | 'floating' | 'submodel' | 'guided' | 'spread';
export const SEQUENCE_KINDS = Object.keys(SEQUENCE_MODULES) as SequenceKind[];
export const isSequenceKind = (k: unknown): k is SequenceKind => typeof k === 'string' && Object.prototype.hasOwnProperty.call(SEQUENCE_MODULES, k);
/** 화면용: 등록된 모듈의 종류 · 라벨 · 읽는 설정 · 범위 (등록 순서). hidden 모듈은 빠진다 — guided를 켜면 guided만 더 넣는다 */
export const listSequences = (o: { guided?: boolean } = {}): SequenceSpec[] => SEQUENCE_KINDS.map((k) => SEQUENCE_MODULES[k]!.spec).filter((x) => !x.hidden || (o.guided === true && x.kind === 'guided'));
export const sequenceSpec = (kind: string): SequenceSpec | null => (isSequenceKind(kind) ? SEQUENCE_MODULES[kind]!.spec : null);

/**
 * 시퀀스를 만든다. settings가 없으면 모듈의 기본 동작 (Sequential은 sequentialPlan과 비트 단위로 같다).
 *   speed > 1: 모듈을 frames / speed 길이로 만들고 남는 시간은 마지막 모습을 붙잡는다 · reverse: 그 결과를 시간 거울로 (한 장면 안에서 완성 → 분해)
 */
export function buildSequence(kind: SequenceKind, input: SequenceInput): AssemblySequence {
  if (!isSequenceKind(kind)) throw new Error(`unknown assembly sequence: ${String(kind)}`); // 'constructor' · '__proto__' 같은 이름도 모듈이 아니다
  const mod = SEQUENCE_MODULES[kind]!;
  const S: SequenceSettings = sanitizeSettings(input.settings, mod.spec);
  const targetIds = S.targets ? resolveTargets(input.model, S.targets).map((i) => i.id) : undefined;
  const inner = S.speed !== undefined && S.speed !== 1 ? Math.max(6, Math.round(input.frames / S.speed)) : input.frames;
  const { settings: _in, ...rest } = input; void _in;
  const seq = mod.build({ ...rest, frames: Math.min(inner, input.frames), ...(Object.keys(S).length ? { settings: S } : {}), ...(targetIds ? { targetIds } : {}) });
  const out: AssemblySequence = S.reverse ? reverseSequence(seq, input.frames) : seq;
  return { ...out, kind, settings: S };
}
