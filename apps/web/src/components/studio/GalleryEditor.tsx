import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Eye, Globe, GripVertical, Lock, Monitor, Plus, QrCode, Share2, Smartphone, X } from 'lucide-react';
import { publishPortfolio, savePortfolioDraft, unpublishPortfolio } from '@/actions/portfolio';
import { useConfirm } from '@/components/Confirm';
import { Gallery } from '@/components/Gallery';
import Link from '@/components/Link';
import { PickWorkDialog, useSortable, type Work } from '@/components/studio/Portfolio';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { useSiteHost } from '@/lib/root';
import { CREATOR_SPACE_LIMITS } from '@api/lib/creator-space-config';
import { resolveGallery, sameContent, type SectionId } from '@api/lib/portfolio-content';
import type { load } from '@api/loaders/studio-portfolio';
import { profileHref } from '@api/lib/view';
import { Button, Field, IconButton, Input, NativeSelect, SegmentedControl, Switch, Tag, Textarea, useToast } from '@/ui';
import '@/styles/gallery-editor.css';

// Studio › 전시관 (A02, CREATOR_SPACE_ENABLED). 초안은 고치는 대로 저장하고(방문자에게는 안 보인다), 게시해야 공개 프로필이 바뀐다.
// 이름 · 사진 · 소개 · 링크 · 작품 순서는 '작가 소개' 안의 예전 화면 그대로. 게시한 전시관의 이름 · 소개 · 링크 · 공개 시리즈는 게시할 때의 것이고, 사진 · 작품 순서는 저장하면 바로 보인다

type Data = Awaited<ReturnType<typeof load>>;
type Space = NonNullable<Data['space']>;
type Open = SectionId | 'author' | null;
const LIMITS = CREATOR_SPACE_LIMITS.portfolio;
const TITLES: Record<SectionId, string> = { start: 'Signature work and starting point', intro: 'About and philosophy', featured: 'Signature collection', series: 'Series', exhibitions: 'Exhibitions', works: 'Every work' };
const VISIBILITY: Record<string, string> = { public: 'Public', unlisted: 'Link-only', private: 'Private' };

export function GalleryEditor({ d, space, profile }: { d: Data; space: Space; profile: ReactNode }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm(); const host = useSiteHost();
  const [draft, setDraft] = useState(space.draft);
  const [save, setSave] = useState<'saved' | 'saving' | string>('saved'); // 그 밖의 글자 = 저장하지 못한 이유
  const [open, setOpen] = useState<Open>('start');
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [picking, setPicking] = useState<'start' | 'featured' | null>(null);
  const [busy, setBusy] = useState(false);
  const saved = useRef(space.draft); const latest = useRef(draft); latest.current = draft;
  // 저장 · 게시는 차례로 보낸다 — 앞 요청이 돌려준 새 판을 다음 것이 실어야 제 저장끼리 부딪히지 않는다
  const version = useRef(space.version); const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [stale, setStale] = useState(false);
  const send = (run: (at: string) => ReturnType<typeof savePortfolioDraft>) => {
    const next = queue.current.then(async () => {
      const r = await run(version.current);
      if (r.version) version.current = r.version;
      setStale(!!r.stale);
      return r;
    });
    queue.current = next.catch(() => {});
    return next;
  };
  const flush = async () => {
    const next = latest.current;
    if (sameContent(next, saved.current)) return;
    setSave('saving');
    const r = await send((at) => savePortfolioDraft(next, at)).catch(() => ({ ok: false, error: 'Couldn’t save. Check your connection and try again.' }));
    if (!r.ok) { setSave(r.error ?? 'Couldn’t save. Check your connection and try again.'); return; }
    saved.current = next; setSave('saved');
  };
  // 고치고 잠깐 멈추면 저장, 화면을 떠날 때 남은 것도
  useEffect(() => { if (sameContent(draft, saved.current)) return; const id = setTimeout(flush, 600); return () => clearTimeout(id); }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 고친 뒤 저장을 기다리는 동안도 '저장하는 중' — 그때 창을 닫으면 묻는다
  const unsaved = !sameContent(draft, saved.current);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const status = save === 'saved' && unsaved ? 'saving' : save;

  const published = space.published;
  const changed = !published || space.liveChanged || !sameContent(draft, published);
  const path = profileHref(space.head);
  const view = resolveGallery(space.base, draft);
  const byId = new Map(space.base.works.map((w) => [w.id, w]));
  const pickable = d.works as Work[];

  const publish = async () => {
    setBusy(true);
    const next = latest.current;
    const r = await send((at) => publishPortfolio(next, at));
    setBusy(false);
    if (!r.ok) { toast({ title: t(r.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
    saved.current = next; setSave('saved');
    toast({ title: t('Gallery published'), tone: 'success' });
    router.refresh();
  };
  const unpublish = async () => {
    if (!await confirm({ title: t('Take the gallery down?'), description: t('Your public page goes back to the plain profile. Your draft stays here.'), confirmLabel: t('Take down') })) return;
    const r = await send(unpublishPortfolio);
    if (!r.ok) { toast({ title: t(r.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
    toast({ title: t('Gallery taken down'), tone: 'success' }); router.refresh();
  };

  const patch = (p: Partial<typeof draft>) => setDraft((x) => ({ ...x, ...p }));
  const move = (i: number, by: number) => setDraft((x) => { const s = [...x.sections]; const [one] = s.splice(i, 1); s.splice(i + by, 0, one!); return { ...x, sections: s }; });
  const sortable = useSortable('gallery-sections', draft.sections, (sections) => patch({ sections }));
  const hide = (id: SectionId, hidden: boolean) => setDraft((x) => ({ ...x, sections: x.sections.map((s) => (s.id === id ? { ...s, hidden } : s)) }));

  const summary: Record<SectionId, string> = {
    start: t('One work, shown large'),
    intro: t('{n} texts · {m} interests', { n: [space.head.bio, draft.philosophy].filter(Boolean).length, m: draft.interests.length }),
    featured: t('{n} works picked', { n: view.featured.length }),
    series: t('{n} public series', { n: space.base.series.length }),
    exhibitions: t('{n} public records', { n: space.base.exhibitions.length }),
    works: t('{n} public works', { n: space.base.works.length }),
  };

  const body: Record<SectionId, () => ReactNode> = {
    start: () => {
      const hero = view.hero; const scenes = hero ? space.base.scenes[hero.work.id] ?? [] : [];
      if (!hero) return <p className="lf-caption">{t('Publish a work to show it large here.')}</p>;
      return (<>
        <div className="lf-ge-pick">
          {hero.work.coverUrl && <img src={hero.work.coverUrl} alt="" />}
          <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{hero.work.title}</b><span className="lf-caption">{draft.startPoint?.projectId === hero.work.id ? t('Signature work') : t('Your newest public work (not chosen yet)')}</span></span>
          <Button variant="secondary" onClick={() => setPicking('start')}>{t('Change')}</Button>
        </div>
        {scenes.length ? (
          <Field label={t('Starting scene')}>
            <NativeSelect value={draft.startPoint?.projectId === hero.work.id ? draft.startPoint.viewpointId ?? '' : ''} onChange={(e) => patch({ startPoint: { projectId: hero.work.id, ...(e.currentTarget.value ? { viewpointId: e.currentTarget.value } : {}) } })}>
              <option value="">{t('No starting scene')}</option>
              {scenes.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.title}</option>)}
            </NativeSelect>
          </Field>
        ) : <p className="lf-caption">{t('Publish a web tour on this work to choose a starting scene.')}</p>}
      </>);
    },
    intro: () => <Intro draft={draft} patch={patch} />,
    featured: () => {
      const ids = draft.featuredIds;
      const swap = (i: number, by: number) => { const s = [...ids]; const [one] = s.splice(i, 1); s.splice(i + by, 0, one!); patch({ featuredIds: s }); };
      return (<>
        <ul className="lf-ge-list" aria-label={t('Signature collection')}>{ids.map((id, i) => {
          const w = byId.get(id); const title = w?.title ?? pickable.find((x) => x.id === id)?.title ?? '';
          return (
            <li key={id} className="lf-ge-pick">
              {w?.coverUrl && <img src={w.coverUrl} alt="" />}
              <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{title}</b>{!w && <span className="lf-caption">{t('Not public — visitors don’t see it')}</span>}</span>
              <IconButton variant="ghost" size="md" aria-label={t('Move {title} up', { title })} icon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => swap(i, -1)} />
              <IconButton variant="ghost" size="md" aria-label={t('Move {title} down', { title })} icon={<ArrowDown size={16} />} disabled={i === ids.length - 1} onClick={() => swap(i, 1)} />
              <IconButton variant="ghost" size="md" aria-label={t('Remove {title} from featured', { title })} icon={<X size={16} />} onClick={() => patch({ featuredIds: ids.filter((x) => x !== id) })} />
            </li>
          );
        })}</ul>
        <div><Button variant="secondary" leadingIcon={<Plus size={16} />} disabled={!space.base.works.length} onClick={() => setPicking('featured')}>{t('Choose works')}</Button></div>
      </>);
    },
    series: () => <Owned list={space.series} create={`${STUDIO_PORTFOLIO_PATH}/series/new`} base={`${STUDIO_PORTFOLIO_PATH}/series`} newLabel={t('New series')} empty={t('No series yet.')} />,
    exhibitions: () => <Owned list={space.exhibitions} create={`${STUDIO_PORTFOLIO_PATH}/exhibitions/new`} base={`${STUDIO_PORTFOLIO_PATH}/exhibitions`} newLabel={t('New exhibition record')} empty={t('No exhibition records yet.')} />,
    works: () => (<>
      <p className="lf-caption">{t('Every public work appears here. Change their order in “About the artist”.')}</p>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <Button variant="secondary" onClick={() => setOpen('author')}>{t('Change the order')}</Button>
        <Link href="/studio/projects" className="ult-button" data-variant="ghost" data-size="md"><span className="ult-button__label">{t('Manage works')}</span></Link>
      </div>
    </>),
  };

  const actions = <>
    <span className="lf-gal-head__main"><Button variant="primary" leadingIcon={<Plus size={16} />}>{t('Follow')}</Button></span>
    <Button variant="secondary" leadingIcon={<Share2 size={16} />}>{t('Share')}</Button>
  </>;
  const publishLabel = !published ? t('Publish gallery') : changed ? t('Publish the changes') : t('Up to date');
  const visitor = <Link href={`${path}?preview=draft`} className="ult-button lf-ge-visit" data-variant="secondary" data-size="md"><span className="ult-button__icon" aria-hidden><Eye size={16} /></span><span className="ult-button__label">{t('View as a visitor')}</span></Link>;
  const publishButton = <Button variant="primary" leadingIcon={<Globe size={16} />} loading={busy} disabled={!changed} onClick={publish}>{publishLabel}</Button>;

  return (
    <div className="lf-ge" data-tab={tab}>
      <div className="lf-ge-mhead">
        <Link href="/studio" className="lf-ge-mhead__btn" aria-label={t('Back to Studio')}><ArrowLeft size={20} /></Link>
        <h1 className="lf-ge-mhead__title">{t('Edit gallery')}</h1>
        <Link href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=profile`} className="lf-ge-mhead__btn" aria-label={t('QR label')}><QrCode size={20} /></Link>
      </div>
      <header className="lf-ge-head">
        <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
          <h1 className="lf-title lf-ge-title">{t('Edit gallery')}</h1>
          <div className="lf-row lf-row--wrap" style={{ gap: 10, alignItems: 'center' }}>
            <span className="lf-muted lf-ge-url">{host}{path}</span>
            <span role="status">{!published ? <Tag color="neutral">{t('Not published yet')}</Tag> : changed ? <Tag color="warning"><AlertTriangle size={12} aria-hidden /> {t('Changes since publishing')}</Tag> : <Tag color="success">{t('Up to date')}</Tag>}</span>
            {published && <button type="button" className="lf-link lf-ge-down" onClick={unpublish}>{t('Take down')}</button>}
          </div>
        </div>
        <div className="lf-ge-head__actions">
          <Link href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=profile`} className="ult-button" data-variant="secondary" data-size="md"><span className="ult-button__icon" aria-hidden><QrCode size={16} /></span><span className="ult-button__label">{t('QR label')}</span></Link>
          {visitor}
          {publishButton}
        </div>
      </header>

      <div className="lf-ge-tabs"><SegmentedControl aria-label={t('Edit gallery')} value={tab} onValueChange={(v) => setTab(v as 'edit' | 'preview')} options={[{ value: 'edit', label: t('Edit') }, { value: 'preview', label: t('Visitor preview') }]} /></div>

      <div className="lf-ge-grid">
        <section className="lf-ge-col" aria-labelledby="ge-order" data-ge="edit">
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
            <h2 id="ge-order" className="lf-h2">{t('Section order')}</h2>
            {status === 'saved' ? <span className="lf-caption" role="status">{changed ? t('Saved · visitors don’t see it yet') : t('Saved')}</span>
              : status === 'saving' ? <span className="lf-caption" role="status">{t('Saving…')}</span>
              : <span className="lf-caption lf-ge-failed" role="alert">{t(status)} {!stale && <button type="button" className="lf-link" onClick={flush}>{t('Retry')}</button>}</span>}
          </div>

          <div className="lf-ge-card" data-open={open === 'author' || undefined}>
            <div className="lf-ge-card__head">
              <button type="button" className="lf-ge-card__title" aria-expanded={open === 'author'} onClick={() => setOpen(open === 'author' ? null : 'author')}><b>{t('About the artist')}</b><span className="lf-caption">{t('Name · one line · links')}</span></button>
              <span className="lf-caption lf-row" style={{ gap: 6 }}><Lock size={14} aria-hidden />{t('Fixed at the top')}</span>
            </div>
            <div className="lf-ge-card__body" hidden={open !== 'author'}>
              <Field label={t('One-line introduction')} optional><Input value={draft.tagline} maxLength={LIMITS.tagline} onChange={(e) => patch({ tagline: e.currentTarget.value })} /></Field>
              <p className="lf-caption">{published ? t('The fields below are your profile. Your gallery shows a new name, introduction and links after you publish. Photos and the work order change right away.') : t('The fields below are your profile. Saving them changes your public page right away.')}</p>
              {profile}
            </div>
          </div>

          <ol className="lf-ge-sections" aria-label={t('Section order')}>
            {draft.sections.map((s, i) => {
              const name = t(TITLES[s.id]); const on = open === s.id;
              return (
                <li key={s.id} {...sortable.row(i)} className="lf-ge-card" data-open={on || undefined} data-hidden={s.hidden || undefined}>
                  <div className="lf-ge-card__head">
                    <button {...sortable.grip(i, t('Move {title}', { title: name }))}><GripVertical size={16} aria-hidden /></button>
                    <button type="button" className="lf-ge-card__title" aria-expanded={on} onClick={() => setOpen(on ? null : s.id)}><b>{name}</b><span className="lf-caption">{summary[s.id]}</span></button>
                    <div className="lf-ge-card__ctl">
                      <IconButton variant="ghost" size="md" aria-label={t('Move {title} up', { title: name })} icon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => move(i, -1)} />
                      <IconButton variant="ghost" size="md" aria-label={t('Move {title} down', { title: name })} icon={<ArrowDown size={16} />} disabled={i === draft.sections.length - 1} onClick={() => move(i, 1)} />
                      <span className="lf-ge-switch"><Switch checked={!s.hidden} aria-label={t('Show {title}', { title: name })} onChange={(e) => hide(s.id, !e.target.checked)} /></span>
                    </div>
                  </div>
                  {on && <div className="lf-ge-card__body">{body[s.id]()}</div>}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="lf-ge-col lf-ge-previewcol" aria-labelledby="ge-preview" data-ge="preview">
          <div className="lf-row lf-row--between lf-row--wrap lf-ge-previewhead" style={{ gap: 8 }}>
            <h2 id="ge-preview" className="lf-h2">{t('Visitor preview')}</h2>
            <SegmentedControl aria-label={t('Preview size')} value={device} onValueChange={(v) => setDevice(v as 'desktop' | 'phone')} options={[{ value: 'desktop', label: <span className="lf-row" style={{ gap: 6 }}><Monitor size={14} aria-hidden />{t('Desktop')}</span> }, { value: 'phone', label: <span className="lf-row" style={{ gap: 6 }}><Smartphone size={14} aria-hidden />{t('Phone')}</span> }]} />
          </div>
          <Frame width={device === 'phone' ? 390 : 1200}><Gallery p={space.head} view={view} actions={actions} /></Frame>
        </section>
      </div>

      <div className="lf-ge-bar" role="region" aria-label={t('Publish')}>{visitor}{publishButton}</div>

      {picking === 'featured' && <PickWorkDialog works={pickable} initial={draft.featuredIds} max={LIMITS.featured} title="Choose works" onCancel={() => setPicking(null)} onDone={(ids) => { patch({ featuredIds: ids }); setPicking(null); }} />}
      {picking === 'start' && <PickWorkDialog works={pickable} initial={draft.startPoint ? [draft.startPoint.projectId] : []} max={1} title="Choose the signature work" onCancel={() => setPicking(null)}
        onDone={(ids) => { patch({ startPoint: ids[0] ? (ids[0] === draft.startPoint?.projectId ? draft.startPoint : { projectId: ids[0] }) : null }); setPicking(null); }} />}
    </div>
  );
}

/** 방문자 화면을 제 폭(1200 · 390)으로 그린 뒤 칸에 맞게 줄인다. 누를 수는 없다 */
function Frame({ width, children }: { width: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null); const [zoom, setZoom] = useState(0.5); const t = useT();
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { if (el.clientWidth) setZoom(Math.min(1, el.clientWidth / width)); };
    const o = new ResizeObserver(fit); o.observe(el); fit();
    return () => o.disconnect();
  }, [width]);
  return (
    <div className="lf-ge-frame" ref={box} role="region" aria-label={t('Preview of the visitor page')} tabIndex={0}>
      <div inert style={{ width, zoom, margin: '0 auto' }}>{children}</div>
    </div>
  );
}

function Intro({ draft, patch }: { draft: Space['draft']; patch: (p: Partial<Space['draft']>) => void }) {
  const t = useT(); const [word, setWord] = useState('');
  const full = draft.interests.length >= LIMITS.interests;
  const add = () => { const w = word.trim(); if (!w || full) return; if (!draft.interests.includes(w)) patch({ interests: [...draft.interests, w] }); setWord(''); };
  return (<>
    <Field label={t('Creative philosophy')} optional><Textarea rows={4} maxLength={LIMITS.philosophy} value={draft.philosophy} onChange={(e) => patch({ philosophy: e.currentTarget.value })} /></Field>
    <div className="lf-ge-add">
      <Field label={t('Topics of interest')} optional><Input value={word} maxLength={LIMITS.interestLength} onChange={(e) => setWord(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} /></Field>
      <Button variant="secondary" disabled={!word.trim() || full} onClick={add}>{t('Add')}</Button>
    </div>
    {draft.interests.length > 0 && <ul className="lf-ge-chips" aria-label={t('Topics of interest')}>{draft.interests.map((i) => <li key={i}><button type="button" className="lf-ge-chip" aria-label={t('Remove {title}', { title: i })} onClick={() => patch({ interests: draft.interests.filter((x) => x !== i) })}>{i}<X size={14} aria-hidden /></button></li>)}</ul>}
    <p className="lf-caption">{t('Your introduction text and links are in “About the artist”.')}</p>
  </>);
}

function Owned({ list, create, base, newLabel, empty }: { list: { id: string; title: string; visibility: string }[]; create: string; base: string; newLabel: string; empty: string }) {
  const t = useT();
  return (<>
    {list.length ? <ul className="lf-ge-list">{list.map((x) => (
      <li key={x.id}><Link href={`${base}/${x.id}`} className="lf-ge-row"><span className="lf-clamp1">{x.title}</span><Tag color={x.visibility === 'public' ? 'info' : 'neutral'}>{t(VISIBILITY[x.visibility] ?? x.visibility)}</Tag></Link></li>
    ))}</ul> : <p className="lf-caption">{empty}</p>}
    <div><Link href={create} className="ult-button" data-variant="secondary" data-size="md"><span className="ult-button__icon" aria-hidden><Plus size={16} /></span><span className="ult-button__label">{newLabel}</span></Link></div>
  </>);
}
