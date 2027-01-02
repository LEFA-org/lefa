import { useLoaderData } from 'react-router';
import { Avatar, EmptyState, NativeSelect, Tag } from 'ultima-ds';
import { FeedbackStatusTag } from '@/components/feedback/Detail';
import Link from '@/components/Link';
import { OpsSearch } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { categoryLabel, FEEDBACK_CATEGORIES, FEEDBACK_PRIORITIES, FEEDBACK_STATUSES, FEEDBACK_TYPES, priorityLabel, typeLabel } from '@api/lib/user-feedback-config';
import type { load } from '@api/loaders/ops-feedback';
import '@/styles/feedback.css';

export const clientLoader = apiClientLoader<typeof load>('ops-feedback');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Feedback · Ops');

// Ops › Feedback Dashboard: 전체 · 미처리 · 개선 중 · 반영 완료, 검색 · 거르기 (주소의 검색어가 곧 거르기)
export default function OpsFeedback() {
  const { filters, rows, counts } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT();
  const href = (patch: Partial<typeof filters>) => { const p = new URLSearchParams(Object.entries({ ...filters, ...patch }).filter(([, v]) => v)); return `/ops/feedback${p.size ? `?${p}` : ''}`; };
  const cards: [string, number, string][] = [['All', counts.total, ''], ['Untriaged', counts.open, 'open'], ['Being improved', counts.inProgress, 'in_progress'], ['Shipped', counts.done, 'done']];
  const select = (key: 'type' | 'category' | 'status' | 'priority', label: string, all: string, options: readonly (readonly unknown[])[]) => (
    <NativeSelect aria-label={t(label)} value={filters[key]} onChange={(e) => router.push(href({ [key]: e.target.value }))}>
      <option value="">{t(all)}</option>
      {key === 'status' && <option value="open">{t('Untriaged')}</option>}
      {options.map(([k, l]) => <option key={k as string} value={k as string}>{t(l as string)}</option>)}
    </NativeSelect>
  );
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <h2 className="lf-fbk-h">{t('Feedback Dashboard')}</h2>
      <ul className="lf-fbk-stats">
        {cards.map(([label, n, status]) => <li key={label}><Link href={href({ status })} className="lf-panel" aria-current={filters.status === status ? 'true' : undefined}><span className="lf-caption">{t(label)}</span><b>{n}</b></Link></li>)}
      </ul>
      <div className="lf-row lf-row--wrap lf-fbk-filters">
        <OpsSearch base="/ops/feedback" q={filters.q} placeholder={t('Search feedback')} keep={{ type: filters.type, category: filters.category, status: filters.status, priority: filters.priority, user: filters.user }} />
        {select('type', 'Feedback type', 'All types', FEEDBACK_TYPES)}
        {select('category', 'Related feature', 'All features', FEEDBACK_CATEGORIES)}
        {select('status', 'Status', 'Any status', FEEDBACK_STATUSES)}
        {select('priority', 'Priority', 'Any priority', FEEDBACK_PRIORITIES)}
        {filters.user && <Link href={href({ user: '' })} className="lf-link">{t('From {name} — clear', { name: `@${filters.user}` })}</Link>}
      </div>
      {rows.length ? (
        <ul className="ops-rows ops-rows--flush ops-card">{rows.map((r) => {
          const who = r.handle ? `@${r.handle}` : r.anonymous ? t('Not logged in') : r.name;
          return (
            <li key={r.id} className="ops-row ops-row--sel ops-row--plain">
              <Avatar name={r.name || r.handle || '?'} size="md" tone="neutral" />
              <span className="ops-row__t">
                <b><Link href={`/ops/feedback/${r.id}`} className="ops-rowlink">{r.title}</Link></b>
                <span>{r.receipt} · {t(typeLabel(r.type))}{r.userReplied ? ` · ${t('New reply')}` : ''} · {r.handle ? <Link href={href({ user: r.handle })} className="lf-link">{who}</Link> : who} · {t(categoryLabel(r.category))}</span>
              </span>
              <span className="ops-row__r">
                {r.priority === 'normal' ? <span className="ops-dim ops-nowrap">{t(priorityLabel(r.priority))}</span> : <Tag color={r.priority === 'urgent' ? 'danger' : r.priority === 'high' ? 'warning' : 'neutral'}>{t(priorityLabel(r.priority))}</Tag>}
                <FeedbackStatusTag s={r.status} />
                <span className="ops-dim ops-nowrap">{t.ago(r.updatedAt)}</span>
              </span>
            </li>
          );
        })}</ul>
      ) : <EmptyState title={t('Nothing here')} />}
    </div>
  );
}
