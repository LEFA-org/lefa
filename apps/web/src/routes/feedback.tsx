import { Inbox } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { EmptyState, Tag } from 'ultima-ds';
import { FeedbackStatusTag } from '@/components/feedback/Detail';
import { FeedbackButton } from '@/components/feedback/Feedback';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { categoryLabel, typeLabel } from '@api/lib/user-feedback-config';
import type { load } from '@api/loaders/feedback';

export const clientLoader = apiClientLoader<typeof load>('feedback');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('My Feedback');

export default function MyFeedback() {
  const { rows } = useLoaderData<typeof clientLoader>(); const t = useT();
  return (
    <main className="lf-page lf-stack lf-fbk-page" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h1 className="lf-title">{t('My Feedback')}</h1><p className="lf-caption">{t('Only you and the Lefa team see it.')}</p></div>
        <FeedbackButton variant="button" />
      </div>
      {rows.length ? (
        <ul className="lf-fbk-list">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/feedback/${r.id}`} className="lf-panel lf-fbk-row">
                <span className="lf-stack lf-grow" style={{ gap: 4, minWidth: 0 }}>
                  <b className="lf-clamp1">{r.title}</b>
                  <span className="lf-caption">{r.receipt} · {t(typeLabel(r.type))} · {t(categoryLabel(r.category))} · {t.ago(r.updatedAt)}</span>
                </span>
                {r.replies > 0 && <Tag color="info">{t('Replies {n}', { n: r.replies })}</Tag>}
                <FeedbackStatusTag s={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={<Inbox size={20} />} title={t('Nothing sent yet')} description={t('What you send shows up here with its status and our replies.')} />}
    </main>
  );
}
