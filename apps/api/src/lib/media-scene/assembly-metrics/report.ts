// 조립 품질 보고서 (순수): 프레임 열 하나 → 지표 M1~M12 (M13 미리보기 = 내보내기는 골든 다이제스트가, M14 계산 시간은 scripts/assembly-compare가 잰다).
import type { ProjectSnapshot } from '../schema';
import type { ModelInfo } from '../evaluate';
import { measureCamera, measureIdle, measureInFrame, measureRecompose } from './camera';
import { measureColor, measureFlight, measureInPlace, measureNewParts, measurePenetration, measurePress, measureRest, measureSupport, type MetricResult } from './parts';
import { collectSeries, partLives, type AsmSeries } from './series';

export type AssemblyReport = { fps: number; aspect: string; frames: number; parts: number; assemblyScenes: number; metrics: MetricResult[]; passed: number; failed: number; unmeasured: number };

/** 지표 순서 = 설계서 6.1 (M1~M12). 부품 생애는 한 번만 계산해 나눠 쓴다 */
export function measureSeries(series: AsmSeries): AssemblyReport {
  const lives = partLives(series);
  const metrics = [
    measurePenetration(series), measureInPlace(series, lives), measureFlight(series, lives), measureSupport(series, lives), measurePress(series, lives), measureRest(series),
    measureColor(series), measureCamera(series), measureNewParts(series), measureInFrame(series), measureRecompose(series), measureIdle(series),
  ];
  return {
    fps: series.fps, aspect: series.aspect, frames: series.frames.length, parts: series.model.instances.length, assemblyScenes: series.scenes.filter((s) => s.assembly).length, metrics,
    passed: metrics.filter((m) => m.pass === true).length, failed: metrics.filter((m) => m.pass === false).length, unmeasured: metrics.filter((m) => m.pass === null).length,
  };
}

/** 스냅샷 → evaluate로 모든 프레임 → 지표. 미리보기 · 내보내기와 같은 evaluate의 값이다 */
export function measureSnapshot(snapshot: ProjectSnapshot, model: ModelInfo, modelAssetId = 'm'): { report: AssemblyReport; series: AsmSeries } {
  const series = collectSeries(snapshot, model, modelAssetId);
  return { report: measureSeries(series), series };
}

export const verdictOf = (m: MetricResult): 'pass' | 'fail' | 'n/a' => (m.pass === null ? 'n/a' : m.pass ? 'pass' : 'fail');
