// 휴대폰 편집기의 장면 설정 (MLM03 "Scene 2 · Assembly": Length · Background · Transition in). 모두 dispatch(op) — 규칙은 ops가 지킨다
import { NativeSelect } from 'ultima-ds';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { MEDIA_BACKGROUNDS, SCENE_LIMITS, TRANSITION_TYPES, maxTransitionFrames, secondsToFrames, sortedScenes, type ProjectSnapshot, type TransitionType } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import { BG_NAME } from '@/lib/media/labels';
import type { EditorOp, OpOutcome } from './panels';

export const TRANSITION_NAME: Record<TransitionType, string> = { cut: 'Cut', fade: 'Fade', 'cross-dissolve': 'Dissolve', slide: 'Slide', zoom: 'Zoom' };
/** 전환을 처음 켤 때의 길이 (초) */
const TRANSITION_SECONDS = 0.5;

export function SceneBasics({ snapshot: s, sceneId, dispatch, report }: { snapshot: ProjectSnapshot; sceneId: string; dispatch: (op: EditorOp) => OpOutcome; report: (r: OpOutcome) => void }) {
  const t = useT();
  const scenes = sortedScenes(s.scenes);
  const i = scenes.findIndex((x) => x.id === sceneId); const sc = scenes[i]; if (!sc) return null;
  const prev = scenes[i - 1];
  const secs = sc.durationFrames / s.fps;
  const choices = [...new Set([...EDITOR_CONFIG.lengthChoices.filter((n) => n >= SCENE_LIMITS.minSceneSeconds && n <= SCENE_LIMITS.maxTotalSeconds), Number(secs.toFixed(1))])].sort((a, b) => a - b);
  const run = (op: EditorOp) => { const r = dispatch(op); if (!r.ok) report(r); };
  const setTransition = (type: TransitionType) => {
    const limit = Math.min(maxTransitionFrames(s.fps), sc.durationFrames, prev?.durationFrames ?? sc.durationFrames);
    const durationFrames = type === 'cut' ? 0 : Math.min(limit, sc.transition.type === 'cut' ? secondsToFrames(TRANSITION_SECONDS, s.fps) : sc.transition.durationFrames || secondsToFrames(TRANSITION_SECONDS, s.fps));
    run({ type: 'update-scene', sceneId: sc.id, patch: { transition: { type, durationFrames } } });
  };
  return (
    <dl className="lf-mle-basics">
      <dt><label htmlFor="sb-length">{t('Length')}</label></dt>
      <dd><NativeSelect id="sb-length" value={String(Number(secs.toFixed(1)))} onChange={(e) => run({ type: 'set-scene-duration', sceneId: sc.id, durationFrames: secondsToFrames(Number(e.currentTarget.value), s.fps) })}>
        {choices.map((n) => <option key={n} value={String(n)}>{t('{n} s', { n: n.toFixed(1) })}</option>)}
      </NativeSelect></dd>
      <dt><label htmlFor="sb-bg">{t('Background')}</label></dt>
      <dd><NativeSelect id="sb-bg" value={sc.environment.background} onChange={(e) => run({ type: 'update-scene', sceneId: sc.id, patch: { environment: { ...sc.environment, background: e.currentTarget.value as typeof sc.environment.background } } })}>
        {MEDIA_BACKGROUNDS.filter((b) => b !== 'transparent').map((b) => <option key={b} value={b}>{t(BG_NAME[b])}</option>)}
      </NativeSelect></dd>
      <dt><label htmlFor="sb-tr">{t('Transition in')}</label></dt>
      <dd><NativeSelect id="sb-tr" value={sc.transition.type} onChange={(e) => setTransition(e.currentTarget.value as TransitionType)}>
        {TRANSITION_TYPES.map((k) => <option key={k} value={k}>{t(TRANSITION_NAME[k])}</option>)}
      </NativeSelect></dd>
    </dl>
  );
}
