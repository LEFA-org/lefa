// 결과를 작품에 쓰기 (Studio IA v2 S7 · D22 FT-IA-C4 · C5): 작품에 이어진 작업의 정지 이미지 결과 화면 옆 칸.
// 계정에 저장한 결과만 적용할 수 있다 (저장 전에는 Apply가 꺼진다 — 저장 실패면 그 이유와 다시 저장). Use as cover = 갤러리 맨 앞 + 표지, Add to gallery = 맨 뒤.
// 지금 / 적용하면 그림 줄로 견준 뒤 Apply. 같은 결과는 한 번만 들어간다(서버가 보장 — 다시 누르면 "이미 있어요"). 다른 탭이 표지를 바꿨으면 COVER_CHANGED → 새 표지와 견주고 다시 고른다.
// 쓰기는 작품의 고치는 쪽에만 — 공개 작품은 작품의 게시 확인(창작자 공간이 꺼져 있으면 Publish changes)으로 안내한다 (주인 결정: 따로 확인 창 없음)
import { AlertTriangle, ArrowRight, Box, CheckCircle2, ImagePlus, RefreshCw, Star } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, Progress, useToast } from '@/ui';
import { applyOutput } from '@/actions/media-outputs';
import { LinkButton } from '@/components/LinkButton';
import type { OutputSaver } from '@/components/media/SavedOutput';
import { useT } from '@/lib/i18n';
import { RETURN_CONFIG, afterApply, compareStrip, workReturnHref, type EntryIntent, type EntryOrigin } from '@api/lib/media-entry-config';
import type { ApplyCode, ApplyView, SavedOutput } from '@api/lib/media-outputs';
import '@/styles/media-apply.css';

/** 서버 거절 코드 → 문구 (영어 문장이 번역 키 — lib/media-outputs의 문구와 같다) */
const REFUSAL: Record<Exclude<ApplyCode, 'COVER_CHANGED'>, string> = {
  NOT_FOUND: 'We couldn’t find that image or work.',
  EXPIRED: 'The copy in your account has expired. Save it again to use it.',
  NOT_IMAGE: 'Only an image can be used in a work.',
  TOO_LARGE: 'This image is larger than 20 MB.',
  SAMPLE: 'This image was made from a sample model, so it can’t be used in your work.',
  UNKNOWN_SOURCE: 'We can’t tell what this image was made from, so it can’t be used in a work.',
  GALLERY_FULL: 'This work already has {max} photos. Remove some to add more.',
};
type As = 'cover' | 'gallery';

export function ApplyToWork({ apply, saved, saver, blob, resultUrl, mediaProjectId, intent, origin, sample, madeFrom, refresh }: {
  apply: ApplyView; saved: SavedOutput | null; saver: OutputSaver; blob: Blob | null;
  /** 결과 그림 (이 기기의 파일 또는 계정 사본의 미리보기) */
  resultUrl: string | null; mediaProjectId: string; intent: EntryIntent | null; origin: EntryOrigin | null;
  /** 샘플 모델로 만든 작업 (적용할 수 없다 — 서버도 SAMPLE로 거절한다) */
  sample: boolean;
  /** 결과를 만든 모델 버전 (작품의 지금 버전과 다르면 알린다). 모델이 없으면 null */
  madeFrom: number | null;
  refresh: () => void;
}) {
  const t = useT(); const { toast } = useToast();
  const w = apply.work;
  // 홍보물(promo)은 기본이 내려받기만 (스펙 §5.1-5) — 고른 것 없이 열고, 사용자가 직접 골라야 Apply가 켜진다
  const [as, setAs] = useState<As | null>(intent === 'promo' ? null : intent === 'cover' ? 'cover' : 'gallery');
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ code: ApplyCode; params?: Record<string, number> } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [offline, setOffline] = useState(false);
  // 방금 적용한 것: 다시 읽기가 오기 전에도 "이미 있어요"로 (두 번 눌러 알림이 두 번 뜨지 않게)
  const [done, setDone] = useState<{ as: As; mediaId: string } | null>(null);
  const back = workReturnHref(w.id, origin ?? 'showcase', mediaProjectId);
  const applied = apply.applied ?? (done ? { mediaId: done.mediaId, inGallery: true, isCover: done.as === 'cover' } : null);
  const already = !!as && (done?.as === as || (!!applied && (as === 'cover' ? applied.isCover && apply.gallery[0]?.id === applied.mediaId : applied.inGallery)));
  const RESULT = '__result';
  const ids = apply.gallery.map((g) => g.id);
  const resultId = applied?.mediaId ?? RESULT;
  const after = afterApply(ids, w.coverId, resultId, as ?? 'gallery');
  const now = compareStrip(ids, RETURN_CONFIG.compareThumbs);
  const next = compareStrip(after.ids, RETURN_CONFIG.compareThumbs, resultId);
  const byId = new Map(apply.gallery.map((g) => [g.id, g]));
  const cover = w.coverId ? byId.get(w.coverId) ?? null : null;

  const thumb = (id: string, coverId: string | null, key: string) => {
    const g = byId.get(id); const isResult = id === resultId; const url = isResult ? resultUrl : g && g.kind !== 'video' ? g.url : null;
    const at = ids.indexOf(id);
    return (
      <li key={key} className="lf-apl__thumb" data-result={isResult || undefined} data-cover={id === coverId || undefined}>
        {url ? <img src={url} alt="" /> : <Box size={16} aria-hidden />}
        {id === coverId && <span className="lf-apl__star"><Star size={12} aria-hidden /><span className="lf-visually-hidden">{t('Cover')}</span></span>}
        <span className="lf-visually-hidden">{isResult ? t('Result') : t(g?.kind === 'video' ? 'Video {n}' : g?.kind === 'render' || g?.kind === 'snapshot' ? '3D render {n}' : 'Photo {n}', { n: at + 1 })}</span>
      </li>
    );
  };
  const strip = (label: string, s: { ids: string[]; gap: boolean }, coverId: string | null, n: string) => (
    <div className="lf-stack" style={{ gap: 6 }}>
      <span className="lf-caption" id={`apl-${n}`}>{label}</span>
      <ol className="lf-apl__strip" aria-labelledby={`apl-${n}`}>
        {s.ids.map((id, i) => (s.gap && i === s.ids.length - 1 ? [<li key="gap" className="lf-apl__gap" aria-hidden>…</li>, thumb(id, coverId, id)] : thumb(id, coverId, id)))}
        {!s.ids.length && <li className="lf-caption">{t('No photos yet')}</li>}
      </ol>
    </div>
  );

  const run = async (choice: As) => {
    if (!saved || busy) return;
    setBusy(true); setRefused(null); setOffline(false);
    try {
      const r = await applyOutput(saved.id, w.id, choice, choice === 'cover' ? w.coverId : undefined);
      if ('ok' in r) {
        setConflict(false); setDone({ as: choice, mediaId: r.mediaId });
        toast({ title: choice === 'cover' ? t('Set as the cover of {work}', { work: w.title }) : t('Added to the gallery of {work}', { work: w.title }), tone: 'success' });
      } else if (r.code === 'COVER_CHANGED') setConflict(true);
      else setRefused({ code: r.code, params: r.params });
    } catch { setOffline(true); } // 연결이 끊겼거나 서버 오류 — 무엇을 썼는지 모르니 다시 읽는다
    finally { setBusy(false); refresh(); }
  };

  const title = <h2 id="apl-title" className="lf-h2">{t('Use it in {work}', { work: w.title })}</h2>;
  if (sample) return (
    <section className="lf-mpanel lf-apl" aria-labelledby="apl-title" data-testid="apply-panel">
      {title}
      <Alert tone="info" title={t(REFUSAL.SAMPLE)} />
    </section>
  );

  const savedLine = saved ? (
    <p className="lf-row lf-apl__saved" data-testid="apply-saved"><CheckCircle2 size={16} aria-hidden />{t('Saved to your account')}</p>
  ) : saver.pct !== null ? (
    <div className="lf-stack" style={{ gap: 6 }} role="status"><span className="lf-caption">{t('Saving to your account… {pct}%', { pct: saver.pct })}</span><Progress value={saver.pct} label={t('Saving to your account')} /></div>
  ) : saver.error ? (
    <Alert tone="warning" icon={<AlertTriangle size={16} />} title={t('Not added to your work')}>
      <span className="lf-stack" style={{ gap: 8 }}>
        <span>{t('The file is on this device, but it wasn’t saved to your account, so it can’t go into your work yet. Check your connection and try again.')} <span className="lf-caption">{saver.error}</span></span>
        <span><Button size="sm" variant="secondary" leadingIcon={<RefreshCw size={14} />} onClick={() => void saver.save()} disabled={!blob} data-testid="apply-retry-save">{t('Try saving again')}</Button></span>
      </span>
    </Alert>
  ) : (
    <div className="lf-stack" style={{ gap: 8 }}>
      <p className="lf-caption">{t('Not saved to your account yet. Apply is off until it’s saved.')}</p>
      {blob ? <div><Button variant="secondary" onClick={() => void saver.save()} data-testid="apply-save">{t('Save to my account')}</Button></div>
        : <p className="lf-caption">{t('Make it again on this device to save a copy to your account.')}</p>}
    </div>
  );

  return (
    <section className="lf-mpanel lf-apl" aria-labelledby="apl-title" data-testid="apply-panel">
      {title}
      {savedLine}
      {intent === 'promo' && <p className="lf-caption">{t('Made for social posts. Download it, or add it to the gallery if you like.')}</p>}
      {madeFrom !== null && w.version !== null && madeFrom !== w.version && (
        <p className="lf-caption" data-testid="apply-version">{t('Made from v{a}. The work now uses v{b}. The picture stays as it is; make a new one from v{b} if you like.', { a: madeFrom, b: w.version })}</p>
      )}

      {conflict ? (
        <div className="lf-stack" style={{ gap: 10 }} role="alert" data-testid="apply-conflict">
          <p>{t('The cover of {work} changed after you started. Compare and choose again.', { work: w.title })}</p>
          <div className="lf-row" style={{ gap: 8 }}>
            <span className="lf-apl__thumb lf-apl__thumb--big">{cover && cover.kind !== 'video' ? <img src={cover.url} alt={t('Current cover')} /> : <Box size={16} aria-label={t('Current cover')} />}</span>
            <ArrowRight size={16} aria-hidden />
            <span className="lf-apl__thumb lf-apl__thumb--big" data-result="">{resultUrl ? <img src={resultUrl} alt={t('Result')} /> : <Box size={16} aria-label={t('Result')} />}</span>
          </div>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            <Button variant="secondary" onClick={() => { setConflict(false); setAs('gallery'); }}>{t('Keep the current cover')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void run('cover')}>{t('Use the new one')}</Button>
          </div>
        </div>
      ) : <>
        <div className="lf-apl__choices" role="radiogroup" aria-label={t('Use it as')}>
          {([['cover', Star, 'Use as cover', 'Goes first in the gallery'], ['gallery', ImagePlus, 'Add to gallery', 'Goes to the end']] as const).map(([k, Icon, name, desc]) => (
            <label key={k} className="lf-apl__choice" data-on={as === k || undefined}>
              <input type="radio" name="apl-as" className="lf-visually-hidden" value={k} checked={as === k} onChange={() => { setAs(k); setRefused(null); }} />
              <b className="lf-row" style={{ gap: 6 }}><Icon size={16} aria-hidden />{t(name)}</b>
              <span className="lf-caption">{t(desc)}</span>
            </label>
          ))}
        </div>
        {strip(t('Now'), now, w.coverId, 'now')}
        {as && strip(t('After you apply'), next, after.coverId, 'after')}
        {as && <p className="lf-caption">{as === 'cover' ? t('The old cover stays in the gallery. The original photo isn’t replaced.') : t('The cover stays as it is.')}</p>}
      </>}

      {offline && <Alert tone="danger" title={t('Couldn’t apply it. Check your connection and try again.')} />}
      {refused && <Alert tone="danger" title={t(REFUSAL[refused.code as Exclude<ApplyCode, 'COVER_CHANGED'>] ?? REFUSAL.NOT_FOUND, refused.params)} />}
      {already ? (
        <div className="lf-stack" style={{ gap: 8 }} data-testid="apply-done">
          <p className="lf-row lf-apl__saved" role="status"><CheckCircle2 size={16} aria-hidden />{as === 'cover' ? t('This is the cover of {work}', { work: w.title }) : t('Added to the gallery of {work}', { work: w.title })}</p>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            <Button variant="secondary" disabled>{as === 'cover' ? t('Cover set') : t('Added to gallery')}</Button>
            <LinkButton href={workReturnHref(w.id, 'showcase', mediaProjectId, applied!.mediaId)} icon={<ArrowRight size={16} />} data-testid="apply-open">{t('Open in Showcase')}</LinkButton>
          </div>
          {w.published && <p className="lf-caption">{t(w.space ? 'This work is public. Visitors see the change after you open Check and publish on the work and replace the published version.' : 'This work is public. Visitors see the change after you press Publish changes on the work.')}</p>}
        </div>
      ) : !conflict && (
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <Button variant="primary" loading={busy} disabled={!saved || busy || !as} onClick={() => as && void run(as)} data-testid="apply-run">{t('Apply to {work}', { work: w.title })}</Button>
          <LinkButton href={back} variant="ghost" data-testid="apply-not-now">{t('Not now')}</LinkButton>
        </div>
      )}
      {!already && w.published && !conflict && <p className="lf-caption">{t(w.space ? 'This work is public. Applying changes the editing copy only; visitors see it after you open Check and publish on the work and replace the published version.' : 'This work is public. Applying changes the editing copy only; visitors see it after you press Publish changes on the work.')}</p>}
    </section>
  );
}
