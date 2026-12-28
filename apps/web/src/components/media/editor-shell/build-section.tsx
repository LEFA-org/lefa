// 조립 방향 줄 (D9 ED21 · ED22 · ED24 · EDM09 · 템플릿 통합 TPL02): "Each submodel flies in from…" + 접힌 서브모델별 목록. 놓이는 곳 — 쇼케이스는 데스크톱 Make it yours
// 맨 위 Build 묶음(bare: 묶음 머리가 "Build"라 제목 없이 Auto · "N set by you" 배지만), 그 밖의 템플릿과 폰은 Details 안(폰은 Format 시트). "Build the model first" 스위치는 여기 없다 (template-parts BuildFirst)
// 값은 조립 트랙(AnimationTrack.direction · directions) — 편집은 media-scene/submodel-directions의 순수 함수를 껍데기의 edit로 (같은 이력 · 같은 자동 저장).
// 방향을 바꾸면 미리보기를 그 서브모델이 날아오는 프레임으로 옮겨 바뀐 것이 바로 보이게 한다 (글자 입력과 같은 원칙)
import { Pencil, Sparkles } from 'lucide-react';
import { SubmodelDirections, type DirectionsState } from '@/components/media/quick/SubmodelDirections';
import {
  assemblyMotionOf, buildDirectionsOf, buildFlightFrame, buildTargetsOf, resetSubmodelDirectionsIn, setBuildDirectionIn, setSubmodelDirectionIn, submodelsInUse,
  type AnimationDirection, type ModelInfo, type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { assemblyRegion } from '@api/lib/media-scene/visual-build';
import { buildFirstOf } from '@api/lib/media-scene/templates';
import { useShellContext } from './useShell';
import '@/styles/media-subdir.css';

/** Build 줄 하나: 머리글(Auto · "N set by you") + 스위치 + 방향. 조립이 없는 템플릿 · 모델이 없으면 아무것도 그리지 않는다 */
export function BuildSection({ bare }: { bare?: boolean } = {}) {
  const sh = useShellContext();
  const { t, s, p, modelInfo, modelLoading, modelFailed, edit, play, phone } = sh;
  if (!p.model) return null;
  const hasSteps = !!p.model.steps;
  const targets = buildTargetsOf(s);
  const region = assemblyRegion(s);
  if (!region && !targets.length) return null;

  const view = modelInfo && targets.length ? buildDirectionsOf(s, targets, modelInfo) : null;
  const many = modelInfo ? submodelsInUse(modelInfo).length >= 2 : false;
  const state: DirectionsState | null = !targets.length ? null : !modelInfo ? (modelLoading ? 'loading' : modelFailed ? 'failed' : null) : many ? 'ready' : 'single';
  const trackDir: AnimationDirection = view?.trackDirection ?? s.scenes.flatMap((x) => x.animationTracks).find((a) => a.kind === 'assemble')?.direction ?? assemblyMotionOf(modelInfo).direction;
  const set = view?.set ?? 0;
  const firstTrack = s.scenes.find((x) => x.id === targets[0]?.sceneId)?.animationTracks.find((x) => x.id === targets[0]?.trackId);

  /** 고친 뒤 미리보기를 그 서브모델이 날아오는 프레임으로 (target이 없으면 그대로) */
  const run = (op: (x: ProjectSnapshot) => OpResult, submodel: number | null) => {
    edit((x) => op(x));
    const r = op(s);
    const first = targets[0];
    if (r.ok && first) { const f = buildFlightFrame(r.snapshot, first, submodel, modelInfo as ModelInfo | null); if (f !== null) play.seek(f); }
  };
  const auto = modelInfo ? assemblyMotionOf(modelInfo).direction : trackDir;

  const badge = set > 0
    ? <span className="lf-sd-badge" data-set data-testid="build-badge"><Pencil size={12} aria-hidden />{t('{n} set by you', { n: set })}</span>
    : <span className="lf-sd-badge" data-testid="build-badge"><Sparkles size={12} aria-hidden />{t.ctx('Auto', 'build')}</span>;
  // Build 묶음 안(bare)에서는 묶음 머리가 이미 "Build"라 제목 줄이 없다 — 배지는 방향 제목 옆에 (혼자 떠 있지 않게)
  const inline = !!bare && !!state;

  return (
    <div className="lf-sd-build" data-testid="build-section" data-state={state ?? 'off'}>
      {!inline && <div className="lf-sd-build__head">
        {!bare && <h3 className="lf-sd-build__title">{t('Build')}</h3>}
        {badge}
      </div>}
      {state && (
        <SubmodelDirections state={state} stepsNote={hasSteps && firstTrack?.order === 'build-step'} view={view} trackDirection={trackDir} auto={auto} showTrack sheet={phone} badge={inline ? badge : undefined}
          onTrack={(d) => run((x) => setBuildDirectionIn(x, targets, d, auto), null)}
          onSet={(id, d) => run((x) => setSubmodelDirectionIn(x, targets, id, d), id)}
          onReset={() => run((x) => resetSubmodelDirectionsIn(x, targets), null)} />
      )}
      {!state && region && !buildFirstOf(s) && <p className="lf-caption" data-testid="build-off">{t('Directions are used when the build is on.')}</p>}
    </div>
  );
}
