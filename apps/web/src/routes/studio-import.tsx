import { History, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { ContinueButton, DeleteJobButton, JobRow, SourceCard } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-import';
import '@/styles/rd-pages.css';

export const clientLoader = apiClientLoader<typeof load>('studio-import');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Import');

// [종류, 이름, 설명, 가는 곳, 준비 중]. 링크로 붙이는 길(Rebrickable · 외부 링크)은 링크 화면으로
export const SOURCES: [string, string, string, string, boolean?][] = [
  ['instagram', 'Instagram', 'Upload your “Download your information” archive', '/studio/import/new/instagram'],
  ['files', 'Local files', 'Photos, folders and ZIP files', '/studio/import/new/files'],
  ['rebrickable', 'Rebrickable', 'Link your existing MOCs.', '/studio/import/link'],
  ['url', 'External link', 'Link a post, video or portfolio page.', '/studio/import/link'],
  ['flickr', 'Flickr', 'Photo library', '/studio/import/new/flickr', true],
];

// IMP-01 가져오기 개요 (처음이면 안내 중심). 위 표의 이름 · 설명은 그릴 때 t()로
export default function ImportOverview() {
  const { overview, active, recent, total } = useLoaderData<typeof clientLoader>(); const t = useT();
  return (
    <div className="lf-stack lf-rd-import" style={{ gap: 24 }}>
      <div className="lf-stack" style={{ gap: 6 }}>
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
          <h1 className="lf-title">{t('Import')}</h1>
          <LinkButton href="/studio/import/new" variant="primary" icon={<Plus size={16} />}>{t('New import')}</LinkButton>
        </div>
        <p className="lf-caption lf-im-sub">{t('Bring your existing creations into Lefa. Nothing is published until you say so.')}</p>
      </div>
      {/* 아직 아무것도 없으면 0만 셋 — 숨긴다 */}
      {!!(overview.imported || overview.drafts || overview.connected) && <div className="lf-im-stats">
        {[[t('Imported works'), overview.imported, overview.drafts ? (overview.drafts === 1 ? t('1 still a draft') : t('{n} still drafts', { n: overview.drafts })) : t('All published')], [t('Drafts'), overview.drafts, t('Ready to publish')], [t('Connected accounts'), overview.connected, t('Only file uploads for now')]].map(([l, n, s]) => (
          <div key={l as string} className="lf-panel lf-im-stat"><span className="lf-caption">{l}</span><b>{n}</b><span className="lf-caption">{s}</span></div>
        ))}
      </div>}
      <section className="lf-stack" style={{ gap: 12 }} aria-label={t('Import from')}>
        <h2 className="lf-h2">{t('Import from')}</h2>
        <div className="lf-im-sources">{SOURCES.map(([k, title, s, to, soon]) => <SourceCard key={k} source={k} title={t(title)} sub={t(s)} soon={soon} href={to} />)}</div>
      </section>
      {active.length > 0 && (
        <section className="lf-panel lf-im-list" aria-label={t('In progress')}>
          <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">{t('In progress')}</h2><span className="lf-caption">{t('You can leave this page. The import keeps going.')}</span></div>
          <ul>{active.map((j) => <JobRow key={j.id} j={j} action={<span className="lf-row" style={{ gap: 6 }}><ContinueButton j={j} /><DeleteJobButton j={j} /></span>} />)}</ul>
        </section>
      )}
      <section className="lf-panel lf-im-list" aria-label={t('Recent imports')}>
        <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2">{t('Recent imports')}</h2><LinkButton href="/studio/import/history" variant="ghost" size="sm" icon={<History size={14} />}>{t('View history')}</LinkButton></div>
        {recent.length ? <ul>{recent.map((j) => <JobRow key={j.id} j={j} action={<span className="lf-row" style={{ gap: 6 }}>{j.status === 'partial' || j.status === 'failed' ? <LinkButton href={`/studio/import/history/${j.id}`} size="sm">{t('Retry')}</LinkButton> : null}<DeleteJobButton j={j} /></span>} />)}</ul>
          : <p className="lf-caption" style={{ padding: '4px 16px 16px' }}>{t('Finished imports show up here.')}</p>}
      </section>
      {!total && <p className="lf-caption" style={{ lineHeight: 1.6 }}>{t('How it works: pick a source, select the posts and group them by build, then review the drafts. Works are created as drafts — publish them from Studio when you’re ready.')}</p>}
    </div>
  );
}
