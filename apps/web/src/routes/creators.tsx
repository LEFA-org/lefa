import { Boxes, Users } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { FollowButton } from '@/components/SocialButtons';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EmptyState, SearchInput } from '@/ui';
import type { CreatorSort, CreatorSummary } from '@api/lib/queries/creators';
import { compact, profileHref } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/creators';

export const loader = apiLoader<typeof load>('creators');
export const meta = () => title('Creators');
const SORTS: [CreatorSort, string][] = [['recommended', 'Recommended'], ['popular', 'Popular'], ['new', 'New']];

export default function CreatorsPage() {
  const { sort, q, viewerId, list, total, popular } = useLoaderData<typeof loader>(); const t = useT();
  const qs = (o: { sort?: string; q?: string }) => { const n = new URLSearchParams(); const s = o.sort ?? sort; const v = o.q ?? q; if (s !== 'recommended') n.set('sort', s); if (v) n.set('q', v); return `/creators${n.size ? `?${n}` : ''}`; };
  return (
    <main className="lf-page">
      <div className="lf-creators-head">
        <h1 className="lf-title">{t('Creators')}</h1>
        <span className="lf-caption">{t('Find builders and follow their work')}</span>
      </div>
      <div className="lf-creators-bar">
        <CreatorSearch key={q} initial={q} to={(v) => qs({ q: v })} />
        <nav className="ult-segmented lf-seg" aria-label={t('Sort')}>
          {SORTS.map(([s, l]) => <LinkButton key={s} href={qs({ sort: s })} variant={sort === s ? 'soft' : 'ghost'} aria-current={sort === s ? 'page' : undefined}>{t.ctx(l, 'sort')}</LinkButton>)}
        </nav>
        <span className="lf-caption lf-creators-bar__total">{t.plural(total, 'creator')}</span>
      </div>
      {list.length === 0 ? (
        <>
          <EmptyState icon={<Users size={20} />} title={q ? t('No creators match “{q}”', { q }) : t('No creators yet')} description={q ? t('Try a name, a handle, or a theme like “space”.') : t('Creators show up here once they publish a project.')}
            actions={q ? <><LinkButton href={qs({ q: '' })}>{t('Clear search')}</LinkButton><LinkButton href="/creators?sort=popular" variant="primary">{t('Browse popular')}</LinkButton></> : undefined} />
          {popular && popular.length > 0 && (
            <section className="lf-stack" style={{ marginTop: 48 }} aria-label={t('Popular creators')}>
              <h2 className="lf-h2">{t('Popular creators')}</h2>
              <div className="lf-people">{popular.map((c) => <CreatorCard key={c.id} c={c} viewerId={viewerId} />)}</div>
            </section>
          )}
        </>
      ) : (
        <div className="lf-people">{list.map((c) => <CreatorCard key={c.id} c={c} viewerId={viewerId} />)}</div>
      )}
    </main>
  );
}

function CreatorSearch({ initial, to }: { initial: string; to: (q: string) => string }) {
  const [v, setV] = useState(initial); const router = useRouter(); const t = useT();
  return (
    <form role="search" className="lf-creators-bar__search" onSubmit={(e) => { e.preventDefault(); router.push(to(v.trim())); }}>
      <SearchInput value={v} onChange={(e) => setV(e.target.value)} placeholder={t('Search creators')} aria-label={t('Search creators')} />
    </form>
  );
}

// C01 카드: 머리(아바타 · 이름 · @핸들 · 팔로우) → 소개 → 작품 세 칸 → 프로젝트 · 팔로워 수
function CreatorCard({ c, viewerId }: { c: CreatorSummary; viewerId: string | null }) {
  const t = useT();
  return (
    <article className="lf-panel lf-ccard">
      <div className="lf-row" style={{ gap: 12 }}>
        <Link href={profileHref(c)}><CreatorAvatar c={c} size="md" /></Link>
        <Link href={profileHref(c)} className="lf-grow" style={{ minWidth: 0 }}>
          <div className="lf-clamp1" style={{ fontWeight: 500 }}>{c.displayName}</div>
          <div className="lf-caption lf-clamp1">{c.handle ? `@${c.handle}` : ''}<span className="lf-ccard__mfollowers"> · {t('{n} followers', { n: compact(c.followers) })}</span></div>
        </Link>
        {viewerId !== c.id && <FollowButton userId={c.id} following={c.following} />}
      </div>
      {c.bio && <p className="lf-ccard__bio lf-clamp1">{c.bio}</p>}
      <Link href={profileHref(c)} className="lf-ccard__works" aria-label={t('{name}’s work', { name: c.displayName })}>
        {[0, 1, 2].map((i) => c.works[i] ? <img key={i} src={c.works[i]!.url} alt="" loading="lazy" /> : <span key={i}>{i === 0 && <Boxes size={20} aria-hidden />}</span>)}
      </Link>
      <div className="lf-caption lf-ccard__stats">{t.plural(c.projects, 'project')} · {t.plural(c.followers, 'follower')}</div>
    </article>
  );
}
