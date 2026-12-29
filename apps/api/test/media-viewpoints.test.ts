// 관람 포인트 순수 규칙 (PRD v3.1 R02 · R03 — lib/media-scene/viewpoint-ops)
import { describe, expect, it } from 'vitest';
import {
  MAX_VIEWPOINTS, addViewpoint, applyTemplate, cardFileName, cardImageRatio, fitNote, focusFromRegion, ratioOf, wholeNote, cardPages, cropRect, diffViewpoints, invalidViewpointIds, migrateSnapshot, moveViewpoint, removeViewpoint, reimportViewpoints,
  stillSnapshot, updateViewpoint, validateSnapshot, viewpointHash, viewpointsOf, viewpointSnapshot, type OpResult, type PhotoViewpoint, type ProjectSnapshot,
} from '../src/lib/media-scene';

const ok = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const base = () => stillSnapshot({ aspect: '4:5', photoAssetId: 'photo', title: 'Lighthouse', creator: 'me' });
const two = () => ok(addViewpoint(ok(addViewpoint(base(), { id: 'window', fileId: 'photo', cx: 0.3, cy: 0.2, zoom: 2, title: 'Broken window', description: 'Left side' })), { id: 'lamp', fileId: 'photo', cx: 0.7, cy: 0.8, zoom: 3, title: 'Lamp' }));
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v)).toBe(true); };
const captions = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips).filter((c) => c.id.startsWith('text-vp-title-')).sort((a, b) => a.startFrame - b.startFrame).map((c) => c.text!.content);
const zooms = (s: ProjectSnapshot) => s.scenes.filter((x) => x.mediaMotion?.focus).map((x) => [x.mediaMotion!.focus!.to.x, x.mediaMotion!.focus!.to.y, x.mediaMotion!.zoomTo]);

describe('viewing points', () => {
  it('adds, edits, moves, removes — clamps and limits', () => {
    let s = two(); valid(s);
    s = ok(moveViewpoint(s, 1, 0));
    expect(viewpointsOf(s).map((p) => p.id)).toEqual(['lamp', 'window']);
    s = ok(updateViewpoint(s, 'lamp', { cx: 5, zoom: 9, title: 'x'.repeat(100) }));
    const lamp = viewpointsOf(s)[0] as PhotoViewpoint;
    expect([lamp.source.cx, lamp.source.zoom, lamp.title.length]).toEqual([1, 3, 30]);
    expect(viewpointsOf(ok(removeViewpoint(s, 'lamp')))).toHaveLength(1);
    expect(addViewpoint(s, { id: 'no', fileId: 'missing', cx: 0, cy: 0 })).toEqual({ ok: false, reason: 'asset-gone' });
    for (let i = viewpointsOf(s).length; i < MAX_VIEWPOINTS; i++) s = ok(addViewpoint(s, { id: `p${i}`, fileId: 'photo', cx: 0.5, cy: 0.5 }));
    expect(addViewpoint(s, { id: 'more', fileId: 'photo', cx: 0, cy: 0 }).ok).toBe(false);
  });

  it('rejects bad stored points and fills missing text when migrating', () => {
    const s = two();
    expect(validateSnapshot({ ...s, viewpoints: [{ ...s.viewpoints![0], source: { kind: 'photo', fileId: 'photo', cx: 2, cy: 0, zoom: 1 } }] }).ok).toBe(false);
    expect(validateSnapshot({ ...s, viewpoints: [s.viewpoints![0], s.viewpoints![0]] }).ok).toBe(false);
    expect(validateSnapshot({ ...s, viewpointFormat: 'poster' }).ok).toBe(false);
    const old = { ...s, viewpoints: [{ id: 'a', source: s.viewpoints![0]!.source }] };
    expect((migrateSnapshot(old) as ProjectSnapshot).viewpoints![0]).toMatchObject({ title: '', description: '' });
    expect(migrateSnapshot(s)).toBe(s);
  });

  it('keeps the points through a template change — the autosave must not erase them', () => {
    const s: ProjectSnapshot = { ...two(), viewpointNoWhole: true, viewpointFormat: 'tour-video' };
    for (const slug of ['cinematic', 'build-story'] as const) {
      const next = applyTemplate(s, slug, 'keep-content').snapshot;
      expect(next.viewpoints, slug).toEqual(s.viewpoints);
      expect(next.viewpointNoWhole, slug).toBe(true);
      expect(next.viewpointFormat, slug).toBeUndefined(); // 형식은 새 템플릿의 것이 아니다
    }
  });

  it('asks to place a point again when its photo is removed or replaced', () => {
    const s = two();
    expect(invalidViewpointIds(s)).toEqual([]);
    const replaced = { ...s, assets: [...s.assets, { id: 'new', kind: 'image' as const }], scenes: [{ ...s.scenes[0]!, assetRefs: ['new'] }] };
    expect(invalidViewpointIds(replaced)).toEqual(['window', 'lamp']);
    expect(cardPages(replaced)).toEqual([]);
    expect(invalidViewpointIds(ok(updateViewpoint(replaced, 'window', { fileId: 'new' })))).toEqual(['lamp']);
    expect(invalidViewpointIds({ ...s, assets: [] })).toEqual(['window', 'lamp']);
  });

  it('swaps two points, then card news → video keeps order, words and focus; editing a video caption leaves the cards alone', () => {
    const swapped = ok(moveViewpoint(two(), 0, 1));
    const cards = viewpointSnapshot({ format: 'card-news', points: viewpointsOf(swapped) as PhotoViewpoint[], title: 'Lighthouse', creator: null });
    valid(cards);
    const pages = cardPages(cards);
    expect(pages.map((p) => [p.title, p.point?.id ?? 'whole'])).toEqual([['Lighthouse', 'whole'], ['Lamp', 'lamp'], ['Broken window', 'window']]);
    expect(pages.map((_, i) => cardFileName(i))).toEqual(['01.png', '02.png', '03.png']);
    const before = structuredClone(cards);

    let video = viewpointSnapshot({ format: 'video', points: viewpointsOf(cards) as PhotoViewpoint[], title: 'Lighthouse', creator: null });
    valid(video);
    expect(video.scenes.map((x) => x.id)).toEqual(['scene-vp-whole', 'scene-vp-lamp', 'scene-vp-window']);
    expect(captions(video)).toEqual(['Lamp', 'Broken window']);
    expect(zooms(video)).toEqual([[0.7, 0.8, 3], [0.3, 0.2, 2]]);
    expect(viewpointsOf(video).map((p) => [p.title, p.description])).toEqual(viewpointsOf(cards).map((p) => [p.title, p.description]));

    video = { ...video, tracks: video.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'text-vp-title-lamp' ? { ...c, text: { binding: 'custom' as const, content: 'My own caption' } } : c)) })) };
    expect(cards).toEqual(before);
    expect(cardPages(cards)[1]!.title).toBe('Lamp');
    // 순서를 바꿔도 고친 자막은 남는다
    const moved = ok(moveViewpoint(video, 0, 1)); valid(moved);
    expect(moved.scenes.map((x) => x.id)).toEqual(['scene-vp-whole', 'scene-vp-window', 'scene-vp-lamp']);
    expect(captions(moved)).toEqual(['Broken window', 'My own caption']);
    const removed = ok(removeViewpoint(moved, 'window')); valid(removed);
    expect(captions(removed)).toEqual(['My own caption']);
  });

  it('keeps all eight points valid in a video', () => {
    let s = base();
    for (let i = 0; i < MAX_VIEWPOINTS; i++) s = ok(addViewpoint(s, { id: `p${i}`, fileId: 'photo', cx: 0.5, cy: 0.5, title: `T${i}`, description: 'd' }));
    valid(viewpointSnapshot({ format: 'video', points: viewpointsOf(s) as PhotoViewpoint[], title: null, creator: null }));
  });

  it('keeps points on several photos valid in card news and notices a swapped photo', () => {
    let s = { ...base(), assets: [...base().assets, { id: 'second', kind: 'image' as const }] };
    const pt = (id: string, fileId: string): PhotoViewpoint => ({ id, title: id, description: '', source: { kind: 'photo', fileId, cx: 0.5, cy: 0.5, zoom: 2 } });
    const cards = viewpointSnapshot({ format: 'card-news', points: [pt('a', 'photo'), pt('b', 'second')], title: null, creator: null });
    valid(cards);
    expect(invalidViewpointIds(cards)).toEqual([]);
    expect(cardPages(cards).map((p) => p.key)).toEqual(['whole-photo', 'a', 'whole-second', 'b']);
    // 카드뉴스에서 새 사진에 포인트를 더해도 유효하다
    s = { ...cards, assets: [...cards.assets, { id: 'third', kind: 'image' as const }] };
    expect(invalidViewpointIds(ok(addViewpoint(s, { id: 'c', fileId: 'third', cx: 0.5, cy: 0.5 })))).toEqual([]);

    let video = viewpointSnapshot({ format: 'video', points: [pt('a', 'photo'), pt('b', 'second')], title: null, creator: null });
    video = { ...video, scenes: video.scenes.map((x) => (x.id === 'scene-vp-b' ? { ...x, assetRefs: ['photo'] } : x)) };
    expect(invalidViewpointIds(video)).toEqual(['b']);
    // 다른 포인트를 고쳐도 사람이 바꾼 장면과 그 자막은 남는다
    const edited = ok(updateViewpoint(video, 'a', { title: 'New' }));
    expect(edited.scenes.find((x) => x.id === 'scene-vp-b')!.assetRefs).toEqual(['photo']);
    expect(captions(edited)).toEqual(['New', 'b']);
    const relocated = ok(updateViewpoint(edited, 'b', { fileId: 'second' }));
    valid(relocated);
    expect(invalidViewpointIds(relocated)).toEqual([]);
    expect(relocated.scenes.find((x) => x.id === 'scene-vp-b')!.assetRefs).toEqual(['second']);
  });

  it('turns a drawn region into a centre and zoom, and says what a shape cuts off', () => {
    const photo = { width: 1500, height: 1000 };
    const f = focusFromRegion(photo, 1, { x: 0.5, y: 0.25, w: 1 / 3, h: 0.5 });
    expect(f).toEqual({ cx: 0.5 + 1 / 6, cy: 0.5, zoom: 2 });
    expect(focusFromRegion(photo, 1, { x: 0, y: 0, w: 0.001, h: 0.001 }).zoom).toBe(3);
    expect(fitNote(photo, 1, 1, f)).toBe('ok');
    expect(fitNote(photo, 1, ratioOf('9:16'), f)).toBe('sides');
    expect(fitNote(photo, 1, ratioOf('16:9'), f)).toBe('topbottom');
    expect(wholeNote(photo, ratioOf('9:16'))).toBe('topbottom');
    expect(wholeNote(photo, 1.5)).toBe('none');
    expect([cardImageRatio('4:5'), cardImageRatio('1:1')]).toEqual([1, 4 / 3]);
  });

  it('leaves out the whole view, and makes one still from one point', () => {
    const points = viewpointsOf(two()) as PhotoViewpoint[];
    const cards = viewpointSnapshot({ format: 'card-news', points, title: null, creator: null, aspect: '1:1', includeWhole: false });
    valid(cards); expect(cards.aspect).toBe('1:1'); expect(cardPages(cards).map((p) => p.key)).toEqual(['window', 'lamp']);
    const video = viewpointSnapshot({ format: 'video', points, title: null, creator: null, aspect: '16:9', includeWhole: false });
    valid(video); expect(video.scenes.map((x) => x.id)).toEqual(['scene-vp-window', 'scene-vp-lamp']);
    const one = viewpointSnapshot({ format: 'photo', points: [points[1]!], title: null, creator: null, includeWhole: false });
    valid(one); expect(one.scenes[0]!.mediaMotion).toMatchObject({ zoomFrom: 3, zoomTo: 3, focus: { from: { x: 0.7, y: 0.8 } } });
    const whole = viewpointSnapshot({ format: 'photo', points: [points[0]!], title: null, creator: null, includeWhole: true });
    valid(whole); expect(whole.scenes[0]!.mediaMotion).toBeNull();
  });

  it('keeps the focus inside the crop at 4:5 and 1:1', () => {
    const photo = { width: 4000, height: 3000 };
    for (const ratio of ['4:5', '1:1'] as const) for (const f of [{ cx: 0, cy: 0, zoom: 1 }, { cx: 0.9, cy: 0.5, zoom: 2 }, { cx: 0.5, cy: 1, zoom: 3 }]) {
      const r = cropRect(photo, ratio, f);
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9).toBe(true);
      expect(f.cx >= r.x && f.cx <= r.x + r.w && f.cy >= r.y && f.cy <= r.y + r.h).toBe(true);
      const [w, h] = ratio.split(':').map(Number) as [number, number];
      expect((r.w * photo.width) / (r.h * photo.height)).toBeCloseTo(w / h);
    }
  });

  it('compares with the original and brings back only the checked points', () => {
    let source = two();
    let mine = viewpointSnapshot({ format: 'card-news', points: (viewpointsOf(source) as PhotoViewpoint[]).map((p) => ({ ...p, origin: { pointId: p.id, hash: viewpointHash(p) } })), title: null, creator: null });
    expect(diffViewpoints(viewpointsOf(source), viewpointsOf(mine))).toEqual([]);
    source = ok(updateViewpoint(source, 'window', { title: 'New title' }));
    source = ok(updateViewpoint(source, 'lamp', { title: 'Other' }));
    source = ok(addViewpoint(source, { id: 'door', fileId: 'photo', cx: 0.5, cy: 0.5, title: 'Door' }));
    expect(diffViewpoints(viewpointsOf(source), viewpointsOf(mine)).map((c) => [c.id, c.status])).toEqual([['window', 'changed'], ['lamp', 'changed'], ['door', 'new']]);
    mine = ok(reimportViewpoints(mine, viewpointsOf(source), ['window', 'door'], (id) => id));
    expect(viewpointsOf(mine).map((p) => p.title)).toEqual(['New title', 'Lamp', 'Door']);
    expect(diffViewpoints(viewpointsOf(source), viewpointsOf(mine)).map((c) => c.id)).toEqual(['lamp']);
    expect(diffViewpoints([], viewpointsOf(mine)).every((c) => c.status === 'removed')).toBe(true);
  });
});
