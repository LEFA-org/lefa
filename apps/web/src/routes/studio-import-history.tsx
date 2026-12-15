import { Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Crumbs } from '@/components/commerce/Bits';
import { DeleteJobButton, SourceIcon, StatusTag, jobSummary } from '@/components/import/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QuerySelect } from '@/components/studio/Bits';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { SOURCE_LABEL } from '@api/lib/import/steps';
import type { load } from '@api/loaders/studio-import-history';

export const clientLoader = apiClientLoader<typeof load>('studio-import-history');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Import history');

const when = (t: T, iso: string) => { const d = new Date(iso); const today = new Date().toDateString() === d.toDateString(); return today ? t('Today, {time}', { time: d.toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit', hour12: false }) }) : t.date(iso, { month: 'short', day: 'numeric' }); };

// IMP-11 가져오기 이력
export default function ImportHistory() {
  const { list, counts, source, status } = useLoaderData<typeof clientLoader>(); const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <Crumbs items={[[t('Import'), '/studio/import'], [t('History')]]} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">{t('Import history')}</h1><p className="lf-caption lf-im-sub">{t('Deleting an import only removes its temporary files. The works it made stay. Temporary files are removed 7 days after an import finishes. Imports left unfinished for 30 days are cancelled.')}</p></div>
        <LinkButton href="/studio/import/new" variant="primary" icon={<Plus size={16} />}>{t('New import')}</LinkButton>
      </div>
      <div className="lf-im-stats lf-im-stats--4">{[['All imports', counts.all], ['In progress', counts.active], ['Completed', counts.complete], ['Failed', counts.failed]].map(([l, n]) => <div key={l as string} className="lf-panel lf-im-stat"><span className="lf-caption">{t(l as string)}</span><b>{n}</b></div>)}</div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <QuerySelect name="source" value={source} label={t('Source')} options={[['', t('All sources')], ['instagram', 'Instagram'], ['files', t('Local files')]]} />
        <QuerySelect name="status" value={status} label={t('Status')} options={[['', t('All statuses')], ['active', t('In progress')], ['complete', t('Completed')], ['partial', t('Partly done')], ['failed', t('Failed')], ['cancelled', t('Cancelled')]]} />
      </div>
      {list.length === 0 ? <EmptyState title={counts.all ? t('No imports match') : t('No imports yet')} description={counts.all ? t('Try another filter.') : t('Bring your Instagram posts or photo folders into Lefa.')} actions={<LinkButton href={counts.all ? '/studio/import/history' : '/studio/import/new'} variant="primary">{counts.all ? t('Clear filters') : t('New import')}</LinkButton>} /> : (
        <div className="lf-sp__tablewrap">
          <table className="lf-table lf-im-table">
            <thead><tr><th>{t('Source')}</th><th>{t('Import')}</th><th>{t('Started')}</th><th>{t.ctx('Result', 'import')}</th><th>{t('Status')}</th><th aria-label={t('Delete import')} /></tr></thead>
            <tbody>{list.map((j) => (
              <tr key={j.id}>
                <td><span className="lf-row" style={{ gap: 8 }}><SourceIcon source={j.source} />{t(SOURCE_LABEL[j.source] ?? j.source)}</span></td>
                <td><Link href={`/studio/import/history/${j.id}`} className="lf-link-quiet"><b className="lf-clamp1" style={{ fontWeight: 500 }}>{j.title}{j.stats.account ? ` · @${j.stats.account}` : ''}</b></Link></td>
                <td className="lf-caption">{when(t, j.createdAt)}</td>
                <td className="lf-caption">{jobSummary(j, t)}</td>
                <td><StatusTag job={j} /></td>
                <td><DeleteJobButton j={j} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
