import { Camera, CircleCheck, EyeOff, FolderUp, Lock, Plus, ShieldCheck, SquareDashed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLoaderData } from 'react-router';
import { createDrafts } from '@/actions/imports';
import { SelectionBar, StepHead, captionTitle, day } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Field, Input, NativeSelect, Tab, TabList, TabPanel, Tabs, Tag, TagInput, Textarea, useToast } from '@/ui';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

const MAX_GALLERY = 100; // apps/api project-media와 같다

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Review');

type Edit = { title: string; description: string; category: string; tags: string[]; source: string };
const hashtags = (s: string) => [...s.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]!.toLowerCase());

// IMP-08 검토 — 묶음마다 제목 · 설명 · 분류 · 태그 · 원본 출처(새 작품만, IMP-06). 3D · 부품 · 설명서가 없어도 된다
export default function ImportReview() {
  const { job, items, groups, categories, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT(); const { toast } = useToast();
  const ig = job.source === 'instagram'; // 인스타그램의 게시물은 만들자마자 공개된다
  const pending = groups.filter((g) => g.status === 'pending');
  const byGroup = useMemo(() => new Map(pending.map((g) => [g.id, (items.filter((i) => i.groupId === g.id && i.selected) as ImportItemView[]).sort((a, b) => (a.takenAt ?? '').localeCompare(b.takenAt ?? ''))])), [items, pending]);
  const [edits, setEdits] = useState<Record<string, Edit>>(() => Object.fromEntries(pending.map((g) => {
    const its = byGroup.get(g.id) ?? []; const cover = its.find((i) => i.media.some((m) => m.key === g.coverKey)) ?? its.find((i) => i.role === 'cover') ?? [...its].reverse().find((i) => i.role !== 'build_log') ?? its.at(-1);
    const text = (cover?.caption ?? '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
    return [g.id, { title: g.title, description: g.description || (g.mode === 'post' ? its.map((i) => i.caption).join('\n\n') : text), category: g.category, tags: g.tags.length ? g.tags : [...new Set(its.flatMap((i) => hashtags(i.caption)))].filter((t) => !/^(lego|legos|moc|afol)$/.test(t)).slice(0, 6), source: g.source ?? '' }];
  })));
  const [tab, setTab] = useState(pending[0]?.id ?? '');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<{ id: string; msg: string } | null>(null);
  const set = (id: string, p: Partial<Edit>) => { setEdits((e) => ({ ...e, [id]: { ...e[id]!, ...p } })); if (p.source !== undefined && sourceError?.id === id) setSourceError(null); };
  const nProjects = pending.filter((g) => g.mode === 'project').length, nExisting = pending.filter((g) => g.mode === 'existing').length, nPosts = pending.filter((g) => g.mode === 'post').length;
  const allItems = pending.flatMap((g) => byGroup.get(g.id) ?? []);
  const photos = allItems.reduce((n, i) => n + i.media.length, 0), logs = allItems.filter((i) => i.role === 'build_log').length;
  // 갤러리 한도: 새 프로젝트는 100장, 기존 프로젝트는 남은 자리 (서버도 다시 본다)
  const galleryOf = (id: string) => (byGroup.get(id) ?? []).filter((i) => (i.role !== 'build_log' || i.alsoGallery)).reduce((n, i) => n + i.media.length, 0);
  const roomOf = (g: (typeof pending)[number]) => (g.mode === 'post' ? Infinity : g.mode === 'project' ? MAX_GALLERY : Math.max(0, MAX_GALLERY - (projects.find((p) => p.id === g.targetProjectId)?.photos ?? 0)));
  const over = pending.filter((g) => galleryOf(g.id) > roomOf(g));
  const label = [nProjects > 0 && t.plural(nProjects, 'project draft'), nPosts > 0 && t.plural(nPosts, ig ? 'post' : 'post draft'), nExisting > 0 && t.plural(nExisting, 'added to works', 'added to works')].filter(Boolean).join(' · ');
  async function go() {
    // 알림은 오른쪽 아래 토스트로 (그 자리에 계속 있는 안내는 화면 안에도 남긴다)
    const fail = (msg: string) => { setError(msg); toast({ title: msg, tone: 'danger' }); };
    if (!rights) { fail(t('Confirm that you own or have permission to post these photos.')); return; }
    if (pending.some((g) => g.mode !== 'existing' && !edits[g.id]!.title.trim())) { fail(t('Every work needs a title.')); return; }
    setBusy(true); setError(null); setSourceError(null);
    // 원본 출처는 새 작품 묶음만 보낸다 (게시물 · 기존 작품에 더하기는 원래 출처 그대로)
    const r = await createDrafts(job.id, pending.map((g) => { const { source, ...e } = edits[g.id]!; return { id: g.id, ...e, ...(g.mode === 'project' ? { source } : {}) }; }), rights);
    if (r?.error) {
      // 출처가 틀렸으면 그 작품 탭으로 가서 칸 아래에 알린다
      if (r.field === 'source' && r.group) { setTab(r.group); setSourceError({ id: r.group, msg: t(r.error) }); fail(t('Check the original source of {title}: {error}', { title: edits[r.group]?.title || t('Untitled'), error: t(r.error) })); }
      else fail(t(r.error));
      setBusy(false); return;
    }
    toast({ title: ig ? t('Creating and publishing your posts') : t('Creating your drafts'), description: t('You can leave this page — we’ll notify you when it’s done.'), tone: 'success' });
    router.push(`/studio/import/${job.id}/processing`);
  }
  if (!pending.length) return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={3} title={t('Review your works')} />
      <Alert tone="warning" title={t('Nothing to create')}>{t('Go back and put at least one post in a group.')}</Alert>
      <LinkButton href={`/studio/import/${job.id}/organize`}>{t('Back to organize')}</LinkButton>
    </div>
  );
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={3} title={t('Review your works')} sub={ig ? t('Check the details. Works are created as drafts — you publish them from Studio. Your Instagram posts are published right away.') : t('Check the details. Everything is created as a draft — you publish from Studio.')} />
      <Tabs value={tab} defaultValue={pending[0]!.id} onValueChange={setTab}>
        <TabList aria-label={t('Works')}>{pending.map((g) => { const into = projects.find((p) => p.id === g.targetProjectId)?.title; return <Tab key={g.id} value={g.id}>{g.mode === 'existing' ? (into ? t('Adds to {title}', { title: into }) : t('Adds to a work')) : edits[g.id]!.title || t('Untitled')}</Tab>; })}</TabList>
      {pending.filter((g) => g.id === tab).map((g) => {
        const its = byGroup.get(g.id) ?? []; const e = edits[g.id]!;
        const cover = its.find((i) => i.media.some((m) => m.key === g.coverKey)) ?? its.find((i) => i.role === 'cover') ?? [...its].reverse().find((i) => i.role !== 'build_log') ?? its.at(-1);
        const coverMedia = cover?.media.find((m) => m.key === g.coverKey) ?? cover?.media[0];
        const gallery = its.filter((i) => (i.role !== 'build_log' || i.alsoGallery)).flatMap((i) => i.media);
        const log = its.filter((i) => i.role === 'build_log' || i.alsoBuildLog);
        const posts = its.filter((i) => i.role === 'post' && !i.alsoBuildLog); // 역할이 Post인 항목마다 프로젝트의 초안 글 하나 (제작 기록으로 합친 것은 아래 글 하나)
        if (g.mode === 'existing') return <TabPanel key={g.id} value={g.id}><MergeSummary its={its} dest={projects.find((p) => p.id === g.targetProjectId) ?? null} room={roomOf(g)} source={job.source} account={job.stats.account ?? null} /></TabPanel>;
        return (
          <TabPanel key={g.id} value={g.id}><div className="lf-im-review">
            <div className="lf-stack" style={{ gap: 8, minWidth: 0 }}>
              <div className="lf-im-review__cover">{coverMedia && (coverMedia.video ? <video src={coverMedia.url} muted controls /> : <img src={coverMedia.url} alt="" />)}</div>
              <div className="lf-im-strip">{(g.mode === 'post' ? its.flatMap((i) => i.media) : gallery).filter((m) => m !== coverMedia).slice(0, 8).map((m) => <span key={m.key}>{m.video ? <video src={m.url} muted /> : <img src={m.url} alt="" />}</span>)}</div>
              {cover && <span className="lf-caption">{g.mode === 'post' ? t('First photo') : t('Cover')} · {t('from “{title}”', { title: captionTitle(cover.caption, t) })}</span>}
            </div>
            <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
              {g.mode === 'project' && gallery.length > MAX_GALLERY && <Alert tone="danger" title={t('This group has {n} photos', { n: gallery.length })}>{t('A work holds up to {max}. Go back to Organize and split it into two works.', { max: MAX_GALLERY })}</Alert>}
              <Field label={g.mode === 'post' ? t('Post title (only shown in your Studio list)') : t('Work title')} required><Input value={e.title} maxLength={120} onChange={(x) => set(g.id, { title: x.currentTarget.value })} /></Field>
              <Field label={g.mode === 'post' ? t('Post text') : t('Description')} helper={g.mode === 'post' ? undefined : t('From the latest post’s caption. Edit freely.')}>
                <Textarea value={e.description} rows={5} maxLength={10000} onChange={(x) => set(g.id, { description: x.currentTarget.value })} />
              </Field>
              {g.mode === 'project' && (
                <div className="lf-im-two">
                  <Field label={t('Category')}><NativeSelect value={e.category} onChange={(x) => set(g.id, { category: x.currentTarget.value })}><option value="">{t('No category')}</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</NativeSelect></Field>
                  <Field label={t('Tags')}><TagInput aria-label={t('Tags')} value={e.tags} onChange={(tags) => set(g.id, { tags: tags.slice(0, 12) })} placeholder={t('Add a tag')} transform={(raw) => raw.replace(/^#/, '').toLowerCase().replace(/[^a-z0-9-]/g, '') || null} /></Field>
                </div>
              )}
              <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label={t('Work content')}>
                <b>{g.mode === 'post' ? t('Post content') : t('Work content')}</b>
                {((g.mode === 'post'
                  ? [['Photos', t.plural(its.reduce((n, i) => n + i.media.length, 0), 'photo'), true]]
                  : [['Gallery', t.plural(gallery.length, 'photo'), gallery.length > 0], ['Posts', posts.length ? postsNote(t, ig, t.plural(posts.length, ig ? 'post' : 'draft post')) : t('Nothing'), posts.length > 0], ['Build log', log.length ? `${t('1 entry from {posts}', { posts: t.plural(log.length, 'post') })} · ${log.map((i) => day(t, i.takenAt)).join(', ')}` : t('None'), log.length > 0],
                    ['3D model', t('Not attached — add later in Studio'), false], ['Parts list', t('Not attached'), false], ['Instructions', t('Not attached'), false]]) as [string, string, boolean][]
                ).map(([k, v, ok]) => <div key={k} className="lf-row" style={{ gap: 8 }}>{ok ? <CircleCheck size={16} className="lf-im-ok" /> : <SquareDashed size={16} className="lf-muted" />}<span style={{ fontSize: 14 }}>{t(k)}</span><span className="lf-grow" /><span className="lf-caption">{v}</span></div>)}
              </section>
              {g.mode === 'project' && (
                <Field label={t('Original source')} optional error={sourceError?.id === g.id ? sourceError.msg : undefined}
                  helper={ig ? t('Where you first shared these photos. It shows on the work page. We added your Instagram link — change it to the exact post, or clear it to hide it.') : t('A link to where you first shared this work, shown on the work page.')}>
                  <Input type="url" inputMode="url" value={e.source} maxLength={2000} placeholder="https://" onChange={(x) => set(g.id, { source: x.currentTarget.value })} />
                </Field>
              )}
              <span className="lf-row lf-caption" style={{ gap: 6 }}>{job.source === 'instagram' ? <Camera size={14} /> : <FolderUp size={14} />}
                {job.source === 'instagram'
                  ? (g.mode === 'post' ? `${t('Original source: Instagram')}${job.stats.account ? ` @${job.stats.account}` : ''} · ${t.plural(its.length, 'post')}` : `${t('From {items}', { items: t.plural(its.length, 'Instagram post') })}${job.stats.account ? ` · @${job.stats.account}` : ''}`)
                  : t('From your files · {photos}', { photos: t.plural(its.length, 'photo') })}</span>
            </div>
          </div></TabPanel>
        );
      })}
      </Tabs>
      {ig && <Alert tone="warning" title={t('Your posts will be public right away')}>{t('Every post you import from Instagram is published on Lefa as soon as it’s created, and anyone can see it. Works stay drafts until you publish them. You can hide or delete any post later in Studio › Posts.')}</Alert>}
      <Checkbox checked={rights} onChange={(e) => setRights(e.currentTarget.checked)} label={t('I own these photos, or have permission to post them on Lefa.')} />
      {error && <Alert tone="danger" title={error} />}
      <SelectionBar left={label} sub={over.length ? (over.length === 1 ? t('Fix {name} first', { name: over[0]!.mode === 'existing' ? projects.find((p) => p.id === over[0]!.targetProjectId)?.title ?? t('one group') : edits[over[0]!.id]!.title }) : t('Fix {n} groups first', { n: over.length })) : `${t.plural(photos, 'photo')}${logs ? ` · ${t.plural(logs, 'build log post')}` : ''}`}
        back={over.length ? undefined : <LinkButton href={`/studio/import/${job.id}/organize`} variant="ghost">{t('Back')}</LinkButton>}
        next={over.length ? <LinkButton href={`/studio/import/${job.id}/organize`} variant="primary">{t('Back to organize')}</LinkButton>
          : <Button variant="primary" loading={busy} onClick={() => void go()}>{ig ? t('Create and publish') : t('Create {drafts}', { drafts: t.plural(pending.length, 'draft') })}</Button>} />
    </div>
  );
}

// 기존 프로젝트에 더하기 전 요약 (06-17, Figma IMP-08 · Add to a project): 무엇이 더해지고 무엇이 그대로인지
/** 게시물 줄의 설명: 인스타그램은 바로 공개되고, 모두 작품의 제작 기록 탭에 보인다 (문장 하나로 — 조각을 이어 붙이지 않는다) */
const postsNote = (t: T, ig: boolean, posts: string) => (ig ? t('{posts}, public right away and shown in the work’s Build log tab', { posts }) : t('{posts}, shown in the work’s Build log tab', { posts }));
type Dest = { id: string; title: string; status: string; photos: number; logs: number; version: number | null; coverUrl: string | null };
function MergeSummary({ its, dest, room, source, account }: { its: ImportItemView[]; dest: Dest | null; room: number; source: string; account: string | null }) {
  const t = useT();
  const gallery = its.filter((i) => (i.role !== 'build_log' || i.alsoGallery)).flatMap((i) => i.media);
  const log = its.filter((i) => i.role === 'build_log' || i.alsoBuildLog);
  const posts = its.filter((i) => i.role === 'post' && !i.alsoBuildLog);
  const dated = its.filter((i) => i.takenAt).map((i) => i.takenAt!);
  const span = dated.length ? (dated[0] === dated.at(-1) ? day(t, dated[0]!) : `${day(t, dated[0]!)} – ${day(t, dated.at(-1)!)}`) : null;
  const full = gallery.length > room;
  const name = dest?.title ?? t('your work');
  const ig = source === 'instagram';
  const added: [string, string, boolean][] = [
    ['Gallery', gallery.length ? `+${t.plural(gallery.length, 'photo')} · ${t('{from} → {to} of {max}', { from: dest?.photos ?? 0, to: (dest?.photos ?? 0) + gallery.length, max: MAX_GALLERY })}` : t('Nothing'), full],
    ['Posts', posts.length ? postsNote(t, ig, `+${t.plural(posts.length, ig ? 'post' : 'draft post')}`) : t('Nothing'), false],
    ['Build log', log.length ? `+${t.plural(1, ig ? 'post' : 'draft post')}${ig ? ` · ${t('public right away')}` : ''} · ${log.map((i) => day(t, i.takenAt)).join(', ')}` : t('Nothing'), false],
    ...(ig ? [['Original sources', `Instagram${account ? ` @${account}` : ''}`, false] as [string, string, boolean]] : []),
  ];
  return (
    <div className="lf-im-review">
      <div className="lf-stack" style={{ gap: 10, minWidth: 0 }}>
        <b>{t('Photos to add · {n}', { n: gallery.length })}</b>
        <div className="lf-im-addgrid">{gallery.slice(0, 12).map((m) => <span key={m.key}>{m.video ? <video src={m.url} muted /> : <img src={m.url} alt="" />}</span>)}</div>
        {gallery.length > 12 && <span className="lf-caption">{t('and {items}', { items: t.plural(gallery.length - 12, 'more photo') })}</span>}
        <span className="lf-caption">{`${t('From {items}', { items: t.plural(its.length, ig ? 'Instagram post' : 'file') })}${span ? ` · ${span}` : ''}`}</span>
      </div>
      <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
        <section className="lf-panel lf-row lf-im-dest" style={{ gap: 12 }} aria-label={t('Destination')}>
          <span className="lf-im-dest__thumb">{dest?.coverUrl && <img src={dest.coverUrl} alt="" />}</span>
          <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 0 }}>
            <span className="lf-caption">{t('Adding to your work')}</span>
            <span className="lf-row" style={{ gap: 8 }}><b className="lf-clamp1">{name}</b>{dest && <Tag color={dest.status === 'published' ? 'success' : 'neutral'}>{dest.status === 'published' ? t('Published') : dest.status === 'private' ? t('Private') : t('Draft')}</Tag>}</span>
            {dest && <span className="lf-caption">{[t('Gallery {n} of {max} photos', { n: dest.photos, max: MAX_GALLERY }), t.plural(dest.logs, 'build log post'), dest.version ? t('v{version} model', { version: dest.version }) : null].filter(Boolean).join(' · ')}</span>}
          </div>
        </section>
        {full && <Alert tone="danger" title={t('{name} has room for {items}', { name, items: t.plural(room, 'more photo') })}>{t('A work holds up to {max} photos, and this adds {n}. Go back to Organize and move {extra} to another group or leave them out.', { max: MAX_GALLERY, n: gallery.length, extra: gallery.length - room })}</Alert>}
        <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label={t('What gets added')}>
          <b>{t('What gets added')}</b>
          {added.map(([k, v, bad]) => <div key={k} className="lf-row" style={{ gap: 8 }}><Plus size={16} className={bad ? 'lf-im-bad' : 'lf-im-ok'} /><span style={{ fontSize: 14 }}>{t(k)}</span><span className="lf-grow" /><span className={`lf-caption${bad ? ' lf-im-bad' : ''}`}>{v}</span></div>)}
        </section>
        <section className="lf-panel lf-stack lf-im-content" style={{ gap: 8 }} aria-label={t('Stays as it is')}>
          <b>{t('Stays as it is')}</b>
          {['Title, description, category and tags', 'Cover photo', '3D model and versions', 'Parts list and instructions', 'Comments, likes and saves'].map((k) => <div key={k} className="lf-row lf-muted" style={{ gap: 8, fontSize: 14 }}><Lock size={14} />{t(k)}</div>)}
        </section>
        <div className="lf-stack lf-caption" style={{ gap: 6 }}>
          {dest?.status === 'published' && <span className="lf-row" style={{ gap: 8 }}><EyeOff size={14} />{t('{name} is published. The new photos stay hidden until you publish the changes in Studio.', { name })}</span>}
          <span className="lf-row" style={{ gap: 8 }}><ShieldCheck size={14} />{t('If anything goes wrong, nothing is added — {name} stays as it is.', { name })}</span>
        </div>
      </div>
    </div>
  );
}
