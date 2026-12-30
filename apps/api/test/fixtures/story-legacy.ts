// 3D 스토리 칸이 생기기 전의 스토리 문서 (모든 블록 종류). story-space 테스트가 "옛 문서는 그대로"를 확인하는 데 쓴다
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
export const legacyStory = (a: string = A, b: string = B) => ({ blocks: [
  { id: 'words', type: 'statement', hidden: false, data: { title: 'Why', text: 'I watched elephants' } },
  { id: 'tour', type: 'tour', hidden: true, data: { title: '', web: true, model: false, first: 'web' } },
  { id: 'scenes', type: 'scene', hidden: false, data: { title: '', text: '', points: [{ id: 'trunk', title: 'Trunk', description: 'chain', alt: '', mediaId: a, focus: { cx: 0.2, cy: 0.5, zoom: 2 } }] } },
  { id: 'detail', type: 'detail', hidden: false, data: { title: '', text: '', points: [] } },
  { id: 'tech', type: 'technique', hidden: false, data: { title: 'Joints', text: 'Hidden studs', points: [] } },
  { id: 'log', type: 'journal', hidden: false, data: { title: '', entries: [{ id: 'e1', date: '2026-01-02', title: 'Start', text: 'First', mediaId: a, mediaIds: [a, b] }] } },
  { id: 'cmp', type: 'compare', hidden: false, data: { title: '', text: '', beforeMediaId: a, afterMediaId: b, beforeFocus: null, afterFocus: null, beforeText: 'Design', afterText: 'Built' } },
  { id: 'vid', type: 'video', hidden: false, data: { title: '', text: '', mediaId: null } },
  { id: 'rel', type: 'related', hidden: false, data: { title: '' } },
] });
