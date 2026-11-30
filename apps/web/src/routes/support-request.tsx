import { useLoaderData } from 'react-router';
import { Crumbs } from '@/components/commerce/Bits';
import { SUPPORT_STATE, SupportThread } from '@/components/Support';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { Tag } from '@/ui';
import type { load } from '@api/loaders/support-request';

export const clientLoader = apiClientLoader<typeof load>('support-request');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Request · Help & support');

// Settings › Help & support › 문의 하나 (Figma SUP02)
export default function SupportRequest() {
  const { t, topic } = useLoaderData<typeof clientLoader>();
  const [label, tone] = SUPPORT_STATE[t.status] ?? ['Open', 'warning'];
  return (
    <main className="lf-page lf-page--narrow">
      <Crumbs items={[['Settings', '/settings/profile'], ['Help & support', '/settings/help'], [t.subject]]} />
      <div className="lf-row" style={{ gap: 10, alignItems: 'center', margin: '16px 0 4px' }}><h1 className="lf-title">{t.subject}</h1><Tag color={tone}>{label}</Tag></div>
      <p className="lf-caption" style={{ marginBottom: 16 }}>{topic}</p>
      <SupportThread t={t} />
    </main>
  );
}
