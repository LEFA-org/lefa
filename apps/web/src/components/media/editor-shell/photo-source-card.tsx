// 이미지 편집기 · "3D 촬영에서 가져왔어요" 카드 (D30 D1): 촬영한 사진으로 만든 이미지에서만 (로더 photoSource가 null이 아닐 때).
// 다시 촬영 = 같은 촬영 화면(origin=media, 편집기에서 온 것)으로 갔다가 저장하면 이 프로젝트의 사진만 바뀌고 글자 · 보정은 그대로. 작품에 사용 = 같은 S4 비교 창(표지 · 갤러리).
// backdrop(원본 PNG를 배경 사진으로 쓴 경우)은 이유를 한 줄로 알린다 — 조명 · 시점은 편집기에서 바꿀 수 없다
import { Camera, Star } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, useToast } from 'ultima-ds';
import { PhotoApplyDialog } from '@/components/photo/PhotoApplyDialog';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { shootUrl, type PhotoSourceReason, type PhotoSourceView } from '@/lib/photo-ml';
import type { ApplyAs } from '@api/lib/photo';
import type { Shell } from './useShell';
import '@/styles/photo-ml.css';

const WHY: Record<PhotoSourceReason, string> = {
  model_changed: 'The model changed after this shot, so the original photo is the background. You can’t change the view or light here, but text and retouching still work.',
  unavailable: 'The model isn’t available now, so the original photo is the background. You can’t change the view or light here, but text and retouching still work.',
  not_reproducible: 'This shot can’t be redrawn exactly, so the original photo is the background. You can’t change the view or light here, but text and retouching still work.',
};
export const photoSourceWhy = (t: T, ps: Pick<PhotoSourceView, 'mode' | 'reason'>): string | null => (ps.mode === 'backdrop' ? t(WHY[ps.reason ?? 'not_reproducible']) : null);

export function PhotoSourceCard({ sh }: { sh: Shell }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const ps = sh.photoSource; const [pick, setPick] = useState(false); const [apply, setApply] = useState<ApplyAs | null>(null); const [busy, setBusy] = useState(false);
  if (!ps) return null;
  const why = photoSourceWhy(t, ps);
  const shootAgain = async () => {
    if (!ps.workId || busy) return;
    setBusy(true);
    // 고치던 글자 · 보정을 먼저 저장한다 — 돌아오면 그대로 있어야 한다
    const ok = await sh.ed.flush();
    if (!ok) { setBusy(false); toast({ title: t('We couldn’t save your changes yet. Try again in a moment.'), tone: 'danger' }); return; }
    router.push(shootUrl(ps.workId, sh.p.id));
  };
  const old = ps.modelVersion !== null && ps.modelVersionNow !== null && ps.modelVersion !== ps.modelVersionNow;
  return (
    <section className="lf-mshot" aria-label={t('Brought in from a 3D shot')} data-testid="photo-source-card" data-mode={ps.mode} data-reason={ps.reason ?? undefined}>
      <div className="lf-mshot__top">
        <span className="lf-mshot__thumb">{ps.thumbUrl ? <img src={ps.thumbUrl} alt="" /> : <Camera size={20} aria-hidden />}</span>
        <span className="lf-mshot__txt">
          <b>{t('Brought in from a 3D shot')}</b>
          <span className="lf-caption">{[t('Taken from the 3D model'), ps.modelVersion !== null ? t('Model v{n}', { n: ps.modelVersion }) : null].filter(Boolean).join(' · ')}</span>
          {old && <span className="lf-caption" data-testid="photo-source-old">{t('The work is now on model v{n}.', { n: ps.modelVersionNow ?? 0 })}</span>}
        </span>
      </div>
      {why && <p className="lf-mshot__why" data-testid="photo-source-why">{why}</p>}
      {ps.workId && (
        <div className="lf-mshot__acts">
          <Button variant="secondary" leadingIcon={<Camera size={14} />} loading={busy} onClick={shootAgain} data-testid="photo-source-reshoot">{t('Shoot again')}</Button>
          {!ps.sampleId && <Button variant="secondary" leadingIcon={<Star size={14} />} onClick={() => setPick(true)} data-testid="photo-source-use">{t('Use on the work')}</Button>}
        </div>
      )}
      <p className="lf-caption">{t('Text and retouching you add stay when you shoot again.')}</p>
      {ps.workId && !ps.sampleId && <>
        <Dialog open={pick} onOpenChange={setPick} size="sm" title={t('Use on the work')} description={t('Choose how this photo goes on the work. You compare before anything changes.')}
          footer={<Button variant="secondary" onClick={() => setPick(false)}>{t('Cancel')}</Button>}>
          <div className="lf-stack" style={{ gap: 8 }}>
            <Button variant="primary" fullWidth leadingIcon={<Star size={16} />} onClick={() => { setPick(false); setApply('cover'); }} data-testid="photo-source-cover">{t.ctx('Use as cover', 'photo')}</Button>
            <Button variant="secondary" fullWidth onClick={() => { setPick(false); setApply('gallery'); }} data-testid="photo-source-gallery">{t('Add to gallery')}</Button>
          </div>
        </Dialog>
        <PhotoApplyDialog workId={ps.workId} open={!!apply} as={apply ?? 'gallery'} resultIds={[ps.resultId]} onClose={() => setApply(null)} onApplied={() => setApply(null)} onViewInGallery={() => { setApply(null); router.push(`/studio/projects/${ps.workId}?tab=showcase`); }} />
      </>}
    </section>
  );
}
