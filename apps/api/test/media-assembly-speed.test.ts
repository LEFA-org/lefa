// 조립 템플릿의 조립 속도 슬라이더 (설계 4.1 · Z7) — 순수 로직: 길이 방식(Auto · Target · Manual)마다의 뜻 · 저장 자리 · 다시 만들 때 이어 가기
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { ASM_CONFIG, ASM_PACE, asmSpeedFrom } from '../src/lib/media-assembly-config';
import { ASEQ_RANGES } from '../src/lib/media-assembly-sequence-config';
import { buildProjectFromTemplate, sortedScenes, validateSnapshot, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { LENGTH_CUSTOM_MAX_SECONDS } from '../src/lib/media-length-config';
import { asmSpeedOf } from '../src/lib/media-scene/assembly';
import { asmPaceView, setAsmSpeed } from '../src/lib/media-scene/assembly-speed';
import { buildSequence } from '../src/lib/media-scene/assembly-sequence';
import { applyLengthChoice, markManual } from '../src/lib/media-scene/length-mode';
import { assemblyTracksOf, heroEndView } from '../src/lib/media-scene/scene-sequence';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { car, cube, ginger } from './media-seq-fixtures';

const build = (m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate('assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra } as never).snapshot;
const asmScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!;
const lastArrival = (s: ProjectSnapshot) => Math.max(...assemblyTracksOf(asmScene(s)).map((t) => t.startFrame + t.durationFrames));
const placed = (s: ProjectSnapshot) => new Set(assemblyTracksOf(asmScene(s)).flatMap((t) => t.targetIds)).size;
const set = (s: ProjectSnapshot, v: number, m: ModelInfo) => { const r = setAsmSpeed(s, v, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const style = (s: ProjectSnapshot, variant: string, m: ModelInfo) => previewTemplateSwitchStyled(s, 'assembly', { model: m, hasBuildSteps: true, variant }).snapshot;
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
/** 템플릿 글자의 때가 마지막(엔딩) 장면 안에 있다 */
const textsOnEnding = (s: ProjectSnapshot) => {
  const last = sortedScenes(s.scenes).at(-1)!;
  const clips = s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
  expect(clips.length).toBeGreaterThan(0);
  for (const c of clips) { expect(c.startFrame, c.id).toBeGreaterThanOrEqual(last.startFrame); expect(c.startFrame + c.durationFrames, c.id).toBeLessThanOrEqual(s.durationFrames); }
};

describe('assembly speed: range and storage', () => {
  it('the slider range is inside the sequence speed range and unknown values are 1×', () => {
    expect(ASM_PACE.min).toBeGreaterThanOrEqual(ASEQ_RANGES.speed.min); expect(ASM_PACE.max).toBeLessThanOrEqual(ASEQ_RANGES.speed.max);
    expect(ASM_CONFIG.pace).toMatchObject(ASM_PACE);
    for (const v of [undefined, null, '2', NaN, Infinity]) expect(asmSpeedFrom(v)).toBe(1);
    expect(asmSpeedFrom(100)).toBe(ASM_PACE.max); expect(asmSpeedFrom(0)).toBe(ASM_PACE.min);
  });
  it('a new project stores no speed; 1× removes it again and gives back the same scenes', () => {
    const m = ginger(); const s0 = build(m);
    expect(asmScene(s0).sequence?.settings).toBeUndefined(); expect(asmSpeedOf(s0)).toBe(1);
    const fast = set(s0, 1.5, m);
    expect(asmScene(fast).sequence?.settings).toEqual({ speed: 1.5 }); expect(asmSpeedOf(fast)).toBe(1.5);
    const back = set(fast, 1, m);
    expect(asmScene(back).sequence?.settings).toBeUndefined();
    expect(back.scenes).toEqual(s0.scenes); expect(back.durationFrames).toBe(s0.durationFrames);
  });
  it('is only for the Assembly template', () => {
    const s = { ...build(cube()), templateSlug: null } as ProjectSnapshot;
    expect(asmPaceView(s)).toBeNull(); expect(setAsmSpeed(s, 2, { model: cube() }).ok).toBe(false); expect(asmSpeedOf(s)).toBe(1);
  });
});

describe('assembly speed: Auto changes the video length (assembly = natural ÷ speed)', () => {
  for (const variant of ['guided', 'exploded'] as const) {
    it(`${variant}: faster is shorter, slower is longer, every part still arrives and the end card follows`, () => {
      const m = cube(); const s0 = style(build(m), variant, m);
      const fast = set(s0, 2, m); const slow = set(s0, 0.5, m);
      for (const s of [fast, slow]) { valid(s); textsOnEnding(s); expect(placed(s)).toBe(placed(s0)); expect(s.templateSlug).toBe('assembly'); expect(s.direction?.motion?.variant).toBe(s0.direction?.motion?.variant); }
      const f0 = asmScene(s0).durationFrames;
      // 조립 = 자연 길이 ÷ 속도. 퍼져서 모이기는 그 엔진의 Reveal 하한(전체의 14%)이 긴 영상에서 조금 가져간다
      if (variant === 'guided') { expect(Math.abs(asmScene(slow).durationFrames - f0 * 2)).toBeLessThanOrEqual(1); expect(Math.abs(asmScene(fast).durationFrames - f0 / 2)).toBeLessThanOrEqual(1); }
      else { expect(asmScene(slow).durationFrames).toBeGreaterThan(f0 * 1.7); expect(asmScene(fast).durationFrames).toBeLessThan(f0 * 0.65); }
      expect(fast.durationFrames).toBeLessThan(s0.durationFrames); expect(slow.durationFrames).toBeGreaterThan(s0.durationFrames);
      expect(asmPaceView(fast)).toMatchObject({ mode: 'auto', value: 2, min: ASM_PACE.min, max: ASM_PACE.max, seconds: Math.round(asmScene(fast).durationFrames / fast.fps) });
      // 느리게 해도 끝에 멈춘 그림이 길게 남지 않는다
      if (variant === 'guided') expect(asmScene(slow).durationFrames - lastArrival(slow)).toBeLessThan(slow.fps * 3);
    });
  }
  it('a long model stops at the video length limit when slowed down, and still gets shorter when sped up', () => {
    const m = ginger(); const s0 = build(m); const slow = set(s0, 0.5, m); const fast = set(s0, 2, m);
    valid(slow); textsOnEnding(slow);
    expect(slow.durationFrames).toBeLessThanOrEqual(LENGTH_CUSTOM_MAX_SECONDS * slow.fps);
    expect(Math.abs(asmScene(fast).durationFrames - asmScene(s0).durationFrames / 2)).toBeLessThanOrEqual(1); expect(placed(fast)).toBe(placed(s0));
  });
  it('small models keep every part at the fastest speed and never go under the minimum assembly time', () => {
    for (const m of [car(), cube()]) {
      const s0 = build(m); const fast = set(s0, ASM_PACE.max, m);
      expect(placed(fast)).toBe(placed(s0));
      expect(asmScene(fast).durationFrames).toBeGreaterThanOrEqual(Math.min(asmScene(s0).durationFrames, ASM_CONFIG.pace.minAssemblySeconds * fast.fps) - 1);
    }
  });
});

describe('assembly speed: Target sets the speed by itself', () => {
  it('the view is read only and the stored speed does not change the frames', () => {
    const m = ginger(); const fast = set(build(m), 2, m);
    const t = applyLengthChoice(fast, { mode: 'target', seconds: 40 }, { model: m, hasBuildSteps: true }); if (!t.ok) throw new Error(t.reason);
    expect(asmPaceView(t.snapshot)?.mode).toBe('target'); expect(setAsmSpeed(t.snapshot, 1.5, { model: m }).ok).toBe(false);
    const plain = applyLengthChoice(build(m), { mode: 'target', seconds: 40 }, { model: m, hasBuildSteps: true }); if (!plain.ok) throw new Error(plain.reason);
    expect(t.snapshot.durationFrames).toBe(plain.snapshot.durationFrames);
    expect(asmScene(t.snapshot).animationTracks).toEqual(asmScene(plain.snapshot).animationTracks);
    // Auto로 돌아오면 골라 둔 속도가 다시 걸린다
    const auto = applyLengthChoice(t.snapshot, { mode: 'auto' }, { model: m, hasBuildSteps: true }); if (!auto.ok) throw new Error(auto.reason);
    expect(asmSpeedOf(auto.snapshot)).toBe(2); expect(asmScene(auto.snapshot).durationFrames).toBe(asmScene(fast).durationFrames);
  });
});

describe('assembly speed: Manual keeps the scene length and finishes early', () => {
  const m = ginger(); const manual = () => markManual(build(m));
  it('the lowest value is 1× because slower would have no effect', () => {
    const s = manual();
    expect(asmPaceView(s)).toMatchObject({ mode: 'manual', value: 1, min: 1, max: ASM_PACE.max });
    expect(set(s, 0.5, m)).toEqual(set(s, 1, m));
    // 그 이유: 시퀀스의 speed는 1 미만이면 장면보다 길게 만들 수 없어 1×와 같다 (assembly-sequence buildSequence)
    const input = { model: m, fps: 30, frames: asmScene(s).durationFrames, seed: 42, idPrefix: 'x', endView: heroEndView(null), target: true };
    expect(buildSequence('guided', { ...input, settings: { speed: 0.5 } }).tracks).toEqual(buildSequence('guided', input).tracks);
  });
  it('faster: the assembly ends sooner, the finished model stays, the lengths stay', () => {
    const s = set(manual(), 1, m);
    const fast = set(s, 2, m);
    valid(fast); expect(fast.length).toEqual(s.length); expect(fast.durationFrames).toBe(s.durationFrames);
    expect(fast.scenes.map((x) => x.durationFrames)).toEqual(s.scenes.map((x) => x.durationFrames));
    expect(asmScene(fast).sequence?.settings).toEqual({ speed: 2 }); expect(placed(fast)).toBe(placed(s));
    expect(lastArrival(fast)).toBeLessThan(lastArrival(s) * 0.7);
    expect(asmPaceView(fast)!.seconds).toBeLessThan(asmPaceView(s)!.seconds);
    expect(set(fast, 1, m).scenes).toEqual(s.scenes);
  });
  it('rebuilding a manual project (style change) keeps the speed inside the scene', () => {
    const fast = set(manual(), 2, m);
    const other = style(fast, 'exploded', m);
    expect(asmSpeedOf(other)).toBe(2); expect(other.length?.mode).toBe('manual');
    const slowest = style(set(manual(), 1, m), 'exploded', m);
    expect(lastArrival(other)).toBeLessThan(lastArrival(slowest));
    expect(asmScene(other).durationFrames).toBe(asmScene(slowest).durationFrames);
  });
  it('turning Manual on drops the Auto speed that the scene length already has', () => {
    const fast = set(build(m), 1.5, m); const s = markManual(fast);
    expect(asmScene(s).sequence?.settings).toBeUndefined(); expect(asmScene(s).animationTracks).toEqual(asmScene(fast).animationTracks);
    expect(asmPaceView(s)?.value).toBe(1);
  });
});

describe('assembly speed: kept across rebuilds, strings', () => {
  it('a style change keeps the speed and the template texts move to the new end card', () => {
    const m = ginger(); const fast = set(build(m), 1.5, m);
    const ex = style(fast, 'exploded', m); expect(asmSpeedOf(ex)).toBe(1.5); textsOnEnding(ex);
    const back = style(ex, 'guided', m); expect(asmSpeedOf(back)).toBe(1.5); textsOnEnding(back);
    expect(back.scenes).toEqual(fast.scenes);
  });
  it('every new string has Korean and Japanese', () => {
    for (const k of ['Assembly speed', 'Slower', 'Faster', 'About {n}s of assembly', 'The target length sets the assembly speed.', 'Assembly speed: {value}']) {
      expect(CATALOGS.ko[k], `ko ${k}`).toBeTruthy(); expect(CATALOGS.ja[k], `ja ${k}`).toBeTruthy();
    }
  });
});
