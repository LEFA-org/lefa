// 편집기가 처음 보여 줄 프레임 (titleFrameOf, D5 ED01): 작품 이름 글자가 다 보이는 첫 프레임, 없으면 0
import { describe, expect, it } from 'vitest';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, evaluate, openFrameOf, titleFrameOf, type ProjectSnapshot } from '../src/lib/media-scene';

const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'], title: string | null = 'Gingerbread House') =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title, creator: 'Lefa Samples', partCount: 1461 }).snapshot;
const titleAt = (s: ProjectSnapshot, f: number) => {
  const ids = new Set(s.tracks.flatMap((t) => t.clips.filter((c) => c.text?.binding === 'title').map((c) => c.id)));
  return evaluate(s, f)!.overlays.find((o) => ids.has(o.clipId)) ?? null;
};

describe('titleFrameOf', () => {
  it.each(MEDIA_TEMPLATES.map((t) => t.slug))('%s: opens where the title is fully visible, and not a frame later', (slug) => {
    const s = build(slug);
    const f = titleFrameOf(s);
    const has = s.tracks.some((t) => t.type === 'text' && !t.hidden && t.clips.some((c) => c.text?.binding === 'title'));
    if (!has) { expect(f).toBe(0); return; }
    const ov = titleAt(s, f);
    expect(ov?.text).toBe('Gingerbread House');
    expect(ov!.opacity).toBeCloseTo(1, 5);
    for (let i = 0; i < f; i++) { const o = titleAt(s, i); expect(!o || o.opacity < 1).toBe(true); }
  });

  it('falls back to frame 0 without a title or with the title track hidden', () => {
    expect(titleFrameOf(build('cinematic-reveal', null))).toBe(0);
    const s = build('cinematic-reveal');
    expect(titleFrameOf({ ...s, tracks: s.tracks.map((t) => (t.type === 'text' ? { ...t, hidden: true } : t)) })).toBe(0);
    expect(titleFrameOf({ ...s, tracks: [] })).toBe(0);
  });
});

// 편집기가 처음 여는 재생 헤드 (openFrameOf): 사진 템플릿은 제목이 끝 장면에 있어 제목 프레임에서 열면 영상 한가운데에서 시작했다 → 처음에서 연다
describe('openFrameOf', () => {
  const photos = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const buildAny = (slug: (typeof MEDIA_TEMPLATES)[number]['slug']) => buildProjectFromTemplate(slug, {
    aspect: '9:16', hasModel: !MEDIA_TEMPLATES.find((t) => t.slug === slug)!.photoFirst, modelAssetId: 'm1', photos, title: 'My Build', creator: 'me', partCount: 100,
    before: 'p1', after: 'p5', photo: 'p1', photoDates: Object.fromEntries(photos.map((id, i) => [id, `2025-01-0${i + 1}`])),
  }).snapshot;

  it.each(MEDIA_TEMPLATES.map((t) => t.slug))('%s: opens inside the first scene, never later', (slug) => {
    const s = buildAny(slug);
    const first = [...s.scenes].sort((a, b) => a.startFrame - b.startFrame)[0]!;
    const f = openFrameOf(s);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThan(first.startFrame + first.durationFrames);
  });

  it.each(MEDIA_TEMPLATES.filter((t) => t.photoFirst).map((t) => t.slug))('%s (photo): the title is at or near the end, but the playhead still opens in the first scene', (slug) => {
    const s = buildAny(slug);
    const first = [...s.scenes].sort((a, b) => a.startFrame - b.startFrame)[0]!;
    expect(openFrameOf(s)).toBeLessThan(first.startFrame + first.durationFrames);
    if (titleFrameOf(s) >= first.startFrame + first.durationFrames) expect(openFrameOf(s)).toBe(0);
  });

  it('keeps the title frame when the title appears in the first scene, and falls back to 0 otherwise', () => {
    const s = build('cinematic-reveal');
    expect(openFrameOf(s)).toBe(titleFrameOf(s));
    expect(openFrameOf(build('cinematic-reveal', null))).toBe(0);
    expect(openFrameOf({ ...s, scenes: [], tracks: [] })).toBe(0);
    // 제목이 뒷장면에서 시작하면 (Build Timelapse · Before & After · Detail Reveal · Final Brick) 0
    for (const slug of ['build-timelapse', 'before-after', 'detail-reveal', 'final-brick'] as const) {
      const p = buildAny(slug);
      expect(titleFrameOf(p)).toBeGreaterThan(p.scenes[0]!.durationFrames);
      expect(openFrameOf(p)).toBe(0);
    }
  });
});
