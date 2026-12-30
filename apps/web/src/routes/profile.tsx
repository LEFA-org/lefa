import { useState } from 'react';
import { Ban, ClipboardList, Flag, LayoutDashboard, Link as LinkIcon, LogOut, MapPin, MoreHorizontal, Package, Pencil, Pin, QrCode, Settings, Share2 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import { Gallery } from '@/components/Gallery';
import Link from '@/components/Link';
import { GalleryToolbar } from '@/components/GalleryToolbar';
import { LinkButton } from '@/components/LinkButton';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { ReportDialog } from '@/components/ReportDialog';
import { ProfileLinkList } from '@/components/ProfileLinks';
import { PublicGallery } from '@/components/publication/PublicGallery';
import { shareLink } from '@/components/ShareButton';
import { sendEvent } from '@/lib/events';
import { FollowButton } from '@/components/SocialButtons';
import { ProfileImportCta } from '@/components/studio/ImportShortcut';
import { UrlTabs } from '@/components/UrlTabs';
import { flagOf } from '@api/lib/countries';
import { apiLoader } from '@/lib/api.server';
import { cardVersion, originOf, share, title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { Button, DropdownMenu, EmptyState, IconButton, MenuItem, MenuSeparator, useToast } from '@/ui';
import { logout } from '@/actions/auth';
import { clearMediaQueue } from '@/lib/media/queue';
import { unblockUser } from '@/actions/settings';
import { useRoot } from '@/lib/root';
import { CollectionsStrip } from '@/components/Collections';
import { compact, profileHref } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { FoundingTag } from '@/components/FoundingBadge';
import type { ApprovedProfile, load } from '@api/loaders/profile';
import { setTutorialStep } from '@/lib/tutorial-state';

export const loader = apiLoader<typeof load>('profile');
type Data = Awaited<ReturnType<typeof load>>;

export const meta = ({ loaderData: d, matches }: { loaderData?: Data | ApprovedProfile; matches: Parameters<typeof originOf>[0] }) => {
  if (!d) return title('Profile');
  if ('publicCreator' in d) {
    const c = d.publicCreator;
    return [...title(c.name, { description: c.bio.slice(0, 160) }), ...share({ origin: originOf(matches), path: c.handle ? `/@${c.handle}` : `/u/~${c.id}`, title: c.name, description: c.bio.slice(0, 160), type: 'profile', image: c.avatar ?? '/og/default.png' })];
  }
  const name = `${d.p.displayName}${d.p.handle ? ` (@${d.p.handle})` : ''}`; const description = d.p.bio.slice(0, 160);
  return [...title(name, { description }),
    ...share({ origin: originOf(matches), path: profileHref(d.p), title: name, description, type: 'profile', image: `/og/u/${d.p.handle ?? `~${d.p.id}`}.png?v=${cardVersion(d.p.displayName, d.p.avatarUrl, d.banner?.id)}` })];
};

export default function ProfilePage() {
  const d = useLoaderData<typeof loader>(); const t = useT();
  if ('publicCreator' in d) return <PublicGallery creator={(d as unknown as ApprovedProfile).publicCreator} />;
  const { gallery, p, tab, projects, posts, featured, banner, cats, viewerId, collections, blocked, draftCount } = d;
  const base = profileHref(p);
  if (gallery) return <GalleryProfile />;
  return (
    <>
      <div className="lf-profile-banner" data-empty={!banner || undefined}>{banner && <img src={banner.url} alt="" />}</div>
      <main className="lf-page lf-profile">
        <header className="lf-profile-head">
          <CreatorAvatar c={p} size="xl" />
          <div className="lf-stack lf-profile-head__name" style={{ gap: 4, minWidth: 0 }}>
            <div className="lf-row lf-row--wrap" style={{ gap: 10, alignItems: 'center' }}><h1 className="lf-title">{p.displayName}</h1>{p.founding && <FoundingTag />}</div>
            <div className="lf-caption lf-row lf-row--wrap" style={{ gap: 4 }}>
              {p.handle && <span>@{p.handle}</span>}
              {p.country
                ? <span className="lf-row" style={{ gap: 4 }}>{p.handle && '·'}<span aria-hidden>{flagOf(p.country)}</span>{new Intl.DisplayNames([t.locale], { type: 'region' }).of(p.country)}</span>
                : p.location && <span className="lf-row" style={{ gap: 4 }}>{p.handle && '·'}<MapPin size={13} aria-hidden />{p.location}</span>}
            </div>
          </div>
          <div className="lf-row lf-profile-head__actions">
            {p.isMe ? <LinkButton href={STUDIO_PORTFOLIO_PATH} icon={<Pencil size={16} />}>{t('Edit profile')}</LinkButton> : !blocked && <FollowButton userId={p.id} following={p.following} size="md" primary />}
            <ProfileMenu path={base} userId={p.id} name={p.displayName} handle={p.handle} isMe={p.isMe} />
          </div>
        </header>
        <div className="lf-profile-about">
          <div className="lf-stack" style={{ gap: 10, minWidth: 0 }}>
            {p.bio && <p className="lf-profile-bio">{p.bio}</p>}
            <ProfileLinkList userId={p.id} links={p.links} />
          </div>
          <div className="lf-profile-statswrap">
            <dl className="lf-profile-stats">
              <div><dt>{t('Works')}</dt><dd>{compact(p.projects)}</dd></div>
              <div><dt>{t('Posts')}</dt><dd>{compact(p.posts)}</dd></div>
              <div><dt>{t('Followers')}</dt><dd>{compact(p.followers)}</dd></div>
              <div><dt>{t('Following')}</dt><dd>{compact(p.followingCount)}</dd></div>
            </dl>
            {/* 머리의 Works는 공개한 것만. 아래 목록에는 주인에게만 초안 · 링크 공개 · 비공개도 보이니 따로 알린다 (남에게는 draftCount가 없다) */}
            {p.isMe && draftCount != null && draftCount > 0 && <p className="lf-caption lf-profile-drafts">{t('{n} not public — only you can see them here', { n: draftCount })}</p>}
          </div>
        </div>

        {blocked && <BlockedNotice userId={p.id} name={p.displayName} />}
        {!blocked && tab === 'projects' && <CollectionsStrip list={collections} mine={viewerId === p.id} />}
        {featured.length > 0 && (
          <section className="lf-stack lf-profile-featured" aria-label={t('Featured')}>
            <h2 className="lf-h2 lf-row" style={{ gap: 8 }}><Pin size={16} aria-hidden />{t('Featured')}</h2>
            <div className="lf-grid">{featured.map((x) => <ProjectCard key={x.id} p={x} />)}</div>
          </section>
        )}

        {p.isMe && p.projects < 3 && <ProfileImportCta />}
        {!blocked && <UrlTabs label={t('Profile sections')} current={tab} tabs={[{ key: 'projects', label: t('Works'), href: base, count: p.projects }, { key: 'posts', label: t('Posts'), href: `${base}?tab=posts`, count: p.posts }]} />}
        {projects && cats && (p.projects > 0 || p.isMe) && <GalleryToolbar categories={cats.map((c) => c.name)} total={projects.total} keep={[]} defaultSort="recent" />}
        {projects && (projects.items.length ? <div className="lf-grid">{projects.items.map((x) => <ProjectCard key={x.id} p={x} showStatus={p.isMe} />)}</div>
          : <EmptyState title={p.isMe ? t('Share your first build') : t('No works yet')} description={p.isMe ? t('Works collect photos, a 3D model and build steps in one place.') : undefined} actions={p.isMe ? <LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton> : undefined} />)}
        {posts && (posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((x) => <PostCard key={x.id} p={x} viewerId={viewerId} />)}</div> : <EmptyState title={t('No posts yet')} />)}
      </main>
    </>
  );
}

/** 전시관을 게시한 작가의 프로필 (CREATOR_SPACE_ENABLED). 게시하지 않았거나 꺼져 있으면 위의 예전 화면 */
function GalleryProfile() {
  const { gallery, p, tab, posts, viewerId, collections, draftCount } = useLoaderData<typeof loader>();
  const t = useT(); const { toast } = useToast(); const base = profileHref(p); const view = gallery!;
  const q = view.preview ? '?preview=draft&' : '?';
  const actions = <>
    {p.isMe
      ? <span className="lf-gal-head__main"><LinkButton href={STUDIO_PORTFOLIO_PATH} icon={<Pencil size={16} />}>{t('Edit gallery')}</LinkButton></span>
      : <span className="lf-gal-head__main"><FollowButton userId={p.id} following={p.following} size="md" primary /></span>}
    {/* 휴대폰에서는 그림만 (이름은 읽기 프로그램에 남는다) */}
    <span className="lf-gal-compact"><Button variant="secondary" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(base, toast, t('Link copied'), { kind: 'profile', id: p.id })}>{t('Share')}</Button></span>
    {p.isMe && <span className="lf-gal-compact"><LinkButton href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=profile`} icon={<QrCode size={16} />}>{t('Gallery QR')}</LinkButton></span>}
    <ProfileMenu path={base} userId={p.id} name={p.displayName} handle={p.handle} isMe={p.isMe} share={false} />
  </>;
  return (
    <main>
      {view.preview && <div className="lf-gal-note" role="status">{t('Preview of your unpublished changes. Visitors don’t see this yet.')} <Link href={STUDIO_PORTFOLIO_PATH} className="lf-link">{t('Back to editing')}</Link></div>}
      <Gallery p={p} view={view} actions={actions} tab={tab === 'posts' ? 'posts' : 'home'} postsHref={`${base}${q}tab=posts`}
        posts={posts && (posts.length ? <div className="lf-feed-col">{posts.map((x) => <PostCard key={x.id} p={x} viewerId={viewerId} />)}</div> : <EmptyState title={t('No posts yet')} />)}
        ownerEmpty={p.isMe ? <EmptyState title={t('Share your first build')} description={t('Works collect photos, a 3D model and build steps in one place.')} actions={<LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton>} /> : undefined}>
        {collections.length > 0 || p.isMe ? <>
          <CollectionsStrip list={collections} mine={viewerId === p.id} />
          {p.isMe && draftCount != null && draftCount > 0 && <p className="lf-caption lf-profile-drafts">{t('{n} not public — only you can see them here', { n: draftCount })}</p>}
          {p.isMe && p.projects < 3 && <ProfileImportCta />}
        </> : null}
      </Gallery>
    </main>
  );
}

/** 내가 차단한 사람의 프로필 (02-06): 작품 · 글은 숨기고 여기서 바로 풀 수 있다 */
function BlockedNotice({ userId, name }: { userId: string; name: string }) {
  const router = useRouter(); const { toast } = useToast(); const [busy, setBusy] = useState(false); const t = useT();
  const unblock = async () => {
    setBusy(true);
    const r = await unblockUser(userId);
    setBusy(false);
    if (r?.ok) { toast({ title: t('Unblocked {name}', { name }), tone: 'success' }); router.refresh(); }
  };
  return (
    <EmptyState icon={<Ban size={20} />} title={t('You blocked {name}', { name })}
      description={t('You won’t see their works, posts or comments, and they can’t comment on, like or follow anything of yours.')}
      actions={<Button variant="secondary" onClick={unblock} disabled={busy}>{t('Unblock')}</Button>} />
  );
}

/** 공유 · ⋯ 메뉴 (링크 복사 · 신고). 내 프로필이면 계정 메뉴도 — 휴대폰에는 머리의 계정 메뉴가 없어서 여기가 Studio · 주문 · 설정 · 로그아웃으로 가는 길이다 */
function ProfileMenu({ path, userId, name, handle, isMe, share: withShare = true }: { path: string; userId: string; name: string; handle: string | null; isMe: boolean; share?: boolean }) {
  const { toast } = useToast(); const router = useRouter(); const [reporting, setReporting] = useState(false); const { viewer, commerce } = useRoot(); const t = useT();
  const copy = async () => { sendEvent({ kind: 'share_clicked', target: { kind: 'profile', id: userId }, detail: 'copy-link' }); await navigator.clipboard.writeText(new URL(path, location.origin).toString()); toast({ title: t('Link copied'), tone: 'success' }); };
  return (
    <>
      {withShare && <IconButton variant="ghost" size="md" aria-label={t('Share profile')} icon={<LinkIcon size={16} />} onClick={() => shareLink(path, toast, t('Link copied'), { kind: 'profile', id: userId })} />}
      <DropdownMenu aria-label={t('More')} width={220} trigger={<IconButton variant="ghost" size="md" aria-label={t('More')} icon={<MoreHorizontal size={16} />} />}>
        <MenuItem icon={<LinkIcon size={16} />} onClick={copy}>{t('Copy profile link')}</MenuItem>
        {isMe ? <>
          <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(STUDIO_PORTFOLIO_PATH)}>{t('Edit profile')}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LayoutDashboard size={16} />} onClick={() => router.push('/studio')}>{t('Studio')}</MenuItem>
          {commerce && <MenuItem icon={<Package size={16} />} onClick={() => router.push('/orders')}>{t('Orders')}</MenuItem>}
          {viewer?.role === 'staff' && <MenuItem icon={<ClipboardList size={16} />} onClick={() => router.push('/ops')}>{t('Ops')}</MenuItem>}
          <MenuItem icon={<Settings size={16} />} onClick={() => router.push('/settings/profile')}>{t('Settings')}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LogOut size={16} />} onClick={async () => { await logout(); clearMediaQueue(); setTutorialStep(null); router.push('/explore'); router.refresh(); }}>{t('Log out')}</MenuItem>
        </> : <MenuItem icon={<Flag size={16} />} onClick={() => setReporting(true)}>{t('Report profile')}</MenuItem>}
      </DropdownMenu>
      {!isMe && <ReportDialog kind="user" targetId={userId} userId={userId} name={name} open={reporting} onOpenChange={setReporting} />}
    </>
  );
}
