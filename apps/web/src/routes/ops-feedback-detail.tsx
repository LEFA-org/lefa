import { useLoaderData } from 'react-router';
import { FeedbackPane } from '@/components/ops/FeedbackPane';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-feedback-detail';

export const clientLoader = apiClientLoader<typeof load>('ops-feedback-detail');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Feedback · Ops');

export default function OpsFeedbackDetail() {
  const { item } = useLoaderData<typeof clientLoader>();
  return <Detail key={item.id} />;
}

function Detail() {
  const { item } = useLoaderData<typeof clientLoader>(); const t = useT();
  const a = item.admin!;
  return (
    <div className="lf-stack lf-fbk-page" style={{ gap: 16 }}>
      <Link href="/ops/feedback" className="lf-link lf-fbk-back">← {t('Feedback Dashboard')}</Link>
      <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-title lf-fbk-title">{item.title}</h2><span className="lf-caption">{a.userId ? a.name : t('Not logged in')}{a.handle && <> · <Link href={`/ops/feedback?user=${a.handle}`} className="lf-link">@{a.handle}</Link></>}</span></div>
      <FeedbackPane item={item} />
    </div>
  );
}
