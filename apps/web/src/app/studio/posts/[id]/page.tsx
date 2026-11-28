import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/studio/ActionButton';
import { PostEditor } from '@/components/studio/PostEditor';
import { requireViewer } from '@/lib/auth';
import { postForEdit, studioProjects } from '@/lib/queries/studio';
import { deletePost } from '../../actions';

export const metadata: Metadata = { title: 'Edit post' };

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer(`/studio/posts/${id}`);
  const [post, projects] = await Promise.all([postForEdit(v.id, id), studioProjects(v.id)]);
  if (!post) notFound();
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between"><h1 className="lf-title">Edit post</h1><ActionButton variant="danger" confirm="Delete this post and its comments?" action={deletePost.bind(null, post.id)}>Delete</ActionButton></div>
      <PostEditor initial={post} projects={projects.map((p) => ({ id: p.id, title: p.title, has3d: p.current !== null }))} />
    </div>
  );
}
