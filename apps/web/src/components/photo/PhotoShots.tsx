// Photo Mode S5 · 촬영한 사진 (PRD v1 PM-09 ~ 11 · IA v1 6 · 9절 · 승인 시안 S5a ~ S5d): 이 작품에서 찍어 계정에 보관한 사진을 최근순으로 보고, 대표로 쓰기 · 갤러리에 추가 · 설정 복원 · 다운로드 · 삭제를 한다.
// 주소: ?tab=showcase&mode=shots (목록) · &shot=<결과 id> (저장된 결과 한 장 — S3와 같은 화면). 주소를 열었다고 쓰기 · 지우기가 실행되지 않는다. 남의 결과 · 지운 결과는 없는 것과 같다.
// 체크 표시(번호)는 선택 상태, '대표' · '갤러리' 배지는 작품에서 쓰는 상태다. 여러 장은 선택한 순서가 갤러리 맨 뒤에 붙는 순서 (위 · 아래 단추로 바꾼다). 적용(S4)은 부모가 연다 — 이 화면은 무엇을 쓸지만 정한다.
import { ArrowDown, ArrowLeft, ArrowUp, Box, Camera, Check, CloudCheck, Download, Expand, ImagePlus, Images, RotateCcw, SlidersHorizontal, Star, Trash2, TriangleAlert, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, useToast } from 'ultima-ds';
import { isUsed, keepSelected, moveSelected, ratioLabel, toggleSelect, useLine, versionNote, type UsedIn } from '@api/lib/photo';
import { PHOTO_RESULTS_CONFIG } from '@api/lib/photo-results-config';
import type { PhotoList, PhotoResultView } from '@api/lib/photo-results';
import { removeProjectPhoto } from '@/actions/studio';
import { deletePhotoResult } from '@/actions/photo-results';
import { PhotoResultPanel } from '@/components/photo/PhotoResultPanel';
import { fetchPhotoList } from '@/components/photo/photo-list';
import { useT } from '@/lib/i18n';
import { sendPhotoEvent } from '@/lib/photo-events';
import '@/styles/photo-result.css';
import '@/styles/photo-shots.css';

export type PhotoShotsProps = {
  workId: string; workTitle: string; currentNumber: number | null;
  /** 주소의 shot= (저장된 결과 한 장) — 없으면 목록 */
  shotId: string | null;
  /** 바뀐 뒤(적용 · 지우기 · 빼기) 목록을 다시 읽게 하는 값 */
  version: number;
  /** 지금 열 수 있는 모델 버전인가 (준비됨 · 3D 가능) — '촬영 설정으로 열기'를 켠다 */
  canOpenRevision: (revisionId: string) => boolean;
  onBack: () => void;
  onOpenShot: (id: string | null) => void;
  onUseAsCover: (id: string) => void;
  onAddToGallery: (ids: string[]) => void;
  /** 촬영 화면(S1)으로 — snapshot을 복원한다. revisionId = 그 사진을 찍은 버전(열기) 또는 null(현재 버전) */
  onOpenInShooting: (r: PhotoResultView, revisionId: string | null) => void;
  /** 촬영 화면(S1)으로 — 복원 없이 */
  onShoot: () => void;
  /** 작품 화면에서 보기 (고른 사진을 고른 채로) */
  onViewInWork: (mediaId: string | null) => void;
  /** 작품의 갤러리가 바뀌었다 (갤러리에서 뺐다) — 작품 화면 데이터를 다시 읽는다 */
  onWorkChanged: () => void;
};

const downloadName = (r: PhotoResultView) => `lefa-photo-${r.createdAt.slice(0, 19).replace(/[:T-]/g, '')}.png`;

export function PhotoShots(p: PhotoShotsProps) {
  const t = useT(); const { toast } = useToast();
  const [list, setList] = useState<PhotoList | null>(null); const [loaded, setLoaded] = useState(false); const [failed, setFailed] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [confirmDel, setConfirmDel] = useState<string | null>(null); const [inUse, setInUse] = useState<{ id: string; usedIn: UsedIn } | null>(null);
  const [busy, setBusy] = useState(false);
  const refocus = useRef<{ id: string; on: 'up' | 'down' } | null>(null);

  const reload = useCallback(async () => {
    const l = await fetchPhotoList(p.workId);
    if (l) { setList(l); setFailed(false); setOrder((o) => keepSelected(o, new Set(l.results.map((r) => r.id)))); } else setFailed(true);
    setLoaded(true);
    return l;
  }, [p.workId]);
  useEffect(() => { void reload(); }, [reload, p.version]);

  const results = list?.results ?? [];
  const byId = useMemo(() => new Map(results.map((r) => [r.id, r])), [results]);
  const work = list?.work ?? null;
  const galleryIds = useMemo(() => (work?.gallery ?? []).map((g) => g.id), [work]);
  const picked = order.map((id) => byId.get(id)).filter((r): r is PhotoResultView => !!r);
  const one = picked.length === 1 ? picked[0]! : null;
  const max = PHOTO_RESULTS_CONFIG.maxApplyBatch;

  // 선택 순서를 바꾼 뒤 눌렀던 단추로 포커스를 돌려준다
  useEffect(() => {
    const r = refocus.current; if (!r) return; refocus.current = null;
    const q = (on: string) => document.querySelector<HTMLButtonElement>(`[data-move="${on}"][data-id="${r.id}"]`);
    const want = q(r.on); (want && !want.disabled ? want : q(r.on === 'up' ? 'down' : 'up'))?.focus();
  }, [order]);

  // Escape: 가장 위의 것부터 — 열린 창은 그 창이 닫고, 없으면 선택을 풀고, 선택이 없으면 열었던 곳으로
  useEffect(() => {
    if (p.shotId) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.ult-dialog')) return;
      if (order.length) setOrder([]); else p.onBack();
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [order.length, p.shotId, p.onBack]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 저장된 결과 한 장 (shot=): 없는 · 남의 · 지운 결과면 목록으로 돌아가 알린다
  const shot = p.shotId ? byId.get(p.shotId) ?? null : null;
  const missingShot = !!p.shotId && loaded && !!list && !shot;
  useEffect(() => { if (missingShot) { p.onOpenShot(null); toast({ title: t('We couldn’t find that photo.'), tone: 'danger' }); } }, [missingShot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (p.shotId && shot && work) {
    return (
      <PhotoResultPanel workTitle={p.workTitle} modelVersion={shot.revision?.number ?? null} imageUrl={shot.url} width={shot.width} height={shot.height} aspectLabel={ratioLabel(shot.snapshot.frame.aspect, shot.width, shot.height)}
        phase={shot.url ? { kind: 'saved', resultId: shot.id } : { kind: 'render_failed', code: 'IMAGE_MISSING', suggest: null }} hasCover={!!work.coverId}
        onBack={() => p.onOpenShot(null)} onRetrySave={() => undefined}
        onDownload={() => download(shot)} onContinue={() => p.onOpenInShooting(shot, null)}
        onUseAsCover={shot.url && !shot.usedIn.cover ? () => p.onUseAsCover(shot.id) : undefined}
        onAddToGallery={shot.url && !shot.usedIn.gallery ? () => p.onAddToGallery([shot.id]) : undefined} />
    );
  }
  if (p.shotId && !loaded) return <section className="lf-psh" data-testid="photo-shots" data-state="loading" aria-busy><p className="lf-caption" role="status">{t('Loading')}</p></section>;

  function download(r: PhotoResultView) {
    if (!r.url) return;
    const a = document.createElement('a'); a.href = r.url; a.download = downloadName(r); document.body.appendChild(a); a.click(); a.remove();
    sendPhotoEvent('photo_downloaded', p.workId, { stage: 'download' });
  }

  // ── 삭제: 쓰는 동안은 막는다 (S5d). 쓰지 않으면 확인 뒤 지운다
  const askDelete = (r: PhotoResultView) => { if (isUsed(r.usedIn)) setInUse({ id: r.id, usedIn: r.usedIn }); else setConfirmDel(r.id); };
  const doDelete = async () => {
    const id = confirmDel; if (!id || busy) return; setBusy(true);
    try {
      const r = await deletePhotoResult(id);
      if (r && 'ok' in r) { setConfirmDel(null); setOrder((o) => o.filter((x) => x !== id)); toast({ title: t('Photo deleted'), tone: 'success' }); await reload(); p.onWorkChanged(); return; }
      const e = r as { code?: string; error?: string; usedIn?: UsedIn } | undefined;
      setConfirmDel(null);
      if (e?.code === 'IN_USE' && e.usedIn) { setInUse({ id, usedIn: e.usedIn }); await reload(); } else { toast({ title: e?.error ? t(e.error) : t('We couldn’t delete this photo. Try again.'), tone: 'danger' }); sendPhotoEvent('photo_failed', p.workId, { stage: 'apply', code: 'delete' }); }
    } catch { setConfirmDel(null); toast({ title: t('We couldn’t delete this photo. Try again.'), tone: 'danger' }); } finally { setBusy(false); }
  };
  const removeFromGallery = async (r: PhotoResultView) => {
    if (!r.mediaId || !work || busy) return; setBusy(true);
    try {
      const res = await removeProjectPhoto(p.workId, r.mediaId, work.coverId);
      if (res?.ok) { toast({ title: t('Removed from the gallery'), tone: 'success' }); setInUse(null); await reload(); p.onWorkChanged(); }
      else { toast({ title: res?.code === 'COVER_CHANGED' ? t('The cover changed somewhere else. Check it and try again.') : res?.error ? t(res.error) : t('We couldn’t remove it. Try again.'), tone: 'danger' }); await reload(); }
    } catch { toast({ title: t('We couldn’t remove it. Try again.'), tone: 'danger' }); } finally { setBusy(false); }
  };

  const modelNote = (r: PhotoResultView) => versionNote(r.revision ? { number: r.revision.number, current: r.revision.current } : null, p.currentNumber);
  const day = (iso: string) => (new Date(iso).toDateString() === new Date().toDateString() ? t.ctx('Today', 'photo') : t.date(iso));
  const sourceLabel = (r: PhotoResultView) => (r.source === 'composition' ? t('Suggested view') : r.source === 'detail' ? t.ctx('Close-up', 'photo') : t('Your own view'));
  const toggle = (id: string) => setOrder((o) => toggleSelect(o, id, max));
  const usedText = (r: PhotoResultView): string => {
    const u = useLine(r.usedIn, r.mediaId, galleryIds);
    const parts = [u.cover ? t.ctx('Cover', 'photo') : null, u.galleryPos ? t('Gallery #{n}', { n: u.galleryPos }) : null, u.onlyPublished ? t('Published version') : null, u.edited ? t('Cropped copy') : null].filter(Boolean);
    return parts.length ? parts.join(' · ') : t('Not used yet');
  };
  const inUseRow = inUse ? byId.get(inUse.id) ?? null : null;

  const count = list?.count ?? 0;

  return (
    <section className="lf-psh" data-testid="photo-shots" data-state={!loaded ? 'loading' : failed ? 'error' : results.length ? 'ready' : 'empty'} aria-label={t('My shots')}>
      <header className="lf-phr-top">
        <div className="lf-phr-top__l">
          <button type="button" className="lf-phr-back" onClick={p.onBack} aria-label={t('Back to work')} data-testid="photo-shots-back"><ArrowLeft size={18} aria-hidden /><span className="lf-phr-back__txt">{t('Back to work')}</span></button>
          <span className="lf-phr-crumb" aria-hidden>/</span>
          <span className="lf-phr-work" title={p.workTitle}>{p.workTitle}</span>
          {p.currentNumber !== null && <span className="lf-phr-badge"><Box size={14} aria-hidden />{t('Model v{n}', { n: p.currentNumber })}</span>}
        </div>
        <h1 className="lf-phr-title" data-testid="photo-shots-title">{t('My shots · {n}', { n: count })}</h1>
        <div className="lf-phr-top__r"><span className="lf-phr-chip" data-tone="success"><CloudCheck size={16} aria-hidden /><span>{t.ctx('Saved', 'photo')}</span></span></div>
      </header>

      <div className="lf-psh__body">
        <div className="lf-psh__main">
          <div className="lf-psh__sub"><span>{t('Newest first · photos taken of this work')}</span><span className="lf-psh__subr">{t('Photos in the gallery show a badge')}</span></div>
          {!loaded && <p className="lf-caption" role="status">{t('Loading')}</p>}
          {failed && <p className="lf-pa__note" data-tone="danger" role="alert"><TriangleAlert size={16} aria-hidden /><span>{t('We couldn’t load your shots. Try again.')}</span><Button size="sm" variant="secondary" onClick={() => void reload()}>{t('Try again')}</Button></p>}
          {loaded && !failed && results.length === 0 && (
            <div className="lf-psh__empty" data-testid="photo-shots-empty"><Images size={28} aria-hidden /><b>{t('No shots yet')}</b><span className="lf-caption">{t('Photos you take of the model are saved here. You can use them on your work later.')}</span>
              <Button variant="primary" leadingIcon={<Camera size={16} />} onClick={p.onShoot} data-testid="photo-shots-shoot">{t('Take a photo')}</Button></div>
          )}
          {results.length > 0 && (
            <ul className="lf-psh__grid" data-testid="photo-shots-grid">
              {results.map((r) => {
                const n = order.indexOf(r.id); const on = n >= 0; const v = modelNote(r);
                return (
                  <li key={r.id} className="lf-psh__li">
                    <button type="button" role="checkbox" aria-checked={on} className="lf-psh__card" data-selected={on || undefined} data-testid="photo-shot" data-id={r.id} data-old={v.kind === 'old' || undefined}
                      aria-label={[t('Photo'), ratioLabel(r.snapshot.frame.aspect, r.width, r.height), v.kind === 'unknown' ? null : t('Model v{n}', { n: v.n }), r.usedIn.cover ? t.ctx('Cover', 'photo') : null, r.usedIn.gallery ? t('In the gallery') : null, day(r.createdAt)].filter(Boolean).join(', ')}
                      onClick={() => toggle(r.id)}>
                      <span className="lf-psh__img" data-missing={!r.url || undefined}>{r.url ? <img src={r.url} alt="" draggable={false} loading="lazy" /> : <span className="lf-caption">{t('The image file is gone')}</span>}</span>
                      <span className="lf-psh__check" data-on={on || undefined} aria-hidden>{on ? (order.length > 1 ? <b>{n + 1}</b> : <Check size={14} />) : null}</span>
                      <span className="lf-psh__badges">
                        {r.usedIn.cover && <span className="lf-psh__badge"><Star size={12} aria-hidden />{t.ctx('Cover', 'photo')}</span>}
                        {r.usedIn.gallery && <span className="lf-psh__badge"><ImagePlus size={12} aria-hidden />{t('Gallery')}</span>}
                      </span>
                      <span className="lf-psh__meta">
                        <span className="lf-psh__chip">{ratioLabel(r.snapshot.frame.aspect, r.width, r.height)}</span>
                        {v.kind === 'old' ? <span className="lf-psh__chip" data-tone="warn"><RotateCcw size={12} aria-hidden />v{v.n}</span> : v.kind === 'current' ? <span className="lf-psh__chip">v{v.n}</span> : null}
                        <span className="lf-psh__day">{day(r.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="lf-psh__side" data-testid="photo-shots-side" data-count={picked.length} aria-label={t('Selected shots')}>
          {picked.length === 0 && <><h2 className="lf-phr-side__h">{t('Pick a photo')}</h2><p className="lf-caption">{t('Choose one photo to use it, or several to add them to the gallery together.')}</p></>}
          {one && work && (() => {
            const v = modelNote(one); const used = isUsed(one.usedIn); const canRestore = !!one.revision && p.canOpenRevision(one.revision.id);
            return (
              <div className="lf-psh__one" data-testid="photo-shots-one">
                <h2 className="lf-phr-side__h">{t('1 selected')}</h2>
                <div className="lf-psh__prev"><div className="lf-psh__previmg" style={one.width && one.height ? { aspectRatio: `${one.width} / ${one.height}` } : undefined}>{one.url ? <img src={one.url} alt="" draggable={false} /> : null}</div></div>
                {v.kind === 'old' && <div className="lf-phr-box lf-psh__old" data-tone="warn" data-testid="photo-shots-old"><span className="lf-phr-box__icon"><RotateCcw size={16} aria-hidden /></span>
                  <div className="lf-phr-box__txt"><span>{t('Shot with v{a}, current v{b}. You can use this photo as it is, or take it again with the current model.', { a: v.n, b: v.current ?? '—' })}</span></div></div>}
                <dl className="lf-phr-info">
                  {v.kind === 'old' ? <>
                    <div className="lf-phr-info__row"><dt>{t('Shot with')}</dt><dd>v{v.n}</dd></div>
                    <div className="lf-phr-info__row"><dt>{t('Current model')}</dt><dd>{v.current !== null ? `v${v.current}` : '—'}</dd></div>
                  </> : <div className="lf-phr-info__row"><dt>{t('Model version')}</dt><dd>{v.kind === 'current' ? `v${v.n}` : '—'}</dd></div>}
                  <div className="lf-phr-info__row"><dt>{t.ctx('Size', 'photo')}</dt><dd>{one.width} × {one.height} px · {one.url ? 'PNG' : '—'}</dd></div>
                  {v.kind !== 'old' && <div className="lf-phr-info__row"><dt>{t.ctx('Ratio', 'photo')}</dt><dd>{ratioLabel(one.snapshot.frame.aspect, one.width, one.height)}</dd></div>}
                  <div className="lf-phr-info__row" data-testid="photo-shots-used"><dt>{t('In use')}</dt><dd>{usedText(one)}</dd></div>
                </dl>
                <div className="lf-phr-acts">
                  {one.url && !one.usedIn.cover && <Button variant="primary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<Star size={16} />} onClick={() => p.onUseAsCover(one.id)} data-testid="photo-shots-cover">{t.ctx('Use as cover', 'photo')}</Button>}
                  {one.url && !one.usedIn.gallery && <Button variant={one.usedIn.cover ? 'primary' : 'secondary'} size="lg" fullWidth className="lf-phr-btn" leadingIcon={<ImagePlus size={16} />} onClick={() => p.onAddToGallery([one.id])} data-testid="photo-shots-gallery">{t('Add to gallery')}</Button>}
                  {one.usedIn.gallery && <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<ImagePlus size={16} />} loading={busy} onClick={() => void removeFromGallery(one)} data-testid="photo-shots-unuse">{t('Remove from gallery')}</Button>}
                  {v.kind === 'old' && <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<Camera size={16} />} onClick={() => p.onOpenInShooting(one, null)} data-testid="photo-shots-retake">{t('Shoot again with the current model')}</Button>}
                  <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<SlidersHorizontal size={16} />} disabled={!canRestore} onClick={() => p.onOpenInShooting(one, one.revision!.id)} data-testid="photo-shots-settings">{t('Open in shooting settings')}</Button>
                  <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<Expand size={16} />} onClick={() => p.onOpenShot(one.id)} data-testid="photo-shots-view">{t('View result')}</Button>
                  {one.url && <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<Download size={16} />} onClick={() => download(one)} data-testid="photo-shots-download">{t('Download PNG')}</Button>}
                  <button type="button" className="lf-phr-link" onClick={() => askDelete(one)} data-testid="photo-shots-delete" data-used={used || undefined}><Trash2 size={16} aria-hidden />{t('Delete')}</button>
                </div>
                {v.kind === 'old' && !canRestore && <p className="lf-phr-hint" data-testid="photo-shots-norestore">{t('v{n} can’t be opened, so only restoring its settings is blocked. You can keep using the photo.', { n: v.n })}</p>}
                {v.kind === 'old' && canRestore && <p className="lf-phr-hint">{t('If v{n} can’t be opened, only restoring its settings is blocked. You can keep using the photo.', { n: v.n })}</p>}
              </div>
            );
          })()}
          {picked.length > 1 && work && (() => {
            const fresh = picked.filter((r) => r.mediaId && !galleryIds.includes(r.mediaId));
            const room = work.room;
            return (
              <div className="lf-psh__many" data-testid="photo-shots-many">
                <h2 className="lf-phr-side__h">{t('{n} photos selected', { n: picked.length })}</h2>
                <p className="lf-caption">{t('This is the order they’re added to the end of the gallery, from the top.')}</p>
                <ol className="lf-psh__rows">
                  {picked.map((r, i) => {
                    const dup = !!r.mediaId && galleryIds.includes(r.mediaId);
                    return (
                      <li key={r.id} className="lf-psh__row" data-testid="photo-shots-row" data-id={r.id}>
                        <span className="lf-psh__rnum" aria-hidden>{i + 1}</span>
                        <span className="lf-psh__rtext"><span>{sourceLabel(r)} · {ratioLabel(r.snapshot.frame.aspect, r.width, r.height)}</span>{dup && <span className="lf-psh__dup">{t('Already in the gallery · skipped')}</span>}</span>
                        <span className="lf-psh__rbtns">
                          <button type="button" className="lf-psh__mv" data-move="up" data-id={r.id} disabled={i === 0} aria-label={t('Move {name} up', { name: `${i + 1}` })} onClick={() => { refocus.current = { id: r.id, on: 'up' }; setOrder((o) => moveSelected(o, r.id, -1)); }}><ArrowUp size={18} aria-hidden /></button>
                          <button type="button" className="lf-psh__mv" data-move="down" data-id={r.id} disabled={i === picked.length - 1} aria-label={t('Move {name} down', { name: `${i + 1}` })} onClick={() => { refocus.current = { id: r.id, on: 'down' }; setOrder((o) => moveSelected(o, r.id, 1)); }}><ArrowDown size={18} aria-hidden /></button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <div className="lf-phr-acts">
                  {fresh.length > 0
                    ? <Button variant="primary" size="lg" fullWidth className="lf-phr-btn" leadingIcon={<ImagePlus size={16} />} onClick={() => p.onAddToGallery(picked.map((r) => r.id))} data-testid="photo-shots-add-many">{fresh.length === 1 ? t('Add 1 photo') : t('Add {n} photos', { n: fresh.length })}</Button>
                    : <Button variant="secondary" size="lg" fullWidth className="lf-phr-btn" onClick={() => p.onViewInWork(null)} data-testid="photo-shots-view-gallery">{t('View in gallery')}</Button>}
                  <p className="lf-phr-hint">{room < fresh.length ? t('This work has room for {room} more photos (up to {max}).', { room, max: work.max }) : t('The cover and the current gallery order stay as they are.')}</p>
                  <button type="button" className="lf-phr-link" onClick={() => setOrder([])} data-testid="photo-shots-clear"><X size={16} aria-hidden />{t('Clear selection')}</button>
                </div>
              </div>
            );
          })()}
        </aside>
      </div>

      <Dialog open={!!confirmDel} onOpenChange={(o) => { if (!o && !busy) setConfirmDel(null); }} size="sm" title={t('Delete this photo?')} description={t('The photo and its shooting settings are deleted from My shots. This can’t be undone.')}
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setConfirmDel(null)}>{t('Cancel')}</Button><Button variant="danger" loading={busy} onClick={() => void doDelete()} data-testid="photo-shots-delete-confirm">{t('Delete')}</Button></>} />
      <Dialog open={!!inUse} onOpenChange={(o) => { if (!o) setInUse(null); }} size="sm" title={t('You can’t delete this photo')} description={inUse ? inUseText(t, useLine(inUse.usedIn, inUseRow?.mediaId ?? null, galleryIds)) : undefined}
        footer={<><Button variant="secondary" onClick={() => { const m = inUseRow?.mediaId ?? null; setInUse(null); p.onViewInWork(m); }} data-testid="photo-shots-inuse-view">{t('View in the work')}</Button><Button variant="primary" onClick={() => setInUse(null)} data-testid="photo-shots-inuse-ok">{t.ctx('OK', 'photo')}</Button></>} />
    </section>
  );
}

function inUseText(t: ReturnType<typeof useT>, l: ReturnType<typeof useLine> | null): string {
  const parts = [l?.cover ? t.ctx('Cover', 'photo') : null, l?.galleryPos ? t('Gallery #{n}', { n: l.galleryPos }) : null, l?.onlyPublished ? t('Published version') : null, l?.edited ? t('Cropped copy') : null].filter(Boolean);
  return t('Your work is using this photo ({where}). Remove it from the work first, then you can delete it.', { where: parts.length ? parts.join(' · ') : t('In use') });
}
