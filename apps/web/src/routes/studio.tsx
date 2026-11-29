import { ArrowRight, Box, FolderPlus, MessageCircle, Plus } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ConversionSteps, eta, overall } from '@/components/studio/Bits';
import { ImportShortcut } from '@/components/studio/ImportShortcut';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { Alert, EmptyState, Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio';

export const clientLoader = apiClientLoader<typeof load>('studio');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

const ago = (iso: string) => { const t = timeAgo(iso); return t === 'now' ? 'just now' : /\d[mhd]$/.test(t) ? `${t} ago` : t; };

export default function StudioHome() {
  const { displayName, s, work, conversion: c, recent, review } = useLoaderData<typeof clientLoader>();
  const busy = !!c && (c.status === 'uploaded' || c.status === 'converting');
  const kpis: [string, string, string | null, 'warning' | null][] = [
    ['Open feedback', String(s.open + s.review), s.review ? `${s.review} need review` : s.open ? 'Pinned on your models' : 'All caught up', s.review ? 'warning' : null],
    ['Model conversion', c && busy ? '1' : '0', c ? (busy ? `v${c.number} converting · ${overall(c, true)}%` : c.status === 'failed' ? `v${c.number} failed` : 'Nothing converting') : 'Nothing converting', c?.status === 'failed' ? 'warning' : null],
    ['Drafts', String(s.draft_projects + s.draft_posts), `${s.draft_projects} project${s.draft_projects === 1 ? '' : 's'} · ${s.draft_posts} post${s.draft_posts === 1 ? '' : 's'}`, null],
    ['New followers', `${s.followers7 > 0 ? '+' : ''}${s.followers7.toLocaleString('en')}`, 'this week', null],
  ];
  return (
    <div className="lf-stack lf-sd" style={{ gap: 24 }}>
      <RefreshWhile active={busy} ms={3000} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-start' }}>
        <div className="lf-stack" style={{ gap: 2 }}><h1 className="lf-title">Welcome back, {displayName.split(' ')[0]}</h1><span className="lf-caption">Pick up where you left off</span></div>
        <div className="lf-row">
          <LinkButton href="/studio/projects/new" icon={<FolderPlus size={16} />}>New project</LinkButton>
          <LinkButton href="/studio/posts/new" variant="primary" icon={<Plus size={16} />}>New post</LinkButton>
        </div>
      </div>
      {s.published < 3 && <ImportShortcut />}

      <div className="lf-sd__kpis">{kpis.map(([l, n, sub, tone]) => (
        <div key={l} className="lf-panel lf-sd__kpi"><div className="lf-caption">{l}</div><div className="lf-sd__num">{n}</div><div className="lf-caption" data-tone={tone ?? undefined}>{sub}</div></div>
      ))}</div>

      <div className="lf-sd__grid">
        <div className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" aria-label="Continue working" style={{ gap: 12 }}>
            <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>Continue working</h2><Link href="/studio/projects" className="lf-row lf-caption" style={{ gap: 4 }}>All projects <ArrowRight size={14} /></Link></div>
            {work.length === 0 ? <EmptyState icon={<Box size={20} />} title="Nothing in progress" description="Start a project, add photos, and upload a model from Studio, LDraw or Litor." actions={<LinkButton href="/studio/projects/new" variant="primary">New project</LinkButton>} />
              : work.map((w) => (
                <div key={w.id} className="lf-sd__work">
                  <span className="lf-thumb" style={{ width: 48, height: 36, flex: 'none' }}>{w.thumb && <img src={w.thumb} alt="" />}</span>
                  <div className="lf-grow" style={{ minWidth: 0 }}>
                    <div className="lf-row" style={{ gap: 8 }}><b className="lf-clamp1" style={{ fontWeight: 500, fontSize: 14 }}>{w.title}</b>{w.kind === 'project' ? <StatusTag status={w.status} /> : <Tag color="neutral" dot>Draft</Tag>}</div>
                    <div className="lf-caption">{[w.kind === 'project' ? 'Project' : 'Post', w.detail, `Edited ${ago(w.updatedAt)}`].filter(Boolean).join(' · ')}</div>
                  </div>
                  <LinkButton href={w.kind === 'project' ? `/studio/projects/${w.id}` : `/studio/posts/${w.id}`} size="sm">Continue</LinkButton>
                </div>
              ))}
          </section>

          {c && (
            <section className="lf-panel lf-stack" aria-label="Model conversion" style={{ gap: 14 }}>
              <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
                <div><h2 className="lf-h2" style={{ fontSize: 16 }}>Model conversion</h2><span className="lf-caption">{c.projectTitle} · v{c.number} · {c.fileName}</span></div>
                {c.status === 'failed' ? <Tag color="danger" dot>Failed</Tag> : c.status === 'ready' ? <Tag color="success" dot>Ready</Tag> : <Tag color="warning" dot>Converting</Tag>}
              </div>
              <ConversionSteps c={c} short />
              {c.status === 'failed' && c.failure && <Alert tone="danger" title={c.failure.message} />}
              <div className="lf-row lf-row--between"><span className="lf-caption">{c.status === 'failed' ? 'Nothing was published. Your current version stays as it is.' : `${eta(c) ?? 'Almost there'} · you can leave this page`}</span>
                <Link href={`/studio/projects/${c.projectId}/versions`} className="lf-row lf-caption" style={{ gap: 4, fontWeight: 500 }}>Open versions <ArrowRight size={14} /></Link></div>
            </section>
          )}
        </div>

        <section className="lf-panel lf-stack" aria-label="Recent 3D comments" style={{ gap: 14, alignSelf: 'flex-start' }}>
          <div><h2 className="lf-h2" style={{ fontSize: 16 }}>Recent 3D comments</h2><span className="lf-caption">{review ? `${review} need review after a model update` : 'Comments pinned to parts of your models'}</span></div>
          {recent.length === 0 ? <p className="lf-caption">Nothing open. Pinned 3D comments on your projects show up here.</p> : recent.map((f) => (
            <Link key={f.commentId} href={`/studio/feedback?c=${f.commentId}${f.status === 'needs_review' ? '&status=needs_review' : ''}`} className="lf-sd__pin">
              <span className="lf-pin lf-pin--static" data-status={f.status}>{f.number}</span>
              <div className="lf-grow lf-stack" style={{ gap: 4, minWidth: 0 }}>
                <div className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={f.author} size="xs" /><b style={{ fontSize: 14, fontWeight: 500 }}>{f.author.displayName}</b><span className="lf-caption">{timeAgo(f.createdAt)}</span></div>
                <p className="lf-clamp2" style={{ fontSize: 14 }}>{f.body}</p>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{f.partName && <span className="lf-partchip">{f.partName}</span>}<span className="lf-row lf-caption" style={{ gap: 4 }}><MessageCircle size={12} />{f.replies} repl{f.replies === 1 ? 'y' : 'ies'}</span></div>
              </div>
            </Link>
          ))}
          <LinkButton href="/studio/feedback" full trailing={<ArrowRight size={16} />}>Open Feedback Manager</LinkButton>
        </section>
      </div>
    </div>
  );
}
