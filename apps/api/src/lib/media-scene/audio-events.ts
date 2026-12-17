// 이벤트 효과음의 일정 (템플릿 개편 S8): 스냅샷 → "언제 어떤 소리를 낼지"의 목록. 순수 · 결정적 (같은 스냅샷 + 모델 정보 = 같은 목록, seed는 프레임에서만).
// 미리보기와 내보내기가 같은 audioEvents를 받아 같은 합성기(apps/web/src/lib/media/sfx-synth)로 소리를 만든다 — 서버는 소리를 만들지 않는다.
//
// 도착 시각은 evaluate가 정한 ModelState.assembled(놓인 비율)가 오르는 프레임에서 그대로 읽는다 (그래서 모션 엔진이 곡선 · 속도를 바꿔도 따라간다).
// S7의 arrivalFrames(부품 단위 도착 프레임)가 머지되면 아래 arrivals() 한 함수만 바꿔 끼우면 된다.
// 사용자 값은 snapshot.direction.sfx ({ on, volume? } — S1이 저장 · 검증하는 그 자리)다. 없으면 템플릿 defaults.sfx, 그것도 없으면 SFX_CONFIG.defaultOn(꺼짐).
import { SFX_CONFIG, type SfxKind } from '../media-sfx-config';
import { evaluateScene, seededUnit, type EvalContext } from './evaluate';
import { sortedScenes, type ProjectSnapshot, type Scene } from './schema';
import { findTemplate, templateMetaOf } from './templates';
import { transitionChoiceOf } from './transition';

/**
 * 소리 하나. frame = 프로젝트 프레임(스냅샷 fps), timeSec = frame / fps (출력 fps가 달라도 소리는 초로 맞춘다).
 * gain = 설계 세기 × 사용자 음량 (0..1), parts = 이 소리에 묶인 부품 수 (결합음만), durationS = 소리 길이를 정하는 값 (whoosh = 전환 길이)
 */
export type AudioEvent = { frame: number; timeSec: number; kind: SfxKind; gain: number; pan: number; seed: number; parts?: number; durationS?: number };

/** 켬 · 끔과 음량 (0..1): 사람이 고른 direction.sfx → 템플릿 기본 → 설정 기본 */
export function sfxSettingOf(snapshot: ProjectSnapshot): { on: boolean; volume: number } {
  const d = snapshot.direction?.sfx;
  const tpl = snapshot.templateSlug ? templateMetaOf(findTemplate(snapshot.templateSlug)).defaults.sfx : undefined;
  const on = d ? d.on : tpl ?? SFX_CONFIG.defaultOn;
  return { on, volume: Math.min(1, Math.max(0, d?.volume ?? SFX_CONFIG.defaultVolume)) };
}

const KIND_ORDER: Record<SfxKind, number> = { click: 0, impact: 1, whoosh: 2, 'final-click': 3 };
/** 프레임 + 종류만으로 정한 seed (스크럽 · 다시 내보내기에도 같다) */
const seedOf = (frame: number, kind: SfxKind): number => (Math.imul(frame + 1, 2654435761) ^ Math.imul(KIND_ORDER[kind] + 1, 40503)) >>> 0;
const panOf = (seed: number): number => (seededUnit(seed, 'pan') * 2 - 1) * SFX_CONFIG.panMax;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** 조립이 끝나는 프레임 하나 (전체 놓임 비율이 처음 1이 되는 프레임) = 마지막 부품 */
type Arrival = { frame: number; parts: number; last: boolean };

/**
 * 조립 장면마다 놓임 비율(assembled)이 오르는 프레임 — 그 프레임에 놓인 부품 수와 함께 (같은 프레임은 하나). 모델 정보가 없으면 빈 목록.
 * 조립 트랙이 걸친 프레임만 훑고 (evaluateScene 그대로), 비율이 처음 1이 되는 프레임에 last를 붙인다
 */
function arrivals(snapshot: ProjectSnapshot, scene: Scene, ctx: EvalContext): Arrival[] {
  const tracks = scene.animationTracks.filter((a) => a.kind === 'assemble');
  const id = scene.kind === 'model' ? scene.assetRefs[0] : undefined;
  const model = id ? ctx.models?.[id] : undefined;
  if (!tracks.length || !model) return [];
  const total = Math.max(1, model.instances.length);
  const from = Math.max(0, Math.min(...tracks.map((a) => a.startFrame)));
  const to = Math.min(scene.durationFrames - 1, Math.max(...tracks.map((a) => a.startFrame + a.durationFrames)));
  const out: Arrival[] = []; let prev = 0; let done = false;
  for (let f = from; f <= to && !done; f++) {
    const a = evaluateScene(snapshot, scene, f, ctx).model?.assembled;
    if (a == null || a <= prev + 1e-9) continue;
    const last = a >= 1 - 1e-9;
    out.push({ frame: scene.startFrame + f, parts: Math.max(1, Math.round((a - prev) * total)), last });
    prev = a; done = last;
  }
  return out;
}

/** 결합음 세기: 묶인 부품 수에 로그로 (1개 = base, 두 배마다 perDoubling씩) */
export function clickGain(parts: number): number {
  const g = SFX_CONFIG.click.gain;
  return Math.min(g.max, g.base * (1 + g.perDoubling * Math.log2(Math.max(1, parts))));
}

/**
 * 도착을 결합음으로 솎아 낸다: 간격 = max(minGapS, 조립 길이 ÷ maxPerAssembly) 안에 든 도착은 첫 도착의 소리 하나에 묶는다 (부품 수는 합산 → 더 세게).
 * 마지막 부품은 늘 따로 final-click 하나 (묶은 구간이 마지막을 품으면 그 구간은 마지막 앞에서 끊는다)
 */
function clicksOf(list: Arrival[], fps: number): { frame: number; kind: SfxKind; parts: number }[] {
  if (!list.length) return [];
  const span = (list[list.length - 1]!.frame - list[0]!.frame) / fps;
  const gapS = Math.max(SFX_CONFIG.click.minGapS, span / SFX_CONFIG.click.maxPerAssembly);
  const out: { frame: number; kind: SfxKind; parts: number }[] = [];
  let cur: { frame: number; kind: SfxKind; parts: number } | null = null;
  for (const a of list) {
    if (a.last) { out.push({ frame: a.frame, kind: 'final-click', parts: a.parts }); cur = null; continue; }
    if (cur && (a.frame - cur.frame) / fps < gapS) { cur.parts += a.parts; continue; }
    cur = { frame: a.frame, kind: 'click', parts: a.parts }; out.push(cur);
  }
  return out;
}

/** 같은 종류끼리 minGapS보다 가까운 소리는 앞의 것만 (더 센 쪽을 남긴다) */
function spaced(list: AudioEvent[], kind: SfxKind, minGapS: number): AudioEvent[] {
  const out: AudioEvent[] = [];
  for (const e of list.filter((x) => x.kind === kind)) {
    const last = out[out.length - 1];
    if (last && e.timeSec - last.timeSec < minGapS) { if (e.gain > last.gain) out[out.length - 1] = e; continue; }
    out.push(e);
  }
  return out;
}

const ringOf = (e: AudioEvent): number => (e.kind === 'whoosh' ? clamp(e.durationS ?? SFX_CONFIG.ring.whoosh.min, SFX_CONFIG.ring.whoosh.min, SFX_CONFIG.ring.whoosh.max) : SFX_CONFIG.ring[e.kind]);

/** 동시에 울리는 소리가 maxConcurrent를 넘으면 약한 것부터 뺀다 (final-click은 남긴다) */
function limitConcurrent(list: AudioEvent[]): AudioEvent[] {
  const out: AudioEvent[] = [];
  for (const e of list) {
    const alive = out.filter((x) => x.timeSec + ringOf(x) > e.timeSec);
    if (alive.length < SFX_CONFIG.maxConcurrent) { out.push(e); continue; }
    const weakest = alive.filter((x) => x.kind !== 'final-click').sort((a, b) => a.gain - b.gain)[0];
    if (weakest && (weakest.gain < e.gain || e.kind === 'final-click')) { out.splice(out.indexOf(weakest), 1); out.push(e); }
  }
  return out;
}

/**
 * 스냅샷의 효과음 일정 (시간 순). 켜지 않았거나 음량 0이면 빈 목록.
 * - click / final-click: 조립 장면의 부품 도착 (모델 정보 ctx.models가 있어야 한다 — 없으면 조립을 모른다). 마지막 부품은 장면마다 final-click 한 번
 * - whoosh: 이동이 있는 전환(SFX_CONFIG.whoosh.transitions)의 시작, 길이는 전환 길이
 * - impact: flash 전환의 절정 (SFX_CONFIG.impact.transitionKinds)
 * 조립 없는 템플릿은 whoosh · impact만 (없을 수도 있다)
 */
export function audioEvents(snapshot: ProjectSnapshot, ctx: EvalContext = {}): AudioEvent[] {
  const { on, volume } = sfxSettingOf(snapshot);
  if (!on || volume <= 0) return [];
  const fps = snapshot.fps;
  const make = (frame: number, kind: SfxKind, design: number, extra: Partial<AudioEvent> = {}): AudioEvent => {
    const seed = seedOf(frame, kind);
    return { frame, timeSec: frame / fps, kind, gain: Math.min(1, design * volume), pan: panOf(seed), seed, ...extra };
  };
  const raw: AudioEvent[] = [];
  const scenes = sortedScenes(snapshot.scenes);
  scenes.forEach((scene, i) => {
    for (const c of clicksOf(arrivals(snapshot, scene, ctx), fps)) {
      const design = c.kind === 'final-click' ? Math.min(SFX_CONFIG.click.gain.max, clickGain(c.parts) * SFX_CONFIG.click.finalBoost) : clickGain(c.parts);
      raw.push(make(c.frame, c.kind, design, { parts: c.parts }));
    }
    const tr = scene.transition;
    if (i === 0 || tr.type === 'cut' || tr.durationFrames <= 0) return;
    const choice = transitionChoiceOf(tr);
    if ((SFX_CONFIG.whoosh.transitions.kinds as readonly string[]).includes(choice) || (SFX_CONFIG.whoosh.transitions.types as readonly string[]).includes(choice)) {
      raw.push(make(scene.startFrame, 'whoosh', SFX_CONFIG.whoosh.gain, { durationS: tr.durationFrames / fps }));
    }
    if ((SFX_CONFIG.impact.transitionKinds as readonly string[]).includes(choice)) {
      raw.push(make(scene.startFrame + Math.floor(tr.durationFrames / 2), 'impact', SFX_CONFIG.impact.gain));
    }
  });
  raw.sort((a, b) => a.frame - b.frame || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const kept = [...spaced(raw, 'whoosh', SFX_CONFIG.whoosh.minGapS), ...spaced(raw, 'impact', SFX_CONFIG.impact.minGapS), ...raw.filter((e) => e.kind === 'click' || e.kind === 'final-click')]
    .sort((a, b) => a.frame - b.frame || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const out = limitConcurrent(kept);
  if (out.length <= SFX_CONFIG.maxTotal) return out;
  const cut = [...out].sort((a, b) => (a.kind === 'final-click' ? 1 : 0) - (b.kind === 'final-click' ? 1 : 0) || b.gain - a.gain).slice(0, SFX_CONFIG.maxTotal);
  return cut.sort((a, b) => a.frame - b.frame || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

/** 소리 하나가 울리는 길이 (초) — 합성기와 같은 값 */
export const sfxRingSeconds = ringOf;
