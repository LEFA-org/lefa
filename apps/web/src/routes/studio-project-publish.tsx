import { useLoaderData } from 'react-router';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-project-publish';

// 게시 확인 (S04). 비교 · 확인 · 게시 화면은 S04 갈래가 만든다 (actions/work-draft publishWork · unpublishWork)
export const clientLoader = apiClientLoader<typeof load>('studio-project-publish');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Check before publishing');

export default function StudioProjectPublish() {
  const { state } = useLoaderData<typeof clientLoader>();
  const t = useT();
  return (
    <div className="lf-stack">
      <h1>{t('Check before publishing')}</h1>
      <p>{String(state.values.title)}</p>
      <div><LinkButton href={`/studio/projects/${state.id}`}>{t('Back to the work')}</LinkButton></div>
    </div>
  );
}
