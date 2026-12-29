import { ArrowLeft, Check, Eye, Image as ImageIcon, Plus, QrCode, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData, useNavigate } from 'react-router';
import { Button, Field, IconButton, Input, NativeSelect, Radio, Textarea, useToast } from 'ultima-ds';
import { deleteExhibition, saveExhibition } from '@/actions/exhibitions';
import { Crumbs } from '@/components/commerce/Bits';
import { useConfirm } from '@/components/Confirm';
import { OrderedWorks } from '@/components/creator/OrderedWorks';
import { VISIBILITY_HINT, VISIBILITY_LABEL } from '@/components/creator/VisibilityDialog';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { apiClientLoader } from '@/lib/api';
import { STATUS_TEXT } from '@/lib/exhibition';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { EXHIBITION_ROLES, exhibitionStatus } from '@api/lib/creator-series-rules';
import { CREATOR_SPACE_LIMITS } from '@api/lib/creator-space-config';
import type { load } from '@api/loaders/studio-exhibition-edit';
import type { CreatorVisibility } from '@lefa/db';
import '@/styles/creator-series.css';

export const clientLoader = apiClientLoader<typeof load>('studio-exhibition-edit');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Exhibition');

const L = CREATOR_SPACE_LIMITS.exhibition;
type Data = Awaited<ReturnType<typeof load>>;

export default function StudioExhibitionEdit() {
  const d = useLoaderData<typeof clientLoader>();
  // 저장하면 서버에서 다시 읽은 값으로 새로 시작한다. 내가 저장한 판이 읽혀 온 뒤에야 — 옛 값으로 새로 시작하면 다음 저장이 '다른 탭'이 된다
  const [mine, setMine] = useState('');
  const [shown, setShown] = useState('');
  if (mine && d.exhibition?.version === mine && shown !== mine) setShown(mine);
  return <Editor key={`${d.exhibition?.id ?? 'new'}:${shown}`} d={d} onSaved={setMine} />;
}

function Editor({ d, onSaved }: { d: Data; onSaved: (version: string) => void }) {
  const t = useT(); const { toast } = useToast(); const ask = useConfirm(); const navigate = useNavigate();
  const x = d.exhibition;
  // 이 화면을 연 때의 판. 다시 읽혀도 바꾸지 않는다 — 다른 탭이 먼저 저장했으면 서버가 거절한다
  const [opened] = useState(x?.version ?? '');
  const initial = useMemo(() => ({
    title: x?.title ?? '', startsOn: x?.startsOn ?? '', endsOn: x?.endsOn ?? '', venue: x?.venue ?? '', role: x?.role ?? EXHIBITION_ROLES[0] as string, intro: x?.intro ?? '',
    links: x?.links.length ? x.links : [''], keep: x?.photos.map((p) => p.id) ?? [], works: x?.works ?? [],
    mode: x?.mode ?? 'record', visibility: (x?.visibility ?? 'private') as CreatorVisibility, endedBehavior: x?.endedBehavior ?? 'keep',
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((o) => ({ ...o, [k]: v }));
  const dirty = files.length > 0 || JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useUnsavedGuard(dirty);

  const status = exhibitionStatus(draft.startsOn || null, draft.endsOn || null, d.today);
  const photos = [...(x?.photos ?? []).filter((p) => draft.keep.includes(p.id)).map((p) => ({ key: p.id, url: p.url, drop: () => set('keep', draft.keep.filter((k) => k !== p.id)) })),
    ...previews.map((url, i) => ({ key: url, url, drop: () => setFiles(files.filter((_, j) => j !== i)) }))];
  const custom = !(EXHIBITION_ROLES as readonly string[]).includes(initial.role) && initial.role;
  const picked = draft.works.filter((w) => d.works.some((y) => y.id === w.id)).length;
  const viewable = x && x.mode === 'page';
  const publicPath = x ? `/exhibitions/${x.id}` : null;

  const save = async () => {
    if (!draft.title.trim()) { toast({ title: t('Enter a title.'), tone: 'danger' }); return; }
    // 비공개에서 남에게 보이게 바꿀 때는 한 번 더 확인한다
    if (initial.visibility === 'private' && draft.visibility !== 'private' && !(await ask({
      title: t('Make this exhibition visible?'), tone: 'primary', confirmLabel: t('Make it visible'),
      description: draft.mode === 'page' ? t('Visitors will see the page with its public works, photos and links.') : t('Visitors will see one line in your exhibition history.'),
    }))) return;
    const f = new FormData();
    if (x) { f.set('id', x.id); f.set('version', opened); }
    for (const k of ['title', 'startsOn', 'endsOn', 'venue', 'role', 'intro', 'mode', 'visibility', 'endedBehavior'] as const) f.set(k, draft[k]);
    f.set('links', JSON.stringify(draft.links.map((url) => ({ url }))));
    f.set('works', JSON.stringify(draft.works));
    for (const id of draft.keep) f.append('keepPhotos', id);
    for (const file of files) f.append('photos', file);
    guard.markSaving();
    start(async () => {
      try {
        const r = await saveExhibition(f);
        if (!r?.ok) { guard.done(); toast({ title: t(r?.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
        toast({ title: t('Exhibition saved'), tone: 'success' });
        if (x) { guard.done(); onSaved(r.version!); } else await navigate(`${STUDIO_PORTFOLIO_PATH}/exhibitions/${r.id}`, { replace: true });
      } catch { guard.done(); toast({ title: t('Couldn’t save. Check your connection and try again.'), tone: 'danger' }); }
    });
  };
  const remove = async () => {
    if (!x || !(await ask({ title: t('Delete this exhibition record? Your works stay as they are.'), confirmLabel: t('Delete') }))) return;
    guard.markSaving();
    const r = await deleteExhibition(x.id, opened);
    if (!r?.ok) { guard.done(); toast({ title: t(r?.error ?? 'Couldn’t save. Check your connection and try again.'), tone: 'danger' }); return; }
    await navigate(STUDIO_PORTFOLIO_PATH);
  };

  const saveButton = <Button variant="primary" leadingIcon={<Check size={16} />} loading={pending} disabled={!!x && !dirty} onClick={save}>{t('Save')}</Button>;
  const view = viewable ? <LinkButton href={publicPath!} icon={<Eye size={16} />}>{t('See the visitor page')}</LinkButton> : null;

  return (
    <div className="lf-cse">
      <div className="lf-cse__mhead">
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-cse__back" aria-label={t.ctx('Back to Portfolio', 'creator space')}><ArrowLeft size={20} /></Link>
        <b className="lf-grow">{t('Exhibition record')}</b>
      </div>
      <div className="lf-hide-mobile"><Crumbs items={[[t.ctx('Portfolio', 'creator space'), STUDIO_PORTFOLIO_PATH], [t('Exhibition history'), STUDIO_PORTFOLIO_PATH], [x?.title ?? t('New exhibition')]]} /></div>
      <header className="lf-row lf-row--between lf-row--wrap lf-cse__head">
        <div className="lf-row lf-row--wrap" style={{ gap: 12, alignItems: 'center' }}>
          <h1 className="lf-title">{x ? t('Edit exhibition record') : t('New exhibition')}</h1>
          {dirty && <span className="lf-caption" role="status">{t('You have unsaved changes')}</span>}
        </div>
        <div className="lf-row lf-hide-mobile" style={{ gap: 8 }}>{view}{saveButton}</div>
      </header>

      <div className="lf-cse__grid lf-cse__grid--ex">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-cse__card" aria-labelledby="ex-info">
            <h2 id="ex-info" className="lf-cs-h2">{t('Exhibition info')}</h2>
            <Field label={t('Exhibition name')} required><Input value={draft.title} maxLength={L.title} onChange={(e) => set('title', e.currentTarget.value)} /></Field>
            <div className="lf-cse__two">
              <Field label={t('Start date')}><Input type="date" value={draft.startsOn} onChange={(e) => set('startsOn', e.currentTarget.value)} /></Field>
              <Field label={t('End date')}><Input type="date" value={draft.endsOn} min={draft.startsOn || undefined} onChange={(e) => set('endsOn', e.currentTarget.value)} /></Field>
            </div>
            <div className="lf-cse__two lf-cse__two--stack">
              <Field label={t('Venue')}><Input value={draft.venue} maxLength={L.venue} onChange={(e) => set('venue', e.currentTarget.value)} /></Field>
              <Field label={t('My role')}>
                <NativeSelect value={draft.role} onChange={(e) => set('role', e.currentTarget.value)}>
                  <option value="">{t('Don’t show')}</option>
                  {custom && <option value={custom}>{custom}</option>}
                  {EXHIBITION_ROLES.map((r) => <option key={r} value={r}>{t(r)}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <Field label={t('Introduction')}><Textarea rows={3} value={draft.intro} maxLength={L.intro} onChange={(e) => set('intro', e.currentTarget.value)} /></Field>
            {draft.links.map((url, i) => (
              <div key={i} className="lf-cse__link">
                <Field label={i === 0 ? t('Outside link (optional)') : t('Outside link {n}', { n: i + 1 })}><Input type="url" inputMode="url" value={url} maxLength={L.linkUrl} placeholder="https://" onChange={(e) => { const v = e.currentTarget.value; set('links', draft.links.map((l, j) => (j === i ? v : l))); }} /></Field>
                {draft.links.length > 1 && <IconButton variant="ghost" icon={<X size={16} />} aria-label={t('Remove link {n}', { n: i + 1 })} onClick={() => set('links', draft.links.filter((_, j) => j !== i))} />}
              </div>
            ))}
            {draft.links.length < L.links && !!draft.links.at(-1) && <Button variant="ghost" leadingIcon={<Plus size={16} />} onClick={() => set('links', [...draft.links, ''])}>{t('Add link')}</Button>}
            <div className="lf-stack" style={{ gap: 8 }}>
              <span className="lf-cs-label">{t('Photos from the venue (optional) · {n}', { n: photos.length })}</span>
              <ul className="lf-cse__photos">
                {photos.map((p, i) => <li key={p.key}><img src={p.url} alt="" /><IconButton variant="secondary" icon={<X size={16} />} aria-label={t('Remove photo {n}', { n: i + 1 })} onClick={p.drop} /></li>)}
                {photos.length < L.photos && <li><button type="button" className="lf-cse__add" onClick={() => fileInput.current?.click()}><Plus size={18} aria-hidden />{t('Add photo')}</button></li>}
              </ul>
              <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={t('Venue photos')} tabIndex={-1}
                onChange={(e) => { const more = [...(e.target.files ?? [])]; e.target.value = ''; setFiles((f) => [...f, ...more].slice(0, L.photos - draft.keep.length)); }} />
            </div>
          </section>
          {x && <div><Button variant="ghost" leadingIcon={<Trash2 size={16} />} onClick={remove}>{t('Delete exhibition')}</Button></div>}
        </div>

        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-cse__card" aria-labelledby="ex-how">
            <h2 id="ex-how" className="lf-cs-h2">{t('How should it show?')}</h2>
            <div className="lf-cse__modes" role="radiogroup" aria-labelledby="ex-how">
              {([['record', 'Keep a record only', 'One line in your exhibition history.'], ['page', 'Open a visitor page', 'The works, a viewing order and exhibition mode.']] as const).map(([v, label, hint]) => (
                <div key={v} className="lf-cse__mode" data-on={draft.mode === v || undefined}>
                  <Radio name="exhibition-mode" value={v} label={t(label)} checked={draft.mode === v} onChange={() => set('mode', v)} />
                  <span className="lf-caption">{t(hint)}</span>
                </div>
              ))}
            </div>
            <p className="lf-caption">{t('The dates decide whether it is upcoming, on now or ended.')}{status && <> {t('Right now: {status}.', { status: t.ctx(STATUS_TEXT[status], 'exhibition') })}</>}</p>
            <Field label={t('Who can see it')} helper={t(VISIBILITY_HINT[draft.visibility])}>
              <NativeSelect value={draft.visibility} onChange={(e) => set('visibility', e.currentTarget.value as CreatorVisibility)}>
                {(['private', 'unlisted', 'public'] as const).map((v) => <option key={v} value={v}>{t(VISIBILITY_LABEL[v])}</option>)}
              </NativeSelect>
            </Field>
            {draft.mode === 'page' && (
              <Field label={t('After it ends')}>
                <NativeSelect value={draft.endedBehavior} onChange={(e) => set('endedBehavior', e.currentTarget.value as 'keep' | 'notice')}>
                  <option value="keep">{t('Keep the page')}</option>
                  <option value="notice">{t('Show only that it has ended')}</option>
                </NativeSelect>
              </Field>
            )}
          </section>
          <section className="lf-panel lf-cse__card">
            <OrderedWorks works={d.works} value={draft.works} onChange={(w) => set('works', w)} noteLabel={t('Viewing note')} noteMax={L.labelText} max={L.exhibits}
              titleId="ex-works" title={t('Works and order · {n}', { n: picked })} readyNote={t('Ready for a label')}
              hint={t('Change the order with the up and down buttons. Taking a work out here doesn’t delete it.')} />
          </section>
          {x && (
            <section className="lf-panel lf-cse__card" aria-labelledby="ex-print">
              <h2 id="ex-print" className="lf-cs-h2">{t('Printed material')}</h2>
              <p className="lf-caption">{t('The QR codes open the visitor page or a work.')}</p>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                <LinkButton href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=exhibition&id=${x.id}`} icon={<QrCode size={16} />}>{t('Make QR labels')}</LinkButton>
                <LinkButton href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=poster&id=${x.id}`} icon={<ImageIcon size={16} />}>{t('Make an exhibition poster')}</LinkButton>
                <LinkButton href={`${STUDIO_PORTFOLIO_PATH}/labels?kind=profile`} icon={<UserRound size={16} />}>{t('Creator card')}</LinkButton>
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="lf-cse__bar">{view}{saveButton}</div>
      {guard.dialog}
    </div>
  );
}
