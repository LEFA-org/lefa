import { Box, ExternalLink, Import, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLoaderData, useSearchParams } from 'react-router';
import { MenuItem, MenuSeparator } from 'ultima-ds';
import { deletePost } from '@/actions/studio';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { KIND_LABEL } from '@/components/PostCard';
import { agoText, QuerySearch, QuerySelect, QueryTabs, rowClick, RowMenu } from '@/components/studio/Bits';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EmptyState, Tag, useToast } from '@/ui';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/studio-posts';
import '@/styles/rd-studio.css';

export const clientLoader = apiClientLoader<typeof load>('studio-posts');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Posts');
const VIS: Record<string, string> = { public: 'Public', followers: 'Followers', private: 'Only me' };
const titleOf = (body: string) => body.split('\n')[0]!.trim();
const restOf = (body: string) => body.split('\n').slice(1).join(' ').trim(); // 휴대폰 카드의 둘째 줄

export default function StudioPosts() {
  const { list, counts, tab, q, type, project, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT(); const { toast } = useToast(); const ask = useConfirm(); const [sp] = useSearchParams();
  // 글을 쓰고 오면(?saved=…) 그 글 화면으로 가지 않고 여기서 토스트로 알린다 — 알린 뒤 주소는 깨끗하게
  const told = useRef(false); // 개발 모드(StrictMode)에서 두 번 돌아도 토스트는 한 번
  useEffect(() => {
    const saved = sp.get('saved'), deleted = sp.get('deleted'), post = sp.get('post');
    if ((!saved && !deleted) || told.current) return;
    told.current = true;
    if (deleted) toast({ title: t('Post deleted'), tone: 'success' });
    else toast({ title: saved === 'draft' ? t('Saved as a draft') : saved === 'updated' ? t('Post updated') : t('Post published'), tone: 'success',
      action: post && saved !== 'draft' ? { label: t('View post'), onClick: () => router.push(`/posts/${post}`) } : undefined });
    // 주소만 깨끗하게 — router.replace는 목록을 한 번 더 읽어 와서 느리고 깜빡인다
    window.history.replaceState(window.history.state, '', '/studio/posts');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-row lf-row--between lf-row--wrap lf-sp__head"><h1 className="lf-title">{t('Posts')}</h1><div className="lf-row lf-sp__headtools" style={{ gap: 8 }}><LinkButton href="/studio/import/new" variant="secondary" icon={<Import size={16} />}>{t('Import external posts')}</LinkButton><LinkButton href="/studio/posts/new" variant="primary" icon={<Plus size={16} />}>{t('New post')}</LinkButton></div></div>
      <QueryTabs name="status" value={tab} label={t('Post status')} tabs={[['all', t('All'), counts.all], ['published', t('Published'), counts.published], ['draft', t('Drafts'), counts.draft], ['private', t('Private'), counts.private]]}>
        <div className="lf-row lf-row--wrap lf-sp__tools lf-sp__tools--posts" style={{ gap: 12 }}>
          <QuerySearch value={q} placeholder={t('Search your posts')} />
          <QuerySelect name="type" value={type} label={t('Type')} options={[['', t('All types')], ['progress', t('Progress')], ['showcase', t('Showcase')], ['general', t('General')]]} />
          <QuerySelect name="project" value={project} label={t('Work')} options={[['', t('All works')], ...projects.map((p) => [p.id, p.title] as [string, string]), ['none', t('No work')]]} />
        </div>
        {list.length === 0 ? (counts.all === 0
          ? <EmptyState title={t('No posts yet')} description={t('Share progress, ask for feedback, or show the finished build.')} actions={<LinkButton href="/studio/posts/new" variant="primary">{t('New post')}</LinkButton>} />
          : <EmptyState title={t('No posts match')} description={t('Try another word or filter.')} actions={<LinkButton href="/studio/posts">{t('Clear filters')}</LinkButton>} />) : (
          <div className="lf-sp__tablewrap">
            <table className="lf-table lf-sp__table lf-sp__table--cards lf-sp__table--posts">
              <thead><tr><th>{t.ctx('Post', 'noun')}</th><th>{t('Type')}</th><th>{t('Work')}</th><th>3D</th><th>{t('Visibility')}</th><th>{t('Updated')}</th><th aria-label={t('Actions')} /></tr></thead>
              <tbody>{list.map((p) => {
                const kind = t(KIND_LABEL[p.kind as keyof typeof KIND_LABEL]);
                const vis = p.hidden ? t('Hidden') : p.visibility === 'draft' ? t('Draft') : VIS[p.visibility] ? t(VIS[p.visibility]!) : '';
                const linked = [p.project, p.revision ? `3D v${p.revision}` : null, p.pins ? t.plural(p.pins, 'pin') : null].filter(Boolean).join(' · ');
                return (
                <tr key={p.id} onClick={rowClick(() => router.push(`/studio/posts/${p.id}`))}>
                  <td className="lf-sp__main"><Link href={`/studio/posts/${p.id}`} className="lf-row lf-sp__link" style={{ gap: 12 }}><span className="lf-thumb lf-sp__thumb">{p.thumb && <img src={p.thumb} alt="" />}</span>
                    <span className="lf-sp__name"><span className="lf-sp__body">{titleOf(p.body) || <i className="lf-muted">{t('No text')}</i>}<span className="lf-sp__rest"> {restOf(p.body)}</span></span>
                      <span className="lf-sp__meta"><Tag color="neutral" dot={false}>{kind}</Tag><span className="lf-caption">{[vis, agoText(t, p.editedAt ?? p.createdAt)].filter(Boolean).join(' · ')}</span></span>
                      {linked && <span className="lf-caption lf-sp__meta2">{linked}</span>}</span></Link></td>
                  <td><Tag color="neutral">{kind}</Tag></td>
                  <td>{p.project ?? <span className="lf-caption">—</span>}</td>
                  <td>{p.revision ? <span className="lf-row" style={{ gap: 6 }}><Box size={14} />v{p.revision}{p.pins ? ` · ${t.plural(p.pins, 'pin')}` : ''}</span> : <span className="lf-caption">—</span>}</td>
                  <td>{p.hidden ? <Tag color="warning" dot>{t('Hidden')}</Tag> : p.visibility === 'draft' ? <Tag color="neutral" dot>{t('Draft')}</Tag> : VIS[p.visibility] && t(VIS[p.visibility]!)}</td>
                  <td className="lf-caption">{agoText(t, p.editedAt ?? p.createdAt)}</td>
                  <td className="lf-sp__actions">
                    <RowMenu label={t('More for this post')}>
                      <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/posts/${p.id}`)}>{t('Edit')}</MenuItem>
                      {p.visibility !== 'draft' && <MenuItem icon={<ExternalLink size={16} />} onClick={() => router.push(`/posts/${p.id}`)}>{t('View post')}</MenuItem>}
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 size={16} />} onClick={async () => { if (await ask({ title: t('Delete this post and its comments?'), confirmLabel: t('Delete') })) await deletePost(p.id); }}>{t('Delete')}</MenuItem>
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
