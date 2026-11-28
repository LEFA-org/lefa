import type { Metadata } from 'next';
import { ActionForm } from '@/components/studio/Forms';
import { ProjectFields } from '@/components/studio/ProjectFields';
import { createProject } from '../../actions';

export const metadata: Metadata = { title: 'New project' };

export default function NewProject() {
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <h1 className="lf-title">New project</h1>
      <p className="lf-caption">Start with the basics. Next you can add photos and upload the model — it stays a draft until you publish.</p>
      <ActionForm action={createProject} submit="Create project"><ProjectFields /></ActionForm>
    </div>
  );
}
