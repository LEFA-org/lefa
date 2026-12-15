import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { deleteImport, retryImport } from '@/actions/imports';
import { LineList, StepHead } from '@/components/import/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { importOutcome } from '@/lib/import-outcome';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Tag } from '@/ui';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Import complete');

// IMP-10 결과 — 만든 초안 · 실패한 묶음 · 다시 시도
export default function ImportComplete() {
  const { job, groups, items, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const [busy, setBusy] = useState(false); const t = useT();
  const s = job.stats;
  const failed = groups.filter((g) => g.status === 'failed');
  const retry = async () => { setBusy(true); const r = await retryImport(job.id); setBusy(false); if (!r?.error) router.push(`/studio/import/${job.id}/processing`); };
  // 압축을 읽다가 실패 (HTML 압축 · 게시물 없음 등)
  if (!groups.length && (job.status === 'failed' || job.status === 'cancelled')) return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={0} title={job.status === 'cancelled' ? t('Import cancelled') : t('We couldn’t read this file')} />
      {job.status === 'failed' ? <Alert tone="danger" title={job.error ?? t('The file couldn’t be read.')}>{/download/i.test(job.error ?? '') ? null : t('Check the file and try again, or pick another source.')}</Alert>
        : <Alert tone="info" title={t('Nothing was imported.')} />}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <LinkButton href={`/studio/import/new/${job.source === 'instagram' ? 'instagram' : 'files'}`} variant="primary">{t('Choose another file')}</LinkButton>
        <LinkButton href="/studio/import/new">{t('Pick another source')}</LinkButton>
        <Button variant="ghost" onClick={async () => { await deleteImport(job.id); router.push('/studio/import'); }}>{t('Delete this import')}</Button>
      </div>
    </div>
  );
  const nItems = items.filter((i) => i.status === 'imported').length;
  const next = importOutcome(groups);
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <StepHead step={5} title={job.status === 'failed' ? t('Import failed') : job.status === 'partial' ? t('Import partly done') : t('Import complete')}
        sub={job.status === 'failed' ? (job.source === 'instagram' ? t('Nothing could be created.') : t('None of the drafts could be created.')) : t('Your creations are ready to edit.')} />
      {failed.length > 0 && <Alert tone={job.status === 'failed' ? 'danger' : 'warning'} title={t('{n} of {total} couldn’t be created', { n: failed.length, total: groups.length })}><LineList lines={failed.map((g) => t('“{title}” failed: {error}', { title: g.title, error: g.error ?? t('unknown error') }))} /></Alert>}
      <section className="lf-panel lf-im-summary">
        <div className="lf-im-nums">
          {([[s.projects ?? 0, 'project', 'projects'], [s.posts ?? nItems, job.source === 'instagram' ? 'post imported' : 'photo imported', job.source === 'instagram' ? 'posts imported' : 'photos imported'], [s.images ?? 0, 'photo', 'photos'], [s.failed ?? failed.length, 'failed', 'failed']] as [number, string, string][]).map(([n, one, many]) => <div key={many}><b>{n}</b><span className="lf-caption">{t.ctx(n === 1 ? one : many, 'count label')}</span></div>)}
        </div>
        <ul className="lf-im-created">
          {groups.map((g) => {
            const its = items.filter((i) => i.groupId === g.id); const n = its.reduce((a, i) => a + i.media.length, 0); const logs = g.mode !== 'post' && its.some((i) => i.role === 'build_log' || i.alsoBuildLog) ? 1 : 0;
            const cover = its.flatMap((i) => i.media).find((m) => m.key === g.coverKey) ?? its[0]?.media[0];
            const dest = projects.find((p) => p.id === g.targetProjectId)?.title;
            const meta = g.status === 'failed' ? g.error ?? t('Failed') : g.mode === 'existing' ? t('Added {photos} to your work', { photos: t.plural(n, 'photo') }) : g.mode === 'post' ? `${job.source === 'instagram' ? t('Published post') : t('Post draft')} · ${t.plural(n, 'photo')}` : `${t('New work · draft')} · ${t.plural(n, 'photo')}${logs ? ` · ${t.plural(logs, 'build log post')}` : ''}`;
            const href = g.postId && g.mode === 'post' ? `/studio/posts/${g.postId}` : g.projectId ? `/studio/projects/${g.projectId}` : null;
            return (
              <li key={g.id}>
                <span className="lf-im-item__thumb">{cover && !job.stats.tempCleared && <img src={cover.url} alt="" />}</span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{g.mode === 'existing' ? dest ?? g.title : g.title}</b><span className="lf-caption">{meta}</span></span>
                {g.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : g.status === 'done' ? <Tag color={g.mode === 'existing' ? 'success' : 'warning'} dot>{g.mode === 'existing' ? t.ctx('Updated', 'status') : g.mode === 'post' && job.source === 'instagram' ? t('Published') : t('Draft')}</Tag> : <Tag color="neutral">{t('Not created')}</Tag>}
                {href && <LinkButton href={href} size="sm">{g.mode === 'existing' ? t('Open') : t('Edit')}</LinkButton>}
              </li>
            );
          })}
        </ul>
      </section>
      {job.status !== 'failed' && job.source === 'instagram' && (s.posts ?? nItems) > 0 && <Alert tone="success" title={t('Your Instagram posts are public now')}>{t('Anyone can see them on Lefa. Hide or delete any of them in Studio › Posts. Your works are still drafts.')} <Link className="lf-link" href="/studio/posts">{t('Go to my posts')}</Link></Alert>}
      {job.status !== 'failed' && <Alert tone="info" title={job.source === 'instagram' ? t('Your works aren’t public yet') : t('Drafts aren’t public yet')}>{t('Open each work in Studio to add a 3D model or parts list if you have one, then publish.')}</Alert>}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        {failed.length > 0 && <Button variant="primary" leadingIcon={<RotateCcw size={16} />} loading={busy} onClick={() => void retry()}>{t('Retry failed items')}</Button>}
        {/* F3: 작품 하나 → 그 작품의 사진·3D, 여럿 → 초안 목록, 게시물만 → Posts */}
        <LinkButton href={next.href} variant={failed.length ? 'secondary' : 'primary'}>{t(next.label)}</LinkButton>
        <LinkButton href="/studio/import/new">{t('Import more creations')}</LinkButton>
      </div>
    </div>
  );
}
