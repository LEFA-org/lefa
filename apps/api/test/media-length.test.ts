// 영상 길이 Auto · Target · Manual (DB 없이): 한도 한 곳 · 새 프로젝트 길이 선택 없음 · snapshot.length 검증 · 목표 길이 맞춤(setLength) · 칩 적용 · 내보내기 안내
import { describe, expect, it } from 'vitest';
import { EXPORT_LIMITS, fillCopy, runExportChecks, type CheckItem, type ExportCapability, type ExportCheckInput } from '../src/lib/media-export';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { LENGTH_CONFIG, LENGTH_CUSTOM_MAX_SECONDS, MAX_TOTAL_SECONDS_ANY, lengthCustomMaxSecondsFor, maxTotalSecondsFor } from '../src/lib/media-length-config';
import { exportMaxSecondsFor } from '../src/lib/media-export';
import { STILL_SECONDS, cleanCreate, startLengthS } from '../src/lib/media-project-config';
import { initialSnapshot } from '../src/lib/media-project-save';
import { addQuickScene, duplicateQuickScene, removeQuickScene, setQuickSceneLength, lengthSeconds, setLength } from '../src/lib/media-quick';
import { MEDIA_TEMPLATES, SCENE_LIMITS, buildProjectFromTemplate, isPhotoTemplate, setSceneDuration, sortedScenes, validateSnapshot, type MediaTemplateSlug, type ProjectSnapshot } from '../src/lib/media-scene';
import { applyLengthChoice, clampTargetSeconds, hasAssembly, hasFullBuild, lengthOf, markManual, setFullBuild } from '../src/lib/media-scene/length-mode';
import { outroMaxBodySeconds } from '../src/lib/media-scene/outro';

const MODEL = '00000000-0000-4000-8000-000000000001';
const build = (slug: string, o: Record<string, unknown> = {}) => buildProjectFromTemplate(slug as MediaTemplateSlug, { aspect: '9:16', hasModel: true, modelAssetId: MODEL, hasBuildSteps: true, title: 'Elephant', creator: 'Mira', partCount: 61, ...o }).snapshot;
const secs = (s: ProjectSnapshot) => s.durationFrames / s.fps;
const sum = (s: ProjectSnapshot) => s.scenes.reduce((n, x) => n + x.durationFrames, 0);
const base = { source: 'work', workId: MODEL, aspect: '9:16', title: 'Reel' };

describe('length limit lives in one place', () => {
  it('scene limit, export limit and the ending-card body limit all come from LENGTH_CONFIG (180 s, TBD)', () => {
    expect(LENGTH_CONFIG.maxTotalSeconds).toBe(180);
    expect(SCENE_LIMITS.maxTotalSeconds).toBe(LENGTH_CONFIG.maxTotalSeconds);
    expect(EXPORT_LIMITS.maxSeconds).toBe(LENGTH_CONFIG.maxTotalSeconds);
    expect(outroMaxBodySeconds(30)).toBe(LENGTH_CONFIG.maxTotalSeconds - LENGTH_CONFIG.outroSeconds);
    expect(LENGTH_CUSTOM_MAX_SECONDS).toBe(177);
    expect(LENGTH_CONFIG.customMinSeconds).toBe(SCENE_LIMITS.minTotalSeconds);
  });
  it('validation, clamp and export check use the same number', () => {
    const s = build('cinematic-reveal');
    const longer = (sec: number): ProjectSnapshot => { const last = sortedScenes(s.scenes).at(-1)!; return { ...s, durationFrames: Math.round(sec * s.fps), scenes: s.scenes.map((x) => (x.id === last.id ? { ...x, durationFrames: Math.round(sec * s.fps) - last.startFrame } : x)) }; };
    const tooLong = (x: ProjectSnapshot) => { const v = validateSnapshot(x); return !v.ok && v.issues.some((i) => i.code === 'total-too-long'); };
    expect(tooLong(longer(180))).toBe(false);
    expect(tooLong(longer(181))).toBe(true);
    expect(setSceneDuration(longer(170), sortedScenes(s.scenes)[0]!.id, 40 * s.fps).ok).toBe(false); // 전체가 한도를 넘는 길이
    expect(clampTargetSeconds(500)).toBe(177); expect(clampTargetSeconds(1)).toBe(3);
    const input = (sec: number): ExportCheckInput => ({ aspect: '9:16', durationFrames: sec * 30, fps: 30, requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [], text: [], model: null, audio: { present: false, rightsConfirmed: false }, capability: { mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] } as ExportCapability });
    expect(runExportChecks(input(180)).items.filter((x) => x.check === 'length')).toEqual([]);
    expect(runExportChecks(input(181)).items.find((x) => x.check === 'length')).toMatchObject({ state: 'error' });
  });
});

describe('the assembly template has its own, longer body limit (600 s, TBD); every other template stays at 180', () => {
  it('the limit follows the template slug everywhere it is read', () => {
    expect(maxTotalSecondsFor(ASM_SLUG)).toBe(600); expect(maxTotalSecondsFor('hero-reveal')).toBe(180); expect(maxTotalSecondsFor(undefined)).toBe(180);
    expect(lengthCustomMaxSecondsFor(ASM_SLUG)).toBe(597); expect(lengthCustomMaxSecondsFor('cinematic-reveal')).toBe(177);
    expect(exportMaxSecondsFor(ASM_SLUG)).toBe(600); expect(exportMaxSecondsFor('hero-reveal')).toBe(180); expect(exportMaxSecondsFor(null)).toBe(180);
    expect(MAX_TOTAL_SECONDS_ANY).toBe(600);
    expect(clampTargetSeconds(900, ASM_SLUG)).toBe(597); expect(clampTargetSeconds(900)).toBe(177); expect(clampTargetSeconds(900, 'hero-reveal')).toBe(177);
    expect(outroMaxBodySeconds(30, ASM_SLUG)).toBe(600 - LENGTH_CONFIG.outroSeconds); expect(outroMaxBodySeconds(30)).toBe(180 - LENGTH_CONFIG.outroSeconds);
  });
  it('validation: an assembly project may run to 600 s, another template is refused past 180 s', () => {
    const s = build('cinematic-reveal');
    const longer = (slug: string, sec: number): ProjectSnapshot => { const last = sortedScenes(s.scenes).at(-1)!; return { ...s, templateSlug: slug as MediaTemplateSlug, durationFrames: Math.round(sec * s.fps), scenes: s.scenes.map((x) => (x.id === last.id ? { ...x, durationFrames: Math.round(sec * s.fps) - last.startFrame } : x)) }; };
    const tooLong = (x: ProjectSnapshot) => { const v = validateSnapshot(x); return !v.ok && v.issues.some((i) => i.code === 'total-too-long'); };
    expect(tooLong(longer(ASM_SLUG, 600))).toBe(false); expect(tooLong(longer(ASM_SLUG, 601))).toBe(true);
    expect(tooLong(longer('cinematic-reveal', 180))).toBe(false); expect(tooLong(longer('cinematic-reveal', 181))).toBe(true);
    expect(tooLong(longer('cinematic-reveal', 600))).toBe(true);
  });
  it('export check: 600 s passes for assembly and fails for the others', () => {
    const input = (sec: number, templateSlug?: string): ExportCheckInput => ({ aspect: '9:16', durationFrames: sec * 30, fps: 30, requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [], text: [], model: null, audio: { present: false, rightsConfirmed: false }, capability: { mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] } as ExportCapability, templateSlug });
    expect(runExportChecks(input(600, ASM_SLUG)).items.filter((x) => x.check === 'length')).toEqual([]);
    expect(runExportChecks(input(601, ASM_SLUG)).items.find((x) => x.check === 'length')).toMatchObject({ state: 'error' });
    expect(runExportChecks(input(181, 'hero-reveal')).items.find((x) => x.check === 'length')).toMatchObject({ state: 'error' });
  });
});

describe('new project: no length to choose', () => {
  it('duration is optional: the template’s own length (Cinematic 18), else 20', () => {
    expect(cleanCreate({ ...base, template: 'cinematic' })).toMatchObject({ ok: true, input: { durationS: 18 } });
    expect(cleanCreate({ ...base, template: 'build_story' })).toMatchObject({ ok: true, input: { durationS: 20 } });
    expect(cleanCreate({ ...base })).toMatchObject({ ok: true, input: { durationS: 20 } });
    expect(startLengthS('cinematic')).toBe(18); expect(startLengthS('hero-reveal')).toBe(20);
  });
  it('old clients still send 10 · 20 · 30 (and the template’s own length); anything else is refused; images stay 3 s', () => {
    for (const d of [10, 20, 30]) expect(cleanCreate({ ...base, duration: d })).toMatchObject({ ok: true, input: { durationS: d } });
    expect(cleanCreate({ ...base, template: 'cinematic', duration: 18 })).toMatchObject({ ok: true, input: { durationS: 18 } });
    for (const d of [0, 15, 45, 90, '20', null === undefined, NaN]) expect(cleanCreate({ ...base, duration: d })).toEqual({ error: 'Choose a length.' });
    expect(cleanCreate({ ...base, kind: 'image', aspect: '4:5' })).toMatchObject({ ok: true, input: { kind: 'image', durationS: STILL_SECONDS } });
    expect(STILL_SECONDS).toBe(3);
  });
  const project = (durationS: number, template: string) => ({ aspect: '9:16' as const, durationS, template, title: 'Reel', assets: [], model: { revisionId: 'r', version: 1, title: 'Elephant', state: 'ready' as const, pct: null, parts: 61, unmatched: null, steps: true, failure: null, sample: false, credit: null, uploaded: false, stage: null, since: null } as never });
  it('first open: Auto templates get length auto; Build Story is 25 s, Cinematic 18 s, a template without its own length 20 s; an old 10 / 30 pick has no length field', () => {
    const open = (durationS: number, template: string) => initialSnapshot({ project: project(durationS, template), modelAssetId: MODEL, creator: 'Mira' });
    const story = open(startLengthS('build_story'), 'build_story'); expect(secs(story)).toBe(25); expect(story.length).toEqual({ mode: 'auto' });
    const cine = open(startLengthS('cinematic'), 'cinematic'); expect(secs(cine)).toBe(18); expect(cine.length).toEqual({ mode: 'auto' });
    const plain = open(startLengthS('hero_reveal'), 'hero_reveal'); expect(secs(plain)).toBe(20); expect(plain.length).toEqual({ mode: 'auto' });
    const old = open(30, 'hero_reveal'); expect(secs(old)).toBe(30); expect(old.length).toBeUndefined();
    expect(open(10, 'cinematic_reveal').length).toBeUndefined();
    for (const x of [story, cine, plain, old]) expect(validateSnapshot(x).ok).toBe(true);
  });
});

describe('snapshot.length validation', () => {
  const s = build('cinematic-reveal');
  const check = (length: unknown) => validateSnapshot({ ...s, length } as ProjectSnapshot);
  it('accepts auto · target (seconds in range) · manual, fullBuild as a boolean; a snapshot without it is fine', () => {
    expect(validateSnapshot(s).ok).toBe(true);
    for (const l of [{ mode: 'auto' }, { mode: 'auto', fullBuild: true }, { mode: 'manual' }, { mode: 'target', seconds: 60 }, { mode: 'target', seconds: 3 }, { mode: 'target', seconds: 180, fullBuild: false }]) expect(check(l).ok, JSON.stringify(l)).toBe(true);
  });
  it('refuses unknown modes, a target without seconds, seconds outside the limits or on other modes, and a non-boolean fullBuild', () => {
    for (const l of [{ mode: 'fast' }, {}, { mode: 'target' }, { mode: 'target', seconds: 2 }, { mode: 'target', seconds: 181 }, { mode: 'target', seconds: '60' }, { mode: 'auto', seconds: 30 }, { mode: 'auto', fullBuild: 'yes' }, 'auto', 5]) expect(check(l).ok, JSON.stringify(l)).toBe(false);
  });
});

describe('target length for templates without their own formula (setLength)', () => {
  const slugs = MEDIA_TEMPLATES.map((t) => t.slug).filter((slug) => !isPhotoTemplate(slug));
  it('60 and 90 s: the scenes add up to the target (±1 frame) and the result stays valid', () => {
    for (const slug of slugs) for (const target of [60, 90]) {
      const x = build(slug, { length: { mode: 'target', seconds: target } });
      expect(Math.abs(x.durationFrames - target * x.fps), `${slug} ${target}`).toBeLessThanOrEqual(1);
      expect(Math.abs(sum(x) - x.durationFrames), `${slug} ${target} scenes`).toBeLessThanOrEqual(1);
      expect(x.length, slug).toEqual({ mode: 'target', seconds: target });
      expect(validateSnapshot(x).ok, `${slug} ${target} ${JSON.stringify(validateSnapshot(x))}`).toBe(true);
    }
  });
  it('without length the build is exactly as before; auto keeps the fixed length and only adds the field', () => {
    for (const slug of slugs) {
      const before = build(slug); const auto = build(slug, { length: { mode: 'auto' } });
      expect(auto.durationFrames, slug).toBe(before.durationFrames);
      expect(before.length).toBeUndefined(); expect(auto.length).toEqual({ mode: 'auto' });
    }
  });
  it('180 s works and the ending card keeps its place at 177', () => {
    const x = build('hero-reveal', { length: { mode: 'target', seconds: 180 } });
    expect(secs(x)).toBe(180);
    expect(build('hero-reveal', { length: { mode: 'target', seconds: 999 } }).length).toEqual({ mode: 'target', seconds: 180 });
  });
});

describe('length chips on an open project', () => {
  const s0 = (): ProjectSnapshot => build('hero-reveal', { durationS: 20, length: { mode: 'auto' } });
  it('target then Auto: the length follows the choice and Auto goes back to the template length', () => {
    const base0 = s0(); const to60 = applyLengthChoice(base0, { mode: 'target', seconds: 60 }, { hasBuildSteps: true });
    expect(to60.ok).toBe(true); if (!to60.ok) return;
    expect(secs(to60.snapshot)).toBe(60); expect(lengthOf(to60.snapshot)).toEqual({ mode: 'target', seconds: 60 });
    const back = applyLengthChoice(to60.snapshot, { mode: 'auto' }, { hasBuildSteps: true });
    expect(back.ok && secs(back.snapshot)).toBe(20); expect(back.ok && back.snapshot.length).toEqual({ mode: 'auto' });
    const to90 = applyLengthChoice(base0, { mode: 'target', seconds: 90 }, { hasBuildSteps: true });
    expect(to90.ok && secs(to90.snapshot)).toBe(90);
  });
  it('every template: target 60 / 90 then Auto through the chip path (applyTemplate) lands on the target and back on the template length', () => {
    for (const slug of MEDIA_TEMPLATES.map((t) => t.slug).filter((x) => !isPhotoTemplate(x))) {
      const from = build(slug, { length: { mode: 'auto' } });
      for (const target of [60, 90]) {
        const r = applyLengthChoice(from, { mode: 'target', seconds: target }, { hasBuildSteps: true });
        expect(r.ok, `${slug} ${target}`).toBe(true); if (!r.ok) continue;
        expect(Math.abs(r.snapshot.durationFrames - target * from.fps), `${slug} ${target}`).toBeLessThanOrEqual(1);
        expect(r.snapshot.length).toEqual({ mode: 'target', seconds: target });
        expect(validateSnapshot(r.snapshot).ok, `${slug} ${target} valid`).toBe(true);
        const back = applyLengthChoice(r.snapshot, { mode: 'auto' }, { hasBuildSteps: true });
        expect(back.ok && back.snapshot.length, slug).toEqual({ mode: 'auto' });
        expect(back.ok && back.snapshot.durationFrames, `${slug} back`).toBeLessThan(target * from.fps);
      }
    }
  });
  it('template texts follow the new length (they are not mistaken for the person’s own text) and stay inside the video', () => {
    const base0 = build('cinematic-reveal', { title: 'Elephant', creator: 'Mira', durationS: 20, length: { mode: 'auto' } });
    for (const target of [60, 90, 15]) {
      const r = applyLengthChoice(base0, { mode: 'target', seconds: target }, { hasBuildSteps: true });
      if (!r.ok) throw new Error('no');
      const texts = r.snapshot.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
      expect(texts.length).toBeGreaterThan(0);
      for (const c of texts) expect(c.startFrame + c.durationFrames, `${target} s text end`).toBeLessThanOrEqual(r.snapshot.durationFrames);
      // 새로 만든 같은 길이의 템플릿과 글자 자리가 같다 (옛 글자가 옛 시간에 남지 않는다)
      const fresh = build('cinematic-reveal', { title: 'Elephant', creator: 'Mira', durationS: target }).tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
      const key = (c: { id: string; startFrame: number; durationFrames: number }) => `${c.id}:${c.startFrame}:${c.durationFrames}`;
      expect(texts.map(key).sort(), `${target} s text timing`).toEqual(fresh.map(key).sort());
    }
  });
  it('keeps what the person edited (title text, work info) when the length changes', () => {
    const base0 = s0();
    const edited: ProjectSnapshot = { ...base0, work: { ...base0.work, title: 'My own title' } };
    const r = applyLengthChoice(edited, { mode: 'target', seconds: 30 }, { hasBuildSteps: true });
    expect(r.ok && r.snapshot.work.title).toBe('My own title');
  });
  it('editing a scene length by hand turns the setting to manual; picking a chip brings Auto back; fullBuild survives', () => {
    const target = applyLengthChoice(s0(), { mode: 'target', seconds: 60 }, { hasBuildSteps: true }); if (!target.ok) throw new Error('no');
    const first = sortedScenes(target.snapshot.scenes)[0]!;
    const edited = setQuickSceneLength(target.snapshot, first.id, first.durationFrames / target.snapshot.fps + 1);
    expect(edited.ok && edited.snapshot.length).toEqual({ mode: 'manual' });
    expect(markManual({ ...s0(), length: { mode: 'target', seconds: 30, fullBuild: true } }).length).toEqual({ mode: 'manual', fullBuild: true });
    if (!edited.ok) throw new Error('no');
    const again = applyLengthChoice(edited.snapshot, { mode: 'auto' }, { hasBuildSteps: true });
    expect(again.ok && again.snapshot.length).toEqual({ mode: 'auto' });
    expect(again.ok && secs(again.snapshot)).toBe(20);
  });
  it('an old project (no length field) is read as auto and its scenes are not touched', () => {
    const old = build('hero-reveal', { durationS: 30 }); expect(old.length).toBeUndefined();
    expect(lengthOf(old)).toEqual({ mode: 'auto' }); expect(lengthSeconds(old)).toBe(30);
  });
  it('custom length is clamped to what the ending card allows; a blank project is just stretched', () => {
    const blank = { ...s0(), templateSlug: null };
    const r = applyLengthChoice(blank, { mode: 'target', seconds: 75 });
    expect(r.ok && secs(r.snapshot)).toBe(75); expect(r.ok && r.snapshot.length).toEqual({ mode: 'target', seconds: 75 });
    const a = applyLengthChoice(blank, { mode: 'auto' }); expect(a.ok && a.snapshot.length).toEqual({ mode: 'auto' });
    expect(setLength(s0(), 600).ok).toBe(false);
  });
  it('adding, duplicating or removing a scene by hand also turns the setting to manual', () => {
    const s = s0(); const first = sortedScenes(s.scenes)[0]!;
    const a = addQuickScene(s); expect(a.ok && a.snapshot.length).toEqual({ mode: 'manual' });
    const d = duplicateQuickScene(s, first.id); expect(d.ok && d.snapshot.length).toEqual({ mode: 'manual' });
    const r = removeQuickScene(s, first.id); expect(r.ok && r.snapshot.length).toEqual({ mode: 'manual' });
    expect(removeQuickScene({ ...s, scenes: [first] }, first.id).ok).toBe(false);
  });
  it('a target that cannot be met is stored as the real length, not the asked one', () => {
    // 장면이 많아 3초로 줄일 수 없는 프로젝트: 목표 3초를 요청해도 length.seconds는 실제 합
    const many = build('hero-reveal', { durationS: 20, length: { mode: 'auto' } });
    const r = applyLengthChoice(many, { mode: 'target', seconds: 3 }, { hasBuildSteps: true });
    if (!r.ok) throw new Error('no');
    const real = r.snapshot.durationFrames / r.snapshot.fps;
    expect(r.snapshot.length).toMatchObject({ mode: 'target' });
    expect(Math.abs((r.snapshot.length!.seconds ?? 0) - real)).toBeLessThan(0.02);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
  });
  it('Full Build toggle is only for templates that read it (own Auto formula) — none yet', () => {
    expect(hasFullBuild(build('satisfying-build-v2'))).toBe(false);
    expect(hasFullBuild(build('build-story'))).toBe(false);
  });
  it('Full Build toggle stores the flag (templates without their own formula keep their scenes) and shows only with an assembly scene', () => {
    const a = build('satisfying-build-v2', { durationS: 20, length: { mode: 'auto' } });
    expect(hasAssembly(a)).toBe(true);
    const on = setFullBuild(a, true, { hasBuildSteps: true });
    expect(on.ok && on.snapshot.length).toEqual({ mode: 'auto', fullBuild: true });
    expect(on.ok && on.snapshot.durationFrames).toBe(a.durationFrames);
    const off = on.ok ? setFullBuild(on.snapshot, false, { hasBuildSteps: true }) : on;
    expect(off.ok && off.snapshot.length).toEqual({ mode: 'auto' });
    expect(validateSnapshot(on.ok ? on.snapshot : a).ok).toBe(true);
  });
});

describe('export step tells the person when a video will take long (and never blocks it)', () => {
  const input = (sec: number, quality: '720p' | '1080p' = '1080p'): ExportCheckInput => ({ aspect: '9:16', durationFrames: sec * 30, fps: 30, requested: { format: 'mp4', quality, fps: 30 }, assets: [], text: [], model: null, audio: { present: false, rightsConfirmed: false }, capability: { mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] } as ExportCapability });
  const note = (items: CheckItem[]) => items.find((x) => x.check === 'render_time');
  it('90 s is allowed; a 20 s video has no note; 180 s gets a warning with a range and a 720p action', () => {
    expect(runExportChecks(input(90)).canStart).toBe(true);
    expect(note(runExportChecks(input(20)).items)).toBeUndefined();
    const big = runExportChecks(input(180));
    expect(big.canStart).toBe(true);
    const n = note(big.items)!; expect(n).toMatchObject({ state: 'warn', action: { kind: 'set_quality', value: '720p' } });
    expect(fillCopy(n.detail!, n.params)).toMatch(/^About \d+ to \d+ seconds on a recent laptop/);
    expect(n.params.to).toBeGreaterThan(n.params.from as number);
  });
});
