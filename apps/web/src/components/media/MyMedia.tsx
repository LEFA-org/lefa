// Media Lab v2 · 내 Media (D4 MLS01 Projects · MLS01b Exports · MLS01c 빈 화면 · MLM01 휴대폰). MEDIA_LAB_V2가 켜져 있을 때 /studio/media.
// Projects: 내 프로젝트(주인만), 검색 · 정렬 · 상태, 카드마다 이 프로젝트로 만드는 중인 것. Exports: 지금까지의 작업 목록(JobGrid) 그대로.
// 위쪽 줄: 지금 만드는 것(다른 탭 · 기기 포함) · 이번 달 사용량(한도 숫자는 지금 설정값 그대로)
// Studio IA v2 S6 (D22 D1 · D2): 탭 이름 Edit jobs · Results, 작품 필터(?work= — 두 탭 모두), 카드에 작품 이름 또는 Standalone · 마지막 편집 · 상태 · Continue, Brands는 위 오른쪽 보조 링크
import { Archive, Box, CircleDashed, Clapperboard, Clock, Folder, Image as ImageIcon, Info, Layers, Loader2, MoreHorizontal, Play, Plus, Search, SlidersHorizontal, Video, X, Film } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DropdownMenu, EmptyState, IconButton, Input, MenuItem, NativeSelect, Progress, Tag } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { JobGrid, Meter } from '@/components/media/JobGrid';
import { spaceLine } from '@/components/media/SavedOutput';
import { projectStatusTag } from '@/components/media/ProjectStatus';
import { useProjectActions } from '@/components/media/ProjectActions';
import { MakeFromScenesButton } from '@/components/story/MakeFromScenes';
import { QueuePanel } from '@/components/media/Queue';
import { sendMediaEvent } from '@/lib/events';
import { localResults } from '@/lib/media/store';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { PROJECTS_FULL, PROJECTS_MAX, editorHref, templateOf } from '@api/lib/media-project-config';
import { FORMAT_LABEL, MEDIA_FORMATS, formatOf } from '@api/lib/media-recommend';
import '@/styles/media-entry.css';
import '@/styles/rd-pages.css';
import type { ProjectAsset, ProjectCard } from '@api/lib/media-projects';
import type { load } from '@api/loaders/studio-media';

/** 퍼널: 내 Media(허브)에서 New project를 눌렀다 */
const hub = () => sendMediaEvent('media_entry_clicked', { entry: 'hub' });
type Data = Extract<Awaited<ReturnType<typeof load>>, { v2: true }>;

/** 프로젝트 파일 이름 — 작품에서 가져온 사진에는 이름이 없다 */
export const assetName = (t: T, a: ProjectAsset, i: number) => a.name || (a.kind === 'video' ? t('Video {n} from the work', { n: i + 1 }) : a.kind === 'audio' ? t('Music') : t('Photo {n} from the work', { n: i + 1 }));
/** "Video project · 9:16" · 사진만이면 "Photos only · 1:1" */
export const projectKindLine = (t: T, p: Pick<ProjectCard, 'source' | 'aspect' | 'hasModel' | 'kind'> & { template?: string }) => `${p.kind === 'image' ? t('Image project') : formatOf({ kind: p.kind, template: p.template ?? '' }) === 'carousel' ? t('Card news') : p.source === 'photos' && !p.hasModel ? t('Photos only') : t('Video project')} · ${p.aspect}`;

export function MyMedia({ d }: { d: Data }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const actions = useProjectActions();
  // 휴대폰에서는 검색 · 상태 · 정렬을 접어 둔다 (무언가 걸려 있으면 늘 펼친다)
  const [tools, setTools] = useState(false);
  const toolsOpen = tools || !!(sp.get('q') || sp.get('sort') || d.filter || d.format || d.work);
  // 표지가 없는 카드는 이 기기에 있는 내보낸 결과의 작은 그림을 쓴다 (새로 저장하는 것은 없다)
  const [local, setLocal] = useState<Map<string, { thumb: string | null }>>(new Map());
  useEffect(() => { void localResults().then(setLocal); }, [d.jobs]);
  const coverOf = (p: ProjectCard) => p.cover ?? d.jobs.filter((j) => j.mediaProjectId === p.id).map((j) => local.get(j.id)?.thumb).find(Boolean) ?? null;
  // 만드는 중인 것이 있으면 진행을 다시 읽는다
  const live = !!d.active || d.jobs.some((j) => j.status === 'rendering');
  useEffect(() => { if (!live) return; const i = setInterval(() => router.refresh(), 4000); return () => clearInterval(i); }, [live, router]);
  const go = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    router.replace(`/studio/media${n.size ? `?${n}` : ''}`, { scroll: false });
  };
  // 검색어는 잠깐 멈추면 주소에 반영한다 (주소가 곧 목록 상태 — 새로고침해도 같다)
  useEffect(() => {
    if ((sp.get('q') ?? '') === q.trim()) return;
    const id = setTimeout(() => go({ q: q.trim() || null }), 300); return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const exportsTab = d.tab === 'exports';
  // 탭을 옮겨도 고른 거르기(작품 · 형식 · 상태 · 정렬 · 검색어)는 남는다
  const tabHref = (exports: boolean) => {
    const n = new URLSearchParams(sp);
    if (exports) n.set('tab', 'exports'); else n.delete('tab');
    return `/studio/media${n.size ? `?${n}` : ''}`;
  };
  const formatFilter = (
    <NativeSelect aria-label={t('Format')} value={d.format ?? ''} onChange={(e) => go({ format: e.currentTarget.value || null })} data-testid="media-format-filter">
      <option value="">{t('All formats')}</option>
      {MEDIA_FORMATS.map((f) => <option key={f} value={f}>{t(FORMAT_LABEL[f])}</option>)}
    </NativeSelect>
  );
  const workFilter = d.works.length > 0 && (
    <span className="lf-mfilter">
      {d.work && (
        <span className="lf-mfilter__chip" data-testid="media-work-chip"><Folder size={14} aria-hidden /><span>{t('Work: {name}', { name: d.work.title })}</span>
          <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t('Clear work filter')} onClick={() => go({ work: null })} /></span>
      )}
      <NativeSelect aria-label={t('Work')} value={d.work?.id ?? ''} onChange={(e) => go({ work: e.currentTarget.value || null })} data-testid="media-work-filter">
        <option value="">{t('All works')}</option>
        {d.works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
      </NativeSelect>
    </span>
  );
  // 처음(프로젝트도 만든 것도 없음)만 빈 화면 — 만든 것이 있으면 Exports 탭으로 갈 수 있게 탭을 보인다
  const empty = d.total === 0 && d.jobs.length === 0 && !exportsTab;
  // 작품 필터를 건 채 만들면 그 작품으로 시작한다 (머리글 버튼 · 목록 카드 공통 — 폰에는 목록 카드가 없다)
  const newHref = d.work ? `/studio/media/new?source=work&work=${d.work.id}` : '/studio/media/new';

  return (
    <div className="lf-stack lf-mlist lf-mv2 lf-rd-home">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack lf-rd-intro" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Media Lab')}</h1>
          <p className="lf-muted">{exportsTab ? t('Finished videos and images. Download them or open the project to change them.') : t('Turn your builds into reels, build videos and images. Everything stays private until you choose to share.')}</p>
        </div>
        <div className="lf-row lf-row--wrap lf-mv2__head lf-rd-head">
          <LinkButton href="/studio/media/brands" icon={<Layers size={16} />} variant="secondary">{t('Saved kits')}</LinkButton>
          <LinkButton href={d.work ? `/studio/media/new/film?work=${d.work.id}` : '/studio/media/new/film'} icon={<Film size={16} />} variant="secondary">{t('Video presets')}</LinkButton>
          {d.reuse && d.work && <MakeFromScenesButton workId={d.work.id} />}
          {/* 빈 화면에는 아래 카드에 같은 버튼이 있다 */}
          {!empty && d.hasSamples && <LinkButton href="/tools/media/try" icon={<Play size={16} />} variant="secondary">{t('Try a sample')}</LinkButton>}
          {!empty && <LinkButton href={newHref} onClick={hub} icon={<Plus size={16} />} variant="primary">{t('New project')}</LinkButton>}
        </div>
      </div>

      {d.active && (
        <div className="lf-mrunning" role="status">
          <Loader2 size={16} className="lf-spin" aria-hidden />
          <span>{t('Exporting “{title}” · {pct}%. Keep this tab open.', { title: d.active.title || t('Deleted work'), pct: d.active.progress })}</span>
          <Link href={`/studio/media/${d.active.id}`} className="lf-mrunning__open">{t('Open')}</Link>
        </div>
      )}

      {!empty && (
        <section className="lf-panel lf-mmeters" aria-label={t('Monthly limits')}>
          <Meter u={d.usage.video} icon={<Video size={16} aria-hidden />} label={t('Videos this month')} />
          <Meter u={d.usage.image} icon={<ImageIcon size={16} aria-hidden />} label={t('Images this month')} />
          <div className="lf-stack" style={{ gap: 2 }}><b>{t('Made on your device')}</b><span className="lf-caption">{t('Videos are made in this browser, so nothing is uploaded until you choose to.')}</span></div>
        </section>
      )}
      <QueuePanel />
      {d.total >= PROJECTS_MAX && <p className="lf-caption lf-row" role="note"><Info size={14} aria-hidden />{t(PROJECTS_FULL, { n: PROJECTS_MAX })}</p>}

      {empty ? <Empty hasSamples={d.hasSamples} /> : <>
        <div className={exportsTab ? 'lf-rd-tabrow' : 'lf-row lf-row--between lf-row--wrap lf-rd-mtabrow'}>
          <nav className="lf-mtabs" aria-label={t('Media')}>
            <Link href={tabHref(false)} aria-current={!exportsTab ? 'page' : undefined} scroll={false}>{t('Edit jobs')}</Link>
            <Link href={tabHref(true)} aria-current={exportsTab ? 'page' : undefined} scroll={false}>{t('Results')}</Link>
          </nav>
          {exportsTab ? <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>{formatFilter}{workFilter}</span> : <>
            <IconButton className="lf-rd-phone" variant="ghost" size="md" icon={<SlidersHorizontal size={18} />} aria-label={t('Search and filter')} aria-expanded={toolsOpen} onClick={() => setTools(!toolsOpen)} />
            <form role="search" className="lf-row lf-row--wrap lf-mv2__tools lf-rd-mtools" data-open={toolsOpen || undefined} onSubmit={(e) => { e.preventDefault(); go({ q: q.trim() || null }); }}>
              <Input type="search" aria-label={t('Search projects')} placeholder={t('Search projects')} leadingIcon={<Search size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
              {formatFilter}
              <NativeSelect aria-label={t('Status')} value={d.filter ?? ''} onChange={(e) => go({ status: e.currentTarget.value || null })}>
                <option value="">{t('All projects')}</option><option value="draft">{t('Draft')}</option><option value="attention">{t('Needs attention')}</option><option value="exported">{t('Exported')}</option><option value="archived">{t('Archived')}</option>
              </NativeSelect>
              <NativeSelect aria-label={t('Sort')} value={sp.get('sort') ?? 'edited'} onChange={(e) => go({ sort: e.currentTarget.value === 'edited' ? null : e.currentTarget.value })}>
                <option value="edited">{t('Last edited')}</option><option value="created">{t('Newest')}</option><option value="name">{t('Name')}</option>
              </NativeSelect>
              {workFilter}
            </form>
          </>}
        </div>
        {exportsTab && (
          <div className="lf-rd-keep lf-caption">
            <Clock size={16} aria-hidden />
            <div className="lf-stack" style={{ gap: 2 }}>
              <span>{t('Files are kept on this device for {n} days, then removed. Download what you want to keep.', { n: MEDIA_CONFIG.keepDays })}</span>
              <span data-testid="media-space">{t('Copies you save to your account are kept for {n} days.', { n: d.space.keepDays })} {spaceLine(t, d.space)}</span>
            </div>
          </div>
        )}

        {exportsTab ? (d.jobs.length ? <JobGrid jobs={d.jobs} creator={d.creator} label={t('Results')} saved={d.saved} /> : <section className="lf-rd-empty"><EmptyState icon={<Clapperboard size={24} />} title={t(d.format ? 'No projects match.' : 'Nothing exported yet')} description={t('Open a project and make an image or video.')} /></section>) : (
          <ul className="lf-mgrid lf-mpgrid" aria-label={t('Your projects')}>
            {!sp.get('q') && !d.filter && !d.format && (
              <li className="lf-mpnew"><Link href={newHref} onClick={hub}><Plus size={20} aria-hidden /><b>{t('New project')}</b><span className="lf-caption">{t('Start from a work, a file or photos')}</span></Link></li>
            )}
            {d.projects.map((p) => {
              const href = `/studio/media/projects/${p.id}`;
              return (
                <li key={p.id} className="lf-mcard lf-mpcard">
                  <Link href={href} className="lf-mpcard__thumb" aria-label={t('Open {title}', { title: p.title })}>
                    {coverOf(p) ? <img src={coverOf(p)!} alt="" loading="lazy" /> : <Box size={22} aria-hidden />}
                  </Link>
                  <div className="lf-mcard__body">
                    <Link href={href} className="lf-mpcard__title"><b className="lf-clamp1">{p.title}</b></Link>
                    {p.sample && <span><Tag color="neutral" dot={false} data-testid="media-card-sample">{t('Sample')}</Tag></span>}
                    <span className="lf-caption lf-mpcard__from lf-rd-desk" data-testid="media-card-from">
                      {p.work ? <><Folder size={14} aria-hidden /><span>{p.work.title}</span></> : <><CircleDashed size={14} aria-hidden /><span>{t('Standalone')}</span></>}
                      <span>· {t('edited {ago}', { ago: t.ago(p.updatedAt) })}</span>
                    </span>
                    <span className="lf-caption lf-rd-desk">{projectKindLine(t, p)}</span>
                    <span className="lf-caption lf-rd-phone">{[p.aspect, p.kind === 'image' ? t('Image') : t('{n} s', { n: p.durationS }), p.kind === 'image' ? null : t(templateOf(p.template).name)].filter(Boolean).join(' · ')}</span>
                    <div className="lf-row lf-row--between">
                      <span className="lf-row lf-row--wrap" style={{ gap: 6 }}>{projectStatusTag(t, p.state)}<span className="lf-rd-phone"><Tag color="neutral" dot>{t('Private')}</Tag></span></span>
                      <span className="lf-mpcard__acts">
                        {p.status !== 'archived' && <LinkButton href={editorHref(p)} size="sm" variant="secondary" aria-label={t('Continue editing {title}', { title: p.title })}>{t.ctx('Continue', 'edit job')}</LinkButton>}
                        <DropdownMenu aria-label={t('More')} trigger={<IconButton variant="ghost" size="sm" icon={<MoreHorizontal size={16} />} aria-label={t('More for {title}', { title: p.title })} />}>
                          <MenuItem onClick={() => router.push(href)}>{t('Open')}</MenuItem>
                          {p.status !== 'archived' && <MenuItem onClick={() => router.push(editorHref(p))}>{t('Continue editing')}</MenuItem>}
                          <MenuItem onClick={() => actions.rename(p)}>{t('Rename')}</MenuItem>
                          <MenuItem onClick={() => void actions.duplicate(p)}>{t('Duplicate')}</MenuItem>
                          <MenuItem onClick={() => void actions.archive(p, p.status !== 'archived')}>{p.status === 'archived' ? t('Restore') : t('Archive')}</MenuItem>
                          <MenuItem onClick={() => actions.remove(p)}>{t('Delete')}</MenuItem>
                        </DropdownMenu>
                      </span>
                    </div>
                    {p.running && <Progress value={p.running.progress} label={t('Progress')} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {!exportsTab && d.projects.length === 0 && (!d.filter && !d.format && !sp.get('q') && d.archived > 0
          ? <p className="lf-caption lf-row"><Archive size={14} aria-hidden />{t('All your projects are archived.')} <Link href="/studio/media?status=archived" className="lf-link">{t('See archived projects')}</Link></p>
          : <p className="lf-caption">{t('No projects match.')}</p>)}
      </>}
      {actions.dialogs}
    </div>
  );
}

function Empty({ hasSamples }: { hasSamples: boolean }) {
  const t = useT();
  return <>
    <section className="lf-panel lf-mpempty">
      <div className="lf-mpempty__art" aria-hidden><span className="lf-mpempty__frame"><Video size={28} /></span></div>
      <div className="lf-stack" style={{ gap: 12 }}>
        <h2 className="lf-h2">{t('Make your first video')}</h2>
        <p className="lf-muted">{t('Pick a work or drop in photos, choose what the video is for and an aspect ratio, and Lefa keeps it as a private project you can come back to.')}</p>
        <ol className="lf-mpempty__steps">
          <li><span aria-hidden>1</span>{t('Choose what to start from')}</li>
          <li><span aria-hidden>2</span>{t('Pick what it’s for and an aspect ratio')}</li>
          <li><span aria-hidden>3</span>{t('Check the files, then make an image or video')}</li>
        </ol>
        <div className="lf-row lf-row--wrap">
          <LinkButton href="/studio/media/new" onClick={hub} variant="primary" icon={<Plus size={16} />}>{t('New project')}</LinkButton>
          {hasSamples && <LinkButton href="/studio/media/new?source=sample" icon={<Play size={16} />}>{t('Start from a sample')}</LinkButton>}
        </div>
      </div>
    </section>
    <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }}>
      <Info size={18} aria-hidden />
      <div className="lf-stack" style={{ gap: 2 }}><b>{t('Works the same without a model')}</b><span className="lf-caption">{t('Photos and videos of your real builds work too. No 3D file needed.')}</span></div>
    </section>
  </>;
}
