import { createProject } from '@/actions/studio';
import { ActionForm } from '@/components/studio/Forms';
import { ProjectFields } from '@/components/studio/ProjectFields';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { Breadcrumb } from '@/ui';
import type { load } from '@api/loaders/studio-project-new';

export const clientLoader = apiClientLoader<typeof load>('studio-project-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New project');

export default function NewProject() {
  const model = useSearchParams().get('model') === '1'; const t = useT();
  return (
    <div className="lf-stack lf-narrow" style={{ gap: 16 }}>
      <Breadcrumb items={[{ label: t('Projects'), href: '/studio/projects' }, { label: t('New project') }]} />
      <section className="lf-panel lf-stack lf-se__card" aria-label={t('New project')}>
        <div><h1 className="lf-h2">{t('New project')}</h1><p className="lf-caption">{model ? t('Start with the basics. On the next screen, upload your LDraw, Studio or Litor file — it stays a draft until you publish.') : t('Start with the basics. Next you can add photos and upload the model — it stays a draft until you publish.')}</p></div>
        <ActionForm action={createProject} submit={t('Create project')}><ProjectFields />{model && <input type="hidden" name="then" value="model" />}</ActionForm>
      </section>
    </div>
  );
}
