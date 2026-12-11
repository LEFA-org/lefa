// 브랜드 프리셋 (ML-105) 순수 부분: 내용 검증(brand-data) · 프로젝트에 입히기(brand — 사람이 고친 값은 'all'일 때만) · 스냅샷 검증 · 템플릿 바꾸기에도 남는다
import { describe, expect, it } from 'vitest';
import { applyTemplate, buildProjectFromTemplate, safeZoneEdges, validateSnapshot, type Clip, type ProjectSnapshot } from '../src/lib/media-scene';
import { CTA_TRACK } from '../src/lib/media-scene/ending';
import { BRAND_TRACKS, applyBrand, brandRole, styleTouched } from '../src/lib/media-scene/brand';
import { BRAND_LIMITS, DEFAULT_BRAND, brandColor, cleanBrandName, validAppliedBrand, validateBrandData, type AppliedBrand, type BrandData } from '../src/lib/media-scene/brand-data';

const data = (o: Partial<BrandData> = {}): BrandData => ({ ...DEFAULT_BRAND, colors: ['#F2C94C', '#7cc4f2', '#e5674f'], titleWeight: 500, bodyWeight: 400, align: 'center', handle: '@brickmaker', outro: 'Instructions on Lefa', ...o });
const applied = (o: Partial<BrandData> = {}, logoAssetId: string | null = 'logo-asset', presetId: string | null = '7d4f4c2e-6a59-4d36-9d1e-1f1d2b0f6a11'): AppliedBrand => {
  const v = validateBrandData(data(o)); if (!v.ok) throw new Error('bad data');
  return { presetId, name: 'Yellow brand', data: v.data, logoAssetId };
};
const project = (logo: string | null = null): ProjectSnapshot => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'model', title: 'Moon base', creator: 'Mira', logoAssetId: logo }).snapshot;
const texts = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ t, c })));
const ok = (r: ReturnType<typeof applyBrand>) => { if (!r.ok) throw new Error(r.reason); return r; };

describe('brand data', () => {
  it('cleans good input: lower-case colours, trimmed one-line text, empty text as null', () => {
    const v = validateBrandData({ ...data(), colors: ['#ABCDEF'], handle: '  @maker \n  builds ', outro: '   ' });
    expect(v).toEqual({ ok: true, data: { colors: ['#abcdef'], font: 'wanted-sans', titleWeight: 500, bodyWeight: 400, align: 'center', handle: '@maker builds', outro: null } });
  });
  it('refuses what the picker can’t produce instead of guessing', () => {
    const bad = (x: Record<string, unknown>) => { const v = validateBrandData({ ...data(), ...x }); return v.ok ? [] : v.issues.map((i) => i.field); };
    expect(bad({ colors: [] })).toEqual(['colors']);
    expect(bad({ colors: ['#fff', '#000', '#111', '#222'] })).toEqual(['colors']);
    expect(bad({ colors: ['#ff000g'] })).toEqual(['colors']);
    expect(bad({ colors: ['red'] })).toEqual(['colors']);
    expect(bad({ font: 'Comic Sans' })).toEqual(['font']); // 사용자 글꼴은 받지 않는다
    expect(bad({ titleWeight: 600, bodyWeight: '400' })).toEqual(['titleWeight', 'bodyWeight']);
    expect(bad({ align: 'justify' })).toEqual(['align']);
    expect(bad({ handle: 'x'.repeat(BRAND_LIMITS.handleMax + 1) })).toEqual(['handle']);
    expect(bad({ outro: 'x'.repeat(BRAND_LIMITS.outroMax + 1) })).toEqual(['outro']);
    expect(bad({ handle: 42 })).toEqual(['handle']);
    expect(validateBrandData(null)).toMatchObject({ ok: false });
    expect(validateBrandData([])).toMatchObject({ ok: false });
  });
  it('names: trimmed, 1..40 characters', () => {
    expect(cleanBrandName('  Studio   red ')).toBe('Studio red');
    expect(cleanBrandName('')).toBeNull(); expect(cleanBrandName('   ')).toBeNull(); expect(cleanBrandName(7)).toBeNull();
    expect(cleanBrandName('x'.repeat(41))).toBeNull(); expect(cleanBrandName('x'.repeat(40))).toHaveLength(40);
  });
  it('colour roles fall back to the first colour', () => {
    const one = data({ colors: ['#111111'] });
    expect([brandColor(one, 'title'), brandColor(one, 'body'), brandColor(one, 'outro')]).toEqual(['#111111', '#111111', '#111111']);
    const three = data({ colors: ['#111111', '#222222', '#333333'] });
    expect([brandColor(three, 'title'), brandColor(three, 'body'), brandColor(three, 'outro')]).toEqual(['#111111', '#222222', '#333333']);
  });
  it('an applied brand record must be cleaned data — key order from jsonb doesn’t matter', () => {
    const a = applied();
    expect(validAppliedBrand(a)).toBe(true);
    expect(validAppliedBrand(JSON.parse(JSON.stringify({ logoAssetId: a.logoAssetId, data: { outro: a.data.outro, handle: a.data.handle, align: a.data.align, bodyWeight: 400, titleWeight: 500, font: 'wanted-sans', colors: a.data.colors }, name: a.name, presetId: a.presetId })))).toBe(true);
    expect(validAppliedBrand({ ...a, data: { ...a.data, colors: ['#FFFFFF'] } })).toBe(false); // 정리하지 않은 값
    expect(validAppliedBrand({ ...a, presetId: 'nope' })).toBe(false);
    expect(validAppliedBrand({ ...a, name: '' })).toBe(false);
    expect(validAppliedBrand({ ...a, presetId: null, logoAssetId: null })).toBe(true);
  });
});

describe('applying a brand', () => {
  it('styles template text by role, fills the closing line slot, adds the handle in the last scene, and puts the logo top right — one valid snapshot', () => {
    const s = project();
    const r = ok(applyBrand(s, applied(), 'unchanged'));
    expect(r.skipped).toBe(0);
    const v = validateSnapshot(r.snapshot); expect(v.ok).toBe(true);
    if (v.ok) expect(v.warnings.filter((w) => w.code === 'safe-zone')).toEqual([]);
    const title = texts(r.snapshot).find((x) => x.c.text?.binding === 'title')!.c;
    const sub = texts(r.snapshot).find((x) => x.c.text?.binding === 'creator')!.c;
    expect(title.textStyle).toMatchObject({ color: '#f2c94c', weight: 500, align: 'center', size: 72 });
    expect(sub.textStyle).toMatchObject({ color: '#7cc4f2', weight: 400, align: 'center', size: 36 });
    const last = [...s.scenes].sort((a, b) => a.order - b.order).at(-1)!;
    // 끝맺는 말은 엔딩 문구 줄(text-cta-1) 하나 — 따로 줄을 만들지 않는다
    expect(r.snapshot.tracks.some((t) => t.id === BRAND_TRACKS.outro)).toBe(false);
    const outro = r.snapshot.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!;
    const handle = r.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.handle)!.clips[0]!;
    expect(outro.startFrame >= last.startFrame && outro.startFrame + outro.durationFrames === last.startFrame + last.durationFrames).toBe(true);
    expect(outro).toMatchObject({ text: { binding: 'custom', content: 'Instructions on Lefa' }, textStyle: { color: '#e5674f', weight: 500 } });
    expect(handle).toMatchObject({ startFrame: last.startFrame, text: { content: '@brickmaker' }, textStyle: { color: '#7cc4f2', weight: 400 } });
    expect(safeZoneEdges('9:16', outro.box!)).toEqual([]); expect(safeZoneEdges('9:16', handle.box!)).toEqual([]);
    const logo = r.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.logo)!.clips[0]!;
    expect(logo).toMatchObject({ type: 'overlay', assetId: 'logo-asset', startFrame: last.startFrame });
    // 로고 상자와 글자 상자가 겹치지 않는다
    expect(handle.box!.x + handle.box!.w).toBeLessThanOrEqual(logo.box!.x);
    expect(r.snapshot.assets).toContainEqual({ id: 'logo-asset', kind: 'image' });
    expect(r.snapshot.brand).toEqual(applied());
    // 원본은 그대로 (순수)
    expect(s.brand).toBeUndefined(); expect(s.tracks.some((t) => t.id === BRAND_TRACKS.outro)).toBe(false);
  });

  it('“only unchanged” skips text the person restyled; “all” changes it too', () => {
    const s = project();
    const title = texts(s).find((x) => x.c.text?.binding === 'title')!;
    const mine: ProjectSnapshot = { ...s, tracks: s.tracks.map((t) => (t.id !== title.t.id ? t : { ...t, clips: t.clips.map((c, i) => (i === 0 ? { ...c, textStyle: { ...c.textStyle!, color: '#00ff00' } } : c)) })) };
    const some = ok(applyBrand(mine, applied(), 'unchanged'));
    expect(some.skipped).toBe(1);
    const titles = some.snapshot.tracks.find((t) => t.id === title.t.id)!.clips;
    expect(titles[0]!.textStyle!.color).toBe('#00ff00'); // 고친 것은 그대로
    expect(titles[1]!.textStyle!.color).toBe('#f2c94c'); // 고치지 않은 것은 브랜드로
    const all = ok(applyBrand(mine, applied(), 'all'));
    expect(all.skipped).toBe(0);
    expect(all.snapshot.tracks.find((t) => t.id === title.t.id)!.clips[0]!.textStyle!.color).toBe('#f2c94c');
  });

  it('applying a second brand replaces what the first one set, but keeps closing words the person rewrote', () => {
    const first = ok(applyBrand(project(), applied(), 'unchanged')).snapshot;
    const edited: ProjectSnapshot = { ...first, tracks: first.tracks.map((t) => (t.id !== BRAND_TRACKS.handle ? t : { ...t, clips: t.clips.map((c) => ({ ...c, text: { binding: 'custom' as const, content: '@me-on-video' } })) })) };
    const second = ok(applyBrand(edited, applied({ colors: ['#ffffff', '#161616'], titleWeight: 700, bodyWeight: 500, align: 'left', handle: '@new', outro: 'Shop link in bio' }, 'logo-2'), 'unchanged'));
    expect(second.skipped).toBe(1); // 고친 손잡이
    const st = texts(second.snapshot).find((x) => x.c.text?.binding === 'title')!.c.textStyle!;
    expect(st).toMatchObject({ color: '#ffffff', weight: 700, align: 'left' }); // 지난 브랜드 값은 "고치지 않은 것"
    expect(second.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.handle)!.clips[0]!.text!.content).toBe('@me-on-video');
    expect(second.snapshot.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!.text!.content).toBe('Shop link in bio');
    expect(second.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.logo)!.clips[0]!.assetId).toBe('logo-2'); // 지난 브랜드의 로고는 바꾼다
    expect(second.snapshot.tracks.filter((t) => t.id === BRAND_TRACKS.logo)).toHaveLength(1);
    expect(validateSnapshot(second.snapshot).ok).toBe(true);
  });

  it('a brand without closing line or handle removes the ones the last brand added, and never removes a logo', () => {
    const first = ok(applyBrand(project(), applied(), 'unchanged')).snapshot;
    const r = ok(applyBrand(first, applied({ handle: null, outro: null }, null), 'unchanged'));
    expect(r.snapshot.tracks.some((t) => t.id === BRAND_TRACKS.outro || t.id === BRAND_TRACKS.handle)).toBe(false);
    expect(r.snapshot.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!.text!.binding).toBe('work-link'); // 지난번 브랜드가 채운 글은 비우면 주소 줄로
    expect(r.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.logo)!.clips[0]!.assetId).toBe('logo-asset');
  });

  it('a logo the person chose (the project logo) counts as changed', () => {
    const s = project('my-logo');
    const r = ok(applyBrand(s, applied(), 'unchanged'));
    expect(r.skipped).toBe(1);
    expect(r.snapshot.tracks.find((t) => t.id === BRAND_TRACKS.logo)!.clips[0]!.assetId).toBe('my-logo');
    expect(ok(applyBrand(s, applied(), 'all')).snapshot.tracks.find((t) => t.id === BRAND_TRACKS.logo)!.clips[0]!.assetId).toBe('logo-asset');
  });

  it('locked tracks are left alone and counted', () => {
    const s = project();
    const locked: ProjectSnapshot = { ...s, tracks: s.tracks.map((t, i) => (i === 0 ? { ...t, locked: true } : t)) };
    const before = locked.tracks[0]!.clips.map((c) => c.textStyle);
    const r = ok(applyBrand(locked, applied(), 'all'));
    expect(r.snapshot.tracks[0]!.clips.map((c) => c.textStyle)).toEqual(before);
  });

  it('survives a template change and the snapshot still validates', () => {
    const branded = ok(applyBrand(project(), applied(), 'unchanged')).snapshot;
    const switched = applyTemplate(branded, 'instructions-promo-light', 'keep-content').snapshot;
    expect(switched.brand).toEqual(branded.brand);
    expect(switched.tracks.find((t) => t.id === CTA_TRACK)!.clips.map((c) => c.text?.content)).toEqual(['Instructions on Lefa']); // 브랜드 끝맺는 말도 새 엔딩으로
    expect(validateSnapshot(switched).ok).toBe(true);
    expect(validateSnapshot({ ...switched, brand: { name: 'x' } }).ok).toBe(false);
    expect(validateSnapshot({ ...switched, brand: null }).ok).toBe(true);
  });

  it('roles and “changed” checks', () => {
    const clip = (binding: NonNullable<Clip['text']>['binding'], size: number) => ({ text: { binding, content: '' }, textStyle: { size, weight: 700 as const, color: '#ffffff', align: 'left' as const } });
    expect(brandRole({ id: 'track-text-title' }, clip('title', 72))).toBe('title');
    expect(brandRole({ id: 'x' }, clip('custom', 56))).toBe('outro');
    expect(brandRole({ id: 'x' }, clip('custom', 40))).toBe('body');
    expect(brandRole({ id: 'x' }, clip('part-count', 40))).toBe('body');
    expect(brandRole({ id: BRAND_TRACKS.handle }, clip('custom', 72))).toBe('body');
    expect(styleTouched({ size: 72, weight: 700, color: '#FFFFFF', align: 'left' }, 'title', null)).toBe(false);
    expect(styleTouched({ size: 72, weight: 400, color: '#ffffff', align: 'left' }, 'title', null)).toBe(true);
    expect(styleTouched({ size: 72, weight: 400, color: '#ffffff', align: 'left' }, 'title', { ...data(), titleWeight: 400 })).toBe(false);
    expect(styleTouched({ size: 36, weight: 500, color: '#ffffff', align: 'right' }, 'body', null)).toBe(true);
  });

  it('a project with no scenes can’t take a brand', () => {
    expect(applyBrand({ ...project(), scenes: [] }, applied()).ok).toBe(false);
  });
});

describe('brand wording', () => {
  it('every message the brand API can show, and the brand track names, have Korean and Japanese', async () => {
    const { CATALOGS } = await import('../../web/src/i18n');
    const { BRANDS_FULL, BRAND_NAME_ERROR } = await import('../src/lib/media-brands');
    const bad = (x: Record<string, unknown>) => { const v = validateBrandData({ ...data(), ...x }); return v.ok ? [] : v.issues.map((i) => i.error); };
    const lines = new Set([
      BRANDS_FULL, BRAND_NAME_ERROR, 'That brand preset wasn’t found.',
      ...bad({ colors: [], font: 'x', titleWeight: 1, align: 'x', handle: 'x'.repeat(99), outro: 'x'.repeat(99) }), ...bad({ handle: 1, outro: 1 }), ...(validateBrandData(null).ok ? [] : ['Reload the page and try again.']),
      'Closing line', 'Handle', 'Logo',
    ]);
    for (const lang of ['ko', 'ja'] as const) expect([...lines].filter((s) => !CATALOGS[lang][s]), lang).toEqual([]);
  });
});
