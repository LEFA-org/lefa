// Model 탭의 "Each submodel flies in from…" 목록 (D9 ED25): 고른 조립 애니메이션 하나의 서브모델별 방향. Template의 Build 줄과 같은 목록 · 같은 값 (editor-shell/build-section)
// 트랙 방향은 바로 위 Motion의 Direction 칸이 이미 있어서 목록만 둔다. 방향을 바꾸면 미리보기를 그 서브모델이 날아오는 프레임으로 옮긴다
import { SubmodelDirections, type DirectionsState } from '@/components/media/quick/SubmodelDirections';
import { useT } from '@/lib/i18n';
import {
  assemblyMotionOf, buildDirectionsOf, buildFlightFrame, resetSubmodelDirectionsIn, setSubmodelDirectionIn, submodelsInUse,
  type AnimationTrack, type ModelInfo, type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';

export function ModelDirections({ snapshot: s, sceneId, track: a, modelInfo, loading, failed, hasSteps, labelId, compact, put, seek }: {
  snapshot: ProjectSnapshot; sceneId: string; track: AnimationTrack; modelInfo: ModelInfo | null; loading: boolean; failed: boolean; hasSteps: boolean; labelId: string; compact: boolean;
  /** 고친 스냅샷을 편집기에 넣는다 (되돌리기 한 단계). 거절되면 false */
  put: (r: OpResult) => boolean; seek: (frame: number) => void;
}) {
  const t = useT();
  const target = { sceneId, trackId: a.id };
  const view = modelInfo ? buildDirectionsOf(s, [target], modelInfo) : null;
  const state: DirectionsState | null = !modelInfo ? (loading ? 'loading' : failed ? 'failed' : null) : submodelsInUse(modelInfo).length >= 2 ? 'ready' : 'single';
  if (!state) return null;
  const run = (r: OpResult, submodel: number | null) => {
    if (!put(r) || !r.ok) return;
    const f = buildFlightFrame(r.snapshot, target, submodel, modelInfo); if (f !== null) seek(f);
  };
  return (
    <section className="lf-mle-cam__sec" aria-labelledby={labelId} data-testid="model-directions">
      <h3 id={labelId} className="lf-mle-cam__h">{t('Each submodel flies in from…')}</h3>
      <SubmodelDirections state={state} stepsNote={hasSteps && a.order === 'build-step'} view={view} trackDirection={a.direction} auto={assemblyMotionOf(modelInfo).direction} showTrack={false} sheet={compact}
        onTrack={() => undefined} onSet={(id, d) => run(setSubmodelDirectionIn(s, [target], id, d), id)} onReset={() => run(resetSubmodelDirectionsIn(s, [target]), null)} />
    </section>
  );
}
