// Media Lab IA 남은 항목의 순수 규칙: 관람 포인트 대체 설명(R05) · 출력 전 작가명 · 워터마크 상태(R07) · 실패한 자료만 바꿔 다시 하기(R14)
import { describe, expect, it } from 'vitest';
import {
  addViewpoint, createClip, createTrack, diffViewpoints, exportMarks, failedAssetOf, stillSnapshot, swapFailedFiles, tagFailedAsset, updateViewpoint, usedFileIds, validateSnapshot, viewpointHash, viewpointSnapshot,
  type AssetKind, type OpResult, type PhotoViewpoint, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { withOutro } from '../src/lib/media-scene/outro';
import { diffTour, readViewpoints } from '../src/lib/web-tour-config';

const ok = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const still = (photo = 'photo', creator: string | null = 'Mina') => stillSnapshot({ aspect: '4:5', photoAssetId: photo, title: 'Lighthouse', creator });
const usable = (...ids: string[]) => new Map<string, AssetKind>(ids.map((id) => [id, 'image']));

describe('viewing point alt text', () => {
  const one = () => ok(addViewpoint(still(), { id: 'window', fileId: 'photo', cx: 0.3, cy: 0.2, title: 'Window' }));

  it('is saved, limited to 200 characters, copied to another format and read by the web tour', () => {
    const before = one();
    const s = ok(updateViewpoint(before, 'window', { alt: 'x'.repeat(300) }));
    expect(s.viewpoints![0]!.alt).toHaveLength(200);
    expect(validateSnapshot(s).ok).toBe(true);
    expect(validateSnapshot({ ...s, viewpoints: [{ ...s.viewpoints![0], alt: 'x'.repeat(201) }] }).ok).toBe(false);
    const copy = viewpointSnapshot({ format: 'card-news', points: s.viewpoints as PhotoViewpoint[], title: null, creator: null });
    expect(copy.viewpoints![0]!.alt).toBe(s.viewpoints![0]!.alt);
    expect(readViewpoints(s)[0]!.alt).toBe('x'.repeat(200));
    expect(readViewpoints(before)[0]).not.toHaveProperty('alt'); // 게시본의 지문이 바뀌지 않는다
    expect(diffViewpoints(s.viewpoints!, [{ ...before.viewpoints![0]!, origin: { pointId: 'window', hash: viewpointHash(before.viewpoints![0]!) } }])).toMatchObject([{ id: 'window', status: 'changed' }]);
    const [a, b] = [readViewpoints(before), readViewpoints(s)];
    expect(diffTour(a, b).changed).toMatchObject([{ id: 'window', text: true, name: false }]);
  });
});

describe('name and watermark before export', () => {
  const video = (): ProjectSnapshot => viewpointSnapshot({ format: 'video', points: [{ id: 'p', title: 'P', description: '', source: { kind: 'photo', fileId: 'photo', cx: 0.5, cy: 0.5, zoom: 2 } }], title: 'Lighthouse', creator: 'Mina' });
  const ended = (s: ProjectSnapshot, logo: string | null = null) => {
    const r = withOutro(s, { lefa: true, logoAssetId: logo, title: 'Lighthouse', handle: 'mina', creator: 'Mina', designedBy: true, credit: false });
    if ('error' in r) throw new Error(r.error);
    return r;
  };

  it('says nothing is added when there is no ending and no name on screen', () => {
    expect(exportMarks(video())).toEqual({ name: null, nameText: null, lefa: false, logo: false });
  });
  it('reads the ending card: the name line, the Lefa watermark and my logo', () => {
    expect(exportMarks(ended(video()))).toMatchObject({ name: 'ending', nameText: 'Designed by @mina', lefa: true, logo: false });
    const s = video();
    const branded: ProjectSnapshot = { ...s, brand: { presetId: null, name: 'kit', data: {} as never, logoAssetId: 'logo' } };
    expect(exportMarks(ended(branded, 'logo'))).toMatchObject({ logo: true });
  });
  it('for a still image reads only the frame that is drawn, and needs a name to show', () => {
    const signed = (s: ProjectSnapshot): ProjectSnapshot => ({ ...s, tracks: [createTrack({ id: 'by', type: 'text', name: 'By', zIndex: 10, clips: [createClip({ id: 'by-1', type: 'text', startFrame: 0, durationFrames: s.durationFrames, box: { x: 0, y: 0, w: 1, h: 0.1 }, text: { binding: 'creator', content: '' } })] })] });
    const s = signed(still());
    expect(exportMarks(s, 0)).toMatchObject({ name: 'text', lefa: false });
    expect(exportMarks(s, s.durationFrames + 10).name).toBeNull();
    expect(exportMarks(signed(still('photo', null)), 0).name).toBeNull();
    expect(exportMarks({ ...s, tracks: s.tracks.map((t) => ({ ...t, hidden: true })) }, 0).name).toBeNull();
  });
});

describe('try again with only the failed file replaced', () => {
  const withWords = (s: ProjectSnapshot, title: string): ProjectSnapshot => ({ ...s, work: { ...s.work, title } });
  const replaced = (s: ProjectSnapshot, id: string): ProjectSnapshot => ({ ...s, assets: [{ id, kind: 'image' }], scenes: s.scenes.map((x) => ({ ...x, assetRefs: [id] })) });

  it('takes the new file from the same place and keeps everything else as it was requested', () => {
    const frozen = still('old');
    const current = withWords(replaced(frozen, 'new'), 'Edited after');
    const next = swapFailedFiles(frozen, current, new Set(['old']), usable('new'));
    expect([...usedFileIds(next)]).toEqual(['new']);
    expect(next.assets.map((a) => a.id)).toEqual(['new']);
    expect(next.work.title).toBe('Lighthouse');
    expect(next.tracks).toEqual(frozen.tracks);
    expect(validateSnapshot(next).ok).toBe(true);
  });
  it('leaves a working file alone, and a failed one with nothing new in its place', () => {
    const frozen = still('old');
    expect(swapFailedFiles(frozen, replaced(frozen, 'new'), new Set(), usable('old', 'new'))).toBe(frozen);
    expect(swapFailedFiles(frozen, frozen, new Set(['old']), usable('old'))).toBe(frozen);
    expect(swapFailedFiles(frozen, replaced(frozen, 'new'), new Set(['old']), usable())).toBe(frozen); // 새 파일도 쓸 수 없다
    expect(swapFailedFiles(frozen, replaced(frozen, 'clip'), new Set(['old']), new Map<string, AssetKind>([['clip', 'video']]))).toBe(frozen); // 종류가 다르다
  });
  it('in a run of photos swaps just the one that failed, even after it was removed and the new one added at the end', () => {
    const base = still('a');
    const frozen: ProjectSnapshot = { ...base, assets: ['a', 'b', 'c'].map((id) => ({ id, kind: 'image' as const })), scenes: [{ ...base.scenes[0]!, assetRefs: ['a', 'b', 'c'] }] };
    const current: ProjectSnapshot = { ...frozen, assets: ['a', 'c', 'd'].map((id) => ({ id, kind: 'image' as const })), scenes: [{ ...frozen.scenes[0]!, assetRefs: ['a', 'c', 'd'] }] };
    expect(swapFailedFiles(frozen, current, new Set(['b']), usable('a', 'c', 'd')).scenes[0]!.assetRefs).toEqual(['a', 'd', 'c']);
  });
  it('finds the new music even when its clip was added anew', () => {
    const base = still('a');
    const music = (s: ProjectSnapshot, clipId: string, assetId: string): ProjectSnapshot => ({ ...s, assets: [{ id: 'a', kind: 'image' }, { id: assetId, kind: 'audio' }],
      tracks: [createTrack({ id: 'm', type: 'audio', name: 'Music', zIndex: 0, clips: [createClip({ id: clipId, type: 'audio', startFrame: 0, durationFrames: s.durationFrames, assetId })] })] });
    const next = swapFailedFiles(music(base, 'audio', 'song'), music(base, 'audio-2', 'song2'), new Set(['song']), new Map<string, AssetKind>([['a', 'image'], ['song2', 'audio']]));
    expect(next.tracks[0]!.clips[0]).toMatchObject({ id: 'audio', assetId: 'song2' });
    expect(next.assets.map((x) => x.id)).toEqual(['a', 'song2']);
  });
  it('remembers which file could not be loaded', () => {
    const id = '1c6a8b1e-0000-4000-8000-000000000001';
    expect(failedAssetOf(tagFailedAsset('EXPIRED_ASSET: gone', id) + ' Stopped at frame 1 of 2.')).toBe(id);
    expect(failedAssetOf('boom')).toBeNull();
    expect(failedAssetOf(null)).toBeNull();
  });
});
