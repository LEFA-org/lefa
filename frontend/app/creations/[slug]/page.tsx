import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert, Badge, ButtonLink, EmptyState, StatusBadge } from '@lefa/ui';
import { BuildLogTab } from '@/components/creation/BuildLogTab';
import { BuildPanel } from '@/components/creation/BuildPanel';
import { CreationActions } from '@/components/creation/CreationActions';
import { DiscussionTab } from '@/components/creation/DiscussionTab';
import { GalleryTab } from '@/components/creation/GalleryTab';
import { GalleryViewer } from '@/components/creation/GalleryViewer';
import { InstructionsTab } from '@/components/creation/InstructionsTab';
import { PartsTab } from '@/components/creation/PartsTab';
import { LifecycleBadge } from '@/components/LifecycleBadge';
import { LinkTabs } from '@/components/LinkTabs';
import { serverApi } from '@/lib/api';
import { BUILD_STATUS_LABEL, CATEGORY_LABEL, fmtDate } from '@/lib/labels';
import type { CreationDetail } from '@/lib/types';

const TABS = [
  { id: 'gallery', label: 'Gallery' },
  { id: 'log', label: 'Build Log' },
  { id: 'parts', label: 'Parts' },
  { id: 'instructions', label: 'Instructions' },
  { id: 'discussion', label: 'Discussion' },
] as const;

const OWNER_NOTICE: Record<string, { tone: 'info' | 'warning'; text: string }> = {
  draft: { tone: 'info', text: '비공개 초안입니다. 소유자와 운영자만 볼 수 있어요.' },
  archived: { tone: 'info', text: '보관된 작품입니다. 검색과 목록에서 빠지고, 소유자와 운영자만 볼 수 있어요.' },
  restricted: { tone: 'warning', text: '신고 검토로 임시 제한된 작품입니다. 다른 이용자에게 보이지 않아요.' },
  removed: { tone: 'warning', text: '운영 정책에 따라 삭제된 작품입니다.' },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const r = await serverApi<CreationDetail>(`/creations/${encodeURIComponent((await params).slug)}`);
  return { title: r.ok ? r.data.creation.title : '작품' };
}

export default async function CreationPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const r = await serverApi<CreationDetail>(`/creations/${encodeURIComponent(slug)}`);
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) notFound();
    return <EmptyState title="작품을 불러오지 못했어요">{r.error.message}</EmptyState>;
  }
  const detail = r.data;
  const { creation: c, viewer } = detail;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const privileged = viewer.isOwner || viewer.isStaff;
  const notice = privileged ? OWNER_NOTICE[c.lifecycleStatus] : undefined;
  const status = c.lifecycleStatus === 'archived' ? 'archived' : c.buildStatus;
  const counts: Record<string, number | undefined> = { log: detail.counts.buildLog, discussion: detail.counts.comments, gallery: detail.media.length };

  return (
    <article>
      {notice && <div style={{ marginBottom: 'var(--lefa-space-4)' }}><Alert tone={notice.tone}>{notice.text}</Alert></div>}
      <div className="creation">
        <div className="creation__media">
          <GalleryViewer media={detail.media} title={c.title} slug={c.slug} />
        </div>
        <div className="creation__aside">
          <div>
            <p className="creation__eyebrow">
              <Link href={`/explore?category=${c.category}`}>{CATEGORY_LABEL[c.category] ?? c.category}</Link>
              <Badge tone={status === 'completed' ? 'success' : 'neutral'}>{BUILD_STATUS_LABEL[status] ?? status}</Badge>
            </p>
            <h1>{c.title}</h1>
            {c.tagline && <p className="creation__tagline">{c.tagline}</p>}
            {c.owner && (
              <p className="creation__by">
                by <Link href={`/creators/${c.owner.handle}`}><strong>{c.owner.displayName}</strong> <span className="lefa-muted">@{c.owner.handle}</span></Link>
              </p>
            )}
            {privileged && (
              <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                <LifecycleBadge status={c.lifecycleStatus} />
                <StatusBadge status={c.visibility} />
                {c.featuredAt && <Badge tone="info">추천</Badge>}
              </div>
            )}
          </div>

          <CreationActions detail={detail} />

          {c.summary && <p className="creation__summary">{c.summary}</p>}

          {(c.tags?.length ?? 0) > 0 && (
            <ul className="tag-list" aria-label="태그">
              {c.tags!.map((t) => <li key={t}><Link className="chip" href={`/explore?tag=${encodeURIComponent(t)}`}>#{t}</Link></li>)}
            </ul>
          )}

          <BuildPanel detail={detail} />

          {detail.editorial.length > 0 && (
            <section aria-labelledby="featured-in" className="featured-in">
              <h2 id="featured-in">소개된 매거진</h2>
              <ul>
                {detail.editorial.map((a) => <li key={a.slug}><Link href={`/explore/editorial/${a.slug}`}>{a.title}</Link></li>)}
              </ul>
            </section>
          )}

          <div className="lefa-row">
            {viewer.canEdit && <ButtonLink as={Link} href={`/studio/${c.id}`} variant="secondary" size="sm">Studio에서 편집</ButtonLink>}
            <ButtonLink as={Link} href={`/legal/report?type=creation&id=${c.id}`} variant="ghost" size="sm">신고하기</ButtonLink>
          </div>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', margin: 0 }}>
            {c.publishedAt ? `공개일 ${fmtDate(c.publishedAt)}` : `생성일 ${fmtDate(c.createdAt)}`}
            {` · 수정일 ${fmtDate(c.updatedAt)}`}
          </p>
        </div>
      </div>

      <div style={{ marginTop: 'var(--lefa-space-6)' }}>
        <LinkTabs
          label="작품 상세"
          active={tab.id}
          items={TABS.map((t) => ({
            id: t.id,
            label: counts[t.id] ? `${t.label} ${counts[t.id]}` : t.label,
            href: `/creations/${c.slug}${t.id === 'gallery' ? '' : `?tab=${t.id}`}`,
          }))}
        >
          {tab.id === 'gallery' && <GalleryTab detail={detail} />}
          {tab.id === 'log' && <BuildLogTab detail={detail} />}
          {tab.id === 'parts' && <PartsTab detail={detail} />}
          {tab.id === 'instructions' && <InstructionsTab detail={detail} />}
          {tab.id === 'discussion' && <DiscussionTab detail={detail} />}
        </LinkTabs>
      </div>
    </article>
  );
}
