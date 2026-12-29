import { Box, ExternalLink, Globe, Import, Link2, Loader2, Lock, MoreHorizontal, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { useState } from 'react';
import { Button, Checkbox, DropdownMenu, IconButton, MenuItem, MenuSeparator } from 'ultima-ds';
import { deleteProject, setProjectStatus } from '@/actions/studio';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText, QuerySearch, QuerySelect, QueryTabs, rowClick, RowMenu, shortDate } from '@/components/studio/Bits';
import { PublishSelected } from '@/components/studio/PublishSelected';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, EmptyState, useToast } from '@/ui';
import { useConfirm } from '@/components/Confirm';
import { useDeleteWorkAsk } from '@/components/studio/delete-work';
import { WorkList } from '@/components/studio/WorkList';
import { useT, type T } from '@/lib/i18n';
import type { load } from '@api/loaders/studio-projects';
import '@/styles/rd-studio.css';

export const clientLoader = apiClientLoader<typeof load>('studio-projects');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Works');

type Data = Extract<Awaited<ReturnType<typeof load>>, { space: false }>;
type P = Data['list'][number];

/** 모델 칸: 'v4 converting' · 'v1 · 3D ready' · 'No model' */
function ModelCell({ p }: { p: P }) {
  const t = useT();
  const l = p.latest;
  if (!l) return <span className="lf-row lf-caption" style={{ gap: 6 }}><Box size={14} />{t('No model')}</span>;
  if (l.status === 'uploaded' || l.status === 'converting') return <span className="lf-row lf-sp__converting" style={{ gap: 6 }}><Loader2 size={14} className="lf-spin" />{t('v{v} converting', { v: l.number })}</span>;
  if (l.status === 'failed') return <span className="lf-row lf-danger-text" style={{ gap: 6 }}><Box size={14} />{t('v{v} failed', { v: l.number })}{p.current ? <span className="lf-caption"> · {t('v{v} live', { v: p.current })}</span> : null}</span>;
  return <span className="lf-row" style={{ gap: 6 }}><Box size={14} />{t('v{v} · 3D ready', { v: p.current ?? l.number })}</span>;
}

/** 누가 보는지 (D1 · S02): 공개 · 링크 공개 · 아직 공개 안 함 · 비공개 · 보관 */
const visibilityOf = (p: P) => p.status === 'published' ? (p.visibility === 'unlisted' ? [Link2, 'Link-only', false] as const : [Globe, 'Public', false] as const)
  : p.status === 'draft' ? [Lock, 'Not published', true] as const : p.status === 'archived' ? [Lock, 'Hidden', true] as const : [Lock, 'Private', false] as const;
function VisibilityCell({ p }: { p: P }) {
  const t = useT();
  const [I, l, quiet] = visibilityOf(p);
  return <span className={`lf-row${quiet ? ' lf-caption' : ''}`} style={{ gap: 6 }}><I size={14} aria-hidden />{t(l)}</span>;
}

/** 휴대폰 카드의 셋째 줄에 쓰는 모델 상태. 모델이 없으면 쓰지 않는다 */
function modelText(t: T, p: P) {
  const l = p.latest;
  if (!l) return null;
  if (l.status === 'uploaded' || l.status === 'converting') return t('v{v} converting', { v: l.number });
  if (l.status === 'failed') return t('v{v} failed', { v: l.number });
  return `3D v${p.current ?? l.number}`;
}

const recent = (t: T, iso: string) => { const d = (Date.now() - new Date(iso).getTime()) / 86400_000; return d < 1 ? agoText(t, iso) : d < 2 ? t('Yesterday') : shortDate(t, iso); };

// 창작자 공간(CREATOR_SPACE_ENABLED)이 켜지면 S01 목록, 꺼져 있으면 지금까지의 화면
export default function StudioProjects() {
  const data = useLoaderData<typeof clientLoader>();
  return data.space ? <WorkList data={data} /> : <Classic data={data} />;
}

function Classic({ data: { list, counts, tab, sort, q } }: { data: Data }) {
  const picking = useSearchParams().get('pick') === 'upload';
  const router = useRouter(); const { toast } = useToast(); const t = useT(); const ask = useConfirm(); const deleteAsk = useDeleteWorkAsk();
  // 고른 프로젝트 (일괄 공개) — 목록이 바뀌어도(다른 탭 · 검색) 보이는 것만 센다
  const [sel, setSel] = useState<Set<string>>(new Set());
  const picked = list.filter((p) => sel.has(p.id)); const toPublish = picked.filter((p) => p.status !== 'published');
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const busy = list.some((p) => p.latest && (p.latest.status === 'uploaded' || p.latest.status === 'converting'));
  const act = async (fn: () => Promise<{ error?: string; message?: string } | undefined | void>) => { const r = await fn(); if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); };
  return (
    <div className="lf-stack lf-sp" style={{ gap: 20 }} data-picked={picked.length > 0 || undefined}>
      <RefreshWhile active={busy} ms={3000} />
      <div className="lf-row lf-row--between lf-row--wrap lf-sp__head"><h1 className="lf-title">{t('Works')}</h1>
        {/* E2: 모델 버전 올리기는 Create 메뉴에서 여기로 (작품을 고르는 ?pick=upload는 그대로). 휴대폰에서는 ⋯ 안에 둔다 */}
        <div className="lf-row lf-row--wrap lf-sp__headtools">
          <span className="lf-sp__upload"><LinkButton href="/studio/projects?pick=upload" icon={<Upload size={16} />}>{t('Upload model version')}</LinkButton></span>
          <LinkButton href="/studio/import/new" icon={<Import size={16} />}>{t('Import')}</LinkButton>
          <LinkButton href="/studio/projects/new" variant="primary" icon={<Plus size={16} />}>{t('New work')}</LinkButton>
          <span className="lf-sp__headmore"><DropdownMenu aria-label={t('More actions')} width={220} trigger={<IconButton variant="secondary" icon={<MoreHorizontal size={16} />} aria-label={t('More actions')} />}>
            <MenuItem icon={<Upload size={16} />} onClick={() => router.push('/studio/projects?pick=upload')}>{t('Upload model version')}</MenuItem>
          </DropdownMenu></span>
        </div></div>
      {picking && <Alert tone="info" title={t('Pick a work to upload a new model version')} />}
      <QueryTabs name="status" value={tab} label={t('Work status')} tabs={[['all', t('All'), counts.all], ['draft', t('Draft'), counts.draft], ['published', t('Published'), counts.published], ...(counts.private || tab === 'private' ? [['private', t('Private'), counts.private] as [string, string, number]] : []), ['archived', t('Archived'), counts.archived]]}>
        <div className="lf-row lf-row--between lf-row--wrap lf-sp__tools" style={{ gap: 12 }}>
          <QuerySearch value={q} placeholder={t('Search your works')} />
          <QuerySelect name="sort" value={sort === 'edited' ? '' : sort} label={t('Sort')} options={[['', t('Last edited')], ['title', t.ctx('Title', 'sort')], ['feedback', t('Most feedback')]]} />
        </div>
        {picked.length > 0 && (
          <div className="lf-sp__bulk" role="region" aria-label={t('Selected works')}>
            <b>{t('{n} selected', { n: picked.length })}</b>
            <PublishSelected list={toPublish} onDone={(failed) => setSel(new Set(failed))} />
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>{t('Clear selection')}</Button>
          </div>
        )}
        {list.length === 0 ? (counts.all === 0
          ? <EmptyState title={t('No works yet')} description={t('A work holds your photos, the 3D model and its versions, and the feedback people leave on it.')} actions={<LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton>} />
          : <EmptyState title={t('No works match')} description={t('Try another word or status.')} actions={<LinkButton href="/studio/projects">{t('Clear filters')}</LinkButton>} />) : (
          <div className="lf-sp__tablewrap">
            <table className="lf-table lf-sp__table lf-sp__table--cards">
              <thead><tr><th className="lf-sp__check"><Checkbox aria-label={t('Select all')} checked={picked.length === list.length} indeterminate={picked.length > 0 && picked.length < list.length} onChange={(e) => setSel(e.currentTarget.checked ? new Set(list.map((p) => p.id)) : new Set())} /><span className="lf-sp__allcount" aria-hidden>{picked.length ? t('{n} selected', { n: picked.length }) : t('Select all')}</span></th><th>{t('Work')}</th><th>{t('Status')}</th><th>{t('Visibility')}</th><th>{t('Links')}</th><th>{t('Model')}</th><th>{t('Updated')}</th><th aria-label={t('Actions')} /></tr></thead>
              <tbody>{list.map((p) => {
                const edit = picking ? `/studio/projects/${p.id}/versions#upload` : `/studio/projects/${p.id}`;
                const category = p.category ? t(p.category) : p.kind === 'buildable' ? t('Buildable') : t('Showcase');
                return (
                  <tr key={p.id} data-selected={sel.has(p.id) || undefined} onClick={rowClick(() => router.push(edit))}>
                    <td className="lf-sp__check"><Checkbox aria-label={t('Select {title}', { title: p.title })} checked={sel.has(p.id)} onChange={(e) => toggle(p.id, e.currentTarget.checked)} /></td>
                    <td className="lf-sp__main"><Link href={edit} className="lf-row lf-sp__link" style={{ gap: 12 }}><span className="lf-thumb lf-sp__thumb">{p.cover && <img src={p.cover} alt="" />}</span><span className="lf-sp__name"><b className="lf-clamp1" style={{ fontWeight: 500 }}>{p.title}</b><span className="lf-caption lf-sp__wide">{category}</span>
                      {/* 휴대폰 카드: 표의 다른 칸 대신 이 두 줄 */}
                      <span className="lf-sp__meta"><StatusTag status={p.status} /><span className="lf-caption">{t(visibilityOf(p)[1])} · {recent(t, p.updatedAt)}</span></span>
                      <span className="lf-caption lf-sp__meta2">{[category, p.links ? t.plural(p.links, 'link') : null, modelText(t, p)].filter(Boolean).join(' · ')}</span></span></Link></td>
                    <td><StatusTag status={p.status} /></td>
                    <td><VisibilityCell p={p} /></td>
                    <td className="lf-sp__links">{p.links ? t.plural(p.links, 'link') : <span className="lf-caption">—</span>}</td>
                    <td><ModelCell p={p} /></td>
                    <td className="lf-caption">{recent(t, p.updatedAt)}</td>
                    <td className="lf-sp__actions">
                      {picking && <LinkButton href={edit} size="sm" variant="secondary">{t('Upload')}</LinkButton>}
                      <RowMenu label={t('More for {title}', { title: p.title })}>
                        <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/projects/${p.id}`)}>{t('Edit details')}</MenuItem>
                        <MenuItem icon={<Upload size={16} />} onClick={() => router.push(`/studio/projects/${p.id}/versions#upload`)}>{t('Model versions')}</MenuItem>
                        <MenuItem icon={<ExternalLink size={16} />} onClick={() => router.push(`/projects/${p.id}`)}>{t('View page')}</MenuItem>
                        <MenuSeparator />
                        {p.status === 'published'
                          ? <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'draft'))}>{t('Unpublish')}</MenuItem>
                          : <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'published'))}>{t('Publish')}</MenuItem>}
                        {p.status !== 'archived' && <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'archived'))}>{t('Archive')}</MenuItem>}
                        <MenuItem icon={<Trash2 size={16} />} onClick={async () => { if (await ask(await deleteAsk(p))) void act(() => deleteProject(p.id)); }}>{t('Delete')}</MenuItem>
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
