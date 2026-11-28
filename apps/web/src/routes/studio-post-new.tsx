import { useLoaderData } from 'react-router';
import { PostEditor } from '@/components/studio/PostEditor';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-post-new';

export const clientLoader = apiClientLoader<typeof load>('studio-post-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New post');

export default function NewPost() {
  const { presetProject, projects, viewer } = useLoaderData<typeof clientLoader>();
  return <PostEditor initial={null} presetProject={presetProject} projects={projects} viewer={viewer} />;
}
