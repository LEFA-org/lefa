import { requireViewer } from '@api/lib/auth';
import { POST_KINDS } from '@api/lib/media-post-start';
import { ownMediaForPost, projectsForPosts } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

/** ?project= 작품 · ?kind= 종류 · ?media= 미리 붙일 내 사진 · 영상 (Media Lab 내보내기 패널의 "Write a … post"). 모르는 값 · 남의 media는 조용히 버린다 */
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/posts/new');
  const kind = POST_KINDS.find((k) => k === sp.kind) ?? null;
  const [projects, presetMedia] = await Promise.all([projectsForPosts(v.id), sp.media ? ownMediaForPost(v.id, sp.media) : null]);
  return { presetProject: sp.project, presetKind: kind, presetMedia, projects, viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
