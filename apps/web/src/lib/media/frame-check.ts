// 품질 점검의 표본 프레임 (계획 3.4 · 문서 8장 "대표 프레임"): 내보내기 화면이 시작 전에 저해상도 프레임 몇 장을 이 브라우저에서 그려
// 빈 프레임(한 가지 색) · 모델 잘림(모델 픽셀이 가장자리에 닿음)을 진짜 픽셀로 본다. 그리기는 내보내기와 같은 scene-render(evaluate() 그대로) — 늘 import()로.
// 서버에 아무것도 보내지 않고 저장하지 않는다. WebGL이 없으면 'unavailable' ("Not checked on this browser")
import type { ExportAsset } from '@api/lib/media-export-jobs';
import type { MediaAspect } from '@api/lib/media-config';
import { aspectRatio, type ProjectSnapshot } from '@api/lib/media-scene';
import { reflowSnapshot } from '@api/lib/media-scene/reflow';
import { CHECK_CONFIG } from '@api/lib/media-direction-config';
import { isBlankPixels, modelEdges, sampleFramePlan, type FrameSample } from '@api/lib/media-scene/quality';
import { projectRun } from './export-run';

function webgl2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

/** 표본 프레임을 그려 본다. 영상 장면은 그리지 않는다 (불러오지 않는다). signal로 멈춘다 (화면을 떠나면) */
export async function checkFrames(snapshot: ProjectSnapshot, assets: ExportAsset[], aspect: MediaAspect, signal?: AbortSignal): Promise<FrameSample[] | 'unavailable'> {
  const view = reflowSnapshot(snapshot, aspect);
  const video = new Set(view.assets.filter((a) => a.kind === 'video').map((a) => a.id));
  const plan = sampleFramePlan(view, CHECK_CONFIG.sample.maxFrames, (sc) => sc.kind === 'media' && video.has(sc.assetRefs[0] ?? ''));
  if (!plan.length) return [];
  if (view.scenes.some((sc) => sc.kind === 'model' && sc.assetRefs[0]) && !webgl2()) return 'unavailable';
  const width = CHECK_CONFIG.sample.width; const size = { width, height: Math.max(1, Math.round(width / aspectRatio(aspect))) };
  const run = projectRun(snapshot, assets, aspect, { quality: '720p', fps: snapshot.fps, frames: 1, seconds: snapshot.durationFrames / snapshot.fps, projectRevision: 0, frame: null });
  const { renderSamples } = await import('./scene-render');
  const shots = await renderSamples(run, plan.map((p) => p.frame), size, signal);
  return shots.map((s) => ({
    frame: s.frame, sceneId: plan.find((p) => p.frame === s.frame)?.sceneId ?? '',
    blank: isBlankPixels(s.pixels.data), edges: s.model ? modelEdges(s.model.data, s.model.width, s.model.height) : null,
  }));
}
