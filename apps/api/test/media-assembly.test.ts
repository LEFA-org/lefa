// 조립 템플릿 (조립 재설계 S2 · slug assembly · 플래그 MEDIA_ASSEMBLY_V1) — 순수 로직 (DB 없음):
// 플래그 꺼짐 가드(목록 · 만들기) · 스타일 → 엔진 매핑 · 스타일 정리(sanitize) · 옛 스냅샷 호환 · 스타일 바꾸기 · 단계 없는 모델 · 길이 · 장면 구성 · 이름 카탈로그
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { ASM_CARD_ORDER, ASM_CONFIG, ASM_DEFAULT_STYLE, ASM_HIDDEN_3D, ASM_SLUG, ASM_STYLES, ASM_STYLE_DESCS, ASM_STYLE_NAMES, asmStyleFrom, isAsmStyle } from '../src/lib/media-assembly-config';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import { ASM_INVARIANTS } from '../src/lib/media-assembly-invariants-config';
import { AUTO_FORMULA_TEMPLATES, lengthCustomMaxSecondsFor, maxTotalSecondsFor } from '../src/lib/media-length-config';
import { ENGINE_TEMPLATES, isTemplateSlug } from '../src/lib/media-project-config';
import { SCENE_LIMITS, buildProjectFromTemplate, evaluate, findPenetrationsInScene, findTemplate, listedTemplates, modelStateAt, resolveTemplateSlug, sortedScenes, templateUsable, validateSnapshot, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { ASSEMBLY_STYLE_ENGINES, assemblyLengths, buildAssemblyScenes, hasAsmSection, hasNoSteps, naturalAssemblySeconds, sequenceEngine } from '../src/lib/media-scene/assembly';
import { buildSequence, guidedNaturalFrames, listSequences, sequenceSpec } from '../src/lib/media-scene/assembly-sequence';
import { assemblyTracksOf, heroEndView, sceneSequenceOf, sequenceChoices, setSnapshotSceneSequence } from '../src/lib/media-scene/scene-sequence';
import { applyLengthChoice, markManual, setFullBuild } from '../src/lib/media-scene/length-mode';
import { GUIDED_CONFIG } from '../src/lib/media-assembly-guided-config';
import { outroFit } from '../src/lib/media-scene/outro';
import { setVariant, variantOf, variantsOf } from '../src/lib/media-scene/look-motion';
import { hiddenByAssembly, ASSEMBLY_ENGINES } from '../src/lib/media-scene/templates';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { REGISTRY_SLUGS } from '../src/lib/media-scene/template-registry';
import { big, car, cube, ginger } from './media-seq-fixtures';

const FPS = 30;
const build = (slug: string, m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: m.instances.some((i) => (i.step ?? 0) > 0), title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra } as never).snapshot;
const scenesOf = (s: ProjectSnapshot) => sortedScenes(s.scenes);
const expectValid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger (no steps)': () => ginger({ steps: 'zero' }) };
const sw = (s: ProjectSnapshot, variant: string | undefined, m: ModelInfo) => previewTemplateSwitchStyled(s, 'assembly', { model: m, hasBuildSteps: true, ...(variant !== undefined ? { variant } : {}) }).snapshot;

describe('assembly: flag-off guard (list and new projects)', () => {
  it('is registered and openable with the flag off, but never listed and never creatable', () => {
    expect(REGISTRY_SLUGS).toContain(ASM_SLUG); expect(resolveTemplateSlug(ASM_SLUG)).toBe(ASM_SLUG); expect(findTemplate(ASM_SLUG)?.name).toBe('Assembly');
    expect(isTemplateSlug(ASM_SLUG)).toBe(true); expect(Object.keys(ENGINE_TEMPLATES)).toContain(ASM_SLUG); // 프로젝트 열의 slug 표에 있다 (열기 · 저장은 막지 않는다)
    for (const v3 of [false, true]) {
      expect(listedTemplates({ v3 }).map((t) => t.slug), `v3=${v3}`).not.toContain(ASM_SLUG);
      expect(listedTemplates({ v3, asm: false }).map((t) => t.slug)).toEqual(listedTemplates({ v3 }).map((t) => t.slug));
      expect(templateUsable(ASM_SLUG, { v3 }), `usable v3=${v3}`).toBe(false);
      expect(templateUsable(ASM_SLUG, { v3, asm: false })).toBe(false);
      expect(templateUsable(ASM_SLUG, { v3, asm: true })).toBe(true);
    }
  });
  it('every other template keeps its list position and its usability whatever the flag says', () => {
    for (const v3 of [false, true]) {
      const off = listedTemplates({ v3 }).map((t) => t.slug);
      const on = listedTemplates({ v3, asm: true }).map((t) => t.slug);
      expect(on.filter((x) => x !== ASM_SLUG).sort()).toEqual([...off].sort());
    }
    for (const slug of REGISTRY_SLUGS.filter((x) => x !== ASM_SLUG)) {
      for (const v3 of [false, true]) expect(templateUsable(slug, { v3, asm: true }), slug).toBe(templateUsable(slug, { v3 }));
      expect(templateUsable(slug.replace(/-/g, '_'), { v3: true, asm: false })).toBe(templateUsable(slug, { v3: true }));
    }
    expect(AUTO_FORMULA_TEMPLATES).toContain(ASM_SLUG); expect([...AUTO_FORMULA_TEMPLATES].sort()).toEqual([...ASSEMBLY_ENGINES].sort());
  });
  it('with the flag on the list opens with Assembly then Model Tour; the old 3D cards are hidden by rule, photo templates and Model Tour are not', () => {
    const on = listedTemplates({ v3: true, asm: true }).map((t) => t.slug);
    expect(on.slice(0, 2)).toEqual([...ASM_CARD_ORDER]); expect(on.slice(0, 2)).toEqual(['assembly', 'hero-reveal']);
    expect(ASM_HIDDEN_3D).not.toContain('hero-reveal'); expect(ASM_HIDDEN_3D).not.toContain(ASM_SLUG);
    for (const slug of ASM_HIDDEN_3D) { expect(hiddenByAssembly(slug), slug).toBe(true); expect(REGISTRY_SLUGS, slug).toContain(slug); expect(templateUsable(slug, { v3: true, asm: true }), `${slug} still usable`).toBe(true); }
    for (const slug of ['hero-reveal', 'assembly', 'build-timelapse', 'before-after', 'detail-reveal', 'final-brick', 'technique-tutorial', 'photo-carousel']) expect(hiddenByAssembly(slug), slug).toBe(false);
    // 숨기는 것 + 남는 것 = 3D 전체 (빠진 것이 없다)
    const threeD = listedTemplates({ v3: true, asm: true }).filter((t) => !t.photoFirst).map((t) => t.slug);
    expect(threeD.filter((x) => !hiddenByAssembly(x)).sort()).toEqual(['assembly', 'hero-reveal']);
  });
});

describe('assembly: style → engine mapping (one place) and sanitizing', () => {
  it('every style has an engine; unknown values fall back to the default style', () => {
    expect(ASM_STYLES).toEqual(['guided', 'exploded']); expect(ASM_DEFAULT_STYLE).toBe('guided');
    expect(Object.keys(ASSEMBLY_STYLE_ENGINES).sort()).toEqual([...ASM_STYLES].sort());
    for (const v of ['guided', 'exploded']) { expect(isAsmStyle(v)).toBe(true); expect(asmStyleFrom(v)).toBe(v); }
    for (const v of [undefined, null, '', 'rain', 'classic', 'Guided', 'constructor', '__proto__', 'toString', 7, {}]) { expect(isAsmStyle(v), String(v)).toBe(false); expect(asmStyleFrom(v), String(v)).toBe('guided'); }
    const m = cube();
    const run = (style: string | undefined) => buildAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: m, seed: 42, ...(style ? { style: style as never } : {}) });
    expect(run('constructor').style).toBe('guided'); expect(run('__proto__').style).toBe('guided'); expect(run(undefined).style).toBe('guided');
  });
  it('guided is wired to the guided (by the manual) module, exploded to the spread (laid out on the floor) module; the style name and description are English keys with ko · ja', () => {
    const m = cube();
    const kindOf = (style: 'guided' | 'exploded') => sceneSequenceOf(scenesOf(build(ASM_SLUG, m, style === 'guided' ? {} : { variant: style }))[1]!)?.kind;
    expect(kindOf('guided')).toBe('guided'); expect(kindOf('exploded')).toBe('spread');
    // guided 스타일 = sequenceEngine('guided') (같은 입력 → 같은 장면)
    const input = { fps: FPS, aspect: '9:16' as const, modelId: 'm', model: m, seed: 42 };
    expect(JSON.stringify(ASSEMBLY_STYLE_ENGINES.guided(input))).toBe(JSON.stringify(sequenceEngine('guided')(input)));
    expect(sequenceEngine('guided')(input).scenes.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']);
    for (const style of ASM_STYLES) for (const key of [ASM_STYLE_NAMES[style], ASM_STYLE_DESCS[style]]) for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang]?.[key], `${lang}: ${key}`, ).toBeTruthy();
    for (const key of ['Assembly', 'Assembly style', 'Spread and gather', 'By the manual']) for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang]?.[key], `${lang}: ${key}`).toBeTruthy();
  });
  it('Spread and gather is its own engine now: the Exploded Assembly template and scenes saved with the old exploded start are untouched', () => {
    const m = cube(); const a = build(ASM_SLUG, m, { variant: 'exploded' }); const e = build('exploded-assembly', m);
    // 새 스타일: 조립 장면의 트랙은 모두 바닥에 펼친 자리(table)에서 시작한다 · 옛 템플릿은 분해 자리(explode) 그대로
    const starts = (x: ProjectSnapshot) => [...new Set(scenesOf(x)[1]!.animationTracks.filter((t) => t.kind === 'assemble').map((t) => t.start?.kind))];
    expect(starts(a)).toEqual(['table']); expect(starts(e)).toEqual(['explode']); expect(sceneSequenceOf(scenesOf(e)[1]!)?.kind).toBe('exploded');
    // 옛 "퍼져서 모이기"로 저장된 조립 프로젝트(장면 = Exploded Assembly 엔진의 것)는 그대로 열리고 같은 프레임을 낸다
    const saved = { ...e, templateSlug: ASM_SLUG, direction: { frontYawDeg: null, motion: { variant: 'exploded' } } } as ProjectSnapshot;
    expectValid(saved); expect(sceneSequenceOf(scenesOf(saved)[1]!)?.kind).toBe('exploded');
    for (const f of [0, Math.floor(e.durationFrames / 3), Math.floor(e.durationFrames / 2), e.durationFrames - 1]) expect(JSON.stringify(evaluate(saved, f, { models: { m } })?.model)).toBe(JSON.stringify(evaluate(e, f, { models: { m } })?.model));
  });
});

describe.each(Object.entries(MODELS))('assembly (%s)', (_name, mk) => {
  for (const style of ASM_STYLES) {
    const o = style === 'guided' ? {} : { variant: style };
    it(`${style}: valid, Hook · Assembly · Reveal back to back, text on the last scene, ending on the finished model`, () => {
      const m = mk(); const s = build(ASM_SLUG, m, o); expectValid(s); const sc = scenesOf(s);
      expect(sc.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']); expect(s.templateSlug).toBe(ASM_SLUG);
      expect(s.durationFrames).toBe(sc.reduce((n, x) => n + x.durationFrames, 0)); sc.forEach((x, i) => expect(x.startFrame).toBe(i ? sc[i - 1]!.startFrame + sc[i - 1]!.durationFrames : 0));
      expect(assemblyTracksOf(sc[1]!).length).toBeGreaterThan(0);
      expect(Object.keys(modelStateAt(sc[2]!, m, 0, FPS).instances).length).toBe(0); // Reveal은 완성 모델
      const texts = s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips); expect(texts.length).toBeGreaterThan(0);
      expect(texts.every((c) => c.startFrame >= sc[2]!.startFrame)).toBe(true);
      // 기본 · 단계 없는 모델도 같은 구조 — 방향은 스냅샷에 저장하는 것은 사람이 고른 것만
      expect(s.direction?.motion?.variant).toBe(style === 'guided' ? undefined : style);
    });
    it(`${style}: auto · target · Full Build lengths (±1 frame, cap holds)`, () => {
      const m = mk(); const auto = build(ASM_SLUG, m, o);
      for (const sec of [15, 30, 60]) { const s = build(ASM_SLUG, m, { ...o, length: { mode: 'target', seconds: sec } }); expect(Math.abs(s.durationFrames - sec * FPS), `${sec}s`).toBeLessThanOrEqual(1); expectValid(s); }
      const full = build(ASM_SLUG, m, { ...o, length: { mode: 'auto', fullBuild: true } });
      if (style === 'exploded') expect(full.durationFrames).toBeGreaterThanOrEqual(auto.durationFrames); // 설명서처럼은 아래 Full Build 검사가 개별 부품 수로 본다
      expect(full.durationFrames).toBeLessThanOrEqual(maxTotalSecondsFor(ASM_SLUG) * FPS); expectValid(full);
    });
  }
  it('guided: after the assembly scene every moving part is back in place, and (with part boxes) almost nothing touches another part on the way (same limit as the assembly invariants)', () => {
    const m = mk(); const s = build(ASM_SLUG, m); const sc = scenesOf(s);
    const last = modelStateAt(sc[1]!, m, sc[1]!.durationFrames - 1, FPS);
    expect(Object.values(last.instances).filter((v) => v.visible).length).toBe(0);
    if (m.parts?.every((p) => p.box)) { const rep = findPenetrationsInScene(m, sc[1]!, FPS); expect(rep.partsHit / m.instances.length, 'parts that touch another part on the way in').toBeLessThanOrEqual(ASM_INVARIANTS.penetration.partsFrac); expect(rep.floorParts, 'parts below the floor').toBe(0); }
  }, 30_000); // 진저브레드는 로컬 2초 남짓이지만 CI에선 7초까지 걸린다
});

describe('assembly: styles in the saved snapshot (old snapshots and switching)', () => {
  it('the default style is never saved; the chosen one is saved in direction.motion.variant and the validator accepts it; old slugs do not read it', () => {
    const m = cube(); const g = build(ASM_SLUG, m); expect(g.direction?.motion).toBeUndefined();
    const e = build(ASM_SLUG, m, { variant: 'exploded' }); expect(e.direction?.motion).toEqual({ variant: 'exploded' }); expectValid(e);
    // 다른 템플릿의 Variant 이름 · 모르는 이름은 기본으로 읽는다 (저장하지 않는다)
    for (const v of ['rain', 'diorama', 'nope', 'guided']) { const x = build(ASM_SLUG, m, { variant: v }); expect(x.direction?.motion?.variant, v).toBeUndefined(); expect(JSON.stringify(x.scenes), v).toBe(JSON.stringify(g.scenes)); }
    // 옛 템플릿은 이 이름을 읽지 않는다 (exploded-assembly의 variant는 무시)
    expect(JSON.stringify(build('exploded-assembly', m, { variant: 'exploded' }).scenes)).toBe(JSON.stringify(build('exploded-assembly', m).scenes));
  });
  it('an old snapshot with no style (or one saved by another template) opens as the default and keeps validating; unknown variant strings only fail the generic shape check', () => {
    const m = cube(); const s = build(ASM_SLUG, m);
    expectValid(s); expect(hasAsmSection(s)).toBe(true); expect(variantOf(s)).toBeNull();
    expect(variantsOf(s).map((v) => v.slug)).toEqual([...ASM_STYLES]);
    const bad = { ...s, direction: { frontYawDeg: null, motion: { variant: 'Not A Name!' } } } as ProjectSnapshot;
    expect(validateSnapshot(bad).ok).toBe(false); // 모양 검사는 기존 그대로 (대문자 · 공백 · 기호)
    const odd = { ...s, direction: { frontYawDeg: null, motion: { variant: 'rain' } } } as ProjectSnapshot;
    expect(validateSnapshot(odd).ok).toBe(true); expect(variantOf(odd)).toBeNull(); // 모르는 이름은 기본으로 읽는다
    expect(hasAsmSection({ ...s, templateSlug: 'exploded-assembly' })).toBe(false); expect(hasAsmSection({ ...s, scenes: [] })).toBe(false);
  });
  it('switching the style rebuilds the assembly scene only: text, background and length stay; switching back drops the saved value', () => {
    const m = cube(); const g = build(ASM_SLUG, m);
    const e = sw(g, 'exploded', m); expectValid(e);
    expect(e.direction?.motion).toEqual({ variant: 'exploded' }); expect(sceneSequenceOf(scenesOf(e)[1]!)?.kind).toBe('spread');
    expect(e.durationFrames).toBeGreaterThan(0); expect(e.work).toEqual(g.work);
    expect(JSON.stringify(e.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.text)))).toBe(JSON.stringify(g.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.text))));
    const back = sw(e, 'guided', m); expect(back.direction?.motion?.variant).toBeUndefined(); expect(sceneSequenceOf(scenesOf(back)[1]!)?.kind).toBe('guided');
    expect(JSON.stringify(back.scenes)).toBe(JSON.stringify(g.scenes));
    // 값을 바꾸지 않고 다시 적용해도 같은 모습 (결정적)
    expect(JSON.stringify(sw(e, 'exploded', m).scenes)).toBe(JSON.stringify(e.scenes));
    // setVariant: 기본은 저장하지 않고, 목록 밖의 이름은 거절한다
    expect(setVariant(e, 'guided')).toMatchObject({ ok: true }); const r = setVariant(e, 'guided'); expect(r.ok && r.snapshot.direction?.motion?.variant).toBeUndefined();
    expect(setVariant(g, 'rain')).toMatchObject({ ok: false });
  });
  it('the style survives an auto / target length change and Full Build; leaving the template drops it, other templates are not touched', () => {
    const m = cube(); const e = sw(build(ASM_SLUG, m), 'exploded', m);
    const t30 = applyLengthChoice(e, { mode: 'target', seconds: 30 }, { model: m, hasBuildSteps: true }); expect(t30.ok).toBe(true);
    if (t30.ok) { expect(t30.snapshot.direction?.motion?.variant).toBe('exploded'); expect(Math.abs(t30.snapshot.durationFrames - 30 * FPS)).toBeLessThanOrEqual(1); expect(sceneSequenceOf(scenesOf(t30.snapshot)[1]!)?.kind).toBe('spread'); }
    const full = setFullBuild(e, true, { model: m, hasBuildSteps: true }); expect(full.ok && full.snapshot.direction?.motion?.variant).toBe('exploded');
    const away = previewTemplateSwitchStyled(e, 'exploded-assembly', { model: m, hasBuildSteps: true }).snapshot; expect(away.direction?.motion?.variant).toBeUndefined(); expect(away.templateSlug).toBe('exploded-assembly');
    const tour = previewTemplateSwitchStyled(e, 'hero-reveal', { model: m, hasBuildSteps: true }).snapshot; expect(tour.direction?.motion?.variant).toBeUndefined();
    // 옛 템플릿 프로젝트를 조립으로 바꿔도 (이름이 겹치지 않는 Variant는 기본으로) 열린다
    const old = previewTemplateSwitchStyled(build('satisfying-build-v2', m, { variant: 'wave' }), ASM_SLUG, { model: m, hasBuildSteps: true }).snapshot; expectValid(old); expect(old.direction?.motion?.variant).toBeUndefined(); expect(old.templateSlug).toBe(ASM_SLUG);
  });
  it('photo-only (no model): the template still makes valid photo scenes like the other 3D templates', () => {
    const s = buildProjectFromTemplate(ASM_SLUG, { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'T' }).snapshot; expectValid(s); expect(s.templateSlug).toBe(ASM_SLUG);
  });
});

describe('assembly: models without build steps', () => {
  it('hasNoSteps is true only when fewer than 2 distinct step values exist', () => {
    expect(hasNoSteps(ginger({ steps: 'zero' }))).toBe(true); expect(hasNoSteps(ginger({ steps: 'none' }))).toBe(true);
    expect(hasNoSteps(ginger())).toBe(false); expect(hasNoSteps(car())).toBe(false); expect(hasNoSteps(null)).toBe(false);
    // 하나의 step 값만 모두 같으면 단계 없음
    const one: ModelInfo = { ...car(), instances: car().instances.map((i) => ({ ...i, step: 3 })) }; expect(hasNoSteps(one)).toBe(true);
  });
  it('both styles still build from the bottom up for such a model and say so (the video notice stays on the existing visual-only note)', () => {
    const m = ginger({ steps: 'zero' });
    for (const style of ASM_STYLES) {
      const r = buildProjectFromTemplate(ASM_SLUG, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: false, title: 'T', partCount: m.instances.length, model: m, ...(style === 'guided' ? {} : { variant: style }) } as never);
      expectValid(r.snapshot); expect(r.notes, style).toContain('visual-only-assembly');
    }
  });
});

describe('assembly: length formula', () => {
  it('the natural length is inside the configured range and grows with Full Build; the scenes always add up', () => {
    for (const mk of Object.values(MODELS)) {
      const m = mk(); expect(naturalAssemblySeconds(m)).toBeGreaterThan(0);
      const l = assemblyLengths({ fps: FPS, model: m }); expect(l.hookFrames + l.assemblyFrames + l.revealFrames).toBe(l.totalFrames);
    }
    expect(naturalAssemblySeconds(null)).toBeGreaterThan(0);
  });
  it('the auto length of By the manual is the natural length of the guided module (also with Full Build)', () => {
    const endView = heroEndView(null);
    for (const [name, mk] of Object.entries(MODELS)) {
      const m = mk();
      for (const fullBuild of [false, true]) {
        const nat = guidedNaturalFrames({ model: m, fps: FPS, seed: 42, idPrefix: 'scene-2-anim', endView, ...(fullBuild ? { fullBuild: true } : {}) });
        expect(nat, name).toBeGreaterThan(0);
        expect(naturalAssemblySeconds(m, fullBuild, { fps: FPS }), name).toBeCloseTo(nat / FPS, 9);
        const s = build(ASM_SLUG, m, fullBuild ? { length: { mode: 'auto', fullBuild: true } } : {}); const [hook, asm, reveal] = scenesOf(s) as [Scene, Scene, Scene];
        // Hook · Reveal은 모델이 커도 설정 초 그대로
        expect(hook.durationFrames, name).toBe(Math.round(ASM_CONFIG.seconds.hook * FPS));
        expect(reveal.durationFrames, name).toBe(Math.round(Math.max(ASM_CONFIG.seconds.reveal, ENDING_CONFIG.targetSeconds) * FPS));
        // 엔딩 카드가 붙는 본편 한도(LENGTH_CUSTOM_MAX_SECONDS)를 넘는 길이만 잘린다
        if (s.durationFrames < lengthCustomMaxSecondsFor(ASM_SLUG) * FPS) expect(Math.abs(asm.durationFrames - nat), `${name} fullBuild=${fullBuild}`).toBeLessThanOrEqual(1);
        else { expect(asm.durationFrames, name).toBeLessThan(nat); expect(s.durationFrames, name).toBe(lengthCustomMaxSecondsFor(ASM_SLUG) * FPS); }
      }
    }
  });
});

const asmScene = (s: ProjectSnapshot) => scenesOf(s)[1]!;
const lastLanding = (sc: Scene) => Math.max(...assemblyTracksOf(sc).map((t) => t.startFrame + t.durationFrames - 1));
/** 트랙 하나에서 부품 하나가 나는 프레임 수 */
const flightsOf = (sc: Scene) => assemblyTracksOf(sc).map((t) => Math.round(t.durationFrames * (1 - (t.stagger ?? 0))));

describe('assembly: a target length longer than natural is filled by wider gaps, not by a still picture', () => {
  const B = GUIDED_CONFIG.beat;
  const maxFlight = Math.round(B.individual.flightSeconds * FPS) + 1;
  for (const [name, mk, seconds] of [['car', car, 60], ['cube', cube, 90]] as const) {
    it(`${name} at ${seconds}s: parts keep landing until the end of the assembly scene and fly as fast as before`, () => {
      const m = mk(); const auto = asmScene(build(ASM_SLUG, m)); const long = asmScene(build(ASM_SLUG, m, { length: { mode: 'target', seconds } }));
      expect(long.durationFrames).toBeGreaterThan(auto.durationFrames * 1.6); // 늘이기 상한(1.5배)보다 긴 목표
      expect(long.durationFrames - lastLanding(long), 'frames left after the last part').toBeLessThanOrEqual(2.5 * FPS);
      // 시간을 아끼지 않은 계획과 같은 구간 · 같은 비행 (간격만 넓어진다)
      const free = buildSequence('guided', { model: m, fps: FPS, frames: FPS * 60 * 30, seed: 42, idPrefix: 'g', endView: heroEndView(null) }).tracks;
      // 2026-12-26 흐름: 구간은 그대로, 비행은 길이가 늘어도 느려지지 않는다 (간격이 아주 넓은 묶음만 stagger 한도 0.95 때문에 몇 프레임 길어진다)
      expect(flightsOf(long).length).toBe(free.length); expect(Math.min(...flightsOf(long))).toBeGreaterThanOrEqual(Math.round(GUIDED_CONFIG.beat.flow.minFlightSeconds * FPS));
      expect(Math.max(...flightsOf(long))).toBeLessThanOrEqual(maxFlight);
    });
  }
  it('rebuilding the scene from the editor keeps filling a target (or hand-set) length', () => {
    const m = car(); const target = build(ASM_SLUG, m, { length: { mode: 'target', seconds: 60 } });
    for (const s of [target, markManual(target)]) {
      const r = setSnapshotSceneSequence(s, 'scene-2', { settings: { rotation: 0 } }, m); expect(r.ok).toBe(true);
      if (r.ok) expect(asmScene(r.snapshot).durationFrames - lastLanding(asmScene(r.snapshot)), s.length?.mode).toBeLessThanOrEqual(2.5 * FPS);
    }
  });
});

describe('assembly: Full Build shows every part on its own', () => {
  it('every part is a candidate (not only the ones with an importance score)', () => {
    for (const [name, mk] of Object.entries(MODELS)) {
      const m = mk(); const plan = (fullBuild: boolean) => buildSequence('guided', { model: m, fps: FPS, frames: FPS * 60 * 30, seed: 42, idPrefix: 'g', endView: heroEndView(null), ...(fullBuild ? { fullBuild } : {}) }).guided!.individual;
      expect(plan(true), name).toBe(m.instances.length); expect(plan(false), name).toBeLessThan(m.instances.length);
    }
    const r = buildAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: car(), seed: 42, length: { mode: 'auto', fullBuild: true } });
    expect(r.sequence.guided!.individual).toBe(car().instances.length);
  });
});

describe('assembly: Reveal and the ending card', () => {
  const revealS = Math.max(ASM_CONFIG.seconds.reveal, ENDING_CONFIG.targetSeconds);
  it('picking the style again on a hand-set length, or a target length, never stretches Hook · Reveal past their configured seconds', () => {
    const m = ginger(); const auto = build(ASM_SLUG, m);
    const manual = previewTemplateSwitchStyled(markManual(auto), ASM_SLUG, { model: m, hasBuildSteps: true, variant: 'guided' }).snapshot;
    for (const [name, s] of [['manual', manual], ['target 100s', build(ASM_SLUG, m, { length: { mode: 'target', seconds: 100 } })]] as const) {
      const [hook, , reveal] = scenesOf(s) as [Scene, Scene, Scene];
      // Manual은 지금 길이를 정수 초로 넘겨서, 넘는 몇 프레임의 15%(Hook은 10%)가 더 붙는다
      expect(reveal.durationFrames, name).toBeLessThanOrEqual(Math.round(revealS * FPS) + 5);
      expect(hook.durationFrames, name).toBeLessThanOrEqual(Math.round(ASM_CONFIG.seconds.hook * FPS) + 3);
    }
  });
  it('the auto length of a very large model leaves room for the ending card', () => {
    const s = build(ASM_SLUG, big());
    expect(s.durationFrames).toBeLessThanOrEqual(lengthCustomMaxSecondsFor(ASM_SLUG) * FPS); expect(outroFit(s)).toEqual({ ok: true });
  });
});

describe('assembly: the editor "Assembly sequence" list', () => {
  const OLD = ['sequential', 'exploded', 'directional', 'layer', 'wave', 'floating', 'submodel'];
  const guidedScene = () => asmScene(build(ASM_SLUG, cube()));
  const otherScene = () => asmScene(build('exploded-assembly', cube()));
  const kinds = (slug: string | null, sc: Scene, on: boolean) => sequenceChoices({ templateSlug: slug }, sc, on).map((x) => x.kind);
  it('with the switch off the list is exactly what it was, even for a guided scene', () => {
    expect(listSequences().map((x) => x.kind)).toEqual(OLD);
    for (const slug of [ASM_SLUG, 'exploded-assembly', null]) for (const sc of [guidedScene(), otherScene()]) expect(kinds(slug, sc, false)).toEqual(OLD);
  });
  it('with the switch on, By the manual is listed only on an assembly screen (the Assembly template or a guided scene)', () => {
    expect(kinds(ASM_SLUG, guidedScene(), true)).toEqual([...OLD, 'guided']);
    expect(kinds(null, guidedScene(), true)).toEqual([...OLD, 'guided']);
    expect(kinds(ASM_SLUG, otherScene(), true)).toEqual([...OLD, 'guided']); // 다른 방식으로 바꾼 뒤에도 되돌아올 수 있다
    expect(kinds('exploded-assembly', otherScene(), true)).toEqual(OLD);
  });
  it('its label and description have ko · ja, and it does not offer "Parts to include" (guided does not read it)', () => {
    const spec = sequenceSpec('guided')!;
    for (const key of [spec.label, spec.description]) for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang]?.[key], `${lang}: ${key}`).toBeTruthy();
    expect(spec.supports).not.toContain('targets');
  });
});
