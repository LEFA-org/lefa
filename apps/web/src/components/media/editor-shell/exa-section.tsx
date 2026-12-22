// Exploded Assembly의 선택 (Make it yours · Motion 묶음 안의 "Exploded Assembly"): 분해 거리(Near · Normal · Far)와 "분해로 끝내기"(마지막에 다시 흩어진다).
// cas-section과 같은 길 — 편집은 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장), 장면은 같은 템플릿 엔진이 다시 만든다. 사람이 기본이 아닌 것을 고른 것만 direction.motion에 남는다.
// Dynamic Assembly는 이 묶음이 없다 — 장면마다 시퀀스는 장면 속성의 "Assembly sequence"에서 바꾼다
import { Layers, Shuffle } from 'lucide-react';
import { SegmentedControl, Switch, useToast } from '@/ui';
import { hasExaSection } from '@api/lib/media-scene/exploded-assembly';
import { previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { EXA_DEFAULT_DISTANCE, EXA_DISTANCE_LEVELS, EXA_SLUG, isExplodeLevel, type ExplodeLevel } from '@api/lib/media-exploded-assembly-config';
import { useShellContext, type Shell } from './useShell';

/** Exploded Assembly 묶음을 보일지: 저장된 템플릿이 이 템플릿 + 모델 장면 (옛 slug는 보이지 않는다 — hasExaSection) */
export const hasExaGroup = (sh: Pick<Shell, 's'>) => hasExaSection(sh.s);
const DIST_NAME: Record<ExplodeLevel, string> = { near: 'Near', normal: 'Normal', far: 'Far' };
export const exaChoice = (s: Shell['s']): { explode: ExplodeLevel; endReverse: boolean } => {
  const m = s.direction?.motion;
  return { explode: isExplodeLevel(m?.explode) ? m!.explode! : EXA_DEFAULT_DISTANCE, endReverse: m?.endReverse === true };
};
/** 닫힌 머리글 한 줄에 붙는 말: 기본이 아닌 선택의 이름 */
export function exaSummary({ t, s }: Pick<Shell, 't' | 's'>): string[] {
  const c = exaChoice(s);
  return [c.explode === 'near' ? t('Close spread') : c.explode === 'far' ? t('Wide spread') : null, c.endReverse ? t('Falls apart at the end') : null].filter((x): x is string => !!x);
}

export function ExaBody() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit, ed, play } = sh; const { toast } = useToast();
  const now = exaChoice(s);
  const set = (patch: Partial<{ explode: ExplodeLevel; endReverse: boolean }>) => {
    if (!modelInfo) return; // 모델을 아직 못 읽었으면 장면을 다시 만들 수 없다 (빈 모델로 만들면 조립이 사라진다)
    const next = { ...now, ...patch }; let done = false;
    edit((x) => { const r = previewTemplateSwitchStyled(x, EXA_SLUG, { model: modelInfo, hasBuildSteps: !!p.model?.steps, explode: next.explode, endReverse: next.endReverse }); done = true; return { ok: true as const, snapshot: r.snapshot }; });
    if (done) { play.seek(0); toast({ title: t('Exploded Assembly updated'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  return (
    <div className="lf-lp" data-testid="exa-body">
      <div className="lf-lp-sec" data-testid="exa-distance">
        <span className="lf-lp-label"><Layers size={14} aria-hidden /> {t('Spread distance')}</span>
        <SegmentedControl<ExplodeLevel> aria-label={t('Spread distance')} size="md" fullWidth value={now.explode} data-testid="exa-distance-seg"
          options={EXA_DISTANCE_LEVELS.map((v) => ({ value: v, label: t(DIST_NAME[v]) }))} onValueChange={(v) => { if (v !== now.explode) set({ explode: v }); }} />
        <p className="lf-lp-cap">{t('How far the parts spread out before they gather into place.')}</p>
      </div>
      <div className="lf-lp-sec" data-testid="exa-end">
        <span className="lf-lp-label"><Shuffle size={14} aria-hidden /> {t('Ending')}</span>
        <Switch label={t('End with it falling apart')} checked={now.endReverse} disabled={!modelInfo} data-testid="exa-end-reverse" onChange={(e) => set({ endReverse: e.currentTarget.checked })} />
        <p className="lf-lp-cap">{t('After the finished model, the parts spread out again.')}</p>
      </div>
    </div>
  );
}
