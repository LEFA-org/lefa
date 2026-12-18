// Photo Mode S4 · 작품에 사용 (PRD v1 PM-10 · PM-11 · IA v1 6절 · 승인 시안 S4): 대표로 쓰기 · 갤러리에 추가를 누르기 전에 무엇이 바뀌는지 비교하고 확정한다.
// 열 때마다 작품의 지금 상태(대표 · 갤러리)를 새로 읽어 비교한다. 누르면 그 상태(work.rev)를 같이 보내고 — 그사이 다른 탭이 바꿨으면 GALLERY_CHANGED → 최신으로 다시 비교하고 '다시 확인'을 거친 뒤에만 적용한다.
// 규칙(적용 계획 · 카드 잘림)은 @api/lib/photo의 순수 함수가 정본, 서버(lib/photo-results)가 마지막 판정이다. 미리보기는 실제 작품 카드와 같은 CSS(.lf-pcard .lf-thumb)로 그리고 원본 PNG는 자르지 않는다.
import { ArrowRight, Info, Star, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, useToast } from 'ultima-ds';
import { cardCrop, galleryAfter, planApply, PHOTO_UI_CONFIG, versionNote, type ApplyAs, type ApplyPlan } from '@api/lib/photo';
import type { PhotoList, PhotoResultView } from '@api/lib/photo-results';
import { applyPhotoResults, type ApplyOutcome } from '@/actions/photo-results';
import { useT } from '@/lib/i18n';
import { sendPhotoEvent } from '@/lib/photo-events';
import { fetchPhotoList } from '@/components/photo/photo-list';
import '@/styles/photo-apply.css';

export type PhotoApplied = { as: ApplyAs; outcome: Extract<ApplyOutcome, { ok: true }>; /** 처음 적용한 사진 (작품 화면에서 고른다) */ firstMediaId: string | null };
export type PhotoApplyDialogProps = {
  workId: string; open: boolean; as: ApplyAs;
  /** 쓸 결과 (선택 순서) */ resultIds: readonly string[];
  onClose: () => void;
  onApplied: (a: PhotoApplied) => void;
  /** 이미 갤러리에 있다 · 이미 대표다 → '갤러리에서 보기' (작품 화면으로) */
  onViewInGallery?: (mediaId: string | null) => void;
};

/** 작품 카드가 보이는 그대로 (384:220 cover — .lf-pcard .lf-thumb). 원본은 자르지 않고 이 칸이 가리기만 한다 */
export function CardPreview({ url, label, testid }: { url: string | null; label: string; testid?: string }) {
  return (
    <div className="lf-pcard lf-pa__card" data-testid={testid}>
      <div className="lf-thumb">{url && <img src={url} alt="" draggable={false} />}</div>
      <span className="lf-caption">{label}</span>
    </div>
  );
}

const aspectOf = (r: PhotoResultView) => (r.height > 0 ? r.width / r.height : 16 / 9);

export function PhotoApplyDialog(p: PhotoApplyDialogProps) {
  const t = useT(); const { toast } = useToast();
  const [list, setList] = useState<PhotoList | null>(null); const [loading, setLoading] = useState(false); const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);

  const read = async (): Promise<PhotoList | null> => { const my = ++seq.current; const l = await fetchPhotoList(p.workId); return my === seq.current ? l : null; };
  useEffect(() => {
    if (!p.open) return;
    setList(null); setStale(false); setErr(null); setFailed(false); setLoading(true);
    let dead = false;
    (async () => { const l = await read(); if (dead) return; setLoading(false); if (l) setList(l); else setFailed(true); })();
    return () => { dead = true; seq.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, p.workId]);

  const byId = useMemo(() => new Map((list?.results ?? []).map((r) => [r.id, r])), [list]);
  const picked = useMemo(() => p.resultIds.map((id) => byId.get(id)).filter((r): r is PhotoResultView => !!r), [byId, p.resultIds]);
  const work = list?.work ?? null;
  const plan: ApplyPlan | null = useMemo(() => {
    if (!work) return null;
    if (picked.length !== p.resultIds.length) return planApply(p.as, [], { coverId: work.coverId, galleryIds: work.gallery.map((g) => g.id), max: work.max });
    return planApply(p.as, picked.map((r) => ({ resultId: r.id, mediaId: r.mediaId })), { coverId: work.coverId, galleryIds: work.gallery.map((g) => g.id), max: work.max });
  }, [work, picked, p.as, p.resultIds.length]);

  const galleryPos = (mediaId: string | null) => (work && mediaId ? work.gallery.findIndex((g) => g.id === mediaId) + 1 : 0);
  const nowCover = work?.coverId ? work.gallery.find((g) => g.id === work.coverId) ?? null : null;
  const cover = plan?.newCover ? byId.get(plan.newCover) ?? null : null;
  const crop = cover ? cardCrop(aspectOf(cover)) : null;

  const confirm = async () => {
    if (!plan || !plan.canApply || !work || busy) return;
    if (stale) { setStale(false); return; } // 다시 확인: 최신 비교를 봤다
    setBusy(true); setErr(null);
    try {
      const r = await applyPhotoResults(p.workId, [...p.resultIds], p.as, work.rev);
      if (r && 'ok' in r) {
        const first = byId.get(p.resultIds[0]!)?.mediaId ?? null;
        toast({ title: doneTitle(t, p.as, r), description: r.published ? t('Saved to the edited version. You can publish it from Publish settings.') : undefined, tone: 'success' });
        p.onApplied({ as: p.as, outcome: r, firstMediaId: first });
        return;
      }
      const e = r as { code?: string; error?: string; params?: Record<string, string | number> } | undefined;
      if (e?.code === 'GALLERY_CHANGED') {
        const l = await read(); if (l) setList(l); setStale(true);
      } else {
        if (e?.code === 'GALLERY_FULL') { const l = await read(); if (l) setList(l); }
        setErr(e?.error ? t(e.error, e.params) : t('We couldn’t use this photo. Try again.'));
        sendPhotoEvent('photo_failed', p.workId, { stage: 'apply', code: (e?.code ?? 'unknown').toLowerCase().slice(0, 24) });
      }
    } catch { setErr(t('We couldn’t use this photo. Try again.')); sendPhotoEvent('photo_failed', p.workId, { stage: 'apply', code: 'network' }); } finally { setBusy(false); }
  };

  const kind = plan?.kind;
  const title = !plan ? t('Use this photo') : kind === 'first_cover' ? t('Set this photo as the cover?') : kind === 'replace_cover' || kind === 'promote' ? t('Change the cover?')
    : kind === 'same_cover' ? t('This photo is already the cover') : kind === 'exists' ? t('Already in the gallery') : kind === 'missing' ? t('This photo can’t be used') : plan.fresh.length === 1 ? t('Add 1 photo to the gallery?') : t('Add {n} photos to the gallery?', { n: plan.fresh.length });
  const desc = !plan ? undefined : plan.as === 'cover' && plan.canApply ? t('The cover is the photo shown on the work card and first on the work page.')
    : kind === 'add' ? t('New photos go to the end of the gallery. The cover and the current order stay as they are.') : undefined;
  const primary = !plan ? '' : stale ? t('Check again') : kind === 'first_cover' ? t.ctx('Set as cover', 'photo') : kind === 'replace_cover' || kind === 'promote' ? t('Change cover')
    : kind === 'add' ? (plan.fresh.length === 1 ? t('Add 1 photo') : t('Add {n} photos', { n: plan.fresh.length })) : kind === 'exists' || kind === 'same_cover' ? t('View in gallery') : t.ctx('OK', 'photo');
  const onPrimary = () => {
    if (!plan) return;
    if (kind === 'exists' || kind === 'same_cover') { p.onViewInGallery?.(picked[0]?.mediaId ?? null); return; }
    if (kind === 'missing') { p.onClose(); return; }
    void confirm();
  };

  return (
    <Dialog open={p.open} onOpenChange={(o) => { if (!o && !busy) p.onClose(); }} title={title} description={desc} size="md" className="lf-pa" dismissible={!busy}
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={p.onClose} data-testid="photo-apply-cancel">{t('Cancel')}</Button>
        {plan && <Button variant="primary" loading={busy} disabled={kind !== 'exists' && kind !== 'same_cover' && kind !== 'missing' && !plan.canApply} onClick={onPrimary} data-testid="photo-apply-confirm" data-stale={stale || undefined}>{primary}</Button>}
      </>}>
      <div className="lf-pa__body" role="group" aria-label={t('Compare before applying')} tabIndex={0} data-testid="photo-apply" data-kind={kind ?? 'loading'} aria-busy={loading || undefined}>
        {loading && <p className="lf-caption" role="status">{t('Loading')}</p>}
        {failed && <p className="lf-pa__note" data-tone="danger" role="alert"><TriangleAlert size={16} aria-hidden /><span>{t('We couldn’t load your work. Close this and try again.')}</span></p>}
        {stale && <p className="lf-pa__note" data-tone="warn" role="alert" data-testid="photo-apply-stale"><TriangleAlert size={16} aria-hidden /><span>{t('Your work changed somewhere else. We compared it again with the latest. Check it, then apply.')}</span></p>}

        {plan && work && (kind === 'first_cover' || kind === 'replace_cover' || kind === 'promote') && cover && (
          <div className="lf-pa__cols">
            <section className="lf-pa__col" aria-label={t.ctx('Current cover', 'photo')} data-testid="photo-apply-now">
              <h3 className="lf-pa__h">{t.ctx('Current cover', 'photo')}</h3>
              {nowCover ? <>
                <span className="lf-caption">{galleryPos(nowCover.id) ? t('Gallery #{n}', { n: galleryPos(nowCover.id) }) : ' '}</span>
                <div className="lf-pa__pair">
                  <div className="lf-pa__orig"><img src={nowCover.url} alt="" draggable={false} /></div>
                  <CardPreview url={nowCover.url} label={t('How it looks on the card')} />
                </div>
              </> : <p className="lf-pa__none">{t.ctx('No cover yet', 'photo')}</p>}
            </section>
            <ArrowRight size={20} className="lf-pa__arrow" aria-hidden />
            <section className="lf-pa__col" aria-label={t('New cover')} data-testid="photo-apply-new">
              <h3 className="lf-pa__h">{t('New cover')}</h3>
              <span className="lf-caption">{newCaption(t, cover)}</span>
              <div className="lf-pa__pair">
                <div className="lf-pa__orig"><img src={cover.url ?? ''} alt="" draggable={false} /></div>
                <div className="lf-pa__cardwrap">
                  <CardPreview url={cover.url} label={t('How it looks on the card')} testid="photo-apply-card" />
                  <span className="lf-pa__chip"><Star size={14} aria-hidden />{t('Will be the cover')}</span>
                </div>
              </div>
            </section>
          </div>
        )}
        {plan && crop?.big && cover && (
          <p className="lf-pa__note" data-tone="warn" data-testid="photo-apply-crop"><TriangleAlert size={16} aria-hidden /><span>{crop.axis === 'top-bottom'
            ? t('On the work card, about {pct}% of this photo is cut off at the top and bottom. A 16:9 photo fits the card best.', { pct: crop.lostPct })
            : t('On the work card, about {pct}% of this photo is cut off at the sides. A 16:9 photo fits the card best.', { pct: crop.lostPct })}</span></p>
        )}

        {plan && work && kind === 'add' && (
          <section aria-label={t('Photos to add')} data-testid="photo-apply-add">
            <ul className="lf-pa__adds">
              {plan.fresh.map((id, n) => { const r = byId.get(id); return r ? (
                <li key={id} className="lf-pa__add"><span className="lf-pa__thumb"><img src={r.url ?? ''} alt="" draggable={false} /><span className="lf-pa__num" aria-label={t('Gallery #{n}', { n: plan.positions[n]! })}>{plan.positions[n]}</span></span></li>
              ) : null; })}
            </ul>
            {plan.skipped.length > 0 && <p className="lf-pa__note" data-tone="info" data-testid="photo-apply-skipped"><Info size={16} aria-hidden /><span>{plan.skipped.length === 1 ? t('1 photo is already in the gallery, so it isn’t added again.') : t('{n} photos are already in the gallery, so they aren’t added again.', { n: plan.skipped.length })}</span></p>}
          </section>
        )}
        {plan && work && plan.autoCover && (
          <p className="lf-pa__note" data-tone="warn" data-testid="photo-apply-autocover"><Star size={16} aria-hidden /><span>{t('This work has no cover yet, so the first photo you add becomes the cover.')}</span></p>
        )}
        {plan && kind === 'add' && plan.autoCover && cover && (
          <div className="lf-pa__auto"><CardPreview url={cover.url} label={t('How it looks on the card')} testid="photo-apply-card" /></div>
        )}
        {plan && kind === 'same_cover' && <p className="lf-pa__note" data-tone="info"><Info size={16} aria-hidden /><span>{t('This photo is already the cover. Nothing changes.')}</span></p>}
        {plan && kind === 'exists' && <p className="lf-pa__note" data-tone="info"><Info size={16} aria-hidden /><span>{t('These photos are already in the gallery. Nothing changes.')}</span></p>}
        {plan && kind === 'missing' && <p className="lf-pa__note" data-tone="danger" role="alert"><TriangleAlert size={16} aria-hidden /><span>{t('This photo’s image is gone, so it can’t be used. Take it again.')}</span></p>}

        {plan && work && kind !== 'missing' && kind !== 'exists' && kind !== 'same_cover' && (
          <section className="lf-pa__order" aria-label={t('Gallery order')} data-testid="photo-apply-order">
            <h3 className="lf-pa__h">{t('Gallery order')}</h3>
            <OrderStrip work={work} plan={plan} byId={byId} />
            <p className="lf-caption" data-testid="photo-apply-order-note">{orderNote(t, plan, work.coverId ? galleryPos(work.coverId) : 0)}</p>
          </section>
        )}
        {plan?.full && <p className="lf-pa__note" data-tone="danger" role="alert" data-testid="photo-apply-full"><TriangleAlert size={16} aria-hidden /><span>{plan.full.room > 0
          ? t('This work has room for {room} more photos (up to {max}).', { room: plan.full.room, max: plan.full.max }) : t('This work already has {max} photos. Remove some to add more.', { max: plan.full.max })}</span></p>}
        {err && <p className="lf-pa__note" data-tone="danger" role="alert" data-testid="photo-apply-error"><TriangleAlert size={16} aria-hidden /><span>{err}</span></p>}
        {work?.published && plan?.canApply && <p className="lf-pa__note" data-tone="info" data-testid="photo-apply-published"><Info size={16} aria-hidden /><span>{t('Saved to the edited version. You can publish it from Publish settings.')}</span></p>}
      </div>
    </Dialog>
  );
}

type TT = ReturnType<typeof useT>;
const newCaption = (t: TT, r: PhotoResultView) => {
  const v = r.revision ? t('Model v{n}', { n: r.revision.number }) : null;
  return [t('Shot in Photo Mode'), v, t('The original PNG isn’t cropped')].filter(Boolean).join(' · ');
};
function doneTitle(t: TT, as: ApplyAs, r: Extract<ApplyOutcome, { ok: true }>): string {
  if (as === 'cover') return r.coverChanged ? t('Cover changed') : t('Already up to date');
  if (r.added === 0) return t('Already in the gallery');
  return r.autoCover ? t('Added to the gallery and set as the cover') : r.added === 1 ? t('1 photo added to the gallery') : t('{n} photos added to the gallery', { n: r.added });
}
function orderNote(t: TT, plan: ApplyPlan, coverPos: number): string {
  const first = plan.positions[0], last = plan.positions[plan.positions.length - 1];
  switch (plan.kind) {
    case 'first_cover': return t('This work had no cover. The photo goes in as gallery #{n} and becomes the cover.', { n: first ?? 1 });
    case 'replace_cover': return coverPos ? t('The current cover stays at gallery #{n}. The new photo is added once, at the end (#{m}).', { n: coverPos, m: first ?? 0 }) : t('The new photo is added once, at the end (#{m}).', { m: first ?? 0 });
    case 'promote': return t('The new cover stays where it is in the gallery. Nothing is added.');
    default: return plan.fresh.length === 1 ? t('The cover and current order stay. The new photo goes at the end (#{n}).', { n: first ?? 0 })
      : t('The cover and current order stay. The new photos go at the end (#{a} to #{b}).', { a: first ?? 0, b: last ?? 0 });
  }
}

/** 갤러리 순서 한 줄: 지금 순서(앞 몇 장) + 새로 붙을 것 (표시). 너무 길면 가운데를 …로 */
function OrderStrip({ work, plan, byId }: { work: PhotoList['work']; plan: ApplyPlan; byId: Map<string, PhotoResultView> }) {
  const t = useT();
  const after = galleryAfter({ coverId: work.coverId, galleryIds: work.gallery.map((g) => g.id), max: work.max }, plan);
  const max = PHOTO_UI_CONFIG.apply.orderThumbs;
  const newCount = plan.fresh.length;
  const nowShown = Math.max(1, max - Math.min(newCount, max - 1));
  const nowEntries = after.filter((e) => e.kind === 'now');
  const newEntries = after.filter((e) => e.kind === 'new');
  const items = [
    ...nowEntries.slice(0, nowShown).map((e, i) => ({ key: `n${i}`, url: work.gallery[i]?.url ?? '', isNew: false, cover: e.kind === 'now' && e.mediaId === work.coverId, num: i + 1 })),
    ...newEntries.slice(0, Math.max(1, max - Math.min(nowEntries.length, nowShown))).map((e, i) => ({ key: `w${i}`, url: e.kind === 'new' ? byId.get(e.resultId)?.url ?? '' : '', isNew: true, cover: e.kind === 'new' && e.resultId === plan.newCover, num: nowEntries.length + i + 1 })),
  ];
  const hiddenNow = nowEntries.length > nowShown; const hiddenNew = newEntries.length > items.filter((i) => i.isNew).length;
  return (
    <ul className="lf-pa__strip">
      {items.map((it, idx) => (
        <li key={it.key} className="lf-pa__sitem" data-new={it.isNew || undefined} data-cover={it.cover || undefined}>
          <span className="lf-pa__thumb"><img src={it.url} alt="" draggable={false} /><span className="lf-pa__num" aria-label={it.isNew ? t('New photo, gallery #{n}', { n: it.num }) : t('Gallery #{n}', { n: it.num })}>{it.num}</span></span>
          {it.isNew && <span className="lf-pa__new">{t.ctx('New', 'photo')}</span>}
          {hiddenNow && !it.isNew && idx === nowShown - 1 && <span className="lf-pa__more" aria-hidden>…</span>}
        </li>
      ))}
      {hiddenNew && <li className="lf-pa__more" aria-hidden>…</li>}
    </ul>
  );
}
