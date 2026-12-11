// "Build the model first" (쇼케이스 스위치 — 템플릿 통합 S2 · 설계 TPL02 · TPL02b): 조립 장면 자리를 조립 ↔ 완성된 모델의 짧은 컷(외관 몽타주)으로 바꾼다.
// 켜면 실제 단계가 있으면 그 순서로, 없으면 보여주기용 조립(아래 → 위, 순서를 말하지 않는다). 순수 · 되돌리기 한 단계.
// 그 자리의 시간은 그대로라 다른 장면 · 글자 · 음원은 움직이지 않는다. 진행률 글자(build-progress)는 실제 순서로 쌓을 때만 그 자리에 둔다
import { applyStyle, styleOf } from './style';
import { MONTAGE_NAME, SLOT_STYLE, assemblySceneOf, assemblyScenes, buildFirstOf, slotBox, sourceTemplate, textColorOn } from './templates';
import { createClip, createTrack, uniqueId, type OpResult } from './ops';
import { layoutScenes, secondsToFrames, sortedScenes, type ProjectSnapshot, type Scene, type Track } from './schema';
import { fitsOnTrack } from './text-edit';
import type { ModelInfo } from './evaluate';

/** 조립 장면 자리: 템플릿 조립 장면(scene-<n>)과 그 몽타주 컷(scene-<n>-m2 …)이 이어진 것. 없으면(지웠거나 템플릿이 다르면) null. slug = 그 스냅샷을 만든 템플릿(옛 slug 그대로) */
export function assemblyRegion(s: ProjectSnapshot): { slug: string; id: string; scenes: Scene[] } | null {
  const slug = s.templateSlug ?? ''; const k = assemblySceneOf(slug);
  if (k === undefined) return null;
  const id = `scene-${k + 1}`; const mine = (sc: Scene) => sc.id === id || new RegExp(`^${id}-m\\d+$`).test(sc.id);
  const sorted = sortedScenes(s.scenes); const at = sorted.findIndex((sc) => sc.id === id);
  if (at < 0 || sorted[at]!.kind !== 'model' || !sorted[at]!.assetRefs[0]) return null;
  let end = at + 1; while (end < sorted.length && mine(sorted[end]!)) end++;
  return { slug, id, scenes: sorted.slice(at, end) };
}

/** 스위치를 보일지: 조립 장면 자리가 있는 템플릿(쇼케이스 · 옛 Satisfying Build)이고 그 자리가 3D 모델 장면 */
export const canSetBuildFirst = (s: ProjectSnapshot) => !!assemblyRegion(s);

/** 템플릿이 붙인 조립 장면 이름이면 새 모습의 이름으로 바꾼다 (통합 전 이름 'Assembly'도). 사람이 바꾼 이름은 그대로 */
const OLD_BUILD_NAMES = ['Assembly'];

/**
 * 켜기 · 끄기 (스타일이 있으면 벗기고 바꾼 뒤 다시 입힌다 — 템플릿 바꾸기와 같은 방법). hasBuildSteps = 파일에 실제 단계가 있는지,
 * model이 있으면 서브모델이 둘 이상일 때 서브모델 단위로 쌓는다. 고른 값은 direction.buildFirst에 남긴다
 */
export function setBuildFirst(s: ProjectSnapshot, on: boolean, o: { hasBuildSteps?: boolean; model?: ModelInfo | null } = {}): OpResult {
  if (buildFirstOf(s) === on) return { ok: true, snapshot: s };
  const style = styleOf(s);
  const bare = style ? applyStyle(s, null) : null;
  const x = bare?.ok ? bare.snapshot : s;
  const region = assemblyRegion(x); if (!region) return { ok: false, reason: 'not-found' };
  const first = region.scenes[0]!; const total = region.scenes.reduce((n, sc) => n + sc.durationFrames, 0);
  const k = assemblySceneOf(region.slug)!; const templateName = sourceTemplate(region.slug)?.scenes[k]?.name ?? first.name;
  const name = first.name === templateName || first.name === MONTAGE_NAME || OLD_BUILD_NAMES.includes(first.name) ? (on ? templateName : MONTAGE_NAME) : first.name;
  const seed = first.animationTracks[0]?.seed ?? 42;
  const steps = on && !!o.hasBuildSteps;
  const built = assemblyScenes({ slug: region.slug, id: region.id, name, startFrame: first.startFrame, durationFrames: total, fps: x.fps, modelId: first.assetRefs[0]!,
    environment: first.environment, seed, hasBuildSteps: steps, visualBuild: on && !o.hasBuildSteps, model: o.model ?? null }).map((sc, i) => (i ? sc : { ...sc, name }));
  const gone = new Set(region.scenes.map((sc) => sc.id));
  const rest = sortedScenes(x.scenes);
  const at = rest.findIndex((sc) => sc.id === first.id);
  const scenes = [...rest.slice(0, at), ...built, ...rest.slice(at).filter((sc) => !gone.has(sc.id))].map((sc, i) => ({ ...sc, order: i }));
  // 진행률 글자: 실제 순서로 쌓을 때만 (보여주기용 조립 · 짧은 컷은 "몇 % 쌓였다"를 말하지 않는다). 다시 켜면 템플릿과 같은 자리 · 때로 되살린다
  const end = first.startFrame + total;
  const inRegion = (c: { startFrame: number; durationFrames: number }) => c.startFrame < end && c.startFrame + c.durationFrames > first.startFrame;
  let tracks: Track[] = steps ? x.tracks : x.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.filter((c) => !(c.text?.binding === 'build-progress' && inRegion(c))) }));
  if (steps && !tracks.some((t) => t.type === 'text' && t.clips.some((c) => c.text?.binding === 'build-progress' && inRegion(c)))) tracks = withProgress({ ...x, tracks }, first, total);
  // 몽타주 컷 id가 다른 장면 id와 겹치지 않는지 (사람이 만든 장면이 같은 id를 쓸 일은 없지만 지킨다)
  const ids = new Set<string>();
  for (const sc of scenes) { if (ids.has(sc.id)) return { ok: false, reason: 'not-found' }; ids.add(sc.id); }
  const { visualBuild: _v, ...dir } = x.direction ?? { frontYawDeg: null }; void _v; // 옛 스위치 값은 새 값이 대신한다
  let next: ProjectSnapshot = layoutScenes({ ...x, scenes, tracks, direction: { ...dir, frontYawDeg: x.direction?.frontYawDeg ?? null, buildFirst: on } });
  if (style) { const again = applyStyle(next, style); if (again.ok) next = again.snapshot; }
  return { ok: true, snapshot: next };
}

/** 조립 장면 동안의 진행률 글자 (템플릿 쇼케이스와 같은 자리 · 크기 · 때 — 세부 자리, 장면 처음부터 끝까지). 세부 줄에 들어가지 않으면 새 줄 */
function withProgress(s: ProjectSnapshot, at: Scene, dur: number): Track[] {
  const st = SLOT_STYLE.detail;
  const clip = createClip({ id: uniqueId(s, 'text-detail'), type: 'text', startFrame: at.startFrame, durationFrames: dur,
    fadeInFrames: Math.min(secondsToFrames(0.3, s.fps), Math.floor(dur / 3)), box: slotBox(s.aspect, 'detail'), text: { binding: 'build-progress', content: '' },
    textStyle: { size: st.size, weight: st.weight, color: textColorOn(at.environment.background), align: 'left' } });
  const own = s.tracks.find((t) => t.id === 'track-text-detail' && t.type === 'text' && !t.locked && fitsOnTrack(t, clip.startFrame, clip.durationFrames));
  if (own) return s.tracks.map((t) => (t === own ? { ...t, clips: [...t.clips, clip] } : t));
  return [...s.tracks, createTrack({ id: s.tracks.some((t) => t.id === 'track-text-detail') ? uniqueId(s, 'track-text-detail') : 'track-text-detail', type: 'text', name: 'Details', zIndex: 12, clips: [clip] })];
}
