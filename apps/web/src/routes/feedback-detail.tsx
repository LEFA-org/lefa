import { useLoaderData } from 'react-router';
import { FeedbackBody, FeedbackThread } from '@/components/feedback/Detail';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/feedback-detail';

export const clientLoader = apiClientLoader<typeof load>('feedback-detail');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('My Feedback');

export default function MyFeedbackDetail() {
  const { item } = useLoaderData<typeof clientLoader>(); const t = useT();
  return (
    <main className="lf-page lf-stack lf-fbk-page" style={{ gap: 16 }}>
      <Link href="/feedback" className="lf-link lf-fbk-back">← {t('My Feedback')}</Link>
      <h1 className="lf-title lf-fbk-title">{item.title}</h1>
      <FeedbackBody item={item} />
      <FeedbackThread item={item} />
    </main>
  );
}
