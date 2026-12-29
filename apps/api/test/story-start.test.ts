// 스토리 시작 흐름의 순수 부분: 답 → 전시 구성 블록. 빈 답 · 건너뛴 질문은 블록을 만들지 않고, 저장 검증(parseStory)과 게시 내용(visibleStory)을 그대로 지난다
import { describe, expect, it } from 'vitest';
import { parseStory, STORY_ENTRY_PHOTOS, visibleStory, type StoryPoint } from '../src/lib/story-config';
import { buildStory, type StartAnswers, type StartIds } from '../src/lib/story-start-config';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids: StartIds = { why: id(1), tour: id(2), making: id(3), entry: id(4) };
const empty: StartAnswers = { why: '', points: [], how: '', photos: [], journal: [], skipped: {} };
const point = (n: number, photo: number): StoryPoint => ({ id: id(100 + n), title: `Spot ${n}`, description: '', alt: '', mediaId: id(photo), focus: { cx: 0.2, cy: 0.8, zoom: 3 } });
const full: StartAnswers = {
  why: '  I watched elephants.  ', points: [point(1, 11), point(2, 12), point(3, 11)], how: 'Links instead of joints', photos: [id(11), id(12)],
  journal: [{ journalId: id(50), date: '2026-03-02', title: 'Chain trunk', text: '', mediaIds: [] }], skipped: {},
};

describe('story start: answers to blocks', () => {
  it('makes no block for empty or blank answers', () => {
    expect(buildStory(empty, ids, 'Up close').blocks).toEqual([]);
    expect(buildStory({ ...empty, why: '   ', how: '\n' }, ids, 'Up close').blocks).toEqual([]);
  });

  it('keeps spot order across photos, uses the tapped place as the zoom middle and passes the saved-story checks', () => {
    const story = buildStory(full, ids, 'Up close');
    expect(story.blocks.map((b) => b.type)).toEqual(['statement', 'detail', 'journal']);
    expect(story.blocks[0]!.data.text).toBe('I watched elephants.');
    expect(story.blocks[1]!.data.points!.map((p) => p.mediaId)).toEqual([id(11), id(12), id(11)]);
    expect(story.blocks[1]!.data.points![0]!.focus).toEqual({ cx: 0.2, cy: 0.8, zoom: 3 });
    expect(story.blocks[2]!.data.entries!.map((e) => [e.text, e.mediaId, e.journalId])).toEqual([['Links instead of joints', id(11), undefined], ['', null, id(50)]]);
    const parsed = parseStory(story);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(visibleStory(parsed.story).blocks).toHaveLength(3);
  });

  it('leaves out skipped questions and limits the chosen photos', () => {
    expect(buildStory({ ...full, skipped: { why: true, making: true } }, ids, 'Up close').blocks.map((b) => b.type)).toEqual(['detail']);
    const many = buildStory({ ...empty, photos: Array.from({ length: STORY_ENTRY_PHOTOS + 3 }, (_, i) => id(200 + i)) }, ids, 'Up close');
    expect(many.blocks[0]!.data.entries![0]!.mediaIds).toHaveLength(STORY_ENTRY_PHOTOS);
  });
});
