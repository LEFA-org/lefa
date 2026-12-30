// 관람 포인트 편집기 (시안 01 · M01): 왼쪽 순서 목록 · 가운데 사진 위 영역 + 카드 띠 · 오른쪽 고른 포인트. 폰은 사진 위, 아래 목록.
// 카드뉴스 작업은 이것이 편집기이고, 다른 작업은 위 막대의 "관람 포인트"로 연다 (?points=1).
// 편집은 껍데기의 ed.apply 하나 (되돌리기 · 자동 저장) — 규칙은 media-scene/viewpoint-ops
import { ArrowDown, ArrowLeft, ArrowUp, Check, CircleCheck, Copy, Eye, Images, Pencil, Plus, Redo2, Scan, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Dialog, IconButton, Input, SegmentedControl, Textarea } from '@/ui';
import { compareMediaViewpointSource, reimportMediaViewpoints } from '@/actions/media-viewpoints';
import { FeedbackButton } from '@/components/feedback/Feedback';
import Link from '@/components/Link';
import { SaveAction, SaveBadge } from '@/components/media/editor-shell/TopBar';
import { reasonText, type Shell } from '@/components/media/editor-shell/useShell';
import { useRouter } from '@/lib/navigation';
import { workReturnHref } from '@api/lib/media-entry-config';
import {
  MAX_VIEWPOINTS, VIEWPOINT_ALT_MAX, VIEWPOINT_DESCRIPTION_MAX, VIEWPOINT_TITLE_MAX, addViewpoint, cardImageRatio, cardPages, cropRect, fitNote, invalidViewpointIds, isPhotoViewpoint, moveViewpoint, ratioOf, removeViewpoint,
  updateViewpoint, viewpointsOf, type MediaAspect, type OpResult, type PhotoViewpoint, type ProjectSnapshot, type ViewpointChange,
} from '@api/lib/media-scene';
import { CardsDialog } from './CardsDialog';
import { ConvertDialog } from './ConvertDialog';
import { RegionCanvas } from './RegionCanvas';
import { CropThumb, newPointId, usePhotoDims } from './shared';
import '@/styles/media-viewpoints.css';

const ZOOMS = [{ zoom: 1.5, label: 'Wider view' }, { zoom: 2, label: 'Medium' }, { zoom: 3, label: 'Close up' }] as const;
/** "+ 추가"가 새 영역을 둘 자리 */
const SPOTS = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7], [0.5, 0.2], [0.5, 0.8], [0.2, 0.5]] as const;

export function PointsEditor({ sh, tour = false, onDone }: { sh: Shell; /** 웹 투어를 만들러 온 작업 (?tour=1): "완료"가 웹 투어 만들기를 연다 */ tour?: boolean; /** 카드뉴스가 아닌 작업: 원래 편집기로 */ onDone: () => void }) {
  const { t, s, files, ed, p, title, phone, setRenaming } = sh;
  const router = useRouter();
  const card = s.viewpointFormat === 'card-news';
  const points = viewpointsOf(s);
  const invalid = new Set(invalidViewpointIds(s));
  const photos = s.assets.filter((a) => a.kind === 'image' && files[a.id]?.url).map((a) => a.id);
  const usedPhoto = s.scenes.flatMap((x) => x.assetRefs).find((id) => photos.includes(id)) ?? photos[0] ?? null;
  const dims = usePhotoDims(files, photos);
  /** 영역의 비율: 카드는 사진 칸, 그 밖에는 화면 비율 */
  const ratio = card ? cardImageRatio(s.aspect) : ratioOf(s.aspect);

  const [sel, setSel] = useState<string | null>(points[0]?.id ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [failed, setFailed] = useState('');
  const [open, setOpen] = useState<'convert' | 'web' | 'cards' | null>(null);
  const cur = sel === null ? null : points.find((x) => x.id === sel) ?? points[0] ?? null;
  const n = cur ? points.indexOf(cur) + 1 : 0;
  const curPhoto = cur && isPhotoViewpoint(cur) && !invalid.has(cur.id) ? cur.source.fileId : null;
  const photoId = picked && photos.includes(picked) ? picked : curPhoto ?? usedPhoto;
  const relocating = !!cur && (placing || invalid.has(cur.id));
  const canAdd = !!photoId && points.length < MAX_VIEWPOINTS;

  const run = (op: (x: ProjectSnapshot) => OpResult, key?: string) => { const r = ed.apply(op, key); setFailed(r.ok ? '' : reasonText(t, r.reason, s.templateSlug)); return r.ok; };
  const add = (at: { cx: number; cy: number; zoom?: number }) => {
    if (!canAdd) return;
    const id = newPointId();
    if (run((x) => addViewpoint(x, { id, fileId: photoId!, ...at }))) { setSel(id); setPlacing(false); }
  };
  const draw = (at: { cx: number; cy: number; zoom?: number }) => {
    if (relocating && cur && photoId) { run((x) => updateViewpoint(x, cur.id, { fileId: photoId, ...at })); setPlacing(false); } else add(at);
  };
  const addSpot = () => { const [cx, cy] = SPOTS[points.length % SPOTS.length]!; add({ cx, cy }); };
  const select = (id: string | null) => { setSel(id); setPicked(null); setPlacing(false); };
  const remove = (id: string) => { const i = points.findIndex((x) => x.id === id); if (run((x) => removeViewpoint(x, id))) select(points[i + 1]?.id ?? points[i - 1]?.id ?? null); };
  const patch = (id: string, v: Parameters<typeof updateViewpoint>[2], key?: string) => run((x) => updateViewpoint(x, id, v), key);

  const regionOf = (v: PhotoViewpoint) => { const d = dims[v.source.fileId]; return d && !v.source.whole ? cropRect(d, ratio, v.source) : null; };
  const thumb = (v: (typeof points)[number]) => (isPhotoViewpoint(v) && !invalid.has(v.id) ? <CropThumb url={files[v.source.fileId]?.url} region={regionOf(v)} /> : <span className="lf-vp-thumb lf-vp-thumb--gone" aria-hidden><TriangleAlert size={18} /></span>);
  const nameOf = (v: (typeof points)[number], i: number) => v.title || t('Viewing point {n}', { n: i + 1 });

  const pages = useMemo(() => cardPages(s), [s]);
  const pageIndex = cur ? pages.findIndex((x) => x.key === cur.id) : 0;

  // ── 위 막대 ──
  const overview = `/studio/media/projects/${p.id}`;
  const back = p.work && p.entry ? workReturnHref(p.work.id, p.entry.origin, p.id) : overview;
  const leave = (href: string) => (e: { preventDefault: () => void }) => { if (!ed.dirty) return; e.preventDefault(); void ed.flush().then(() => router.push(href)); };
  const done = async () => {
    await ed.flush();
    if (card) setOpen('cards');
    else if (!tour) onDone();
    else if (points.length) setOpen('web');
    else setFailed(t('Choose at least one viewing point.'));
  };
  // 휴대폰의 "다시 저장" · "사본으로 저장"은 위의 띠(Banners)에 있다
  const saved = <span className="lf-mle-savebox"><SaveBadge state={ed.state} savedAt={ed.savedAt} t={t} short={phone} />{!phone && <SaveAction sh={sh} />}</span>;
  const history = <>
    <IconButton size={phone ? 'lg' : 'md'} variant="ghost" aria-label={t('Undo')} icon={<Undo2 size={16} />} onClick={ed.undo} disabled={!ed.canUndo} />
    <IconButton size={phone ? 'lg' : 'md'} variant="ghost" aria-label={t('Redo')} icon={<Redo2 size={16} />} onClick={ed.redo} disabled={!ed.canRedo} />
  </>;
  const backLink = card
    ? <Link href={back} onClick={leave(back)} className="lf-vp-back" aria-label={t('Back to the project')} data-testid="editor-back"><ArrowLeft size={18} aria-hidden /></Link>
    : <button type="button" className="lf-vp-back" aria-label={t('Back to the editor')} onClick={onDone} data-testid="editor-back"><ArrowLeft size={18} aria-hidden /></button>;
  const convertButton = (size: 'md' | 'lg') => <Button variant="secondary" size={size} leadingIcon={<Copy size={16} />} onClick={() => setOpen('convert')} disabled={!points.length} data-testid="vp-convert-open">{t('Make another format from this')}</Button>;

  // ── 가운데: 사진 ──
  const canvas = !photoId ? <p className="lf-caption lf-vp-none" data-testid="vp-nophoto">{t('Add a photo to this project to mark viewing points.')}</p> : (
    <>
      {photos.length > 1 && (
        <ul className="lf-vp-photos">
          {photos.map((id, i) => <li key={id}><button type="button" aria-pressed={id === photoId} aria-label={t('Photo {n}', { n: i + 1 })} onClick={() => setPicked(id)}><img src={files[id]!.url!} alt="" /></button></li>)}
        </ul>
      )}
      <div className="lf-vp-stage">
        <RegionCanvas url={files[photoId]!.url!} dims={dims[photoId] ?? null} ratio={ratio} selected={cur?.id ?? null} relocating={relocating} canAdd={canAdd}
          points={points.flatMap((point, i) => (isPhotoViewpoint(point) && !invalid.has(point.id) && point.source.fileId === photoId ? [{ point, n: i + 1 }] : []))}
          onSelect={(id) => { if (id !== cur?.id) select(id); }} onDraw={draw} onChange={(id, v, key) => { patch(id, v, key); }} />
      </div>
    </>
  );
  const hint = relocating ? (cur && invalid.has(cur.id) ? t('The photo for this point was replaced or removed. Drag on the photo to draw it again.') : t('Drag on the photo to draw the new area.'))
    : t('Drag on the photo to draw an area. Drag a corner to resize it.');

  // ── 고른 포인트의 칸 ──
  const fields = (v: (typeof points)[number]) => (
    <>
      <div className="lf-vp-field">
        <span className="lf-vp-field__head"><label htmlFor={`vp-title-${v.id}`} className="lf-mi-label">{t('Title')}</label><span className="lf-caption">{v.title.length} / {VIEWPOINT_TITLE_MAX}</span></span>
        <Input id={`vp-title-${v.id}`} size={phone ? 'lg' : 'md'} maxLength={VIEWPOINT_TITLE_MAX} value={v.title} data-testid="vp-title" onChange={(e) => { patch(v.id, { title: e.currentTarget.value }, `vp-title:${v.id}`); }} />
      </div>
      <div className="lf-vp-field">
        <span className="lf-vp-field__head"><label htmlFor={`vp-desc-${v.id}`} className="lf-mi-label">{t('Description (optional)')}</label><span className="lf-caption">{v.description.length} / {VIEWPOINT_DESCRIPTION_MAX}</span></span>
        <Textarea id={`vp-desc-${v.id}`} rows={phone ? 2 : 4} maxLength={VIEWPOINT_DESCRIPTION_MAX} value={v.description} data-testid="vp-description" onChange={(e) => { patch(v.id, { description: e.currentTarget.value }, `vp-desc:${v.id}`); }} />
      </div>
      <div className="lf-vp-field">
        <span className="lf-vp-field__head"><label htmlFor={`vp-alt-${v.id}`} className="lf-mi-label">{t('Alt text (read by screen readers)')}</label><span className="lf-caption">{(v.alt ?? '').length} / {VIEWPOINT_ALT_MAX}</span></span>
        <Textarea id={`vp-alt-${v.id}`} rows={2} maxLength={VIEWPOINT_ALT_MAX} value={v.alt ?? ''} data-testid="vp-alt" onChange={(e) => { patch(v.id, { alt: e.currentTarget.value }, `vp-alt:${v.id}`); }} />
      </div>
    </>
  );
  const moveButtons = (i: number, labelled: boolean) => (labelled ? <>
    <Button size="md" variant="secondary" leadingIcon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => run((x) => moveViewpoint(x, i, i - 1))} data-testid={`vp-up-${i + 1}`}>{t('Up')}</Button>
    <Button size="md" variant="secondary" leadingIcon={<ArrowDown size={16} />} disabled={i === points.length - 1} onClick={() => run((x) => moveViewpoint(x, i, i + 1))} data-testid={`vp-down-${i + 1}`}>{t('Down')}</Button>
  </> : <>
    <IconButton size="lg" variant="secondary" aria-label={t('Move earlier')} icon={<ArrowUp size={18} />} disabled={i === 0} onClick={() => run((x) => moveViewpoint(x, i, i - 1))} data-testid={`vp-up-${i + 1}`} />
    <IconButton size="lg" variant="secondary" aria-label={t('Move later')} icon={<ArrowDown size={18} />} disabled={i === points.length - 1} onClick={() => run((x) => moveViewpoint(x, i, i + 1))} data-testid={`vp-down-${i + 1}`} />
  </>);
  const removeButton = (id: string, i: number) => <Button size="md" variant="ghost" leadingIcon={<Trash2 size={16} />} onClick={() => remove(id)} data-testid={`vp-remove-${i + 1}`}>{t('Delete')}</Button>;
  const placeButton = <Button size="md" variant="secondary" leadingIcon={<Scan size={16} />} aria-pressed={placing} disabled={!cur} onClick={() => setPlacing((v) => !v)} data-testid="vp-place">{t('Set the area again')}</Button>;

  const list = (
    <ol className="lf-vp-list">
      {!phone && (
        <li className="lf-vp-item" data-selected={sel === null || undefined}>
          <button type="button" className="lf-vp-item__name" aria-pressed={sel === null} onClick={() => select(null)}>
            <CropThumb url={usedPhoto ? files[usedPhoto]?.url : null} region={null} />
            <span><b>{t('Whole view')}</b><span className="lf-caption">{t('Always the first screen')}</span></span>
          </button>
        </li>
      )}
      {points.map((v, i) => {
        const on = v.id === cur?.id;
        return (
          <li key={v.id} className="lf-vp-item" data-selected={on || undefined} data-testid={`vp-item-${i + 1}`}>
            <div className="lf-vp-item__head">
              <button type="button" className="lf-vp-item__name" aria-expanded={on} onClick={() => select(v.id)}>
                {thumb(v)}
                <span><b>{i + 1}. {nameOf(v, i)}</b>{!phone && v.description && <span className="lf-caption">{v.description}</span>}
                  {invalid.has(v.id) && <span className="lf-caption lf-vp-warn">{t('Set the area again')}</span>}</span>
              </button>
              {phone && moveButtons(i, false)}
            </div>
            {on && (phone ? <div className="lf-vp-item__body">{fields(v)}<div className="lf-vp-actions">{placeButton}{removeButton(v.id, i)}</div></div>
              : <div className="lf-vp-actions">{moveButtons(i, true)}{removeButton(v.id, i)}</div>)}
          </li>
        );
      })}
    </ol>
  );
  const listHead = (
    <>
      <div className="lf-vp-head">
        <h2>{t('Viewing points {n}', { n: points.length })}</h2>
        {phone ? <span className="lf-vp-actions">{history}</span> : <Button size="md" variant="secondary" leadingIcon={<Plus size={16} />} disabled={!canAdd} onClick={addSpot} data-testid="vp-add">{t('Add')}</Button>}
      </div>
      {!phone && <p className="lf-caption lf-vp-lead">{t('Videos, card news and web tours share the order and words you set here.')}</p>}
      {points.length >= MAX_VIEWPOINTS && <p className="lf-caption lf-vp-lead">{t('{max} points is the most. Remove one to add another.', { max: MAX_VIEWPOINTS })}</p>}
      {failed && <p className="lf-caption lf-vp-warn" role="alert">{failed}</p>}
      <SourceChanges sh={sh} />
    </>
  );

  // ── 카드 띠 (카드뉴스 · 영상) ──
  const strip = (card || s.viewpointFormat === 'tour-video') && !phone && pages.length > 0 && (
    <section className="lf-vp-strip">
      <div className="lf-vp-head"><h2>{card ? t('{n} cards', { n: pages.length }) : t('{n} scenes', { n: pages.length })}</h2><span className="lf-caption">{card ? t('Reordering points reorders the cards') : t('Reordering points reorders the scenes')}</span></div>
      <ol>
        {pages.map((page, i) => (
          <li key={page.key}>
            <button type="button" aria-pressed={page.point ? page.point.id === cur?.id : sel === null} onClick={() => select(page.point?.id ?? null)} data-testid={`vp-card-${i + 1}`}>
              <CropThumb url={files[page.fileId]?.url} region={page.point ? regionOf(page.point) : null} />
              <span className="lf-caption lf-clamp1">{String(i + 1).padStart(2, '0')} {page.point ? nameOf(page.point, points.indexOf(page.point)) : t('Whole')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );

  // ── 오른쪽 ──
  const other: MediaAspect = s.aspect === '1:1' ? '4:5' : '1:1';
  const curDims = cur && isPhotoViewpoint(cur) ? dims[cur.source.fileId] : undefined;
  const keeps = card && cur && isPhotoViewpoint(cur) && !invalid.has(cur.id) && !cur.source.whole && curDims ? fitNote(curDims, ratio, cardImageRatio(other), cur.source) : null;
  const side = !phone && (
    <aside className="lf-vp-side" aria-label={t('Selected point')}>
      {cur ? (
        <>
          <div className="lf-vp-side__head"><span className="lf-vp-num" aria-hidden>{n}</span><h2>{t('Viewing point {n}', { n })}</h2></div>
          {fields(cur)}
          {isPhotoViewpoint(cur) && !invalid.has(cur.id) && (
            <div className="lf-vp-field">
              <span className="lf-mi-label">{t('Zoom range')}</span>
              <SegmentedControl<string> aria-label={t('Zoom range')} size="md" fullWidth value={String(cur.source.zoom)} options={ZOOMS.map((z) => ({ value: String(z.zoom), label: t(z.label) }))}
                onValueChange={(z) => { patch(cur.id, { zoom: Number(z) }); }} />
            </div>
          )}
          {card && isPhotoViewpoint(cur) && !invalid.has(cur.id) && pageIndex >= 0 && (
            <div className="lf-vp-field" data-testid="vp-preview-card">
              <span className="lf-mi-label">{t('Card {n} · {ratio}', { n: String(pageIndex + 1).padStart(2, '0'), ratio: s.aspect })}</span>
              <div className="lf-vp-preview">
                <span style={{ display: 'block', aspectRatio: String(ratio) }}><CropThumb url={files[cur.source.fileId]?.url} region={regionOf(cur)} /></span>
                <span><b>{nameOf(cur, n - 1)}</b><span className="lf-caption">{cur.description}</span></span>
              </div>
            </div>
          )}
          {keeps && (
            <p className="lf-vp-fit" data-tone={keeps === 'ok' ? 'ok' : 'warn'} role="status" data-testid="vp-fit">
              {keeps === 'ok' ? <CircleCheck size={18} aria-hidden /> : <TriangleAlert size={18} aria-hidden />}
              {keeps === 'ok' ? t('The focus stays the same at {ratio}', { ratio: other }) : keeps === 'sides' ? t('The sides are cut off at {ratio}', { ratio: other }) : t('The top and bottom are cut off at {ratio}', { ratio: other })}
            </p>
          )}
        </>
      ) : (
        <>
          <h2>{t('Whole view')}</h2>
          <p className="lf-caption">{t('Always the first screen')}</p>
        </>
      )}
    </aside>
  );

  return (
    <div className="lf-vp-editor" data-phone={phone || undefined} data-testid="points-editor">
      <header className="lf-vp-top">
        {backLink}
        {!phone && <nav aria-label={t('Breadcrumb')} className="lf-vp-crumbs"><Link href="/studio/media" onClick={leave('/studio/media')}>{t('Media Lab')}</Link><span aria-hidden>/</span></nav>}
        <h1 className="lf-clamp1">{title}</h1>
        {!phone && <IconButton size="md" variant="ghost" aria-label={t('Rename')} icon={<Pencil size={16} />} onClick={() => setRenaming(true)} />}
        {!phone && card && <span className="lf-vp-chip"><Images size={14} aria-hidden />{t('Card news · {ratio}', { ratio: s.aspect })}</span>}
        <span className="lf-vp-top__end">
          {saved}
          <FeedbackButton />
          {!phone && history}
          {!phone && convertButton('md')}
          {!phone && card && <Button variant="secondary" size="md" leadingIcon={<Eye size={16} />} onClick={() => setOpen('cards')} data-testid="vp-preview">{t('Preview')}</Button>}
          <Button variant="primary" size={phone ? 'lg' : 'md'} leadingIcon={phone ? undefined : <Check size={16} />} onClick={() => void done()} data-testid="vp-done">{t('Done')}</Button>
        </span>
      </header>
      {phone ? (
        <>
          <div className="lf-vp-phonephoto">{canvas}{relocating && <span className="lf-caption" role="status">{hint}</span>}</div>
          <section className="lf-vp-panel" aria-label={t('Viewing points')}>{listHead}{list}</section>
          <footer className="lf-vp-foot">
            <Button variant="secondary" size="lg" leadingIcon={<Plus size={16} />} disabled={!canAdd} onClick={addSpot} data-testid="vp-add">{t('Add a viewing point')}</Button>
            {convertButton('lg')}
          </footer>
        </>
      ) : (
        <div className="lf-vp-body">
          <section className="lf-vp-panel" aria-label={t('Viewing points')}>{listHead}{list}</section>
          <main className="lf-vp-center" aria-label={t('Preview')}>
            <div className="lf-vp-head"><span className="lf-caption" role="status">{hint}</span>{placeButton}</div>
            {canvas}
            {strip}
          </main>
          {side}
        </div>
      )}
      {(open === 'convert' || open === 'web') && <ConvertDialog sh={sh} ratio={ratio} dims={dims} {...(open === 'web' ? { initial: 'web' as const } : {})} onClose={() => setOpen(null)} />}
      {open === 'cards' && <CardsDialog sh={sh} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** 원본이 바뀌었으면: 달라진 포인트를 보고 고른 것만 다시 가져온다 */
function SourceChanges({ sh }: { sh: Shell }) {
  const { t, p, ed } = sh;
  const [info, setInfo] = useState<{ title: string; changes: ViewpointChange[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void compareMediaViewpointSource(p.id).then((r) => { if (live && 'ok' in r && r.source?.changed && r.source.changes.length) setInfo(r.source); }).catch(() => undefined);
    return () => { live = false; };
  }, [p.id]);
  if (!info) return null;
  const apply = async () => {
    setBusy(true); setError('');
    if (!(await ed.flush())) { setBusy(false); setError(t('Save your changes first, then try again.')); return; }
    const r = await reimportMediaViewpoints(p.id, [...on], ed.revisionNow()).catch(() => null);
    if (r && 'ok' in r) { window.location.reload(); return; }
    setBusy(false); setError(t(r?.error ?? 'Something went wrong. Try again.'));
  };
  const STATUS = { new: 'New point', changed: 'Changed', removed: 'Removed from the original' } as const;
  return (
    <div className="lf-vp-source" data-testid="vp-source">
      <span className="lf-caption">{t('The original “{title}” has different points', { title: info.title })}</span>
      <Button size="md" variant="secondary" onClick={() => setOpen(true)} data-testid="vp-source-open">{t('Compare')}</Button>
      {open && (
        <Dialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={t('The original “{title}” has different points', { title: info.title })} closeLabel={t('Close')} className="lf-vp-dialog"
          footer={<Button variant="primary" size="lg" disabled={busy || !on.size} onClick={() => void apply()} data-testid="vp-reimport">{t('Bring in the checked points')}</Button>}>
          <div className="lf-vp-sec">
            {info.changes.map((c) => c.status === 'removed'
              ? <span key={c.id} className="lf-caption">{`${t(STATUS[c.status])}: ${c.title}`}</span>
              : <Checkbox key={c.id} label={`${t(STATUS[c.status])}: ${c.title}`} checked={on.has(c.id)} onChange={(e) => { const yes = e.currentTarget.checked; setOn((v) => { const x = new Set(v); if (yes) x.add(c.id); else x.delete(c.id); return x; }); }} />)}
            {error && <p className="lf-caption lf-vp-warn" role="alert">{error}</p>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
