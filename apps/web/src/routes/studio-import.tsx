import { History, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { ContinueButton, JobRow, SourceCard } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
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

// IMP-01 가져오기 개요 (처음이면 안내 중심)
export default function ImportOverview() {
  const { overview, active, recent, total } = useLoaderData<typeof clientLoader>();
  if (!total) return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">Import</h1><p className="lf-caption lf-im-sub">Bring your existing creations into Lefa.</p></div>
      <section className="lf-im-hero">
        <div className="lf-im-hero__art" aria-hidden><span /><span /><span /><span /></div>
        <h2 className="lf-h2">Already sharing your builds somewhere else?</h2>
        <p className="lf-caption">Bring your Instagram posts or photo folders. We help you sort them into projects — you check everything before anything goes public.</p>
        <div className="lf-row lf-row--wrap" style={{ gap: 8, justifyContent: 'center' }}>
          <LinkButton href="/studio/import/new/instagram" variant="primary">Import from Instagram</LinkButton>
          <LinkButton href="/studio/import/new/files">Upload photos</LinkButton>
        </div>
      </section>
      <ol className="lf-im-how">
        {[['Pick a source', 'Instagram archive or your own photos and folders.'], ['Choose and group', 'Select posts and group them into creations. We suggest groups for you.'], ['Review drafts', 'Projects are created as drafts. Publish them from Studio when you’re ready.']].map(([t, s], i) => (
          <li key={t} className="lf-panel"><span className="lf-im-num">{i + 1}</span><b>{t}</b><span className="lf-caption">{s}</span></li>
        ))}
      </ol>
    </div>
  );
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">Import</h1><p className="lf-caption lf-im-sub">Bring your existing creations into Lefa. Nothing is published until you say so.</p></div>
        <LinkButton href="/studio/import/new" variant="primary" icon={<Plus size={16} />}>New import</LinkButton>
      </div>
      <div className="lf-im-stats">
        {[['Imported projects', overview.imported, overview.drafts ? `${overview.drafts} still ${overview.drafts === 1 ? 'a draft' : 'drafts'}` : 'All published'], ['Drafts', overview.drafts, 'Ready to publish'], ['Connected accounts', overview.connected, 'Uploads only for now']].map(([l, n, s]) => (
          <div key={l as string} className="lf-panel lf-im-stat"><span className="lf-caption">{l}</span><b>{n}</b><span className="lf-caption">{s}</span></div>
        ))}
      </div>
      <section className="lf-stack" style={{ gap: 12 }} aria-label="Import from">
        <h2 className="lf-h2">Import from</h2>
        <div className="lf-im-sources">{SOURCES.map(([k, t, s, soon]) => <SourceCard key={k} source={k} title={t} sub={s} soon={soon} href={`/studio/import/new/${k}`} />)}</div>
      </section>
      {active.length > 0 && (
        <section className="lf-panel lf-im-list" aria-label="In progress">
          <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">In progress</h2><span className="lf-caption">You can leave — we keep working.</span></div>
          <ul>{active.map((j) => <JobRow key={j.id} j={j} action={<ContinueButton j={j} />} />)}</ul>
        </section>
      )}
      <section className="lf-panel lf-im-list" aria-label="Recent imports">
        <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">Recent imports</h2><LinkButton href="/studio/import/history" variant="ghost" size="sm" icon={<History size={14} />}>View history</LinkButton></div>
        {recent.length ? <ul>{recent.map((j) => <JobRow key={j.id} j={j} action={j.status === 'partial' || j.status === 'failed' ? <LinkButton href={`/studio/import/history/${j.id}`} size="sm">Retry</LinkButton> : undefined} />)}</ul>
          : <p className="lf-caption" style={{ padding: '4px 16px 16px' }}>Finished imports show up here.</p>}
      </section>
    </div>
  );
}
