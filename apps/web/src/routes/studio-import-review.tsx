import { Camera, CircleCheck, EyeOff, FolderUp, Lock, Plus, ShieldCheck, SquareDashed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { createDrafts } from '@/actions/imports';
import { SelectionBar, StepHead, captionTitle, day, plural } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Field, Input, NativeSelect, Tab, TabList, Tabs, Tag, TagInput, Textarea } from '@/ui';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

const MAX_GALLERY = 100; // apps/api project-media와 같다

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
  // 갤러리 한도: 새 프로젝트는 100장, 기존 프로젝트는 남은 자리 (서버도 다시 본다)
  const galleryOf = (id: string) => (byGroup.get(id) ?? []).filter((i) => i.role !== 'build_log').reduce((n, i) => n + i.media.length, 0);
  const roomOf = (g: (typeof pending)[number]) => (g.mode === 'post' ? Infinity : g.mode === 'project' ? MAX_GALLERY : Math.max(0, MAX_GALLERY - (projects.find((p) => p.id === g.targetProjectId)?.photos ?? 0)));
  const over = pending.filter((g) => galleryOf(g.id) > roomOf(g));
  const label = [nProjects > 0 && plural(nProjects, 'project draft'), nPosts > 0 && plural(nPosts, 'post draft'), nExisting > 0 && `${nExisting} added to projects`].filter(Boolean).join(' · ');
  async function go() {
    if (!rights) { setError('Confirm that you own or have permission to post these photos.'); return; }
    if (pending.some((g) => g.mode !== 'existing' && !edits[g.id]!.title.trim())) { setError('Every project needs a title.'); return; }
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
        <TabList aria-label="Projects">{pending.map((g) => <Tab key={g.id} value={g.id}>{g.mode === 'existing' ? `Adds to ${projects.find((p) => p.id === g.targetProjectId)?.title ?? 'a project'}` : edits[g.id]!.title || 'Untitled'}</Tab>)}</TabList>
      </Tabs>
      {pending.filter((g) => g.id === tab).map((g) => {
        const its = byGroup.get(g.id) ?? []; const e = edits[g.id]!;
        const cover = its.find((i) => i.media.some((m) => m.key === g.coverKey)) ?? its.find((i) => i.role === 'cover') ?? its.at(-1);
        const coverMedia = cover?.media.find((m) => m.key === g.coverKey) ?? cover?.media[0];
        const gallery = its.filter((i) => i.role !== 'build_log').flatMap((i) => i.media);
        const log = its.filter((i) => i.role === 'build_log');
        if (g.mode === 'existing') return <MergeSummary key={g.id} its={its} dest={projects.find((p) => p.id === g.targetProjectId) ?? null} room={roomOf(g)} source={job.source} account={job.stats.account ?? null} />;
        return (
          <div key={g.id} className="lf-im-review">
            <div className="lf-stack" style={{ gap: 8, minWidth: 0 }}>
              <div className="lf-im-review__cover">{coverMedia && (coverMedia.video ? <video src={coverMedia.url} muted controls /> : <img src={coverMedia.url} alt="" />)}</div>
              <div className="lf-im-strip">{(g.mode === 'post' ? its.flatMap((i) => i.media) : gallery).filter((m) => m !== coverMedia).slice(0, 8).map((m) => <span key={m.key}>{m.video ? <video src={m.url} muted /> : <img src={m.url} alt="" />}</span>)}</div>
              {cover && <span className="lf-caption">{g.mode === 'post' ? 'First photo' : 'Cover'} · from “{captionTitle(cover.caption)}”</span>}
            </div>
            <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
              {g.mode === 'project' && gallery.length > MAX_GALLERY && <Alert tone="danger" title={`This group has ${gallery.length} photos`}>{`A project holds up to ${MAX_GALLERY}. Go back to Organize and split it into two projects.`}</Alert>}
              <Field label={g.mode === 'post' ? 'Post title (for your list only)' : 'Project title'} required><Input value={e.title} maxLength={120} onChange={(x) => set(g.id, { title: x.currentTarget.value })} /></Field>
              <Field label={g.mode === 'post' ? 'Post text' : 'Description'} helper={g.mode === 'post' ? undefined : 'From the latest post’s caption. Edit freely.'}>
                <Textarea value={e.description} rows={5} maxLength={10000} onChange={(x) => set(g.id, { description: x.currentTarget.value })} />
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
                    ['3D model', 'Not attached — add later in Studio', false], ['Parts list', 'Not attached', false], ['Instructions', 'Not attached', false]]) as [string, string, boolean][]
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
      <SelectionBar left={label} sub={over.length ? `Fix ${over.length === 1 ? (over[0]!.mode === 'existing' ? projects.find((p) => p.id === over[0]!.targetProjectId)?.title ?? 'one group' : edits[over[0]!.id]!.title) : `${over.length} groups`} first` : `${plural(photos, 'photo')}${logs ? ` · ${plural(logs, 'build log post')}` : ''}`}
        back={over.length ? undefined : <LinkButton href={`/studio/import/${job.id}/organize`} variant="ghost">Back</LinkButton>}
        next={over.length ? <LinkButton href={`/studio/import/${job.id}/organize`} variant="primary">Back to organize</LinkButton>
          : <Button variant="primary" loading={busy} onClick={() => void go()}>{`Create ${plural(pending.length, 'draft')}`}</Button>} />
    </div>
  );
}

// 기존 프로젝트에 더하기 전 요약 (06-17, Figma IMP-08 · Add to a project): 무엇이 더해지고 무엇이 그대로인지
type Dest = { id: string; title: string; status: string; photos: number; logs: number; version: number | null; coverUrl: string | null };
function MergeSummary({ its, dest, room, source, account }: { its: ImportItemView[]; dest: Dest | null; room: number; source: string; account: string | null }) {
  const gallery = its.filter((i) => i.role !== 'build_log').flatMap((i) => i.media);
  const log = its.filter((i) => i.role === 'build_log');
  const dated = its.filter((i) => i.takenAt).map((i) => i.takenAt!);
  const span = dated.length ? (dated[0] === dated.at(-1) ? day(dated[0]!) : `${day(dated[0]!)} – ${day(dated.at(-1)!)}`) : null;
  const full = gallery.length > room;
  const name = dest?.title ?? 'your project';
  const ig = source === 'instagram';
  const added: [string, string, boolean][] = [
    ['Gallery', gallery.length ? `+${plural(gallery.length, 'photo')} · ${dest?.photos ?? 0} → ${(dest?.photos ?? 0) + gallery.length} of ${MAX_GALLERY}` : 'Nothing', full],
    ['Build log', log.length ? `+${plural(log.length, 'draft post')} · ${log.map((i) => day(i.takenAt)).join(', ')}` : 'Nothing', false],
    ...(ig ? [['Original sources', `Instagram${account ? ` @${account}` : ''}`, false] as [string, string, boolean]] : []),
  ];
  return (
    <div className="lf-im-review">
      <div className="lf-stack" style={{ gap: 10, minWidth: 0 }}>
        <b>Photos to add · {gallery.length}</b>
        <div className="lf-im-addgrid">{gallery.slice(0, 12).map((m) => <span key={m.key}>{m.video ? <video src={m.url} muted /> : <img src={m.url} alt="" />}</span>)}</div>
        {gallery.length > 12 && <span className="lf-caption">and {plural(gallery.length - 12, 'more photo')}</span>}
        <span className="lf-caption">{`From ${plural(its.length, ig ? 'Instagram post' : 'file')}${span ? ` · ${span}` : ''}`}</span>
      </div>
      <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
        <section className="lf-panel lf-row lf-im-dest" style={{ gap: 12 }} aria-label="Destination">
          <span className="lf-im-dest__thumb">{dest?.coverUrl && <img src={dest.coverUrl} alt="" />}</span>
          <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 0 }}>
            <span className="lf-caption">Adding to your project</span>
            <span className="lf-row" style={{ gap: 8 }}><b className="lf-clamp1">{name}</b>{dest && <Tag color={dest.status === 'published' ? 'success' : 'neutral'}>{dest.status === 'published' ? 'Published' : dest.status === 'private' ? 'Private' : 'Draft'}</Tag>}</span>
            {dest && <span className="lf-caption">{[`Gallery ${dest.photos} of ${MAX_GALLERY} photos`, plural(dest.logs, 'build log post'), dest.version ? `v${dest.version} model` : null].filter(Boolean).join(' · ')}</span>}
          </div>
        </section>
        {full && <Alert tone="danger" title={`${name} has room for ${plural(room, 'more photo')}`}>{`A project holds up to ${MAX_GALLERY} photos, and this adds ${gallery.length}. Go back to Organize and move ${gallery.length - room} to another group or leave them out.`}</Alert>}
        <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label="What gets added">
          <b>What gets added</b>
          {added.map(([k, v, bad]) => <div key={k} className="lf-row" style={{ gap: 8 }}><Plus size={16} className={bad ? 'lf-im-bad' : 'lf-im-ok'} /><span style={{ fontSize: 14 }}>{k}</span><span className="lf-grow" /><span className={`lf-caption${bad ? ' lf-im-bad' : ''}`}>{v}</span></div>)}
        </section>
        <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label="Stays as it is">
          <b>Stays as it is</b>
          {['Title, description, category and tags', 'Cover photo', '3D model and versions', 'Parts list and instructions', 'Comments, likes and saves'].map((k) => <div key={k} className="lf-row lf-muted" style={{ gap: 8, fontSize: 14 }}><Lock size={14} />{k}</div>)}
        </section>
        <div className="lf-stack lf-caption" style={{ gap: 6 }}>
          {dest?.status === 'published' && <span className="lf-row" style={{ gap: 8 }}><EyeOff size={14} />{name} is published. The new photos stay hidden until you publish the changes in Studio.</span>}
          <span className="lf-row" style={{ gap: 8 }}><ShieldCheck size={14} />If anything goes wrong, nothing is added — {name} stays as it is.</span>
        </div>
      </div>
    </div>
  );
}
