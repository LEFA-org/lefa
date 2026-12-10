// "Show a visual build (not the real order)" (계획 3.5 · 6장 결정 1 — Quick Create 스위치): 실제 조립 단계가 없는 모델의 조립 장면을
// 외관 몽타주(기본) ↔ 아래 → 위로 쌓는 보여주기용 조립으로 바꾼다. 순수 · 되돌리기 한 단계. 그 자리의 시간은 그대로라 다른 장면 · 글자 · 음원은 움직이지 않는다.
// 켜도 순서를 말하지 않는다: 그 자리의 조립 진행률 글자(build-progress)는 뺀다. 단계가 있는 모델은 바꾸지 않는다 (실제 순서 그대로)
import { applyStyle, styleOf } from './style';
import { ASSEMBLY_SCENE, MONTAGE_NAME, assemblyScenes, findTemplate, visualBuildOf, type MediaTemplateSlug } from './templates';
import { layoutScenes, sortedScenes, type ProjectSnapshot, type Scene } from './schema';
import type { OpResult } from './ops';
import type { ModelInfo } from './evaluate';

/** 조립 장면 자리: 템플릿 조립 장면(scene-<n>)과 그 몽타주 컷(scene-<n>-m2 …)이 이어진 것. 없으면(지웠거나 템플릿이 다르면) null */
export function assemblyRegion(s: ProjectSnapshot): { slug: MediaTemplateSlug; id: string; scenes: Scene[] } | null {
  const slug = s.templateSlug as MediaTemplateSlug; const k = ASSEMBLY_SCENE[slug];
  if (k === undefined) return null;
  const id = `scene-${k + 1}`; const mine = (sc: Scene) => sc.id === id || new RegExp(`^${id}-m\\d+$`).test(sc.id);
  const sorted = sortedScenes(s.scenes); const at = sorted.findIndex((sc) => sc.id === id);
  if (at < 0 || sorted[at]!.kind !== 'model' || !sorted[at]!.assetRefs[0]) return null;
  let end = at + 1; while (end < sorted.length && mine(sorted[end]!)) end++;
  return { slug, id, scenes: sorted.slice(at, end) };
}

/** 스위치를 보일지: 조립 장면이 있는 템플릿이고 실제 단계가 없는 모델 */
export const canSetVisualBuild = (s: ProjectSnapshot, hasBuildSteps: boolean) => !hasBuildSteps && !!assemblyRegion(s);

/** 켜기 · 끄기 (스타일이 있으면 벗기고 바꾼 뒤 다시 입힌다 — 템플릿 바꾸기와 같은 방법). model이 있으면 서브모델이 둘 이상일 때 서브모델 단위로 쌓는다 */
export function setVisualBuild(s: ProjectSnapshot, on: boolean, o: { hasBuildSteps?: boolean; model?: ModelInfo | null } = {}): OpResult {
  if (o.hasBuildSteps) return { ok: true, snapshot: s };
  if (visualBuildOf(s) === on) return { ok: true, snapshot: s };
  const style = styleOf(s);
  const bare = style ? applyStyle(s, null) : null;
  const x = bare?.ok ? bare.snapshot : s;
  const region = assemblyRegion(x); if (!region) return { ok: false, reason: 'not-found' };
  const first = region.scenes[0]!; const total = region.scenes.reduce((n, sc) => n + sc.durationFrames, 0);
  const k = ASSEMBLY_SCENE[region.slug]!; const templateName = findTemplate(region.slug)?.scenes[k]?.name ?? first.name;
  // 템플릿이 붙인 이름이면 새 모습의 이름으로, 사람이 바꾼 이름은 그대로
  const name = first.name === templateName || first.name === MONTAGE_NAME ? (on ? templateName : MONTAGE_NAME) : first.name;
  const seed = first.animationTracks[0]?.seed ?? 42;
  const built = assemblyScenes({ slug: region.slug, id: region.id, name, startFrame: first.startFrame, durationFrames: total, fps: x.fps, modelId: first.assetRefs[0]!,
    environment: first.environment, seed, hasBuildSteps: false, visualBuild: on, model: o.model ?? null }).map((sc, i) => (i ? sc : { ...sc, name }));
  const gone = new Set(region.scenes.map((sc) => sc.id));
  const rest = sortedScenes(x.scenes);
  const at = rest.findIndex((sc) => sc.id === first.id);
  const scenes = [...rest.slice(0, at), ...built, ...rest.slice(at).filter((sc) => !gone.has(sc.id))].map((sc, i) => ({ ...sc, order: i }));
  // 켜면 그 자리의 진행률 글자를 뺀다 (보여주기용이라 "몇 % 쌓였다"를 말하지 않는다)
  const end = first.startFrame + total;
  const tracks = on ? x.tracks.map((t) => (t.type !== 'text' ? t : { ...t, clips: t.clips.filter((c) => !(c.text?.binding === 'build-progress' && c.startFrame < end && c.startFrame + c.durationFrames > first.startFrame)) })) : x.tracks;
  // 몽타주 컷 id가 다른 장면 id와 겹치지 않는지 (사람이 만든 장면이 같은 id를 쓸 일은 없지만 지킨다)
  const ids = new Set<string>();
  for (const sc of scenes) { if (ids.has(sc.id)) return { ok: false, reason: 'not-found' }; ids.add(sc.id); }
  let next: ProjectSnapshot = layoutScenes({ ...x, scenes, tracks, direction: { frontYawDeg: x.direction?.frontYawDeg ?? null, ...x.direction, visualBuild: on } });
  if (style) { const again = applyStyle(next, style); if (again.ok) next = again.snapshot; }
  return { ok: true, snapshot: next };
}
