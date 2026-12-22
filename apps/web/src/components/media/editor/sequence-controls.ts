// 장면 속성 "Assembly sequence"의 컨트롤 목록 — 레지스트리의 SequenceSpec에서 만든다 (순수). 종류 이름 · 어떤 설정을 보일지(supports) · 범위(ranges) · 선택지는 코드에 박지 않는다:
// 새 모듈이 등록되면 화면이 그대로 따라온다. 글자는 영어 문장(번역 키) 그대로 돌려주고 t()는 화면이 건다.
import { CAS_SPOTLIGHT_LEVELS } from '@api/lib/media-cinematic-assembly-config';
import { MOTION_CURVES, type MotionCurve } from '@api/lib/media-motion-config';
import { SEQUENCE_CHOICE_LABELS, SEQUENCE_SETTING_KEYS, SEQUENCE_SETTING_LABELS, type SequenceSettingKey, type SequenceSettings, type SequenceSpec } from '@api/lib/media-scene/assembly-sequence';
import { SEQ_UI } from '../editor-shell/config';

type NumKey = 'speed' | 'stagger' | 'distance' | 'rotation' | 'concurrency' | 'snap' | 'angle' | 'elevation' | 'layers';
export type SeqChoice = { value: string; label: string };
export type NumControl = { key: NumKey; kind: 'range' | 'number'; label: string; min: number; max: number; step: number; initial: number };
export type SeqControl =
  | NumControl
  | { key: 'start' | 'direction' | 'ease' | 'spotlight' | 'axis' | 'origin'; kind: 'select'; label: string; options: SeqChoice[] }
  | { key: 'reverse' | 'sweep'; kind: 'switch'; label: string }
  | { key: 'targets'; kind: 'targets'; label: string };

const EASE_NAME: Record<Exclude<MotionCurve, 'back-out'>, string> = { linear: 'Linear', 'ease-in': 'Ease in', 'ease-out': 'Ease out', 'ease-in-out': 'Ease in-out', 'expo-out': 'Sharp stop', 'quint-out': 'Long slow stop' };
const SPOT_NAME: Record<string, string> = { off: 'Off', soft: 'Subtle', normal: 'Normal', strong: 'Strong' };
const NUMERIC: readonly SequenceSettingKey[] = ['speed', 'stagger', 'distance', 'rotation', 'concurrency', 'snap', 'angle', 'elevation', 'layers'];

/** 이 시퀀스가 읽는 설정마다 컨트롤 하나 (SEQUENCE_SETTING_KEYS 순서). 고를 값이 하나뿐인 선택(start · direction)은 뺀다 */
export function sequenceControls(spec: SequenceSpec, o: { scoped?: boolean } = {}): SeqControl[] {
  const out: SeqControl[] = [];
  for (const key of SEQUENCE_SETTING_KEYS) {
    if (!spec.supports.includes(key)) continue;
    const label = SEQUENCE_SETTING_LABELS[key];
    if (NUMERIC.includes(key)) {
      const r = spec.ranges[key as NumKey]; if (!r) continue;
      const span = r.max - r.min;
      out.push({ key: key as NumKey, kind: span > SEQ_UI.sliderMaxSpan ? 'number' : 'range', label, min: r.min, max: r.max, step: span <= SEQ_UI.fineMaxSpan ? SEQ_UI.fineStep : SEQ_UI.coarseStep, initial: r.default ?? r.min });
    } else if (key === 'start' || key === 'direction') {
      const list: readonly string[] = key === 'start' ? spec.startChoices : spec.directionChoices;
      if (list.length > (key === 'start' ? 1 : 0)) out.push({ key, kind: 'select', label, options: list.map((v) => ({ value: v, label: SEQUENCE_CHOICE_LABELS[v] ?? v })) });
    } else if (key === 'ease') out.push({ key, kind: 'select', label, options: MOTION_CURVES.filter((c): c is Exclude<MotionCurve, 'back-out'> => c !== 'back-out').map((c) => ({ value: c, label: EASE_NAME[c] })) });
    else if (key === 'spotlight') out.push({ key, kind: 'select', label, options: ['off', ...CAS_SPOTLIGHT_LEVELS].map((v) => ({ value: v, label: SPOT_NAME[v] ?? v })) });
    else if (key === 'axis' || key === 'origin') { const list: readonly string[] = (key === 'axis' ? spec.axisChoices : spec.originChoices) ?? []; if (list.length) out.push({ key, kind: 'select', label, options: list.map((v) => ({ value: v, label: SEQUENCE_CHOICE_LABELS[v] ?? v })) }); }
    else if (key === 'reverse' || key === 'sweep') out.push({ key, kind: 'switch', label });
    else if (key === 'targets' && !o.scoped) out.push({ key, kind: 'targets', label });
  }
  return out;
}

/** 숫자 설정의 읽는 글자 (속도 1.5× · 시간차 · 결합 느낌 60 % · 회전 90° · 그 밖은 숫자) */
export function formatSetting(key: SequenceSettingKey, v: number): string {
  if (key === 'speed') return `${Number(v.toFixed(2))}×`;
  if (key === 'stagger' || key === 'snap') return `${Math.round(v * 100)} %`;
  if (key === 'rotation' || key === 'angle' || key === 'elevation') return `${Math.round(v)}°`;
  if (key === 'concurrency' || key === 'layers') return String(Math.round(v));
  return String(Number(v.toFixed(2)));
}

/** 설정 하나를 바꾸는(undefined = 지우기 → 모듈의 기본) 변화 · 모든 설정을 지우는 변화 — setSnapshotSceneSequence의 change */
export const settingChange = (key: SequenceSettingKey, value: unknown): { settings: SequenceSettings } => ({ settings: { [key]: value } as SequenceSettings });
export const resetAllChange = (): { settings: SequenceSettings } => ({ settings: Object.fromEntries(SEQUENCE_SETTING_KEYS.map((k) => [k, undefined])) as SequenceSettings });
/** 서브모델 대상 키 <-> 번호 */
export const targetKey = (n: number) => `submodel:${n}`;
export const targetNumbers = (targets: readonly string[] | undefined): number[] => (targets ?? []).flatMap((t) => { const m = /^submodel:(\d+)$/.exec(t); return m ? [Number(m[1])] : []; });
