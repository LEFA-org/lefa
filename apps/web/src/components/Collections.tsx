import { ArrowUpDown, Bookmark, FolderPlus, GripVertical, Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button, Checkbox, Dialog, Field, IconButton, Input, Popover, SegmentedControl, Tag, Textarea, useToast } from 'ultima-ds';
import { createCollection, projectCollections, reorderCollections, setProjectCollections, updateCollection } from '@/actions/collections';
import Link from '@/components/Link';
import { useLoginPrompt } from '@/components/LoginPrompt';
import { useSortable } from '@/components/studio/Portfolio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import type { CollectionSummary } from '@api/lib/collections';

// 컬렉션 (Figma COL01–03, 03-10): 줄 · 새 컬렉션 · 프로젝트를 담는 팝오버

/** 새 컬렉션 버튼은 한 곳에만: 컬렉션이 있으면 제목 줄, 없으면 그 아래 낮은 단추. 둘이 같이 보이지 않는다 */
export function CollectionsStrip({ list, mine }: { list: CollectionSummary[]; mine: boolean }) {
  const [creating, setCreating] = useState(false); const t = useT();
  if (!list.length && !mine) return null;
  return (
    <section className="lf-stack lf-colstrip" style={{ gap: 12 }} aria-label={t('Collections')}>
      <div className="lf-row lf-row--between"><h2 className="lf-h2">{t('Collections')}</h2>{mine && list.length > 0 && <span className="lf-row" style={{ gap: 4 }}>{list.length > 1 && <CollectionsReorder list={list} />}<Button variant="ghost" size="sm" leadingIcon={<Plus size={14} />} onClick={() => setCreating(true)}>{t('New collection')}</Button></span>}</div>
      {list.length > 0 && <div className="lf-colstrip__row">
        {list.map((c) => {
          const tag = mine && <Tag color={c.visibility === 'public' ? 'info' : 'neutral'}>{c.visibility === 'public' ? t('Public') : t('Private')}</Tag>;
          // 담은 것이 없으면 회색 칸 셋 대신 낮은 표지
          return c.count === 0 ? (
            <Link key={c.id} href={`/collections/${c.id}`} className="lf-colcard lf-colcard--empty">
              <span className="lf-colcard__none"><Bookmark size={20} aria-hidden /><span>{t('No works in it yet')}</span></span>
              <span className="lf-colcard__foot"><b className="lf-clamp1">{c.name}</b>{tag}<span className="lf-caption">{t.plural(c.count, 'work')}</span></span>
            </Link>
          ) : (
            <Link key={c.id} href={`/collections/${c.id}`} className="lf-colcard">
              <span className="lf-colcard__mosaic">{[0, 1, 2].map((i) => c.covers[i] ? <img key={i} src={c.covers[i]} alt="" /> : <span key={i} />)}</span>
              <span className="lf-row lf-row--between" style={{ gap: 8 }}><span className="lf-stack" style={{ gap: 0 }}><b>{c.name}</b><span className="lf-caption">{t.plural(c.count, 'work')}</span></span>
                {tag}</span>
            </Link>
          );
        })}
      </div>}
      {mine && !list.length && <Button variant="secondary" className="lf-colstrip__new" leadingIcon={<Plus size={16} />} onClick={() => setCreating(true)}>{t('New collection')}</Button>}
      <CollectionDialog open={creating} onOpenChange={setCreating} />
    </section>
  );
}

/** 컬렉션 순서 (프로필에 보이는 순서). 끌거나 화살표 키로 옮기고 "Save order"로 저장한다 */
export function CollectionsReorder({ list }: { list: CollectionSummary[] }) {
  const [open, setOpen] = useState(false); const [order, setOrder] = useState(list);
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const s = useSortable('collections', order, setOrder);
  const save = () => start(async () => {
    const r = await reorderCollections(order.map((c) => c.id));
    if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    setOpen(false); toast({ title: t('Collection order saved'), tone: 'success' }); router.refresh();
  });
  return (
    <>
      <Button variant="ghost" size="sm" leadingIcon={<ArrowUpDown size={14} />} onClick={() => { setOrder(list); setOpen(true); }}>{t('Reorder')}</Button>
      <Dialog open={open} onOpenChange={setOpen} size="md" title={t('Reorder collections')}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} onClick={save}>{t('Save order')}</Button></>}>
        <div className="lf-stack" style={{ gap: 12 }}>
          <p className="lf-caption">{t('Public collections show on your profile in this order.')}</p>
          <ol className="lf-pf-rows" aria-label={t('Collections in order')}>
            {order.map((c, i) => (
              <li key={c.id} {...s.row(i)} className="lf-pf-row" aria-label={c.name}>
                <button {...s.grip(i, t('Move {title}', { title: c.name }))}><GripVertical size={16} aria-hidden /></button>
                <span className="lf-grow lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1 lf-pf-name">{c.name}</b><span className="lf-caption">{t.plural(c.count, 'work')}</span></span>
                <Tag color={c.visibility === 'public' ? 'info' : 'neutral'}>{c.visibility === 'public' ? t('Public') : t('Private')}</Tag>
              </li>
            ))}
          </ol>
        </div>
      </Dialog>
    </>
  );
}

/** 새 컬렉션 · 고치기 */
export function CollectionDialog({ open, onOpenChange, edit }: { open: boolean; onOpenChange: (o: boolean) => void; edit?: { id: string; name: string; description: string; visibility: 'private' | 'public' } }) {
  const [name, setName] = useState(edit?.name ?? ''); const [desc, setDesc] = useState(edit?.description ?? ''); const [vis, setVis] = useState<'private' | 'public'>(edit?.visibility ?? 'private');
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const save = () => start(async () => {
    const r = edit ? await updateCollection(edit.id, { name, description: desc, visibility: vis }) : await createCollection({ name, description: desc, visibility: vis });
    if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    onOpenChange(false); if (!edit) { setName(''); setDesc(''); } router.refresh();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" title={edit ? t('Edit collection') : t('New collection')}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button><Button variant="primary" disabled={!name.trim()} loading={pending} onClick={save}>{edit ? t('Save') : t('Create')}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        <Field label={t('Name')}><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('Castles to build')} /></Field>
        <Field label={t('Description')} optional><Textarea rows={2} maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Field label={t('Who can see it')} helper={vis === 'public' ? t('Shown on your profile. Only works others can see appear in it.') : t('Only you.')}>
          <SegmentedControl aria-label={t('Who can see it')} size="sm" value={vis} onValueChange={(v) => setVis(v as 'private' | 'public')} options={[{ value: 'private', label: t('Private') }, { value: 'public', label: t('Public') }]} />
        </Field>
      </div>
    </Dialog>
  );
}

/** 프로젝트를 내 컬렉션에 담는 팝오버 (COL02). 담으면 저장도 된다 */
export function AddToCollection({ projectId }: { projectId: string }) {
  const [list, setList] = useState<CollectionSummary[] | null>(null);
  const [name, setName] = useState(''); const [pending, start] = useTransition();
  const prompt = useLoginPrompt(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const load = (open: boolean) => { if (!open) return; start(async () => { const r = await projectCollections(projectId); if ('needLogin' in r) { prompt('save this to a collection'); return; } setList(r.list); }); };
  const toggle = (id: string, on: boolean) => start(async () => {
    const ids = (list ?? []).filter((c) => (c.id === id ? on : c.has)).map((c) => c.id);
    setList((l) => l && l.map((c) => (c.id === id ? { ...c, has: on } : c)));
    const r = await setProjectCollections(projectId, ids); if (r?.error) toast({ title: t(r.error), tone: 'danger' }); else router.refresh();
  });
  const add = () => start(async () => {
    const r = await createCollection({ name }, projectId); if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    setName(''); const again = await projectCollections(projectId); if (!('needLogin' in again)) setList(again.list); router.refresh();
  });
  return (
    <Popover aria-label={t('Add to a collection')} width={300} onOpenChange={load} trigger={<IconButton variant="ghost" size="sm" aria-label={t('Add to a collection')} icon={<FolderPlus size={16} />} />}>
      <div className="lf-stack" style={{ gap: 12 }}>
        <b className="lf-colpop__title">{t('Add to a collection')}</b>
        {list === null ? <span className="lf-caption">{t('Loading…')}</span> : list.length ? list.map((c) => <Checkbox key={c.id} label={c.name} checked={!!c.has} onChange={(e) => toggle(c.id, e.currentTarget.checked)} />) : <span className="lf-caption">{t('No collections yet.')}</span>}
        <div className="lf-row" style={{ gap: 8 }}><Input size="sm" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('New collection name')} aria-label={t('New collection name')} /><Button size="sm" variant="secondary" disabled={!name.trim()} loading={pending} onClick={add}>{t('Add')}</Button></div>
        <span className="lf-caption">{t('Adding saves it. Unsaving takes it out of every collection.')}</span>
      </div>
    </Popover>
  );
}
