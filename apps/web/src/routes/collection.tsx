import { Pencil, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { deleteCollection } from '@/actions/collections';
import { CollectionDialog } from '@/components/Collections';
import { Crumbs } from '@/components/commerce/Bits';
import { ProjectCard } from '@/components/ProjectCard';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { Alert, Button, EmptyState, Tag, useToast } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/collection';

export const loader = apiLoader<typeof load>('collection');
export const meta = ({ data }: { data?: { c: { name: string } } }) => title(data?.c.name ?? 'Collection');

// 컬렉션 하나 (Figma COL03, 03-10): 비공개면 주인만. 지워도 저장은 남는다
export default function CollectionPage() {
  const { c } = useLoaderData<typeof loader>();
  const [editing, setEditing] = useState(false); const { toast } = useToast();
  const remove = async () => {
    if (!window.confirm('Delete this collection? The projects stay in Saved.')) return;
    const r = await deleteCollection(c.id); if (r?.error) toast({ title: r.error, tone: 'danger' }); else location.assign('/library');
  };
  const share = async () => { await navigator.clipboard.writeText(location.href); toast({ title: 'Link copied', tone: 'success' }); };
  return (
    <main className="lf-page">
      <Crumbs items={c.mine ? [['Library', '/library'], ['Projects', '/library'], [c.name]] : [[c.owner.displayName, c.owner.handle ? `/@${c.owner.handle}` : undefined], ['Collections'], [c.name]]} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16, alignItems: 'flex-end', margin: '16px 0 24px' }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <div className="lf-row" style={{ gap: 10, alignItems: 'center' }}><h1 className="lf-title">{c.name}</h1>{c.mine && <Tag color={c.visibility === 'public' ? 'info' : 'neutral'}>{c.visibility === 'public' ? 'Public' : 'Private'}</Tag>}</div>
          {c.description && <p className="lf-caption" style={{ fontSize: 14 }}>{c.description}</p>}
          <p className="lf-caption">{plural(c.items.length, 'project')} · {c.mine ? `by you${c.visibility === 'public' ? ' · shown on your profile' : ''}` : `by ${c.owner.displayName}`}</p>
        </div>
        <div className="lf-row" style={{ gap: 8 }}>
          {c.visibility === 'public' && <Button variant="ghost" size="sm" leadingIcon={<Share2 size={14} />} onClick={share}>Share</Button>}
          {c.mine && <Button variant="secondary" size="sm" leadingIcon={<Pencil size={14} />} onClick={() => setEditing(true)}>Edit</Button>}
          {c.mine && <Button variant="ghost" size="sm" leadingIcon={<Trash2 size={14} />} onClick={remove}>Delete</Button>}
        </div>
      </div>
      {c.items.length ? <div className="lf-grid">{c.items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        : <EmptyState title="Nothing here yet" description={c.mine ? 'Use “Add to a collection” on a project to put it here.' : undefined} />}
      {c.mine && c.visibility === 'public' && <div style={{ marginTop: 24 }}><Alert tone="info" title="Public collections show on your profile">Only projects others can see appear there. Deleting this collection doesn’t unsave anything — the projects stay in Saved.</Alert></div>}
      {c.mine && <CollectionDialog open={editing} onOpenChange={setEditing} edit={{ id: c.id, name: c.name, description: c.description, visibility: c.visibility }} />}
    </main>
  );
}
