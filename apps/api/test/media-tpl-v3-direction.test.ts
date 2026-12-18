// Media Lab 템플릿 개편 S1 (순수): direction의 새 선택 필드(atmosphere · motion · sfx)와 보존표 DIRECTION_CARRY —
// 모든 키가 carry/drop으로 분류돼야 컴파일되고, 사람이 고른 값은 템플릿을 바꿔도 남고, 아무것도 안 골랐으면 direction이 생기지 않는다. 옛 스냅샷은 그대로 맞다
import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_SLUGS, FEEL_SLUGS } from '../src/lib/media-template-v3-config';
import { CARRIED_KEYS, DIRECTION_CARRY, DIRECTION_KEYS, DROPPED_KEYS, carriedDirection, buildProjectFromTemplate, validateSnapshot, type DirectionCarry, type MediaTemplateSlug, type ProjectDirection, type ProjectSnapshot } from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';

const build = (slug: MediaTemplateSlug, o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o }).snapshot;
const withDir = (s: ProjectSnapshot, direction: ProjectDirection): ProjectSnapshot => ({ ...s, direction });
const CHOSEN: ProjectDirection = { frontYawDeg: 30, style: 'playful-build', atmosphere: 'pure', motion: { feel: 'bold', variant: 'rain' }, sfx: { on: true, volume: 0.5 } };

describe('DIRECTION_CARRY: every direction key is classified', () => {
  it('the table has exactly the keys of ProjectDirection (a missing or extra key fails to compile), and each is carry or drop', () => {
    // 컴파일 시험: 표는 Record<keyof ProjectDirection, …> — 키가 더 있는 모양으로는 못 쓴다, 줄어든 모양으로도 못 쓴다
    // @ts-expect-error a table that also lists a key ProjectDirection doesn't have is not the carry table
    const _extra: Record<keyof ProjectDirection | 'notAKey', DirectionCarry> = DIRECTION_CARRY; void _extra;
    // @ts-expect-error a direction key left out of the carry table is a compile error
    const _missing: Record<Exclude<keyof ProjectDirection, 'sfx'>, DirectionCarry> & { sfx: DirectionCarry } = { ...DIRECTION_CARRY, sfx: undefined }; void _missing;
    expect([...DIRECTION_KEYS].sort()).toEqual(['atmosphere', 'buildFirst', 'builtWhileConverting', 'frontYawDeg', 'motion', 'poi', 'sfx', 'shots', 'story', 'style', 'tourLayout', 'visualBuild']);
    for (const k of DIRECTION_KEYS) expect(['carry', 'drop'], k).toContain(DIRECTION_CARRY[k]);
    expect([...CARRIED_KEYS].sort()).toEqual(['atmosphere', 'buildFirst', 'frontYawDeg', 'motion', 'sfx', 'style', 'visualBuild']);
    expect([...DROPPED_KEYS].sort()).toEqual(['builtWhileConverting', 'poi', 'shots', 'story', 'tourLayout']);
  });

  it('carriedDirection keeps the carried keys only, always has the front, and adds nothing for a project that chose nothing', () => {
    const all: ProjectDirection = { ...CHOSEN, shots: [], poi: [], builtWhileConverting: true, tourLayout: 'walk', buildFirst: true, visualBuild: false };
    expect(carriedDirection(all)).toEqual({ ...CHOSEN, buildFirst: true, visualBuild: false });
    expect(carriedDirection(undefined)).toEqual({ frontYawDeg: null });
    expect(carriedDirection({ frontYawDeg: null })).toEqual({ frontYawDeg: null });
    expect(carriedDirection({ frontYawDeg: null, style: null })).toEqual({ frontYawDeg: null, style: null });
  });
});

describe('the new direction fields in the snapshot', () => {
  it('an old snapshot (no new fields) still validates, and so does one with all of them — which survives a JSON round trip unchanged', () => {
    const old = build('cinematic-reveal');
    expect(validateSnapshot(JSON.parse(JSON.stringify(withDir(old, { frontYawDeg: null, style: 'premium-product', buildFirst: true })))).ok).toBe(true);
    expect(validateSnapshot(old).ok).toBe(true);
    const next = withDir(old, CHOSEN);
    const r = validateSnapshot(JSON.parse(JSON.stringify(next)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.snapshot.direction).toEqual(CHOSEN);
    for (const a of ATMOSPHERE_SLUGS) expect(validateSnapshot(withDir(old, { frontYawDeg: null, atmosphere: a })).ok, a).toBe(true);
    for (const f of FEEL_SLUGS) expect(validateSnapshot(withDir(old, { frontYawDeg: null, motion: { feel: f } })).ok, f).toBe(true);
    expect(validateSnapshot(withDir(old, { frontYawDeg: null, motion: {}, sfx: { on: false } })).ok).toBe(true);
  });

  it('rejects values nothing could have saved: unknown Mood or Feel, a messy variant name, a bad volume', () => {
    const old = build('cinematic-reveal');
    const bad = (d: unknown) => { const r = validateSnapshot({ ...old, direction: { frontYawDeg: null, ...(d as object) } }); return r.ok ? [] : r.issues.map((i) => i.path); };
    expect(bad({ atmosphere: 'neon' })).toEqual(['direction.atmosphere']);
    expect(bad({ motion: { feel: 'wild' } })).toEqual(['direction.motion.feel']);
    expect(bad({ motion: { variant: 'Radial View' } })).toEqual(['direction.motion.variant']);
    expect(bad({ motion: { variant: '' } })).toEqual(['direction.motion.variant']);
    expect(bad({ motion: { variant: 'x'.repeat(41) } })).toEqual(['direction.motion.variant']);
    expect(bad({ motion: 'bold' })).toEqual(['direction.motion']);
    expect(bad({ sfx: { on: 'yes' } })).toEqual(['direction.sfx.on']);
    expect(bad({ sfx: { on: true, volume: 1.5 } })).toEqual(['direction.sfx.volume']);
    expect(bad({ sfx: true })).toEqual(['direction.sfx']);
  });
});

describe('switching the template keeps what the person chose (carry) and rebuilds the rest (drop)', () => {
  const chosen = withDir(build('cinematic-reveal'), { ...CHOSEN, shots: [], poi: [], builtWhileConverting: true });
  const kept = (slug: MediaTemplateSlug | 'blank') => previewTemplateSwitchStyled(chosen, slug, { hasBuildSteps: true, model: null }).snapshot.direction!;
  it.each(['hero-reveal', 'assembly-preview', 'instructions-promo-light', 'cinematic-reveal', 'blank'] as const)('→ %s', (slug) => {
    const d = kept(slug);
    expect(d.frontYawDeg).toBe(30); expect(d.style).toBe('playful-build');
    expect(d.atmosphere).toBe('pure'); expect(d.motion).toEqual({ feel: 'bold' }); // Variant는 템플릿마다 목록이 달라 새 템플릿에 같은 이름이 없으면 새 템플릿 기본으로 돌아간다 (S2 — look-motion setVariant) expect(d.sfx).toEqual({ on: true, volume: 0.5 });
    expect(d.builtWhileConverting).toBeUndefined(); expect(d.tourLayout).toBeUndefined();
  });
  it('a project where nothing was chosen gets no direction from a template switch (the template look)', () => {
    for (const slug of ['hero-reveal', 'instructions-promo-light', 'cinematic-reveal', 'blank'] as const) {
      expect(previewTemplateSwitchStyled(build('cinematic-reveal'), slug, { hasBuildSteps: true, model: null }).snapshot.direction?.atmosphere, slug).toBeUndefined();
    }
    const plain = previewTemplateSwitchStyled(build('cinematic-reveal'), 'instructions-promo-light', { hasBuildSteps: true, model: null }).snapshot;
    expect('direction' in plain).toBe(false);
  });
});
