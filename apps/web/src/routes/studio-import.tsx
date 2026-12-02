import { History, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { ContinueButton, DeleteJobButton, JobRow, SourceCard } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-import';

export const clientLoader = apiClientLoader<typeof load>('studio-import');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Import');

export const SOURCES: [string, string, string, boolean?][] = [
  ['instagram', 'Instagram', 'Upload your “Download your information” archive'],
  ['files', 'Local files', 'Photos, folders and ZIP files'],
  ['flickr', 'Flickr', 'Photo library', true],
  ['rebrickable', 'Rebrickable', 'Link your MOCs', true],
];

// IMP-01 가져오기 개요 (처음이면 안내 중심). 위 표의 이름 · 설명은 그릴 때 t()로
export default function ImportOverview() {
  const { overview, active, recent, total } = useLoaderData<typeof clientLoader>(); const t = useT();
  if (!total) return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">{t('Import')}</h1><p className="lf-caption lf-im-sub">{t('Bring your existing creations into Lefa.')}</p></div>
      <section className="lf-im-hero">
        <div className="lf-im-hero__art" aria-hidden><span /><span /><span /><span /></div>
        <h2 className="lf-h2">{t('Already sharing your builds somewhere else?')}</h2>
        <p className="lf-caption">{t('Bring your Instagram posts or photo folders. We help you sort them into projects — you check everything before anything goes public.')}</p>
        <div className="lf-row lf-row--wrap" style={{ gap: 8, justifyContent: 'center' }}>
          <LinkButton href="/studio/import/new/instagram" variant="primary">{t('Import from Instagram')}</LinkButton>
          <LinkButton href="/studio/import/new/files">{t('Upload photos')}</LinkButton>
        </div>
      </section>
      <ol className="lf-im-how">
        {[['Pick a source', 'Instagram archive or your own photos and folders.'], ['Choose and group', 'Select posts and group them into creations. We suggest groups for you.'], ['Review drafts', 'Projects are created as drafts. Publish them from Studio when you’re ready.']].map(([h, s], i) => (
          <li key={h} className="lf-panel"><span className="lf-im-num">{i + 1}</span><b>{t(h!)}</b><span className="lf-caption">{t(s!)}</span></li>
        ))}
      </ol>
    </div>
  );
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">{t('Import')}</h1><p className="lf-caption lf-im-sub">{t('Bring your existing creations into Lefa. Nothing is published until you say so.')}</p></div>
        <LinkButton href="/studio/import/new" variant="primary" icon={<Plus size={16} />}>{t('New import')}</LinkButton>
      </div>
      <div className="lf-im-stats">
        {[[t('Imported projects'), overview.imported, overview.drafts ? (overview.drafts === 1 ? t('1 still a draft') : t('{n} still drafts', { n: overview.drafts })) : t('All published')], [t('Drafts'), overview.drafts, t('Ready to publish')], [t('Connected accounts'), overview.connected, t('Uploads only for now')]].map(([l, n, s]) => (
          <div key={l as string} className="lf-panel lf-im-stat"><span className="lf-caption">{l}</span><b>{n}</b><span className="lf-caption">{s}</span></div>
        ))}
      </div>
      <section className="lf-stack" style={{ gap: 12 }} aria-label={t('Import from')}>
        <h2 className="lf-h2">{t('Import from')}</h2>
        <div className="lf-im-sources">{SOURCES.map(([k, title, s, soon]) => <SourceCard key={k} source={k} title={t(title)} sub={t(s)} soon={soon} href={`/studio/import/new/${k}`} />)}</div>
      </section>
      {active.length > 0 && (
        <section className="lf-panel lf-im-list" aria-label={t('In progress')}>
          <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">{t('In progress')}</h2><span className="lf-caption">{t('You can leave — we keep working.')}</span></div>
          <ul>{active.map((j) => <JobRow key={j.id} j={j} action={<span className="lf-row" style={{ gap: 6 }}><ContinueButton j={j} /><DeleteJobButton j={j} /></span>} />)}</ul>
        </section>
      )}
      <section className="lf-panel lf-im-list" aria-label={t('Recent imports')}>
        <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">{t('Recent imports')}</h2><LinkButton href="/studio/import/history" variant="ghost" size="sm" icon={<History size={14} />}>{t('View history')}</LinkButton></div>
        {recent.length ? <ul>{recent.map((j) => <JobRow key={j.id} j={j} action={<span className="lf-row" style={{ gap: 6 }}>{j.status === 'partial' || j.status === 'failed' ? <LinkButton href={`/studio/import/history/${j.id}`} size="sm">{t('Retry')}</LinkButton> : null}<DeleteJobButton j={j} /></span>} />)}</ul>
          : <p className="lf-caption" style={{ padding: '4px 16px 16px' }}>{t('Finished imports show up here.')}</p>}
      </section>
    </div>
  );
}
