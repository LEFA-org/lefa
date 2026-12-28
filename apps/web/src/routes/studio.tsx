import { ArrowRight, Box, FolderPlus, MessageCircle, Plus, Rocket } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText, ConversionSteps, eta, overall } from '@/components/studio/Bits';
import { GettingStarted } from '@/components/studio/GettingStarted';
import { ImportShortcut } from '@/components/studio/ImportShortcut';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { Term, type TermKey } from '@/components/studio/Term';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { Alert, EmptyState, Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/studio';

export const clientLoader = apiClientLoader<typeof load>('studio');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle();

// 숫자 카드마다 낯선 말의 풀이 (같은 차례)
const TERMS: (TermKey | undefined)[] = ['feedback', 'conversion', 'draft', undefined];
export default function StudioHome() {
  const { gs, first, samples, displayName, s, work, conversion: c, recent, review } = useLoaderData<typeof clientLoader>();
  const t = useT();
  // 아직 공개한 작품이 없고 시작하기 카드가 열려 있으면 숫자 카드(전부 0)는 접는다 — 처음 보는 사람에게 소음이다
  const calm = gs.show && gs.newbie;
  const busy = !!c && (c.status === 'uploaded' || c.status === 'converting');
  const kpis: [string, string, string | null, 'warning' | null][] = [
    [t('Unresolved feedback'), String(s.open + s.review), s.review ? t('{n} need review', { n: s.review }) : s.open ? t('Pinned on your models') : t('All caught up'), s.review ? 'warning' : null],
    [t('Model conversion'), c && busy ? '1' : '0', c ? (busy ? t('v{v} converting · {pct}%', { v: c.number, pct: overall(c, true) }) : c.status === 'failed' ? t('v{v} failed', { v: c.number }) : t('Nothing converting')) : t('Nothing converting'), c?.status === 'failed' ? 'warning' : null],
    [t('Drafts'), String(s.draft_projects + s.draft_posts), `${t.plural(s.draft_projects, 'work')} · ${t.plural(s.draft_posts, 'post')}`, null],
    [t('New followers'), `${s.followers7 > 0 ? '+' : ''}${t.num(s.followers7)}`, t('this week'), null],
  ];
  // 이어서 할 것의 한 줄 설명은 서버가 영어로 준다: 'v3 converting' · 'v3 failed' · 'Progress'
  const detail = (d: string) => { const m = /^v(\d+) (converting|failed)$/.exec(d); return m ? t(m[2] === 'failed' ? 'v{v} failed' : 'v{v} converting', { v: m[1]! }) : d && t(d); };
  const tour = () => window.dispatchEvent(new Event('lefa:studio-tour'));
  // 처음 (D1 · S01): 공개한 작품이 없으면 첫 작품 안내만 — 숫자 카드 · 이어서 할 것은 첫 작품을 공개한 뒤에
  if (calm) {
    const name = displayName.split(' ')[0]!;
    const converting = !!first && !!c && c.projectId === first.id && busy;
    return (
      <div className="lf-stack lf-sd" style={{ gap: 24 }}>
        <RefreshWhile active={busy} ms={3000} />
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Welcome, {name}', { name })}</h1>
          <span className="lf-caption">{converting ? t('Your draft is saved. Fill in the rest while the 3D view gets ready.') : t('Let’s put your first work online. It takes about 3 minutes, and nothing is public until you publish.')}</span>
        </div>
        <GettingStarted gs={gs} first={first} samples={samples} conversion={c} onTour={tour} />
      </div>
    );
  }
  return (
    <div className="lf-stack lf-sd" style={{ gap: 24 }}>
      <RefreshWhile active={busy} ms={3000} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-start' }}>
        <div className="lf-stack" style={{ gap: 2 }}><h1 className="lf-title">{t('Welcome back, {name}', { name: displayName.split(' ')[0]! })}</h1><span className="lf-caption">{t('Pick up where you left off')}</span></div>
        <div className="lf-row lf-row--wrap">
          {gs.newbie && !gs.show && <LinkButton href="/studio?start=1" variant="ghost" icon={<Rocket size={16} />}>{t('Your first work')}</LinkButton>}
          <LinkButton href="/studio/projects/new" icon={<FolderPlus size={16} />}>{t('New work')}</LinkButton>
          <LinkButton href="/studio/posts/new" variant="primary" icon={<Plus size={16} />}>{t('New post')}</LinkButton>
        </div>
      </div>
      {!gs.show && s.published < 3 && <ImportShortcut />}

      <div className="lf-sd__kpis">{kpis.map(([l, n, sub, tone], i) => (
        <div key={l} className="lf-panel lf-sd__kpi"><div className="lf-caption">{TERMS[i] ? <Term k={TERMS[i]!}>{l}</Term> : l}</div><div className="lf-sd__num">{n}</div><div className="lf-caption" data-tone={tone ?? undefined}>{sub}</div></div>
      ))}</div>

      <div className="lf-sd__grid">
        <div className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" aria-label={t('Continue working')} style={{ gap: 12 }}>
            <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Continue working')}</h2><Link href="/studio/projects" className="lf-row lf-caption" style={{ gap: 4 }}>{t('All works')} <ArrowRight size={14} /></Link></div>
            {work.length === 0 ? <EmptyState icon={<Box size={20} />} title={t('Nothing in progress')} description={t('Start a work, add photos, and upload a model from BrickLink Studio or LDraw.')} actions={<LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton>} />
              : work.map((w) => (
                <div key={w.id} className="lf-sd__work">
                  <span className="lf-thumb" style={{ width: 48, height: 36, flex: 'none' }}>{w.thumb && <img src={w.thumb} alt="" />}</span>
                  <div className="lf-grow" style={{ minWidth: 0 }}>
                    <div className="lf-row" style={{ gap: 8 }}><b className="lf-clamp1" style={{ fontWeight: 500, fontSize: 14 }}>{w.kind === 'post' && w.title === 'Untitled post' ? t('Untitled post') : w.title}</b>{w.kind === 'project' ? <StatusTag status={w.status} /> : <Tag color="neutral" dot>{t('Draft')}</Tag>}</div>
                    <div className="lf-caption">{[w.kind === 'project' ? t('Work') : t.ctx('Post', 'noun'), detail(w.detail), t('Edited {ago}', { ago: agoText(t, w.updatedAt) })].filter(Boolean).join(' · ')}</div>
                  </div>
                  <LinkButton href={w.kind === 'project' ? `/studio/projects/${w.id}` : `/studio/posts/${w.id}`} size="sm">{t('Continue')}</LinkButton>
                </div>
              ))}
          </section>

          {c && (
            <section className="lf-panel lf-stack" aria-label={t('Model conversion')} style={{ gap: 14 }}>
              <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
                <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Model conversion')}</h2><span className="lf-caption">{c.projectTitle} · v{c.number} · {c.fileName}</span></div>
                {c.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : c.status === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : <Tag color="warning" dot>{t('Converting')}</Tag>}
              </div>
              <ConversionSteps c={c} short />
              {c.status === 'failed' && c.failure && <Alert tone="danger" title={t(c.failure.message)} />}
              <div className="lf-row lf-row--between"><span className="lf-caption">{c.status === 'failed' ? t('Nothing was published. Your current version stays as it is.') : t('{eta} · you can leave this page', { eta: eta(c, t) ?? t('Almost there') })}</span>
                <Link href={`/studio/projects/${c.projectId}/versions`} className="lf-row lf-caption" style={{ gap: 4, fontWeight: 500 }}>{t('See versions')} <ArrowRight size={14} /></Link></div>
            </section>
          )}
        </div>

        <section className="lf-panel lf-stack" aria-label={t('Recent 3D comments')} style={{ gap: 14, alignSelf: 'flex-start' }}>
          <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Recent 3D comments')}</h2><span className="lf-caption">{review ? t('{n} need review after a model update', { n: review }) : t('Comments pinned to parts of your models')}</span></div>
          {recent.length === 0 ? <p className="lf-caption">{t('Nothing to resolve. 3D comments pinned on your works show up here.')}</p> : recent.map((f) => (
            <Link key={f.commentId} href={`/studio/feedback?c=${f.commentId}${f.status === 'needs_review' ? '&status=needs_review' : ''}`} className="lf-sd__pin">
              <span className="lf-pin lf-pin--static" data-status={f.status}>{f.number}</span>
              <div className="lf-grow lf-stack" style={{ gap: 4, minWidth: 0 }}>
                <div className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={f.author} size="xs" /><b className="lf-clamp1" style={{ fontSize: 14, fontWeight: 500, minWidth: 0 }}>{f.author.displayName}</b><span className="lf-caption" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{t.ago(f.createdAt)}</span></div>
                <p className="lf-clamp2" style={{ fontSize: 14 }}>{f.body}</p>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{f.partName && <span className="lf-partchip">{f.partName}</span>}<span className="lf-row lf-caption" style={{ gap: 4 }}><MessageCircle size={12} />{t.plural(f.replies, 'reply', 'replies')}</span></div>
              </div>
            </Link>
          ))}
          <LinkButton href="/studio/feedback" full trailing={<ArrowRight size={16} />}>{t('Go to Feedback')}</LinkButton>
        </section>
      </div>
    </div>
  );
}
