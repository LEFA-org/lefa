// 전시 구성 (S03) · 게시 전 확인 (S04), /studio/projects/:id/story. 작품 주인만. CREATOR_SPACE_ENABLED가 꺼져 있으면 404.
// 넓으면 블록 목록 · 방문자 미리보기 · 고른 블록 편집 세 칸, 휴대폰은 편집 | 방문자 미리보기 탭. 고친 뒤 2초 지나면 저장하고, 다른 탭이 먼저 저장했으면 덮어쓰지 않고 알린다
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Check, ChevronRight, Columns2, Copy, Eye, FileText, Globe, Image as ImageIcon, Layers, Link2, Lock, Map as MapIcon, Pencil, Play, Plus, QrCode, Quote, RefreshCw, Rotate3d, Trash2, Upload, ZoomIn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Dialog, DropdownMenu, IconButton, Input, MenuItem, NativeSelect, SegmentedControl, Switch, Tag, Textarea, useToast } from 'ultima-ds';
import { saveStory, saveStoryCopies, unpublishStory, uploadStoryPhoto } from '@/actions/stories';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { CoverPanel } from '@/components/story/edit/CoverPanel';
import { PreviewFrame, type PreviewSize } from '@/components/story/edit/PreviewFrame';
import { RelatedPreview } from '@/components/story/edit/RelatedPreview';
import { SeriesLinkPanel } from '@/components/story/edit/SeriesLinkPanel';
import { blockTitle, Shot, StoryView } from '@/components/story/StoryView';
import { ComparePanel } from '@/components/story/edit/ComparePanel';
import { TourPanel } from '@/components/story/edit/TourPanel';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { useNarrow } from '@/components/tour/TourBlock';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-project-story';
import type { StoryFiles } from '@api/lib/story';
import {
  POINT_TYPES, STORY_AUTOSAVE_MS, STORY_LIMITS, STORY_TYPE_LABEL, STORY_TYPES, visibleStory,
  type StoryBlockContent, type StoryData, type StoryDoc, type StoryPoint, type StoryType,
} from '@api/lib/story-config';
import '@/styles/story.css';

export const clientLoader = apiClientLoader<typeof load>('studio-project-story');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Story');

const ICON: Record<StoryType, typeof Quote> = { statement: Quote, tour: Rotate3d, scene: MapIcon, detail: ZoomIn, technique: Layers, journal: FileText, compare: Columns2, video: Play, related: Link2 };
const uid = () => crypto.randomUUID();
const move = <X,>(list: X[], from: number, to: number) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x!); return next; };
const newPoint = (p: Partial<StoryPoint> = {}): StoryPoint => ({ id: uid(), title: '', description: '', alt: '', mediaId: null, focus: null, ...p });
const newBlock = (type: StoryType): StoryBlockContent => ({
  id: uid(), type, hidden: false,
  data: { title: '', ...(type === 'journal' ? { entries: [] } : type === 'related' || type === 'tour' ? {} : { text: '' }), ...(type === 'tour' ? { web: true, model: true, first: 'web' as const } : {}), ...(POINT_TYPES.includes(type) ? { points: [] } : {}), ...(type === 'compare' ? { beforeMediaId: null, afterMediaId: null } : {}), ...(type === 'video' ? { mediaId: null } : {}) },
});
/** 사본: 블록 · 장면 id를 새로 (감상은 원래 장면에 남는다) */
const copyBlock = (b: StoryBlockContent): StoryBlockContent => ({
  ...b, id: uid(), data: { ...b.data, ...(b.data.points ? { points: b.data.points.map((p) => ({ ...p, id: uid() })) } : {}), ...(b.data.entries ? { entries: b.data.entries.map((e) => ({ ...e, id: uid() })) } : {}) },
});

function summary(t: T, b: StoryBlockContent): string {
  const d = b.data;
  const parts = b.type === 'statement' ? [t.ctx('Text', 'story'), t('{n} characters', { n: (d.text ?? '').length })]
    : POINT_TYPES.includes(b.type) ? [t.ctx('{n} scenes', 'story', { n: d.points?.length ?? 0 })]
    : b.type === 'journal' ? [t('{n} chosen entries', { n: d.entries?.length ?? 0 })]
    : b.type === 'compare' ? [t('{n} comparison', { n: d.beforeMediaId && d.afterMediaId ? 1 : 0 }), t('{n} descriptions', { n: [d.beforeText, d.afterText].filter((x) => x?.trim()).length })]
    : b.type === 'tour' ? [...(d.web !== false ? [t('Web tour')] : []), ...(d.model !== false ? [t('Look around in 3D')] : [])]
    : b.type === 'video' ? [t(d.mediaId ? 'One video' : 'No video yet')]
    : [t('Series · exhibitions')];
  return (b.hidden ? [t('Hidden'), ...parts] : parts).join(' · ');
}

type Status = 'idle' | 'saving' | 'error' | 'conflict';

export default function StudioStory() {
  const d = useLoaderData<typeof clientLoader>();
  return <Editor key={d.work.id} />;
}

function Editor() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm(); const narrow = useNarrow();
  const [doc, setDoc] = useState<StoryDoc>(d.draft);
  const [files, setFiles] = useState<StoryFiles>(d.files);
  const [library, setLibrary] = useState(d.library);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(d.draft));
  const version = useRef(d.version);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(d.draft.blocks[0]?.id ?? null);
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [editing, setEditing] = useState(false); // 휴대폰: 블록 편집 칸을 펼쳤는지
  const [size, setSize] = useState<PreviewSize | null>(null);
  const previewSize = size ?? (narrow ? 'phone' : 'desktop');
  // 대표 이미지에서 올리거나 다듬은 사진도 블록의 사진 고르기에 바로 나온다
  useEffect(() => { setFiles((f) => ({ ...f, ...d.files })); setLibrary((l) => [...new Set([...d.library, ...l])]); }, [d.files, d.library]);
  const json = JSON.stringify(doc);
  const dirty = json !== savedJson;
  const guard = useUnsavedGuard(dirty);
  const saving = useRef<Promise<boolean> | null>(null);
  const latest = useRef(json); latest.current = json;
  const savedRef = useRef(savedJson); savedRef.current = savedJson;

  /** 지금 내용을 저장한다. 성공하면 true. 저장 중이면 그 저장을 기다린 뒤 남은 것을 저장한다 */
  async function save(): Promise<boolean> {
    if (saving.current) { await saving.current; }
    const sent = latest.current;
    if (sent === savedRef.current) return true;
    const run = (async () => {
      setStatus('saving');
      try {
        const r = await saveStory(d.work.id, JSON.parse(sent), version.current);
        if ('ok' in r) {
          version.current = r.version; savedRef.current = sent; setSavedJson(sent); setStatus('idle');
          if (d.publishedAt) router.refresh(); // 게시본과 달라졌는지는 서버가 견준다
          return true;
        }
        setError(r.error); setStatus(r.code === 'CONFLICT' ? 'conflict' : 'error'); return false;
      } catch { setError('Could not save'); setStatus('error'); return false; }
    })();
    saving.current = run;
    try { return await run; } finally { saving.current = null; }
  }
  useEffect(() => {
    if (!dirty || status === 'saving' || status === 'conflict') return;
    const timer = setTimeout(() => void save(), STORY_AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [json, dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  const blocks = doc.blocks;
  const block = blocks.find((b) => b.id === selected) ?? null;
  const setBlocks = (next: StoryBlockContent[]) => { setDoc({ blocks: next }); setStatus((s) => (s === 'error' ? 'idle' : s)); };
  const patch = (id: string, data: Partial<StoryData>) => setBlocks(blocks.map((b) => (b.id === id ? { ...b, data: { ...b.data, ...data } } : b)));
  const add = (type: StoryType) => {
    if (blocks.length >= STORY_LIMITS.blocks) { toast({ title: t('You can’t add more blocks.'), tone: 'info' }); return; }
    const b = newBlock(type); setBlocks([...blocks, b]); setSelected(b.id); setEditing(true);
  };
  const remove = async (b: StoryBlockContent) => {
    if (!(await confirm({ title: t('Delete this block?'), description: t('Thoughts left on its scenes are no longer shown.'), confirmLabel: t('Delete') }))) return;
    setBlocks(blocks.filter((x) => x.id !== b.id)); if (selected === b.id) { setSelected(null); setEditing(false); }
  };
  const upload = async (file: File): Promise<string | null> => {
    const form = new FormData(); form.set('file', file);
    const r = await uploadStoryPhoto(d.work.id, form);
    if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return null; }
    setFiles((f) => ({ ...f, [r.file.id]: r.file })); setLibrary((l) => [r.file.id, ...l]);
    return r.file.id;
  };

  // 어긋났을 때 '사본으로 저장': 이 탭에서 새로 만들거나 고친 블록만 숨긴 사본으로 붙인다 (다른 탭이 저장한 것은 그대로)
  const [copying, setCopying] = useState(false);
  const mine = () => {
    const base = new Map((JSON.parse(savedJson) as StoryDoc).blocks.map((b) => [b.id, JSON.stringify(b)]));
    return doc.blocks.filter((b) => b.type !== 'tour' && base.get(b.id) !== JSON.stringify(b)); // 투어 블록은 하나라 사본을 만들지 않는다
  };
  const keepCopy = async () => {
    setCopying(true);
    const copies = mine().map((b) => { const c = copyBlock(b); return { ...c, hidden: true, data: { ...c.data, title: `${blockTitle(t, b)}${t(' (copy)')}`.slice(0, STORY_LIMITS.title) } }; });
    const r = await saveStoryCopies(d.work.id, { blocks: copies }).catch(() => null);
    if (r && 'ok' in r) { guard.markSaving(); location.reload(); return; }
    setCopying(false);
    toast({ title: t(r?.error ?? 'Couldn’t make the copy. Try again.'), tone: 'danger' });
  };
  const canCopy = status === 'conflict' && mine().length > 0;

  const published = !!d.publishedAt;
  const differs = published && (d.differs || dirty || d.edit.coverPending);
  // 게시 확인 · 게시는 S04 화면에서 (작품의 글 · 사진과 함께 한 번에)
  const openCheck = async () => { if (!(await save())) return; guard.markSaving(); router.push(`/studio/projects/${d.work.id}/publish`); };
  const unpublish = async () => {
    if (!(await confirm({ title: t('Unpublish this story?'), description: t('The work page goes back to how it looked before. Your draft stays here.'), confirmLabel: t('Unpublish story') }))) return;
    const r = await unpublishStory(d.work.id);
    if (!('ok' in r)) toast({ title: t(r.error), tone: 'danger' });
    else { toast({ title: t('Story unpublished'), tone: 'success' }); setView('edit'); router.refresh(); }
  };

  const state = status === 'saving' ? t('Saving…') : status === 'conflict' || status === 'error' ? t('Not saved') : dirty ? t.ctx('Editing', 'story')
    : published ? (differs ? t('Published · changes not published yet') : t.ctx('Published', 'story')) : t('Saved · not published');
  const stateTag = <span data-testid="story-status" role="status"><Tag color={status === 'conflict' || status === 'error' ? 'danger' : published && !differs ? 'success' : 'neutral'} dot={false}>{!dirty && status === 'idle' && <Check size={12} aria-hidden />} {state}</Tag></span>;
  const problem = status === 'conflict'
    ? <Alert tone="warning" title={t('This story was saved somewhere else. Reload to get the latest version.')} data-testid="story-conflict" actions={<>
      {canCopy && <Button size="sm" variant="primary" loading={copying} onClick={() => void keepCopy()}>{t('Save as a copy')}</Button>}
      <Button size="sm" variant="secondary" disabled={copying} onClick={() => { guard.markSaving(); location.reload(); }}>{t('Reload')}</Button>
    </>}>{canCopy ? t('This tab stopped saving so it won’t overwrite the other one. “Save as a copy” adds the blocks you changed here to the saved story as hidden blocks. Reload drops your changes.') : t('This tab stopped saving so it won’t overwrite the other one. What you changed here is lost when you reload.')}</Alert>
    : status === 'error' ? <Alert tone="danger" title={t(error)} actions={<Button size="sm" variant="secondary" onClick={() => void save()}>{t('Try again')}</Button>}>{null}</Alert> : null;

  const cover = (
    <div className="lf-story__cover" data-selected={(view === 'edit' && !narrow && !block) || undefined}>
      {d.work.cover && <img src={d.work.cover} alt="" />}
      <b>{d.work.title}</b>
      <span className="lf-caption">{d.work.creator} · {d.work.year}</span>
    </div>
  );
  const shown = visibleStory(doc);
  const preview = (
    <div className="lf-story lf-story--preview" data-testid="story-preview">
      {cover}
      <StoryView blocks={shown.blocks} files={files} projectId={d.work.id} preview selected={view === 'edit' ? selected : null}
        tour={{ web: d.tour.web?.view ?? null, model: d.tour.model?.everyone ? () => <p className="lf-shot lf-muted" style={{ display: 'grid', placeItems: 'center', padding: 16 }}>{t('You can turn the 3D model on the work page.')}</p> : null }} />
      <RelatedPreview related={d.related} selected={view === 'edit' && block?.type === 'related'} />
    </div>
  );
  const crumbs = (
    <nav className="lf-mcrumbs lf-rd-crumbs" aria-label={t('Breadcrumb')}>
      <Link href="/studio/projects">{t('Works')}</Link><ChevronRight size={14} aria-hidden />
      <Link href={`/studio/projects/${d.work.id}`}>{d.work.title}</Link><ChevronRight size={14} aria-hidden />
      <span aria-current="page">{t('Story')}</span>
    </nav>
  );
  const checkButton = <Button variant="primary" style={narrow ? { width: '100%' } : undefined} leadingIcon={<Globe size={16} />} disabled={status === 'conflict'} onClick={() => void openCheck()}>{t('Check before publishing')}</Button>;

  const list = (
    <section className="lf-se-story__list" aria-label={t('Blocks')}>
      <div className="lf-row lf-row--between">
        <h2 className="lf-h2">{narrow ? t('Blocks {n}', { n: blocks.length + 1 }) : t('Blocks')}</h2>
        <DropdownMenu aria-label={t('Add block')} width={240} trigger={<Button variant="secondary" size="sm" leadingIcon={<Plus size={16} />}>{t('Add block')}</Button>}>
          {STORY_TYPES.filter((type) => type !== 'tour' || !blocks.some((b) => b.type === 'tour')).map((type) => { const Icon = ICON[type]; return <MenuItem key={type} icon={<Icon size={16} />} onClick={() => add(type)}>{t(STORY_TYPE_LABEL[type])}</MenuItem>; })}
        </DropdownMenu>
      </div>
      <div className="lf-se-story__card" data-fixed data-on={(narrow ? selected === 'cover' : !block) || undefined}>
        <button type="button" className="lf-se-story__cardhead" aria-pressed={narrow ? selected === 'cover' : !block} onClick={() => setSelected('cover')}>
          <ImageIcon size={20} aria-hidden />
          <span className="lf-grow"><b>{t('Cover and artist')}</b><span className="lf-caption">{t('The work’s cover · title')}</span></span>
          <span className="lf-caption lf-row" style={{ gap: 4 }}><Lock size={14} aria-hidden />{t('Always on top')}</span>
        </button>
        {narrow && selected === 'cover' && <Button variant="soft" style={{ width: '100%' }} leadingIcon={<Pencil size={16} />} onClick={() => { setEditing(true); window.scrollTo(0, 0); }}>{t('Edit this block')}</Button>}
      </div>
      <ol>
        {blocks.map((b, i) => {
          const Icon = ICON[b.type]; const name = b.type === 'tour' ? t('Tour block') : blockTitle(t, b); const on = selected === b.id;
          return (
            <li key={b.id} className="lf-se-story__card" data-on={on || undefined} data-hidden={b.hidden || undefined} data-testid="story-block">
              <button type="button" className="lf-se-story__cardhead" aria-pressed={on} onClick={() => setSelected(b.id)}>
                <Icon size={20} aria-hidden />
                <span className="lf-grow"><b>{name}</b><span className="lf-caption">{summary(t, b)}</span></span>
              </button>
              <div className="lf-se-story__tools">
                <IconButton variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name })} disabled={i === 0} onClick={() => setBlocks(move(blocks, i, i - 1))} />
                <IconButton variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name })} disabled={i === blocks.length - 1} onClick={() => setBlocks(move(blocks, i, i + 1))} />
                <IconButton variant="ghost" icon={<Copy size={16} />} aria-label={t('Duplicate {name}', { name })} disabled={b.type === 'tour' || blocks.length >= STORY_LIMITS.blocks} onClick={() => { const c = copyBlock(b); setBlocks([...blocks.slice(0, i + 1), c, ...blocks.slice(i + 1)]); setSelected(c.id); }} />
                <IconButton variant="ghost" icon={<Trash2 size={16} />} aria-label={t('Delete {name}', { name })} onClick={() => void remove(b)} />
                <label className="lf-se-story__switch"><Switch checked={!b.hidden} aria-label={t('Show {name}', { name })} onChange={(e) => { const hide = !e.target.checked; setBlocks(blocks.map((x) => (x.id === b.id ? { ...x, hidden: hide } : x))); }} /></label>
              </div>
              {narrow && on && <Button variant="soft" style={{ width: '100%' }} leadingIcon={<Pencil size={16} />} onClick={() => { setEditing(true); window.scrollTo(0, 0); }}>{b.type === 'tour' ? t('Tour block settings') : POINT_TYPES.includes(b.type) ? t('Edit {n} scenes', { n: b.data.points?.length ?? 0 }) : t('Edit this block')}</Button>}
            </li>
          );
        })}
      </ol>
      {!blocks.length && <p className="lf-caption">{t('The cover and title are enough to start. Add blocks only if you want to say more.')}</p>}
    </section>
  );

  const panel = !block ? <CoverPanel workId={d.work.id} cover={d.work.cover} edit={d.edit} />
    : block.type === 'tour' ? <TourPanel block={block} info={d.tour} workId={d.work.id} patch={(data) => patch(block.id, data)} onShow={(on) => setBlocks(blocks.map((x) => (x.id === block.id ? { ...x, hidden: !on } : x)))} />
    : block.type === 'related' ? <SeriesLinkPanel key={block.id} workId={d.work.id} series={d.edit.series} />
    : <BlockPanel key={block.id} block={block} patch={(data) => patch(block.id, data)} files={files} library={library} upload={upload} viewpoints={d.viewpoints} posts={d.posts} />;

  return (
    <div className="lf-se-story">
      {guard.dialog}
      {crumbs}
      <div className="lf-se-story__head">
        <h1 className="lf-title">{t('Story')}</h1>
        {stateTag}
        <span className="lf-grow" />
        {published && <LinkButton href={`/projects/${d.work.id}`} variant="ghost">{t('View the work page')}</LinkButton>}
        {published && <LinkButton href={`/studio/portfolio/labels?kind=project&id=${d.work.id}`} variant="ghost" icon={<QrCode size={16} />}>{t('QR label')}</LinkButton>}
        {published && <Button variant="ghost" onClick={() => void unpublish()}>{t('Unpublish story')}</Button>}
        {!narrow && <>
          <Button variant="secondary" leadingIcon={<Eye size={16} />} onClick={() => setView(view === 'preview' ? 'edit' : 'preview')}>{t(view === 'preview' ? 'Keep editing' : 'View as a visitor')}</Button>
          {checkButton}
        </>}
      </div>
      {problem}
      {narrow && !editing && <SegmentedControl aria-label={t('Story view')} value={view} onValueChange={(v) => setView(v as 'edit' | 'preview')} options={[{ value: 'edit', label: t('Edit') }, { value: 'preview', label: t('Visitor preview') }]} />}
      {view === 'preview' ? <PreviewFrame size={previewSize} onSize={setSize} narrow={narrow} focus={null}>{preview}</PreviewFrame>
        : narrow ? (editing && (block || selected === 'cover')
          ? <><Button variant="ghost" leadingIcon={<ArrowLeft size={16} />} onClick={() => setEditing(false)}>{t('Back to blocks')}</Button>{panel}</>
          : list)
        : (
          <div className="lf-se-story__cols">
            {list}
            <PreviewFrame size={previewSize} onSize={setSize} narrow={false} focus={selected}>{preview}</PreviewFrame>
            <div className="lf-se-story__panel">{panel}</div>
          </div>
        )}
      {narrow && !editing && <div className="lf-se-story__bar">{checkButton}</div>}
      {narrow && editing && view === 'edit' && <div className="lf-se-story__bar"><Button variant="primary" style={{ width: '100%' }} onClick={() => setEditing(false)}>{t('Done')}</Button></div>}
    </div>
  );
}

type PanelProps = {
  block: StoryBlockContent; patch: (data: Partial<StoryData>) => void; files: StoryFiles; library: string[]; upload: (f: File) => Promise<string | null>;
  viewpoints: Awaited<ReturnType<typeof load>>['viewpoints']; posts: Awaited<ReturnType<typeof load>>['posts'];
};

function Count({ n, max }: { n: number; max: number }) {
  return <span className="lf-caption">{n} / {max}</span>;
}

function BlockPanel({ block, patch, files, library, upload, viewpoints, posts }: PanelProps) {
  const t = useT(); const { data, type } = block;
  const points = data.points ?? []; const entries = data.entries ?? [];
  const [pointId, setPointId] = useState(points[0]?.id ?? null);
  const at = Math.max(0, points.findIndex((p) => p.id === pointId));
  const point = points[at] ?? null;
  const setPoint = (p: Partial<StoryPoint>) => patch({ points: points.map((x) => (x.id === point!.id ? { ...x, ...p } : x)) });
  const addPoint = (p?: Partial<StoryPoint>) => { const n = newPoint(p); patch({ points: [...points, n] }); setPointId(n.id); };
  const setEntry = (id: string, v: object) => patch({ entries: entries.map((e) => (e.id === id ? { ...e, ...v } : e)) });
  const pick = { files, library, upload };
  if (type === 'compare') return <ComparePanel data={data} patch={patch} files={files} photo={(label, value, onChange) => <PhotoField {...pick} compact label={label} value={value} onChange={onChange} />} />;
  return (
    <section className="lf-stack" style={{ gap: 14 }} aria-label={t(STORY_TYPE_LABEL[type])}>
      <h2 className="lf-h2">{t(STORY_TYPE_LABEL[type])}</h2>
      <label className="lf-se-story__field"><span>{t('Block title')}</span><Input value={data.title ?? ''} maxLength={STORY_LIMITS.title} placeholder={t(STORY_TYPE_LABEL[type])} onChange={(e) => patch({ title: e.target.value })} /></label>
      {type !== 'journal' && type !== 'detail' && (
        <label className="lf-se-story__field">
          <span className="lf-row lf-row--between">{type === 'statement' ? t('Your words') : t.ctx('Text', 'story')}<Count n={(data.text ?? '').length} max={STORY_LIMITS.text} /></span>
          <Textarea rows={type === 'statement' ? 6 : 3} value={data.text ?? ''} maxLength={STORY_LIMITS.text} placeholder={type === 'statement' ? t('Why you made it, what you want people to feel') : undefined} onChange={(e) => patch({ text: e.target.value })} />
        </label>
      )}
      {POINT_TYPES.includes(type) && (
        <>
          <b>{t('{n} scenes · shown in this order', { n: points.length })}</b>
          <ol className="lf-se-story__rows">
            {points.map((p, i) => {
              const name = p.title || t('Scene {n}', { n: i + 1 });
              return (
                <li key={p.id} data-on={point?.id === p.id || undefined}>
                  <button type="button" aria-pressed={point?.id === p.id} onClick={() => setPointId(p.id)}>
                    {p.mediaId ? <Shot file={files[p.mediaId]} focus={p.focus} alt="" /> : <span className="lf-shot"><ImageIcon size={16} aria-hidden /></span>}
                    <span>{i + 1}. {name}</span>
                  </button>
                  <IconButton variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name })} disabled={i === 0} onClick={() => patch({ points: move(points, i, i - 1) })} />
                  <IconButton variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name })} disabled={i === points.length - 1} onClick={() => patch({ points: move(points, i, i + 1) })} />
                </li>
              );
            })}
          </ol>
          <Button variant="secondary" style={{ width: '100%' }} leadingIcon={<Plus size={16} />} disabled={points.length >= STORY_LIMITS.points} onClick={() => addPoint()}>{t('Add scene')}</Button>
          {viewpoints.length > 0 && (
            <label className="lf-se-story__field"><span>{t('Bring in a viewing point')}</span>
              <NativeSelect value="" disabled={points.length >= STORY_LIMITS.points} onChange={(e) => { const v = viewpoints.find((x) => x.key === e.target.value); if (v) addPoint({ title: v.title.slice(0, STORY_LIMITS.pointTitle), description: v.description.slice(0, STORY_LIMITS.pointText), alt: v.alt.slice(0, STORY_LIMITS.alt), mediaId: v.mediaId, focus: v.focus }); }}>
                <option value="">{t('Choose a viewing point')}</option>
                {viewpoints.map((v, i) => <option key={v.key} value={v.key}>{v.source} · {v.title || t('Scene {n}', { n: i + 1 })}</option>)}
              </NativeSelect>
            </label>
          )}
          {point && (
            <>
              <PhotoField {...pick} label={t('Photo for scene {n}', { n: at + 1 })} value={point.mediaId} onChange={(mediaId) => setPoint({ mediaId, focus: null })} />
              {point.mediaId && <FocusField file={files[point.mediaId]} focus={point.focus} onChange={(focus) => setPoint({ focus })} />}
              <label className="lf-se-story__field"><span>{t('Scene {n} name', { n: at + 1 })}</span><Input value={point.title} maxLength={STORY_LIMITS.pointTitle} onChange={(e) => setPoint({ title: e.target.value })} /></label>
              <label className="lf-se-story__field"><span className="lf-row lf-row--between">{t('Scene {n} description', { n: at + 1 })}<Count n={point.description.length} max={STORY_LIMITS.pointText} /></span><Textarea rows={3} value={point.description} maxLength={STORY_LIMITS.pointText} onChange={(e) => setPoint({ description: e.target.value })} /></label>
              <label className="lf-se-story__field"><span>{t('Alt text (read by screen readers)')}</span><Textarea rows={2} value={point.alt} maxLength={STORY_LIMITS.alt} onChange={(e) => setPoint({ alt: e.target.value })} /></label>
              <Button variant="ghost" leadingIcon={<Trash2 size={16} />} onClick={() => { patch({ points: points.filter((p) => p.id !== point.id) }); setPointId(null); }}>{t('Delete this scene')}</Button>
            </>
          )}
        </>
      )}
      {type === 'journal' && (
        <>
          <p className="lf-caption">{t('Only what you add here is shown. Your posts and notes stay as they are.')}</p>
          {entries.map((e, i) => (
            <fieldset key={e.id} className="lf-se-story__entry">
              <legend>{t('Entry {n}', { n: i + 1 })}</legend>
              <label className="lf-se-story__field"><span>{t('Date')}</span><Input type="date" value={e.date} onChange={(x) => setEntry(e.id, { date: x.target.value })} /></label>
              <label className="lf-se-story__field"><span>{t('Title')}</span><Input value={e.title} maxLength={STORY_LIMITS.title} onChange={(x) => setEntry(e.id, { title: x.target.value })} /></label>
              <label className="lf-se-story__field"><span>{t('What happened')}</span><Textarea rows={3} value={e.text} maxLength={STORY_LIMITS.entryText} onChange={(x) => setEntry(e.id, { text: x.target.value })} /></label>
              <PhotoField {...pick} label={t('Photo')} value={e.mediaId} onChange={(mediaId) => setEntry(e.id, { mediaId })} />
              <div className="lf-row">
                <IconButton variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name: t('Entry {n}', { n: i + 1 }) })} disabled={i === 0} onClick={() => patch({ entries: move(entries, i, i - 1) })} />
                <IconButton variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name: t('Entry {n}', { n: i + 1 }) })} disabled={i === entries.length - 1} onClick={() => patch({ entries: move(entries, i, i + 1) })} />
                <IconButton variant="ghost" icon={<Trash2 size={16} />} aria-label={t('Delete {name}', { name: t('Entry {n}', { n: i + 1 }) })} onClick={() => patch({ entries: entries.filter((x) => x.id !== e.id) })} />
              </div>
            </fieldset>
          ))}
          <Button variant="secondary" style={{ width: '100%' }} leadingIcon={<Plus size={16} />} disabled={entries.length >= STORY_LIMITS.entries} onClick={() => patch({ entries: [...entries, { id: uid(), date: '', title: '', text: '', mediaId: null }] })}>{t('Add entry')}</Button>
          {posts.length > 0 && (
            <label className="lf-se-story__field"><span><BookOpen size={14} aria-hidden /> {t('Copy from a build log post')}</span>
              <NativeSelect value="" disabled={entries.length >= STORY_LIMITS.entries} onChange={(ev) => { const p = posts.find((x) => x.id === ev.target.value); if (p) patch({ entries: [...entries, { id: uid(), date: p.date, title: p.title.slice(0, STORY_LIMITS.title), text: p.text.slice(0, STORY_LIMITS.entryText), mediaId: p.mediaId }] }); }}>
                <option value="">{t('Choose a post')}</option>
                {posts.map((p) => <option key={p.id} value={p.id}>{p.date} · {p.title.slice(0, 40)}</option>)}
              </NativeSelect>
            </label>
          )}
        </>
      )}
      {type === 'video' && (
        <label className="lf-se-story__field"><span>{t('Video')}</span>
          <NativeSelect value={data.mediaId ?? ''} onChange={(e) => patch({ mediaId: e.target.value || null })}>
            <option value="">{t('Choose a video')}</option>
            {library.filter((id) => files[id]?.video).map((id, i) => <option key={id} value={id}>{t('Video {n}', { n: i + 1 })}</option>)}
          </NativeSelect>
          <span className="lf-caption">{t('Videos in this work’s gallery and posts show up here.')}</span>
        </label>
      )}
    </section>
  );
}

function PhotoField({ label, value, onChange, files, library, upload, compact }: { compact?: boolean; label: string; value: string | null; onChange: (id: string | null) => void; files: StoryFiles; library: string[]; upload: (f: File) => Promise<string | null> }) {
  const t = useT(); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const input = useRef<HTMLInputElement>(null);
  const photos = library.filter((id) => files[id] && !files[id]!.video);
  return (
    <div className="lf-se-story__field">
      {!compact && <span>{label}</span>}
      <div className="lf-row" style={{ gap: 8 }}>
        {!compact && value && files[value] && <img className="lf-se-story__picked" src={files[value]!.url} alt="" />}
        <Button variant="secondary" size="sm" leadingIcon={compact && value ? <RefreshCw size={16} /> : <ImageIcon size={16} />} aria-label={`${t(compact && value ? 'Change photo' : 'Choose photo')}: ${label}`} onClick={() => setOpen(true)}>{t(compact && value ? 'Change photo' : 'Choose photo')}</Button>
        {value && <Button variant="ghost" size="sm" aria-label={`${t('Remove')}: ${label}`} onClick={() => onChange(null)}>{t('Remove')}</Button>}
      </div>
      <Dialog open={open} onOpenChange={setOpen} title={t('Choose photo')} description={t('Photos from this work. Location data is removed from what you publish.')}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button>
          <Button variant="primary" loading={busy} leadingIcon={<Upload size={16} />} onClick={() => input.current?.click()}>{t('Upload photo')}</Button>
        </>}>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="story-upload" onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
          setBusy(true);
          try { const id = await upload(file); if (id) { onChange(id); setOpen(false); } } finally { setBusy(false); }
        }} />
        {photos.length ? (
          <div className="lf-se-story__library">
            {photos.map((id, i) => <button key={id} type="button" aria-pressed={id === value} aria-label={t('Photo {n}', { n: i + 1 })} onClick={() => { onChange(id); setOpen(false); }}><img src={files[id]!.url} alt="" loading="lazy" /></button>)}
          </div>
        ) : <p className="lf-caption">{t('No photos yet. Upload one.')}</p>}
      </Dialog>
    </div>
  );
}

/** 확대할 자리: 사진을 눌러 가운데를 정하고, 배율을 고른다 */
function FocusField({ file, focus, onChange }: { file: StoryFiles[string] | undefined; focus: StoryPoint['focus']; onChange: (f: StoryPoint['focus']) => void }) {
  const t = useT();
  if (!file) return null;
  return (
    <div className="lf-se-story__field">
      <label className="lf-se-story__field"><span>{t('Zoom')}</span>
        <NativeSelect value={String(focus ? Math.round(focus.zoom * 10) / 10 : 1)} onChange={(e) => { const zoom = Number(e.target.value); onChange(zoom > 1 ? { cx: focus?.cx ?? 0.5, cy: focus?.cy ?? 0.5, zoom } : null); }}>
          <option value="1">{t('Whole photo')}</option>
          {[...new Set([2, 3, 4, ...(focus ? [Math.round(focus.zoom * 10) / 10] : [])])].sort((a, b) => a - b).map((z) => <option key={z} value={z}>{z}×</option>)}
        </NativeSelect>
      </label>
      {focus && (
        <>
          <span className="lf-caption">{t('Click the photo to choose the middle.')}</span>
          <button type="button" className="lf-se-story__aim" aria-label={t('Choose the middle of the zoom')} onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            // 키보드로 누르면 좌표가 없다 — 그대로 둔다
            if (e.detail) onChange({ ...focus, cx: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), cy: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
          }}>
            <Shot file={file} alt="" />
            <span style={{ left: `${focus.cx * 100}%`, top: `${focus.cy * 100}%` }} aria-hidden />
          </button>
          <div className="lf-row lf-row--wrap" style={{ gap: 4 }}>
            {([['Left', -0.05, 0, ArrowLeft], ['Up', 0, -0.05, ArrowUp], ['Down', 0, 0.05, ArrowDown], ['Right', 0.05, 0, ChevronRight]] as const).map(([name, x, y, Icon]) => (
              <IconButton key={name} variant="secondary" icon={<Icon size={16} />} aria-label={t(`Move the middle ${name.toLowerCase()}`)} onClick={() => onChange({ ...focus, cx: Math.min(1, Math.max(0, focus.cx + x)), cy: Math.min(1, Math.max(0, focus.cy + y)) })} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
