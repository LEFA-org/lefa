// Build Story의 선택 (템플릿 개편 S14 · 설계 F15): Motion 묶음 안의 "Build story" — 단계 표시 · 이전 부품 반투명 · 서브모델 완성에서 멈춤. 셋 다 기본 꺼짐.
// 편집은 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 장면은 같은 템플릿 엔진이 다시 만든다 (previewTemplateSwitchStyled story). 사람이 켠 것만 direction.story에 남는다.
// 단계가 많으면(묶음 압축 · 반투명 한도) 이유를 한 줄로 보인다 — 순서는 늘 실제 단계 순서다
import { Layers } from 'lucide-react';
import { useMemo } from 'react';
import { Switch, useToast } from '@/ui';
import { resolveTemplateSlug, sortedScenes, submodelsInUse } from '@api/lib/media-scene';
import { dioramaGroups } from '@api/lib/media-scene/build-story-diorama';
import { storyFadeAllowed, storyGroups, storyOptionsOf, storySteps, storyVariantOf, type StoryOptions } from '@api/lib/media-scene/build-story';
import { previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { STORY_CONFIG } from '@api/lib/media-story-config';
import { useShellContext, type Shell } from './useShell';

/** Build story 묶음을 보일지: Build Story 템플릿 + 모델 장면 */
export const hasStoryGroup = (sh: Pick<Shell, 's'>) => resolveTemplateSlug(sh.s.templateSlug) === 'build-story' && sh.s.scenes.some((x) => x.kind === 'model');

/** 닫힌 머리글 한 줄에 붙는 말: 켠 선택의 이름 */
export function storySummary({ t, s }: Pick<Shell, 't' | 's'>): string[] {
  const o = storyOptionsOf(s);
  return [o.stepLabel ? t('Step numbers on') : null, o.fadePrevious ? t('Earlier parts faded') : null, o.pause ? t('Pauses on') : null].filter((x): x is string => !!x);
}

export function StoryBody() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit, ed, play } = sh; const { toast } = useToast();
  const o = storyOptionsOf(s); const dio = storyVariantOf(s) === 'diorama'; // Diorama: 서브어셈블리가 끝날 때마다 쉼이 늘 있다 — 사람이 켜는 멈춤은 따로 없다
  const steps = useMemo(() => storySteps(modelInfo).length, [modelInfo]);
  const buildSeconds = useMemo(() => { const b = sortedScenes(s.scenes)[1]; return b ? b.durationFrames / s.fps : 0; }, [s.scenes, s.fps]);
  const groups = useMemo(() => (modelInfo && steps >= 2 && buildSeconds > 0 ? (dio ? dioramaGroups(modelInfo, buildSeconds).groups : storyGroups(modelInfo, buildSeconds)).length : 0), [modelInfo, steps, buildSeconds, dio]);
  const fadeOk = !modelInfo || storyFadeAllowed(modelInfo);
  const manySubmodels = !modelInfo || submodelsInUse(modelInfo).length >= STORY_CONFIG.pause.minSubmodels;
  const set = (patch: Partial<StoryOptions>) => {
    let done = false;
    edit((x) => { const r = previewTemplateSwitchStyled(x, 'build-story', { model: modelInfo, hasBuildSteps: !!p.model?.steps, story: { ...storyOptionsOf(x), ...patch } }); done = true; return { ok: true as const, snapshot: r.snapshot }; });
    if (done) { play.seek(0); toast({ title: t('Build story updated'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  const row = (id: string, label: string, hint: string, on: boolean, key: keyof StoryOptions, disabled: boolean, why?: string) => (
    <div className="lf-lp-sec" data-testid={`story-${id}`}>
      <Switch label={t(label)} checked={on} disabled={disabled} data-testid={`story-${id}-switch`}
        onChange={(e) => set({ [key]: e.currentTarget.checked })} />
      <p className="lf-lp-cap" data-testid={`story-${id}-hint`}>{disabled && why ? t(why, { n: steps }) : t(hint)}</p>
    </div>
  );
  return (
    <div className="lf-lp" data-testid="story-body">
      <div className="lf-lp-sec">
        <span className="lf-lp-label"><Layers size={14} aria-hidden /> {t('Build story')}</span>
        <p className="lf-lp-cap" data-testid="story-order">{t('The parts are added in the real build order from your file.')}</p>
        {dio && <p className="lf-lp-cap" data-testid="story-diorama">{t('Diorama grows one part of the model at a time. The camera stays close, steps back between parts, and ends where it started.')}</p>}
        {groups > 0 && groups < steps && <p className="lf-lp-cap lf-lp-cap--soft" data-testid="story-grouped">{t('Your file has {n} steps. To fit the video, neighbouring steps are shown together ({g} groups, still in order).', { n: steps, g: groups })}</p>}
      </div>
      {row('labels', 'Show step numbers', 'Shows “Step 3 / 12” while each step is added.', o.stepLabel, 'stepLabel', false)}
      {row('fade', 'Fade earlier parts', 'Parts already placed turn translucent when the next step starts, so the new one stands out.', o.fadePrevious && fadeOk, 'fadePrevious', !fadeOk, 'Your file has {n} steps. Fading is off for builds this long.')}
      {row('pause', 'Pause when a submodel is done', 'Holds for a moment after each submodel is finished.', o.pause && manySubmodels && !dio, 'pause', !manySubmodels || dio, dio ? 'Diorama already rests after each part of the model.' : 'Needs two or more submodels.')}
    </div>
  );
}
