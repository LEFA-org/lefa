import { Trash2 } from 'lucide-react';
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
  const { post, projects, viewer } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <PostEditor key={post.id} initial={post} projects={projects} viewer={viewer} />
      <section className="lf-se__danger" aria-label="Delete post">
        <div><div className="lf-se__rowtitle">Delete this post</div><p className="lf-caption">Removes the post and its comments. The linked project stays.</p></div>
        <ActionButton variant="danger" icon={<Trash2 size={14} />} confirm="Delete this post and its comments?" action={deletePost.bind(null, post.id)}>Delete</ActionButton>
      </section>
    </div>
  );
}
