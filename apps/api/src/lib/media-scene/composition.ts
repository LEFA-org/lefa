// 글자-모델 겹침 재기 (계획 3.1-4 · 3.4): 3D 장면마다 몇 프레임을 evaluate()로 보고, 모델 상자를 그 프레임의 카메라로 투영한 상자와
// 보이는 글자 상자가 겹치는지 잰다. 경고는 하지 않는다 — 글자는 모델 위에 있어도 된다. 품질 점검의 대비 점검이 모델 위 글자를 건너뛰는 데, 템플릿 구도 테스트와 측정 스크립트가 쓴다. 순수
// 라벨(부품을 가리키는 글자, targetIds가 있는 것)은 모델 옆에 두는 것이 목적이라 보지 않는다. 투영한 상자는 실제 실루엣보다 크다 — 넉넉한 쪽으로 본다
import { DIRECTION_CONFIG } from '../media-direction-config';
import { projectBox } from './camera';
import { evaluate, modelInfoOf, showcaseShotsOf, type EvalContext } from './evaluate';
import { followsAssembly } from './showcase-follow';
import type { TextFormatter } from './text';
import { sortedScenes, type Bounds, type Box, type ProjectSnapshot } from './schema';

export type TextModelOverlap = {
  clipId: string; trackId: string; sceneId: string;
  /** 가장 많이 겹친 프레임 (전역) */
  frame: number;
  /** 겹친 넓이 / 글자 상자 넓이 (0..1) */
  fraction: number;
};

/** 화면(0..1) 안으로 자른 상자. 화면 밖이면 null */
export function clipToFrame(b: Box): Box | null {
  const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(1, b.x + b.w), y1 = Math.min(1, b.y + b.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** 두 상자가 겹친 넓이 */
export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 장면 안에서 볼 프레임 (장면 로컬, 처음 · 끝 포함, 고르게 최대 n개) */
export function sampleFrames(durationFrames: number, n: number = DIRECTION_CONFIG.overlap.samplesPerScene): number[] {
  const last = Math.max(0, durationFrames - 1); const k = Math.max(1, Math.min(n, durationFrames));
  if (k === 1) return [0];
  return [...new Set(Array.from({ length: k }, (_, i) => Math.round((i / (k - 1)) * last)))];
}

/**
 * 모델을 덮는 글자: 글자마다 가장 많이 겹친 한 번 (minFraction을 넘은 것만). bounds = 프로젝트 모델 상자 (모르면 점검하지 않는다 — 부르는 쪽이 건너뛴다).
 * format은 글자가 보이는지만 정하므로 기본 문구로 충분하다
 */
export function textModelOverlaps(snapshot: ProjectSnapshot, bounds: Bounds, o: { samplesPerScene?: number; minFraction?: number; format?: TextFormatter } = {}): TextModelOverlap[] {
  const min = o.minFraction ?? DIRECTION_CONFIG.overlap.minFraction;
  const info = modelInfoOf(bounds, []);
  const worst = new Map<string, TextModelOverlap>();
  for (const sc of sortedScenes(snapshot.scenes)) {
    if (sc.kind !== 'model' || !sc.assetRefs[0]) continue;
    // 쇼케이스의 Build 컷은 지금 놓이는 부품에 다가가는 컷이라 모델 전체의 윤곽이 글자를 덮을 수 있다. 대신 "놓이는 부품이 글자 상자와 겹치지 않는다"를 test/media-showcase-follow가 네 화면 비율에서 잰다 (구도가 쓰는 모델 자리는 글자를 피한 자리다). 이미 놓인 부품은 카메라가 마지막 와이드로 물러나는 동안 잠깐 글자 띠에 걸칠 수 있다
    if (followsAssembly(snapshot.templateSlug, sc) && showcaseShotsOf(snapshot, sc, bounds)) continue;
    const ctx: EvalContext = { models: { [sc.assetRefs[0]]: info }, ...(o.format ? { format: o.format } : {}) };
    for (const lf of sampleFrames(sc.durationFrames, o.samplesPerScene)) {
      const fs = evaluate(snapshot, sc.startFrame + lf, ctx);
      if (!fs?.camera) continue;
      const projected = projectBox(fs.camera, bounds, snapshot.aspect, fs.camera.near);
      const model = projected ? clipToFrame(projected) : null;
      if (!model) continue;
      for (const ov of fs.overlays) {
        if (ov.kind !== 'text' || !ov.box || ov.opacity <= 0 || 'leader' in ov) continue;
        const area = ov.box.w * ov.box.h; if (area <= 0) continue;
        const fraction = overlapArea(model, ov.box) / area;
        if (fraction <= min) continue;
        const prev = worst.get(ov.clipId);
        if (!prev || fraction > prev.fraction) worst.set(ov.clipId, { clipId: ov.clipId, trackId: ov.trackId, sceneId: sc.id, frame: fs.frame, fraction });
      }
    }
  }
  return [...worst.values()];
}
