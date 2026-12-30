// 새 3D 칸(points · tour · display3d · pointIds)이 든 스토리 문서 — story-space 테스트가 같이 쓴다
export const REV = '33333333-3333-4333-8333-333333333333';
export const REV2 = '44444444-4444-4444-8444-444444444444';
export const camera = () => ({ position: [1, 2, 3] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40, roll: 0, ortho: null });
export const point = (id: string, mediaId: string | null, over: Record<string, unknown> = {}) => ({
  id, category: 'detail' as const, title: `Point ${id}`, description: '', alt: '', hidden: false,
  source: { revisionId: REV, partIds: ['1', '2'] }, view: camera(), style: { color: null, outline: true, dim: 0.6 },
  capture: mediaId ? { mediaId, revisionId: REV } : null, use: 'live' as const, ...over,
});
export const step = (pointId: string) => ({ pointId, holdMs: 6000, transitionMs: 800 });
/** 글 블록(p1) · 장면 블록(p1, p2)과 투어 */
export const spaceStory = (mediaId: string) => ({
  blocks: [
    { id: 'words', type: 'statement' as const, hidden: false, data: { title: '', text: 'Why', pointIds: ['p1'] } },
    { id: 'scenes', type: 'scene' as const, hidden: false, data: { title: '', text: '', points: [], pointIds: ['p1', 'p2'] } },
  ],
  points: [point('p1', mediaId), point('p2', mediaId)],
  tour: { enabled: true, start: camera(), steps: [step('p1'), step('p2')] },
  display3d: 'live' as const,
});
