// Cinematic Assembly의 선택 (Make it yours · Motion 묶음 안의 "Cinematic Assembly"): 부품 하이라이트 세기(Soft · Normal · Strong)와 카메라 거리(Normal · Close).
// story-section과 같은 길 — 편집은 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장), 장면은 같은 템플릿 엔진이 다시 만든다. 사람이 기본(Normal)이 아닌 것을 고른 것만 direction.motion에 남는다.
// 새 필드 하나 없이 기본값으로 돌아간다. 플래그가 꺼진 옛 편집기(makeit.tsx)에는 이 묶음이 없고 기본값 그대로 만든다 (새 장면은 같은 기본 모습)
import { Camera, Sparkles } from 'lucide-react';
import { SegmentedControl, useToast } from '@/ui';
import { hasCasSection } from '@api/lib/media-scene/cinematic-assembly';
import { previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { CAS_CAMERA_LEVELS, CAS_DEFAULT_CAMERA, CAS_DEFAULT_SPOTLIGHT, CAS_SLUG, CAS_SPOTLIGHT_LEVELS, isCasCameraLevel, isCasSpotlightLevel, type CasCameraLevel, type CasSpotlightLevel } from '@api/lib/media-cinematic-assembly-config';
import { useShellContext, type Shell } from './useShell';

/** Cinematic Assembly 묶음을 보일지: 저장된 템플릿이 이 템플릿 + 모델 장면 (옛 slug는 보이지 않는다 — hasCasSection) */
export const hasCasGroup = (sh: Pick<Shell, 's'>) => hasCasSection(sh.s);
const SPOT_NAME: Record<CasSpotlightLevel, string> = { soft: 'Subtle', normal: 'Normal', strong: 'Strong' };
const CAM_NAME: Record<CasCameraLevel, string> = { normal: 'Normal', close: 'Near' };
export const casChoice = (s: Shell['s']): { spotlight: CasSpotlightLevel; camera: CasCameraLevel } => {
  const m = s.direction?.motion;
  return { spotlight: isCasSpotlightLevel(m?.spotlight) ? m!.spotlight! : CAS_DEFAULT_SPOTLIGHT, camera: isCasCameraLevel(m?.camera) ? m!.camera! : CAS_DEFAULT_CAMERA };
};
/** 닫힌 머리글 한 줄에 붙는 말: 기본이 아닌 선택의 이름 */
export function casSummary({ t, s }: Pick<Shell, 't' | 's'>): string[] {
  const c = casChoice(s);
  return [c.spotlight === 'soft' ? t('Subtle highlight') : c.spotlight === 'strong' ? t('Strong highlight') : null, c.camera === 'close' ? t('Near camera') : null].filter((x): x is string => !!x);
}

export function CasBody() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit, ed, play } = sh; const { toast } = useToast();
  const now = casChoice(s);
  const set = (patch: Partial<{ spotlight: CasSpotlightLevel; camera: CasCameraLevel }>) => {
    if (!modelInfo) return; // 모델을 아직 못 읽었으면 장면을 다시 만들 수 없다 (빈 모델로 만들면 조립이 사라진다)
    const next = { ...now, ...patch }; let done = false;
    edit((x) => { const r = previewTemplateSwitchStyled(x, 'cinematic-assembly', { model: modelInfo, hasBuildSteps: !!p.model?.steps, spotlight: next.spotlight, cameraLevel: next.camera }); done = true; return { ok: true as const, snapshot: r.snapshot }; });
    if (done) { play.seek(0); toast({ title: t('Cinematic Assembly updated'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  return (
    <div className="lf-lp" data-testid="cas-body">
      <div className="lf-lp-sec" data-testid="cas-spotlight">
        <span className="lf-lp-label"><Sparkles size={14} aria-hidden /> {t('Part highlight')}</span>
        <SegmentedControl<CasSpotlightLevel> aria-label={t('Part highlight')} size="md" fullWidth value={now.spotlight} data-testid="cas-spotlight-seg"
          options={CAS_SPOTLIGHT_LEVELS.map((v) => ({ value: v, label: t(SPOT_NAME[v]) }))} onValueChange={(v) => { if (v !== now.spotlight) set({ spotlight: v }); }} />
        <p className="lf-lp-cap">{t('How strongly the part that is moving in is lit while the rest dims.')}</p>
      </div>
      <div className="lf-lp-sec" data-testid="cas-camera">
        <span className="lf-lp-label"><Camera size={14} aria-hidden /> {t('Camera distance')}</span>
        <SegmentedControl<CasCameraLevel> aria-label={t('Camera distance')} size="md" fullWidth value={now.camera} data-testid="cas-camera-seg"
          options={CAS_CAMERA_LEVELS.map((v) => ({ value: v, label: t(CAM_NAME[v]) }))} onValueChange={(v) => { if (v !== now.camera) set({ camera: v }); }} />
        <p className="lf-lp-cap">{t('Near keeps the camera nearer to the parts being added.')}</p>
      </div>
    </div>
  );
}
