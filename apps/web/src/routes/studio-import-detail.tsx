import { MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { cancelImport, clearImportFiles, deleteImport, retryImport } from '@/actions/imports';
import { Crumbs } from '@/components/commerce/Bits';
import { LineList, StatusTag } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader } from '@/lib/api';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, DropdownMenu, IconButton, MenuItem, Tag, useToast } from '@/ui';
import { importPath, isActive, SOURCE_LABEL } from '@api/lib/import/steps';
import type { load } from '@api/loaders/studio-import-detail';

export const clientLoader = apiClientLoader<typeof load>('studio-import-detail');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = ({ loaderData }: { loaderData?: Awaited<ReturnType<typeof load>> }) => studioTitle(loaderData?.job.title ?? 'Import');

// IMP-12 작업 상세 — 만든 것 · 실패한 것 · 원본 수
export default function ImportDetail() {
  const { job, items, groups } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const { toast } = useToast(); const [busy, setBusy] = useState(false); const t = useT(); const ask = useConfirm();
  const failed = groups.filter((g) => g.status === 'failed');
  const active = isActive(job.status);
  const act = async (fn: () => Promise<{ error?: string; message?: string } | undefined>, ok?: string, then?: string) => {
    setBusy(true); const r = await fn(); setBusy(false);
    if (r?.error) { toast({ title: r.error, tone: 'danger' }); return; }
    if (ok) toast({ title: ok, tone: 'success' });
    if (then) router.push(then); else router.refresh();
  };
  const unread = items.filter((i) => i.status === 'failed');
  const counts: [string, number][] = [[job.source === 'instagram' ? t('Posts found') : t('Photos uploaded'), items.length], [t('Imported'), items.filter((i) => i.status === 'imported').length], [t('Not selected'), items.filter((i) => !i.selected && i.status === 'ok').length], [t('Couldn’t read'), unread.length]];
  const started = t.date(job.createdAt, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <RefreshWhile active={job.status === 'fetching' || job.status === 'processing'} ms={2000} />
      <Crumbs items={[[t('Import'), '/studio/import'], [t('History'), '/studio/import/history'], [job.title]]} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <div className="lf-row lf-row--wrap" style={{ gap: 10 }}><h1 className="lf-title">{job.title}</h1><StatusTag job={job} /></div>
          <p className="lf-caption lf-im-sub">{t(SOURCE_LABEL[job.source] ?? job.source)}{job.stats.account ? ` · @${job.stats.account}` : ''} · {t('started {date}', { date: started })} · {t.plural(items.length, job.source === 'instagram' ? 'post' : 'photo')}</p>
        </div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {active && job.status !== 'processing' && <LinkButton href={importPath(job)} variant="primary">{t('Continue')}</LinkButton>}
          {(failed.length > 0 || (job.status === 'failed' && !groups.length)) && <Button variant="primary" leadingIcon={<RotateCcw size={16} />} loading={busy} onClick={() => void act(() => retryImport(job.id), undefined, groups.length ? `/studio/import/${job.id}/processing` : `/studio/import/${job.id}`)}>{t('Retry failed items')}</Button>}
          {!active && <Button variant="secondary" loading={busy} onClick={() => void act(() => clearImportFiles(job.id), t('Temporary files deleted'))}>{t('Delete temporary files')}</Button>}
          <DropdownMenu aria-label={t('Import actions')} width={220} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More')} />}>
            {active && <MenuItem onClick={async () => { if (await ask({ title: t('Cancel this import? Nothing more is created.'), confirmLabel: t('Cancel import'), cancelLabel: t('Back') })) void act(() => cancelImport(job.id), t('Import cancelled')); }}>{t('Cancel import')}</MenuItem>}
            <MenuItem danger icon={<Trash2 size={16} />} disabled={job.status === 'fetching' || job.status === 'processing'} onClick={async () => { if (await ask({ title: t('Delete this import from your history? Works it created stay.'), confirmLabel: t('Delete') })) void act(() => deleteImport(job.id), t('Import deleted'), '/studio/import/history'); }}>{t('Delete import')}</MenuItem>
          </DropdownMenu>
        </div>
      </div>
      {job.status === 'failed' && !groups.length && <Alert tone="danger" title={t('We couldn’t read this file')}>{job.error ?? undefined}</Alert>}
      {failed.length > 0 && <Alert tone="warning" title={t('{n} of {total} couldn’t be created', { n: failed.length, total: groups.length })}><LineList lines={failed.map((g) => t('“{title}” failed: {error}', { title: g.title, error: g.error ?? t('unknown error') }))} /></Alert>}
      {job.status === 'cancelled' && <Alert tone="info" title={t('This import was cancelled.')} />}
      <div className="lf-im-cols">
        <section className="lf-panel lf-im-list" aria-label={t('Created')}>
          <div className="lf-im-list__head"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Created')}</h2></div>
          {groups.length === 0 ? <p className="lf-caption" style={{ padding: '0 16px 16px' }}>{active ? t('Nothing created yet.') : t('Nothing was created.')}</p> : (
            <ul>{groups.map((g) => {
              const its = items.filter((i) => i.groupId === g.id); const n = its.reduce((a, i) => a + i.media.length, 0);
              const cover = its.flatMap((i) => i.media).find((m) => m.key === g.coverKey) ?? its[0]?.media[0];
              const href = g.mode === 'post' && g.postId ? `/studio/posts/${g.postId}` : g.projectId ? `/studio/projects/${g.projectId}` : null;
              return (
                <li key={g.id} className="lf-im-job">
                  <span className="lf-im-item__thumb">{cover && !job.stats.tempCleared && <img src={cover.url} alt="" />}</span>
                  <span className="lf-im-job__main"><b className="lf-clamp1">{g.title}</b><span className="lf-caption">{g.mode === 'post' ? t('Post draft') : g.mode === 'existing' ? t('Add to work') : t('Work draft')} · {t.plural(n, 'photo')}{g.error ? ` · ${g.error}` : ''}</span></span>
                  {g.status === 'done' ? <Tag color="success" dot>{t.ctx('Created', 'status')}</Tag> : g.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="neutral">{t('Waiting')}</Tag>}
                  {href && <LinkButton href={href} size="sm">{t('Open')}</LinkButton>}
                </li>
              );
            })}</ul>
          )}
        </section>
        <aside className="lf-panel lf-stack lf-im-side" style={{ gap: 10 }}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Source files')}</h2>
          {counts.map(([k, v]) => <div key={k} className="lf-row lf-row--between"><span className="lf-caption">{k}</span><b style={{ fontWeight: 500 }}>{v}</b></div>)}
          {unread.length > 0 && <><hr className="lf-im-hr" /><LineList className="lf-caption" lines={[...unread.slice(0, 5).map((i) => `${i.caption || t('Untitled')} — ${i.error ?? t('couldn’t read')}`), ...(unread.length > 5 ? [t('and {n} more', { n: unread.length - 5 })] : [])]} /></>}
        </aside>
      </div>
    </div>
  );
}
