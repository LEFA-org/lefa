import { BookOpen, Box, ChevronRight, Clapperboard, Download, ExternalLink, Flag, FolderUp, Globe, Images, Info, Link2, Lock, MapPin, MoreHorizontal, Pencil, Play, Presentation, Sparkles, Blocks, Camera, ArrowRight, Hammer, Tag as TagIcon } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import { BuiltByOthers } from '@/components/guide/BuiltByOthers';
import { InstructionsGuide } from '@/components/guide/InstructionsGuide';
import { HiddenBanner } from '@/components/Moderation';
import { AddToCollection } from '@/components/Collections';
import { Comments } from '@/components/Comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import '@/styles/media-physical-p1-entry.css';
import { MediaCarousel } from '@/components/MediaCarousel';
import { MediaLightbox } from '@/components/MediaLightbox';
import '@/styles/publish.css';
import { OriginLine } from '@/components/OriginLine';
import { ModelStage } from '@/components/ModelStage';
import { PartsTable } from '@/components/PartsTable';
import { LicenseBadge } from '@/components/LicenseBadge';
import { BuildThis, type PartsView } from '@/components/parts/BuildThis';
import { ColourChoice } from '@/components/parts/ColourChoice';
import { ProgressCard } from '@/components/assembly/ProgressCard';
import { StepParts } from '@/components/assembly/StepParts';
import { StepStage } from '@/components/assembly/StepStage';
import { useBuildProgress } from '@/components/assembly/useBuildProgress';
import { SavingsTeaserCard } from '@/components/parts/plan/SavingsTeaser';
import { SellerPlansCard } from '@/components/parts/plan/SellerPlansCard';
import { EstimatePanel, usd } from '@/components/parts/PartChecks';
import { stamp } from '@/components/plan/format';
import { ReportDialog } from '@/components/ReportDialog';
import { ProjectLinks } from '@/components/ProjectLinks';
import { PublicWork } from '@/components/publication/PublicWork';
import { ShareMenu, shareLink } from '@/components/ShareButton';
import { FollowButton, SaveButton } from '@/components/SocialButtons';
import { UrlPagination } from '@/components/UrlPagination';
import { apiLoader } from '@/lib/api.server';
import { sendEvent, sendMediaEvent } from '@/lib/events';
import { cardVersion, originOf, share, title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { Alert, Button, Chip, DropdownMenu, EmptyState, IconButton, MenuItem, NativeSelect, Progress, SegmentedControl, Tag, useToast } from '@/ui';
import type { bom, projectById } from '@api/lib/queries/project';
import { compact, profileHref, type MediaRef } from '@api/lib/view';
import { useT, type T } from '@/lib/i18n';
import { TourBlock } from '@/components/tour/TourBlock';
import { SceneView } from '@/components/story/SceneView';
import { SeriesNav } from '@/components/creator/SeriesNav';
import { WorkSeries } from '@/components/creator/WorkSeries';
import { StoryPage } from '@/components/story/StoryPage';
import { StoryStartCard } from '@/components/story/start/StoryInvite';
import { hasPurchaseInfo, PurchaseInfo } from '@/components/story/PurchaseInfo';
import { partsNote } from '@/lib/parts-note';
import { FoundingTag } from '@/components/FoundingBadge';
import { rich } from '@/components/DocPage';
import type { ApprovedProject, load, Tab } from '@api/loaders/project';

export const loader = apiLoader<typeof load>('project');
type Data = Awaited<ReturnType<typeof load>>;
type Project = NonNullable<Awaited<ReturnType<typeof projectById>>>;
type Bom = NonNullable<Awaited<ReturnType<typeof bom>>>;

// 링크 공개 · 초안 · 비공개는 검색엔진이 색인하지 않는다 (S1). 공유 카드는 서버가 그린 것 (/og/projects/:id.png — 볼 수 없으면 기본 카드)
export const meta = ({ loaderData: d, matches, params }: { loaderData?: Data | ApprovedProject; matches: Parameters<typeof originOf>[0]; params: { id?: string } }) => {
  if (!d) return title('Project');
  if ('publication' in d) {
    const { title: name, description, images, listed } = d.publication; const { id } = params;
    return [...title(name, { description }), ...share({ origin: originOf(matches), path: `/projects/${id}`, title: name, description, type: 'article', image: images[0]?.url ?? '/og/default.png' }),
      ...(listed && !d.ownerPreview ? [] : [{ name: 'robots', content: 'noindex' }])];
  }
  const name = `${d.p.title} by ${d.p.owner.displayName}`; const description = d.p.description.slice(0, 160);
  return [...title(name, { description }),
    ...share({ origin: originOf(matches), path: `/projects/${d.p.id}`, title: name, description, type: 'article', image: `/og/projects/${d.p.id}.png?v=${cardVersion(d.p.title, d.p.owner.displayName, d.p.cover?.id)}` }),
    ...(d.p.listed && !d.preview ? [] : [{ name: 'robots', content: 'noindex' }])];
};

// 날짜는 서버 · 브라우저가 같게 (UTC)
const day = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDay = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const mb = (bytes: number) => (bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const firstLine = (body: string) => body.split('\n').find((l) => l.trim())?.trim() ?? '';
const STATUS: Record<string, string> = { published: 'Public', draft: 'Draft', private: 'Private', archived: 'Archived' };

export default function ProjectPage() {
  const d = useLoaderData<typeof loader>(); const t = useT(); const router = useRouter();
  if ('publication' in d) { const approved = d as unknown as ApprovedProject; return <PublicWork publication={approved.publication} ownerPreview={approved.ownerPreview} />; }
  if (!d.preview) return <ProjectView />;
  // 방문자 미리보기 (?preview=1, 주인만): 이 작품 안에서 옮겨 다니는 링크(탭 · 장면)는 미리보기를 잇는다
  const keep = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
    const url = new URL(a.href);
    if (url.pathname !== `/projects/${d.p.id}` || url.searchParams.has('preview')) return;
    e.preventDefault(); url.searchParams.set('preview', '1'); router.push(`${url.pathname}${url.search}${url.hash}`);
  };
  return (
    <div onClickCapture={keep}>
      <div className="lf-preview__bar">
        <Alert tone="info" title={t('This is how visitors will see it.')} actions={<LinkButton href={`/studio/projects/${d.p.id}/publish`} variant="secondary" size="sm">{t('Back to the publish check')}</LinkButton>}>{t('Nothing here changes for visitors until you publish.')}</Alert>
      </div>
      <ProjectView />
    </div>
  );
}

function ProjectView() {
  const d = useLoaderData<typeof loader>();
  const { p, sel, access, has3d, parts, tabs, tab, viewerId, counts, specs, pinCount, step, stepParam, pin, pose, shot } = d;
  const base = `/projects/${p.id}`; const t = useT();
  const href = (tb: Tab, extra = '') => `${base}${tb === 'overview' ? (extra ? `?${extra.slice(1)}` : '') : `?tab=${tb}${extra}`}`;
  const [lightbox, setLightbox] = useState<number | null>(null);
  const meta = [specs.pieces != null && t.plural(specs.pieces, 'piece'), specs.steps && t.plural(specs.steps, 'step'), p.category && t(p.category)].filter(Boolean).join(' · ');
  const card = `/og/projects/${p.id}.png?v=${cardVersion(p.title, p.owner.displayName, p.cover?.id)}`; const target = { kind: 'project' as const, id: p.id };
  const count = (tb: Tab) => (tb === 'gallery' ? counts.gallery : tb === 'log' ? counts.log : tb === 'parts' ? counts.parts : tb === 'builds' ? counts.builds : 0);

  // 게시한 스토리가 있으면 Overview가 새 구성 (W01), 장면 주소면 장면 상세 (W02). 다른 탭과 스토리 없는 작품은 지금 화면 그대로
  if (d.story?.scene) return <SceneView projectId={p.id} workTitle={p.title} creator={p.owner.displayName} authorId={p.owner.id} blocks={d.story.blocks} files={d.story.files} scene={d.story.scene}
    comments={d.story.sceneComments} signedIn={!!viewerId} closed={!p.permissions.allowComments && !p.isOwner} />;
  if (d.story) return (
    <main className="lf-page lf-proj lf-proj--story">
      {d.hidden && <HiddenBanner kind="project" id={p.id} hidden={d.hidden} />}
      {p.isOwner && p.status === 'published' && p.visibility === 'unlisted' && (
        <Alert tone="info" className="lf-proj-unlisted" title={t('Only people with the link can see this work')}>
          {t('You’re the only one who sees this note. The work is hidden from search, Explore and your profile, and search engines are asked not to list it.')}
        </Alert>
      )}
      <StoryPage projectId={p.id} story={d.story} tour={{
        web: d.tour ?? null, start: d.tourPoint,
        // 3D는 3D 탭과 같은 조건(has3d = 볼 수 있는 사람만). 둘러보기만 — 댓글 핀은 3D 탭에서
        model: has3d && sel ? () => <ModelStage revisionId={sel.id} target={{ kind: 'project', id: p.id }} pins={[]} signedIn={!!viewerId} canAnnotate={false} defaultView={sel.camera ?? null} autoRotate={p.showcase.autoRotate} rotateSpeed={p.showcase.speed} background={p.showcase.background} edges={p.showcase.edges} /> : null,
      }} cover={p.cover?.url ?? p.media.find((m) => m.kind !== 'video')?.url ?? null} title={p.title} description={p.description}
        author={<>
          <Link href={profileHref(p.owner)} className="lf-row" style={{ gap: 8 }}><CreatorAvatar c={p.owner} size="sm" /><b>{p.owner.displayName}</b></Link>
          {p.owner.founding && <FoundingTag />}
          {d.designReference && <Tag color="neutral" dot={false}>{t('For design reference')}</Tag>}
        </>}
        meta={[d.story.year, p.category && t(p.category)].filter(Boolean).join(' · ')}
        actions={<>
          {p.isOwner ? <LinkButton href={`/studio/projects/${p.id}/story`} variant="secondary" size="sm" icon={<Pencil size={14} />}>{t('Edit story')}</LinkButton> : <FollowButton userId={p.owner.id} following={p.following} />}
          <SaveButton kind="project" id={p.id} saved={p.saved} />
          {!p.isOwner && <AddToCollection projectId={p.id} />}
          <ShareMenu path={base} target={target} card={card} title={p.title} />
          <MoreMenu p={p} canParts={!!access?.canParts && !!sel} revisionId={sel?.id ?? null} />
          {d.show && <LinkButton href={`${base}/show`} variant="secondary" size="sm" icon={<Presentation size={14} />}>{t('Show page')}</LinkButton>}
        </>}
        mobileBar={<div className="lf-proj-mbar">
          <BackButton fallback="/explore?view=gallery" overlay />
          <span className="lf-grow" />
          <SaveButton kind="project" id={p.id} saved={p.saved} overlay />
          <ShareMenu path={base} target={target} card={card} title={p.title} overlay />
        </div>}
        sections={tabs.filter(([tb]) => tb !== 'overview').map(([tb, l]) => ({ href: href(tb), label: t(l) }))}
        galleryHref={p.media.length > 0 ? href('gallery') : null} creatorHref={profileHref(p.owner)}
        purchase={hasPurchaseInfo(d) ? <PurchaseInfo d={d} designDiffNote={d.story.designDiffNote} /> : null}
        extras={<>
          {/* 투어 블록이 없는 구성은 지금처럼 본문 아래에 */}
          {d.tour && !d.story.blocks.some((b) => b.type === 'tour') && <TourBlock view={d.tour} start={d.tourPoint} manageHref={p.isOwner ? `/studio/projects/${p.id}/tour` : undefined} />}
          {d.sources.some((s) => s.embed) && <Videos list={d.sources.filter((s) => s.embed)} poster={p.cover?.url ?? null} owner={p.owner.displayName} />}
          <SideCards d={d} href={href} gathered={hasPurchaseInfo(d)} />
          {p.tags.length > 0 && <div className="lf-tagwrap">{p.tags.map((tag) => <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}&tab=projects`} className="lf-proj-tag">#{tag}</Link>)}</div>}
        </>}
        commentCount={[...(d.comments ?? []), ...d.story.sceneComments].reduce((n, c) => n + 1 + c.replies.length, 0)}
        comments={<Comments threads={d.comments ?? []} target={{ kind: 'project', id: p.id }} signedIn={!!viewerId} authorId={p.owner.id} resolverId={p.owner.id} closed={!p.permissions.allowComments && !p.isOwner}
          title={t('Thoughts')} composerPlaceholder={t('Share what you felt looking at this work')} composerSubmit={t('Leave it')} />} />
    </main>
  );

  return (
    <main className="lf-page lf-proj">
      {d.hidden && <HiddenBanner kind="project" id={p.id} hidden={d.hidden} />}
      <nav className="lf-proj-crumbs" aria-label={t('Breadcrumb')}>
        <Link href="/explore">{t('Explore')}</Link><ChevronRight size={14} aria-hidden />
        <Link href={profileHref(p.owner)}>{p.owner.displayName}</Link><ChevronRight size={14} aria-hidden />
        <span aria-current="page">{p.title}</span>
      </nav>
      {/* 링크 공개 (Figma D1 P02 Unlisted): 주인에게만 — 누가 볼 수 있는지 알린다 */}
      {p.isOwner && p.status === 'published' && p.visibility === 'unlisted' && (
        <Alert tone="info" className="lf-proj-unlisted" title={t('Only people with the link can see this work')}>
          {t('You’re the only one who sees this note. The work is hidden from search, Explore and your profile, and search engines are asked not to list it.')}
        </Alert>
      )}

      {/* 사진이 없으면 빈 판을 두지 않는다: 휴대폰은 위 막대 아래에 바로 제목, 3D로 보기는 정보 칸에 */}
      <section className="lf-proj-hero" data-bare={!p.media.length || undefined}>
        <div className="lf-proj-hero__media">
          {p.media.length > 0 && (
            <MediaCarousel media={p.media} alt={p.title} onOpen={setLightbox}>
              {has3d && tab !== '3d' && <HeroActions href={href} pinCount={pinCount} />}
            </MediaCarousel>
          )}
          <div className="lf-proj-mbar">
            <BackButton fallback="/explore?view=gallery" overlay />
            <span className="lf-grow" />
            <SaveButton kind="project" id={p.id} saved={p.saved} overlay />
            <ShareMenu path={base} target={target} card={card} title={p.title} overlay />
          </div>
        </div>
        <div className="lf-proj-info">
          <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>
            <Tag color={p.shownKind === 'buildable' ? 'success' : 'neutral'} dot={p.shownKind === 'buildable'}>{t(p.shownKind === 'buildable' ? 'Buildable' : 'Showcase')}</Tag>
            <Tag color={p.status === 'published' ? 'neutral' : 'warning'} dot={false}>{t(p.status === 'published' && p.visibility === 'unlisted' ? 'Link-only' : STATUS[p.status] ?? p.status)}</Tag>
            {has3d && <Tag color="neutral" dot={false}>3D</Tag>}
            {d.designReference && <Tag color="neutral" dot={false}>{t('For design reference')}</Tag>}
          </div>
          <h1 className="lf-proj-info__title">{p.title}</h1>
          <div className="lf-proj-owner">
            <Link href={profileHref(p.owner)}><CreatorAvatar c={p.owner} size="sm" /></Link>
            <div className="lf-grow" style={{ minWidth: 0 }}>
              <span className="lf-row lf-row--wrap" style={{ gap: 8, alignItems: 'center' }}><Link href={profileHref(p.owner)} className="lf-proj-owner__name">{p.owner.displayName}</Link>{p.owner.founding && <FoundingTag />}</span>
              <div className="lf-caption">{[p.owner.handle && `@${p.owner.handle}`, t(p.owner.followers === 1 ? '{n} follower' : '{n} followers', { n: compact(p.owner.followers) })].filter(Boolean).join(' · ')}</div>
            </div>
            {p.isOwner ? <LinkButton href={`/studio/projects/${p.id}`} variant="secondary" size="sm" icon={<Pencil size={14} />}>{t('Edit')}</LinkButton> : <FollowButton userId={p.owner.id} following={p.following} />}
          </div>
          {d.storyStart && <StoryStartCard projectId={p.id} />}
          {meta && <p className="lf-proj-info__meta lf-caption">{meta}</p>}
          {!p.media.length && has3d && tab !== '3d' && <HeroActions href={href} pinCount={pinCount} />}
          {p.description && <p className="lf-proj-info__desc">{p.description.length > 180 ? `${p.description.slice(0, 177).trimEnd()}…` : p.description}</p>}
          <dl className="lf-proj-specs">
            {specs.pieces != null && <div><dt>{t('Pieces')}</dt><dd>{t.num(specs.pieces)}</dd></div>}
            {specs.kinds != null && <div><dt>{t('Different parts')}</dt><dd>{t.num(specs.kinds)}</dd></div>}
            {specs.size && <div><dt>{t('Size')}</dt><dd>{specs.size}</dd></div>}
            {specs.steps && <div><dt>{t('Build steps')}</dt><dd>{specs.steps}</dd></div>}
            {specs.pieces == null && counts.gallery > 0 && <div><dt>{t('Photos')}</dt><dd>{t.num(counts.gallery)}</dd></div>}
            {specs.pieces == null && counts.log > 0 && <div><dt>{t('Build log')}</dt><dd>{t.plural(counts.log, 'entry', 'entries')}</dd></div>}
            {p.category && <div><dt>{t('Category')}</dt><dd>{t(p.category)}</dd></div>}
            <div><dt>{t('Updated')}</dt><dd>{day(t, p.updatedAt)}</dd></div>
          </dl>
          {d.show && <LinkButton href={`${base}/show`} variant="secondary" full icon={<Presentation size={16} />}>{t('Show page')}</LinkButton>}
          <div className="lf-proj-actions">
            <SaveButton kind="project" id={p.id} saved={p.saved} />
            {!p.isOwner && <AddToCollection projectId={p.id} />}
            <ShareMenu path={base} target={target} card={card} title={p.title} />
            <MoreMenu p={p} canParts={!!access?.canParts && !!sel} revisionId={sel?.id ?? null} />
          </div>
        </div>
      </section>

      {d.seriesNav && <SeriesNav nav={d.seriesNav} creatorHref={profileHref(p.owner)} />}
      {d.seriesList && <WorkSeries list={d.seriesList} creatorHref={profileHref(p.owner)} />}

      <nav className="lf-proj-tabs lf-scroll-x" aria-label={t('Work sections')}>
        {tabs.map(([tb, l]) => (
          <Link key={tb} href={href(tb)} scroll={false} aria-current={tab === tb ? 'page' : undefined}>
            {t(l)}{count(tb) > 0 && <span className="lf-proj-tabs__count">{t.num(count(tb))}</span>}
          </Link>
        ))}
      </nav>

      {tab === 'overview' && <Overview d={d} href={href} />}
      {tab === 'gallery' && <Gallery media={p.media} onOpen={(m) => setLightbox(p.media.indexOf(m))} />}
      {tab === 'log' && <BuildLog projectId={p.id} isOwner={p.isOwner} posts={d.log ?? []} progressVideo={d.progressVideo} />}
      {tab === 'parts' && (parts ? <PartsTab note={partsNote(d.designReference)} projectId={p.id} revisionId={sel!.id} parts={parts} viewerId={viewerId} data={d.partsTab} colour={d.colour} checks={d.checks} images={d.partImages ?? undefined} credit={d.partImageCredit} canCsv={p.isOwner || p.permissions.allowDownloads} vq={sel && d.p.current && sel.number !== d.p.current.number ? `&v=${sel.number}` : ''} has3d={has3d} href={href} />
        : <EmptyState icon={<Lock size={20} />} title={t('The parts list isn’t shared')} description={t(access?.canView ? 'The creator chose not to share the parts list.' : 'Upload a model to see its parts list.')} />)}
      {tab === 'instructions' && <Instructions p={p} revisionId={sel?.id ?? null} steps={d.specs.steps ? parts?.steps ?? [] : []} step={step} stepParam={stepParam} instructions={d.instructions} has3d={has3d} href={href} build={d.build} viewerId={viewerId} />}
      {tab === 'builds' && <BuiltByOthers />}
      {tab === '3d' && sel && <ThreeD p={p} sel={sel} viewerId={viewerId} canAnnotate={!!access?.canComment3d && !!viewerId} pin={pin} pose={pose} shot={shot} data={d.threeD} />}
      <MediaLightbox media={p.media} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} alt={p.title} />
    </main>
  );
}

function HeroActions({ href, pinCount }: { href: (t: Tab, extra?: string) => string; pinCount: number }) {
  const t = useT();
  return (
    <div className="lf-proj-hero__actions">
      <Link href={href('3d')} className="lf-proj-chip lf-proj-chip--light"><Box size={16} />{t('View in 3D')}</Link>
      {pinCount > 0 && <Link href={href('3d')} className="lf-proj-chip"><MapPin size={16} />{t('{comments} on model', { comments: t.plural(pinCount, 'comment') })}</Link>}
    </div>
  );
}

function MoreMenu({ p, canParts, revisionId }: { p: Project; canParts: boolean; revisionId: string | null }) {
  const { toast } = useToast(); const router = useRouter(); const [reporting, setReporting] = useState(false); const t = useT(); const { mediaV2 } = useRoot();
  return (
    <>
      <DropdownMenu aria-label={t('More')} width={220} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={18} />} aria-label={t('More')} />}>
        <MenuItem icon={<Link2 size={16} />} onClick={() => shareLink(`/projects/${p.id}`, toast, t('Link copied'), { kind: 'project', id: p.id })}>{t('Copy link')}</MenuItem>
        {canParts && revisionId && (p.isOwner || p.permissions.allowDownloads) && <MenuItem icon={<Download size={16} />} onClick={() => { location.href = `/api/projects/${p.id}/missing?all=1&format=csv&rev=${revisionId}`; }}>{t('Download BOM · CSV')}</MenuItem>}
        {p.isOwner && <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/projects/${p.id}`)}>{t('Edit work')}</MenuItem>}
        {/* Media Lab v2 (켜져 있을 때): 이 작품으로 새 영상 프로젝트 — 이미 연결한 프로젝트가 있으면 새 프로젝트 화면이 그것을 먼저 알린다 */}
        {p.isOwner && mediaV2 && <MenuItem icon={<Clapperboard size={16} />} onClick={() => { sendMediaEvent('media_entry_clicked', { entry: 'work_page' }); router.push(`/studio/media/new?source=work&work=${p.id}`); }}>{t('Make an image or video')}</MenuItem>}
        {/* 13-02: 프로젝트 신고 */}
        {!p.isOwner && <MenuItem icon={<Flag size={16} />} onClick={() => setReporting(true)}>{t('Report work')}</MenuItem>}
      </DropdownMenu>
      {!p.isOwner && <ReportDialog kind="project" targetId={p.id} userId={p.owner.id} name={p.owner.displayName} open={reporting} onOpenChange={setReporting} />}
    </>
  );
}

function Overview({ d, href }: { d: Data; href: (t: Tab, extra?: string) => string }) {
  const { p, has3d, instructions, topParts, counts, specs, discussion, log, sources, comments, viewerId } = d; const t = useT();
  // 사진만 있는 프로젝트: 프로젝트 댓글은 아래 댓글 칸에 있으니 여기서는 게시물에서 온 것만
  const disc = !discussion ? [] : has3d ? discussion.items : discussion.items.filter((c) => c.source === 'post');
  const posts = (log ?? []).slice(0, 3);
  const steps = specs.steps;
  return (
    <div className="lf-proj-ov" data-tour={d.tour ? true : undefined}>
      <section className="lf-proj-ov__about lf-stack" aria-label={t.ctx('About', 'project')}>
        <h2 className="lf-h2">{t.ctx('About', 'project')}</h2>
        <p className="lf-detail__body">{p.description || t('No description yet.')}</p>
        {p.tags.length > 0 && <div className="lf-tagwrap">{p.tags.map((tag) => <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}&tab=projects`} className="lf-proj-tag">#{tag}</Link>)}</div>}
        {sources.some((s) => s.embed) && <Videos list={sources.filter((s) => s.embed)} poster={p.cover?.url ?? null} owner={p.owner.displayName} />}
      </section>

      {d.tour && <div className="lf-proj-ov__tour"><TourBlock view={d.tour} start={d.tourPoint} manageHref={p.isOwner ? `/studio/projects/${p.id}/tour` : undefined} /></div>}

      <aside className="lf-proj-ov__side">
        <SideCards d={d} href={href} />
      </aside>

      {counts.log > 0 && <section className="lf-proj-ov__log lf-stack" aria-label={t('Build Log')}>
        <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2">{t('Build Log')}</h2><span className="lf-caption">{t.plural(counts.log, 'post')}</span></div>
        {posts.length === 0 ? <p className="lf-caption">{t('No updates yet. Progress posts linked to this work show up here.')}</p> : posts.map((x) => (
          <article key={x.id} className="lf-proj-logrow">
            <Link href={`/posts/${x.id}`} className="lf-proj-logrow__thumb" aria-label={t('Open build log post from {date}', { date: shortDay(t, x.createdAt) })}>{x.media[0] ? <img src={x.media[0].url} alt="" loading="lazy" /> : <Box size={18} />}</Link>
            <div className="lf-grow" style={{ minWidth: 0 }}>
              <div className="lf-row" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}>
                {x.revision && <Tag color="neutral" dot={false}>v{x.revision.number}{x.revision.isCurrent ? ` · ${t('current')}` : ''}</Tag>}
                <Link href={`/posts/${x.id}`} className="lf-proj-logrow__title">{firstLine(x.body) || t('Update')}</Link>
              </div>
              <div className="lf-caption">{[(KIND[x.kind] && t.ctx(KIND[x.kind]!, 'noun')), x.origin ? t('Imported {date}', { date: shortDay(t, x.createdAt) }) : shortDay(t, x.createdAt), x.pins ? t('{comments} on model', { comments: t.plural(x.pins, 'comment') }) : null].filter(Boolean).join(' · ')}</div>
              <OriginLine origin={x.origin} />
            </div>
            <Link href={`/posts/${x.id}`} className="lf-proj-more">{t('Read post')} <ArrowRight size={14} /></Link>
          </article>
        ))}
        {counts.log > posts.length && <Link href={href('log')} className="lf-proj-more">{t('See all {posts}', { posts: t.plural(counts.log, 'post') })} <ArrowRight size={14} /></Link>}
      </section>}

      {discussion && disc.length + (has3d ? 1 : 0) > 0 && (
        <section className="lf-proj-ov__disc lf-stack" aria-label={t('Feedback')}>
          <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2">{t('Feedback')}</h2><span className="lf-caption">{t.plural(has3d ? discussion.total : disc.length, 'comment')}</span></div>
          {disc.length === 0 ? <p className="lf-caption">{t('No comments yet.')}</p> : disc.map((c) => (
            <Link key={c.id} href={c.href} className="lf-proj-disc">
              <CreatorAvatar c={c.author} size="sm" />
              <div className="lf-grow" style={{ minWidth: 0 }}>
                <div className="lf-row" style={{ gap: 8 }}><b style={{ fontWeight: 500, fontSize: 14 }}>{c.author.displayName}</b>{c.pin && <span className="lf-caption"><MapPin size={12} /> #{c.pin}</span>}</div>
                <p className="lf-proj-disc__body">{c.body}</p>
              </div>
            </Link>
          ))}
          {discussion.total > discussion.items.length && has3d && <Link href={href('3d')} className="lf-proj-more">{t('Open the 3D feedback')} <ArrowRight size={14} /></Link>}
        </section>
      )}
      {comments && <Comments threads={comments} target={{ kind: 'project', id: p.id }} signedIn={!!viewerId} authorId={p.owner.id} resolverId={p.owner.id} closed={!p.permissions.allowComments && !p.isOwner} />}
    </div>
  );
}
/** 작품의 링크 · 설명서 · 3D · 부품 · 출처 · 이용 허락 (Overview 오른쪽, 스토리 화면에서는 본문 뒤).
 *  gathered: 링크 · 설명서 · 부품 · 이용 허락을 "구매 정보" 구역이 대신 보여 줄 때 (C01) */
function SideCards({ d, href, gathered }: { d: Data; href: (t: Tab, extra?: string) => string; gathered?: boolean }) {
  const { p, has3d, instructions, topParts, counts, specs, sources } = d; const t = useT();
  const steps = specs.steps; const reference = partsNote(d.designReference);
  return (
    <>
        {!gathered && <ProjectLinks links={d.externalLinks} isOwner={p.isOwner} />}
        {!gathered && (instructions || (steps && p.kind === 'buildable')) && (
          <section className="lf-panel lf-proj-card" aria-label={t('Instructions')}>
            <h2 className="lf-proj-card__title">{t('Instructions')}</h2>
            <div className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}>
              <BookOpen size={18} className="lf-muted" />
              <div className="lf-grow" style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14 }}>{t(instructions ? 'Building instructions · PDF' : 'Step-by-step in 3D')}</div>
                <div className="lf-caption">{[steps && t.plural(steps, 'step'), instructions && mb(instructions.bytes)].filter(Boolean).join(' · ')}</div>
              </div>
              <Tag color="success" dot={false}>{t('Free')}</Tag>
            </div>
            {instructions
              ? <a className="ult-button" data-variant="primary" data-size="md" data-full href={instructions.url} target={instructions.canDownload ? undefined : '_blank'} rel="noreferrer"><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t(instructions.canDownload ? 'Download instructions' : 'Open instructions PDF')}</span></a>
              : <LinkButton href={href('instructions')} variant="secondary" full>{t('Open instructions')}</LinkButton>}
          </section>
        )}
        {has3d && (
          <section className="lf-panel lf-proj-card" aria-label={t('3D model')}>
            <h2 className="lf-proj-card__title">{t('3D Model')}</h2>
            <LinkButton href={href('3d')} variant="secondary" full icon={<Box size={16} />}>{t('View in 3D')}</LinkButton>
          </section>
        )}
        {!gathered && topParts.length > 0 && (
          <section className="lf-panel lf-proj-card" aria-label={t('Parts')}>
            <h2 className="lf-proj-card__title">{t('Parts')}</h2>
            {reference && <p className="lf-caption" role="note">{t(reference)}</p>}
            <ul className="lf-proj-card__parts">{topParts.map((tp) => <li key={`${tp.name}:${tp.color}`}><span>{tp.name} · {tp.color}</span><span className="lf-muted">× {tp.count}</span></li>)}</ul>
            <Link href={href('parts')} className="lf-proj-more">{t('View all {n} parts', { n: t.num(counts.parts) })} <ArrowRight size={14} /></Link>
          </section>
        )}
        {sources.length > 0 && <OriginalSources sources={sources} has3d={has3d} hasParts={counts.parts > 0} />}
        {!gathered && <LicenseCard p={p} viewable={has3d && p.permissions.viewModel !== 'nobody'} />}
    </>
  );
}
// 그릴 때 t.ctx(…, 'noun')로 옮긴다 (Post는 명사)
const KIND: Record<string, string> = { progress: 'Progress', showcase: 'Showcase', general: 'Post' };

// 원본 출처 · 링크 (Figma IMP-P1 · S02 Links and videos): 가져온 곳, 창작자가 붙인 링크
type Source = Data['sources'][number];
const PROVIDER: Record<Source['provider'], [string, typeof Camera]> = { instagram: ['Instagram', Camera], flickr: ['Flickr', Images], rebrickable: ['Rebrickable', Blocks], url: ['the web', Globe], files: ['the creator’s files', FolderUp] };
const VIDEO = { youtube: 'YouTube', vimeo: 'Vimeo' } as const;
const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
function OriginalSources({ sources, has3d, hasParts }: { sources: Source[]; has3d: boolean; hasParts: boolean }) {
  const imported = sources.every((s) => s.sharedAt || s.label); const t = useT();
  return (
    <section className="lf-panel lf-proj-card" aria-label={t(imported ? 'Original sources' : 'Links and sources')}>
      <h2 className="lf-proj-card__title">{t(imported ? 'Original sources' : 'Links and sources')}</h2>
      {sources.map((s) => {
        const [webEn, ProvIcon] = PROVIDER[s.provider]; const web = t(webEn);
        const name = s.embed ? VIDEO[s.embed.kind] : s.provider === 'url' && s.url ? bare(s.url).split('/')[0]! : web;
        const Icon = s.embed ? Play : ProvIcon;
        const head = s.title || (s.sharedAt || s.label ? t('Originally shared on {name}', { name }) : s.url ? bare(s.url) : name);
        const sub = [s.title || !(s.sharedAt || s.label) ? name : null, s.label, s.sharedAt && day(t, s.sharedAt)].filter(Boolean).join(' · ');
        const line = <><span className="lf-proj-src__name lf-clamp1">{head}</span>{sub && <span className="lf-caption">{sub}</span>}</>;
        return (
          <div key={s.id} className="lf-proj-src">
            <span className="lf-proj-src__icon" aria-hidden><Icon size={16} /></span>
            {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>{line}</a> : <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>{line}</span>}
            {s.url && <ExternalLink size={14} className="lf-muted" aria-hidden />}
          </div>
        );
      })}
      {imported && !has3d && !hasParts && <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('Imported by the creator. No 3D model or parts list yet.')}</p>}
    </section>
  );
}

// 영상 (06-22): 누르기 전에는 YouTube · Vimeo에 아무것도 요청하지 않는다 (표지를 대신 보여 준다)
function Videos({ list, poster, owner }: { list: Source[]; poster: string | null; owner: string }) {
  const t = useT();
  return (
    <section className="lf-panel lf-stack lf-proj-videos" aria-label={t('Videos')}>
      <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Videos')}</h2><span className="lf-caption">{list.length}</span></div>
      {list.map((v) => <VideoEmbed key={v.id} v={v} poster={poster} owner={owner} />)}
    </section>
  );
}
function VideoEmbed({ v, poster, owner }: { v: Source; poster: string | null; owner: string }) {
  const [on, setOn] = useState(false); const t = useT();
  const e = v.embed!; const site = VIDEO[e.kind]; const title = v.title || t('Video on {site}', { site });
  const src = e.kind === 'youtube' ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(e.id)}?autoplay=1&rel=0` : `https://player.vimeo.com/video/${encodeURIComponent(e.id)}?autoplay=1&dnt=1`;
  return (
    <div className="lf-stack" style={{ gap: 8 }}>
      <div className="lf-proj-video">
        {on ? <iframe src={src} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : (
            <button type="button" className="lf-proj-video__poster" onClick={() => setOn(true)} aria-label={t('Play {title}', { title })}>
              {poster && <img src={poster} alt="" />}
              <span className="lf-proj-video__play" aria-hidden><Play size={28} /></span>
              <span className="lf-proj-video__cap"><b>{title}</b><span>{t('Plays from {site} when you press play', { site })}</span></span>
            </button>
          )}
      </div>
      <div className="lf-row lf-caption" style={{ gap: 8 }}><Play size={14} aria-hidden /><span className="lf-grow">{site} · {t('added by {owner}', { owner })}</span>{v.url && <a href={v.url} target="_blank" rel="noopener noreferrer nofollow" className="lf-proj-more">{t('Open on {site}', { site })}</a>}</div>
    </div>
  );
}

// Gallery: 종류별로 거르고, 누르면 크게 본다
type Kind = 'all' | 'image' | 'render' | 'video' | 'snapshot';
const KINDS: [Kind, string][] = [['all', 'All'], ['image', 'Photos'], ['render', 'Renders'], ['video', 'Video'], ['snapshot', '3D snapshots']];
const duration = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function Gallery({ media, onOpen }: { media: MediaRef[]; onOpen: (m: MediaRef) => void }) {
  const [kind, setKind] = useState<Kind>('all'); const t = useT();
  if (!media.length) return <EmptyState icon={<Camera size={20} />} title={t.ctx('No photos yet', 'empty')} description={t('Photos from this work’s posts show up here.')} />;
  const n = (k: Kind) => (k === 'all' ? media.length : media.filter((m) => m.kind === k).length);
  const shown = kind === 'all' ? media : media.filter((m) => m.kind === kind);
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }} role="group" aria-label={t('Media type')}>
        {KINDS.filter(([k]) => k === 'all' || n(k) > 0).map(([k, l]) => <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>{t(l)} · {n(k)}</Chip>)}
      </div>
      <div className="lf-proj-gallery">
        {shown.map((m) => (
          <button key={m.id} type="button" className="lf-thumb lf-proj-gallery__item" onClick={() => onOpen(m)} aria-label={t(m.kind === 'video' ? 'Open video' : 'Open photo')}>
            {m.kind === 'video' ? (m.poster ? <img src={m.poster} alt="" loading="lazy" /> : <video src={`${m.url}#t=0.1`} muted playsInline preload="metadata" aria-hidden />) : <img src={m.url} alt="" loading="lazy" />}
            {m.kind === 'video' && <span className="lf-proj-gallery__play" aria-hidden><Play size={20} fill="currentColor" /></span>}
            {m.kind !== 'image' && <span className="lf-proj-badge">{m.kind === 'video' ? <><Play size={12} />{t('Video')}{m.durationS ? ` · ${duration(m.durationS)}` : ''}</> : m.kind === 'snapshot' ? <><Box size={12} />{t('3D snapshot')}</> : <><Sparkles size={12} />{t('Render')}</>}</span>}
            {m.credit && <span className="lf-credit">{m.credit}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// Build Log: 시간 순 타임라인
type LogPost = NonNullable<Data['log']>[number];
function BuildLog({ projectId, isOwner, posts, progressVideo }: { projectId: string; isOwner: boolean; posts: LogPost[]; progressVideo: boolean }) {
  const [order, setOrder] = useState<'new' | 'old'>('new'); const t = useT();
  if (!posts.length) return <EmptyState title={t('No updates yet')} description={t('Progress posts linked to this work show up here.')} actions={isOwner ? <LinkButton href={`/studio/posts/new?project=${projectId}`} variant="primary">{t('Post an update')}</LinkButton> : undefined} />;
  const list = order === 'new' ? posts : [...posts].reverse();
  // 진행 영상 만들기 (실물 창작자 P1 · D16 E): 이 작품과 Build Log 사진이 골라진 채 새 프로젝트 Setup부터. 데스크톱은 머리줄(정렬 왼쪽), 폰은 머리 아래 전체 폭
  const video = progressVideo ? `/studio/media/new?source=work&work=${projectId}&log=1` : null;
  const videoClick = () => sendMediaEvent('media_entry_clicked', { entry: 'work_page' });
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      {video && <span className="lf-pv__phone" data-testid="progress-video-phone"><LinkButton href={video} variant="secondary" icon={<Clapperboard size={16} />} onClick={videoClick} full>{t('Make a progress video')}</LinkButton></span>}
      <div className="lf-row lf-row--between">
        <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2">{t('Build Log')}</h2><span className="lf-caption">{t.plural(posts.length, 'post')}</span></div>
        <div className="lf-row" style={{ gap: 8 }}>
          {isOwner && <LinkButton href={`/studio/posts/new?project=${projectId}`} variant="ghost" size="sm">{t('Post an update')}</LinkButton>}
          {video && <span className="lf-pv__desk" data-testid="progress-video"><LinkButton href={video} variant="secondary" icon={<Clapperboard size={16} />} onClick={videoClick}>{t('Make a progress video')}</LinkButton></span>}
          <NativeSelect aria-label={t('Sort')} value={order} onChange={(e) => setOrder(e.target.value as 'new' | 'old')}><option value="new">{t('Newest first')}</option><option value="old">{t('Oldest first')}</option></NativeSelect>
        </div>
      </div>
      <ol className="lf-proj-timeline">
        {list.map((x, i) => (
          <li key={x.id} data-first={i === 0 && order === 'new' ? true : undefined}>
            <article className="lf-proj-tlcard">
              <Link href={`/posts/${x.id}`} className="lf-proj-tlcard__thumb">{x.media[0] ? <img src={x.media[0].url} alt="" loading="lazy" /> : <Box size={20} />}</Link>
              <div className="lf-stack lf-grow" style={{ gap: 6, minWidth: 0 }}>
                <div className="lf-row" style={{ gap: 8 }}>
                  {x.revision && <Tag color="neutral" dot={false}>v{x.revision.number}{x.revision.isCurrent ? ` · ${t('current')}` : ''}</Tag>}
                  <span className="lf-caption">{(KIND[x.kind] && t.ctx(KIND[x.kind]!, 'noun'))} · {x.origin ? t('Imported {date}', { date: shortDay(t, x.createdAt) }) : shortDay(t, x.createdAt)}</span>
                </div>
                <OriginLine origin={x.origin} />
                <Link href={`/posts/${x.id}`} className="lf-proj-tlcard__title">{firstLine(x.body) || t('Update')}</Link>
                {x.body.includes('\n') && <p className="lf-caption lf-clamp1">{x.body.split('\n').slice(1).join(' ').trim()}</p>}
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                  <LinkButton href={`/posts/${x.id}`} variant="secondary" size="sm">{t('Read post')}</LinkButton>
                  {x.revision && x.has3d && <LinkButton href={`/posts/${x.id}?mode=3d`} variant="ghost" size="sm" icon={<MapPin size={14} />}>{t('See 3D comments')} · {x.pins}</LinkButton>}
                </div>
              </div>
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Instructions({ p, revisionId, steps, step, stepParam, instructions, has3d, href, build, viewerId }: {
  p: Project; revisionId: string | null; steps: Bom['steps']; step: number; stepParam: string | null; instructions: Data['instructions']; has3d: boolean; href: (t: Tab, extra?: string) => string;
  build: Data['build']; viewerId: string | null;
}) {
  const router = useRouter(); const t = useT(); const sp = useSearchParams();
  const i = steps.length ? Math.min(Math.max(step, 1), steps.length) - 1 : -1; const s = i >= 0 ? steps[i]! : null;
  const number = p.revisions.find((r) => r.id === revisionId)?.number ?? 0;
  // 10-02: 진행은 버전마다 — 로그인하면 계정에, 아니면 이 기기에
  const progress = useBuildProgress({ projectId: p.id, revisionId: revisionId ?? '', number, total: steps.length, signedIn: !!viewerId, serverStep: build?.progress.find((x) => x.revisionId === revisionId)?.step ?? null });
  const { saved } = progress;
  // 단계를 넘길 때 저장 (처음 열었을 때나 버전이 바뀔 때는 아니다 — 링크로 들어왔다고 이어 하던 자리를 덮지 않는다)
  const seen = useRef({ r: revisionId, i });
  useEffect(() => {
    const c = seen.current; seen.current = { r: revisionId, i };
    if (c.r === revisionId && c.i !== i && s) progress.save(i + 1);
  }, [i, revisionId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 지금 주소에서 단계만 바꾼 주소 (버전 · 탭은 그대로)
  const at = (n: number) => { const q = new URLSearchParams(sp); q.set('step', String(n)); return `/projects/${p.id}?${q}`; };
  // 로그인한 사람은 단계 없이 열면 서버가 저장한 단계로 보낸다. 로그인하지 않았으면 이 기기에 저장한 단계로
  useEffect(() => {
    if (viewerId || stepParam || !saved || saved <= 1 || saved > steps.length) return;
    router.replace(at(saved), { scroll: false });
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hot, setHot] = useState<string[]>([]);
  const madeFor = p.current ? `v${p.current.number}${p.current.isCurrent ? ` · ${t('current model')}` : ''}` : t('Current model');
  const buildAt = (n: number) => `/projects/${p.id}/build?v=${number}&step=${n}`;
  const resume = saved != null && saved > 1;
  return (
    <div className="lf-detail__grid" data-step={s ? i + 1 : undefined} data-revision={revisionId ?? undefined}>
      <div className="lf-stack">
        {s && revisionId ? <>
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
            <h2 className="lf-h2">{rich(t('Step {n} <0>of {total}</0>', { n: i + 1, total: steps.length }), [(c) => <span className="lf-muted" style={{ fontWeight: 400, fontSize: 14 }}>{c}</span>])}</h2>
            <LinkButton href={buildAt(resume ? saved! : i + 1)} variant="primary" icon={<Hammer size={16} />}>{resume ? t('Continue at step {n}', { n: saved }) : t('Start building')}</LinkButton>
          </div>
          <StepStage revisionId={revisionId} projectId={p.id} stepIndex={s.index} stepNo={i + 1} image={build?.images[s.index]} has3d={has3d} hotIds={hot} edges={p.showcase.edges} />
          <div className="lf-row" style={{ justifyContent: 'center' }}><UrlPagination count={steps.length} page={i + 1} param="step" label={t('Steps')} /></div>
        </> : <EmptyState icon={<BookOpen size={20} />} title={t('Instructions are a PDF')} description={t('Download the PDF to build this model step by step.')} />}
      </div>
      <aside className="lf-detail__side">
        <section className="lf-panel lf-proj-card" aria-label={t('Instructions')}>
          <div className="lf-row lf-row--between"><h2 className="lf-proj-card__title">{t('Instructions')}</h2><Tag color="success" dot={false}>{t('Free')}</Tag></div>
          <dl className="lf-proj-kv">
            <div><dt>{t('Format')}</dt><dd>{instructions ? `PDF · ${mb(instructions.bytes)}` : t('3D steps')}</dd></div>
            {steps.length > 0 && <div><dt>{t('Steps')}</dt><dd>{steps.length}</dd></div>}
            <div><dt>{t('Made for')}</dt><dd>{madeFor}</dd></div>
            <div><dt>{t('License')}</dt><dd><LicenseBadge id={p.permissions.license} /></dd></div>
          </dl>
          {instructions && <a className="ult-button" data-variant="primary" data-size="md" data-full href={instructions.url} target={instructions.canDownload ? undefined : '_blank'} rel="noreferrer"><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t(instructions.canDownload ? 'Download PDF' : 'Open PDF')}</span></a>}
          {!instructions && p.permissions.allowDownloads && revisionId && <LinkButton href={`/api/revisions/${revisionId}/parts.json`} variant="ghost" size="sm" icon={<Download size={16} />}>{t('Parts data')}</LinkButton>}
        </section>
        <InstructionsGuide step={s ? i + 1 : null} />
        {steps.length > 0 && revisionId && (
          <ProgressCard projectId={p.id} revisionId={revisionId} number={number} total={steps.length} signedIn={!!viewerId} progress={progress}
            others={(build?.progress ?? []).filter((x) => x.revisionId !== revisionId)} loginHref={`/login?next=${encodeURIComponent(at(i + 1))}`}
            versionHref={(n) => `/projects/${p.id}?tab=instructions&v=${n}`} onStart={() => { progress.save(1); router.replace(at(1), { scroll: false }); }} />
        )}
        {s && (
          <section className="lf-panel lf-proj-card" aria-label={t('Parts in this step')}>
            <h2 className="lf-proj-card__title">{t('In this step')}</h2>
            <StepParts step={s} onHot={setHot} />
          </section>
        )}
      </aside>
    </div>
  );
}

function ThreeD({ p, sel, viewerId, canAnnotate, pin, pose, shot, data }: { p: Project; sel: Project['revisions'][number]; viewerId: string | null; canAnnotate: boolean; pin?: string; pose?: string; shot?: string; data: Data['threeD'] }) {
  const comments = data?.comments ?? [];
  const ready = p.revisions.filter((r) => r.status === 'ready');
  const part = useSearchParams().get('part') ?? undefined; const t = useT();
  return (
    <div className="lf-detail__grid">
      <div className="lf-detail__stage lf-stack">
        <ModelStage revisionId={sel.id} target={{ kind: 'project', id: p.id }} pins={data?.pins ?? []} pin={pin ? Number(pin) : undefined} signedIn={!!viewerId} canAnnotate={canAnnotate}
          outdated={sel.isCurrent ? null : { latestHref: `/projects/${p.id}?tab=3d` }} initialPose={pose} initialShot={shot} ownerProjectId={p.isOwner ? p.id : null} initialPart={part} defaultView={sel.camera ?? null} autoRotate={p.showcase.autoRotate} rotateSpeed={p.showcase.speed} background={p.showcase.background} edges={p.showcase.edges} />
        {ready.length > 1 && (
          <nav className="lf-row lf-row--wrap" aria-label={t('Versions')}>
            <span className="lf-caption">{t('Version')}</span>
            {ready.map((r) => <LinkButton key={r.id} href={`/projects/${p.id}?tab=3d&v=${r.number}`} size="sm" variant={r.id === sel.id ? 'soft' : 'ghost'} aria-current={r.id === sel.id ? 'page' : undefined}>v{r.number}{r.isCurrent ? ` · ${t('current')}` : ''}</LinkButton>)}
          </nav>
        )}
      </div>
      <aside className="lf-detail__side">
        <p className="lf-caption">{t('Click a part to see what it is.')} {canAnnotate ? t('Pin a comment to it so the creator sees exactly what you mean.') : ''}</p>
        <Comments threads={comments} target={{ kind: 'project', id: p.id }} signedIn={!!viewerId} pinBase={`/projects/${p.id}?tab=3d&pin=`} title={t('Feedback')} />
      </aside>
    </div>
  );
}

// Parts 탭: 머리(종류 · 개수 · 내려받기 · 어림값) + 창작자가 확인하지 않은 부품 안내(PT07) + Build this(로그인) + 부품 표. 표 위의 보기 전환(모든 · 가진 · 부족)이 표를 거른다
function PartsTab({ note, projectId, revisionId, parts, viewerId, data, colour, checks, images, credit, vq, has3d, href, canCsv }: { note: string | null; canCsv: boolean; images?: Record<string, string>; credit: { name: string; href: string } | null; vq: string; projectId: string; revisionId: string; parts: Bom; viewerId: string | null; data: Data['partsTab']; colour: Data['colour']; checks: Data['checks']; has3d: boolean; href: (t: Tab, extra?: string) => string }) {
  const result = data?.result ?? null, pieces = data?.pieces ?? 0, status = data?.status;
  const [view, setView] = useState<PartsView>('all'); const [estimating, setEstimating] = useState(false); const t = useT();
  const file = (format: string) => `/api/projects/${projectId}/missing?all=1&format=${format}&rev=${revisionId}`;
  // 내려받으면 창작자의 Analytics › Parts가 센다 (parts_exported — 본인 · 봇은 서버가 거른다)
  const dl = (format: string, label: ReactNode) => (
    <a className="ult-button" data-variant="secondary" data-size="sm" href={file(format)} download onClick={() => sendEvent({ kind: 'parts_exported', target: { kind: 'project', id: projectId }, detail: format === 'bricklink' ? 'xml' : 'csv' })}><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{label}</span></a>
  );
  // 전량 가격을 확인했을 때만 완성된 금액을 보인다. 일부만 확인했으면 확인한 범위만 말한다 (미확인 수량이 남았는데 전체 합계처럼 보이면 안 된다)
  const e = checks?.estimate; const about = e && e.calc.fullPartsTotal !== null ? usd(t, e) : null; const partial = e && e.total !== null && e.calc.fullPartsTotal === null ? t('Prices confirmed: {n}/{m} pieces', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty) }) : null;
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2">{t('Parts')}</h2><span className="lf-caption">{t('{n} different parts', { n: t.num(parts.lines.length) })} · {t.plural(parts.total, 'piece')}</span></div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {dl('bricklink', t('Wanted List (XML)'))}{canCsv && dl('bl-csv', 'CSV')}
          {e?.source && <Button size="sm" variant="secondary" leadingIcon={<TagIcon size={16} />} onClick={() => setEstimating(true)}>{t('Estimate cost')}</Button>}
        </div>
      </div>
      {note && <p className="lf-caption" role="note">{t(note)}</p>}
      {checks && checks.unconfirmed > 0 && (
        <Alert tone="warning" title={t.plural(checks.unconfirmed, 'part isn’t confirmed yet', 'parts aren’t confirmed yet')}>{t('The creator hasn’t checked their BrickLink ID or colour. They’re marked below and carry a note in the downloads — check them before you buy.')}</Alert>
      )}
      <BuildThis projectId={projectId} revisionId={revisionId} result={result} ready={data?.ready ?? null} inventoryPieces={pieces} signedIn={!!viewerId} />
      <SellerPlansCard summary={data?.sellerPlans ?? null} />
      <SavingsTeaserCard teaser={data?.savings ?? null} />
      <PartsTable lines={parts.lines} status={status} view={view} images={images}
        viewControl={status && pieces > 0 ? <SegmentedControl aria-label={t('Show parts')} size="sm" value={view} onValueChange={(v) => setView(v as PartsView)}
          options={[{ value: 'all', label: t('All parts') }, { value: 'have', label: t('I have') }, { value: 'missing', label: t.ctx('Missing', 'parts') }]} /> : null} credit={credit} detailHref={(l) => `/parts/${encodeURIComponent(l.designation.toLowerCase())}?color=${l.color.code}&work=${projectId}${vq}`} threeDHref={has3d ? (l) => href('3d', `&part=${l.ids[0]}`) : undefined} checks={checks && checks.unconfirmed + checks.missing + checks.checked > 0 ? checks.lines : undefined}
        extra={colour ? (l) => { const c = colour.lines[`${l.designation.toLowerCase()}:${l.color.code}`]; return c ? <ColourChoice revisionId={revisionId} line={l} state={c} palette={colour.palette} /> : null; } : undefined} />
      <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Lefa doesn’t sell parts')}</b><p className="lf-caption">
        {t('Downloads use BrickLink part and colour numbers.')} {about && e?.newest ? t('Estimated cost about {amount} — an estimate from BrickLink’s current stock on {date}, without shipping, fees or taxes.', { amount: about.main, date: stamp(t, e.newest) }) : partial ? `${partial}. ${t('You buy from BrickLink sellers yourself.')}` : t('You buy from BrickLink sellers yourself.')}
      </p></div></div>
      {e && <EstimatePanel open={estimating} onClose={() => setEstimating(false)} e={e} projectId={projectId} revisionId={revisionId} signedIn={!!viewerId} />}
    </div>
  );
}


/** 이용 허락 (Figma LIC02, 13-06): 보여 주는 것과 내려받기 · 만들어 보이기는 따로. 판매 권한은 주지 않는다 */
/** viewable: 남도 3D로 볼 수 있다 — 그러면 브라우저에서 보이는 모델은 완전히 막을 수 없다고 한 줄 (SHW-10) */
function LicenseCard({ p, viewable }: { p: { id: string; permissions: { license: string; sourceFile: string; allowDownloads: boolean; allowBuilds?: boolean }; sourceDownload: boolean; rights: { at: string } | null }; viewable: boolean }) {
  const t = useT();
  return (
    <section className="lf-panel lf-proj-card" aria-label={t('License and use')}>
      <h2 className="lf-proj-card__title">{t('License & use')}</h2>
      <dl className="lf-proj-license">
        <div><dt>{t('License')}</dt><dd><LicenseBadge id={p.permissions.license} /></dd></div>
        <div><dt>{t('Model file')}</dt><dd>{p.sourceDownload ? <a className="lf-link" href={`/api/projects/${p.id}/model-file`} download>{t('Download')}</a> : t('Not shared')}</dd></div>
        <div><dt>{t('Instructions & parts list')}</dt><dd>{t(p.permissions.allowDownloads ? 'Free to download' : 'View only')}</dd></div>
        <div><dt>{t('Build and show your own')}</dt><dd>{t(p.permissions.allowBuilds === false ? 'Ask the creator' : 'Allowed, with credit')}</dd></div>
      </dl>
      {viewable && <p className="lf-caption">{t('The 3D view is sent to your browser, so copying it can’t be fully prevented. The license still applies.')}</p>}
      <p className="lf-caption">{p.rights ? `${t('The creator confirmed they made this or may share it.')} ` : ''}{t('Showing a work on Lefa doesn’t let anyone sell copies, instructions or parts lists.')}</p>
    </section>
  );
}
