import { useLoaderData } from 'react-router';
import { Crumbs } from '@/components/commerce/Bits';
import { MemberEmail, SUPPORT_STATE, SupportThread } from '@/components/Support';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { Tag } from '@/ui';
import type { load } from '@api/loaders/ops-support-request';

export const clientLoader = apiClientLoader<typeof load>('ops-support-request');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Request · Support · Ops');

// Ops › Support › 하나 (Figma SUP04): 이름 · 핸들로, 메일은 Show email (감사 로그)
export default function OpsSupportRequest() {
  const { t, topic } = useLoaderData<typeof clientLoader>();
  const [label, tone] = SUPPORT_STATE[t.status] ?? ['Open', 'warning'];
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <Crumbs items={[['Support', '/ops/support'], [t.subject]]} />
      <div className="lf-two-col">
        <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
          <div className="lf-row" style={{ gap: 10, alignItems: 'center' }}><h2 className="lf-h2">{t.subject}</h2><Tag color={tone}>{label}</Tag></div>
          <span className="lf-caption">{topic}</span>
          <SupportThread t={t} staff />
        </div>
        <aside className="lf-panel lf-stack" style={{ gap: 10 }} aria-label="Member">
          <h2 className="lf-h2">{t.member.name}{t.member.handle && <span className="lf-caption"> · @{t.member.handle}</span>}</h2>
          <p className="lf-caption">Joined {t.member.joined ? new Date(t.member.joined).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—'} · {t.member.projects} public projects</p>
          <MemberEmail requestId={t.id} />
        </aside>
      </div>
    </div>
  );
}
