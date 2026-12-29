import { ArrowLeft, Eye, Globe, ImagePlus, Pencil, Trash2, QrCode } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData, useNavigate } from 'react-router';
import { Button, Field, IconButton, Input, SegmentedControl, Tag, Textarea, useToast } from 'ultima-ds';
import { deleteSeries, saveSeries } from '@/actions/series';
import { Crumbs } from '@/components/commerce/Bits';
import { useConfirm } from '@/components/Confirm';
import { ListDialog } from '@/components/creator/ListDialog';
import { OrderedWorks, Thumb } from '@/components/creator/OrderedWorks';
import { VISIBILITY_LABEL, VisibilityDialog } from '@/components/creator/VisibilityDialog';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { CREATOR_SPACE_LIMITS } from '@api/lib/creator-space-config';
import type { load } from '@api/loaders/studio-series-edit';
import type { CreatorVisibility } from '@lefa/db';
import '@/styles/creator-series.css';

export const clientLoader = apiClientLoader<typeof load>('studio-series-edit');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Series');

const L = CREATOR_SPACE_LIMITS.series;
type Data = Awaited<ReturnType<typeof load>>;

export default function StudioSeriesEdit() {
  const d = useLoaderData<typeof clientLoader>();
  // 저장하면 서버에서 다시 읽은 값으로 새로 시작한다. 내가 저장한 판이 읽혀 온 뒤에야 — 옛 값으로 새로 시작하면 다음 저장이 '다른 탭'이 된다
  const [mine, setMine] = useState('');
  const [shown, setShown] = useState('');
  if (mine && d.series?.version === mine && shown !== mine) setShown(mine);
  return <Editor key={`${d.series?.id ?? 'new'}:${shown}`} d={d} onSaved={setMine} />;
}

function Editor({ d, onSaved }: { d: Data; onSaved: (version: string) => void }) {
  const t = useT(); const { toast } = useToast(); const ask = useConfirm(); const navigate = useNavigate();
  const s = d.series;
  // 이 화면을 연 때의 판. 다시 읽혀도 바꾸지 않는다 — 다른 탭이 먼저 저장했으면 서버가 거절한다
  const [opened] = useState(s?.version ?? '');
  const initial = useMemo(() => ({
    title: s?.title ?? '', intro: s?.intro ?? '', world: s?.world ?? '', characters: s?.characters ?? [], timeline: s?.timeline ?? [], works: s?.works ?? [], coverReset: false,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState(initial);
  const [cover, setCover] = useState<File | null>(null);
  const coverUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover]);
  useEffect(() => () => { if (coverUrl) URL.revokeObjectURL(coverUrl); }, [coverUrl]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'info' | 'world' | 'works'>(s ? 'works' : 'info');
  const [dialog, setDialog] = useState<'characters' | 'timeline' | 'publish' | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((x) => ({ ...x, [k]: v }));
  const dirty = !!cover || JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useUnsavedGuard(dirty);

  const visibility: CreatorVisibility = s?.visibility ?? 'private';
  const shown = draft.works.flatMap((w) => d.works.filter((x) => x.id === w.id && x.public));
  const picked = draft.works.filter((w) => d.works.some((x) => x.id === w.id)).length;
  const customCover = coverUrl ?? (draft.coverReset ? null : s?.coverUrl ?? null);
  const shownCover = customCover ?? shown.find((w) => w.coverUrl)?.coverUrl ?? null;

  const save = (to: CreatorVisibility = visibility) => {
    if (!draft.title.trim()) { setTab('info'); toast({ title: t('Enter a title.'), tone: 'danger' }); return; }
    const f = new FormData();
    if (s) { f.set('id', s.id); f.set('version', opened); }
    f.set('title', draft.title); f.set('intro', draft.intro); f.set('world', draft.world); f.set('visibility', to);
    f.set('characters', JSON.stringify(draft.characters)); f.set('timeline', JSON.stringify(draft.timeline)); f.set('works', JSON.stringify(draft.works));
    if (cover) f.set('cover', cover); else if (draft.coverReset) f.set('coverReset', '1');
    guard.markSaving();
    start(async () => {
      try {
        const r = await saveSeries(f);
        if (!r?.ok) { guard.done(); toast({ title: t(r?.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
        toast({ title: t('Series saved'), tone: 'success' });
        if (s) { guard.done(); onSaved(r.version!); } else await navigate(`${STUDIO_PORTFOLIO_PATH}/series/${r.id}`, { replace: true });
      } catch { guard.done(); toast({ title: t('Couldn’t save. Check your connection and try again.'), tone: 'danger' }); }
    });
  };

  const remove = async () => {
    if (!s || !(await ask({ title: t('Delete this series? Your works stay as they are.'), confirmLabel: t('Delete') }))) return;
    guard.markSaving();
    const r = await deleteSeries(s.id, opened);
    if (!r?.ok) { guard.done(); toast({ title: t(r?.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
    await navigate(STUDIO_PORTFOLIO_PATH);
  };

  const publicPath = s ? `${d.publicBase}/series/${s.id}` : null;
  const saveButton = <Button variant={visibility === 'private' ? 'secondary' : 'primary'} loading={pending} disabled={!!s && !dirty} onClick={() => save()}>{t('Save')}</Button>;
  const publishButton = <Button variant={visibility === 'private' ? 'primary' : 'secondary'} leadingIcon={<Globe size={16} />} disabled={pending} onClick={() => setDialog('publish')}>{visibility === 'private' ? t.ctx('Check before you publish', 'creator space') : t('Who can see it')}</Button>;

  return (
    <div className="lf-cse" data-tab={tab}>
      <div className="lf-cse__mhead">
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-cse__back" aria-label={t.ctx('Back to Portfolio', 'creator space')}><ArrowLeft size={20} /></Link>
        <b className="lf-grow">{s ? t('Edit series') : t('New series')}</b>
        {s && <Link href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=series&id=${s.id}`} className="lf-cse__back" aria-label={t('QR label')}><QrCode size={20} /></Link>}
        {publicPath && <Link href={publicPath} className="lf-cse__back" aria-label={t('See as a visitor')}><Eye size={20} /></Link>}
      </div>
      <div className="lf-hide-mobile"><Crumbs items={[[t.ctx('Portfolio', 'creator space'), STUDIO_PORTFOLIO_PATH], [t('Series'), STUDIO_PORTFOLIO_PATH], [s?.title ?? t('New series')]]} /></div>
      <header className="lf-row lf-row--between lf-row--wrap lf-cse__head">
        <div className="lf-row lf-row--wrap" style={{ gap: 12, alignItems: 'center', minWidth: 0 }}>
          <h1 className="lf-title">{s?.title ?? t('New series')}</h1>
          <Tag color={visibility === 'public' ? 'info' : 'neutral'}>{t(VISIBILITY_LABEL[visibility])}</Tag>
          {dirty && <span className="lf-caption" role="status">{t('You have unsaved changes')}</span>}
        </div>
        <div className="lf-row lf-row--wrap lf-hide-mobile" style={{ gap: 8 }}>
          {s && <LinkButton href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=series&id=${s.id}`} icon={<QrCode size={16} />}>{t('QR label')}</LinkButton>}
          {publicPath && <LinkButton href={publicPath} icon={<Eye size={16} />}>{t('See as a visitor')}</LinkButton>}
          {saveButton}{publishButton}
        </div>
      </header>

      <div className="lf-cse__tabs">
        <SegmentedControl fullWidth aria-label={t('Edit series')} value={tab} onValueChange={(v) => setTab(v as typeof tab)} options={[{ value: 'info', label: t.ctx('Info', 'series editor') }, { value: 'world', label: t('World') }, { value: 'works', label: t('Work order') }]} />
      </div>

      <div className="lf-cse__grid">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-cse__card" data-view="info" aria-labelledby="cse-info">
            <h2 id="cse-info" className="lf-cs-h2">{t('Series info')}</h2>
            <div className="lf-row lf-row--wrap" style={{ gap: 16, alignItems: 'center' }}>
              <Thumb src={shownCover} className="lf-cs-cover" />
              <div className="lf-stack" style={{ gap: 8, alignItems: 'flex-start' }}>
                <span className="lf-cs-label">{t('Cover')}</span>
                <Button variant="secondary" leadingIcon={<ImagePlus size={16} />} onClick={() => fileInput.current?.click()}>{t('Change cover')}</Button>
                {customCover && <Button variant="ghost" onClick={() => { setCover(null); set('coverReset', true); }}>{t('Use the first work’s cover')}</Button>}
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={t('Cover image')} tabIndex={-1} onChange={(e) => { setCover(e.target.files?.[0] ?? null); set('coverReset', false); }} />
              </div>
            </div>
            <Field label={t('Title')} required><Input value={draft.title} maxLength={L.title} onChange={(e) => set('title', e.currentTarget.value)} /></Field>
            <Field label={t('Introduction')}><Textarea rows={3} value={draft.intro} maxLength={L.intro} onChange={(e) => set('intro', e.currentTarget.value)} /></Field>
          </section>
          <section className="lf-panel lf-cse__card" data-view="world" aria-labelledby="cse-world">
            <div className="lf-row lf-row--between"><h2 id="cse-world" className="lf-cs-h2">{t('World')}</h2><span className="lf-caption">{t('All optional')}</span></div>
            <Field label={t('About this world')}><Textarea rows={4} value={draft.world} maxLength={L.world} onChange={(e) => set('world', e.currentTarget.value)} /></Field>
            <div className="lf-row lf-row--between" style={{ gap: 12 }}>
              <div><span className="lf-cs-label">{t('Characters')}</span><div className="lf-caption">{t.ctx('{n} characters', 'series', { n: draft.characters.length })}</div></div>
              <Button variant="secondary" leadingIcon={<Pencil size={16} />} aria-label={t('Edit characters')} onClick={() => setDialog('characters')}>{t('Edit')}</Button>
            </div>
            <div className="lf-row lf-row--between" style={{ gap: 12 }}>
              <div><span className="lf-cs-label">{t('Timeline in the story')}</span><div className="lf-caption">{t('{n} entries', { n: draft.timeline.length })}</div></div>
              <Button variant="secondary" leadingIcon={<Pencil size={16} />} aria-label={t('Edit the timeline')} onClick={() => setDialog('timeline')}>{t('Edit')}</Button>
            </div>
          </section>
          {s && <div data-view="info"><Button variant="ghost" leadingIcon={<Trash2 size={16} />} onClick={remove}>{t('Delete series')}</Button></div>}
        </div>
        <div data-view="works" style={{ minWidth: 0 }}>
          <OrderedWorks works={d.works} value={draft.works} onChange={(w) => set('works', w)} noteLabel={t('Linking text')} noteMax={L.workNote} max={L.works}
            titleId="cse-works" title={t('Work order · {n} works · visitors see {m}', { n: picked, m: shown.length })}
            hint={t('Change the order with the up and down buttons. Taking a work out here doesn’t delete it.')} />
        </div>
      </div>

      <div className="lf-cse__bar">{saveButton}{publishButton}</div>

      {dialog === 'characters' && <ListDialog title={t('Characters')} rows={draft.characters} max={L.characters} addLabel={t('Add a character')} onClose={() => setDialog(null)} onDone={(r) => { set('characters', r); setDialog(null); }}
        fields={[{ key: 'name', label: t('Name'), max: L.characterName }, { key: 'description', label: t('Description'), max: L.characterDescription }]} />}
      {dialog === 'timeline' && <ListDialog title={t('Timeline in the story')} rows={draft.timeline} max={L.events} addLabel={t('Add an entry')} onClose={() => setDialog(null)} onDone={(r) => { set('timeline', r); setDialog(null); }}
        fields={[{ key: 'when', label: t('When in the story'), max: L.eventWhen }, { key: 'title', label: t('What happens'), max: L.eventTitle }, { key: 'description', label: t('Description'), max: L.eventDescription, area: true }]} />}
      {dialog === 'publish' && <VisibilityDialog title={t.ctx('Check before you publish', 'creator space')} value={visibility} onClose={() => setDialog(null)} onConfirm={(v) => { setDialog(null); save(v); }}
        summary={<>
          <Thumb src={shownCover} className="lf-cs-cover" />
          <div className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
            <b>{draft.title || t('New series')}</b>
            <span className="lf-caption">{t('Visitors will see {n}', { n: t.plural(shown.length, 'work') })}</span>
            {picked > shown.length && <span className="lf-caption">{t('Not public and skipped: {n}', { n: picked - shown.length })}</span>}
          </div>
        </>} />}
      {guard.dialog}
    </div>
  );
}
