// 편집기가 처음 보여 줄 프레임 (titleFrameOf, D5 ED01): 작품 이름 글자가 다 보이는 첫 프레임, 없으면 0
import { describe, expect, it } from 'vitest';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, evaluate, titleFrameOf, type ProjectSnapshot } from '../src/lib/media-scene';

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
    const has = s.tracks.some((t) => t.type === 'text' && t.clips.some((c) => c.text?.binding === 'title'));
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
