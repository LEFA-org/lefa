import { useLoaderData } from 'react-router';
import { deletePost } from '@/actions/studio';
import { ActionButton } from '@/components/studio/ActionButton';
import { PostEditor } from '@/components/studio/PostEditor';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-post';

export const clientLoader = apiClientLoader<typeof load>('studio-post');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Edit post');

export default function EditPost() {
  const { post, projects } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between"><h1 className="lf-title">Edit post</h1><ActionButton variant="danger" confirm="Delete this post and its comments?" action={deletePost.bind(null, post.id)}>Delete</ActionButton></div>
      <PostEditor key={post.id} initial={post} projects={projects} />
    </div>
  );
}
