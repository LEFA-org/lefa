// 저장한 3D 장면으로 만들기 (D06)의 순수 규칙: 캡처를 자르지 않는 관람 포인트 (source.whole) · 제목만 있는 영상 · 긴 자막
import { describe, expect, it } from 'vitest';
import { invalidViewpointIds, updateViewpoint, validateSnapshot, viewpointSnapshot, viewpointsOf, type PhotoViewpoint, type ProjectSnapshot } from '../src/lib/media-scene';

const point = (id: string, fileId: string, over: Partial<PhotoViewpoint> = {}): PhotoViewpoint =>
  ({ id, title: `Title ${id}`, description: 'Short', source: { kind: 'photo', fileId, cx: 0.5, cy: 0.5, zoom: 1, whole: true }, ...over });
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v)).toBe(true); };
const make = (o: Partial<Parameters<typeof viewpointSnapshot>[0]> = {}) => viewpointSnapshot({ format: 'video', points: [point('a', 'one'), point('b', 'two')], title: 'Elephant', creator: 'Kim', includeWhole: false, ...o });
const captions = (s: ProjectSnapshot, slot: 'title' | 'sub') => s.tracks.find((t) => t.id === `track-vp-${slot}`)?.clips ?? [];

describe('whole captures', () => {
  it('shows each capture whole in a video and keeps the saved order', () => {
    const s = make({ holdS: 3 });
    valid(s);
    expect(s.scenes.map((x) => x.id)).toEqual(['scene-vp-a', 'scene-vp-b']);
    for (const x of s.scenes) {
      expect(x.mediaClip?.fit).toBe('fit');
      expect(x.mediaMotion).toMatchObject({ zoomFrom: 1 });
      expect(x.mediaMotion).not.toHaveProperty('focus');
    }
    // 장면마다 넘어가는 시간 + 머무는 시간
    expect(s.durationFrames).toBe(Math.round(2 * (0.8 + 3) * s.fps));
    expect(captions(s, 'title')).toHaveLength(2);
    expect(captions(s, 'sub')).toHaveLength(2);
  });

  it('can caption titles only and keeps the description on the point', () => {
    const s = make({ titleOnly: true });
    valid(s);
    expect(s.viewpointTitleOnly).toBe(true);
    expect(s.tracks.some((t) => t.id === 'track-vp-sub')).toBe(false);
    expect(viewpointsOf(s).map((p) => p.description)).toEqual(['Short', 'Short']);
    // 편집으로 다시 맞춰도 설명 자막이 생기지 않는다
    const r = updateViewpoint(s, 'a', { description: 'Changed' });
    expect(r.ok && r.snapshot.tracks.some((t) => t.id === 'track-vp-sub')).toBe(false);
  });

  it('gives a long description more lines without leaving the frame', () => {
    const long = '머리와 코를 따로 만들어 각도를 바꿀 수 있게 했어요. '.repeat(3).slice(0, 120);
    const s = make({ points: [point('a', 'one', { description: long }), point('b', 'two')] });
    valid(s);
    const [first, second] = captions(s, 'sub');
    expect(first!.box!.h).toBeGreaterThan(second!.box!.h);
    for (const c of [...captions(s, 'sub'), ...captions(s, 'title')]) { expect(c.box!.y).toBeGreaterThanOrEqual(0); expect(c.box!.y + c.box!.h).toBeLessThanOrEqual(1.001); }
  });

  it('drops "whole" once the author chooses a region', () => {
    const r = updateViewpoint(make(), 'a', { zoom: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(viewpointsOf(r.snapshot)[0]!.source).not.toHaveProperty('whole');
    expect(viewpointsOf(r.snapshot)[1]!.source).toHaveProperty('whole', true);
    expect(r.snapshot.scenes[0]!.mediaClip?.fit).toBe('fill');
    valid(r.snapshot);
  });

  it('keeps every capture in a photo project so no point needs replacing', () => {
    const s = make({ format: 'photo', aspect: '1:1' });
    valid(s);
    expect(s.scenes[0]!.mediaClip?.fit).toBe('fit');
    expect(s.scenes[0]!.assetRefs).toEqual(['one', 'two']);
    expect(invalidViewpointIds(s)).toEqual([]);
  });

  it('rejects anything but true', () => {
    const s = make();
    expect(validateSnapshot({ ...s, viewpoints: [point('a', 'one', { source: { kind: 'photo', fileId: 'one', cx: 0.5, cy: 0.5, zoom: 1, whole: false as never } })] }).ok).toBe(false);
  });
});
