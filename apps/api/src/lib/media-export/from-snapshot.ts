// 프로젝트 스냅샷 → "Before you export" 확인의 입력 (MLX01 · MLX02 · MLM04). 순수 — 웹의 내보내기 화면이 부른다, 테스트는 apps/api/test/media-export-render-plan.
// 스냅샷이 실제로 쓰는 자산만 본다 (숨긴 트랙은 빼고). 목록에 없는 자산 = missing (Media에서 지웠다)
import type { MediaAspect } from '../media-config';
import type { ProjectSnapshot } from '../media-scene/schema';
import { reflowSnapshot } from '../media-scene/reflow';
import type { ExportCapability } from './capability';
import type { ClipInfo, ExportAssetKind, ExportAssetStatus, ExportCheckInput, ExportFormatChoice } from './checks';
import { mediaClipOf } from '../media-scene/media-clip';
import { closingLineState } from '../media-scene/closing-line';
import { isStagedBuild } from '../media-scene/build';
import type { ExportQuality } from './config';

/** 서버가 넘기는 프로젝트 파일 (lib/media-export-jobs ExportAsset과 같은 모양) */
export type SnapshotAsset = { id: string; kind: 'model' | 'image' | 'video' | 'audio'; name: string; status: 'ready' | 'pending' | 'failed';
  /** 영상이면 (알 때만) 코덱 · 크기 · 길이(초) */
  codec?: string | null; width?: number | null; height?: number | null; durationS?: number | null };
export type CheckContext = {
  aspect: MediaAspect;
  requested: { format: ExportFormatChoice; quality: ExportQuality; fps: number };
  assets: SnapshotAsset[];
  /** 고정한 모델 버전 · 작품의 지금 버전이 다른지 (없으면 null) */
  model: { version: number | null; newer: boolean } | null;
  rightsConfirmed: boolean;
  capability: ExportCapability | null;
  usage: { used: number; limit: number | null } | null;
  /** 내보내기가 본편 뒤에 덧붙이는 프레임 (브랜드 엔딩 카드 — media-scene/outro): 길이 · 어림에 더한다. 없으면 0 */
  extraFrames?: number;
  /** 루프 템플릿의 영상 내보내기: 이음새가 끊겨 보이는지 (호출하는 쪽이 loopSeamIn으로 잰다) · 엔딩 카드를 붙이는지. 루프가 아니면 없다 */
  loop?: { hitch: boolean; ending: boolean };
};

/** 스냅샷이 쓰는 자산 id (장면 · 보이는 트랙의 클립) */
export function usedAssetIds(s: ProjectSnapshot): Set<string> {
  return new Set([...s.scenes.flatMap((sc) => [...sc.assetRefs, ...(sc.environment.backgroundImage ? [sc.environment.backgroundImage.assetId] : [])]), ...s.tracks.flatMap((t) => (t.hidden ? [] : t.clips.map((c) => c.assetId).filter((a): a is string => !!a)))]);
}

const STATUS: Record<SnapshotAsset['status'], ExportAssetStatus> = { ready: 'ready', pending: 'processing', failed: 'failed' };

export function checkInput(s: ProjectSnapshot, c: CheckContext): ExportCheckInput {
  const byId = new Map(c.assets.map((a) => [a.id, a]));
  const kindOf = new Map(s.assets.map((a) => [a.id, a.kind]));
  const used = usedAssetIds(s);
  // 아직 준비되지 않은 모델은 스냅샷에 들어가지 않는다 (처음 스냅샷은 준비된 모델만 쓴다) — 그래도 내보내기는 그것을 기다린다 (MLST "Model is still converting")
  for (const a of c.assets) if (a.kind === 'model' && a.status !== 'ready') used.add(a.id);
  const assets = [...used].map((id) => {
    const a = byId.get(id);
    const clip: ClipInfo = a?.kind === 'video' ? {
      codec: a.codec ?? null, width: a.width ?? null, height: a.height ?? null,
      trimPastEnd: !!a.durationS && s.scenes.some((sc) => sc.kind === 'media' && sc.assetRefs[0] === id && mediaClipOf(sc).inFrame / s.fps >= a.durationS!),
    } : {};
    return { id, kind: (a?.kind ?? kindOf.get(id) ?? 'image') as ExportAssetKind, status: a ? STATUS[a.status] : 'missing' as const, name: a?.name ?? '', ...clip };
  });
  // 다른 비율로 내보내면 글자는 그 비율로 다시 놓인 자리에서 본다 (export-run과 같은 reflow)
  const view = reflowSnapshot(s, c.aspect);
  const text = view.tracks.filter((t) => t.type === 'text' && !t.hidden).flatMap((t) => t.clips.filter((cl) => cl.box).map((cl) => ({
    id: cl.id, box: { x: cl.box!.x, y: cl.box!.y, width: cl.box!.w, height: cl.box!.h }, label: t.name,
  })));
  const audio = s.tracks.some((t) => t.type === 'audio' && !t.hidden && t.clips.some((cl) => cl.assetId && !cl.muted && cl.audioGain > 0));
  const hasModel = assets.some((a) => a.kind === 'model');
  const line = closingLineState(s);
  return {
    aspect: c.aspect, durationFrames: s.durationFrames + (c.extraFrames ?? 0), fps: s.fps, ...(s.templateSlug ? { templateSlug: s.templateSlug } : {}), requested: c.requested, assets, text, ...(line.chars ? { closingLine: { chars: line.chars, max: line.max } } : {}), ...(c.loop ? { loop: c.loop } : {}), ...(isStagedBuild(s.templateSlug) && hasModel ? { staged: true } : {}),
    model: hasModel && c.model && c.model.version != null ? { version: c.model.version, lockedVersion: c.model.version, newerVersionExists: c.model.newer } : null,
    audio: { present: audio, rightsConfirmed: c.rightsConfirmed }, capability: c.capability,
    quota: c.usage ? { reached: c.usage.limit !== null && c.usage.used >= c.usage.limit, limit: c.usage.limit } : undefined,
  };
}
