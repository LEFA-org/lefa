import { AlertTriangle, Box, Check, ChevronRight, Filter, Link2, MapPin, MoreHorizontal, RotateCcw } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Checkbox, Dialog, DropdownMenu, IconButton, MenuItem, Textarea, useToast } from 'ultima-ds';
import { bulkAnnotationStatus, setAnnotationStatus, type BulkResult } from '@/actions/annotations';
import { addComment, deleteComment } from '@/actions/comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { QuerySelect } from '@/components/studio/Bits';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { EmptyState, Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/studio-feedback';
import '@/styles/rd-pages.css';

export const clientLoader = apiClientLoader<typeof load>('studio-feedback');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Feedback');
const REASON: Record<string, string> = { removed: 'part removed', replaced: 'part replaced', moved: 'part moved', recolored: 'part recoloured', no_stable_id: 'part not matched' };
// 해결하면 사라지는 대신 '답했어요'로 남는다: 처음 보는 탭은 전부 (답한 것도 그대로 보인다), 답하면(스레드에 댓글을 달아도) 저절로 답한 것이 된다
const STATUS: [('all' | 'open' | 'needs_review' | 'resolved'), string][] = [['all', 'All'], ['open', 'Needs reply'], ['needs_review', 'Needs review'], ['resolved', 'Answered']];

type Item = Awaited<ReturnType<typeof load>>['items'][number];
const where = (f: Item) => (f.targetKind === 'post' ? `/posts/${f.targetId}?mode=3d&pin=${f.number}` : `/projects/${f.projectId}?tab=3d&pin=${f.number}`);

export default function FeedbackPage() {
  const { status, filters, items, counts, projects, posts, versions, selected, replies, viewerId } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const path = usePathname(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const go = (patch: Record<string, string | null>) => { const q = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k); } router.replace(`${path}?${q}`, { scroll: false }); };
  const [reply, setReply] = useState(''); const [pending, start] = useTransition();
  const [filtering, setFiltering] = useState(false); // 휴대폰: 선택 상자 다섯 개는 "필터" 시트 안
  const active = [filters.project, filters.post, filters.v, filters.who, filters.days].filter(Boolean).length;
  // [주소 이름, 값, 이름, 시트의 이름표, 선택지]
  const selects: [string, string, string, string, [string, string][]][] = [
    ['project', filters.project, t('Work'), t('Work'), [['', t('All works')], ...projects.map((p) => [p.id, p.title] as [string, string])]],
    ['post', filters.post, t('Where'), t('Posts'), [['', t('All posts')], ['project', t('Work 3D tab only')], ...posts.map((p) => [p.id, p.title] as [string, string])]],
    ['v', filters.v, t('Version'), t('Version'), [['', t('All versions')], ...versions.map((v) => [String(v), `v${v}`] as [string, string])]],
    ['who', filters.who, t('Who'), t('Who'), [['', t('Anyone')], ['others', t('Others')], ['me', t('Me')]]],
    ['days', filters.days, t('When'), t('When'), [['', t('Any time')], ['7', t('Last {n} days', { n: 7 })], ['30', t('Last {n} days', { n: 30 })], ['90', t('Last {n} days', { n: 90 })]]],
  ];
  // 일괄 처리 (04-09, Figma S04 bulk): 고른 핀을 해결 · 다시 열기. 확인 대화상자 → 부분 실패는 까닭과 함께
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<'open' | 'resolved' | null>(null);
  const [result, setResult] = useState<(BulkResult & { status: 'open' | 'resolved' }) | null>(null);
  const toggle = (id: string, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const pickedItems = items.filter((f) => picked.has(f.commentId));
  const runBulk = (s: 'open' | 'resolved') => start(async () => {
    const r = await bulkAnnotationStatus([...picked], s);
    setConfirm(null); setResult({ ...r, status: s }); setPicked(new Set(r.failed.map((f) => f.commentId))); router.refresh();
  });
  const send = () => selected && reply.trim() && start(async () => {
    const r = await addComment(selected.targetKind, selected.targetId, reply, selected.commentId);
    if (!r.ok) toast({ title: r.error ?? t('Could not reply'), tone: 'danger' }); else { setReply(''); router.refresh(); }
  });
  const resolve = (s: 'open' | 'resolved') => selected && start(async () => {
    const r = await setAnnotationStatus(selected.commentId, s);
    if (!r.ok) toast({ title: r.error ?? t('Could not update'), tone: 'danger' }); else toast({ title: s === 'resolved' ? t('Marked as answered') : t('Reopened'), tone: 'success' });
    router.refresh();
  });
  return (
    <div className="lf-stack lf-sf" style={{ gap: 16 }}>
      <div>
        <div className="lf-row lf-row--between" style={{ alignItems: 'center' }}>
          <h1 className="lf-title">{t('Feedback')}</h1>
          <Button className="lf-rd-phone lf-rd-filterbtn" variant="secondary" leadingIcon={<Filter size={16} />} aria-haspopup="dialog" onClick={() => setFiltering(true)}>{active ? t('Filters · {n}', { n: active }) : t('Filters')}</Button>
        </div>
        <span className="lf-caption">{t('3D comments on all your works and posts')}</span>
      </div>
      <div className="lf-row lf-row--wrap lf-rd-chips" role="tablist" aria-label={t('Status')} style={{ gap: 8 }}>
        {STATUS.map(([s, l]) => (
          <button key={s} type="button" role="tab" aria-selected={status === s} className="lf-sf__status" data-status={s} onClick={() => go({ status: s === 'all' ? null : s, c: null })}>
            <span className="lf-sf__dot" />{t.ctx(l, 'status')}<b>{counts[s]}</b>
          </button>
        ))}
      </div>
      <div className="lf-row lf-row--wrap lf-rd-desk" style={{ gap: 8 }}>
        {selects.map(([name, value, label, , options]) => <QuerySelect key={name} name={name} value={value} label={label} options={options} />)}
      </div>
      <Dialog open={filtering} onOpenChange={setFiltering} size="md" className="lf-rd-sheet" title={t('Filters')} closeLabel={t('Close')}
        footer={<Button variant="primary" fullWidth onClick={() => setFiltering(false)}>{t('Done')}</Button>}>
        <div className="lf-rd-sheet__rows">
          {selects.map(([name, value, , label, options]) => <div key={name} className="lf-rd-sheet__row"><span aria-hidden>{label}</span><QuerySelect name={name} value={value} label={label} options={options} /></div>)}
        </div>
      </Dialog>
      {/* 일괄 처리 결과는 목록이 비어도 (모두 해결 · 다시 열어 이 탭에서 빠져도) 보인다 */}
      {result && (result.failed.length
        ? <Alert tone="warning" title={t(result.status === 'resolved' ? 'Marked {n} of {total} as answered' : 'Reopened {n} of {total}', { n: result.done, total: result.done + result.failed.length })}>
            {result.failed.map((f) => `${f.number ? `#${f.number}` : t('One')}: ${f.error}`).join(' ')} {t('The others are done; the ones left are still selected.')}
          </Alert>
        : <Alert tone="success" title={t(result.status === 'resolved' ? 'Marked {n} as answered' : 'Reopened {n}', { n: result.done })} />)}
      {items.length === 0 ? <EmptyState icon={<MapPin size={20} />} title={t('No feedback here')} description={t('When someone pins a comment to a part of your model, it shows up here.')} /> : (
        <div className="lf-sf__split">
          <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
          {picked.size > 0 && (
            <div className="lf-panel lf-sf__bulk" role="region" aria-label={t('Selected comments')}>
              <b>{t('{n} selected', { n: picked.size })}</b>
              <span className="lf-grow" />
              <Button size="sm" variant="ghost" leadingIcon={<Check size={14} />} onClick={() => setConfirm('resolved')}>{t('Mark as answered')}</Button>
              <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} onClick={() => setConfirm('open')}>{t('Reopen')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>{t('Clear')}</Button>
            </div>
          )}
          <ul className="lf-panel lf-sf__list" aria-label={t('Feedback')}>
            {items.map((f) => (
              <li key={f.commentId} className="lf-sf__li">
                <label className="lf-sf__pick"><Checkbox aria-label={t('Select #{n}', { n: f.number })} checked={picked.has(f.commentId)} onChange={(e) => toggle(f.commentId, e.currentTarget.checked)} /></label>
                <button type="button" className="lf-sf__item" aria-current={selected?.commentId === f.commentId || undefined} onClick={() => go({ c: f.commentId })}>
                  <span className="lf-pin lf-pin--static" data-status={f.status}>{f.number}</span>
                  <span className="lf-grow lf-stack" style={{ gap: 3, minWidth: 0 }}>
                    <span className="lf-caption lf-row" style={{ gap: 4, minWidth: 0 }}><span className="lf-clamp1" style={{ flex: '0 1 auto', minWidth: 0, maxWidth: '55%' }} title={f.projectTitle}>{f.projectTitle}</span><ChevronRight size={12} style={{ flex: 'none' }} /><b className="lf-clamp1" style={{ minWidth: 0 }} title={f.partName ?? undefined}>{f.partName ?? t('Spot on the model')}</b></span>
                    <span className="lf-clamp2" style={{ fontSize: 14 }}>{f.body}</span>
                    <span className="lf-caption lf-row lf-row--wrap" style={{ gap: 6 }}>{f.author.displayName} · {t.ago(f.createdAt)} · {t.plural(f.replies, 'reply', 'replies')}
                      {f.status === 'needs_review' ? <Tag color="warning" dot>v{f.revision} · {t(REASON[f.rebase?.reason ?? ''] ?? 'needs a check')}</Tag> : <Tag color="neutral">v{f.revision}</Tag>}{f.targetKind === 'post' && <Tag color="neutral">{t('On a post')}</Tag>}{f.status === 'resolved' && <Tag color="success" dot>{t.ctx('Answered', 'status')}</Tag>}</span>
                  </span>
                  <span className="lf-sf__go">{f.status === 'needs_review' ? <><AlertTriangle size={14} />{t('Check location')}</> : <><Box size={14} />{t('View in 3D')}</>}</span>
                </button>
              </li>
            ))}
          </ul>
          </div>
          {selected && (
            <aside className="lf-panel lf-sf__thread" aria-label={t('Thread')}>
              <div className="lf-row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <span className="lf-pin lf-pin--static" data-status={selected.status}>{selected.number}</span>
                <div className="lf-grow" style={{ minWidth: 0 }}><b style={{ fontWeight: 500 }}>{selected.partName?.split(' · ')[0] ?? t('Spot on the model')}</b><div className="lf-caption">{selected.projectTitle}{selected.partName ? ` · ${selected.partName}` : ''} · v{selected.revision}</div></div>
                <IconButton size="sm" variant="ghost" icon={<Link2 size={16} />} aria-label={t('Copy link')} onClick={() => { void navigator.clipboard?.writeText(location.origin + where(selected)); toast({ title: t('Link copied'), tone: 'success' }); }} />
                <DropdownMenu aria-label={t('More')} width={200} trigger={<IconButton size="sm" variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More')} />}>
                  <MenuItem onClick={() => router.push(selected.targetKind === 'post' ? `/posts/${selected.targetId}` : `/projects/${selected.projectId}`)}>{selected.targetKind === 'post' ? t('Open post') : t('Open work')}</MenuItem>
                  <MenuItem onClick={() => router.push(`/studio/projects/${selected.projectId}/versions`)}>{t('Model versions')}</MenuItem>
                </DropdownMenu>
              </div>
              <LinkButton href={where(selected)} size="sm" full icon={<MapPin size={14} />}>{selected.status === 'needs_review' ? t('Check location in 3D') : t('View location in 3D')}</LinkButton>
              {selected.status === 'needs_review' && <p className="lf-caption lf-warning-text">{t('The model changed here in a newer version ({reason}). Check whether the comment still applies.', { reason: t(REASON[selected.rebase?.reason ?? ''] ?? 'changed') })}</p>}
              <div className="lf-sf__msgs">
                <div className="lf-sf__msg"><CreatorAvatar c={selected.author} size="xs" /><div><div className="lf-row" style={{ gap: 6 }}><b className="lf-clamp1" style={{ minWidth: 0 }}>{selected.author.displayName}</b><span className="lf-caption" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{t.ago(selected.createdAt)}</span></div><p>{selected.body}</p></div></div>
                {replies.map((r) => (
                  <div key={r.id} className="lf-sf__msg lf-sf__msg--reply"><CreatorAvatar c={r.author} size="xs" /><div className="lf-grow">
                    <div className="lf-row" style={{ gap: 6 }}><b className="lf-clamp1" style={{ minWidth: 0 }}>{r.author.displayName}</b>{r.author.id === viewerId && <Tag color="neutral">{t('You')}</Tag>}<span className="lf-caption" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{t.ago(r.createdAt)}</span></div>
                    <p>{r.body}</p>
                    {r.mine && <button type="button" className="lf-sf__mini" onClick={() => start(async () => { await deleteComment(r.id); router.refresh(); })}>{t('Delete')}</button>}
                  </div></div>
                ))}
              </div>
              <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder={t('Reply…')} aria-label={t('Reply')} maxLength={4000} />
              <div className="lf-row lf-row--between">
                {selected.status === 'resolved' ? <Tag color="success" dot>{t.ctx('Answered', 'status')}</Tag> : selected.status === 'needs_review' ? <Tag color="warning" dot>{t('Needs review')}</Tag> : <Tag color="info" dot>{t.ctx('Open', 'status')}</Tag>}
                <div className="lf-row">
                  <Button size="sm" variant="secondary" loading={pending} disabled={!reply.trim()} onClick={send}>{t('Reply')}</Button>
                  {selected.status === 'resolved'
                    ? <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} onClick={() => resolve('open')}>{t('Reopen')}</Button>
                    : <Button size="sm" variant="primary" leadingIcon={<Check size={14} />} onClick={() => resolve('resolved')}>{t('Mark as answered')}</Button>}
                </div>
              </div>
              <p className="lf-caption">{t('Only work managers can mark a comment as answered. Replying to it does that for you. Authors can edit or delete their own comments.')}</p>
            </aside>
          )}
        </div>
      )}
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} size="md" title={t(confirm === 'resolved' ? 'Mark {comments} as answered?' : 'Reopen {comments}?', { comments: t.plural(pickedItems.length, 'comment') })}
        description={confirm === 'resolved' ? t('Their authors are told. You can reopen any of them later.') : t('They show as open again.')}
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} onClick={() => confirm && runBulk(confirm)}>{t(confirm === 'resolved' ? 'Mark {n} as answered' : 'Reopen {n}', { n: pickedItems.length })}</Button></>}>
        <ul className="lf-sf__confirm">{pickedItems.slice(0, 8).map((f) => <li key={f.commentId} className="lf-caption">#{f.number} {f.body}</li>)}{pickedItems.length > 8 && <li className="lf-caption">{t('and {n} more', { n: pickedItems.length - 8 })}</li>}</ul>
      </Dialog>
    </div>
  );
}
