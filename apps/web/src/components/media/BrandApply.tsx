// "Apply brand" (ML-105 · ML-116): 편집기 Scene · Text 패널과 Quick Create "Show in the video"가 같이 쓴다.
// 고르고 Apply → 서버가 로고를 이 프로젝트 파일로 붙인다(attachMediaBrand) → applyBrand로 한 번에 입힌다 (되돌리기 한 단계, 자동 저장).
// 사람이 고친 글자 · 로고가 있으면 덮어쓰기 전에 묻는다: "Apply to all text" · "Only unchanged text"
import { Palette } from 'lucide-react';
import { createContext, useContext, useId, useRef, useState } from 'react';
import { Button, Dialog, NativeSelect, useToast } from '@/ui';
import { attachMediaBrand } from '@/actions/media-brands';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { BrandPreset } from '@api/lib/media-brands';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { applyBrand, type BrandMode, type BrandResult } from '@api/lib/media-scene/brand';
import { BRAND_LIMITS, type AppliedBrand } from '@api/lib/media-scene/brand-data';
import '@/styles/media-w3a.css';

/** 편집기 · Quick Create가 준다 (내 프리셋 + 이 프로젝트). 없으면 브랜드 줄을 그리지 않는다 */
export type BrandChoices = { projectId: string; presets: BrandPreset[] };
export const BrandContext = createContext<BrandChoices | null>(null);

/** 프리셋의 색 점 (이름 옆) */
export function BrandSwatches({ colors }: { colors: string[] }) {
  return <span className="lf-mw3a-dots" aria-hidden>{colors.map((c, i) => <span key={i} style={{ background: c }} />)}</span>;
}

/**
 * 브랜드 고르기 + Apply. run(f)는 지금 스냅샷에 f를 적용해 한 단계로 남긴다 (편집기: replace, Quick: apply).
 * snapshot은 렌더 순간의 것 — "지난번 브랜드"를 보여 주고 고른 값을 정한다
 */
export function BrandApply({ snapshot, run, compact }: { snapshot: ProjectSnapshot; run: (f: (s: ProjectSnapshot) => BrandResult) => { ok: boolean } | void; compact?: boolean }) {
  const t = useT(); const uid = useId(); const { toast } = useToast(); const router = useRouter();
  const ctx = useContext(BrandContext);
  const now = useRef(snapshot); now.current = snapshot;
  const presets = ctx?.presets ?? [];
  const [pick, setPick] = useState<string>(() => presets.find((p) => p.id === snapshot.brand?.presetId)?.id ?? presets[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ brand: AppliedBrand; skipped: number } | null>(null);
  if (!ctx) return null;

  const done = (brand: AppliedBrand, mode: BrandMode) => {
    const r = run((s) => applyBrand(s, brand, mode));
    if (r && !r.ok) { toast({ title: t('The brand couldn’t be applied. Undo your last change and try again.'), tone: 'danger' }); return; }
    setAsk(null);
    toast({ title: t('Applied {name}', { name: brand.name }), tone: 'success' });
  };
  const apply = async () => {
    if (!pick || busy) return;
    setBusy(true);
    try {
      const r = await attachMediaBrand(ctx.projectId, pick);
      if ('error' in r) { toast({ title: t(r.error, { n: BRAND_LIMITS.perUser }), tone: 'danger' }); return; }
      if (r.brand.logoAssetId) router.refresh(); // 로고 파일 주소 (미리보기 · Elements)
      const test = applyBrand(now.current, r.brand, 'unchanged');
      if (test.ok && test.skipped > 0) setAsk({ brand: r.brand, skipped: test.skipped });
      else done(r.brand, 'unchanged');
    } catch { toast({ title: t('Something went wrong.'), tone: 'danger' }); }
    finally { setBusy(false); }
  };

  return (
    <div className="lf-mw3a-apply" data-testid="brand-apply" data-compact={compact || undefined}>
      {presets.length ? <>
        <div className="lf-mw3a-apply__row">
          <label htmlFor={`${uid}-b`} className="lf-visually-hidden">{t('Brand preset')}</label>
          <NativeSelect id={`${uid}-b`} value={pick} onChange={(e) => setPick(e.currentTarget.value)} data-testid="brand-pick">
            {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
          <Button size={compact ? 'md' : 'sm'} variant="secondary" leadingIcon={<Palette size={14} />} loading={busy} onClick={() => void apply()} data-testid="brand-apply-button">{t('Apply brand')}</Button>
        </div>
        <p className="lf-caption">{snapshot.brand ? t('Uses {name}. Text you changed stays unless you choose otherwise.', { name: snapshot.brand.name }) : t('Sets the colours, text style, logo and closing line. You can undo it.')}</p>
      </> : (
        <p className="lf-caption">{t('Save your logo, colours and closing line once, then use them in every video.')}{' '}
          <Link href="/studio/media/brands">{t('Make a brand preset')}</Link></p>
      )}
      {ask && (
        <Dialog open onOpenChange={(o) => { if (!o) setAsk(null); }} size="sm" title={t('Apply {name}?', { name: ask.brand.name })} closeLabel={t('Close')}
          description={ask.skipped === 1 ? t('You changed 1 thing that this brand also sets.') : t('You changed {n} things that this brand also sets.', { n: ask.skipped })}
          footer={<>
            <Button variant="secondary" onClick={() => setAsk(null)}>{t('Cancel')}</Button>
            <Button variant="secondary" onClick={() => done(ask.brand, 'unchanged')} data-testid="brand-only-unchanged">{t('Only unchanged text')}</Button>
            <Button variant="primary" onClick={() => done(ask.brand, 'all')} data-testid="brand-apply-all">{t('Apply to all text')}</Button>
          </>}>
          <p className="lf-caption">{t('“Only unchanged text” keeps your own colours, text and logo. “Apply to all text” uses the brand everywhere.')}</p>
        </Dialog>
      )}
    </div>
  );
}
