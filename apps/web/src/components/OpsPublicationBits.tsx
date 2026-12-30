import { Tag } from '@/ui';

// Ops › Publication 목록 · 한 건이 함께 쓰는 것: 상태 · 종류 · 공개하는 것 (영어만)
type Color = 'info' | 'success' | 'danger' | 'neutral';
const STATE: Record<string, [string, Color]> = {
  pending: ['Waiting', 'info'], approved: ['Approved', 'success'], rejected: ['Rejected', 'danger'], taken_down: ['Taken down', 'danger'],
  withdrawn: ['Withdrawn', 'neutral'], cancelled: ['Cancelled', 'neutral'], superseded: ['Replaced', 'neutral'],
};
/** 사유가 남은 철회는 운영자가 내린 것이다 */
export const stateOfPublication = (r: { status: string; rejectReason: string | null }) => (r.status === 'withdrawn' && r.rejectReason ? 'taken_down' : r.status);
export function PublicationTag({ row }: { row: { status: string; rejectReason: string | null } }) {
  const s = stateOfPublication(row); const [label, color] = STATE[s] ?? [s, 'neutral' as const];
  return <Tag color={color} dot>{label}</Tag>;
}

export const typeOf = (r: { kind: string; method: string | null; hasModel: boolean }) =>
  r.kind === 'creator' ? 'Gallery' : r.method === 'physical' || (!r.method && !r.hasModel) ? 'Physical' : 'Studio';

export function shares(r: { kind: string; name: boolean; gallery: boolean; photos: boolean; video: boolean; story: boolean; viewer: boolean; bio: boolean; links: boolean; avatar: boolean }): string {
  const list = r.kind === 'creator'
    ? ['Name', r.bio && 'Bio', r.links && 'Links', r.avatar && 'Profile photo']
    : [r.name && 'Name', r.gallery && 'Gallery', r.photos && 'Photos', r.video && 'Video', r.story && 'Story', r.viewer && '3D'];
  return list.filter(Boolean).join(' · ') || '—';
}
