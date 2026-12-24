// Guided(설명서처럼) 시험 · 비교용 도우미: 지금 있는 조립 템플릿(Exploded Assembly)의 장면 틀(Hook · Assembly · Reveal) 위에 조립 장면만 Guided로 다시 만든다 (S2가 스타일을 연결하기 전까지 모듈을 직접 불러 장면을 만드는 방법).
// 장면 길이는 Guided의 자연스러운 길이(guidedNaturalFrames)에 맞춘다 — 길이를 직접 주면(seconds) 그 길이에 맞춘다.
import { buildProjectFromTemplate, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { setSnapshotSceneSequence } from '../src/lib/media-scene/scene-sequence';
import { guidedNaturalFrames } from '../src/lib/media-scene/assembly-sequence';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';

type Opts = { aspect?: '9:16' | '16:9'; fps?: number; seconds?: number; seed?: number; settings?: Record<string, unknown>; fullBuild?: boolean };
const hasSteps = (m: ModelInfo) => m.instances.some((i) => (i.step ?? 0) > 0);
const base = (model: ModelInfo, o: Opts, seconds?: number): ProjectSnapshot => buildProjectFromTemplate('exploded-assembly', {
  aspect: o.aspect ?? '9:16', hasModel: true, modelAssetId: 'm', title: 'Guided', creator: 'Lefa', partCount: model.instances.length, model, hasBuildSteps: hasSteps(model), buildFirst: true,
  ...(seconds ? { length: { mode: 'target' as const, seconds, ...(o.fullBuild ? { fullBuild: true } : {}) } } : {}),
} as never).snapshot;

export function guidedSnapshot(model: ModelInfo, o: Opts = {}): ProjectSnapshot {
  const fps = o.fps ?? 30;
  let snap = base(model, o, o.seconds);
  if (!o.seconds) {
    const scenes = snap.scenes; const hookReveal = scenes.filter((s) => s.id !== 'scene-2').reduce((n, s) => n + s.durationFrames, 0);
    const natural = guidedNaturalFrames({ model, fps, seed: o.seed ?? 42, idPrefix: 'scene-2-anim', endView: heroEndView(null) });
    snap = base(model, o, Math.ceil((hookReveal + natural) / fps));
  }
  const r = setSnapshotSceneSequence(snap, 'scene-2', { kind: 'guided', ...(o.settings ? { settings: o.settings } : {}) }, model);
  if (!r.ok) throw new Error(`guided: ${r.reason}`);
  return r.snapshot;
}
