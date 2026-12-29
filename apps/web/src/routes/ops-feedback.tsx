import { useLoaderData } from 'react-router';
import { EmptyState, NativeSelect, Tag } from 'ultima-ds';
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
        <div className="lf-panel lf-cm-flush lf-fnd-scroll"><table className="lf-table">
          <thead><tr><th>{t('Feedback')}</th><th>{t('Sent by')}</th><th>{t('Feature')}</th><th>{t('Status')}</th><th>{t('Priority')}</th><th className="lf-num">{t('Updated')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td className="lf-fbk-cell"><Link href={`/ops/feedback/${r.id}`} className="lf-link">{r.title}</Link><span className="lf-caption">{r.receipt} · {t(typeLabel(r.type))}{r.userReplied ? ` · ${t('New reply')}` : ''}</span></td>
              <td className="lf-nowrap">{r.handle ? <Link href={href({ user: r.handle })} className="lf-link">@{r.handle}</Link> : r.anonymous ? t('Not logged in') : r.name}</td>
              <td className="lf-nowrap">{t(categoryLabel(r.category))}</td>
              <td className="lf-nowrap"><FeedbackStatusTag s={r.status} /></td>
              <td className="lf-nowrap">{r.priority === 'normal' ? <span className="lf-caption">{t(priorityLabel(r.priority))}</span> : <Tag color={r.priority === 'urgent' ? 'danger' : r.priority === 'high' ? 'warning' : 'neutral'}>{t(priorityLabel(r.priority))}</Tag>}</td>
              <td className="lf-num lf-nowrap">{t.ago(r.updatedAt)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <EmptyState title={t('Nothing here')} />}
    </div>
  );
}
