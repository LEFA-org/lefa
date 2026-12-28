// 조립 템플릿의 조립 속도 슬라이더 (설계 4.1 · Z7) — 순수 로직: 길이 방식(Auto · Target · Manual)마다의 뜻 · 저장 자리 · 다시 만들 때 이어 가기
import { describe, expect, it, vi } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { ASM_CONFIG, ASM_PACE, asmSpeedFrom } from '../src/lib/media-assembly-config';
import { ASEQ_RANGES } from '../src/lib/media-assembly-sequence-config';
import { buildProjectFromTemplate, sortedScenes, validateSnapshot, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { lengthCustomMaxSecondsFor } from '../src/lib/media-length-config';
import { asmMaxSpeed, asmSpeedOf } from '../src/lib/media-scene/assembly';
import { asmPaceView, setAsmSpeed } from '../src/lib/media-scene/assembly-speed';
import { buildSequence } from '../src/lib/media-scene/assembly-sequence';
import { setQuickSceneLength } from '../src/lib/media-quick';
import { applyLengthChoice, markManual } from '../src/lib/media-scene/length-mode';
import { addClip, addTrack } from '../src/lib/media-scene/ops';
import { assemblyTracksOf, heroEndView, setSnapshotSceneSequence } from '../src/lib/media-scene/scene-sequence';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { big, car, cube, ginger, grid } from './media-seq-fixtures';

const build = (m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate('assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra } as never).snapshot;
const asmScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!;
const lastArrival = (s: ProjectSnapshot) => Math.max(...assemblyTracksOf(asmScene(s)).map((t) => t.startFrame + t.durationFrames));
const placed = (s: ProjectSnapshot) => new Set(assemblyTracksOf(asmScene(s)).flatMap((t) => t.targetIds)).size;
const set = (s: ProjectSnapshot, v: number, m: ModelInfo) => { const r = setAsmSpeed(s, v, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const style = (s: ProjectSnapshot, variant: string, m: ModelInfo) => previewTemplateSwitchStyled(s, 'assembly', { model: m, hasBuildSteps: true, variant }).snapshot;
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
/** Gingerbread(1461부품)의 빠른 쪽 끝 — 2×는 여기로 줄어든다 */
const TOP = 2;
/** 템플릿 글자의 때가 마지막(엔딩) 장면 안에 있다 */
const textsOnEnding = (s: ProjectSnapshot) => {
  const last = sortedScenes(s.scenes).at(-1)!;
  const clips = s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
  expect(clips.length).toBeGreaterThan(0);
  for (const c of clips) { expect(c.startFrame, c.id).toBeGreaterThanOrEqual(last.startFrame); expect(c.startFrame + c.durationFrames, c.id).toBeLessThanOrEqual(s.durationFrames); }
};

// 조립 장면을 여러 번 만드는 파일이라 CI에서는 기본 5초를 넘어요 (로컬 1~5초).
vi.setConfig({ testTimeout: 30_000 });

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
    const m = ginger(); const s0 = build(m); const slow = set(s0, 0.5, m); const fast = set(s0, TOP, m);
    valid(slow); textsOnEnding(slow);
    expect(slow.durationFrames).toBeLessThanOrEqual(lengthCustomMaxSecondsFor(ASM_SLUG) * slow.fps);
    expect(Math.abs(asmScene(fast).durationFrames - asmScene(s0).durationFrames / TOP)).toBeLessThanOrEqual(1); expect(placed(fast)).toBe(placed(s0));
  });
  it('small models keep every part at the fastest speed and never go under the minimum assembly time', () => {
    for (const m of [car(), cube()]) {
      const s0 = build(m); const fast = set(s0, ASM_PACE.max, m);
      expect(placed(fast)).toBe(placed(s0));
      expect(asmScene(fast).durationFrames).toBeGreaterThanOrEqual(Math.min(asmScene(s0).durationFrames, ASM_CONFIG.pace.minAssemblySeconds * fast.fps) - 1);
    }
  });
});

describe('assembly speed: the fast end is where parts would start to overlap', () => {
  it('the slider stops lower for a big model and never under 1×', () => {
    expect(asmMaxSpeed(car())).toBe(ASM_PACE.max); expect(asmMaxSpeed(cube())).toBe(ASM_PACE.max);
    expect(asmMaxSpeed(ginger())).toBe(TOP); expect(asmMaxSpeed(ginger({ steps: 'none' }))).toBe(TOP);
    // 2026-12-25: 본편 한도가 180 → 360 → 600초가 돼서 5000부품은 1.5×까지 안전하다 (안전 길이 238초, 자연 길이가 한도 594초보다 먼저 걸린다). 1× 밑으로 안 내려가는 것은 더 큰 모델(13000부품 — 안전 길이 619초 > 한도)로 본다
    expect(asmMaxSpeed(big())).toBe(1); // 2026-12-26 흐름: 5000부품은 1×가 이미 안전 길이(예전 1.5×와 같은 길이)
    expect(asmMaxSpeed(null)).toBe(ASM_PACE.max);
    const m = grid(13000); expect(asmMaxSpeed(m)).toBe(1); expect(asmPaceView(build(m), m)).toMatchObject({ value: 1, max: 1 });
  }, 120000);
  it('the view and the plan read the same value when a faster speed was stored', () => {
    const m = ginger(); const top = set(build(m), TOP, m);
    const stored = { ...build(m), scenes: build(m).scenes.map((sc) => (sc.sequence ? { ...sc, sequence: { ...sc.sequence, settings: { speed: 2 } } } : sc)) };
    expect(asmPaceView(stored, m)!.value).toBe(TOP);
    expect(set(build(m), 2, m).scenes).toEqual(top.scenes);
    const rebuilt = style(stored, 'guided', m);
    expect(asmSpeedOf(rebuilt)).toBe(TOP); expect(asmScene(rebuilt).durationFrames).toBe(asmScene(top).durationFrames);
  });
  it('the exploded style keeps the whole range', () => {
    const m = ginger(); const ex = style(build(m), 'exploded', m);
    expect(asmPaceView(ex, m)!.max).toBe(ASM_PACE.max); expect(asmSpeedOf(set(ex, 2, m))).toBe(2);
  });
  it('a Target length shorter than the safe one is kept and only flagged in the editor', () => {
    const m = ginger();
    const at = (seconds: number) => { const r = applyLengthChoice(build(m), { mode: 'target', seconds }, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
    const short = at(45); const long = at(120);
    expect(asmPaceView(short, m)!.overlap).toBe(true); expect(asmPaceView(long, m)!.overlap).toBe(false);
    expect(Math.abs(short.durationFrames - 45 * short.fps)).toBeLessThan(5 * short.fps);
    expect(asmPaceView(build(m), m)!.overlap).toBe(false); expect(asmPaceView(short)!.overlap).toBe(false);
    const c = cube(); const tiny = applyLengthChoice(build(c), { mode: 'target', seconds: 20 }, { model: c, hasBuildSteps: true });
    if (!tiny.ok) throw new Error(tiny.reason); expect(asmPaceView(tiny.snapshot, c)!.overlap).toBe(false);
  });
});

describe('assembly speed: Target sets the speed by itself', () => {
  it('the view is read only and the stored speed does not change the frames', () => {
    const m = ginger(); const fast = set(build(m), TOP, m);
    const t = applyLengthChoice(fast, { mode: 'target', seconds: 40 }, { model: m, hasBuildSteps: true }); if (!t.ok) throw new Error(t.reason);
    expect(asmPaceView(t.snapshot)?.mode).toBe('target'); expect(setAsmSpeed(t.snapshot, 1.5, { model: m }).ok).toBe(false);
    const plain = applyLengthChoice(build(m), { mode: 'target', seconds: 40 }, { model: m, hasBuildSteps: true }); if (!plain.ok) throw new Error(plain.reason);
    expect(t.snapshot.durationFrames).toBe(plain.snapshot.durationFrames);
    expect(asmScene(t.snapshot).animationTracks).toEqual(asmScene(plain.snapshot).animationTracks);
    // Auto로 돌아오면 골라 둔 속도가 다시 걸린다
    const auto = applyLengthChoice(t.snapshot, { mode: 'auto' }, { model: m, hasBuildSteps: true }); if (!auto.ok) throw new Error(auto.reason);
    expect(asmSpeedOf(auto.snapshot)).toBe(TOP); expect(asmScene(auto.snapshot).durationFrames).toBe(asmScene(fast).durationFrames);
  });
});

describe('assembly speed: Manual keeps the scene length and finishes early', () => {
  const m = ginger(); const manual = () => markManual(build(m));
  it('the lowest value is 1× because slower would have no effect', () => {
    const s = manual();
    // 빠른 쪽 끝은 장면 길이 ÷ 안전 길이 — 덩어리를 옮기는 시간만큼 장면이 길어 2×까지 간다 (Auto는 옮기는 시간을 빼고 재서 TOP)
    expect(asmPaceView(s, m)).toMatchObject({ mode: 'manual', value: 1, min: 1, max: ASM_PACE.max });
    expect(set(s, 0.5, m)).toEqual(set(s, 1, m));
    // 그 이유: 시퀀스의 speed는 1 미만이면 장면보다 길게 만들 수 없어 1×와 같다 (assembly-sequence buildSequence)
    const input = { model: m, fps: 30, frames: asmScene(s).durationFrames, seed: 42, idPrefix: 'x', endView: heroEndView(null), target: true };
    expect(buildSequence('guided', { ...input, settings: { speed: 0.5 } }).tracks).toEqual(buildSequence('guided', input).tracks);
  });
  it('faster: the assembly ends sooner, the finished model stays, the lengths stay', () => {
    const s = set(manual(), 1, m);
    const fast = set(s, TOP, m);
    valid(fast); expect(fast.length).toEqual(s.length); expect(fast.durationFrames).toBe(s.durationFrames);
    expect(fast.scenes.map((x) => x.durationFrames)).toEqual(s.scenes.map((x) => x.durationFrames));
    expect(asmScene(fast).sequence?.settings).toEqual({ speed: TOP }); expect(placed(fast)).toBe(placed(s));
    expect(lastArrival(fast)).toBeLessThan(lastArrival(s) * 0.7);
    expect(asmPaceView(fast)!.seconds).toBeLessThan(asmPaceView(s)!.seconds);
    expect(set(fast, 1, m).scenes).toEqual(s.scenes);
  });
  it('rebuilding a manual project (style change) keeps the speed inside the scene', () => {
    const fast = set(manual(), TOP, m);
    const other = style(fast, 'exploded', m);
    expect(asmSpeedOf(other)).toBe(TOP); expect(other.length?.mode).toBe('manual');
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

describe('assembly speed: in Manual the fast end follows the scene length', () => {
  const m = ginger();
  const target = (seconds: number) => { const r = applyLengthChoice(build(m), { mode: 'target', seconds }, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
  it('a scene shorter than the safe length has no room to speed up and is flagged', () => {
    const s = markManual(target(30));
    expect(asmPaceView(s, m)).toMatchObject({ mode: 'manual', value: 1, max: 1, overlap: true });
    expect(asmSpeedOf(set(s, 2, m))).toBe(1);
  });
  it('the fast end is the scene length over the safe length', () => {
    expect(asmPaceView(markManual(build(m)), m)).toMatchObject({ max: ASM_PACE.max, overlap: false });
    // 2026-12-25: 덩어리 붙이기는 기본으로 꺼져 있다 — 어느 빠르기에서도 덩어리 트랙이 없다
    for (const v of [1, 1.5, ASM_PACE.max]) expect(asmScene(set(markManual(build(m)), v, m)).animationTracks.some((t) => t.lump)).toBe(false);
    const mid = markManual(target(100)); // 조립 장면이 안전 길이(약 70초)의 1.25배를 넘고 1.5배에 못 미친다
    expect(asmPaceView(mid, m)).toMatchObject({ max: 1.25, overlap: false });
    expect(asmSpeedOf(set(mid, 2, m))).toBe(1.25);
    expect(asmPaceView(markManual(target(170)), m)!.max).toBe(ASM_PACE.max);
  });
  it('a rebuild of a shortened scene does not keep a speed that no longer fits', () => {
    const fast = set(markManual(build(m)), TOP, m);
    const r = setQuickSceneLength(fast, asmScene(fast).id, 60); if (!r.ok) throw new Error(r.reason);
    expect(asmPaceView(r.snapshot, m)).toMatchObject({ value: 1, max: 1, overlap: true });
    const rebuilt = style(style(r.snapshot, 'exploded', m), 'guided', m);
    expect(asmSpeedOf(style(r.snapshot, 'guided', m))).toBe(1); expect(asmPaceView(rebuilt, m)!.value).toBeLessThanOrEqual(asmPaceView(rebuilt, m)!.max);
  });
});

describe('assembly speed: picking a length chip on a Manual project applies the speed once', () => {
  const m = ginger(); const manual = () => set(markManual(build(m)), TOP, m);
  const pick = (s: ProjectSnapshot, choice: Parameters<typeof applyLengthChoice>[1]) => { const r = applyLengthChoice(s, choice, { model: m, hasBuildSteps: true }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
  const texts = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => [c.text?.binding, c.startFrame, c.durationFrames]));
  it('Manual → Auto', () => {
    const got = pick(manual(), { mode: 'auto' }); const want = set(build(m), TOP, m);
    expect(asmScene(got).durationFrames).toBe(asmScene(want).durationFrames);
    expect(asmScene(got).animationTracks).toEqual(asmScene(want).animationTracks);
    expect(texts(got)).toEqual(texts(want));
  });
  it('Manual → Target', () => {
    const got = pick(manual(), { mode: 'target', seconds: 45 }); const want = pick(set(build(m), TOP, m), { mode: 'target', seconds: 45 });
    expect(asmScene(got).durationFrames).toBe(asmScene(want).durationFrames);
    expect(asmScene(got).animationTracks).toEqual(asmScene(want).animationTracks);
    expect(texts(got)).toEqual(texts(want));
  });
});

describe('assembly speed: a speed-only change in Auto keeps the hand edits', () => {
  const m = ginger(); const base = () => build(m);
  const clips = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips);
  const byBinding = (s: ProjectSnapshot, b: string) => clips(s).filter((c) => c.text?.binding === b);
  /** 조립 장면 안(100초)에 사람이 넣은 자막 */
  const withCaption = (s: ProjectSnapshot, start = 3000) => {
    const t = addTrack(s, 'text'); if (!t.ok) throw new Error(t.reason);
    const like = byBinding(s, 'title')[0]!;
    const r = addClip(t.snapshot, t.trackId!, { ...like, id: 'mine', startFrame: start, durationFrames: 90, outFrame: like.inFrame + 90, fadeInFrames: 6, fadeOutFrames: 6, text: { binding: 'custom', content: 'My note' } });
    if (!r.ok) throw new Error(r.reason); return r.snapshot;
  };
  const mine = (s: ProjectSnapshot) => clips(s).find((c) => c.id === 'mine')!;
  it('an edited template title stays the only title', () => {
    const s0 = base();
    const edited = { ...s0, tracks: s0.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.text?.binding === 'title' ? { ...c, text: { ...c.text, content: 'My own title' } } : c)) })) };
    for (const v of [2, 0.5]) {
      const s = set(edited, v, m); valid(s); textsOnEnding(s);
      expect(byBinding(s, 'title').map((c) => c.text!.content)).toEqual(['My own title']);
      expect(clips(s).length).toBe(clips(edited).length);
    }
  });
  it('a caption added by hand moves with the assembly and comes back', () => {
    const s0 = withCaption(base()); const fast = set(s0, 2, m); valid(fast);
    const a0 = asmScene(s0); const a1 = asmScene(fast);
    expect(Math.abs((mine(fast).startFrame - a1.startFrame) / a1.durationFrames - (3000 - a0.startFrame) / a0.durationFrames)).toBeLessThan(0.002);
    const back = set(fast, 1, m); valid(back);
    expect(Math.abs(mine(back).startFrame - 3000)).toBeLessThanOrEqual(1);
    expect(Math.abs(mine(back).durationFrames - 90)).toBeLessThanOrEqual(1);
    // 슬라이더를 여러 칸 지나 돌아와도 0.1초 안
    let x = s0; for (const v of [1.25, 1.5, 1.75, 2, 1.5, 0.75, 0.5, 1.25, 1]) x = set(x, v, m);
    valid(x); expect(Math.abs(mine(x).startFrame - 3000)).toBeLessThanOrEqual(3); expect(Math.abs(mine(x).durationFrames - 90)).toBeLessThanOrEqual(3);
  });
  it('the volume points of music added by hand stay', () => {
    const s0 = base(); const total = s0.durationFrames;
    const t = addTrack({ ...s0, assets: [...s0.assets, { id: 'song', kind: 'audio' }] }, 'audio'); if (!t.ok) throw new Error(t.reason);
    const keys = [{ frame: 0, gain: 0.2 }, { frame: 1000, gain: 1 }, { frame: total - 100, gain: 0.5 }];
    const r = addClip(t.snapshot, t.trackId!, { ...byBinding(s0, 'title')[0]!, id: 'music', type: 'audio', assetId: 'song', text: null, textStyle: null, box: null, textAnim: undefined, startFrame: 0, durationFrames: total, inFrame: 0, outFrame: total, gainKeys: keys });
    if (!r.ok) throw new Error(r.reason);
    const song = (s: ProjectSnapshot) => clips(s).find((c) => c.id === 'music')!;
    const fast = set(r.snapshot, 2, m);
    expect(song(fast).durationFrames).toBe(fast.durationFrames); expect(song(fast).gainKeys!.map((k) => k.gain)).toEqual([0.2, 1, 0.5]);
    const back = song(set(fast, 1, m));
    expect(back.durationFrames).toBe(total); back.gainKeys!.forEach((k, i) => expect(Math.abs(k.frame - keys[i]!.frame)).toBeLessThanOrEqual(1));
  });
  /** 조립 장면 안에 사람이 넣은 효과음 · 내레이션 (영상 끝까지 가지 않는다) */
  const withSounds = (s: ProjectSnapshot, list: [string, number, number][]) => {
    const t = addTrack({ ...s, assets: [...s.assets, { id: 'snd', kind: 'audio' }] }, 'audio'); if (!t.ok) throw new Error(t.reason);
    return list.reduce((x, [id, start, len]) => {
      const r = addClip(x, t.trackId!, { ...byBinding(s, 'title')[0]!, id, type: 'audio', assetId: 'snd', text: null, textStyle: null, box: null, textAnim: undefined, startFrame: start, durationFrames: len, inFrame: 30, outFrame: 30 + len, gainKeys: [{ frame: 0, gain: 0.2 }, { frame: len, gain: 1 }] });
      if (!r.ok) throw new Error(r.reason); return r.snapshot;
    }, t.snapshot);
  };
  const clipOf = (s: ProjectSnapshot, id: string) => clips(s).find((c) => c.id === id)!;
  /** 조립 장면 안의 자리 (0..1) */
  const at = (s: ProjectSnapshot, id: string) => (clipOf(s, id).startFrame - asmScene(s).startFrame) / asmScene(s).durationFrames;
  it('sound effects and narration keep their length and volume points; only the start moves', () => {
    const s0 = withSounds(base(), [['pop', 600, 24], ['voice', 1000, 900], ['chime', 3000, 60]]);
    for (const v of [2, 0.5]) {
      const s = set(s0, v, m); valid(s);
      for (const id of ['pop', 'voice', 'chime']) {
        const c = clipOf(s, id), was = clipOf(s0, id);
        expect([c.durationFrames, c.inFrame, c.outFrame], `${id} ${v}×`).toEqual([was.durationFrames, was.inFrame, was.outFrame]);
        expect(c.gainKeys, `${id} ${v}×`).toEqual(was.gainKeys);
        expect(Math.abs(at(s, id) - at(s0, id)), `${id} ${v}×`).toBeLessThan(0.002);
      }
      const back = set(s, 1, m);
      for (const id of ['pop', 'voice', 'chime']) { expect(Math.abs(clipOf(back, id).startFrame - clipOf(s0, id).startFrame)).toBeLessThanOrEqual(1); expect(clipOf(back, id).durationFrames).toBe(clipOf(s0, id).durationFrames); }
    }
  });
  it('a caption added by hand is not shown for less time when the video gets shorter', () => {
    const s0 = withCaption(base()); const fast = set(s0, 2, m); valid(fast);
    expect(mine(fast).durationFrames).toBe(90); expect(mine(fast).outFrame - mine(fast).inFrame).toBe(90);
    expect(Math.abs(at(fast, 'mine') - at(s0, 'mine'))).toBeLessThan(0.002);
    expect(mine(set(fast, 1, m)).durationFrames).toBe(90); expect(mine(set(s0, 0.5, m)).durationFrames).toBe(90);
  });
  it('captions that sit close together keep their time without covering each other', () => {
    const one = withCaption(base()); const track = one.tracks.find((t) => t.clips.some((c) => c.id === 'mine'))!;
    const r = addClip(one, track.id, { ...mine(one), id: 'next', startFrame: 3100 }); if (!r.ok) throw new Error(r.reason);
    const fast = set(r.snapshot, 2, m); valid(fast);
    const row = fast.tracks.find((t) => t.id === track.id)!.clips;
    expect(row.map((c) => [c.id, c.durationFrames])).toEqual([['mine', 90], ['next', 90]]);
    expect(row[1]!.startFrame).toBeGreaterThanOrEqual(row[0]!.startFrame + row[0]!.durationFrames);
    expect(fast.tracks.length).toBe(r.snapshot.tracks.length);
  });
  /** 한 줄의 클립이 서로 덮지 않는다 */
  const rowOk = (s: ProjectSnapshot, ids: string[]) => {
    const rows = s.tracks.filter((t) => t.clips.some((c) => ids.includes(c.id)));
    expect(rows.length, 'one row').toBe(1);
    const row = [...rows[0]!.clips].sort((x, y) => x.startFrame - y.startFrame);
    row.forEach((c, i) => { if (i) expect(c.startFrame, `${c.id} covers ${row[i - 1]!.id}`).toBeGreaterThanOrEqual(row[i - 1]!.startFrame + row[i - 1]!.durationFrames); });
  };
  /** 빠르게 한 뒤 1×로 (바로, 또는 여러 칸을 지나) 돌아오면 길이 · 자리 · 볼륨 점이 그대로 */
  const comesBack = (s0: ProjectSnapshot, ids: string[]) => {
    for (const path of [[2, 1], [2, 1.75, 1.5, 1.25, 1], [2, 0.5, 1]]) {
      let x = s0;
      for (const v of path) { x = set(x, v, m); valid(x); rowOk(x, ids); }
      for (const id of ids) {
        const c = clipOf(x, id), was = clipOf(s0, id), label = `${id} ${path.join('→')}`;
        expect(c.durationFrames, label).toBe(was.durationFrames);
        expect(Math.abs(c.startFrame - was.startFrame), label).toBeLessThanOrEqual(1);
        c.gainKeys?.forEach((k, i) => expect(Math.abs(k.frame - was.gainKeys![i]!.frame), label).toBeLessThanOrEqual(2));
      }
    }
  };
  it('narrations that cannot all fit a shorter video get shorter in the same row instead of covering each other, and come back', () => {
    const ids = ['a', 'b', 'c'];
    // 2026-12-25: 면마다 하나씩 놓느라 1× 영상이 길어져서, 빠른 영상에 들어가지 않는 길이를 영상 길이에서 잡는다 (셋이 영상의 90%). 보는 것은 그대로
    const L = Math.round(base().durationFrames * 0.3);
    const s0 = withSounds(base(), [['a', 300, L], ['b', 300 + L, L], ['c', 300 + 2 * L, L]]);
    const fast = set(s0, 2, m); valid(fast); rowOk(fast, ids);
    expect(fast.tracks.length).toBe(s0.tracks.length);
    for (const id of ids) { expect(clipOf(fast, id).durationFrames).toBeGreaterThan(300); expect(Math.abs(at(fast, id) - at(s0, id))).toBeLessThan(0.002); }
    comesBack(s0, ids);
  });
  it('captions that cannot all fit a shorter video are never cut down to nothing, and come back', () => {
    const one = withCaption(base(), 0); const track = one.tracks.find((t) => t.clips.some((c) => c.id === 'mine'))!;
    const long = (s: ProjectSnapshot, id: string, start: number, d: number) => {
      const r = addClip(s, track.id, { ...mine(one), id, startFrame: start, durationFrames: d, outFrame: mine(one).inFrame + d });
      if (!r.ok) throw new Error(r.reason); return r.snapshot;
    };
    const empty = { ...one, tracks: one.tracks.map((t) => (t.id === track.id ? { ...t, clips: [] } : t)) };
    const s0 = long(long(long(empty, 'c1', 0, 1400), 'c2', 1400, 1400), 'c3', 2800, 1300);
    const fast = set(s0, 2, m); valid(fast); rowOk(fast, ['c1', 'c2', 'c3']);
    for (const id of ['c1', 'c2', 'c3']) expect(clipOf(fast, id).durationFrames, id).toBeGreaterThan(300);
    comesBack(s0, ['c1', 'c2', 'c3']);
  });
  it('a place moved by hand after a speed change is the one that stays', () => {
    const s0 = withSounds(base(), [['a', 300, 900], ['b', 1200, 900], ['c', 2100, 900]]);
    let fast = s0; for (const v of [2, 1.5]) fast = set(fast, v, m);
    const to = clipOf(fast, 'c').startFrame + 200;
    const moved = { ...fast, tracks: fast.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'c' ? { ...c, startFrame: to } : c)) })) };
    const back = set(moved, 1, m); valid(back);
    expect(Math.abs((clipOf(back, 'c').startFrame - asmScene(back).startFrame) / asmScene(back).durationFrames - (to - asmScene(moved).startFrame) / asmScene(moved).durationFrames)).toBeLessThan(0.002);
    expect(Math.abs(clipOf(back, 'a').startFrame - 300)).toBeLessThanOrEqual(1);
  });
  it('a length trimmed by hand after a speed change is the one that stays', () => {
    const s0 = withSounds(base(), [['a', 300, 900], ['b', 1200, 900], ['c', 2100, 900]]);
    const fast = set(s0, 2, m);
    const d = clipOf(fast, 'b').durationFrames - 100;
    const trimmed = { ...fast, tracks: fast.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'b' ? { ...c, durationFrames: d, outFrame: c.inFrame + d, gainKeys: undefined } : c)) })) };
    const back = set(trimmed, 1, m); valid(back);
    expect(clipOf(back, 'b').durationFrames).toBe(d);
    expect(clipOf(back, 'a').durationFrames).toBe(900);
  });
  it('a sound near the very end keeps its length and does not turn into background music', () => {
    const s = base(); const s0 = withSounds(s, [['end', s.durationFrames - 100, 90]]);
    const fast = set(s0, 2, m); valid(fast);
    for (const x of [fast, set(fast, 1, m)]) { expect(clipOf(x, 'end').durationFrames).toBe(90); expect(clipOf(x, 'end').startFrame + 90).toBeLessThan(x.durationFrames); }
  });
  it('markers move with the picture and come back', () => {
    const s0: ProjectSnapshot = { ...base(), markers: [{ frame: 3000, name: 'here' }] };
    const fast = set(s0, 2, m); valid(fast); expect(fast.markers![0]!.frame).toBeLessThan(1800);
    expect(Math.abs(set(fast, 1, m).markers![0]!.frame - 3000)).toBeLessThanOrEqual(1);
  });
  it('transitions, light strength and lens strength of each scene stay', () => {
    const s0 = base();
    const edited: ProjectSnapshot = { ...s0, scenes: s0.scenes.map((sc) => ({ ...sc,
      ...(sc.order ? { transition: { type: 'fade' as const, durationFrames: 12 } } : {}),
      environment: { ...sc.environment, lighting: { ...sc.environment.lighting, intensity: 0.4 } },
      lightKeys: sc.lightKeys!.map((k) => ({ ...k, intensity: 0.4 })),
      ...(sc.lens?.dof ? { lens: { ...sc.lens, dof: { ...sc.lens.dof, aperture: 0.9 } } } : {}) })) };
    valid(edited);
    const fast = set(edited, 2, m); valid(fast);
    const plain = set(s0, 2, m);
    sortedScenes(fast.scenes).forEach((sc, i) => {
      const was = sortedScenes(edited.scenes)[i]!;
      expect(sc.transition).toEqual(was.transition); expect(sc.environment).toEqual(was.environment);
      expect(sc.lightKeys!.map((k) => k.intensity)).toEqual(was.lightKeys!.map((k) => k.intensity));
      expect(sc.lightKeys!.at(-1)!.frame).toBe(sc.durationFrames - 1);
      expect(sc.lens?.dof?.aperture).toBe(was.lens?.dof?.aperture);
    });
    // 조립 내용 · 길이는 템플릿을 그 속도로 만든 것과 같다
    expect(asmScene(fast).animationTracks).toEqual(asmScene(plain).animationTracks);
    expect(fast.scenes.map((x) => x.durationFrames)).toEqual(plain.scenes.map((x) => x.durationFrames));
    expect(set(fast, 1, m).scenes).toEqual(edited.scenes);
  });
  it('sequence settings picked in the editor stay', () => {
    const r = setSnapshotSceneSequence(base(), asmScene(base()).id, { kind: 'layer' }, m); if (!r.ok) throw new Error(r.reason);
    const s0 = r.snapshot; const fast = set(s0, 2, m); valid(fast);
    expect(asmScene(fast).sequence?.kind).toBe('layer'); expect(asmScene(fast).sequence?.settings).toEqual({ speed: TOP });
    expect(asmScene(fast).durationFrames).toBeLessThan(asmScene(s0).durationFrames);
    expect(set(fast, 1, m).scenes).toEqual(s0.scenes);
  });
});

describe('assembly speed: kept across rebuilds, strings', () => {
  it('a style change keeps the speed and the template texts move to the new end card', () => {
    const m = ginger(); const fast = set(build(m), 1.5, m);
    const ex = style(fast, 'exploded', m); expect(asmSpeedOf(ex)).toBe(1.5); textsOnEnding(ex);
    const back = style(ex, 'guided', m); expect(asmSpeedOf(back)).toBe(1.5); textsOnEnding(back);
    expect(back.scenes).toEqual(fast.scenes);
  });
  it('after a speed-only change the template texts are still known as template texts', () => {
    const m = ginger(); const texts = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => c.text!.binding)).sort();
    for (const [from, to] of [['guided', 'exploded'], ['exploded', 'guided']] as const) {
      const s0 = style(build(m), from, m);
      for (const v of [0.5, 2]) { const next = style(set(s0, v, m), to, m); expect(texts(next), `${from} ${v}×`).toEqual(texts(s0)); textsOnEnding(next); }
    }
  });
  it('every new string has Korean and Japanese', () => {
    for (const k of ['Assembly speed', 'Slower', 'Faster', 'About {n}s of assembly', 'The target length sets the assembly speed.', 'At this length, parts may overlap as they fly in.', 'Assembly speed: {value}']) {
      expect(CATALOGS.ko[k], `ko ${k}`).toBeTruthy(); expect(CATALOGS.ja[k], `ja ${k}`).toBeTruthy();
    }
  });
});
