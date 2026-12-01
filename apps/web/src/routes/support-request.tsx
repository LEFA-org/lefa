import { useLoaderData } from 'react-router';
import { Crumbs } from '@/components/commerce/Bits';
import { SUPPORT_STATE, SupportThread } from '@/components/Support';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { load } from '@api/loaders/support-request';

export const clientLoader = apiClientLoader<typeof load>('support-request');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Request · Help & support');

// Settings › Help & support › 문의 하나 (Figma SUP02)
export default function SupportRequest() {
  const { t: req, topic } = useLoaderData<typeof clientLoader>(); const t = useT();
  const [label, tone] = SUPPORT_STATE[req.status] ?? ['Open', 'warning'];
  return (
    <main className="lf-page lf-page--narrow">
      <Crumbs items={[[t('Settings'), '/settings/profile'], [t('Help & support'), '/settings/help'], [req.subject]]} />
      <div className="lf-row" style={{ gap: 10, alignItems: 'center', margin: '16px 0 4px' }}><h1 className="lf-title">{req.subject}</h1><Tag color={tone}>{t.ctx(label, 'state')}</Tag></div>
      <p className="lf-caption" style={{ marginBottom: 16 }}>{t(topic)}</p>
      <SupportThread t={req} />
    </main>
  );
}
