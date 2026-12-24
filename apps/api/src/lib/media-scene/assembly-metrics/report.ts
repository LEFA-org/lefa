// 조립 품질 보고서 (순수): 프레임 열 하나 → 지표 M1~M12 · M15~M19 (M13 미리보기 = 내보내기는 골든 다이제스트가, M14 계산 시간은 scripts/assembly-compare가 잰다).
import type { ProjectSnapshot } from '../schema';
import type { ModelInfo } from '../evaluate';
import { measureCamera, measureIdle, measureInFrame, measureRecompose } from './camera';
import { measureMeshPenetration, type PartSolid } from './mesh';
import { measureColor, measureFlight, measureInPlace, measureNewParts, measurePenetration, measurePress, measureRest, measureSupport, type MetricResult } from './parts';
import { collectSeries, partLives, type AsmSeries } from './series';
import { measureEnclosedEntry, measureHiddenArrival, measureInsideFirst, measureSeatView } from './visibility';
import { measureSpots, measureZoneExposure, measureZoneSwitch, type ZoneOf } from './zones';

export type AssemblyReport = { fps: number; aspect: string; frames: number; parts: number; assemblyScenes: number; metrics: MetricResult[]; passed: number; failed: number; unmeasured: number };

/** zoneOf = 인스턴스 칸마다 구역 번호(-1 = 없음). 없으면 M16 · M17은 "해당 없음" (구역을 쓰지 않는 템플릿) */
/** solids = 부품 종류별 속(./mesh — GLB에서 만든 것). 주면 M20(실제 형상 관통)을 끝에 더한다 */
export type MeasureOptions = { zoneOf?: ZoneOf | null; solids?: readonly (PartSolid | null)[] | null };

/** 지표 순서 = M1~M12(재설계 설계서 6.1) · M15~M17(구역 설계서 5장) · M18 · M19(조립 순서 재설계 — 보이는 조립) · M21(안쪽부터) · M22(꽂히는 자리가 보인다 — 촬영 규칙) · 속을 주면 M20(실제 형상 관통). 부품 생애는 한 번만 계산해 나눠 쓴다 */
export function measureSeries(series: AsmSeries, o: MeasureOptions = {}): AssemblyReport {
  const lives = partLives(series);
  const metrics = [
    measurePenetration(series), measureInPlace(series, lives), measureFlight(series, lives), measureSupport(series, lives), measurePress(series, lives), measureRest(series),
    measureColor(series), measureCamera(series), measureNewParts(series), measureInFrame(series), measureRecompose(series), measureIdle(series),
    measureSpots(series, lives), measureZoneSwitch(series, o.zoneOf, lives), measureZoneExposure(series, o.zoneOf, lives),
    measureHiddenArrival(series, lives), measureEnclosedEntry(series, lives), measureInsideFirst(series, lives), measureSeatView(series, lives),
    ...(o.solids ? [measureMeshPenetration(series, o.solids)] : []),
  ];
  return {
    fps: series.fps, aspect: series.aspect, frames: series.frames.length, parts: series.model.instances.length, assemblyScenes: series.scenes.filter((s) => s.assembly).length, metrics,
    passed: metrics.filter((m) => m.pass === true).length, failed: metrics.filter((m) => m.pass === false).length, unmeasured: metrics.filter((m) => m.pass === null).length,
  };
}

/** 스냅샷 → evaluate로 모든 프레임 → 지표. 미리보기 · 내보내기와 같은 evaluate의 값이다 */
export function measureSnapshot(snapshot: ProjectSnapshot, model: ModelInfo, modelAssetId = 'm', o: MeasureOptions = {}): { report: AssemblyReport; series: AsmSeries } {
  const series = collectSeries(snapshot, model, modelAssetId);
  return { report: measureSeries(series, o), series };
}

export const verdictOf = (m: MetricResult): 'pass' | 'fail' | 'n/a' => (m.pass === null ? 'n/a' : m.pass ? 'pass' : 'fail');
