// Infinite Loop의 Loop 묶음 (템플릿 개편 S4 · 설계 F9): Make it yours 맨 위. Variant(Orbit · Expand and collapse · Build and break) + 루프 이음새 점검(OK · 주의).
// 편집은 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 장면은 같은 템플릿 엔진이 만든다 (applyTemplate variant). 이음새 숫자는 loopSeamIn (미리보기 · 내보내기 · 품질 점검이 같은 evaluate).
// 갤러리 카드 · 5묶음 셸(S2)이 오면 이 묶음은 Motion 묶음 안으로 들어간다 — 내용(LoopBody)은 그대로
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { SegmentedControl, useToast } from '@/ui';
import type { T } from '@/lib/i18n';
import { resolveTemplateSlug } from '@api/lib/media-scene';
import { LOOP_SHOWN_VARIANTS, loopSeamIn, loopVariantOf, type LoopVariant } from '@api/lib/media-scene/loop';
import { previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-tplv3-loop.css';

/** Loop 묶음을 보일지: 루프 템플릿 + 모델 장면 */
export const hasLoopGroup = (sh: Pick<Shell, 's'>) => resolveTemplateSlug(sh.s.templateSlug) === 'infinite-loop' && sh.s.scenes.some((x) => x.kind === 'model');

const VARIANT_NAME: Record<LoopVariant, string> = { orbit: 'Orbit', 'expand-collapse': 'Expand and collapse', 'build-break': 'Build and break' };
const VARIANT_WHY: Record<LoopVariant, string> = {
  orbit: 'The camera circles once and meets itself.', 'expand-collapse': 'Parts spread out and pull back in.', 'build-break': 'The model breaks apart, then builds again.',
};
const variantName = (t: T, v: LoopVariant) => t(VARIANT_NAME[v]);

/** 닫힌 머리글 한 줄: "Orbit · 6 s" */
export function loopSummary({ t, s }: Pick<Shell, 't' | 's'>): string {
  return `${variantName(t, loopVariantOf(s))} · ${t('{n} s', { n: Math.round((s.durationFrames / s.fps) * 10) / 10 })}`;
}

export function LoopBody() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit } = sh;
  const { toast } = useToast();
  const variant = loopVariantOf(s);
  const seam = useMemo(() => loopSeamIn(s, { bounds: modelInfo?.bounds ?? null, ...(modelInfo ? { models: Object.fromEntries(s.scenes.flatMap((x) => (x.kind === 'model' && x.assetRefs[0] ? [[x.assetRefs[0], modelInfo] as const] : []))) } : {}) }), [s, modelInfo]);
  const pickVariant = (v: LoopVariant) => {
    if (v === variant) return;
    let done = false;
    edit((x) => { const r = previewTemplateSwitchStyled(x, 'infinite-loop', { model: modelInfo, hasBuildSteps: !!p.model?.steps, variant: v }); done = true; return { ok: true as const, snapshot: r.snapshot }; });
    if (done) { sh.play.seek(0); toast({ title: t('Loop variant: {name}', { name: variantName(t, v) }), tone: 'success', action: { label: t('Undo'), onClick: () => sh.ed.undo() } }); }
  };
  const ok = !seam || seam.ok;
  return (
    <div className="lf-lp" data-testid="loop-body">
      <div className="lf-lp-sec">
        <span className="lf-lp-label" id="lp-variant">{t.ctx('Variant', 'loop')}</span>
        <div data-testid="loop-variant"><SegmentedControl<LoopVariant> aria-label={t.ctx('Variant', 'loop')} size="md" fullWidth value={variant}
          options={LOOP_SHOWN_VARIANTS.map((v) => ({ value: v, label: variantName(t, v) }))} onValueChange={pickVariant} /></div>
        <p className="lf-lp-cap" data-testid="loop-variant-why">{t(VARIANT_WHY[variant])}</p>
      </div>
      <div className="lf-lp-card" data-state={ok ? 'ok' : 'warn'} data-testid="loop-check" role="group" aria-label={t('Loop check')}>
        <div className="lf-lp-card__head">
          {ok ? <CheckCircle2 size={18} aria-hidden /> : <TriangleAlert size={18} aria-hidden />}
          <b>{t('Loop check')}</b>
          <span className="lf-lp-badge" data-testid="loop-check-badge">{ok ? t.ctx('Seamless', 'loop') : t('Check the seam')}</span>
        </div>
        <p className="lf-lp-cap" data-testid="loop-check-text">{ok ? t('The last frame leads smoothly into the first.') : t('The last frame jumps to the first, so the loop shows a hitch. Try Orbit, or make the move shorter.')}</p>
        {seam && <p className="lf-lp-cap lf-lp-cap--soft" data-testid="loop-check-ratio">{t('Change at the seam: {ratio}× a normal frame step (limit {max}×, TBD)', { ratio: Number.isFinite(seam.ratio) ? (Math.round(seam.ratio * 10) / 10).toString() : '∞', max: seam.max })}</p>}
      </div>
    </div>
  );
}
