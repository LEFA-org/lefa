// 가져오기 완료 화면(IMP-10 · Studio IA v2 F3)의 주 단추: 무엇이 만들어졌는지에 따라 갈 곳이 다르다.
// 작품 하나 → 그 작품의 사진·3D 탭, 작품 여럿 → 초안 목록, 게시물만 → Posts. 아무것도 못 만들었으면 예전처럼 초안 목록
type Group = { status: string; mode: string; projectId: string | null; targetProjectId?: string | null; postId: string | null };

export type ImportOutcome = { label: 'Organize photos' | 'See drafts' | 'See posts'; href: string };

export function importOutcome(groups: Group[]): ImportOutcome {
  const done = groups.filter((g) => g.status === 'done');
  const works = [...new Set(done.filter((g) => g.mode !== 'post').map((g) => g.projectId ?? g.targetProjectId ?? null).filter((id): id is string => !!id))];
  if (works.length === 1) return { label: 'Organize photos', href: `/studio/projects/${works[0]}?tab=showcase` };
  if (!works.length && done.some((g) => g.mode === 'post' && g.postId)) return { label: 'See posts', href: '/studio/posts' };
  return { label: 'See drafts', href: '/studio/projects?status=draft' };
}
