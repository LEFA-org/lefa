// 내보내기 패널의 엔딩 카드 정지 그림: 서버가 얼릴 카드와 같은 withOutro로 만든 스냅샷을 내보내기와 같은 evaluate() · paintFrame(scene-render paintStill)으로 그린다.
// 모델은 불러오지 않는다 (카드는 배경 · 글자 · 로고뿐). 브라우저 전용 — scene-render는 늘 import()로
import type { ExportAsset } from '@api/lib/media-export-jobs';
import type { MediaAspect } from '@api/lib/media-config';
import { outroStillFrame, type ProjectSnapshot } from '@api/lib/media-scene';
import { reflowSnapshot } from '@api/lib/media-scene/reflow';

/** card = withOutro가 붙인 스냅샷. 카드가 다 떠오른 프레임(outroStillFrame)을 canvas 크기로 그린다 */
export async function paintOutroStill(canvas: HTMLCanvasElement, card: ProjectSnapshot, assets: ExportAsset[], aspect: MediaAspect, signal?: AbortSignal): Promise<void> {
  const frame = outroStillFrame(card); if (frame === null) return;
  const { paintStill } = await import('./scene-render');
  const view = reflowSnapshot(card, aspect);
  await paintStill(canvas, { snapshot: view, assets: assets.map((a) => ({ id: a.id, kind: a.kind, url: a.url, revisionId: a.revisionId, credit: a.credit ?? null, ...(a.creditOnly ? { creditOnly: true } : {}) })), fps: view.fps, frames: 1, seconds: 0, still: frame }, frame, new Map(), signal ? { signal } : {});
}
