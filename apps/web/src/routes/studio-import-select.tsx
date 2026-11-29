import { Check, Images, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { saveSelection } from '@/actions/imports';
import { SelectionBar, StepHead, captionTitle, day, plural } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Avatar, Button, Chip, EmptyState, NativeSelect, SearchInput, Tag } from '@/ui';
import { isLego } from '@api/lib/import/group';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Select');

type Quick = 'all' | 'selected' | 'dup' | 'failed';

// IMP-06 가져올 게시물 고르기 (아직 프로젝트를 만들지 않는다)
export default function ImportSelect() {
  const { job, items } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const [sel, setSel] = useState(() => new Set(items.filter((i) => i.selected && i.status === 'ok').map((i) => i.id)));
  const [q, setQ] = useState(''); const [lego, setLego] = useState(false); const [kind, setKind] = useState<'all' | 'photo' | 'video'>('all');
  const [sort, setSort] = useState<'new' | 'old'>('new'); const [quick, setQuick] = useState<Quick>('all');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const ig = job.source === 'instagram';
  const word = ig ? 'post' : 'photo';
  const dups = items.filter((i) => i.duplicateOf).length, failed = items.filter((i) => i.status === 'failed').length;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = items.filter((i) => (!t || i.caption.toLowerCase().includes(t)) && (!lego || isLego(i.caption)) && (kind === 'all' || i.media.some((m) => (kind === 'video') === m.video))
      && (quick === 'all' || (quick === 'selected' ? sel.has(i.id) : quick === 'dup' ? !!i.duplicateOf : i.status === 'failed')));
    return l.sort((a, b) => (sort === 'new' ? -1 : 1) * ((a.takenAt ?? '').localeCompare(b.takenAt ?? '') || 0));
  }, [items, q, lego, kind, sort, quick, sel]);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const photos = items.filter((i) => sel.has(i.id)).reduce((n, i) => n + i.media.length, 0);
  async function next() {
    setBusy(true); setError(null);
    const r = await saveSelection(job.id, [...sel]);
    if (r?.error) { setError(r.error); setBusy(false); return; }
    router.push(`/studio/import/${job.id}/organize`);
  }
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={1} title="Select your creations" sub={`Pick the ${word}s you want in Lefa. You’ll group them into projects next.`} />
      {job.error && <Alert tone="warning" title="Part of the file couldn’t be read">{job.error}</Alert>}
      {failed > 0 && <Alert tone="warning" title={`${plural(failed, word)} couldn’t be read`}>{`Their photos are missing or in a format we can’t open. Continue with the ${(items.length - failed).toLocaleString('en')} that worked.`}</Alert>}
      {dups > 0 && <Alert tone="info" title={`${plural(dups, word)} ${dups === 1 ? 'was' : 'were'} imported before`}>They’re unselected. Select them again to import a second copy.</Alert>}
      <div className="lf-row lf-row--wrap lf-im-toolbar" style={{ gap: 8 }}>
        <span className="lf-row" style={{ gap: 8 }}>{ig && <Avatar size="sm" name={job.stats.account ?? 'Instagram'} />}<b>{ig ? (job.stats.account ? `@${job.stats.account}` : 'Instagram archive') : job.title}</b><span className="lf-caption">· {plural(items.length, word)}</span></span>
        <span className="lf-grow" />
        <SearchInput value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="Search captions and #tags" showHotkey={false} aria-label="Search" style={{ width: 240 }} />
        <NativeSelect aria-label="LEGO filter" value={lego ? 'lego' : 'all'} onChange={(e) => setLego(e.currentTarget.value === 'lego')}><option value="all">All posts</option><option value="lego">LEGO only</option></NativeSelect>
        <NativeSelect aria-label="Media" value={kind} onChange={(e) => setKind(e.currentTarget.value as typeof kind)}><option value="all">Photos and videos</option><option value="photo">Photos</option><option value="video">Videos</option></NativeSelect>
        <NativeSelect aria-label="Sort" value={sort} onChange={(e) => setSort(e.currentTarget.value as typeof sort)}><option value="new">Newest first</option><option value="old">Oldest first</option></NativeSelect>
      </div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        {([['all', 'All', items.length], ['selected', 'Selected', sel.size], ['dup', 'Already imported', dups], ['failed', 'Couldn’t read', failed]] as [Quick, string, number][]).filter(([k, , n]) => k === 'all' || k === 'selected' || n > 0).map(([k, l, n]) => <Chip key={k} selected={quick === k} onClick={() => setQuick(k)}>{l} {n}</Chip>)}
        <span className="lf-grow" />
        <Button size="sm" variant="ghost" onClick={() => setSel(new Set(shown.filter((i) => i.status === 'ok').map((i) => i.id).concat([...sel])))}>Select all</Button>
        <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Clear</Button>
      </div>
      {shown.length === 0 ? <EmptyState title={`No ${word}s match`} description="Try another word or filter." /> : (
        <ul className="lf-im-grid">{shown.map((i) => <Card key={i.id} i={i} on={sel.has(i.id)} onToggle={() => toggle(i.id)} ig={ig} />)}</ul>
      )}
      {error && <Alert tone="danger" title={error} />}
      <SelectionBar left={`${plural(sel.size, word)} selected`} sub={plural(photos, 'photo')}
        back={<LinkButton href="/studio/import" variant="ghost">Save and exit</LinkButton>}
        next={<Button variant="primary" disabled={!sel.size} loading={busy} onClick={() => void next()}>Continue</Button>} />
    </div>
  );
}

function Card({ i, on, onToggle, ig }: { i: ImportItemView; on: boolean; onToggle: () => void; ig: boolean }) {
  const bad = i.status !== 'ok'; const m = i.media[0];
  return (
    <li className="lf-im-card" data-selected={on || undefined} data-dim={bad || !!i.duplicateOf || undefined}>
      <button type="button" className="lf-im-card__thumb" aria-pressed={on} disabled={bad} onClick={onToggle} aria-label={`${on ? 'Deselect' : 'Select'} ${captionTitle(i.caption)}`}>
        {m ? (m.video ? <video src={m.url} muted preload="metadata" /> : <img src={m.url} alt="" loading="lazy" />) : <span className="lf-im-card__empty" />}
        <span className="lf-im-check" aria-hidden>{on && <Check size={14} />}</span>
        {bad ? <span className="lf-im-card__badge"><Tag color="danger">Couldn’t read</Tag></span>
          : i.duplicateOf ? <span className="lf-im-card__badge"><Tag color="neutral">Already imported</Tag></span>
          : i.media.length > 1 ? <span className="lf-im-count">{m?.video ? <Play size={12} /> : <Images size={12} />}{i.media.length}</span> : m?.video ? <span className="lf-im-count"><Play size={12} /></span> : null}
      </button>
      <b className="lf-clamp1">{ig ? captionTitle(i.caption) : i.caption}</b>
      <span className="lf-caption">{bad ? i.error ?? 'Couldn’t read' : `${day(i.takenAt)} · ${plural(i.media.length, i.media.some((x) => x.video) ? 'file' : 'photo')}`}{i.folder ? ` · ${i.folder}` : ''}</span>
    </li>
  );
}
