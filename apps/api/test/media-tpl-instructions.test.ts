// Media Lab 템플릿 개편 S13 (순수): Instructions Promo 개편(slug instructions-promo, 화면 이름 Instructions Teaser) — 지금은 지운 템플릿이다 (Cinematic Assembly가 대체, 옛 slug는 그쪽으로 열린다). 옛 프로젝트를 위해 그때 그대로 다시 만드는지를 본다: — 15초 구성, 있는 정보만 보이는 규칙(조립 단계 · 표지 · 부품 수 · 크기의 있음/없음 조합),
// 실제 단계의 마지막 부분만 조립(앞 단계는 놓여 있고 끝에서 모두 제자리), 끝맺는 문구(기본 · 사람이 쓴 글 · 길이 한도 · 주소 줄과 겹치지 않음), 글자 안전영역, 옛 Instructions Promo는 그대로
import { describe, expect, it } from 'vitest';
import { INSTRUCTIONS_CONFIG, INSTRUCTIONS_CTA_PRESETS, INSTRUCTIONS_DEFAULT_CTA } from '../src/lib/media-instructions-config';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import {
  MEDIA_TEMPLATES, applyTemplate, checkSnapshot, textModelOverlaps, buildProjectFromTemplate, buildSlice, evaluate, findTemplate, instructionsCta, instructionsPlan, listedTemplates, modelInfoOf, resolveTemplateSlug, retiredTemplateOf, secondsToFrames, sortedScenes, sourceTemplate, templateMetaOf, validateSnapshot,
  type InstructionsFacts, type InstructionsRole, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { applyAtmosphere } from '../src/lib/media-scene/look-motion';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { safeZoneEdges } from '../src/lib/media-scene/text';
import { CTA_TRACK } from '../src/lib/media-scene/ending';

const SLUG = 'instructions-promo' as const;
const FPS = 30;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const PARTS = [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3024', name: 'Plate 1 x 1' }, { designation: '3003', name: 'Brick 2 x 2' }, { designation: '3005', name: 'Brick 1 x 1' }];
/** 합성 모델 (mm): 가로 격자 몸통 + 위로 쌓은 탑. steps = 실제 조립 단계(몸통 1~10, 탑 20~)가 있는 모델 */
function synthetic(o: { n?: number; steps?: boolean } = {}): ModelInfo {
  const n = o.n ?? 120; const list: ModelInstanceInfo[] = []; const body = Math.floor(n * 0.7); const cols = Math.ceil(Math.sqrt(body));
  for (let i = 0; i < body; i++) list.push({ id: `b${i}`, submodel: 1, color: 71, part: i % 4, transform: at(-160 + (i % cols) * (320 / cols), 8 + (Math.floor(i / cols) % 3) * 9.6, -50 + Math.floor(i / cols) * 8), ...(o.steps ? { step: 1 + (i % 10) } : {}) });
  for (let i = body; i < n; i++) list.push({ id: `t${i}`, submodel: 2, color: 4, part: i % 4, transform: at(-20 + ((i - body) % 3) * 8, 70 + (i - body) * 2.4, (i % 5) * 4), ...(o.steps ? { step: 20 + (i - body) } : {}) });
  return modelInfoOf({ min: [-170, 0, -60], max: [170, 70 + (n - body) * 2.4 + 9.6, 60] }, list, { parts: PARTS, submodels: [{ id: 1, name: 'body' }, { id: 2, name: 'tower' }] });
}
const PLAIN = synthetic(); const STEPS = synthetic({ steps: true }); const BIG_STEPS = synthetic({ n: 2400, steps: true });
const ASPECTS = ['9:16', '4:5', '1:1', '16:9'] as const;
type Opts = { model?: ModelInfo | null; cover?: boolean; partCount?: number | null; cta?: string; aspect?: (typeof ASPECTS)[number]; title?: string | null; durationS?: number; hasModel?: boolean };
const build = (o: Opts = {}): ProjectSnapshot => {
  const model = o.model === undefined ? PLAIN : o.model;
  return buildProjectFromTemplate(SLUG, {
    aspect: o.aspect ?? '9:16', hasModel: o.hasModel ?? true, modelAssetId: 'm', title: o.title === undefined ? 'Gingerbread House' : o.title, creator: 'Orion',
    partCount: o.partCount === undefined ? model?.instances.length ?? 0 : o.partCount, ...(model ? { model } : {}), ...(o.cover ? { photos: ['cover-1', 'photo-2'] } : {}),
    ...(o.cta !== undefined ? { cta: o.cta } : {}), ...(o.durationS ? { durationS: o.durationS } : {}),
  }).snapshot;
};
const ctxOf = (m: ModelInfo | null): { models: Record<string, ModelInfo> } => ({ models: m ? { m } : {} });
const sec = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((x) => Math.round((x.durationFrames / FPS) * 100) / 100);
const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
const textsAt = (s: ProjectSnapshot, f: number, m: ModelInfo | null = PLAIN) => evaluate(s, f, ctxOf(m))!.overlays.filter((o) => o.kind === 'text').map((o) => o.text);

describe('Instructions Teaser (retired): the template as old projects rebuild it', () => {
  it('is a 15 s v3 template of the instructions purpose, six summarized sections, the model as its one hard need — and Mood / Feel / sound defaults', () => {
    const t = sourceTemplate(SLUG)!; const meta = templateMetaOf(t); // 지운 템플릿의 정의 그대로
    expect(t.slug).toBe(SLUG);
    expect(t.durationS).toBe(15); expect(t.scenes).toHaveLength(6); expect(t.scenes.reduce((n, x) => n + x.seconds, 0)).toBeCloseTo(15, 6);
    expect(t.purpose).toBe('instructions'); expect(t.listed).toBe('v3'); expect(t.modelInfo).toBe(true);
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model']);
    expect(meta.defaults).toMatchObject({ atmosphere: 'pure', feel: 'balanced' }); expect(meta.defaults.sfx).toBeUndefined();
    expect(meta.skipChecks).toEqual(['rhythm']); expect(meta.outroDefault).toBe('on');
    // 화면 이름은 옛 Instructions Promo와 겹치지 않는다 (토스트 · 레일의 이름 찾기가 둘을 함께 잡지 않게)
    expect(t.name).not.toContain('Instructions Promo');
  });

  it('is retired: listed neither with the V3 switch nor without it, opens as Cinematic Assembly — and the old Instructions Promo (slug, 20 s, three scenes) rebuilds as it was', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).not.toContain(SLUG);
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain(SLUG); expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3').map((x) => x.slug));
    expect(MEDIA_TEMPLATES.some((x) => (x.slug as string) === SLUG || (x.slug as string) === 'instructions-promo-light')).toBe(false);
    for (const gone of [SLUG, 'instructions-promo-light']) {
      expect(resolveTemplateSlug(gone), gone).toBe('cinematic-assembly');
      expect(findTemplate(gone)?.name, gone).toBe('Cinematic Assembly');
      expect(retiredTemplateOf(gone), gone).toMatchObject({ slug: gone, to: 'cinematic-assembly' });
    }
    expect(retiredTemplateOf(SLUG)).toMatchObject({ name: 'Instructions Teaser' });
    const old = sourceTemplate('instructions-promo-light')!;
    expect([old.name, old.durationS, old.scenes.length]).toEqual(['Instructions Promo', 20, 3]);
    const s = buildProjectFromTemplate('instructions-promo-light', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', partCount: 10 }).snapshot;
    expect(s.templateSlug).toBe('instructions-promo-light'); expect(s.durationFrames).toBe(20 * FPS); expect(s.scenes).toHaveLength(3);
  });

  it('numbers live in the config file, not in the engine (TBD)', () => {
    expect(INSTRUCTIONS_CONFIG.seconds.total).toBe(15);
    expect(INSTRUCTIONS_CONFIG.ctaMaxChars).toBeGreaterThan(0);
    expect(INSTRUCTIONS_CTA_PRESETS).toContain(INSTRUCTIONS_DEFAULT_CTA);
    expect(INSTRUCTIONS_CTA_PRESETS).toEqual(['Get the instructions', 'Build it yourself', 'Available on Rebrickable', 'Free instructions available', 'Link in bio']);
  });
});

describe('Instructions Promo: what is shown depends on what you have', () => {
  const COMBOS: InstructionsFacts[] = [];
  for (const build of [true, false]) for (const cover of [true, false]) for (const facts of [true, false]) COMBOS.push({ build, cover, facts });

  it('the plan always adds up to 15 s, starts on the hero and ends on the closing card, for all eight combinations of build steps · cover · facts', () => {
    const total = secondsToFrames(15, FPS);
    for (const has of COMBOS) {
      const plan = instructionsPlan(total, FPS, has); const tag = JSON.stringify(has);
      expect(plan.reduce((n, p) => n + p.frames, 0), tag).toBe(total);
      expect(plan[0]!.role, tag).toBe('hero'); expect(plan.at(-1)!.role, tag).toBe('closing');
      expect(plan.at(-1)!.frames, tag).toBeGreaterThanOrEqual(secondsToFrames(ENDING_CONFIG.targetSeconds, FPS));
      expect(plan.every((p) => p.frames >= FPS), tag).toBe(true); // 장면은 적어도 1초
      const roles = plan.map((p) => p.role) as InstructionsRole[];
      // 정보가 있는 구간만 그 역할이 나온다 — 없으면 그 시간은 디테일 컷이 가져간다
      expect(roles.includes('build'), tag).toBe(has.build); expect(roles.includes('cover'), tag).toBe(has.cover); expect(roles.includes('facts'), tag).toBe(has.facts);
      expect(roles.filter((r) => r === 'detail').length, tag).toBe(INSTRUCTIONS_CONFIG.detailCuts + (has.build ? 0 : 2) + (has.cover ? 0 : 1) + (has.facts ? 0 : 1));
    }
  });

  it('with everything: hero 2 · close-ups 1.5 + 1.5 · build 3 · cover 2 · facts 2 · closing 3 seconds (the 15 s plan)', () => {
    const s = build({ model: STEPS, cover: true });
    expect(sec(s)).toEqual([2, 1.5, 1.5, 3, 2, 2, 3]);
    expect(sortedScenes(s.scenes).map((x) => x.name)).toEqual(['Hero', expect.any(String), expect.any(String), 'Build', 'Cover', 'Facts', 'Get the instructions']);
    expect(s.durationFrames).toBe(450); expect(validateSnapshot(s).ok).toBe(true);
    expect(s.templateSlug).toBe(SLUG);
  });

  it('without build steps there is no assemble track and nothing is invented: the 3 s become two more close-ups', () => {
    const s = build({ model: PLAIN, cover: true });
    expect(s.scenes.some((x) => x.animationTracks.length > 0)).toBe(false);
    expect(sortedScenes(s.scenes).some((x) => x.name === 'Build')).toBe(false);
    expect(sec(s)).toEqual([2, 1.5, 1.5, 1.5, 1.5, 2, 2, 3]); // hero · 4 close-ups · cover · facts · closing
    expect(validateSnapshot(s).ok).toBe(true);
  });

  it('without a cover photo there is no picture scene: the 2 s become a close-up (cover first, no cover)', () => {
    const withCover = build({ model: STEPS, cover: true }); const without = build({ model: STEPS });
    expect(withCover.scenes.filter((x) => x.kind === 'media').map((x) => x.assetRefs)).toEqual([['cover-1']]);
    expect(without.scenes.some((x) => x.kind === 'media')).toBe(false);
    expect(sec(without)).toEqual([2, 1.5, 1.5, 3, 2, 2, 3]); // 같은 길이 — 표지 자리에 디테일 컷
    expect(sortedScenes(without.scenes)[4]!.kind).toBe('model');
    expect(validateSnapshot(without).ok).toBe(true);
  });

  it('only a still photo is used as the cover, and the cover scene has no text over it', () => {
    const s = build({ model: STEPS, cover: true });
    const cover = sortedScenes(s.scenes).find((x) => x.kind === 'media')!;
    expect(cover.mediaMotion).not.toBeNull();
    const over = textClips(s).filter((c) => c.startFrame < cover.startFrame + cover.durationFrames && c.startFrame + c.durationFrames > cover.startFrame);
    expect(over).toEqual([]);
  });

  it('a line with no value is not on screen: no part count → no part-count line; the size comes from the model', () => {
    const none = build({ partCount: null }); const some = build({ partCount: 120 });
    expect(textClips(none).some((c) => c.text?.binding === 'part-count')).toBe(false);
    expect(textClips(some).some((c) => c.text?.binding === 'part-count')).toBe(true);
    const facts = (s: ProjectSnapshot) => sortedScenes(s.scenes).find((x) => x.name === 'Facts')!;
    const mid = (s: ProjectSnapshot) => facts(s).startFrame + Math.round(facts(s).durationFrames * 0.7);
    expect(textsAt(some, mid(some)).some((t) => /parts?$/.test(t ?? ''))).toBe(true);
    expect(textsAt(none, mid(none)).some((t) => /part/.test(t ?? ''))).toBe(false);
    expect(textsAt(none, mid(none)).some((t) => /×/.test(t ?? ''))).toBe(true); // 크기는 모델에서
  });
});

describe('Instructions Promo: a part of the real build', () => {
  it('slices the last real steps (never the first one), counted by parts and capped, and refuses to invent an order', () => {
    expect(buildSlice(PLAIN)).toBeNull(); expect(buildSlice(null)).toBeNull();
    const oneStep = modelInfoOf(PLAIN.bounds, PLAIN.instances.map((i) => ({ ...i, step: 1 })), { parts: PARTS }); expect(buildSlice(oneStep)).toBeNull(); // 단계가 하나뿐이면 순서가 없다
    const slice = buildSlice(STEPS)!;
    const all = [...new Set(STEPS.instances.map((i) => i.step!))].sort((a, b) => a - b);
    expect(slice.steps.every((n) => n > all[0]!)).toBe(true); expect(slice.steps.at(-1)).toBe(all.at(-1));
    expect(slice.targetIds).toEqual(slice.steps.map((n) => `step:${n}`));
    expect(slice.parts).toBeGreaterThan(0); expect(slice.parts).toBeLessThan(STEPS.instances.length);
    const big = buildSlice(BIG_STEPS)!;
    expect(big.parts).toBeLessThanOrEqual(INSTRUCTIONS_CONFIG.build.maxParts + 0); // 큰 모델은 움직이는 부품 수 상한 안
  });

  it('the build scene assembles only those late steps in real step order; earlier parts are already in place; every part is home at the end', () => {
    const s = build({ model: STEPS }); const sc = sortedScenes(s.scenes).find((x) => x.name === 'Build')!;
    const a = sc.animationTracks[0]!; const slice = buildSlice(STEPS)!;
    expect(a.kind).toBe('assemble'); expect(a.order).toBe('build-step'); expect(a.targetIds).toEqual(slice.targetIds); expect(a.maxMovingParts).toBe(INSTRUCTIONS_CONFIG.build.maxParts);
    expect(a.startFrame + a.durationFrames).toBeLessThanOrEqual(sc.durationFrames); // 장면 안에서 끝난다
    const ctx = ctxOf(STEPS); const target = new Set(STEPS.instances.filter((i) => slice.steps.includes(i.step!)).map((i) => i.id));
    const first = evaluate(s, sc.startFrame, ctx)!.model!; expect(first.orderSource).toBe('build-step');
    const early = STEPS.instances.filter((i) => !target.has(i.id));
    expect(early.every((i) => first.instances[i.id] === undefined)).toBe(true); // 앞 단계 부품은 움직이지도 숨지도 않고 놓여 있다
    expect([...target].some((id) => first.instances[id]?.visible === false)).toBe(true); // 마지막 단계 부품은 아직 안 붙었다
    const end = evaluate(s, sc.startFrame + sc.durationFrames - 1, ctx)!.model!;
    expect(Object.keys(end.instances)).toEqual([]); // 끝 프레임: 모든 부품이 제자리 (움직이거나 숨은 부품이 없다)
    expect(end.assembled).toBe(1);
    // 중간에는 일부가 날아다닌다
    const mid = evaluate(s, sc.startFrame + Math.round(sc.durationFrames * 0.5), ctx)!.model!;
    expect(Object.keys(mid.instances).length).toBeGreaterThan(0);
  });

  it('a big model moves at most the capped number of parts at once', () => {
    const s = build({ model: BIG_STEPS }); const sc = sortedScenes(s.scenes).find((x) => x.name === 'Build')!;
    const ctx = ctxOf(BIG_STEPS); let worst = 0;
    for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames; f += 3) worst = Math.max(worst, Object.values(evaluate(s, f, ctx)!.model!.instances).filter((v) => v.visible && v.offset.some((x) => x !== 0)).length);
    expect(worst).toBeLessThanOrEqual(INSTRUCTIONS_CONFIG.build.maxParts);
  });
});

describe('Instructions Promo: the closing line', () => {
  const ctaClips = (s: ProjectSnapshot) => s.tracks.find((t) => t.id === CTA_TRACK)?.clips ?? [];
  it('defaults to "Get the instructions"; a written line wins; a long one is cut; extra spaces are tidied', () => {
    expect(ctaClips(build())[0]!.text).toEqual({ binding: 'custom', content: 'Get the instructions' });
    expect(ctaClips(build({ cta: 'Link in bio' }))[0]!.text!.content).toBe('Link in bio');
    expect(ctaClips(build({ cta: '   Build   it  yourself ' }))[0]!.text!.content).toBe('Build it yourself');
    for (const p of INSTRUCTIONS_CTA_PRESETS) expect(instructionsCta(p)).toBe(p);
    const long = instructionsCta('x'.repeat(200)); expect(Array.from(long)).toHaveLength(INSTRUCTIONS_CONFIG.ctaMaxChars);
    expect(Array.from(instructionsCta('🧱'.repeat(100)))).toHaveLength(INSTRUCTIONS_CONFIG.ctaMaxChars); // 이모지가 둘로 잘리지 않는다
    expect(instructionsCta('  ')).toBe(INSTRUCTIONS_DEFAULT_CTA); expect(instructionsCta(null)).toBe(INSTRUCTIONS_DEFAULT_CTA);
  });

  it('is one call to action on the closing card: it takes the place of the work-address line, and only the last scene has it', () => {
    const s = build({ model: STEPS, cover: true }); const last = sortedScenes(s.scenes).at(-1)!;
    const cta = ctaClips(s); expect(cta).toHaveLength(1);
    expect(cta[0]!.startFrame).toBeGreaterThanOrEqual(last.startFrame); expect(textClips(s).some((c) => c.text?.binding === 'work-link')).toBe(false);
    const f = last.startFrame + last.durationFrames - 2;
    const shown = textsAt(s, f, STEPS);
    expect(shown).toEqual(expect.arrayContaining(['Gingerbread House', 'by Orion', 'Get the instructions']));
    expect(textsAt(s, 5, STEPS).some((t) => t === 'Get the instructions')).toBe(false); // 처음에는 보이지 않는다
  });

  it('every text clip sits inside the safe zone in all four aspect ratios', () => {
    for (const aspect of ASPECTS) {
      const s = build({ model: STEPS, cover: true, aspect, cta: 'Free instructions available' });
      for (const c of textClips(s)) expect(c.box ? safeZoneEdges(s.aspect, c.box) : [], `${aspect} ${c.id}`).toEqual([]);
      expect(validateSnapshot(s).ok, aspect).toBe(true);
    }
  });
});

describe('Instructions Promo: across models, ratios and lengths', () => {
  const MODELS: [string, ModelInfo | null][] = [['plain', PLAIN], ['steps', STEPS], ['big with steps', BIG_STEPS]];
  it('is a valid project for every model × aspect × cover × length, with scenes that add up and the closing card at the end', () => {
    for (const [name, model] of MODELS) for (const aspect of ASPECTS) for (const cover of [false, true]) for (const durationS of [15, 10, 30]) {
      const s = build({ model, aspect, cover, durationS }); const tag = `${name} ${aspect} cover:${cover} ${durationS}s`;
      const v = validateSnapshot(s); expect(v.ok, `${tag}: ${JSON.stringify(v)}`).toBe(true);
      const scenes = sortedScenes(s.scenes);
      expect(scenes.reduce((n, x) => n + x.durationFrames, 0), tag).toBe(s.durationFrames);
      expect(s.durationFrames, tag).toBe(secondsToFrames(durationS, FPS));
      expect(scenes.every((x) => x.durationFrames >= FPS), tag).toBe(true);
      expect(scenes.at(-1)!.name, tag).toBe('Get the instructions');
      expect(scenes.at(-1)!.durationFrames, tag).toBeGreaterThanOrEqual(Math.min(secondsToFrames(ENDING_CONFIG.targetSeconds, FPS), scenes.at(-1)!.durationFrames));
    }
  });

  it('has no safe-zone or error item in the project check, and no text over the model (the rhythm check is the one skipped)', () => {
    for (const [name, model] of MODELS) for (const aspect of ASPECTS) {
      const s = build({ model, aspect, cover: true }); const tag = `${name} ${aspect}`;
      const items = checkSnapshot(s);
      expect(items.filter((i) => i.code === 'safe-zone' || i.severity === 'error'), tag).toEqual([]);
      expect(textModelOverlaps(s, model!.bounds), tag).toEqual([]);
    }
  });

  it('a project with photos only (no model) still opens on photo scenes with the title and your line', () => {
    const s = buildProjectFromTemplate(SLUG, { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'T', creator: 'C', partCount: null }).snapshot;
    expect(validateSnapshot(s).ok).toBe(true); expect(s.scenes.every((x) => x.kind === 'media')).toBe(true);
  });
});

describe('Instructions Promo: Mood, Feel and switching', () => {
  it('takes any Mood and returns to its own look, staying valid', () => {
    const s = build({ model: STEPS, cover: true });
    for (const mood of ['midnight', 'pure', 'motorsport'] as const) {
      const r = applyAtmosphere(s, mood); expect(r.ok, mood).toBe(true);
      if (r.ok) { expect(validateSnapshot(r.snapshot).ok, mood).toBe(true); expect(r.snapshot.direction?.atmosphere, mood).toBe(mood); }
    }
  });

  it('the template text colour follows the Mood background: light text on Midnight and Motorsport, dark text on Pure — in every cut with text', () => {
    const s = build({ model: STEPS, cover: true });
    const colours = (x: ProjectSnapshot) => [...new Set(textClips(x).map((c) => c.textStyle?.color))];
    for (const [mood, colour] of [['midnight', '#ffffff'], ['pure', '#161616'], ['motorsport', '#ffffff']] as const) {
      const r = applyAtmosphere(s, mood); if (!r.ok) throw new Error(mood);
      expect(colours(r.snapshot), mood).toEqual([colour]);
    }
    // 같은 규칙이 Cinematic · Hero Reveal에도 (밝은 배경 = 검정, 어두운 배경 = 흰색)
    for (const slug of ['cinematic', 'hero-reveal'] as const) {
      const base = buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', partCount: 50, model: STEPS, hasBuildSteps: true }).snapshot;
      for (const [mood, colour] of [['midnight', '#ffffff'], ['pure', '#161616'], ['motorsport', '#ffffff']] as const) {
        const r = applyAtmosphere(base, mood); if (!r.ok) throw new Error(mood);
        expect(colours(r.snapshot), `${slug} ${mood}`).toEqual([colour]);
      }
    }
    // 사람이 고른 글자색은 그대로
    const firstId = textClips(s)[0]!.id;
    const own = { ...s, tracks: s.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.map((c) => (c.id === firstId && c.textStyle ? { ...c, textStyle: { ...c.textStyle, color: '#ff8800' } } : c)) })) };
    const r = applyAtmosphere(own, 'midnight'); if (!r.ok) throw new Error('midnight');
    expect(textClips(r.snapshot).filter((c) => c.textStyle?.color === '#ff8800')).toHaveLength(1);
  });

  it('switching from Cinematic Showcase to the template that replaces it keeps your own text and the work info, takes its own length; switching back works', () => {
    const from = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 120, model: STEPS, hasBuildSteps: true }).snapshot;
    const TO = 'cinematic-assembly' as const;
    const fresh = buildProjectFromTemplate(TO, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 120, model: STEPS, hasBuildSteps: true }).snapshot;
    const r = previewTemplateSwitchStyled(from, TO, { hasBuildSteps: true, model: STEPS });
    expect(r.snapshot.templateSlug).toBe(TO); expect(r.snapshot.durationFrames).toBe(fresh.durationFrames); expect(r.snapshot.work.title).toBe('Gingerbread House'); // 길이는 모델이 정한다 (15초 같은 고정 길이가 아니다)
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    const back = previewTemplateSwitchStyled(r.snapshot, 'cinematic-reveal', { hasBuildSteps: true, model: STEPS });
    expect(back.snapshot.templateSlug).toBe('cinematic-reveal'); expect(validateSnapshot(back.snapshot).ok).toBe(true);
    const titles = (x: ProjectSnapshot) => textClips(x).filter((c) => c.text?.binding === 'title').length;
    expect(titles(back.snapshot)).toBe(titles(from)); // 돌아와도 제목이 늘지 않는다 (처음 만든 것과 같은 수)
    expect(titles(r.snapshot)).toBe(titles(fresh));
    const own = applyTemplate(from, TO, 'keep-content', { hasBuildSteps: true, model: STEPS });
    expect(own.snapshot.templateSlug).toBe(TO);
  });
});
