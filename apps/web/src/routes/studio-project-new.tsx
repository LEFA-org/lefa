import { createProject } from '@/actions/studio';
import { ActionForm } from '@/components/studio/Forms';
import { ProjectFields } from '@/components/studio/ProjectFields';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { Breadcrumb } from '@/ui';
import type { load } from '@api/loaders/studio-project-new';

export const clientLoader = apiClientLoader<typeof load>('studio-project-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New project');

export default function NewProject() {
  const model = useSearchParams().get('model') === '1';
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 16 }}>
      <Breadcrumb items={[{ label: 'Projects', href: '/studio/projects' }, { label: 'New project' }]} />
      <section className="lf-panel lf-stack lf-se__card" aria-label="New project">
        <div><h1 className="lf-h2">New project</h1><p className="lf-caption">{model ? 'Start with the basics. On the next screen, upload your LDraw, Studio or Litor file — it stays a draft until you publish.' : 'Start with the basics. Next you can add photos and upload the model — it stays a draft until you publish.'}</p></div>
        <ActionForm action={createProject} submit="Create project"><ProjectFields /></ActionForm>
      </section>
    </div>
  );
}
