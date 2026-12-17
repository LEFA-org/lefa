// Studio IA v2 S6 · 작품에서 Media Lab으로 들어오는 주소 (lib/media-entry-config): 모르는 값은 버리고, 돌아갈 주소는 서버가 만들고, 사진 id는 모양만 본다
import { describe, expect, it } from 'vitest';
import { ENTRY_PRESETS, cleanEntry, cleanMediaIds, entryBack, entryKind, entryTemplate, parseEntry } from '../src/lib/media-entry-config';
import { PHOTOS_MAX } from '../src/lib/media-project-config';

const W = '3f2b8a6e-1c4d-4e5f-9a0b-1c2d3e4f5a6b';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('parseEntry', () => {
  it('reads source=work, the work, the intent, the origin and the chosen photos', () => {
    expect(parseEntry({ source: 'work', work: W, intent: 'cover', origin: 'publish', media: `${id(1)},${id(2)}` }))
      .toEqual({ workId: W, intent: 'cover', origin: 'publish', mediaIds: [id(1), id(2)] });
  });

  it('is not an entry without source=work, a uuid work or a known intent — old addresses stay as they were', () => {
    expect(parseEntry({ work: W, intent: 'cover' })).toBeNull();
    expect(parseEntry({ source: 'sample', work: W, intent: 'cover' })).toBeNull();
    expect(parseEntry({ source: 'work', work: W })).toBeNull();
    expect(parseEntry({ source: 'work', work: W, intent: 'poster' })).toBeNull();
    expect(parseEntry({ source: 'work', work: 'https://evil.example/', intent: 'cover' })).toBeNull();
    expect(parseEntry({ source: 'work', work: `${W}x`, intent: 'promo' })).toBeNull();
  });

  it('drops an unknown origin (showcase instead) and never takes a return address from the URL', () => {
    const e = parseEntry({ source: 'work', work: W, intent: 'promo', origin: 'https://evil.example', back: '//evil.example', flow: 'v2' } as never)!;
    expect(e.origin).toBe('showcase');
    expect(Object.keys(e).sort()).toEqual(['intent', 'mediaIds', 'origin', 'workId']);
    expect(entryBack(e.workId, e.origin)).toBe(`/studio/projects/${W}?tab=showcase`);
    expect(entryBack(W, 'publish')).toBe(`/studio/projects/${W}?tab=publish`);
    expect(entryBack(W, 'media')).toBe(`/studio/projects/${W}?tab=showcase`);
  });

  it('photo ids: uuids only, lower case, each once, at most PHOTOS_MAX', () => {
    expect(cleanMediaIds(` ${id(1).toUpperCase()},junk,,${id(1)},${id(2)},${id(5)};drop table`)).toEqual([id(1), id(2)]);
    expect(cleanMediaIds(Array.from({ length: PHOTOS_MAX + 5 }, (_, i) => id(i)))).toHaveLength(PHOTOS_MAX);
    expect(cleanMediaIds([id(3), 7, null, { id: id(4) }])).toEqual([id(3)]);
    expect(cleanMediaIds(undefined)).toEqual([]);
    expect(cleanMediaIds({ length: 1, 0: id(1) })).toEqual([]);
  });
});

describe('cleanEntry and entryTemplate', () => {
  it('keeps {intent, origin} only when both are known', () => {
    expect(cleanEntry({ intent: 'gallery', origin: 'media', extra: 1 })).toEqual({ intent: 'gallery', origin: 'media' });
    expect(cleanEntry({ intent: 'gallery' })).toBeNull();
    expect(cleanEntry({ intent: 'x', origin: 'showcase' })).toBeNull();
    expect(cleanEntry('cover')).toBeNull();
    expect(cleanEntry(null)).toBeNull();
  });

  it('starting aspect: covers and gallery images are square (the 4:3 card crop keeps most of them), promos are 9:16', () => {
    expect([ENTRY_PRESETS.cover.aspect, ENTRY_PRESETS.gallery.aspect, ENTRY_PRESETS.promo.aspect]).toEqual(['1:1', '1:1', '9:16']);
  });

  it('a photo template only when photos were picked: a still starts from that photo, a promo from the template that fits the count', () => {
    expect(entryTemplate('cover', 0)).toBeNull(); // 고르지 않음 · 모델만 · 동영상만 → 기본 규칙 (서버가 표지 한 장을 담는다)
    expect(entryTemplate('promo', 0)).toBeNull();
    expect(entryTemplate('cover', 1)).toBe('detail_reveal');
    expect(entryTemplate('gallery', 4)).toBe('detail_reveal');
    expect(entryTemplate('promo', 1)).toBe('detail_reveal');
    expect(entryTemplate('promo', 2)).toBe('before_after');
    expect(entryTemplate('promo', 5)).toBe('build_timelapse');
  });
});

describe('entryKind (image mode)', () => {
  it('a cover or gallery image is made as an image, a promo as a video — the wizard skips its Type step', () => {
    expect([entryKind('cover'), entryKind('gallery'), entryKind('promo')]).toEqual(['image', 'image', 'video']);
  });
});
