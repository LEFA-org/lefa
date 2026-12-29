// 웹 투어 순수 부분: 저장된 관람 포인트 읽기 · 확대 위치 · 게시본과의 차이
import { describe, expect, it } from 'vitest';
import { MAX_VIEWPOINTS } from '../src/lib/media-scene/viewpoints';
import { diffTour, focusTransform, readViewpoints } from '../src/lib/web-tour-config';

const photo = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `t ${id}`, description: '', source: { kind: 'photo', fileId: 'f1', cx: 0.25, cy: 0.5, zoom: 2 }, ...over });

describe('web tour (pure)', () => {
  it('reads only well-formed viewpoints, clamps values and drops everything else', () => {
    expect(readViewpoints(null)).toEqual([]);
    expect(readViewpoints({ viewpoints: 'x' })).toEqual([]);
    const model = { id: 'm', title: 'x'.repeat(100), description: 'd', note: 'private', source: { kind: 'model', modelRevisionId: 'r', partIds: ['p'], yawDeg: 1, pitchDeg: 2, distance: 3, captureFileId: null } };
    const out = readViewpoints({ viewpoints: [photo('a', { source: { kind: 'photo', fileId: 'f', cx: 9, cy: -1, zoom: 0 } }), null, photo('a'), { id: 'z' }, model] });
    expect(out.map((p) => p.id)).toEqual(['a', 'm']);
    expect(out[0]!.focus).toEqual({ cx: 1, cy: 0, zoom: 1 });
    expect(out[1]).toEqual({ id: 'm', title: 'x'.repeat(60), description: 'd', file: null, focus: null });
    expect(readViewpoints({ viewpoints: Array.from({ length: 20 }, (_, i) => photo(`p${i}`)) })).toHaveLength(MAX_VIEWPOINTS);
  });

  it('keeps the zoomed photo inside its frame and says where the point ends up', () => {
    expect(focusTransform({ cx: 0.5, cy: 0.5, zoom: 2 })).toEqual({ x: -0.5, y: -0.5, zoom: 2, at: { x: 0.5, y: 0.5 } });
    expect(focusTransform({ cx: 0, cy: 1, zoom: 2 })).toEqual({ x: 0, y: -1, zoom: 2, at: { x: 0, y: 1 } });
    expect(focusTransform({ cx: 0.1, cy: 0.9, zoom: 1 })).toEqual({ x: 0, y: 0, zoom: 1, at: { x: 0.1, y: 0.9 } });
  });

  it('lists what changed against the published version', () => {
    const p = (id: string, over: Partial<{ title: string; file: string; cx: number }> = {}) => ({ id, title: over.title ?? id, description: '', file: over.file ?? 'f', focus: { cx: over.cx ?? 0.5, cy: 0.5, zoom: 2 } });
    expect(diffTour([p('a'), p('b')], [p('a'), p('b')])).toEqual({ added: [], removed: [], changed: [], reordered: false });
    expect(diffTour([p('a'), p('b'), p('c')], [p('b'), p('a', { title: 'A', cx: 0.1 }), p('d', { file: 'g' })])).toEqual({
      added: [{ id: 'd', title: 'd' }], removed: [{ id: 'c', title: 'c' }], changed: [{ id: 'a', title: 'A', name: true, text: false, photo: false, position: true }], reordered: true,
    });
  });
});
