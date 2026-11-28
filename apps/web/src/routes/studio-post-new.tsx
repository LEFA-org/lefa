import { useLoaderData } from 'react-router';
import { PostEditor } from '@/components/studio/PostEditor';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-post-new';

export const clientLoader = apiClientLoader<typeof load>('studio-post-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New post');

export default function NewPost() {
  const { presetProject, projects } = useLoaderData<typeof clientLoader>();
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <h1 className="lf-title">New post</h1>
      <PostEditor initial={null} presetProject={presetProject} projects={projects} />
    </div>
  );
}
