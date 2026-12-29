// 작업실 작품 목록 (S01, CREATOR_SPACE_ENABLED): 이어서 작업 · 초안/게시됨/수정 중/보관 · "방문자에게 보이는 것" · "마지막 작업"
import { ArrowRight, Box, ExternalLink, Import, Loader2, MoreHorizontal, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button, Checkbox, DropdownMenu, IconButton, MenuItem, MenuSeparator } from 'ultima-ds';
import { deleteProject, setProjectStatus } from '@/actions/studio';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useConfirm } from '@/components/Confirm';
import { agoText, QuerySearch, QuerySelect, QueryTabs, rowClick, RowMenu, shortDate } from '@/components/studio/Bits';
import { useDeleteWorkAsk } from '@/components/studio/delete-work';
import { PublishSelected } from '@/components/studio/PublishSelected';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, EmptyState, Tag, useToast } from '@/ui';
import type { load } from '@api/loaders/studio-projects';
import type { WorkArea } from '@api/lib/queries/studio';
import '@/styles/studio-list.css';

type Data = Extract<Awaited<ReturnType<typeof load>>, { space: true }>;
type Work = Data['list'][number];

const METHOD = { physical: 'Physical', digital: 'Digital', hybrid: 'Mixed' } as const;
const AREA: Record<WorkArea, string> = { basic: 'Basic info', story: 'Story', journal: 'Build journal', photos: 'Photos', model: '3D model', publish: 'Publish', archive: 'Archive' };
const areaText = (t: T, a: WorkArea) => (a === 'publish' ? t.ctx('Publish', 'work-list') : t(AREA[a]));

/** 방금 · 어제 · 날짜 */
const when = (t: T, iso: string) => { const d = (Date.now() - new Date(iso).getTime()) / 86400_000; return d < 1 ? agoText(t, iso) : d < 2 ? t('Yesterday') : shortDate(t, iso); };
const versionDate = (t: T, w: Work) => t('The version from {date}', { date: t.date(w.publishedDate ?? w.updatedAt, { month: 'long', day: 'numeric' }) });
const lastText = (t: T, w: Work) => `${areaText(t, w.last.area)} · ${when(t, w.last.at)}`;

function visitorText(t: T, w: Work) {
  if (w.visitor === 'private') return t.ctx('Only you can see it', 'work-list');
  if (w.visitor === 'link') return t.ctx('Link-only', 'work-list');
  if (w.visitor === 'same') return t('Same as this screen');
  return w.linkOnly ? `${t.ctx('Link-only', 'work-list')} · ${versionDate(t, w)}` : versionDate(t, w);
}

function subtitle(t: T, w: Work) {
  const method = w.method ? t(METHOD[w.method as keyof typeof METHOD]) : null;
  const category = w.category ? t(w.category) : null;
  return [method ?? t('How it was made: not set'), category].filter(Boolean).join(' · ');
}

/** 이어서 할 곳과 한 줄 설명 */
function resume(t: T, w: Work): { href: string; line: string } {
  const edit = `/studio/projects/${w.id}`;
  if (w.changes) return { href: `${edit}/publish`, line: t('Not published yet · {n} changed', { n: w.changes }) };
  if (w.status === 'archived' || w.status === 'published') return { href: edit, line: lastText(t, w) };
  if (w.last.area === 'journal') return { href: `${edit}?tab=journal`, line: t('Build journal · writing an entry') };
  if (w.last.area === 'story') return { href: `${edit}/story`, line: t('{area} · not published yet', { area: areaText(t, w.last.area) }) };
  if (!w.cover && !w.current) return { href: `${edit}?tab=showcase&section=photos`, line: w.photos ? t('Photos: {n} · pick a cover', { n: w.photos }) : t('Add photos or a 3D model') };
  return { href: edit, line: t('{area} · not published yet', { area: areaText(t, w.last.area) }) };
}

function Status({ w }: { w: Work }) {
  const t = useT();
  if (w.status === 'published') return <span className="lf-wl__tags"><Tag color="success" dot>{t.ctx('Published', 'work-list')}</Tag>{w.changes > 0 && <Tag color="warning" dot>{t('Editing changes')}</Tag>}</span>;
  return <span className="lf-wl__tags"><Tag color={w.status === 'private' ? 'info' : 'neutral'}>{w.status === 'archived' ? t.ctx('Archived', 'work-list') : w.status === 'private' ? t('Private') : t('Draft')}</Tag></span>;
}

function Model({ w }: { w: Work }) {
  const t = useT();
  const l = w.latest;
  if (!l) return <span className="lf-row lf-caption" style={{ gap: 6 }}><Box size={14} aria-hidden />{t('No model')}</span>;
  if (l.status === 'uploaded' || l.status === 'converting') return <span className="lf-row lf-sp__converting" style={{ gap: 6 }}><Loader2 size={14} className="lf-spin" />{t('v{v} converting', { v: l.number })}</span>;
  if (l.status === 'failed') return <span className="lf-row lf-danger-text" style={{ gap: 6 }}><Box size={14} aria-hidden />{t('v{v} failed', { v: l.number })}</span>;
  return <span className="lf-wl__model">3D v{w.current ?? l.number}</span>;
}

export function WorkList({ data: { list, counts, tab, sort, q, resume: cards } }: { data: Data }) {
  const picking = useSearchParams().get('pick') === 'upload';
  const router = useRouter(); const { toast } = useToast(); const t = useT(); const ask = useConfirm(); const deleteAsk = useDeleteWorkAsk();
  // 일괄 게시는 초안 탭에서
  const picks = tab === 'draft';
  const [sel, setSel] = useState<Set<string>>(new Set());
  const picked = picks ? list.filter((w) => sel.has(w.id)) : [];
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const busy = list.some((w) => w.latest && (w.latest.status === 'uploaded' || w.latest.status === 'converting'));
  const act = async (fn: () => Promise<{ error?: string; message?: string } | undefined | void>) => { const r = await fn(); if (r?.error) toast({ title: t(r.error), tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); };
  return (
    <div className="lf-stack lf-sp lf-wl" style={{ gap: 20 }} data-picked={picked.length > 0 || undefined}>
      <RefreshWhile active={busy} ms={3000} />
      <div className="lf-row lf-row--between lf-row--wrap lf-sp__head"><h1 className="lf-title">{t('Works')}</h1>
        <div className="lf-row lf-row--wrap lf-sp__headtools">
          <span className="lf-sp__upload"><LinkButton href="/studio/projects?pick=upload" icon={<Upload size={16} />}>{t('Upload model version')}</LinkButton></span>
          <LinkButton href="/studio/import/new" icon={<Import size={16} />}>{t('Import')}</LinkButton>
          <LinkButton href="/studio/projects/new" variant="primary" icon={<Plus size={16} />}>{t('New work')}</LinkButton>
          <span className="lf-sp__headmore"><DropdownMenu aria-label={t('More actions')} width={220} trigger={<IconButton variant="secondary" icon={<MoreHorizontal size={16} />} aria-label={t('More actions')} />}>
            <MenuItem icon={<Upload size={16} />} onClick={() => router.push('/studio/projects?pick=upload')}>{t('Upload model version')}</MenuItem>
          </DropdownMenu></span>
        </div></div>
      {picking && <Alert tone="info" title={t('Pick a work to upload a new model version')} />}
      {!picking && cards.length > 0 && (
        <section className="lf-wl__resume" aria-labelledby="wl-resume">
          <h2 id="wl-resume" className="lf-wl__h2">{t.ctx('Pick up where you left off', 'work-list')}</h2>
          <ul className="lf-wl__cards">
            {cards.map((w) => {
              const next = resume(t, w);
              return (
                <li key={w.id}>
                  <Link href={next.href} className="lf-wl__card">
                    <span className="lf-thumb lf-wl__cardthumb">{(w.cover ?? w.firstPhoto) && <img src={(w.cover ?? w.firstPhoto)!} alt="" />}</span>
                    <span className="lf-wl__cardtext"><b className="lf-clamp1">{w.title}</b><span className="lf-caption">{next.line}</span><span className="lf-caption lf-wl__cardwhen">{when(t, w.last.at)}</span></span>
                    <span className="lf-wl__go" aria-hidden><ArrowRight size={18} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <QueryTabs name="status" value={tab} label={t('Work status')} tabs={[['all', t('All'), counts.all], ['draft', t('Draft'), counts.draft], ['published', t.ctx('Published', 'work-list'), counts.published], ['editing', t('Editing changes'), counts.editing], ['archived', t.ctx('Archived', 'work-list'), counts.archived]]}>
        <div className="lf-row lf-row--between lf-row--wrap lf-sp__tools" style={{ gap: 12 }}>
          <QuerySearch value={q} placeholder={t('Search your works')} />
          <QuerySelect name="sort" value={sort === 'edited' ? '' : sort} label={t('Sort')} options={[['', t('Last worked on')], ['title', t.ctx('Title', 'sort')], ['feedback', t('Most feedback')]]} />
        </div>
        {picked.length > 0 && (
          <div className="lf-sp__bulk" role="region" aria-label={t('Selected works')}>
            <b>{t('{n} selected', { n: picked.length })}</b>
            <PublishSelected list={picked} onDone={(failed) => setSel(new Set(failed))} />
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>{t('Clear selection')}</Button>
          </div>
        )}
        {list.length === 0 ? (counts.all === 0
          ? <EmptyState title={t('No works yet')} description={t('A work holds your photos, the 3D model and its versions, and the feedback people leave on it.')} actions={<LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton>} />
          : <EmptyState title={t('No works match')} description={t('Try another word or status.')} actions={<LinkButton href="/studio/projects">{t('Clear filters')}</LinkButton>} />) : (
          <div className="lf-wl__tablewrap">
            <table className="lf-table lf-wl__table" data-picks={picks || undefined}>
              <thead><tr>
                {picks && <th className="lf-wl__check"><Checkbox aria-label={t('Select all')} checked={picked.length === list.length} indeterminate={picked.length > 0 && picked.length < list.length} onChange={(e) => setSel(e.currentTarget.checked ? new Set(list.map((w) => w.id)) : new Set())} /></th>}
                <th>{t('Work')}</th><th>{t('Status')}</th><th>{t('What visitors see')}</th><th>{t('Model')}</th><th>{t('Last worked')}</th><th aria-label={t('Actions')} />
              </tr></thead>
              <tbody>{list.map((w) => {
                const edit = picking ? `/studio/projects/${w.id}/versions#upload` : `/studio/projects/${w.id}`;
                const next = resume(t, w);
                return (
                  <tr key={w.id} data-selected={sel.has(w.id) || undefined} onClick={rowClick(() => router.push(edit))}>
                    {picks && <td className="lf-wl__check lf-sp__check"><Checkbox aria-label={t('Select {title}', { title: w.title })} checked={sel.has(w.id)} onChange={(e) => toggle(w.id, e.currentTarget.checked)} /></td>}
                    <td className="lf-wl__main">
                      <Link href={edit} className="lf-wl__link">
                        <span className="lf-thumb lf-wl__thumb">{(w.cover ?? w.firstPhoto) && <img src={(w.cover ?? w.firstPhoto)!} alt="" />}</span>
                        <span className="lf-wl__name"><b className="lf-clamp1">{w.title}</b><span className="lf-caption lf-wl__sub">{subtitle(t, w)}</span></span>
                      </Link>
                    </td>
                    <td className="lf-wl__status"><Status w={w} /></td>
                    <td className="lf-wl__visitor" data-older={w.visitor === 'older' || undefined}><span className={`lf-wl__wide${w.visitor === 'private' ? ' lf-caption' : ''}`}>{visitorText(t, w)}</span>{w.visitor === 'older' && <span className="lf-wl__narrow">{t('Visitors still see {what}', { what: visitorText(t, w) })}</span>}</td>
                    <td className="lf-wl__modelcell"><Model w={w} /></td>
                    <td className="lf-wl__last lf-caption">{lastText(t, w)}</td>
                    <td className="lf-sp__actions lf-wl__actions">
                      <span className="lf-wl__act">
                        {picking ? <LinkButton href={edit} size="sm" variant="secondary">{t('Upload')}</LinkButton>
                          : w.status === 'archived' ? <Button size="sm" variant="secondary" onClick={() => act(() => setProjectStatus(w.id, 'draft'))}>{t('Unarchive')}</Button>
                            : <LinkButton href={next.href} size="sm" variant="secondary">{t.ctx('Continue', 'work-list')}</LinkButton>}
                      </span>
                      <RowMenu label={t('More for {title}', { title: w.title })}>
                        <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/projects/${w.id}`)}>{t('Edit details')}</MenuItem>
                        <MenuItem icon={<Upload size={16} />} onClick={() => router.push(`/studio/projects/${w.id}/versions#upload`)}>{t('Model versions')}</MenuItem>
                        <MenuItem icon={<ExternalLink size={16} />} onClick={() => router.push(`/projects/${w.id}`)}>{t('View page')}</MenuItem>
                        <MenuSeparator />
                        {(w.status !== 'published' || w.changes > 0) && <MenuItem onClick={() => router.push(`/studio/projects/${w.id}/publish`)}>{w.changes ? t('Check and publish changes') : t.ctx('Publish', 'work-list')}</MenuItem>}
                        {w.status === 'published' && <MenuItem onClick={() => act(() => setProjectStatus(w.id, 'draft'))}>{t.ctx('Unpublish', 'work-list')}</MenuItem>}
                        {w.status !== 'archived' && <MenuItem onClick={() => act(() => setProjectStatus(w.id, 'archived'))}>{t('Archive')}</MenuItem>}
                        <MenuItem icon={<Trash2 size={16} />} onClick={async () => { if (await ask(await deleteAsk(w))) void act(() => deleteProject(w.id)); }}>{t('Delete')}</MenuItem>
                      </RowMenu>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </QueryTabs>
    </div>
  );
}
