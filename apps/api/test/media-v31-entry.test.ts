// Media Lab v3.1 · 만들기 추천 (IA 4절) · 형식 분류 · 새 작업의 효과음 꺼짐 · 20초 · "연출용 순서" (순수 로직)
import { describe, expect, it } from 'vitest';
import { LENGTH_CONFIG } from '../src/lib/media-length-config';
import { initialSnapshot } from '../src/lib/media-project-save';
import { formatBlock, formatCatalog, formatOf, missingSteps, recommend, stagedOrder, type Material } from '../src/lib/media-recommend';
import { isTemplateSlug } from '../src/lib/media-project-config';
import { sfxSettingOf } from '../src/lib/media-scene/audio-events';

const m = (x: Partial<Material>): Material => ({ source: 'photos', model: 'none', photos: 0, videos: 0, audio: 0, records: 0, ...x });
const ids = (x: Partial<Material>) => recommend(m(x)).map((e) => e.id);

describe('recommend', () => {
  it('follows the table: at most two examples, the first is the best fit', () => {
    expect(ids({ photos: 1 })).toEqual(['cover-photo', 'web-tour']);
    expect(ids({ photos: 3 })).toEqual(['cards', 'story-video']);
    expect(ids({ source: 'work', photos: 4, records: 4 })).toEqual(['process-video', 'cards']);
    expect(ids({ source: 'work', model: 'steps' })).toEqual(['build-video', 'hero-photo']);
    expect(ids({ source: 'work', model: 'no-steps' })).toEqual(['hero-photo', 'turn-video']);
    expect(ids({ source: 'upload', model: 'unknown' })).toEqual(['showcase-video', 'hero-photo']);
    expect(ids({ videos: 1 })).toEqual(['clip-video']);
    expect(ids({})).toEqual([]);
  });
  it('a photo never comes with music or a second file, and every template it names exists', () => {
    expect(recommend(m({ photos: 1, audio: 1 })).some((e) => e.format === 'photo')).toBe(false);
    for (const x of [{ photos: 1 }, { photos: 3 }, { source: 'work' as const, records: 3 }, { model: 'no-steps' as const }, { videos: 1 }]) {
      for (const e of recommend(m(x))) if (e.template) expect(isTemplateSlug(e.template), e.template).toBe(true);
    }
  });
  it('says why something is missing and how to fix it', () => {
    expect(missingSteps(m({ model: 'no-steps' }))).toMatchObject({ action: 'turn-video' });
    expect(missingSteps(m({ model: 'steps' }))).toBeNull();
    expect(formatBlock('carousel', m({ source: 'work', model: 'steps' }))).toMatchObject({ action: 'add-photos' });
    expect(formatBlock('photo', m({ photos: 2 }))).toMatchObject({ action: 'add-photos' });
    expect(formatBlock('photo', m({ photos: 1 }))).toBeNull();
    expect(formatBlock('video', m({ source: 'work', model: 'steps' }))).toBeNull();
  });
  it('lists every format with what is missing, and only names templates that exist', () => {
    const items = (x: Partial<Material>, loops = true) => formatCatalog(m(x), { loops }).flatMap((g) => g.items);
    const block = (x: Partial<Material>, id: string) => items(x).find((i) => i.id === id)?.block?.action ?? null;
    expect(block({ photos: 1 }, 'assembly')).toBe('add-model');
    expect(block({ photos: 1 }, 'loop')).toBe('add-model');
    expect(block({ photos: 1 }, 'cover')).toBeNull();
    expect(block({ photos: 2 }, 'thumbnail')).toBe('add-photos');
    expect(block({ source: 'work', model: 'no-steps' }, 'assembly')).toBe('turn-video');
    expect(block({ source: 'work', model: 'steps' }, 'story')).toBe('add-photos');
    expect(block({ source: 'work', model: 'steps' }, 'cards')).toBe('add-photos');
    expect(items({ photos: 1 }, false).some((i) => i.id === 'loop')).toBe(false);
    for (const x of [{ photos: 1 }, { photos: 3 }, { source: 'work' as const, model: 'steps' as const }]) {
      for (const i of items(x)) if (i.template) expect(isTemplateSlug(i.template), i.template).toBe(true);
    }
  });
  it('derives the format from kind and template', () => {
    expect(formatOf({ kind: 'image', template: 'blank' })).toBe('photo');
    expect(formatOf({ kind: 'video', template: 'photo_carousel' })).toBe('carousel');
    expect(formatOf({ kind: 'video', template: 'photo-carousel' })).toBe('carousel');
    expect(formatOf({ kind: 'video', template: 'cinematic_reveal' })).toBe('video');
  });
});

describe('new video projects', () => {
  const seed = (template: string) => ({ project: { kind: 'video' as const, aspect: '9:16' as const, durationS: 18, template, title: 'T', model: null, brand: null,
    assets: [] }, modelAssetId: null, creator: 'c' });
  it('start with sound effects off, even on templates that turn them on', () => {
    const s = initialSnapshot({ ...seed('cinematic'), quiet: true });
    expect(s.templateSlug).toBe('cinematic');
    expect(sfxSettingOf(s).on).toBe(false);
    // 저장된 작업(효과음 값이 없는 스냅샷)은 템플릿 값을 그대로 읽는다
    const { direction: _d, ...saved } = s;
    expect(sfxSettingOf(saved as typeof s).on).toBe(true);
  });
  it('leaves a job made before that rule as the template says, even if it was never saved', () => {
    expect(sfxSettingOf(initialSnapshot(seed('cinematic'))).on).toBe(true);
  });
  it('offers 20 seconds without changing the default', () => {
    expect(LENGTH_CONFIG.targetChoices).toContain(20);
  });
});

describe('stagedOrder', () => {
  const scenes = (kind: 'assemble' | 'highlight') => ({ scenes: [{ animationTracks: [{ kind }] }] }) as never;
  it('marks an assembly video of a model without real steps, and nothing else', () => {
    expect(stagedOrder(scenes('assemble'), false)).toBe(true);
    expect(stagedOrder(scenes('assemble'), true)).toBe(false);
    expect(stagedOrder(scenes('assemble'), null)).toBe(false);
    expect(stagedOrder(scenes('highlight'), false)).toBe(false);
  });
});
