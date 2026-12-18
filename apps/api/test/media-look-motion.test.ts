// Media Lab 템플릿 개편 S2 (순수): Make it yours의 Mood · Feel · Variant · 효과음 연산 (look-motion) —
// 고른 값만 저장하고, 템플릿을 바꿔도 남고, 안 고르면 direction에 아무것도 없고, 템플릿이 추천한 값은 장면에만 구워진다.
import { afterEach, describe, expect, it } from 'vitest';
import { TEMPLATE_TEXT_COLOR, buildProjectFromTemplate, MEDIA_TEMPLATES, type MediaTemplateSlug, type ProjectSnapshot } from '../src/lib/media-scene';
import { PUBLIC_ATMOSPHERES, applyAtmosphere, applyFeel, atmosphereConflicts, atmosphereOf, effectiveAtmosphere, effectiveFeel, feelOf, setSfx, setVariant, sfxOf, variantOf, variantsOf } from '../src/lib/media-scene/look-motion';
import { applyStyle, previewTemplateSwitchStyled, styleConflicts, styleOf } from '../src/lib/media-scene/style';
import { STYLE_CONFIG } from '../src/lib/media-direction-config';
import { TPLV3_SHELL_CONFIG } from '../src/lib/media-tplv3-shell-config';
import { ATMOSPHERES_FIRST_PUBLIC } from '../src/lib/media-template-v3-config';
import { registryEntry } from '../src/lib/media-scene/template-registry';

const build = (slug: MediaTemplateSlug) => buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461 }).snapshot;
const ok = (r: { ok: boolean; snapshot?: ProjectSnapshot }) => { expect(r.ok).toBe(true); return r.snapshot!; };
const bgs = (s: ProjectSnapshot) => [...new Set(s.scenes.map((x) => x.environment.background))];
const turn = (s: ProjectSnapshot) => s.scenes.filter((x) => x.kind === 'model' && x.cameraTrack.preset).map((x) => x.cameraTrack.options.turnDeg);

describe('Mood (direction.atmosphere)', () => {
  it('the three first-public moods all have a look, and the screen lists exactly those', () => {
    expect([...PUBLIC_ATMOSPHERES]).toEqual([...ATMOSPHERES_FIRST_PUBLIC]);
    for (const a of PUBLIC_ATMOSPHERES) expect(TPLV3_SHELL_CONFIG.atmosphere[a]).toBeTruthy();
  });

  it('picking a mood changes the backdrop and light of every scene and saves only the mood; Default puts the template look back and clears the saved value', () => {
    const s0 = build('cinematic-reveal');
    expect(s0.direction?.atmosphere).toBeUndefined();
    const pure = ok(applyAtmosphere(s0, 'pure'));
    expect(atmosphereOf(pure)).toBe('pure');
    expect(bgs(pure)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.pure!.background]);
    expect(pure.scenes.every((sc) => sc.environment.lighting.preset === TPLV3_SHELL_CONFIG.atmosphere.pure!.lighting.preset)).toBe(true);
    const back = ok(applyAtmosphere(pure, null));
    expect(atmosphereOf(back)).toBeNull();
    expect(back.scenes.map((x) => x.environment)).toEqual(s0.scenes.map((x) => x.environment));
    expect(back.direction).toBeUndefined(); // 아무것도 안 고른 것과 같다
    expect(applyAtmosphere(s0, 'nope' as never).ok).toBe(false);
  });

  it('a light mood turns the template’s white text dark (and back), so the title stays readable; a colour the person picked stays', () => {
    const s0 = build('satisfying-build-v2'); const colors = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => c.textStyle?.color));
    expect(new Set(colors(s0))).toEqual(new Set([TEMPLATE_TEXT_COLOR.dark]));
    const pure = ok(applyAtmosphere(s0, 'pure', { store: false })); expect(bgs(pure)).toEqual(['studio_light']); expect(new Set(colors(pure))).toEqual(new Set([TEMPLATE_TEXT_COLOR.light]));
    const mine: ProjectSnapshot = { ...s0, tracks: s0.tracks.map((t, i) => (t.type === 'text' && i === s0.tracks.findIndex((x) => x.type === 'text') ? { ...t, clips: t.clips.map((c) => ({ ...c, textStyle: { ...c.textStyle!, color: '#ff0000' } })) } : t)) };
    expect(colors(ok(applyAtmosphere(mine, 'pure'))).filter((c) => c === '#ff0000').length).toBeGreaterThan(0);
  });

  it('a background or light the person set by hand is a conflict (asked first); "keep mine" leaves it, "use the mood\'s" replaces it', () => {
    const s0 = build('cinematic-reveal');
    expect(atmosphereConflicts(s0, 'pure')).toEqual([]);
    const mine = { ...s0, scenes: s0.scenes.map((sc, i) => (i === 0 ? { ...sc, environment: { ...sc.environment, background: 'sunny' as const } } : sc)) };
    expect(atmosphereConflicts(mine, 'pure')).toEqual(['background']);
    const kept = ok(applyAtmosphere(mine, 'pure'));
    expect(kept.scenes[0]!.environment.background).toBe('sunny');
    expect(atmosphereOf(kept)).toBe('pure');
    const replaced = ok(applyAtmosphere(mine, 'pure', { replaceCustom: true }));
    expect(bgs(replaced)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.pure!.background]);
  });

  it('Style and Mood stack: the mood\'s backdrop wins over the style\'s, switching style keeps the mood and does not ask', () => {
    const pure = ok(applyAtmosphere(ok(applyStyle(build('cinematic-reveal'), 'premium-product')), 'pure'));
    expect(styleConflicts(pure, 'playful-build')).toEqual([]);
    const next = ok(applyStyle(pure, 'playful-build'));
    expect(styleOf(next)).toBe('playful-build');
    expect(atmosphereOf(next)).toBe('pure');
    expect(bgs(next)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.pure!.background]);
    // Default → the style's own backdrop
    expect(bgs(ok(applyAtmosphere(next, null)))).not.toEqual(bgs(next));
  });
});

describe('Feel (direction.motion.feel)', () => {
  it('Bold turns more than Calm, Balanced is the template look, and clearing Feel gives the template numbers back exactly', () => {
    const s0 = build('cinematic-reveal');
    const bold = ok(applyFeel(s0, 'bold')); const calm = ok(applyFeel(s0, 'calm'));
    expect(feelOf(bold)).toBe('bold'); expect(bold.direction?.motion).toEqual({ feel: 'bold' });
    const t0 = turn(s0).filter((n) => n !== 0);
    expect(t0.length).toBeGreaterThan(0);
    turn(bold).forEach((n, i) => expect(Math.abs(n)).toBeGreaterThanOrEqual(Math.abs(turn(s0)[i]!)));
    expect(turn(bold).reduce((a, b) => a + Math.abs(b), 0)).toBeGreaterThan(turn(calm).reduce((a, b) => a + Math.abs(b), 0));
    const cleared = ok(applyFeel(bold, null));
    expect(cleared.direction).toBeUndefined();
    turn(cleared).forEach((n, i) => expect(n).toBeCloseTo(turn(s0)[i]!, 6));
    expect(ok(applyFeel(s0, 'balanced')).direction?.motion).toEqual({ feel: 'balanced' }); // 고른 값은 Balanced여도 저장한다
    expect(applyFeel(s0, 'wild' as never).ok).toBe(false);
  });
});

describe('Variant · sound effects (saved only)', () => {
  it('no template defines a variant yet, so no variant can be saved; a name outside the template\'s list is refused', () => {
    const s0 = build('cinematic-reveal');
    expect(variantsOf(s0)).toEqual([]);
    expect(setVariant(s0, 'rain').ok).toBe(false);
    expect(variantOf(s0)).toBeNull();
    expect(ok(setVariant(s0, null)).direction).toBeUndefined();
  });

  it('sfx on / volume is saved and cleared with the direction left clean', () => {
    const s0 = build('cinematic-reveal');
    const on = ok(setSfx(s0, { on: true, volume: 0.4 }));
    expect(sfxOf(on)).toEqual({ on: true, volume: 0.4 });
    expect(sfxOf(ok(setSfx(s0, { on: false })))).toEqual({ on: false, volume: TPLV3_SHELL_CONFIG.sfxDefaultVolume });
    expect(ok(setSfx(on, null)).direction).toBeUndefined();
    expect(ok(setSfx(s0, { on: true, volume: 9 })).direction?.sfx?.volume).toBe(1);
  });
});

describe('switching templates keeps what the person chose', () => {
  it('Mood · Feel · sound effects survive a template change; a project that chose nothing still has no direction', () => {
    const slugs = MEDIA_TEMPLATES.filter((t) => registryEntry(t.slug)?.family !== 'photo').map((t) => t.slug);
    const from = build('cinematic-reveal');
    const to = slugs.find((x) => x !== 'cinematic-reveal' && x !== 'instructions-promo-light')!;
    const chosen = ok(setSfx(ok(applyFeel(ok(applyAtmosphere(from, 'motorsport')), 'bold')), { on: true }));
    const r = previewTemplateSwitchStyled(chosen, to, { hasBuildSteps: true });
    expect(atmosphereOf(r.snapshot)).toBe('motorsport');
    expect(feelOf(r.snapshot)).toBe('bold');
    expect(sfxOf(r.snapshot)?.on).toBe(true);
    expect(bgs(r.snapshot)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.motorsport!.background]);
    const plain = previewTemplateSwitchStyled(from, to, { hasBuildSteps: true });
    expect(plain.snapshot.direction?.atmosphere).toBeUndefined();
    expect(plain.snapshot.direction?.motion).toBeUndefined();
  });
});

describe('a template that recommends a Mood · Feel (S3 · S4 will): baked on the scenes, never saved', () => {
  const tpl = MEDIA_TEMPLATES.find((t) => t.slug === 'hero-reveal')!;
  const saved = { d: tpl.defaults };
  afterEach(() => { tpl.defaults = saved.d; });

  it('picking it paints the recommended mood and feel, saves nothing, the style switch does not mistake it for the person\'s own look, and Default returns to it', () => {
    tpl.defaults = { atmosphere: 'midnight', feel: 'bold' };
    const plain = build('hero-reveal');
    const r = previewTemplateSwitchStyled(build('cinematic-reveal'), 'hero-reveal', { hasBuildSteps: true });
    expect(r.snapshot.direction?.atmosphere).toBeUndefined();
    expect(r.snapshot.direction?.motion).toBeUndefined();
    expect(effectiveAtmosphere(r.snapshot)).toBe('midnight'); expect(effectiveFeel(r.snapshot)).toBe('bold');
    expect(bgs(r.snapshot)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.midnight!.background]);
    expect(turn(r.snapshot).reduce((a, b) => a + Math.abs(b), 0)).toBeGreaterThan(turn(plain).reduce((a, b) => a + Math.abs(b), 0));
    // 사람이 같은 Feel을 눌러도 두 번 곱하지 않는다
    expect(turn(ok(applyFeel(r.snapshot, 'bold'))).map((n) => Math.round(n * 1e6))).toEqual(turn(r.snapshot).map((n) => Math.round(n * 1e6)));
    // Style을 바꿔도 구운 Mood 배경을 "내가 고른 배경"으로 보지 않는다
    expect(styleConflicts(r.snapshot, 'playful-build')).toEqual([]);
    const styled = ok(applyStyle(r.snapshot, 'playful-build'));
    // 사람이 고른 Style은 템플릿이 추천하는 Mood보다 앞선다 (media-style: 모든 템플릿에서 배경 · 조명은 스타일 것)
    expect(bgs(styled)).toEqual([STYLE_CONFIG.styles['playful-build'].background]);
    // 사람이 Pure를 고르면 저장되고, Default를 고르면 추천(Midnight)으로 돌아간다
    const pure = ok(applyAtmosphere(r.snapshot, 'pure'));
    expect(atmosphereOf(pure)).toBe('pure');
    const dflt = ok(applyAtmosphere(pure, null));
    expect(atmosphereOf(dflt)).toBeNull();
    expect(bgs(dflt)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.midnight!.background]);
  });

  it('switching away from it strips the baked look, so the next template does not inherit it as "the person\'s background"', () => {
    tpl.defaults = { atmosphere: 'pure' };
    const baked = previewTemplateSwitchStyled(build('cinematic-reveal'), 'hero-reveal', { hasBuildSteps: true }).snapshot;
    expect(bgs(baked)).toEqual([TPLV3_SHELL_CONFIG.atmosphere.pure!.background]);
    const away = previewTemplateSwitchStyled(baked, 'cinematic-reveal', { hasBuildSteps: true }).snapshot;
    expect(bgs(away)).toEqual(bgs(build('cinematic-reveal')));
  });
});

describe('Variant follows the template list', () => {
  const tpl = MEDIA_TEMPLATES.find((t) => t.slug === 'hero-reveal')!;
  afterEach(() => { tpl.variants = undefined; });
  it('a chosen variant is saved when the template lists it, kept when the next template lists it too, and dropped when it does not', () => {
    tpl.variants = [{ slug: 'rain', name: 'Rain' }, { slug: 'layer', name: 'Layer' }];
    const s = ok(setVariant(build('hero-reveal'), 'rain'));
    expect(variantOf(s)).toBe('rain'); expect(s.direction?.motion).toEqual({ variant: 'rain' });
    expect(setVariant(s, 'wave').ok).toBe(false);
    expect(previewTemplateSwitchStyled(s, 'hero-reveal', { hasBuildSteps: true }).snapshot.direction?.motion?.variant).toBe('rain');
    const away = previewTemplateSwitchStyled(s, 'cinematic-reveal', { hasBuildSteps: true }).snapshot;
    expect(away.direction?.motion?.variant).toBeUndefined();
    expect(ok(setVariant(s, null)).direction?.motion).toBeUndefined();
  });
});
