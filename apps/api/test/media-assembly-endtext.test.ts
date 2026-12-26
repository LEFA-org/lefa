// 조립 템플릿: 제목 · 만든 사람 같은 글자는 어떤 조작 뒤에도 마지막 장면에서만 나온다 + "설명서처럼"의 Reveal은 조립이 끝난 카메라 자세에서 이어진다 (2026-12-25 주인)
import { describe, expect, it } from 'vitest';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { buildProjectFromTemplate, evaluate, sortedScenes, type ModelInfo, type OpResult, type ProjectSnapshot } from '../src/lib/media-scene';
import { setAsmSpeed } from '../src/lib/media-scene/assembly-speed';
import { applyLengthChoice, markManual, setFullBuild } from '../src/lib/media-scene/length-mode';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { car, cube, ginger } from './media-seq-fixtures';

const build = (slug: string, m: ModelInfo, extra: Record<string, unknown> = {}, aspect: '9:16' | '16:9' = '9:16'): ProjectSnapshot =>
  buildProjectFromTemplate(slug as never, { aspect, hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra } as never).snapshot;
const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
/** 글자가 마지막 장면 밖에서 시작하는 것 (비어 있어야 한다) */
const early = (s: ProjectSnapshot) => { const last = sortedScenes(s.scenes).at(-1)!; return textClips(s).filter((c) => c.startFrame < last.startFrame).map((c) => ({ id: c.id, start: c.startFrame, lastStart: last.startFrame })); };
const take = (r: OpResult): ProjectSnapshot => { expect(r.ok).toBe(true); return (r as { snapshot: ProjectSnapshot }).snapshot; };
const switched = (s: ProjectSnapshot, m: ModelInfo, extra: Record<string, unknown> = {}) => previewTemplateSwitchStyled(s, ASM_SLUG as never, { model: m, hasBuildSteps: true, ...extra }).snapshot;

describe.each([['cube', cube], ['car', car], ['ginger', () => ginger()]] as const)('assembly end text (%s)', (_name, mk) => {
  it('stays on the last scene after speed · length · Full Build · style changes and after switching from Model Tour', () => {
    const m = mk(); const ctx = { model: m, hasBuildSteps: true };
    const base = build(ASM_SLUG, m); expect(textClips(base).length).toBeGreaterThan(0); expect(early(base)).toEqual([]);
    const seen: Record<string, ProjectSnapshot> = { base };
    for (const sp of [0.5, 0.75, 1.5, 2]) seen[`speed ${sp}`] = take(setAsmSpeed(base, sp, ctx));
    // 목표 길이 → 자동으로 되돌리기가 글자를 옛 시간에 남겼다 (옛 모습을 지금 길이 설정 없이 만들어 템플릿 글자를 알아보지 못했다)
    const t30 = take(applyLengthChoice(base, { mode: 'target', seconds: 30 }, ctx)); seen['target 30'] = t30;
    seen['target 30 → auto'] = take(applyLengthChoice(t30, { mode: 'auto' }, ctx));
    seen['target 30 → target 45'] = take(applyLengthChoice(t30, { mode: 'target', seconds: 45 }, ctx));
    seen['target 30 → target 15'] = take(applyLengthChoice(t30, { mode: 'target', seconds: 15 }, ctx));
    seen['speed 2 → target 30'] = take(applyLengthChoice(take(setAsmSpeed(base, 2, ctx)), { mode: 'target', seconds: 30 }, ctx));
    // Full Build 토글은 옛 장면(Full Build 전)의 글자를 알아봐야 한다
    const full = take(setFullBuild(base, true, ctx)); seen['full build'] = full; seen['full build → speed'] = take(setAsmSpeed(full, 0.75, ctx)); seen['target 30 → full build'] = take(setFullBuild(t30, true, ctx));
    seen['full build → off'] = take(setFullBuild(full, false, ctx));
    seen['spread'] = switched(base, m, { variant: 'exploded' }); seen['spread → guided'] = switched(seen['spread']!, m, { variant: 'guided' });
    seen['target 30 → spread'] = switched(t30, m, { variant: 'exploded' });
    const manual = markManual(base); seen['manual'] = manual; seen['manual → spread'] = switched(manual, m, { variant: 'exploded' }); seen['manual → auto'] = take(applyLengthChoice(manual, { mode: 'auto' }, ctx));
    seen['tour → assembly'] = switched(build('hero-reveal', m), m); seen['tour → spread'] = switched(build('hero-reveal', m), m, { variant: 'exploded' });
    for (const [what, s] of Object.entries(seen)) expect(early(s), `${_name}: ${what}`).toEqual([]);
  }, 120_000);
});

describe('assembly end text: texts left in the middle of the assembly go back to the end', () => {
  it('after a speed change and after a style change', () => {
    const m = cube(); const base = build(ASM_SLUG, m); const [, asm] = sortedScenes(base.scenes);
    // 옛 시간에 남은 글자를 흉내 낸다: 조립 장면 가운데로
    const stuck: ProjectSnapshot = { ...base, tracks: base.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, startFrame: asm!.startFrame + 30, durationFrames: 40, outFrame: c.inFrame + 40, fadeInFrames: 0, fadeOutFrames: 0 })) })) };
    expect(early(stuck).length).toBeGreaterThan(0);
    for (const s of [take(setAsmSpeed(stuck, 1.5, { model: m, hasBuildSteps: true })), switched(stuck, m, { variant: 'exploded' }), switched(stuck, m)]) {
      expect(early(s)).toEqual([]);
      const end = sortedScenes(s.scenes).at(-1)!; for (const c of textClips(s)) expect(c.startFrame + c.durationFrames).toBe(end.startFrame + end.durationFrames);
      expect(textClips(s).map((c) => c.text!.binding).sort()).toEqual(textClips(base).map((c) => c.text!.binding).sort());
    }
  }, 60_000);
});

describe('assembly guided: Reveal continues from the end pose of the assembly', () => {
  for (const aspect of ['9:16', '16:9'] as const) for (const [name, mk] of [['cube', cube], ['car', car]] as const) it(`${name} ${aspect}: same camera on the last assembly frame and the first Reveal frame, then settles, then keeps drifting slowly`, () => {
    const m = mk(); const s = build(ASM_SLUG, m, {}, aspect); const r = sortedScenes(s.scenes)[2]!;
    const cam = (f: number) => (evaluate(s, f, { models: { m } }) as unknown as { camera: { position: number[]; target: number[]; lens?: unknown } }).camera;
    const a = cam(r.startFrame - 1); const b = cam(r.startFrame); const dist = (p: number[], q: number[]) => Math.hypot(...p.map((v, i) => v - q[i]!));
    expect(dist(a.position, b.position)).toBeLessThan(1e-6); expect(dist(a.target, b.target)).toBeLessThan(1e-6);
    expect(b.lens, 'no focus blur at the end').toBeUndefined();
    // 마지막 한 걸음은 아주 느리다: 끝 30프레임 동안 카메라가 움직이되(굳지 않는다) 부드럽게
    const e1 = cam(s.durationFrames - 31); const e2 = cam(s.durationFrames - 1);
    const moved = dist(e1.position, e2.position); expect(moved).toBeGreaterThan(1e-3); expect(moved / dist(e2.position, e2.target)).toBeLessThan(0.2);
    // 마지막 장면에서 글자가 보이는 동안 카메라가 튀지 않는다 (프레임 사이 이동이 거리의 몇 %를 넘지 않는다)
    let worst = 0; let prev = cam(r.startFrame);
    for (let f = r.startFrame + 1; f < s.durationFrames; f++) { const c = cam(f); worst = Math.max(worst, dist(prev.position, c.position) / dist(c.position, c.target)); prev = c; }
    expect(worst).toBeLessThan(0.02);
  }, 60_000);
  it('spread (the other style) keeps its own Reveal', () => {
    const m = cube(); const s = build(ASM_SLUG, m, { variant: 'exploded' }); const r = sortedScenes(s.scenes)[2]!;
    expect(r.cameraTrack.options.shots).toBeUndefined(); expect(r.lens?.dof).toBeTruthy();
  });
});
