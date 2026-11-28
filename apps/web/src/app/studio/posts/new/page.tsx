import type { Metadata } from 'next';
import { PostEditor } from '@/components/studio/PostEditor';
import { requireViewer } from '@/lib/auth';
import { studioProjects } from '@/lib/queries/studio';

export const metadata: Metadata = { title: 'New post' };

export default async function NewPost({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const v = await requireViewer('/studio/posts/new');
  const projects = await studioProjects(v.id);
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <h1 className="lf-title">New post</h1>
      <PostEditor initial={null} presetProject={(await searchParams).project} projects={projects.map((p) => ({ id: p.id, title: p.title, has3d: p.current !== null }))} />
    </div>
  );
}
