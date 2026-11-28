import { createProject } from '@/actions/studio';
import { ActionForm } from '@/components/studio/Forms';
import { ProjectFields } from '@/components/studio/ProjectFields';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-project-new';

export const clientLoader = apiClientLoader<typeof load>('studio-project-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New project');

export default function NewProject() {
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 20 }}>
      <h1 className="lf-title">New project</h1>
      <p className="lf-caption">Start with the basics. Next you can add photos and upload the model — it stays a draft until you publish.</p>
      <ActionForm action={createProject} submit="Create project"><ProjectFields /></ActionForm>
    </div>
  );
}
