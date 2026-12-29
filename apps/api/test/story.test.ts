// 스토리 쇼케이스의 순수 부분: 검증 · 게시할 내용 · 장면 찾기
import { describe, expect, it } from 'vitest';
import { findScene, mediaRefs, parseStory, STORY_LIMITS, visibleStory } from '../src/lib/story-config';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = {
  blocks: [
    { id: 's', type: 'statement', hidden: false, data: { text: 'Why', url: 'https://x', junk: 1 } },
    { id: 'd', type: 'detail', hidden: false, data: { points: [{ id: 'p1', title: 'Trunk', description: 'chain', mediaId: id(1), focus: { cx: 2, cy: 0.5, zoom: 99 } }, { id: 'empty' }] } },
    { id: 'h', type: 'technique', hidden: true, data: { text: 'HIDDEN', points: [{ id: 'p9', title: 'secret', mediaId: id(9) }] } },
    { id: 'e', type: 'journal', hidden: false, data: { entries: [] } },
    { id: 'v', type: 'video', hidden: false, data: { mediaId: id(3) } },
  ],
};
const parsed = () => { const r = parseStory(doc); if (!r.ok) throw new Error(r.error); return r.story; };

describe('story content', () => {
  it('keeps only known fields and clamps the focus', () => {
    const s = parsed();
    expect(s.blocks[0]!.data).toEqual({ title: '', text: 'Why' });
    expect(s.blocks[1]!.data.points![0]!.focus).toEqual({ cx: 1, cy: 0.5, zoom: STORY_LIMITS.zoom });
  });
  it('refuses duplicate ids, unknown types, long text, bad references and too many blocks', () => {
    const block = { id: 'a', type: 'statement', data: {} };
    for (const blocks of [
      [block, block], [{ ...block, type: 'html' }], [{ ...block, data: { text: 'x'.repeat(STORY_LIMITS.text + 1) } }],
      [{ id: 'a', type: 'video', data: { mediaId: '../../etc' } }], Array.from({ length: STORY_LIMITS.blocks + 1 }, (_, i) => ({ ...block, id: `b${i}` })),
      [{ id: 'a', type: 'detail', data: { points: [{ id: 'p' }, { id: 'p' }] } }],
    ]) expect(parseStory({ blocks }).ok).toBe(false);
  });
  it('publishes only what is visible and filled', () => {
    const v = visibleStory(parsed());
    expect(v.blocks.map((b) => b.id)).toEqual(['s', 'd', 'v']);
    expect(v.blocks[1]!.data.points!.map((p) => p.id)).toEqual(['p1']);
    expect(JSON.stringify(v)).not.toMatch(/HIDDEN|secret|000000000009/);
    expect(mediaRefs(v)).toEqual({ images: [id(1)], videos: [id(3)] });
  });
  it('does not move a removed scene to another one', () => {
    const { blocks } = parsed();
    expect(findScene(blocks, 'd', 'p1')?.index).toBe(0);
    expect(findScene(blocks, 'd', 'gone')).toBeNull();
    expect(findScene(blocks, 'h', 'p1')).toBeNull();
  });
});
