import { Camera, CircleCheck, FolderUp, SquareDashed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { createDrafts } from '@/actions/imports';
import { SelectionBar, StepHead, captionTitle, day, plural } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Field, Input, NativeSelect, Tab, TabList, Tabs, TagInput, Textarea } from '@/ui';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Review');

type Edit = { title: string; description: string; category: string; tags: string[] };
const hashtags = (s: string) => [...s.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]!.toLowerCase());

// IMP-08 검토 — 묶음마다 제목 · 설명 · 분류 · 태그. 3D · 부품 · 설명서가 없어도 된다
export default function ImportReview() {
  const { job, items, groups, categories, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const pending = groups.filter((g) => g.status === 'pending');
  const byGroup = useMemo(() => new Map(pending.map((g) => [g.id, (items.filter((i) => i.groupId === g.id && i.selected) as ImportItemView[]).sort((a, b) => (a.takenAt ?? '').localeCompare(b.takenAt ?? ''))])), [items, pending]);
  const [edits, setEdits] = useState<Record<string, Edit>>(() => Object.fromEntries(pending.map((g) => {
    const its = byGroup.get(g.id) ?? []; const cover = its.find((i) => i.role === 'cover') ?? its.at(-1);
    const text = (cover?.caption ?? '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
    return [g.id, { title: g.title, description: g.description || (g.mode === 'post' ? its.map((i) => i.caption).join('\n\n') : text), category: g.category, tags: g.tags.length ? g.tags : [...new Set(its.flatMap((i) => hashtags(i.caption)))].filter((t) => !/^(lego|legos|moc|afol)$/.test(t)).slice(0, 6) }];
  })));
  const [tab, setTab] = useState(pending[0]?.id ?? '');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const set = (id: string, p: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...e[id]!, ...p } }));
  const nProjects = pending.filter((g) => g.mode === 'project').length, nExisting = pending.filter((g) => g.mode === 'existing').length, nPosts = pending.filter((g) => g.mode === 'post').length;
  const allItems = pending.flatMap((g) => byGroup.get(g.id) ?? []);
  const photos = allItems.reduce((n, i) => n + i.media.length, 0), logs = allItems.filter((i) => i.role === 'build_log').length;
  const label = [nProjects > 0 && plural(nProjects, 'project draft'), nPosts > 0 && plural(nPosts, 'post draft'), nExisting > 0 && `${nExisting} added to projects`].filter(Boolean).join(' · ');
  async function go() {
    if (!rights) { setError('Confirm that you own or have permission to post these photos.'); return; }
    if (pending.some((g) => !edits[g.id]!.title.trim())) { setError('Every project needs a title.'); return; }
    setBusy(true); setError(null);
    const r = await createDrafts(job.id, pending.map((g) => ({ id: g.id, ...edits[g.id]! })), rights);
    if (r?.error) { setError(r.error); setBusy(false); return; }
    router.push(`/studio/import/${job.id}/processing`);
  }
  if (!pending.length) return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={3} title="Review your projects" />
      <Alert tone="warning" title="Nothing to create">Go back and put at least one post in a group.</Alert>
      <LinkButton href={`/studio/import/${job.id}/organize`}>Back to organize</LinkButton>
    </div>
  );
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={3} title="Review your projects" sub="Check the details. Everything is created as a draft — you publish from Studio." />
      <Tabs value={tab} defaultValue={pending[0]!.id} onValueChange={setTab}>
        <TabList aria-label="Projects">{pending.map((g) => <Tab key={g.id} value={g.id}>{edits[g.id]!.title || 'Untitled'}</Tab>)}</TabList>
      </Tabs>
      {pending.filter((g) => g.id === tab).map((g) => {
        const its = byGroup.get(g.id) ?? []; const e = edits[g.id]!;
        const cover = its.find((i) => i.media.some((m) => m.key === g.coverKey)) ?? its.find((i) => i.role === 'cover') ?? its.at(-1);
        const coverMedia = cover?.media.find((m) => m.key === g.coverKey) ?? cover?.media[0];
        const gallery = its.filter((i) => i.role !== 'build_log').flatMap((i) => i.media);
        const log = its.filter((i) => i.role === 'build_log');
        const dest = g.mode === 'existing' ? projects.find((p) => p.id === g.targetProjectId)?.title : null;
        return (
          <div key={g.id} className="lf-im-review">
            <div className="lf-stack" style={{ gap: 8, minWidth: 0 }}>
              <div className="lf-im-review__cover">{coverMedia && (coverMedia.video ? <video src={coverMedia.url} muted controls /> : <img src={coverMedia.url} alt="" />)}</div>
              <div className="lf-im-strip">{(g.mode === 'post' ? its.flatMap((i) => i.media) : gallery).filter((m) => m !== coverMedia).slice(0, 8).map((m) => <span key={m.key}>{m.video ? <video src={m.url} muted /> : <img src={m.url} alt="" />}</span>)}</div>
              {cover && <span className="lf-caption">{g.mode === 'post' ? 'First photo' : 'Cover'} · from “{captionTitle(cover.caption)}”</span>}
            </div>
            <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
              {g.mode === 'existing' && <Alert tone="info" title={`Adds to “${dest ?? 'your project'}”`}>The title and description below aren’t used — your project keeps its own.</Alert>}
              <Field label={g.mode === 'post' ? 'Post title (for your list only)' : 'Project title'} required><Input value={e.title} maxLength={120} onChange={(x) => set(g.id, { title: x.currentTarget.value })} disabled={g.mode === 'existing'} /></Field>
              <Field label={g.mode === 'post' ? 'Post text' : 'Description'} helper={g.mode === 'post' ? undefined : 'From the latest post’s caption. Edit freely.'}>
                <Textarea value={e.description} rows={5} maxLength={10000} onChange={(x) => set(g.id, { description: x.currentTarget.value })} disabled={g.mode === 'existing'} />
              </Field>
              {g.mode === 'project' && (
                <div className="lf-im-two">
                  <Field label="Category"><NativeSelect value={e.category} onChange={(x) => set(g.id, { category: x.currentTarget.value })}><option value="">No category</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</NativeSelect></Field>
                  <Field label="Tags"><TagInput aria-label="Tags" value={e.tags} onChange={(t) => set(g.id, { tags: t.slice(0, 12) })} placeholder="Add a tag" transform={(raw) => raw.replace(/^#/, '').toLowerCase().replace(/[^a-z0-9-]/g, '') || null} /></Field>
                </div>
              )}
              <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label="Project content">
                <b>{g.mode === 'post' ? 'Post content' : 'Project content'}</b>
                {((g.mode === 'post'
                  ? [['Photos', plural(its.reduce((n, i) => n + i.media.length, 0), 'photo'), true]]
                  : [['Gallery', plural(gallery.length, 'photo'), gallery.length > 0], ['Build log', log.length ? `${plural(log.length, 'post')} · ${log.map((i) => day(i.takenAt)).join(', ')}` : 'None', log.length > 0],
                    ...(g.mode === 'project' ? [['3D model', 'Not attached — add later in Studio', false], ['Parts list', 'Not attached', false], ['Instructions', 'Not attached', false]] : [])]) as [string, string, boolean][]
                ).map(([k, v, ok]) => <div key={k} className="lf-row" style={{ gap: 8 }}>{ok ? <CircleCheck size={16} className="lf-im-ok" /> : <SquareDashed size={16} className="lf-muted" />}<span style={{ fontSize: 14 }}>{k}</span><span className="lf-grow" /><span className="lf-caption">{v}</span></div>)}
              </section>
              <span className="lf-row lf-caption" style={{ gap: 6 }}>{job.source === 'instagram' ? <Camera size={14} /> : <FolderUp size={14} />}
                {job.source === 'instagram' ? `Original source: Instagram${job.stats.account ? ` @${job.stats.account}` : ''} · ${plural(its.length, 'post')}${g.mode === 'post' ? '' : ' · shown on the project page'}` : `From your files · ${plural(its.length, 'photo')}`}</span>
            </div>
          </div>
        );
      })}
      <Checkbox checked={rights} onChange={(e) => setRights(e.currentTarget.checked)} label="I own these photos, or have permission to post them on Lefa." />
      {error && <Alert tone="danger" title={error} />}
      <SelectionBar left={label} sub={`${plural(photos, 'photo')}${logs ? ` · ${plural(logs, 'build log post')}` : ''}`}
        back={<LinkButton href={`/studio/import/${job.id}/organize`} variant="ghost">Back</LinkButton>}
        next={<Button variant="primary" loading={busy} onClick={() => void go()}>{`Create ${plural(pending.length, 'draft')}`}</Button>} />
    </div>
  );
}
