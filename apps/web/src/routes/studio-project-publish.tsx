import { ChevronRight, Eye, EyeOff, Globe, Images, Info, LayoutPanelTop, Link2, Lock, MapPinOff, NotebookPen, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Checkbox, Dialog, SegmentedControl, Switch, useToast } from 'ultima-ds';
import { setProjectVisibility } from '@/actions/studio';
import { publishWork, saveWorkDraft, unpublishWork } from '@/actions/work-draft';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ApprovalNotice } from '@/components/publication/ApprovalNotice';
import { PublishScenes, sceneRows } from '@/components/story/edit/space/PublishScenes';
import { StoryInvite } from '@/components/story/start/StoryInvite';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-project-publish';
import { PRODUCTION_METHODS, WORK_TOPICS } from '@api/lib/creator-space-config';
import type { DraftKey } from '@api/lib/work-draft-rules';
import type { WorkChange } from '@api/lib/work-draft-rules';
import '@/styles/publish.css';

// 게시 확인 (S04): 지금 공개본과 비교 · 공개되는 것과 나만 보는 것 · 따로 고르는 권한 · 공개 범위 → 처음 게시 · 교체 · 게시 해제.
// 화면이 본 것(stamp)과 서버가 다르면 아무것도 바뀌지 않는다
export const clientLoader = apiClientLoader<typeof load>('studio-project-publish');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Check before publishing');

type Data = Awaited<ReturnType<typeof load>>;
type Audience = 'private' | 'unlisted' | 'public';

export default function StudioProjectPublish() {
  const { state, page, approval } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const published = state.status === 'published';
  const [picked, setPicked] = useState<Audience>(state.visibility === 'unlisted' ? 'unlisted' : 'public');
  const audience: Audience = published ? (state.visibility === 'unlisted' ? 'unlisted' : 'public') : picked;
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState<'none' | 'published' | 'waiting'>('none');
  const [first, setFirst] = useState(false); // 방금 처음 게시했다

  const title = String(state.values.title);
  const date = state.contentPublishedAt ? t.date(state.contentPublishedAt, { month: 'long', day: 'numeric' }) : '';
  const preview = `/projects/${state.id}?preview=1`;
  const canPublish = !state.problems.length && (!state.needsRights || rights) && audience !== 'private' && (!published || state.changes.length > 0);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast({ title: e instanceof Error ? e.message : t('Could not save'), tone: 'danger' }); } finally { setBusy(false); }
  };
  const publish = () => run(async () => {
    setDone('none');
    const r = await publishWork(state.id, { stamp: state.stamp, visibility: audience as 'public' | 'unlisted', rights });
    if (!('ok' in r)) {
      if (r.code === 'CONFLICT') { setStale(true); window.scrollTo(0, 0); } else toast({ title: t(r.error), tone: 'danger' });
      router.refresh(); return;
    }
    setStale(false); setFirst(!published); setDone(r.revision === 'waiting' ? 'waiting' : 'published'); window.scrollTo(0, 0);
    toast({ title: t(published ? 'Published version replaced' : 'Your work is published'), tone: 'success' });
    router.refresh();
  });
  const unpublish = () => run(async () => {
    const r = await unpublishWork(state.id);
    setAsking(false);
    if (!('ok' in r)) toast({ title: t(r.error), tone: 'danger' });
    else { setDone('none'); setFirst(false); setPicked('public'); toast({ title: t('The work is unpublished'), tone: 'success' }); }
    router.refresh();
  });
  // 공개 범위: 게시 중이면 전체 공개 ↔ 링크는 바로, 비공개는 게시 해제 확인
  const choose = (next: Audience) => {
    if (!published) { setPicked(next); return; }
    if (next === 'private') { setAsking(true); return; }
    if (next === audience) return;
    void run(async () => {
      const r = await setProjectVisibility(state.id, next);
      if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' });
      router.refresh();
    });
  };
  // 권한 스위치: 좁히는 것은 바로, 넓히는 것은 게시할 때 (lib/work-draft)
  const permit = (key: DraftKey, to: unknown) => run(async () => {
    const r = await saveWorkDraft(state.id, { [key]: { from: state.values[key], to } }, 'publish');
    if (!('ok' in r)) toast({ title: t(r.error), tone: 'danger' });
    else if (published && r.applied.includes(key)) toast({ title: t('Applied right away'), tone: 'success' });
    router.refresh();
  });

  const sourceShared = state.values['permissions.sourceFile'] === 'everyone';
  const source = page.sourceExt ? { icon: Lock, title: t('Original model file ({ext})', { ext: page.sourceExt }), sub: t(sourceShared ? 'Anyone can take the original model file as it is.' : 'Kept apart from the converted display data') } : null;
  // 3D 장면이 있으면 (STORY_3D_ENABLED) '3D로 돌려 보기' 대신 공개 방식과 장면을 고른다
  const scenes = page.space ? sceneRows(t, page.space) : null;
  const shownRows: Row[] = [
    { icon: Images, title: [t('Photos: {n}', { n: page.photos }), page.videos ? t('Videos: {n}', { n: page.videos }) : ''].filter(Boolean).join(' · '), sub: t('Location info is removed before upload') },
    ...(page.story.after ? [{ icon: LayoutPanelTop, title: t('{n} story blocks', { n: page.story.after }), sub: page.story.scenes ? t('{n} scene descriptions included', { n: page.story.scenes }) : '' }] : []),
    ...(page.story.excerpts ? [{ icon: NotebookPen, title: t('{n} journal excerpts', { n: page.story.excerpts }), sub: t('Only the photos and sentences you picked') }] : []),
    ...(page.pdf || page.links ? [{ icon: Link2, title: page.links ? t(page.pdf ? 'Instructions and {n} links' : 'Links: {n}', { n: page.links }) : t('Instructions'), sub: t('Lefa doesn’t sell or take payment') }] : []),
    ...(scenes?.shown ?? []),
    ...(source && sourceShared ? [{ ...source, icon: Globe }] : []),
  ];
  const ownRows: Row[] = [
    ...(scenes?.own ?? []),
    ...(source && !sourceShared ? [source] : []),
    ...(page.journal ? [{ icon: Lock, title: t('Build journal: {n} entries', { n: page.journal }), sub: t('All private records') }] : []),
    { icon: Lock, title: t('Private memos'), sub: t('Never used in search, share cards or captions') },
    { icon: MapPinOff, title: t('Location info in photos'), sub: t('Removed from the published copy') },
  ];

  // 처음 게시한 직후이고 스토리가 없으면 스토리 쓰기를 권한다 (시안 9-1)
  if (first && published && page.storyless) return <StoryInvite workId={state.id} title={String(state.live.title)} cover={page.cover.after} linkOnly={state.visibility === 'unlisted'} waiting={done === 'waiting'} />;

  return (
    <div className="lf-pub">
      <nav className="lf-pub__crumbs" aria-label={t('Breadcrumb')}>
        <Link href="/studio/projects">{t('Works')}</Link><ChevronRight size={14} aria-hidden />
        <Link href={`/studio/projects/${state.id}`}>{title}</Link><ChevronRight size={14} aria-hidden />
        <span aria-current="page">{t.ctx('Check before publishing', 'publish page')}</span>
      </nav>
      <div className="lf-pub__head">
        <div className="lf-grow">
          <h1 className="lf-title">{t.ctx('Check before publishing', 'publish page')}</h1>
          <p className="lf-muted">{published ? t('Visitors keep seeing the version published on {date} until you replace it.', { date }) : t('Visitors can’t see it until you publish.')}</p>
        </div>
        <LinkButton href={preview} variant="secondary" icon={<Eye size={16} />}>{t(published ? 'Preview after replacing' : 'Preview as a visitor')}</LinkButton>
      </div>

      {approval && <ApprovalNotice projectId={state.id} approval={approval} />}

      <div role="status" className="lf-stack">
        {stale && <Alert tone="warning" title={t('This work changed after you opened this page. Check it again.')}>{t('Nothing was published. What you see now is the latest.')}</Alert>}
        {done !== 'none' && <Alert tone="success" title={t(published ? 'Visitors now see this version.' : 'Your work is published')} actions={<LinkButton href={`/projects/${state.id}`} variant="secondary" size="sm">{t('View the work page')}</LinkButton>}>{null}</Alert>}
        {done === 'waiting' && <Alert tone="info" title={t('The model hasn’t changed yet')}>{t('It changes when the new version finishes converting. Check it on the versions screen.')}</Alert>}
      </div>

      {published && (
        <div className="lf-pub__compare">
          <Side label={date ? t('Published now · {date}', { date }) : t('Published now')} cover={page.cover.before} title={String(state.live.title)} text={String(state.live.description)} />
          <Side label={t('After replacing')} cover={page.cover.after} title={title} text={String(state.values.description)} after />
          <section className="lf-pub__panel lf-pub__changes" aria-labelledby="pub-changes">
            <h2 id="pub-changes">{t('What changed: {n}', { n: state.changes.length })}</h2>
            {!state.changes.length && <p className="lf-muted">{t('Nothing has changed since you published.')}</p>}
            <ul>{state.changes.map((c) => <ChangeRow key={c.kind === 'text' ? c.key : c.kind} c={c} state={state} page={page} />)}</ul>
          </section>
        </div>
      )}

      {!published && (
        <section className="lf-pub__panel" aria-labelledby="pub-first">
          <h2 id="pub-first">{t(state.publishedAt ? 'Publish again' : 'When you publish for the first time')}</h2>
          <p className="lf-muted">{t('A title and one photo or 3D model are enough to publish.')}</p>
          <ul className="lf-pub__conds">
            <Cond ok={!state.problems.includes('Give your project a title.')} label={t('Title')} />
            <Cond ok={!state.problems.includes('Add a photo or a 3D model before publishing.')} label={t('A photo or a 3D model to show')} />
          </ul>
          {page.modelFailed && <Alert tone="info" title={t('A failed 3D conversion is fine')}>{t('The failed model is left out and the work is published with its photos.')}</Alert>}
          {state.problems.length > 0 && <div><LinkButton href={`/studio/projects/${state.id}`} variant="secondary">{t('Back to the work')}</LinkButton></div>}
        </section>
      )}
      {state.revision && state.revision.status !== 'ready' && <Alert tone="info" title={t('The new 3D model isn’t ready yet')}>{t('Everything else is published now. The model stays as it is until it’s converted.')}</Alert>}

      <div className="lf-pub__two">
        <List id="pub-shown" title={t('Visitors see')} rows={shownRows} />
        <List id="pub-own" title={t('Only you see')} rows={ownRows} />
      </div>

      {page.space && page.edit && <PublishScenes workId={state.id} space={page.space} edit={page.edit} busy={busy} approvedOnly={!!approval && (approval.gated || approval.held)} onHide3d={() => void permit('permissions.viewModel', 'nobody')} />}

      <div className="lf-pub__two">
        <section className="lf-pub__panel" aria-labelledby="pub-separate">
          <h2 id="pub-separate">{t('Choose separately')}</h2>
          {!page.space && <Toggle label={t('Spin it in 3D')} help={t('Display data is sent to the visitor’s browser. Turn it off to hide the shape.')} checked={state.values['permissions.viewModel'] !== 'nobody'} disabled={busy} onChange={(on) => void permit('permissions.viewModel', on ? page.viewModelOn : 'nobody')} />}
          <Toggle label={t('Download the source file')} help={t('Anyone can take the original model file as it is.')} checked={sourceShared} disabled={busy} onChange={(on) => void permit('permissions.sourceFile', on ? 'everyone' : 'not_shared')} />
          <Toggle label={t('Download the instructions PDF')} help={t('Visitors can save your instructions and the parts list (CSV).')} checked={state.values['permissions.allowDownloads'] === true} disabled={busy} onChange={(on) => void permit('permissions.allowDownloads', on)} />
        </section>
        <section className="lf-pub__panel lf-pub__who" aria-labelledby="pub-who">
          <h2 id="pub-who">{t.ctx('Who can see it', 'publish page')}</h2>
          <SegmentedControl aria-label={t.ctx('Who can see it', 'publish page')} value={audience} onValueChange={(v) => choose(v as Audience)}
            options={[{ value: 'private', label: t('Private') }, { value: 'unlisted', label: t.ctx('Link only', 'publish page') }, { value: 'public', label: t('Public') }]} />
          <p className="lf-caption">{t(audience === 'private' ? 'Private keeps it visible to you only.' : 'Public works show in Explore, search and your gallery. Link only opens for anyone who has the address and stays out of search.')}</p>
          <Checkbox label={t('I have the right to share these photos and this model')} checked={!state.needsRights || rights} disabled={!state.needsRights} onChange={(e) => setRights(e.target.checked)} />
        </section>
      </div>

      <div className="lf-pub__bar">
        {published && <Button variant="ghost" leadingIcon={<EyeOff size={16} />} disabled={busy} onClick={() => setAsking(true)}>{t.ctx('Unpublish…', 'publish page')}</Button>}
        <span className="lf-grow" />
        <LinkButton href={`/studio/projects/${state.id}`} variant="secondary">{t('Do it later')}</LinkButton>
        <Button variant="primary" loading={busy} disabled={!canPublish} leadingIcon={<Globe size={16} />} onClick={() => void publish()}>{published ? t('Replace with the changes') : t.ctx('Publish', 'publish page')}</Button>
      </div>

      <Dialog open={asking} onOpenChange={setAsking} size="sm" className="lf-confirm" title={t.ctx('Unpublish this work?', 'publish page')} description={t('Visitors can’t open this work from now on. Everything stays as a draft.')}
        footer={<><Button variant="ghost" onClick={() => setAsking(false)}>{t('Cancel')}</Button><Button variant="danger" loading={busy} leadingIcon={<EyeOff size={16} />} onClick={() => void unpublish()}>{t.ctx('Unpublish', 'publish page')}</Button></>}>
        <Alert tone="warning" icon={<TriangleAlert size={18} />} title={t('Copies people already saved can’t be taken back')}>{t('Search engines and share cards may keep showing it for a while.')}</Alert>
      </Dialog>
    </div>
  );
}

function Side({ label, cover, title, text, after }: { label: string; cover: string | null; title: string; text: string; after?: boolean }) {
  const t = useT();
  return (
    <figure className="lf-pub__side" data-after={after || undefined} data-testid={after ? 'pub-after' : 'pub-before'}>
      <figcaption className="lf-caption">{label}</figcaption>
      <div className="lf-pub__cover">{cover ? <img src={cover} alt="" /> : <span className="lf-caption">{t('No photo')}</span>}</div>
      <b>{title}</b>
      <p className="lf-caption">{text}</p>
    </figure>
  );
}

const PERMISSIONS: [DraftKey, string][] = [['permissions.viewModel', 'Spin it in 3D'], ['permissions.sourceFile', 'Download the source file'], ['permissions.allowDownloads', 'Download the instructions PDF']];
const FIELD: Record<string, string> = { title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', kind: 'Type', productionMethod: 'Production method', topics: 'Topics', designDiffNote: 'Differences from the design', designReference: 'For design reference' };

function valueText(t: T, key: string, v: unknown): string {
  if (key === 'kind') return t(v === 'buildable' ? 'Buildable' : 'Showcase');
  if (key === 'productionMethod') { const m = PRODUCTION_METHODS.find(([k]) => k === v); return m ? t(m[1]) : t('None'); }
  if (key === 'topics') return (v as string[]).map((x) => t(WORK_TOPICS.find(([k]) => k === x)?.[1] ?? x)).join(' · ') || t('None');
  if (key === 'designReference') return t(v ? 'Shown' : 'Not shown');
  return (Array.isArray(v) ? v.join(', ') : String(v ?? '')) || t('None');
}

function ChangeRow({ c, state, page }: { c: WorkChange; state: Data['state']; page: Data['page'] }) {
  const t = useT();
  let title = ''; let before = ''; let after = '';
  if (c.kind === 'text') { title = t(FIELD[c.key]!); before = valueText(t, c.key, state.live[c.key]); after = valueText(t, c.key, state.values[c.key]); }
  else if (c.kind === 'cover') title = t('Cover photo');
  else if (c.kind === 'photos') {
    title = t('Photos');
    const added = state.media?.added.length ?? 0; const removed = state.media?.removed.length ?? 0;
    after = added || removed ? t('{a} added, {r} removed', { a: added, r: removed }) : t('Order changed');
  } else if (c.kind === 'pdf') { title = t('Instructions'); after = t(state.media?.instructions === 'removed' ? 'PDF removed' : 'New PDF'); }
  else if (c.kind === 'story') { title = t('Story'); before = c.isNew ? t('Not published yet') : t('{n} story blocks', { n: page.story.before }); after = t('{n} story blocks', { n: page.story.after }); }
  else if (c.kind === 'version') { title = t('3D model'); after = state.revision ? `v${state.revision.number}` : ''; }
  else if (c.kind === 'display') { title = t('3D viewing settings'); after = t.ctx('Changed', 'publish page'); }
  else { title = t('Visitor permissions'); after = PERMISSIONS.filter(([k]) => state.values[k] !== state.live[k]).map(([, l]) => t(l)).join(' · ') || t.ctx('Changed', 'publish page'); }
  return (
    <li>
      <b>{title}</b>
      {c.kind === 'cover' && (
        <span className="lf-pub__thumbs">{page.cover.before && <img src={page.cover.before} alt={t('Cover before')} />}<ChevronRight size={14} aria-hidden />{page.cover.after && <img src={page.cover.after} alt={t('Cover after')} />}</span>
      )}
      {before && <span className="lf-caption">{t('Before: {value}', { value: before })}</span>}
      {after && <span className="lf-pub__after">{before ? t('After: {value}', { value: after }) : after}</span>}
    </li>
  );
}

type Row = { icon: LucideIcon; title: string; sub: string };
function List({ id, title, rows }: { id: string; title: string; rows: Row[] }) {
  return (
    <section className="lf-pub__panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>{rows.map((r) => <li key={r.title} className="lf-pub__row"><r.icon size={18} aria-hidden /><span><b>{r.title}</b>{r.sub && <span className="lf-caption">{r.sub}</span>}</span></li>)}</ul>
    </section>
  );
}

function Cond({ ok, label }: { ok: boolean; label: string }) {
  return <li><Checkbox label={label} checked={ok} disabled onChange={() => undefined} /></li>;
}

function Toggle({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="lf-pub__toggle">
      <span className="lf-grow"><b>{label}</b><span className="lf-caption">{help}</span></span>
      <Switch className="lf-pub__switch" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}
