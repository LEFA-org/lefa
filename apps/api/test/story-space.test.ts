// 선택형 3D 스토리의 순수 부분: 파서(읽기는 너그럽게 · 저장은 엄격하게) · 게시할 내용 · 편집 액션 · 버전 검증
import { describe, expect, it } from 'vitest';
import type { PartsFile } from '@lefa/model-package';
import { findScene, mapMedia, mediaRefs, mergeSpace, parseStory, storyHasContent, storyTexts, visibleStory, withoutPublishFields, withoutSpace, type StoryDoc } from '../src/lib/story-config';
import * as s from '../src/lib/story-space';
import { SCENE_PRESETS, STORY_SPACE_LIMITS } from '../src/lib/story-space-config';
import { verifyPoint, type PointSource } from '../src/lib/story-space-verify';
import { legacyStory } from './fixtures/story-legacy';
import { camera, point, REV, REV2, spaceStory, step } from './fixtures/story-space';

const M = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const read = (x: unknown) => { const p = parseStory(x); if (!p.ok) throw new Error(p.error); return p.story; };
const strict = (x: unknown) => parseStory(x, { strict: true });
const ok = (r: s.SpaceEdit) => { if (!r.ok) throw new Error(r.error); return r.doc; };
const doc = () => read(spaceStory(M));

// 손대기 전 코드의 출력 그대로 (키 순서까지)
const PARSED = '{"blocks":[{"id":"words","type":"statement","hidden":false,"data":{"title":"Why","text":"I watched elephants"}},{"id":"tour","type":"tour","hidden":true,"data":{"title":"","web":true,"model":false,"first":"web"}},{"id":"scenes","type":"scene","hidden":false,"data":{"title":"","text":"","points":[{"id":"trunk","title":"Trunk","description":"chain","alt":"","mediaId":"11111111-1111-4111-8111-111111111111","focus":{"cx":0.2,"cy":0.5,"zoom":2}}]}},{"id":"detail","type":"detail","hidden":false,"data":{"title":"","text":"","points":[]}},{"id":"tech","type":"technique","hidden":false,"data":{"title":"Joints","text":"Hidden studs","points":[]}},{"id":"log","type":"journal","hidden":false,"data":{"title":"","entries":[{"id":"e1","date":"2026-01-02","title":"Start","text":"First","mediaId":"11111111-1111-4111-8111-111111111111","mediaIds":["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"]}]}},{"id":"cmp","type":"compare","hidden":false,"data":{"title":"","text":"","beforeMediaId":"11111111-1111-4111-8111-111111111111","afterMediaId":"22222222-2222-4222-8222-222222222222","beforeFocus":null,"afterFocus":null,"beforeText":"Design","afterText":"Built"}},{"id":"vid","type":"video","hidden":false,"data":{"title":"","text":"","mediaId":null}},{"id":"rel","type":"related","hidden":false,"data":{"title":""}}]}';
const VISIBLE = '{"blocks":[{"id":"words","type":"statement","hidden":false,"data":{"title":"Why","text":"I watched elephants"}},{"id":"scenes","type":"scene","hidden":false,"data":{"title":"","text":"","points":[{"id":"trunk","title":"Trunk","description":"chain","alt":"","mediaId":"11111111-1111-4111-8111-111111111111","focus":{"cx":0.2,"cy":0.5,"zoom":2}}]}},{"id":"tech","type":"technique","hidden":false,"data":{"title":"Joints","text":"Hidden studs","points":[]}},{"id":"log","type":"journal","hidden":false,"data":{"title":"","entries":[{"id":"e1","date":"2026-01-02","title":"Start","text":"First","mediaId":"11111111-1111-4111-8111-111111111111","mediaIds":["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"]}]}},{"id":"cmp","type":"compare","hidden":false,"data":{"title":"","text":"","beforeMediaId":"11111111-1111-4111-8111-111111111111","afterMediaId":"22222222-2222-4222-8222-222222222222","beforeFocus":null,"afterFocus":null,"beforeText":"Design","afterText":"Built"}},{"id":"rel","type":"related","hidden":false,"data":{"title":""}}],"tourHidden":true}';

describe('old story documents', () => {
  it('read exactly as before, in both modes, without new keys', () => {
    for (const p of [parseStory(legacyStory()), strict(legacyStory())]) expect(p.ok && JSON.stringify(p.story)).toBe(PARSED);
    expect(JSON.stringify(visibleStory(read(legacyStory())))).toBe(VISIBLE);
    expect(JSON.stringify(withoutSpace(read(legacyStory())))).toBe(PARSED);
    expect(JSON.stringify(mergeSpace(read(legacyStory()), read(legacyStory())))).toBe(PARSED);
    expect(JSON.stringify(withoutPublishFields(read(legacyStory())))).toBe(PARSED);
  });
});

describe('parseStory with 3D points', () => {
  it('keeps the new fields in a fixed order and ignores unknown ones', () => {
    const d = read({ ...spaceStory(M), junk: 1, points: [{ ...point('p1', M), url: 'x' }, point('p2', M)] });
    expect(Object.keys(d)).toEqual(['blocks', 'points', 'tour', 'display3d']);
    expect(JSON.stringify(d)).not.toContain('"url"');
    expect(JSON.stringify(d)).not.toContain('junk');
    expect(d.blocks[1]!.data.pointIds).toEqual(['p1', 'p2']);
    // jsonb처럼 키 순서가 뒤섞여도 같은 글자열이 된다
    const shuffle = (v: unknown): unknown => Array.isArray(v) ? v.map(shuffle) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffle(x)])) : v;
    expect(JSON.stringify(read(shuffle(d)))).toBe(JSON.stringify(d));
    expect(JSON.stringify(read(d))).toBe(JSON.stringify(d));
  });

  it('keeps published-only fields', () => {
    const d = read({ ...spaceStory(M), model: { revisionId: REV }, points: [point('p1', M, { gate: 'capture' }), point('p2', M)] });
    expect(d.model).toEqual({ revisionId: REV });
    expect(d.points![0]!.gate).toBe('capture');
    const plain = withoutPublishFields(d);
    expect(plain.model).toBeUndefined();
    expect('gate' in plain.points![0]!).toBe(false);
  });

  it('drops only broken references when reading, and does not apply limits', () => {
    const many = Array.from({ length: STORY_SPACE_LIMITS.points + 3 }, (_, i) => point(`n${i}`, M, { title: 'x'.repeat(200), source: { revisionId: REV, partIds: Array.from({ length: 300 }, (_, k) => String(k)) } }));
    const d = read({
      blocks: [{ id: 'b', type: 'scene', hidden: false, data: { pointIds: ['n0', 'n0', 'gone', 7, 'n1'] } }],
      points: [...many, point('n0', M), point('bad id', M), { ...point('nocam', M), view: null }],
      tour: { enabled: true, start: null, steps: [step('n0'), step('gone'), step('n0'), step('n1')] },
    });
    expect(d.points).toHaveLength(many.length);
    expect(d.points![0]!.title).toHaveLength(200);
    expect(d.points![0]!.source.partIds).toHaveLength(300);
    expect(d.blocks[0]!.data.pointIds).toEqual(['n0', 'n1']);
    expect(d.tour!.steps.map((x) => x.pointId)).toEqual(['n0', 'n1']);
  });

  it('rejects the same things when saving', () => {
    const base = spaceStory(M);
    const bad: [string, unknown][] = [
      ['too many points', { blocks: [], points: Array.from({ length: STORY_SPACE_LIMITS.points + 1 }, (_, i) => point(`n${i}`, M)) }],
      ['dup id', { blocks: [], points: [point('p1', M), point('p1', M)] }],
      ['clashes with a photo scene', { blocks: [{ id: 'b', type: 'scene', data: { points: [{ id: 'p1' }] } }], points: [point('p1', M)] }],
      ['long title', { blocks: [], points: [point('p1', M, { title: 'x'.repeat(61) })] }],
      ['parts', { blocks: [], points: [point('p1', M, { source: { revisionId: REV, partIds: ['a'] } })] }],
      ['dup parts', { blocks: [], points: [point('p1', M, { source: { revisionId: REV, partIds: ['1', '1'] } })] }],
      ['too many parts', { blocks: [], points: [point('p1', M, { source: { revisionId: REV, partIds: Array.from({ length: 201 }, (_, k) => String(k)) } })] }],
      ['revision', { blocks: [], points: [point('p1', M, { source: { revisionId: 'x', partIds: [] } })] }],
      ['fov', { blocks: [], points: [point('p1', M, { view: { ...camera(), fov: 101 } })] }],
      ['coord', { blocks: [], points: [point('p1', M, { view: { ...camera(), position: [2e6, 0, 0] } })] }],
      ['color', { blocks: [], points: [point('p1', M, { style: { color: 'red', outline: true, dim: 0.5 } })] }],
      ['dim', { blocks: [], points: [point('p1', M, { style: { color: null, outline: true, dim: 1 } })] }],
      ['capture', { blocks: [], points: [point('p1', M, { capture: { mediaId: 'x', revisionId: REV } })] }],
      ['unknown ref', { ...base, blocks: [{ id: 'b', type: 'scene', data: { pointIds: ['gone'] } }] }],
      ['dup ref', { ...base, blocks: [{ id: 'b', type: 'scene', data: { pointIds: ['p1', 'p1'] } }] }],
      ['scenes per block', { blocks: [{ id: 'b', type: 'scene', data: { points: Array.from({ length: 11 }, (_, i) => ({ id: `ph${i}` })), pointIds: ['p1', 'p2'] } }], points: base.points }],
      ['unknown step', { ...base, tour: { enabled: true, start: null, steps: [step('gone')] } }],
      ['hold', { ...base, tour: { enabled: true, start: null, steps: [{ ...step('p1'), holdMs: 100 }] } }],
      ['transition', { ...base, tour: { enabled: true, start: null, steps: [{ ...step('p1'), transitionMs: 9000 }] } }],
      ['points not a list', { blocks: [], points: {} }],
    ];
    for (const [name, value] of bad) expect(strict(value).ok, name).toBe(false);
    expect(strict(base).ok).toBe(true);
  });

  it('puts captures with the photos and point texts with the story texts', () => {
    const d = read({ blocks: [], points: [point('p1', M, { description: 'D', alt: 'A' })] });
    expect(mediaRefs(d).images).toEqual([M]);
    expect(mapMedia(d, () => M2).points![0]!.capture).toEqual({ mediaId: M2, revisionId: REV });
    expect(storyTexts(d)).toEqual(['Point p1', 'D', 'A']);
    expect(findScene(doc().blocks, 'scenes', 'p1')).toBeNull(); // 옛 장면 찾기는 사진 장면만
    expect(s.findSpacePoint(doc(), 'p2')).toMatchObject({ index: 1, point: { id: 'p2' } });
    expect(s.findSpacePoint(doc(), 'gone')).toBeNull();
    expect(s.findSpacePoint(read(legacyStory()), 'trunk')).toBeNull();
  });
});

describe('what gets published', () => {
  const block = (id: string, pointIds: string[], hidden = false) => ({ id, type: 'scene', hidden, data: { title: '', text: '', pointIds } });

  it('leaves out hidden points and points without a capture, and keeps blocks that still link one', () => {
    const d = visibleStory(read({ ...spaceStory(M), points: [point('p1', M), point('p2', M, { hidden: true }), point('p3', null)], blocks: [block('a', ['p1', 'p2']), block('b', ['p2', 'p3'])] }));
    expect(d.blocks.map((b) => [b.id, b.data.pointIds])).toEqual([['a', ['p1']]]);
    expect(d.points!.map((p) => p.id)).toEqual(['p1']);
    expect(d.tour).toBeUndefined(); // 장면이 하나뿐이면 투어는 나가지 않는다
    expect(d.display3d).toBe('live');
  });

  it('leaves out a point linked only from hidden blocks unless the tour shows it', () => {
    const points = [point('p1', M), point('p2', M), point('p3', M), point('free', M)];
    const blocks = [block('shown', ['p1']), block('hidden', ['p1', 'p2', 'p3'], true)];
    const off = visibleStory(read({ blocks, points }));
    expect(off.points!.map((p) => p.id)).toEqual(['p1', 'free']);
    const toured = visibleStory(read({ blocks, points, tour: { enabled: true, start: null, steps: [step('p1'), step('p2')] } }));
    expect(toured.points!.map((p) => p.id)).toEqual(['p1', 'p2', 'free']);
    expect(toured.tour!.steps.map((x) => x.pointId)).toEqual(['p1', 'p2']);
    // 꺼 둔 투어, 장면이 하나뿐인 투어는 나가지 않으니 세지 않는다
    for (const tour of [{ enabled: false, start: null, steps: [step('p1'), step('p2')] }, { enabled: true, start: null, steps: [step('p2')] }]) {
      expect(visibleStory(read({ blocks, points, tour })).points!.map((p) => p.id)).toEqual(['p1', 'free']);
    }
  });

  it('has content with points alone, and no new keys when nothing is public', () => {
    expect(storyHasContent(visibleStory(read({ blocks: [], points: [point('p1', M)] })))).toBe(true);
    const none = visibleStory(read({ blocks: [], points: [point('p1', M, { hidden: true })], display3d: 'live' }));
    expect(JSON.stringify(none)).toBe('{"blocks":[]}');
    expect(storyHasContent(none)).toBe(false);
  });

  it('merges the new fields of another copy by block id', () => {
    const next = read({ blocks: [{ id: 'scenes', type: 'scene', data: { text: 'new' } }, { id: 'other', type: 'scene', data: { text: 'x' } }], points: [point('z', M)] });
    const m = mergeSpace(next, doc());
    expect(m.points!.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(m.blocks.map((b) => b.data.pointIds)).toEqual([['p1', 'p2'], undefined]);
    expect(m.blocks[0]!.data.text).toBe('new');
    expect(Object.keys(m)).toEqual(['blocks', 'points', 'tour', 'display3d']);
  });
});

describe('edit actions', () => {
  const empty: StoryDoc = read({ blocks: [{ id: 'words', type: 'statement', data: { text: 't' } }, { id: 'cmp', type: 'compare', data: {} }] });

  it('adds a point with the defaults and changes it without touching the input', () => {
    const p = s.newPoint({ id: 'p1', revisionId: REV, view: camera(), title: 'Wheel' });
    expect(p).toMatchObject({ category: 'detail', hidden: false, use: 'live', capture: null, source: { revisionId: REV, partIds: [] }, style: { color: null, outline: true, dim: STORY_SPACE_LIMITS.dimDefault } });
    const before = JSON.stringify(empty);
    let d = ok(s.addPoint(empty, p));
    expect(JSON.stringify(empty)).toBe(before);
    expect(strict(d).ok).toBe(true);
    expect(s.addPoint(d, p).ok).toBe(false);
    d = ok(s.updateText(d, 'p1', { description: 'front left' }));
    d = ok(s.setCategory(d, 'p1', 'story'));
    d = ok(s.setParts(d, 'p1', ['7', '7', '8']));
    d = ok(s.setStyle(d, 'p1', { dim: 0.2, color: '#ff0000' }));
    d = ok(s.setHidden(d, 'p1', true));
    d = ok(s.retake(d, 'p1', { ...camera(), fov: 30 }, { mediaId: M, revisionId: REV }));
    expect(d.points![0]).toMatchObject({ title: 'Wheel', description: 'front left', category: 'story', hidden: true, source: { partIds: ['7', '8'] }, style: { color: '#ff0000', outline: true, dim: 0.2 }, view: { fov: 30 }, capture: { mediaId: M } });
    expect(ok(s.setParts(d, 'p1', [])).points![0]!.source.partIds).toEqual([]);
    for (const r of [s.updateText(d, 'p1', { title: 'x'.repeat(61) }), s.setParts(d, 'p1', ['x']), s.setStyle(d, 'p1', { dim: 2 }), s.retake(d, 'p1', { ...camera(), fov: 1 }, null), s.setHidden(d, 'gone', true)]) expect(r.ok).toBe(false);
  });

  it('stops at the point limit', () => {
    let d = empty;
    for (let i = 0; i < STORY_SPACE_LIMITS.points; i++) d = ok(s.addPoint(d, s.newPoint({ id: `n${i}`, revisionId: REV, view: camera() })));
    expect(s.addPoint(d, s.newPoint({ id: 'one-more', revisionId: REV, view: camera() }))).toEqual({ ok: false, error: 'You can’t add more scenes.' });
  });

  it('moves a point to another version', () => {
    let d = ok(s.useCapture(doc(), 'p1'));
    expect(d.points![0]!.use).toBe('capture');
    expect(ok(s.useLive(d, 'p1')).points![0]!.use).toBe('live');
    expect(ok(s.confirmPoint(d, 'p1', REV2)).points![0]).toMatchObject({ source: { revisionId: REV2, partIds: ['1', '2'] }, use: 'capture' });
    d = ok(s.relink(d, 'p1', { revisionId: REV2, partIds: ['9'], view: camera(), capture: { mediaId: M2, revisionId: REV2 } }));
    expect(d.points![0]).toMatchObject({ source: { revisionId: REV2, partIds: ['9'] }, capture: { mediaId: M2, revisionId: REV2 }, use: 'live' });
  });

  it('links, orders and unlinks blocks; removing a point clears every reference', () => {
    let d = doc();
    expect(s.linkPoint(d, 'words', 'p1').ok).toBe(false); // 이미 있다
    expect(s.linkPoint(empty, 'cmp', 'p1').ok).toBe(false);
    d = ok(s.linkPoint(d, 'words', 'p2'));
    d = ok(s.reorderPointIds(d, 'words', ['p2', 'p1']));
    expect(s.reorderPointIds(d, 'words', ['p2']).ok).toBe(false);
    expect(s.pointUsage(d, 'p2')).toEqual({ blockIds: ['words', 'scenes'], tourStep: 2 }); // 1부터
    d = ok(s.unlinkPoint(d, 'words', 'p2'));
    d = ok(s.unlinkPoint(d, 'words', 'p1'));
    expect('pointIds' in d.blocks[0]!.data).toBe(false);
    expect(d.points).toHaveLength(2);
    d = ok(s.removePoint(ok(s.removePoint(d, 'p1')), 'p2'));
    expect(d.points).toBeUndefined();
    expect('pointIds' in d.blocks[1]!.data).toBe(false);
    expect(d.tour!.steps).toEqual([]);
    expect(s.removeTour(d)).toMatchObject({ ok: true });
    expect('tour' in ok(s.removeTour(d))).toBe(false);
  });

  it('edits the tour and the public display', () => {
    let d = ok(s.removeTour(doc()));
    d = ok(s.setTourSteps(d, ['p2', 'p1']));
    expect(d.tour).toEqual({ enabled: false, start: null, steps: [{ pointId: 'p2', holdMs: 8000, transitionMs: 800 }, { pointId: 'p1', holdMs: 8000, transitionMs: 800 }] });
    d = ok(s.setStepTiming(d, 'p2', { holdMs: 3000 }));
    d = ok(s.setTourSteps(d, ['p1', 'p2']));
    expect(d.tour!.steps[1]).toEqual({ pointId: 'p2', holdMs: 3000, transitionMs: 800 });
    d = ok(s.enableTour(ok(s.setStartView(d, camera())), true));
    expect(d.tour).toMatchObject({ enabled: true, start: camera() });
    for (const r of [s.setTourSteps(d, ['p1', 'p1']), s.setTourSteps(d, ['gone']), s.setStepTiming(d, 'p2', { holdMs: 1 }), s.setStartView(d, { ...camera(), roll: 200 })]) expect(r.ok).toBe(false);
    expect('display3d' in ok(s.setDisplay3d(d, false))).toBe(false);
    expect(ok(s.setDisplay3d(d, true)).display3d).toBe('live');
    expect(strict(d).ok).toBe(true);
    expect(read(d)).toEqual(d);
  });
});

describe('editor helpers', () => {
  const fresh = (id: string) => s.newPoint({ id, revisionId: REV, view: camera(), title: id });

  it('changes the block list without dropping the 3D keys', () => {
    const d = doc();
    const next = s.withBlocks(d, [d.blocks[1]!]);
    expect(next.blocks.map((b) => b.id)).toEqual(['scenes']);
    expect([next.points, next.tour, next.display3d]).toEqual([d.points, d.tour, d.display3d]);
    expect(strict({ ...next, space: 1 }).ok).toBe(true);
    expect(d.blocks).toHaveLength(2);
  });

  it('applies edits in order and stops at the first one that fails', () => {
    const d = doc();
    expect(ok(s.chain(d, (x) => s.setCategory(x, 'p1', 'story'), (x) => s.setHidden(x, 'p1', true))).points![0]).toMatchObject({ category: 'story', hidden: true });
    expect(s.chain(d, (x) => s.setHidden(x, 'gone', true), (x) => s.setCategory(x, 'p1', 'story'))).toEqual({ ok: false, error: 'That scene is gone.' });
    expect(d.points![0]!.hidden).toBe(false);
  });

  it('puts a new scene in the document, and into the order only while the tour is off', () => {
    const off = ok(s.enableTour(doc(), false));
    expect(ok(s.putPoint(off, fresh('p3'))).tour).toEqual(off.tour);
    expect(ok(s.putPoint(off, fresh('p3'), 1600)).tour!.steps.map((x) => [x.pointId, x.holdMs, x.transitionMs]).at(-1)).toEqual(['p3', SCENE_PRESETS.holdDefaultMs, 1600]);
    const on = doc();
    const added = ok(s.putPoint(on, fresh('p3'), 1600));
    expect(added.points!.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(added.tour).toEqual(on.tour);
    expect(strict(added).ok).toBe(true);
  });

  it('replaces a saved scene in place and keeps its links and timing', () => {
    const d = doc();
    const next = ok(s.putPoint(d, { ...d.points![0]!, title: 'New title' }, 400));
    expect(next.points!.map((p) => [p.id, p.title])).toEqual([['p1', 'New title'], ['p2', 'Point p2']]);
    expect(next.blocks).toEqual(d.blocks);
    expect(next.tour!.steps.map((x) => x.transitionMs)).toEqual([400, 800]);
    expect(s.putPoint(d, { ...d.points![0]!, title: 'x'.repeat(61) }).ok).toBe(false);
  });

  it('lists only the scenes that still need a decision', () => {
    const points = [fresh('ok'), fresh('moved'), fresh('gone'), ok(s.setHidden(ok(s.addPoint({ blocks: [] }, fresh('hidden'))), 'hidden', true)).points![0]!, { ...fresh('picture'), use: 'capture' as const }, fresh('unchecked')];
    const statuses = [['ok', 'ok'], ['moved', 'changed'], ['gone', 'broken'], ['hidden', 'broken'], ['picture', 'broken']].map(([pointId, status]) => ({ pointId: pointId!, status: status as 'ok' | 'changed' | 'broken', captureStale: false }));
    expect(s.scenesToFix(points, statuses).map((x) => [x.point.id, x.status.status])).toEqual([['moved', 'changed'], ['gone', 'broken']]);
  });

  it('offers only values that the server accepts', () => {
    const { holdMs, transitionMs } = STORY_SPACE_LIMITS;
    for (const v of [...SCENE_PRESETS.holdMs, SCENE_PRESETS.holdDefaultMs]) expect(v >= holdMs[0] && v <= holdMs[1]).toBe(true);
    for (const v of SCENE_PRESETS.transitionMs) expect(v >= transitionMs[0] && v <= transitionMs[1]).toBe(true);
    for (const [color] of SCENE_PRESETS.colors) expect(s.setStyle(doc(), 'p1', { color }).ok).toBe(true);
    expect(SCENE_PRESETS.captureSize.width / SCENE_PRESETS.captureSize.height).toBeCloseTo(SCENE_PRESETS.captureAspect);
  });
});

describe('verifyPoint', () => {
  const tf = (x = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  const parts = (list: [string, number, number, number][]): PartsFile => ({
    colors: [], parts: [{ designation: '3001' }, { designation: '3002' }] as PartsFile['parts'],
    instances: list.map(([id, part, color, x]) => ({ id, part, color, transform: tf(x) })) as PartsFile['instances'],
  });
  const base = parts([['1', 0, 4, 0], ['2', 0, 4, 0]]);
  const from: PointSource = { revisionId: REV, idSource: 'litor', parts: base };
  const to = (p: PartsFile, over: Partial<PointSource> = {}): PointSource => ({ revisionId: REV2, idSource: 'litor', parts: p, ...over });
  const p = read({ blocks: [], points: [point('p1', M)] }).points![0]!;

  it('takes the shortcut only for the same version id, and still checks the parts exist', () => {
    expect(verifyPoint(p, from, from)).toEqual({ pointId: 'p1', status: 'ok', captureStale: false });
    expect(verifyPoint(p, null, { ...from, idSource: 'file_order' })).toMatchObject({ status: 'ok' });
    expect(verifyPoint(p, from, { ...from, parts: parts([['1', 0, 4, 0]]) })).toMatchObject({ status: 'broken', reason: 'removed', partIds: ['2'] });
    // 같은 파일을 다시 올린 것(내용이 같아도)은 지름길이 없다
    expect(verifyPoint(p, { ...from, idSource: 'file_order' }, to(base, { idSource: 'file_order' }))).toMatchObject({ status: 'broken', reason: 'no_stable_id', captureStale: true });
  });

  it('follows the table', () => {
    expect(verifyPoint(p, from, null)).toEqual({ pointId: 'p1', status: 'broken', captureStale: false, reason: 'no_model' });
    expect(verifyPoint(p, null, to(base))).toMatchObject({ status: 'broken', reason: 'no_model' });
    expect(verifyPoint({ ...p, source: { revisionId: REV, partIds: [] } }, null, to(base, { idSource: 'file_order' }))).toMatchObject({ status: 'ok' });
    expect(verifyPoint(p, from, to(base))).toEqual({ pointId: 'p1', status: 'ok', captureStale: true });
    expect(verifyPoint(p, { ...from, idSource: 'file_order' }, to(base))).toMatchObject({ reason: 'no_stable_id' });
    expect(verifyPoint(p, from, to(parts([['1', 0, 4, 0]])))).toMatchObject({ status: 'broken', reason: 'removed', partIds: ['2'] });
    expect(verifyPoint(p, from, to(parts([['1', 1, 4, 0], ['2', 0, 4, 5]])))).toMatchObject({ status: 'broken', reason: 'replaced', partIds: ['1'] });
    expect(verifyPoint(p, from, to(parts([['1', 0, 4, 5], ['2', 0, 5, 0]])))).toMatchObject({ status: 'changed', reason: 'moved', partIds: ['1', '2'] });
    expect(verifyPoint(p, from, to(parts([['1', 0, 4, 0], ['2', 0, 5, 0]])))).toMatchObject({ status: 'changed', reason: 'recolored', partIds: ['2'] });
    expect(verifyPoint({ ...p, source: { revisionId: REV, partIds: ['9'] } }, from, to(parts([['9', 0, 4, 0]])))).toMatchObject({ status: 'broken', reason: 'removed' });
  });
});
