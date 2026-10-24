import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ButtonLink, EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { FollowButton } from '@/components/FollowButton';
import { serverApi } from '@/lib/api';
import { fmtDate } from '@/lib/labels';
import type { CreatorProfile } from '@/lib/types';

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const r = await serverApi<CreatorProfile>(`/creators/${encodeURIComponent(handle)}`);
  return { title: r.ok ? `${r.data.creator.displayName} (@${r.data.creator.handle})` : '창작자' };
}

/** Only https links survive the API; rendered as untrusted, user-generated links. */
const safeHref = (u: string) => { try { return new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };

export default async function CreatorPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const r = await serverApi<CreatorProfile>(`/creators/${encodeURIComponent(handle)}`);
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) notFound();
    return <EmptyState title="창작자를 불러오지 못했어요">{r.error.message}</EmptyState>;
  }
  const { creator: p, counts, viewer, pinned, creations, buildLogs } = r.data;
  const rest = creations.filter((c) => c.id !== pinned?.id);
  return (
    <>
      <header className="profile">
        <span className="avatar" aria-hidden>{p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : p.displayName.slice(0, 1)}</span>
        <div className="profile__body">
          <h1>{p.displayName}</h1>
          <p className="lefa-muted" style={{ margin: 0 }}>@{p.handle} · 작품 {counts.creations} · 팔로잉 {counts.following}</p>
          {p.bio && <p className="plain-text profile__bio">{p.bio}</p>}
          {p.links.length > 0 && (
            <ul className="profile__links" aria-label="외부 링크">
              {p.links.map((l) => {
                const href = safeHref(l.url);
                return href && <li key={href}><a href={href} rel="nofollow ugc noopener noreferrer" target="_blank">{l.label} ↗</a></li>;
              })}
            </ul>
          )}
        </div>
        <div className="profile__actions">
          {viewer.isSelf
            ? <div className="lefa-row"><ButtonLink as={Link} href="/settings" variant="secondary" size="sm">프로필 편집</ButtonLink><span className="lefa-muted">팔로워 {counts.followers}</span></div>
            : <FollowButton handle={p.handle} initial={viewer.following} followers={counts.followers} />}
        </div>
      </header>

      {pinned && (
        <section className="section" aria-labelledby="pinned">
          <h2 id="pinned">대표 작품</h2>
          <div className="pinned"><CreationCard c={pinned} /></div>
        </section>
      )}

      <section className="section" aria-labelledby="works">
        <h2 id="works">작품</h2>
        {rest.length === 0 && !pinned
          ? <EmptyState title="아직 공개한 작품이 없어요" />
          : <Grid>{rest.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>}
      </section>

      <section className="section" aria-labelledby="logs">
        <h2 id="logs">최근 제작일지</h2>
        {buildLogs.length === 0 ? <p className="lefa-muted">아직 제작일지가 없어요.</p> : (
          <ul className="list">
            {buildLogs.map((l) => (
              <li key={l.id} className="list-item log-item">
                {l.thumbUrl && <img src={l.thumbUrl} alt="" loading="lazy" width={96} height={72} />}
                <div style={{ flex: '1 1 200px' }}>
                  <strong>{l.title}</strong>
                  <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                    {fmtDate(l.happenedAt)}{l.creation && <> · <Link href={`/creations/${l.creation.slug}?tab=log`}>{l.creation.title}</Link></>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
